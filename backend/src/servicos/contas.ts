import type { ContaDoc, LancamentoDoc, ReservaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import { type Conta, type CorpoRecebido, INSTITUICOES, type RespostaEnviada } from '../contrato/index.ts';
import { type Mes, mesDe, primeiroDia, somarDias, ultimoDia } from '../dominio/datas.ts';
import { efeitoNaConta, saldoDasContas } from '../dominio/saldo.ts';
import { juntarComE, plural } from '../dominio/texto.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { contaParaApi, lancamentoParaApi } from './conversoes.ts';
import { acharRepetido, maisNovoPrimeiro, montarLancamento } from './lancamentos.ts';
import { pedacosDoSaldo, somarSaldos } from './panorama.ts';
import { VIVAS, levarContasFixas } from './recorrencias.ts';
import { type Referencias, carregarReferencias } from './referencias.ts';

const MAXIMO_DE_CONTAS = 100;

export function conferirInstituicao(chave: string | null | undefined): string | null {
  if (!chave) return null;
  if (!INSTITUICOES.some((i) => i.chave === chave)) throw invalido({ instituicao: 'Não conheço esse banco. Escolha um da lista ou deixe sem.' });
  return chave;
}

type SomaDaConta = { _id: string; total: number };

export async function saldosDasContas(d: DadosDaPessoa, contas: readonly ContaDoc[]): Promise<Map<string, number>> {
  const r = await d.juntar<{ saidasEEntradas: SomaDaConta; transferidas: SomaDaConta }>(pedacosDoSaldo(contas));
  return somarSaldos(contas, r);
}

export const guardadoNaConta = (reservas: readonly ReservaDoc[], contaId: string): number =>
  reservas.reduce((s, r) => (r.conta_id === contaId && !r.arquivada ? s + r.guardado : s), 0);

export async function listarContas(c: Contexto): Promise<RespostaEnviada<'listarContas'>> {
  const r = await c.d.juntar<{ contas: ContaDoc; reservas: ReservaDoc }>({ contas: { de: 'contas' }, reservas: { de: 'reservas' } });
  const saldos = await saldosDasContas(c.d, r.contas);
  r.contas.sort((a, b) => Number(a.arquivada) - Number(b.arquivada) || a.criado_em.getTime() - b.criado_em.getTime());
  return {
    hoje: c.hoje,
    contas: r.contas.map((x) => mostrar(c, x, saldos.get(x._id) ?? 0, r.reservas)),
    saldo: saldoDasContas(
      r.contas.map((x) => ({ id: x._id, saldo: saldos.get(x._id) ?? 0, incluirNoSaldo: x.incluir_no_saldo, arquivada: x.arquivada })),
      r.reservas.filter((x) => !x.arquivada).map((x) => ({ contaId: x.conta_id, guardado: x.guardado })),
    ),
  };
}

const mostrar = (c: Contexto, conta: ContaDoc, saldo: number, reservas: readonly ReservaDoc[]): Conta =>
  contaParaApi(conta, { saldo, guardado: guardadoNaConta(reservas, conta._id), padrao: conta._id === c.pessoa.conta_padrao_id && !conta.arquivada });

export async function contaComSaldo(c: Contexto, conta: ContaDoc): Promise<Conta> {
  const [saldos, reservas] = await Promise.all([saldosDasContas(c.d, [conta]), c.d.reservas.achar({ conta_id: conta._id })]);
  return mostrar(c, conta, saldos.get(conta._id) ?? 0, reservas);
}

export async function criarConta(c: Contexto, p: CorpoRecebido<'criarConta'>): Promise<Conta> {
  if (p.saldoInicialData && p.saldoInicialData > c.hoje) throw invalido({ saldoInicialData: 'Use a data de hoje ou uma que já passou.' });
  const contas = await c.d.contas.achar();
  const ja = contas.find((x) => x._id === p.id);
  if (ja) return contaComSaldo(c, ja);
  if (contas.length >= MAXIMO_DE_CONTAS) throw conflito(`São no máximo ${MAXIMO_DE_CONTAS} contas. Apague alguma que não usa mais.`);
  const doc = {
    _id: p.id ?? novoId(),
    nome: p.nome,
    tipo: p.tipo,
    instituicao: conferirInstituicao(p.instituicao),
    cor: p.cor ?? null,
    saldo_inicial: p.saldoInicial,
    saldo_inicial_data: p.saldoInicialData ?? c.hoje,
    incluir_no_saldo: p.incluirNoSaldo,
    arquivada: false,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
  let gravada: ContaDoc;
  try {
    gravada = await c.d.contas.inserir(doc);
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const outra = await c.d.contas.porId(doc._id);
    if (!outra) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    gravada = outra;
  }
  if (!contas.some((x) => x._id === c.pessoa.conta_padrao_id && !x.arquivada)) await trocarContaPadrao(c, gravada._id);
  return contaComSaldo(c, gravada);
}

async function trocarContaPadrao(c: Contexto, id: string | null): Promise<void> {
  await c.app.banco.acessos.mudarPessoa(c.pessoa._id, { $set: { conta_padrao_id: id, atualizado_em: c.agora } });
  c.pessoa.conta_padrao_id = id;
}

export async function mudarConta(c: Contexto, id: string, m: CorpoRecebido<'mudarConta'>): Promise<Conta> {
  if (m.saldoInicialData && m.saldoInicialData > c.hoje) throw invalido({ saldoInicialData: 'Use a data de hoje ou uma que já passou.' });
  const conta = await c.d.contas.porId(id);
  if (!conta) throw naoEncontrada('Essa conta');
  if (m.arquivada === true && !conta.arquivada) await tirarDeUso(c, conta, undefined);
  const $set: Partial<ContaDoc> = { atualizado_em: c.agora };
  if (m.nome !== undefined) $set.nome = m.nome;
  if (m.tipo !== undefined) $set.tipo = m.tipo;
  if (m.instituicao !== undefined) $set.instituicao = conferirInstituicao(m.instituicao);
  if (m.cor !== undefined) $set.cor = m.cor;
  if (m.saldoInicial !== undefined) $set.saldo_inicial = m.saldoInicial;
  if (m.saldoInicialData !== undefined) $set.saldo_inicial_data = m.saldoInicialData;
  if (m.incluirNoSaldo !== undefined) $set.incluir_no_saldo = m.incluirNoSaldo;
  if (m.arquivada !== undefined) $set.arquivada = m.arquivada;
  const nova = await c.d.contas.mudar({ _id: id }, { $set });
  if (!nova) throw naoEncontrada('Essa conta');
  return contaComSaldo(c, nova);
}

/**
 * Antes de arquivar ou apagar: o que ainda vai acontecer nesta conta precisa ir para outra. O que já
 * aconteceu fica onde está.
 */
async function tirarDeUso(c: Contexto, conta: ContaDoc, moverPara: string | undefined): Promise<void> {
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const outras = [...refs.contas.values()].filter((x) => x._id !== conta._id && !x.arquivada);
  if (outras.length === 0) throw conflito('Esta é a sua única conta. Crie outra antes de tirar esta.');
  if (moverPara === conta._id) throw invalido({ moverPara: 'Escolha outra conta.' });
  const destino = moverPara ? refs.conta(moverPara) : null;

  const [fixas, cartoes, reservas, pendentes] = await Promise.all([
    c.d.recorrencias.contar({ conta_id: conta._id, ...VIVAS(c.hoje) }),
    c.d.cartoes.contar({ conta_pagamento_id: conta._id, arquivado: false }),
    c.d.reservas.contar({ conta_id: conta._id, arquivada: false }),
    c.d.lancamentos.contar({ conta_id: conta._id, situacao: 'pendente' }),
  ]);
  const ligados = [
    fixas && plural(fixas, 'conta fixa', 'contas fixas'),
    cartoes && plural(cartoes, 'cartão', 'cartões'),
    reservas && plural(reservas, 'reserva', 'reservas'),
    pendentes && plural(pendentes, 'conta a pagar', 'contas a pagar'),
  ].filter((x): x is string => typeof x === 'string');
  if (ligados.length > 0 && !destino) {
    throw new ErroDaApi(409, 'precisa_mover', `${conta.nome} ainda é usada por ${juntarComE(ligados)}. Escolha para qual conta isso vai.`);
  }
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    await levarContasFixas(c, d, conta._id, destino && { conta_id: destino._id, cartao_id: null });
    if (destino) {
      const para = { $set: { conta_id: destino._id, atualizado_em: c.agora } };
      await d.cartoes.atualizarVarios({ conta_pagamento_id: conta._id }, { $set: { conta_pagamento_id: destino._id, atualizado_em: c.agora } });
      await d.reservas.atualizarVarios({ conta_id: conta._id, arquivada: false }, para);
      await d.lancamentos.atualizarVarios({ conta_id: conta._id, situacao: 'pendente' }, para);
    }
  });
  if (c.pessoa.conta_padrao_id === conta._id) await trocarContaPadrao(c, destino?._id ?? outras[0]?._id ?? null);
}

