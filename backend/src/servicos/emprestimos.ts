import type { EmprestimoDoc, LancamentoDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, Emprestimo, RespostaEnviada } from '../contrato/index.ts';
import { formatarReais } from '../dominio/dinheiro.ts';
import { cronogramaDoEmprestimo } from '../dominio/emprestimos.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrado } from '../util/erros.ts';
import { idDerivado, novoId } from '../util/ids.ts';
import { emprestimoParaApi, lancamentoParaApi } from './conversoes.ts';
import { maisNovoPrimeiro, montarLancamento } from './lancamentos.ts';
import { carregarReferencias } from './referencias.ts';

const MAXIMO_DE_EMPRESTIMOS = 500;

type Soma = { _id: string; total: number };

async function exigirEmprestimo(d: DadosDaPessoa, id: string): Promise<EmprestimoDoc> {
  const e = await d.emprestimos.porId(id);
  if (!e) throw naoEncontrado('Esse empréstimo');
  return e;
}

async function totalPago(d: DadosDaPessoa, id: string): Promise<number> {
  const [soma] = await d.lancamentos.agregar<Soma>([
    { $match: { emprestimo_id: id, emprestimo_papel: 'pagamento' } },
    { $group: { _id: '$emprestimo_id', total: { $sum: '$valor' } } },
  ]);
  return soma?.total ?? 0;
}

export async function listarEmprestimos(c: Contexto): Promise<RespostaEnviada<'listarEmprestimos'>> {
  const r = await c.d.juntar<{ emprestimos: EmprestimoDoc; pagos: Soma }>({
    emprestimos: { de: 'emprestimos' },
    pagos: {
      de: 'lancamentos',
      etapas: [{ $match: { emprestimo_id: { $type: 'string' }, emprestimo_papel: 'pagamento' } }, { $group: { _id: '$emprestimo_id', total: { $sum: '$valor' } } }],
    },
  });
  const pagos = new Map(r.pagos.map((x) => [x._id, x.total]));
  const lista = r.emprestimos.map((e) => emprestimoParaApi(e, pagos.get(e._id) ?? 0, c.hoje));
  // Em aberto primeiro, pela próxima data; os quitados no fim.
  const ordem = (e: Emprestimo) => (e.quitado ? `9${e.data}` : `0${e.proxima?.data ?? '9999'}`);
  lista.sort((a, b) => (ordem(a) < ordem(b) ? -1 : ordem(a) > ordem(b) ? 1 : 0));
  const falta = (sentido: Emprestimo['sentido']) => lista.reduce((s, e) => (e.sentido === sentido ? s + e.falta : s), 0);
  return { hoje: c.hoje, emprestimos: lista, totais: { euDevo: falta('peguei'), meDevem: falta('emprestei') } };
}

const nomeDoComeco = (e: Pick<EmprestimoDoc, 'sentido' | 'pessoa'>): string => (e.sentido === 'peguei' ? `Empréstimo de ${e.pessoa}` : `Empréstimo para ${e.pessoa}`);
const nomeDoPagamento = (e: Pick<EmprestimoDoc, 'sentido' | 'pessoa'>): string => (e.sentido === 'peguei' ? `Paguei ${e.pessoa}` : `${e.pessoa} me pagou`);

export async function criarEmprestimo(c: Contexto, p: CorpoRecebido<'criarEmprestimo'>, origem: LancamentoDoc['origem'] = 'manual'): Promise<Emprestimo> {
  if (p.id) {
    const ja = await c.d.emprestimos.porId(p.id);
    if (ja) return emprestimoParaApi(ja, await totalPago(c.d, ja._id), c.hoje);
  }
  const data = p.data ?? c.hoje;
  const total = p.total ?? p.valor;
  if (data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  if (total < p.valor) throw invalido({ total: 'O total a devolver não pode ser menor que o valor emprestado.' });
  if (total < p.parcelas) throw invalido({ parcelas: 'São parcelas demais para esse valor.' });
  if (p.previsao && p.previsao < data) throw invalido({ previsao: 'A devolução precisa ser depois do empréstimo.' });
  if (p.parcelas > 1 && !p.previsao) throw invalido({ previsao: 'Diga quando é a primeira parcela.' });
  if (p.contaId) (await carregarReferencias(c.d, c.pessoa)).refs.conta(p.contaId);
  if ((await c.d.emprestimos.contar({}, MAXIMO_DE_EMPRESTIMOS)) >= MAXIMO_DE_EMPRESTIMOS) throw conflito(`São no máximo ${MAXIMO_DE_EMPRESTIMOS} empréstimos.`);
  const doc = {
    _id: p.id ?? novoId(),
    sentido: p.sentido,
    pessoa: p.pessoa,
    valor: p.valor,
    total,
    parcelas: p.parcelas,
    data,
    previsao: p.previsao ?? null,
    conta_id: p.contaId,
    observacao: p.observacao || null,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
  try {
    return await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      const gravado = await d.emprestimos.inserir(doc);
      // Sem conta (empréstimo antigo), não há dinheiro mudando de mão agora.
      if (p.contaId) {
        await d.lancamentos.inserir(
          montarLancamento({
            _id: idDerivado('emprestimo', c.d.usuarioId, doc._id),
            tipo: 'emprestimo',
            sentido: p.sentido === 'peguei' ? 'entrada' : 'saida',
            descricao: nomeDoComeco(doc),
            valor: p.valor,
            data,
            situacao: 'pago',
            conta_id: p.contaId,
            emprestimo_id: doc._id,
            emprestimo_papel: 'inicial',
            origem,
            criado_em: c.agora,
          }),
        );
      }
      return emprestimoParaApi(gravado, 0, c.hoje);
    });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const ja = await c.d.emprestimos.porId(doc._id);
    if (!ja) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return emprestimoParaApi(ja, await totalPago(c.d, ja._id), c.hoje);
  }
}

