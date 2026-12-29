import type { Document } from 'mongodb';
import type { CartaoDoc, LancamentoDoc, RecorrenciaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa, SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { BuscaRecebida, CorpoRecebido, Lancamento, OcorrenciaPrevista } from '../contrato/index.ts';
import { MESES_DE_ATRASO, type OcorrenciaDeRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../dominio/compromissos.ts';
import { type Data, type Mes, maiorData, mesDe, primeiroDia, somarMeses, somarMesesNaData, ultimoDia } from '../dominio/datas.ts';
import { lerDinheiro } from '../dominio/dinheiro.ts';
import { normalizarEstabelecimento } from '../dominio/estabelecimento.ts';
import { faturaDaCompra } from '../dominio/fatura.ts';
import { type EscopoDeEdicao, dataDeslocada, gerarParcelas, parcelaNoEscopo } from '../dominio/parcelas.ts';
import { ocorrenciaDaChave } from '../dominio/recorrencias.ts';
import { regexDeBusca, simplificar } from '../dominio/texto.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada, naoEncontrado } from '../util/erros.ts';
import { idDerivado, novoId } from '../util/ids.ts';
import { type Aprendizado, aprender } from './aprendizado.ts';
import { cicloDoCartao, lancamentoParaApi, recorrenciaParaCaixa } from './conversoes.ts';
import { RECORRENCIAS_VIVAS, type Referencias, carregarReferencias } from './referencias.ts';

export type OrigemDoLancamento = LancamentoDoc['origem'];
export type PedidoDeLancamento = CorpoRecebido<'criarLancamento'>;

/** Todos os campos de um lançamento, com o padrão de cada um. */
export function montarLancamento(
  campos: Pick<LancamentoDoc, '_id' | 'tipo' | 'sentido' | 'descricao' | 'valor' | 'data' | 'situacao' | 'criado_em'> & Partial<Omit<LancamentoDoc, 'usuario_id'>>,
): SemDono<LancamentoDoc> {
  return {
    estabelecimento: normalizarEstabelecimento(campos.descricao),
    conta_id: null,
    conta_destino_id: null,
    cartao_id: null,
    cartao_titular_id: null,
    fatura_ref: null,
    categoria_id: null,
    observacao: null,
    origem: 'manual',
    parcela: null,
    recorrencia_id: null,
    ocorrencia: null,
    emprestimo_id: null,
    emprestimo_papel: null,
    importacao_id: null,
    identificador_externo: null,
    revisar: false,
    motivo_revisar: null,
    atualizado_em: campos.criado_em,
    ...campos,
  };
}

const erroDeDataFutura = () =>
  invalido({ data: 'Essa data ainda não chegou. Deixe como "a pagar" ou use a data de hoje.' });

/** Pago só vale para o que já aconteceu: senão o saldo de hoje contaria dinheiro de amanhã. */
export function situacaoEmConta(pago: boolean | undefined, data: Data, hoje: Data): 'pago' | 'pendente' {
  if (pago === undefined) return data <= hoje ? 'pago' : 'pendente';
  if (pago && data > hoje) throw erroDeDataFutura();
  return pago ? 'pago' : 'pendente';
}

/**
 * Em que dia uma conta "a pagar" foi paga, quando a pessoa só diz que pagou. Vale a data dela. Vira
 * hoje se ainda não tinha chegado, ou se é mais antiga que o saldo informado: ela estava em aberto
 * naquele dia, então o dinheiro saiu depois e precisa aparecer no saldo.
 */
export function diaDoPagamento(data: Data, saldoInicialData: Data | undefined, hoje: Data): Data {
  return data > hoje || (saldoInicialData !== undefined && data < saldoInicialData) ? hoje : data;
}

/** Onde a compra é paga: na conta ou na fatura de um cartão. */
export function formaDePagar(
  refs: Referencias,
  p: { contaId?: string | null | undefined; cartaoId?: string | null | undefined; data: Data; faturaRef?: Mes | null | undefined },
): Pick<LancamentoDoc, 'conta_id' | 'cartao_id' | 'cartao_titular_id' | 'fatura_ref'> {
  if (p.cartaoId) {
    const cartao = refs.cartao(p.cartaoId);
    const titular = refs.titular(cartao);
    return {
      conta_id: null,
      cartao_id: cartao._id,
      cartao_titular_id: titular._id,
      fatura_ref: p.faturaRef ?? faturaDaCompra(p.data, cicloDoCartao(titular)),
    };
  }
  const conta = p.contaId ? refs.conta(p.contaId) : refs.contaPadrao();
  return { conta_id: conta._id, cartao_id: null, cartao_titular_id: null, fatura_ref: null };
}

export interface ResultadoDaGravacao {
  docs: LancamentoDoc[];
  repetido: boolean;
  aprendizado: Aprendizado | null;
}

/** Grava um gasto ou uma entrada, com todas as parcelas. Mandar duas vezes o mesmo id não duplica. */
export async function criarLancamento(
  c: Contexto,
  pedido: PedidoDeLancamento,
  extras: { origem?: OrigemDoLancamento; revisar?: string | null; aprenderCategoria?: boolean } = {},
): Promise<ResultadoDaGravacao> {
  const id = pedido.id ?? novoId();
  const estabelecimento = normalizarEstabelecimento(pedido.descricao);
  const { refs, extras: ja } = await carregarReferencias<{ gravados: LancamentoDoc; recorrencias: RecorrenciaDoc }>(c.d, c.pessoa, {
    estabelecimentos: [estabelecimento],
    extras: {
      gravados: { de: 'lancamentos', etapas: [{ $match: { $or: [{ _id: id }, { 'parcela.grupo_id': id }] } }] },
      recorrencias: { de: 'recorrencias', etapas: [{ $match: { _id: pedido.recorrencia?.id ?? null } }] },
    },
  });
  if (ja.gravados.length > 0) return { docs: emOrdem(ja.gravados), repetido: true, aprendizado: null };

  const sugestao = refs.sugerir(pedido.descricao, pedido.tipo);
  const categoriaId = pedido.categoriaId ? refs.categoria(pedido.categoriaId, pedido.tipo)._id : (sugestao?.categoriaId ?? null);
  if (pedido.recorrencia) {
    const rec = ja.recorrencias[0];
    if (!rec) throw naoEncontrado('Essa conta fixa');
    if (rec.tipo !== pedido.tipo) throw invalido({ recorrencia: 'Essa conta fixa não combina com este lançamento.' });
    if (!ocorrenciaDaChave(recorrenciaParaCaixa(rec), pedido.recorrencia.ocorrencia)) throw naoEncontrada('Essa cobrança');
  }

  const docs = documentosDoPedido(c, refs, { ...pedido, categoriaId }, id, { origem: extras.origem ?? 'manual', revisar: extras.revisar ?? null });
  let gravados: LancamentoDoc[];
  try {
    gravados = await inserirTudoOuNada(c, docs);
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    return { docs: await acharRepetido(c, id, pedido.recorrencia ?? null), repetido: true, aprendizado: null };
  }

  const corrigiu = pedido.categoriaId && extras.aprenderCategoria !== false && sugestao?.categoriaId !== categoriaId;
  const aprendizado =
    corrigiu && categoriaId
      ? await aprender(c.d, { estabelecimento, categoriaId, tipo: pedido.tipo, menos: gravados.map((g) => g._id), agora: c.agora })
      : null;
  return { docs: gravados, repetido: false, aprendizado };
}

/** O pedido vira um documento ou, se for parcelado, um por parcela. Nada é gravado aqui. */
export function documentosDoPedido(
  c: Contexto,
  refs: Referencias,
  pedido: PedidoDeLancamento,
  id: string,
  extras: { origem: OrigemDoLancamento; revisar: string | null },
): SemDono<LancamentoDoc>[] {
  const comum = {
    tipo: pedido.tipo,
    sentido: pedido.tipo === 'receita' || pedido.estorno ? ('entrada' as const) : ('saida' as const),
    descricao: pedido.descricao,
    categoria_id: pedido.categoriaId ?? null,
    observacao: pedido.observacao || null,
    origem: extras.origem,
    revisar: extras.revisar !== null,
    motivo_revisar: extras.revisar,
    criado_em: c.agora,
  };
  if (pedido.parcelas) return montarParcelas(c, refs, pedido, id, comum);
  const forma = formaDePagar(refs, pedido);
  return [
    montarLancamento({
      ...comum,
      ...forma,
      _id: id,
      valor: pedido.valor,
      data: pedido.data,
      situacao: forma.cartao_id ? 'na_fatura' : situacaoEmConta(pedido.pago, pedido.data, c.hoje),
      recorrencia_id: pedido.recorrencia?.id ?? null,
      ocorrencia: pedido.recorrencia?.ocorrencia ?? null,
    }),
  ];
}

function montarParcelas(
  c: Contexto,
  refs: Referencias,
  pedido: PedidoDeLancamento,
  id: string,
  comum: Pick<LancamentoDoc, 'tipo' | 'sentido' | 'descricao' | 'categoria_id' | 'observacao' | 'origem' | 'revisar' | 'motivo_revisar' | 'criado_em'>,
): SemDono<LancamentoDoc>[] {
  const { quantidade, aPartirDa } = pedido.parcelas ?? { quantidade: 1, aPartirDa: 1 };
  if (pedido.valor < quantidade) throw invalido({ valor: 'O valor é pequeno demais para tantas parcelas.' });
  // A fatura escolhida é a da primeira parcela registrada; a conta volta até a parcela 1.
  const forma = formaDePagar(refs, { ...pedido, faturaRef: pedido.faturaRef ? somarMeses(pedido.faturaRef, 1 - aPartirDa) : null });
  return gerarParcelas({
    valorTotal: pedido.valor,
    quantidade,
    dataDaCompra: pedido.data,
    primeiraFatura: forma.fatura_ref,
    aPartirDa,
  }).map((p) =>
    montarLancamento({
      ...comum,
      ...forma,
      _id: idDerivado('parcela', c.d.usuarioId, id, p.numero),
      valor: p.valor,
      data: p.data,
      fatura_ref: p.faturaRef,
      situacao: forma.cartao_id ? 'na_fatura' : p.data > c.hoje ? 'pendente' : situacaoEmConta(pedido.pago, p.data, c.hoje),
      parcela: { grupo_id: id, numero: p.numero, total: p.total, data_da_compra: pedido.data },
    }),
  );
}

/** Um só vai direto; vários vão numa transação, para nunca ficar meia compra gravada. */
export async function inserirTudoOuNada(c: Contexto, docs: readonly SemDono<LancamentoDoc>[]): Promise<LancamentoDoc[]> {
  if (docs.length === 1 && docs[0]) return [await c.d.lancamentos.inserir(docs[0])];
  return c.app.banco.transacao((t) => t.dados(c.d.usuarioId).lancamentos.inserirVarios(docs));
}

/** Outro pedido igual chegou primeiro: devolve o que ele gravou. */
export async function acharRepetido(c: Contexto, id: string, recorrencia: { id: string; ocorrencia: string } | null): Promise<LancamentoDoc[]> {
  const mesmos = await c.d.lancamentos.achar({ $or: [{ _id: id }, { 'parcela.grupo_id': id }] });
  if (mesmos.length > 0) return emOrdem(mesmos);
  if (recorrencia) {
    const daOcorrencia = await c.d.lancamentos.acharUm({ recorrencia_id: recorrencia.id, ocorrencia: recorrencia.ocorrencia });
    if (daOcorrencia) return [daOcorrencia];
  }
  throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
}

const emOrdem = (docs: LancamentoDoc[]): LancamentoDoc[] => docs.sort((a, b) => (a.parcela?.numero ?? 0) - (b.parcela?.numero ?? 0));

export async function exigirLancamento(d: DadosDaPessoa, id: string): Promise<LancamentoDoc> {
  const doc = await d.lancamentos.porId(id);
  if (!doc) throw naoEncontrado('Esse lançamento');
  return doc;
}

const doGrupo = async (d: DadosDaPessoa, doc: LancamentoDoc): Promise<LancamentoDoc[]> =>
  doc.parcela ? emOrdem(await d.lancamentos.achar({ 'parcela.grupo_id': doc.parcela.grupo_id })) : [];

export async function verLancamento(c: Contexto, id: string): Promise<{ lancamento: Lancamento; parcelas: Lancamento[] }> {
  const doc = await exigirLancamento(c.d, id);
  return { lancamento: lancamentoParaApi(doc), parcelas: (await doGrupo(c.d, doc)).map(lancamentoParaApi) };
}

// ---------------------------------------------------------------------------
// Mudar
// ---------------------------------------------------------------------------

type Mudanca = CorpoRecebido<'mudarLancamento'>;

/** O que dá para mudar em cada tipo. O resto muda na tela própria (empréstimo, cartão, conta). */
const PODE_MUDAR: Record<LancamentoDoc['tipo'], readonly (keyof Mudanca)[]> = {
  despesa: ['descricao', 'valor', 'data', 'pago', 'contaId', 'cartaoId', 'categoriaId', 'observacao', 'faturaRef', 'revisar'],
  receita: ['descricao', 'valor', 'data', 'pago', 'contaId', 'categoriaId', 'observacao', 'revisar'],
  transferencia: ['descricao', 'valor', 'data', 'contaId', 'contaDestinoId', 'observacao'],
  pagamento_fatura: ['valor', 'data', 'contaId', 'observacao', 'faturaRef', 'revisar'],
  emprestimo: ['valor', 'data', 'contaId', 'observacao'],
  ajuste: ['descricao', 'observacao'],
};
const NOME_DO_CAMPO: Partial<Record<keyof Mudanca, string>> = {
  pago: 'se está pago', contaId: 'a conta', cartaoId: 'o cartão', contaDestinoId: 'a conta de destino', categoriaId: 'a categoria', faturaRef: 'a fatura', valor: 'o valor', data: 'a data',
};

export async function mudarLancamento(c: Contexto, id: string, mudanca: Mudanca): Promise<ResultadoDaGravacao> {
  const { escopo, ...campos } = mudanca;
  const { refs, extras } = await carregarReferencias<{ doc: LancamentoDoc }>(c.d, c.pessoa, {
    extras: { doc: { de: 'lancamentos', etapas: [{ $match: { _id: id } }] } },
  });
  const doc = extras.doc[0];
  if (!doc) throw naoEncontrado('Esse lançamento');
  if (doc.emprestimo_papel === 'inicial') throw conflito('Este lançamento é o começo de um empréstimo. Mude em Empréstimos.');
  for (const campo of Object.keys(campos) as (keyof typeof campos)[]) {
    if (campos[campo] !== undefined && !PODE_MUDAR[doc.tipo].includes(campo)) {
      throw invalido({ [campo]: `Aqui não dá para mudar ${NOME_DO_CAMPO[campo] ?? campo}.` });
    }
  }
  if (campos.contaId && campos.cartaoId) throw invalido({ cartaoId: 'Escolha a conta ou o cartão, não os dois.' });
  if (campos.contaId) refs.conta(campos.contaId, { arquivada: campos.contaId === doc.conta_id });
  if (campos.cartaoId) refs.cartao(campos.cartaoId, { arquivado: campos.cartaoId === doc.cartao_id });
  if (campos.categoriaId && (doc.tipo === 'despesa' || doc.tipo === 'receita')) {
    refs.categoria(campos.categoriaId, doc.tipo, { arquivada: campos.categoriaId === doc.categoria_id });
  }
  if (campos.contaDestinoId) refs.conta(campos.contaDestinoId, { arquivada: campos.contaDestinoId === doc.conta_destino_id });
  if (doc.tipo === 'transferencia' && (campos.contaId ?? doc.conta_id) === (campos.contaDestinoId ?? doc.conta_destino_id)) {
    throw invalido({ contaDestinoId: 'Escolha duas contas diferentes.' });
  }
  if (campos.faturaRef && !(campos.cartaoId ?? (campos.contaId ? null : doc.cartao_titular_id))) {
    throw invalido({ faturaRef: 'Só compra no cartão fica em fatura.' });
  }
  if (doc.tipo === 'emprestimo' && campos.valor !== undefined) await conferirPagamentoDeEmprestimo(c, doc, campos.valor);

  const alvos = doc.parcela && escopo !== 'esta' ? (await doGrupo(c.d, doc)).filter((p) => noEscopo(p, doc, escopo)) : [doc];
  const novos = alvos.map((alvo) => aplicarMudanca(c, refs, alvo, doc, campos));
  if (campos.data && doc.parcela && escopo === 'todas') {
    const data_da_compra = dataDeslocada(campos.data, doc.parcela.numero, 1);
    for (const n of novos) if (n.parcela) n.parcela = { ...n.parcela, data_da_compra };
  }
  await gravarMudancas(c, alvos, novos);

  const mudouCategoria = campos.categoriaId !== undefined && campos.categoriaId !== doc.categoria_id;
  const aprendizado =
    mudouCategoria && campos.categoriaId && (doc.tipo === 'despesa' || doc.tipo === 'receita')
      ? await aprender(c.d, {
          estabelecimento: novos[0]?.estabelecimento ?? doc.estabelecimento,
          categoriaId: campos.categoriaId,
          tipo: doc.tipo,
          menos: novos.map((n) => n._id),
          agora: c.agora,
        })
      : null;
  return { docs: novos, repetido: false, aprendizado };
}

const noEscopo = (p: LancamentoDoc, editado: LancamentoDoc, escopo: EscopoDeEdicao): boolean =>
  parcelaNoEscopo(p.parcela?.numero ?? 0, editado.parcela?.numero ?? 0, escopo);

/** Como cada lançamento fica. Nas parcelas, data e fatura andam juntas, mês a mês. */
function aplicarMudanca(c: Contexto, refs: Referencias, alvo: LancamentoDoc, editado: LancamentoDoc, m: Omit<Mudanca, 'escopo'>): LancamentoDoc {
  const novo: LancamentoDoc = { ...alvo, atualizado_em: c.agora };
  const numero = alvo.parcela?.numero ?? 0;
  const base = editado.parcela?.numero ?? 0;
  if (m.descricao !== undefined) {
    novo.descricao = m.descricao;
    novo.estabelecimento = normalizarEstabelecimento(m.descricao);
  }
  if (m.valor !== undefined) novo.valor = m.valor;
  if (m.data !== undefined) novo.data = alvo._id === editado._id ? m.data : dataDeslocada(m.data, base, numero);
  if (m.categoriaId !== undefined) novo.categoria_id = m.categoriaId;
  if (m.observacao !== undefined) novo.observacao = m.observacao || null;
  if (m.contaDestinoId !== undefined) novo.conta_destino_id = m.contaDestinoId;
  if (m.revisar === false) {
    novo.revisar = false;
    novo.motivo_revisar = null;
  }

  if (alvo.tipo === 'pagamento_fatura') {
    if (m.contaId !== undefined) novo.conta_id = m.contaId;
    if (m.faturaRef !== undefined) novo.fatura_ref = m.faturaRef;
  } else {
    const cartaoId = m.cartaoId ?? (m.contaId ? null : alvo.cartao_id);
    if (cartaoId) {
      const cartao = refs.cartao(cartaoId, { arquivado: true });
      const titular = refs.titular(cartao);
      novo.conta_id = null;
      novo.cartao_id = cartao._id;
      novo.cartao_titular_id = titular._id;
      novo.situacao = 'na_fatura';
      const mudouAFatura = m.data !== undefined || cartao._id !== alvo.cartao_id;
      if (m.faturaRef !== undefined) novo.fatura_ref = somarMeses(m.faturaRef, numero - base);
      else if (mudouAFatura) {
        const primeira = m.data ?? editado.data;
        novo.fatura_ref = somarMeses(faturaDaCompra(primeira, cicloDoCartao(titular)), numero - base);
      }
    } else {
      if (m.contaId !== undefined) novo.conta_id = m.contaId;
      if (alvo.cartao_id !== null) {
        novo.cartao_id = null;
        novo.cartao_titular_id = null;
        novo.fatura_ref = null;
        novo.situacao = novo.data <= c.hoje ? 'pago' : 'pendente';
      }
      // Das outras parcelas, a que ainda não venceu continua a pagar.
      const pagaAgora = alvo.situacao === 'pendente' && (alvo._id === editado._id || alvo.data <= c.hoje);
      if (m.pago === true && m.data === undefined && pagaAgora) {
        novo.data = diaDoPagamento(alvo.data, refs.contas.get(novo.conta_id ?? '')?.saldo_inicial_data, c.hoje);
      }
      if (m.pago !== undefined) novo.situacao = alvo._id === editado._id ? situacaoEmConta(m.pago, novo.data, c.hoje) : m.pago && novo.data <= c.hoje ? 'pago' : 'pendente';
      else if (novo.situacao === 'pago' && novo.data > c.hoje) {
        // Mudou para uma data que ainda não chegou: volta a ser "a pagar". Transferência não tem esse estado.
        if (alvo.tipo !== 'despesa' && alvo.tipo !== 'receita') throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
        novo.situacao = 'pendente';
      }
    }
  }
  if (alvo.tipo === 'pagamento_fatura' && novo.data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  return novo;
}

async function gravarMudancas(c: Contexto, antes: readonly LancamentoDoc[], depois: readonly LancamentoDoc[]): Promise<void> {
  const mudancas = depois.map((novo, i) => {
    const velho = antes[i] as LancamentoDoc;
    const $set: Record<string, unknown> = {};
    for (const campo of Object.keys(novo) as (keyof LancamentoDoc)[]) {
      if (campo !== '_id' && campo !== 'usuario_id' && novo[campo] !== velho[campo]) $set[campo] = novo[campo];
    }
    return { id: novo._id, mudanca: { $set } };
  });
  if (mudancas.length === 1) {
    const [unica] = mudancas;
    if (unica && !(await c.d.lancamentos.atualizarUm({ _id: unica.id }, unica.mudanca))) throw naoEncontrado('Esse lançamento');
    return;
  }
  await c.app.banco.transacao((t) => t.dados(c.d.usuarioId).lancamentos.atualizarCadaUm(mudancas));
}

async function conferirPagamentoDeEmprestimo(c: Contexto, doc: LancamentoDoc, valor: number): Promise<void> {
  const [emprestimo, pagos] = await Promise.all([
    c.d.emprestimos.porId(doc.emprestimo_id ?? ''),
    c.d.lancamentos.achar({ emprestimo_id: doc.emprestimo_id, emprestimo_papel: 'pagamento', _id: { $ne: doc._id } }, { projection: { valor: 1 } }),
  ]);
  const outros = pagos.reduce((s, p) => s + p.valor, 0);
  if (emprestimo && outros + valor > emprestimo.total) throw invalido({ valor: 'Passa do que falta neste empréstimo.' });
}

// ---------------------------------------------------------------------------
// Apagar e desfazer
// ---------------------------------------------------------------------------

const UM_DIA = 86_400_000;

export async function apagarLancamentos(c: Contexto, ids: readonly string[], escopo: EscopoDeEdicao): Promise<{ quantidade: number; desfazerId: string | null }> {
  const pedidos = await c.d.lancamentos.achar({ _id: { $in: [...ids] } });
  if (pedidos.length === 0) throw naoEncontrado('Esse lançamento');
  const [primeiro] = pedidos;
  const alvos = ids.length === 1 && primeiro?.parcela && escopo !== 'esta' ? (await doGrupo(c.d, primeiro)).filter((p) => noEscopo(p, primeiro, escopo)) : pedidos;
  if (alvos.some((a) => a.emprestimo_papel === 'inicial')) {
    throw conflito('Este lançamento é o começo de um empréstimo. Para tirar, apague o empréstimo.');
  }

  // Conta fixa que se lança sozinha voltaria na próxima leitura: marca o mês como pulado.
  const comRecorrencia = alvos.filter((a) => a.recorrencia_id !== null);
  const desfazerId = novoId();
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const puladas: { recorrencia_id: string; ocorrencia: string }[] = [];
    if (comRecorrencia.length > 0) {
      const recorrencias = await d.recorrencias.achar({ _id: { $in: comRecorrencia.map((a) => a.recorrencia_id as string) } });
      for (const a of comRecorrencia) {
        const rec = recorrencias.find((r) => r._id === a.recorrencia_id);
        const ocorrencia = a.ocorrencia as string;
        if (!rec || !lancaSozinha(rec, ocorrencia)) continue;
        puladas.push({ recorrencia_id: rec._id, ocorrencia });
        await marcarPulada(d, rec, ocorrencia, true, c.agora);
      }
    }
    await d.lancamentos.apagarVarios({ _id: { $in: alvos.map((a) => a._id) } });
    await d.lixeira.inserir({ _id: desfazerId, lancamentos: alvos, puladas, criado_em: c.agora, expira_em: new Date(c.agora.getTime() + UM_DIA) });
  });
  return { quantidade: alvos.length, desfazerId };
}

/** Automática ou no cartão: o app lança sem perguntar. Vale o cadastro dela, não onde este lançamento foi pago. */
function lancaSozinha(rec: RecorrenciaDoc, ocorrencia: string): boolean {
  return rec.automatica || (ocorrenciaDaChave(recorrenciaParaCaixa(rec), ocorrencia)?.dados.cartaoId ?? null) !== null;
}

/** Marca ou desmarca uma ocorrência como pulada, sem perder valor ou data já mudados. */
export async function marcarPulada(d: DadosDaPessoa, rec: RecorrenciaDoc, ocorrencia: string, pulada: boolean, agora: Date): Promise<void> {
  const atual = rec.excecoes.find((e) => e.ocorrencia === ocorrencia) ?? { ocorrencia, pulada: false, valor: null, data: null };
  const nova = { ...atual, pulada };
  const outras = rec.excecoes.filter((e) => e.ocorrencia !== ocorrencia);
  rec.excecoes = nova.pulada || nova.valor !== null || nova.data !== null ? [...outras, nova] : outras;
  await d.recorrencias.atualizarUm({ _id: rec._id }, { $set: { excecoes: rec.excecoes, atualizado_em: agora } });
}

export async function desfazerApagar(c: Contexto, desfazerId: string): Promise<number> {
  try {
    return await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      const guardado = await d.lixeira.porId(desfazerId);
      if (!guardado || guardado.expira_em <= c.agora) throw naoEncontrado('O que foi apagado');
      await d.lixeira.apagarUm({ _id: desfazerId });
      for (const p of guardado.puladas) {
        const rec = await d.recorrencias.porId(p.recorrencia_id);
        if (rec) await marcarPulada(d, rec, p.ocorrencia, false, c.agora);
      }
      const { refs } = await carregarReferencias(d, c.pessoa);
      const ids = (campo: 'recorrencia_id' | 'emprestimo_id') => [...new Set(guardado.lancamentos.flatMap((l) => l[campo] ?? []))];
      const recorrencias = new Set((await d.recorrencias.achar({ _id: { $in: ids('recorrencia_id') } }, { projection: { _id: 1 } })).map((r) => r._id));
      const emprestimos = new Set((await d.emprestimos.achar({ _id: { $in: ids('emprestimo_id') } }, { projection: { _id: 1 } })).map((e) => e._id));
      await d.lancamentos.inserirVarios(guardado.lancamentos.map((l) => semReferenciaPerdida(l, refs, recorrencias, emprestimos)));
      return guardado.lancamentos.length;
    });
  } catch (erro) {
    if (ehRepetido(erro)) throw conflito('Não dá para desfazer: esse lançamento já existe de novo.');
    throw erro;
  }
}