export async function apagarConta(c: Contexto, id: string, moverPara: string | undefined): Promise<'apagado' | 'arquivado'> {
  const conta = await c.d.contas.porId(id);
  if (!conta) throw naoEncontrada('Essa conta');
  if (!conta.arquivada) await tirarDeUso(c, conta, moverPara);
  if (await temHistorico(c.d, id)) {
    await c.d.contas.atualizarUm({ _id: id }, { $set: { arquivada: true, atualizado_em: c.agora } });
    return 'arquivado';
  }
  await c.d.contas.apagarUm({ _id: id });
  return 'apagado';
}

async function temHistorico(d: DadosDaPessoa, contaId: string): Promise<boolean> {
  const usos = await Promise.all([
    d.lancamentos.existe({ $or: [{ conta_id: contaId }, { conta_destino_id: contaId }] }),
    d.recorrencias.existe({ $or: [{ conta_id: contaId }, { 'anteriores.conta_id': contaId }] }),
    d.emprestimos.existe({ conta_id: contaId }),
    d.reservas.existe({ conta_id: contaId }),
    d.cartoes.existe({ conta_pagamento_id: contaId }),
    d.importacoes.existe({ conta_id: contaId }),
  ]);
  return usos.some(Boolean);
}

export async function ajustarSaldo(c: Contexto, id: string, p: CorpoRecebido<'ajustarSaldo'>): Promise<RespostaEnviada<'ajustarSaldo'>> {
  const idDoAjuste = p.id ?? novoId();
  const feito = await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const conta = await d.contas.segurar(id, c.agora);
    if (!conta) throw naoEncontrada('Essa conta');
    if (conta.arquivada) throw conflito('Esta conta está arquivada. Reative antes de ajustar.');
    const ja = await d.lancamentos.porId(idDoAjuste);
    if (ja) return { conta, doc: ja, diferenca: ja.sentido === 'entrada' ? ja.valor : -ja.valor };
    const saldo = (await saldosDasContas(d, [conta])).get(id) ?? 0;
    const diferenca = p.saldo - saldo;
    if (diferenca === 0) return { conta, doc: null, diferenca };
    const doc = await d.lancamentos.inserir(
      montarLancamento({
        _id: idDoAjuste,
        tipo: 'ajuste',
        sentido: diferenca > 0 ? 'entrada' : 'saida',
        descricao: 'Ajuste de saldo',
        valor: Math.abs(diferenca),
        data: c.hoje,
        situacao: 'pago',
        conta_id: id,
        criado_em: c.agora,
      }),
    );
    return { conta, doc, diferenca };
  });
  return { conta: await contaComSaldo(c, feito.conta), diferenca: feito.diferenca, lancamento: feito.doc ? lancamentoParaApi(feito.doc) : null };
}