export async function verEmprestimo(c: Contexto, id: string): Promise<RespostaEnviada<'verEmprestimo'>> {
  const [e, pagamentos] = await Promise.all([exigirEmprestimo(c.d, id), c.d.lancamentos.achar({ emprestimo_id: id, emprestimo_papel: 'pagamento' })]);
  const pago = pagamentos.reduce((s, l) => s + l.valor, 0);
  return {
    emprestimo: emprestimoParaApi(e, pago, c.hoje),
    cronograma: cronogramaDoEmprestimo({ total: e.total, parcelas: e.parcelas, previsao: e.previsao, pago }),
    pagamentos: pagamentos.sort(maisNovoPrimeiro).map(lancamentoParaApi),
  };
}

export async function mudarEmprestimo(c: Contexto, id: string, m: CorpoRecebido<'mudarEmprestimo'>): Promise<Emprestimo> {
  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const e = await exigirEmprestimo(d, id);
    const pago = await totalPago(d, id);
    const total = m.total ?? e.total;
    const parcelas = m.parcelas ?? e.parcelas;
    const previsao = m.previsao === undefined ? e.previsao : m.previsao;
    if (total < pago) throw invalido({ total: `Já foram pagos ${formatarReais(pago)}. O total não pode ser menor.` });
    if (total < e.valor) throw invalido({ total: 'O total a devolver não pode ser menor que o valor emprestado.' });
    if (total < parcelas) throw invalido({ parcelas: 'São parcelas demais para esse valor.' });
    if (previsao !== null && previsao < e.data) throw invalido({ previsao: 'A devolução precisa ser depois do empréstimo.' });
    if (parcelas > 1 && previsao === null) throw invalido({ previsao: 'Diga quando é a primeira parcela.' });
    const pessoa = m.pessoa ?? e.pessoa;
    const novo = await d.emprestimos.mudar(
      { _id: id },
      { $set: { pessoa, total, parcelas, previsao, ...(m.observacao === undefined ? {} : { observacao: m.observacao || null }), atualizado_em: c.agora } },
    );
    if (!novo) throw naoEncontrado('Esse empréstimo');
    if (pessoa !== e.pessoa) {
      await d.lancamentos.atualizarVarios({ emprestimo_id: id, emprestimo_papel: 'inicial' }, { $set: { descricao: nomeDoComeco(novo) } });
      await d.lancamentos.atualizarVarios({ emprestimo_id: id, emprestimo_papel: 'pagamento' }, { $set: { descricao: nomeDoPagamento(novo) } });
    }
    return emprestimoParaApi(novo, pago, c.hoje);
  });
}

/** Apaga também os lançamentos dele: o saldo volta a ser como se o empréstimo não existisse. */
export async function apagarEmprestimo(c: Contexto, id: string): Promise<void> {
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    if (!(await d.emprestimos.apagarUm({ _id: id }))) throw naoEncontrado('Esse empréstimo');
    await d.lancamentos.apagarVarios({ emprestimo_id: id });
  });
}

export async function pagarEmprestimo(
  c: Contexto,
  id: string,
  p: CorpoRecebido<'pagarEmprestimo'>,
  origem: LancamentoDoc['origem'] = 'manual',
): Promise<{ emprestimo: Emprestimo; pagamento: LancamentoDoc; repetido: boolean }> {
  const data = p.data ?? c.hoje;
  if (data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  if (p.contaId) (await carregarReferencias(c.d, c.pessoa)).refs.conta(p.contaId);
  const idDoPagamento = p.id ?? novoId();
  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const e = await d.emprestimos.segurar(id, c.agora);
    if (!e) throw naoEncontrado('Esse empréstimo');
    const pago = await totalPago(d, id);
    const ja = await d.lancamentos.porId(idDoPagamento);
    if (ja) return { emprestimo: emprestimoParaApi(e, pago, c.hoje), pagamento: ja, repetido: true };
    const falta = e.total - pago;
    if (falta <= 0) throw conflito('Este empréstimo já está quitado.');
    if (p.valor > falta) throw new ErroDaApi(400, 'dados_invalidos', `Faltam só ${formatarReais(falta)}.`, { campos: { valor: `Faltam só ${formatarReais(falta)}.` } });
    const pagamento = await d.lancamentos.inserir(
      montarLancamento({
        _id: idDoPagamento,
        tipo: 'emprestimo',
        sentido: e.sentido === 'peguei' ? 'saida' : 'entrada',
        descricao: nomeDoPagamento(e),
        valor: p.valor,
        data,
        situacao: 'pago',
        conta_id: p.contaId,
        emprestimo_id: id,
        emprestimo_papel: 'pagamento',
        origem,
        criado_em: c.agora,
      }),
    );
    return { emprestimo: emprestimoParaApi(e, pago + p.valor, c.hoje), pagamento, repetido: false };
  });
}