/** Enquanto estava na lixeira, a conta ou a categoria pode ter sumido. */
function semReferenciaPerdida(l: LancamentoDoc, refs: Referencias, recorrencias: ReadonlySet<string>, emprestimos: ReadonlySet<string>): SemDono<LancamentoDoc> {
  const { usuario_id: _, ...doc } = l;
  if (doc.emprestimo_id !== null && !emprestimos.has(doc.emprestimo_id)) throw conflito('O empréstimo deste pagamento não existe mais.');
  if (doc.recorrencia_id !== null && !recorrencias.has(doc.recorrencia_id)) {
    doc.recorrencia_id = null;
    doc.ocorrencia = null;
  }
  if (doc.conta_id !== null && !refs.contas.has(doc.conta_id)) doc.conta_id = refs.contaPadrao()._id;
  if (doc.conta_destino_id !== null && !refs.contas.has(doc.conta_destino_id)) throw conflito('A conta desta transferência não existe mais.');
  if (doc.cartao_titular_id !== null && !refs.cartoes.has(doc.cartao_titular_id)) throw conflito('O cartão deste lançamento não existe mais.');
  if (doc.cartao_id !== null && !refs.cartoes.has(doc.cartao_id)) doc.cartao_id = doc.cartao_titular_id;
  if (doc.categoria_id !== null && !refs.categorias.has(doc.categoria_id)) {
    doc.categoria_id = doc.tipo === 'despesa' || doc.tipo === 'receita' ? refs.categoriaOutros(doc.tipo) : null;
  }
  return doc;
}