export async function extratoDaConta(c: Contexto, id: string, mes: Mes = mesDe(c.hoje)): Promise<RespostaEnviada<'extratoDaConta'>> {
  const conta = await c.d.contas.porId(id);
  if (!conta) throw naoEncontrada('Essa conta');
  const [de, ate] = [primeiroDia(mes), ultimoDia(mes)];
  const daConta = { $or: [{ conta_id: id }, { conta_destino_id: id }] };
  type Extras = { antesS: SomaDaConta; antesT: SomaDaConta; doMes: LancamentoDoc; pendentes: LancamentoDoc };
  const antes = pedacosDoSaldo([conta], somarDias(de, -1));
  const [r, mostrada] = await Promise.all([
    c.d.juntar<Extras>({
      antesS: antes.saidasEEntradas,
      antesT: antes.transferidas,
      doMes: { de: 'lancamentos', etapas: [{ $match: { ...daConta, situacao: 'pago', data: { $gte: de, $lte: ate } } }] },
      pendentes: { de: 'lancamentos', etapas: [{ $match: { conta_id: id, situacao: 'pendente', data: { $lte: ate } } }] },
    }),
    contaComSaldo(c, conta),
  ]);
  const saldoNoInicio = somarSaldos([conta], { saidasEEntradas: r.antesS, transferidas: r.antesT }).get(id) ?? 0;
  let saldo = saldoNoInicio;
  let entradas = 0;
  let saidas = 0;
  const movimentos = r.doMes
    .sort(maisNovoPrimeiro)
    .reverse()
    .map((l) => {
      const contaNoSaldo = l.data >= conta.saldo_inicial_data;
      const efeito = efeitoNaConta({ sentido: l.sentido, valor: l.valor, pago: true, contaId: l.conta_id, contaDestinoId: l.conta_destino_id }, id);
      if (contaNoSaldo) {
        saldo += efeito;
        if (efeito > 0) entradas += efeito;
        else saidas -= efeito;
      }
      return { lancamento: lancamentoParaApi(l), efeito, saldoDepois: saldo, contaNoSaldo };
    })
    .reverse();
  return {
    conta: mostrada,
    mes,
    saldoNoInicio,
    entradas,
    saidas,
    saldoNoFim: saldo,
    movimentos,
    pendentes: r.pendentes.sort(maisNovoPrimeiro).reverse().map(lancamentoParaApi),
  };
}

export async function transferir(
  c: Contexto,
  p: CorpoRecebido<'transferir'>,
  origem: LancamentoDoc['origem'] = 'manual',
): Promise<{ doc: LancamentoDoc; repetido: boolean }> {
  if (p.data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const doc = montarTransferencia(c, refs, p, origem);
  try {
    return { doc: await c.d.lancamentos.inserir(doc), repetido: false };
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const [ja] = await acharRepetido(c, doc._id, null);
    return { doc: ja as LancamentoDoc, repetido: true };
  }
}

function montarTransferencia(c: Contexto, refs: Referencias, p: CorpoRecebido<'transferir'>, origem: LancamentoDoc['origem']) {
  const de = refs.conta(p.deContaId);
  const para = refs.conta(p.paraContaId);
  return montarLancamento({
    _id: p.id ?? novoId(),
    tipo: 'transferencia',
    sentido: 'saida',
    descricao: p.descricao ?? `${de.nome} para ${para.nome}`.slice(0, 80),
    valor: p.valor,
    data: p.data,
    situacao: 'pago',
    conta_id: de._id,
    conta_destino_id: para._id,
    observacao: p.observacao || null,
    origem,
    criado_em: c.agora,
  });
}