export async function mudarVarios(c: Contexto, pedido: CorpoRecebido<'mudarVariosLancamentos'>): Promise<{ alterados: number; desfazerId: string | null }> {
  const ids = [...new Set(pedido.ids)];
  const { acao } = pedido;
  if (acao.tipo === 'apagar') {
    const r = await apagarLancamentos(c, ids, 'esta');
    return { alterados: r.quantidade, desfazerId: r.desfazerId };
  }
  const docs = await c.d.lancamentos.achar({ _id: { $in: ids } }, { projection: { tipo: 1, situacao: 1, data: 1, conta_id: 1 } });
  if (docs.length === 0) throw naoEncontrado('Esse lançamento');
  if (acao.tipo === 'conferir') {
    return { alterados: await c.d.lancamentos.atualizarVarios({ _id: { $in: ids }, revisar: true }, { $set: { revisar: false, motivo_revisar: null, atualizado_em: c.agora } }), desfazerId: null };
  }
  if (acao.tipo === 'categorizar') {
    const categoria = await c.d.categorias.porId(acao.categoriaId);
    if (!categoria) throw new ErroDaApi(404, 'nao_encontrado', 'Essa categoria não foi encontrada. Pode ter sido apagada em outro aparelho.');
    const alterados = await c.d.lancamentos.atualizarVarios({ _id: { $in: ids }, tipo: categoria.tipo }, { $set: { categoria_id: categoria._id, atualizado_em: c.agora } });
    if (alterados === 0 && !docs.some((x) => x.tipo === categoria.tipo)) {
      throw invalido({ categoriaId: categoria.tipo === 'despesa' ? 'Essa categoria é só para gastos.' : 'Essa categoria é só para entradas.' });
    }
    return { alterados, desfazerId: null };
  }
  const pendentes = docs.filter((x) => x.situacao === 'pendente');
  const contas = new Map((await c.d.contas.achar({}, { projection: { saldo_inicial_data: 1 } })).map((k) => [k._id, k.saldo_inicial_data]));
  await c.d.lancamentos.atualizarCadaUm(
    pendentes.map((x) => ({
      id: x._id,
      mudanca: { $set: { situacao: 'pago', data: diaDoPagamento(x.data, contas.get(x.conta_id ?? ''), c.hoje), atualizado_em: c.agora } },
    })),
  );
  return { alterados: pendentes.length, desfazerId: null };
}

// ---------------------------------------------------------------------------
// Listar
// ---------------------------------------------------------------------------

type Busca = BuscaRecebida<'listarLancamentos'>;

const escreverCursor = (l: LancamentoDoc): string => Buffer.from(JSON.stringify([l.data, l.criado_em.getTime(), l._id])).toString('base64url');

function lerCursor(cursor: string): Document {
  try {
    const [data, criado, id] = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as [unknown, unknown, unknown];
    if (typeof data !== 'string' || typeof criado !== 'number' || typeof id !== 'string') throw new Error('cursor');
    const em = new Date(criado);
    return { $or: [{ data: { $lt: data } }, { data, criado_em: { $lt: em } }, { data, criado_em: em, _id: { $lt: id } }] };
  } catch {
    throw invalido({ cursor: 'Recarregue a lista.' });
  }
}

/** Mês da lista igual ao mês dos "gastos do mês", para os totais baterem. */
export function filtroDoMes(c: Contexto, mes: Mes): Document {
  const datas = { $gte: primeiroDia(mes), $lte: ultimoDia(mes) };
  if (c.pessoa.mes_do_cartao === 'compra') return { data: datas };
  return { $or: [{ cartao_id: null, data: datas }, { cartao_id: { $type: 'string' }, fatura_ref: mes }] };
}

export function filtroDaBusca(texto: string): Document {
  const regex = { $regex: regexDeBusca(texto), $options: 'i' };
  const valor = /^[r$\s\d.,]+$/i.test(texto) ? lerDinheiro(texto) : null;
  return { $or: [{ descricao: regex }, { observacao: regex }, ...(valor ? [{ valor }] : [])] };
}

export async function listarLancamentos(c: Contexto, busca: Busca) {
  const partes: Document[] = [];
  if (busca.mes) partes.push(filtroDoMes(c, busca.mes));
  if (busca.de) partes.push({ data: { $gte: busca.de } });
  if (busca.ate) partes.push({ data: { $lte: busca.ate } });
  if (busca.busca) partes.push(filtroDaBusca(busca.busca));
  if (busca.tipo) partes.push({ tipo: busca.tipo });
  if (busca.contaId) partes.push({ $or: [{ conta_id: busca.contaId }, { conta_destino_id: busca.contaId }] });
  if (busca.cartaoId) partes.push({ $or: [{ cartao_id: busca.cartaoId }, { cartao_titular_id: busca.cartaoId }] });
  if (busca.situacao === 'atrasado') partes.push({ situacao: 'pendente', data: { $lt: c.hoje } });
  else if (busca.situacao) partes.push({ situacao: busca.situacao });
  if (busca.revisar) partes.push({ revisar: busca.revisar === 'sim' });
  let categorias: string[] | null = null;
  if (busca.categoriaId === 'sem') partes.push({ categoria_id: null, tipo: { $in: ['despesa', 'receita'] } });
  else if (busca.categoriaId) {
    const filhas = await c.d.categorias.achar({ mae_id: busca.categoriaId }, { projection: { _id: 1 } });
    categorias = [busca.categoriaId, ...filhas.map((f) => f._id)];
    partes.push({ categoria_id: { $in: categorias } });
  }

  const filtro: Document = partes.length > 0 ? { $and: partes } : {};
  const primeira = !busca.cursor;
  const comPrevistas = primeira && busca.mes !== undefined && busca.revisar === undefined && busca.situacao !== 'pago' && busca.situacao !== 'na_fatura' && busca.categoriaId !== 'sem' && (busca.tipo === undefined || busca.tipo === 'despesa' || busca.tipo === 'receita');
  const inicioDasPrevistas = somarMesesNaData(c.hoje, -MESES_DE_ATRASO);
  const r = await c.d.juntar<{
    itens: LancamentoDoc;
    resumo: { _id: null; quantidade: number; entradas: number; saidas: number };
    recorrencias: RecorrenciaDoc;
    cartoes: CartaoDoc;
    resolvidas: { recorrencia_id: string; ocorrencia: string };
  }>({
    itens: {
      de: 'lancamentos',
      etapas: [{ $match: busca.cursor ? { $and: [...partes, lerCursor(busca.cursor)] } : filtro }, { $sort: { data: -1, criado_em: -1, _id: -1 } }, { $limit: busca.limite + 1 }],
    },
    ...(primeira ? { resumo: { de: 'lancamentos', etapas: [{ $match: filtro }, { $group: RESUMO }] } } : {}),
    ...(comPrevistas
      ? {
          recorrencias: RECORRENCIAS_VIVAS,
          cartoes: { de: 'cartoes' },
          resolvidas: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(inicioDasPrevistas) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }] },
        }
      : {}),
  } as never);

  // A união de consultas não garante a ordem: arruma aqui.
  r.itens.sort(maisNovoPrimeiro);
  const itens = r.itens.slice(0, busca.limite);
  const ultimo = itens.at(-1);
  const total = r.resumo?.[0];
  return {
    itens: itens.map(lancamentoParaApi),
    proximoCursor: r.itens.length > busca.limite && ultimo ? escreverCursor(ultimo) : null,
    previstas: comPrevistas && busca.mes ? previstasDaLista(c, busca, busca.mes, categorias, r, inicioDasPrevistas) : [],
    resumo: primeira ? { quantidade: total?.quantidade ?? 0, entradas: total?.entradas ?? 0, saidas: total?.saidas ?? 0 } : null,
  };
}

/** A mesma ordem do índice: data, hora em que foi anotado e id, do mais novo para o mais antigo. */
export function maisNovoPrimeiro(a: LancamentoDoc, b: LancamentoDoc): number {
  if (a.data !== b.data) return a.data < b.data ? 1 : -1;
  return b.criado_em.getTime() - a.criado_em.getTime() || (a._id < b._id ? 1 : -1);
}

const RESUMO: Document = {
  _id: null,
  quantidade: { $sum: 1 },
  entradas: { $sum: { $cond: [{ $eq: ['$tipo', 'receita'] }, '$valor', 0] } },
  // Transferência e pagamento de fatura não entram. Estorno diminui.
  saidas: { $sum: { $cond: [{ $eq: ['$tipo', 'despesa'] }, { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] }, 0] } },
};

function previstasDaLista(
  c: Contexto,
  busca: Busca,
  mes: Mes,
  categorias: string[] | null,
  r: { recorrencias: RecorrenciaDoc[]; cartoes: CartaoDoc[]; resolvidas: { recorrencia_id: string; ocorrencia: string }[] },
  desde: Data,
): OcorrenciaPrevista[] {
  const porFatura = c.pessoa.mes_do_cartao === 'fatura';
  const cartoes = new Map(r.cartoes.map((k) => [k._id, k]));
  const recorrencias = new Map(r.recorrencias.map((x) => [x._id, x]));
  const resolvidas = new Set(r.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia)));
  const de = maiorData(desde, primeiroDia(porFatura ? somarMeses(mes, -2) : mes));
  const texto = busca.busca ? simplificar(busca.busca) : null;
  return ocorrenciasEmAberto(r.recorrencias.map(recorrenciaParaCaixa), resolvidas, de, ultimoDia(mes))
    .filter((o) => {
      const cartao = o.dados.cartaoId ? cartoes.get(o.dados.cartaoId) : undefined;
      const titular = cartao?.titular_id ? cartoes.get(cartao.titular_id) : cartao;
      const noMes = porFatura && titular ? faturaDaCompra(o.data, cicloDoCartao(titular)) === mes : mesDe(o.data) === mes;
      return (
        noMes &&
        (busca.tipo === undefined || o.tipo === busca.tipo) &&
        (busca.contaId === undefined || o.dados.contaId === busca.contaId) &&
        (busca.cartaoId === undefined || o.dados.cartaoId === busca.cartaoId || titular?._id === busca.cartaoId) &&
        (categorias === null || (o.dados.categoriaId !== null && categorias.includes(o.dados.categoriaId))) &&
        (busca.situacao !== 'atrasado' || o.data < c.hoje) &&
        (texto === null || simplificar(o.dados.descricao).includes(texto)) &&
        (busca.de === undefined || o.data >= busca.de) &&
        (busca.ate === undefined || o.data <= busca.ate)
      );
    })
    .map((o) => previstaParaApi(o, c.hoje, recorrencias.get(o.recorrenciaId)?.assinatura ?? false));
}

export function previstaParaApi(o: OcorrenciaDeRecorrencia, hoje: Data, assinatura: boolean): OcorrenciaPrevista {
  return {
    recorrenciaId: o.recorrenciaId,
    ocorrencia: o.chave,
    tipo: o.tipo,
    descricao: o.dados.descricao,
    valor: o.valor,
    estimado: o.dados.valorVariavel && o.valorDaExcecao === null,
    data: o.data,
    atrasada: o.data < hoje,
    contaId: o.dados.contaId,
    cartaoId: o.dados.cartaoId,
    categoriaId: o.dados.categoriaId,
    assinatura,
  };
}

// ---------------------------------------------------------------------------
// Sugestão enquanto a pessoa digita
// ---------------------------------------------------------------------------

export async function sugerir(c: Contexto, busca: BuscaRecebida<'sugerirLancamento'>) {
  const estabelecimento = normalizarEstabelecimento(busca.descricao);
  const { refs, extras } = await carregarReferencias<{ iguais: LancamentoDoc; parecidos: { _id: string; valor: number; data: Data; categoria_id: string | null } }>(c.d, c.pessoa, {
    estabelecimentos: [estabelecimento],
    extras: {
      iguais: { de: 'lancamentos', etapas: [{ $match: { estabelecimento, tipo: busca.tipo } }, { $sort: { data: -1 } }, { $limit: 1 }] },
      parecidos: {
        de: 'lancamentos',
        etapas: [
          { $match: { tipo: busca.tipo, data: { $gte: somarMesesNaData(c.hoje, -12) }, descricao: { $regex: `^${regexDeBusca(busca.descricao)}`, $options: 'i' } } },
          { $sort: { data: -1 } },
          { $limit: 200 },
          { $group: { _id: '$descricao', valor: { $first: '$valor' }, data: { $first: '$data' }, categoria_id: { $first: '$categoria_id' } } },
          { $sort: { data: -1 } },
          { $limit: 5 },
        ],
      },
    },
  });
  const sugestao = refs.sugerir(busca.descricao, busca.tipo);
  const igual = extras.iguais[0];
  const contaAtiva = igual?.conta_id && refs.contas.get(igual.conta_id)?.arquivada === false ? igual.conta_id : null;
  const cartaoAtivo = igual?.cartao_id && refs.cartoes.get(igual.cartao_id)?.arquivado === false ? igual.cartao_id : null;
  return {
    categoriaId: sugestao?.categoriaId ?? null,
    origem: sugestao?.origem ?? null,
    contaId: contaAtiva,
    cartaoId: cartaoAtivo,
    parecidos: extras.parecidos.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0)).map((p) => ({ descricao: p._id, valor: p.valor, data: p.data, categoriaId: p.categoria_id })),
  };
}
