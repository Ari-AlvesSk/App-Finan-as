import type { Document } from 'mongodb';
import type { CartaoDoc, CategoriaDoc, ContaDoc, EmprestimoDoc, LancamentoDoc, LimiteDoc, RecorrenciaDoc, ReservaDoc } from '../banco/documentos.ts';
import type { Pedaco } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import {
  DIAS_DA_MEDIA,
  type GastoMedio,
  calcularGastoMedio,
} from '../dominio/caixa.ts';
import { type GastosDoMes, type GrupoDeGasto, chaveDaFatura, somarGastosDoMes } from '../dominio/competencia.ts';
import {
  type Compromissos,
  MESES_DE_ATRASO,
  type OcorrenciaDeRecorrencia,
  chaveDaOcorrencia,
  juntarCompromissos,
  ocorrenciasEmAberto,
} from '../dominio/compromissos.ts';
import { type Data, type Mes, diaDe, mesDe, primeiroDia, somarDias, somarMeses, somarMesesNaData, ultimoDia, ultimoDiaDoMes } from '../dominio/datas.ts';
import { faturaDaCompra, faturaQuitada } from '../dominio/fatura.ts';
import { saldoDasContas } from '../dominio/saldo.ts';
import { cicloDoCartao, recorrenciaParaCaixa } from './conversoes.ts';
import { RECORRENCIAS_VIVAS } from './referencias.ts';

/**
 * Panorama: tudo o que as telas principais precisam, lido com pouquíssimas idas ao banco (o plano
 * grátis é lento e limitado). As contas em si são feitas pelas funções puras do domínio.
 */

export interface Cadastros {
  contas: ContaDoc[];
  cartoes: CartaoDoc[];
  categorias: CategoriaDoc[];
  recorrencias: RecorrenciaDoc[];
  limites: LimiteDoc[];
  reservas: ReservaDoc[];
  emprestimos: EmprestimoDoc[];
}

/** Uma consulta só traz todos os cadastros da pessoa. São listas pequenas. */
export async function carregarCadastros(c: Contexto): Promise<Cadastros> {
  const r = await c.d.juntar<{ [K in keyof Cadastros]: Cadastros[K][number] }>({
    contas: { de: 'contas' },
    cartoes: { de: 'cartoes' },
    categorias: { de: 'categorias' },
    recorrencias: RECORRENCIAS_VIVAS,
    limites: { de: 'limites' },
    reservas: { de: 'reservas' },
    emprestimos: { de: 'emprestimos' },
  });
  const porCriacao = (a: { criado_em: Date; _id: string }, b: { criado_em: Date; _id: string }) =>
    a.criado_em.getTime() - b.criado_em.getTime() || (a._id < b._id ? -1 : 1);
  r.contas.sort(porCriacao);
  r.cartoes.sort(porCriacao);
  r.recorrencias.sort(porCriacao);
  r.reservas.sort(porCriacao);
  r.emprestimos.sort(porCriacao);
  r.categorias.sort((a, b) => a.ordem - b.ordem);
  return r;
}

const COM_SINAL: Document = { $cond: [{ $eq: ['$sentido', 'entrada'] }, '$valor', { $multiply: ['$valor', -1] }] };
/** Gasto positivo, estorno negativo. */
const GASTO: Document = { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] };

/** Soma dos movimentos de cada conta, a partir do dia do saldo inicial. */
export function pedacosDoSaldo(contas: readonly Pick<ContaDoc, '_id' | 'saldo_inicial_data'>[], ate?: Data): Record<'saidasEEntradas' | 'transferidas', Pedaco> {
  const desde = (campo: string) =>
    contas.length === 0
      ? [{ $match: { _id: null } }]
      : [{ $match: { situacao: 'pago', $or: contas.map((c) => ({ [campo]: c._id, data: { $gte: c.saldo_inicial_data, ...(ate ? { $lte: ate } : {}) } })) } }];
  return {
    saidasEEntradas: { de: 'lancamentos', etapas: [...desde('conta_id'), { $group: { _id: '$conta_id', total: { $sum: COM_SINAL } } }] },
    transferidas: { de: 'lancamentos', etapas: [...desde('conta_destino_id'), { $group: { _id: '$conta_destino_id', total: { $sum: '$valor' } } }] },
  };
}

export function somarSaldos(
  contas: readonly Pick<ContaDoc, '_id' | 'saldo_inicial'>[],
  r: { saidasEEntradas: { _id: string; total: number }[]; transferidas: { _id: string; total: number }[] },
): Map<string, number> {
  const saldos = new Map(contas.map((c) => [c._id, c.saldo_inicial]));
  for (const { _id, total } of [...r.saidasEEntradas, ...r.transferidas]) saldos.set(_id, (saldos.get(_id) ?? 0) + total);
  return saldos;
}

const PEDACO_DAS_FATURAS: Pedaco = {
  de: 'lancamentos',
  etapas: [
    { $match: { cartao_titular_id: { $type: 'string' } } },
    {
      $group: {
        _id: { cartao: '$cartao_titular_id', ref: '$fatura_ref' },
        total: { $sum: { $cond: [{ $eq: ['$tipo', 'despesa'] }, GASTO, 0] } },
        pago: { $sum: { $cond: [{ $eq: ['$tipo', 'pagamento_fatura'] }, '$valor', 0] } },
      },
    },
  ],
};

export interface ValoresDeUmaFatura {
  cartaoId: string;
  ref: Mes;
  total: number;
  pago: number;
}

/** Gastos e entradas por mês, já do jeito que a pessoa escolheu contar o cartão. */
export function pedacoDosMeses(c: Contexto, de: Mes, ate: Mes): Pedaco {
  const datas = { $gte: primeiroDia(de), $lte: ultimoDia(ate) };
  const porFatura = c.pessoa.mes_do_cartao === 'fatura';
  const mes = { $substrBytes: ['$data', 0, 7] };
  return {
    de: 'lancamentos',
    etapas: [
      {
        $match: porFatura
          ? { tipo: { $in: ['despesa', 'receita'] }, $or: [{ cartao_titular_id: null, data: datas }, { cartao_titular_id: { $type: 'string' }, fatura_ref: { $gte: de, $lte: ate } }] }
          : { tipo: { $in: ['despesa', 'receita'] }, data: datas },
      },
      {
        $group: {
          _id: {
            mes: porFatura ? { $cond: [{ $eq: [{ $type: '$cartao_titular_id' }, 'string'] }, '$fatura_ref', mes] } : mes,
            tipo: '$tipo',
            categoria: '$categoria_id',
            sentido: '$sentido',
            cartao: '$cartao_titular_id',
            fatura: '$fatura_ref',
            pago: { $eq: ['$situacao', 'pago'] },
          },
          total: { $sum: '$valor' },
          // Para comparar "até este dia do mês".
          ateODia: { $sum: { $cond: [{ $lte: [{ $substrBytes: ['$data', 8, 2] }, c.hoje.slice(8)] }, '$valor', 0] } },
        },
      },
    ],
  };
}
export interface SomaDoMes {
  _id: { mes: Mes; tipo: 'despesa' | 'receita'; categoria: string | null; sentido: 'entrada' | 'saida'; cartao: string | null; fatura: Mes | null; pago: boolean };
  total: number;
  ateODia: number;
}

/** Só os campos usados em listas e avisos, para a consulta trazer pouco. */
export type PendenteDoc = Pick<LancamentoDoc, '_id' | 'tipo' | 'sentido' | 'descricao' | 'valor' | 'data' | 'conta_id' | 'categoria_id'>;

export interface Panorama extends Cadastros {
  saldos: Map<string, number>;
  saldo: { total: number; bruto: number; guardado: number };
  faturas: ValoresDeUmaFatura[];
  quitadas: Set<string>;
  pendentes: PendenteDoc[];
  /** `recorrencia|ocorrencia` que já viraram lançamento. */
  resolvidas: Set<string>;
  pagoDosEmprestimos: Map<string, number>;
  gastoMedio: GastoMedio;
  meses: SomaDoMes[];
}

export interface OpcoesDoPanorama<E extends Record<string, unknown>> {
  /** Meses para somar gastos e entradas. */
  meses?: { de: Mes; ate: Mes };
  /** Consultas a mais da tela, que vão na mesma ida ao banco. */
  extras?: { [K in keyof E]: Pedaco };
}

export async function carregarPanorama<E extends Record<string, unknown> = Record<never, never>>(
  c: Contexto,
  opcoes: OpcoesDoPanorama<E> = {},
): Promise<Panorama & { extras: { [K in keyof E]: E[K][] } }> {
  const cadastros = await carregarCadastros(c);
  const desde = somarDias(somarMesesNaData(c.hoje, -MESES_DE_ATRASO), -31);
  const inicioDaMedia = somarDias(c.hoje, 1 - DIAS_DA_MEDIA);
  const extras = (opcoes.extras ?? {}) as Record<string, Pedaco>;

  type Base = {
    saidasEEntradas: { _id: string; total: number };
    transferidas: { _id: string; total: number };
    faturas: { _id: { cartao: string; ref: Mes }; total: number; pago: number };
    pendentes: PendenteDoc;
    resolvidas: { recorrencia_id: string; ocorrencia: string };
    emprestimosPagos: { _id: string; total: number };
    media: { total: number };
    primeiro: { data: Data };
    meses: SomaDoMes;
  };
  const r = await c.d.juntar<Base & Record<string, unknown>>({
    ...pedacosDoSaldo(cadastros.contas),
    faturas: PEDACO_DAS_FATURAS,
    pendentes: {
      de: 'lancamentos',
      etapas: [
        { $match: { situacao: 'pendente' } },
        { $project: { tipo: 1, sentido: 1, descricao: 1, valor: 1, data: 1, conta_id: 1, categoria_id: 1 } },
      ],
    },
    resolvidas: {
      de: 'lancamentos',
      etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }],
    },
    emprestimosPagos: {
      de: 'lancamentos',
      etapas: [{ $match: { emprestimo_id: { $type: 'string' }, emprestimo_papel: 'pagamento' } }, { $group: { _id: '$emprestimo_id', total: { $sum: '$valor' } } }],
    },
    // Gasto do dia a dia: sem conta fixa, sem parcela, sem a fatura que o cartão já tinha e sem conta fora do saldo (o vale).
    media: {
      de: 'lancamentos',
      etapas: [
        { $match: { tipo: 'despesa', data: { $gte: inicioDaMedia, $lte: c.hoje }, recorrencia_id: null, parcela: null, origem: { $ne: 'sistema' }, situacao: { $ne: 'pendente' }, conta_id: { $nin: cadastros.contas.filter((x) => !x.incluir_no_saldo).map((x) => x._id) } } },
        { $group: { _id: null, total: { $sum: GASTO } } },
      ],
    },
    primeiro: { de: 'lancamentos', etapas: [{ $match: { tipo: 'despesa', origem: { $ne: 'sistema' }, data: { $lte: c.hoje } } }, { $sort: { data: 1 } }, { $limit: 1 }, { $project: { data: 1 } }] },
    ...(opcoes.meses ? { meses: pedacoDosMeses(c, opcoes.meses.de, opcoes.meses.ate) } : {}),
    ...extras,
  } as Record<string, Pedaco> as never);

  const saldos = somarSaldos(cadastros.contas, r);
  const faturas = r.faturas.map((f) => ({ cartaoId: f._id.cartao, ref: f._id.ref, total: f.total, pago: f.pago }));
  return {
    ...cadastros,
    saldos,
    saldo: saldoDasContas(
      cadastros.contas.map((x) => ({ id: x._id, saldo: saldos.get(x._id) ?? 0, incluirNoSaldo: x.incluir_no_saldo, arquivada: x.arquivada })),
      cadastros.reservas.filter((x) => !x.arquivada).map((x) => ({ contaId: x.conta_id, guardado: x.guardado })),
    ),
    faturas,
    quitadas: new Set(faturas.filter(faturaQuitada).map((f) => chaveDaFatura(f.cartaoId, f.ref))),
    pendentes: r.pendentes,
    resolvidas: new Set(r.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia))),
    pagoDosEmprestimos: new Map(r.emprestimosPagos.map((x) => [x._id, x.total])),
    gastoMedio: calcularGastoMedio(r.media[0]?.total ?? 0, r.primeiro[0]?.data ?? null, c.hoje),
    meses: r.meses ?? [],
    extras: Object.fromEntries(Object.keys(extras).map((k) => [k, (r as Record<string, unknown[]>)[k] ?? []])) as { [K in keyof E]: E[K][] },
  };
}

/**
 * Tudo o que ainda vai entrar e sair do caixa até `ate`. O caixa só olha as contas que somam no
 * saldo; os avisos olham todas; e a simulação de uma compra no vale olha só o vale.
 */
export function compromissosAte(p: Panorama, hoje: Data, ate: Data, quais: 'do_saldo' | 'todas' | { conta: string } = 'do_saldo'): Compromissos {
  const recorrencias = p.recorrencias.map(recorrenciaParaCaixa);
  const pendentes = p.pendentes.map((l) => ({ id: l._id, descricao: l.descricao, valor: l.valor, sentido: l.sentido, data: l.data, contaId: l.conta_id }));
  if (typeof quais === 'object') {
    const contasNoSaldo = new Set([quais.conta]);
    return juntarCompromissos({ hoje, ate, contasNoSaldo, pendentes: pendentes.filter((l) => l.contaId === quais.conta), recorrencias, resolvidas: p.resolvidas, cartoes: [], faturas: [], emprestimos: [] });
  }
  const cartoes = p.cartoes.map((k) => ({ id: k._id, nome: k.nome, titularId: k.titular_id, contaPagamentoId: k.conta_pagamento_id, ...cicloDoCartao(k) }));
  return juntarCompromissos({
    hoje,
    ate,
    contasNoSaldo: new Set(p.contas.filter((x) => (x.incluir_no_saldo || quais === 'todas') && !x.arquivada).map((x) => x._id)),
    pendentes,
    recorrencias,
    resolvidas: p.resolvidas,
    cartoes,
    faturas: p.faturas,
    emprestimos: p.emprestimos.map((e) => ({
      id: e._id,
      pessoa: e.pessoa,
      sentido: e.sentido,
      total: e.total,
      parcelas: e.parcelas,
      previsao: e.previsao,
      pago: p.pagoDosEmprestimos.get(e._id) ?? 0,
    })),
  });
}

export const titularDoCartao = (cartoes: readonly CartaoDoc[], id: string): CartaoDoc | null => {
  const cartao = cartoes.find((k) => k._id === id) ?? null;
  return cartao?.titular_id ? (cartoes.find((k) => k._id === cartao.titular_id) ?? null) : cartao;
};

/** Contas fixas e rendas em aberto cuja data (ou fatura) cai no mês. */
export function previstasDoMes(p: Panorama, c: Contexto, mes: Mes): OcorrenciaDeRecorrencia[] {
  const porFatura = c.pessoa.mes_do_cartao === 'fatura';
  const de = porFatura ? primeiroDia(somarMeses(mes, -2)) : primeiroDia(mes);
  return ocorrenciasEmAberto(p.recorrencias.map(recorrenciaParaCaixa), p.resolvidas, de, ultimoDia(mes)).filter((o) => {
    if (!porFatura || o.dados.cartaoId === null) return mesDe(o.data) === mes;
    const titular = titularDoCartao(p.cartoes, o.dados.cartaoId);
    return titular !== null && faturaDaCompra(o.data, cicloDoCartao(titular)) === mes;
  });
}

export interface ContasDoMes {
  gastos: GastosDoMes;
  entradas: { total: number; recebido: number; aReceber: number };
  /** Gastos já lançados até o mesmo dia do mês que hoje, para comparar um mês com o outro. */
  gastosAteODia: number;
}

/** Gastos e entradas de um mês. Conta fixa que ainda não foi confirmada entra em "a pagar". */
export function contasDoMes(p: Panorama, c: Contexto, mes: Mes): ContasDoMes {
  const previstas = previstasDoMes(p, c, mes);
  const doMes = p.meses.filter((m) => m._id.mes === mes);
  const porFatura = c.pessoa.mes_do_cartao === 'fatura';
  const grupos: GrupoDeGasto[] = [];
  let recebido = 0;
  let aReceber = 0;
  let gastosAteODia = 0;
  for (const { _id, total, ateODia } of doMes) {
    if (_id.tipo === 'receita') {
      if (_id.pago) recebido += total;
      else aReceber += total;
      continue;
    }
    // Quem conta pela fatura gasta no dia em que ela vence.
    const vence = porFatura && _id.cartao !== null ? p.cartoes.find((k) => k._id === _id.cartao)?.dia_vencimento : undefined;
    const ateHoje = vence === undefined ? ateODia : Math.min(vence, ultimoDiaDoMes(mes)) <= diaDe(c.hoje) ? total : 0;
    gastosAteODia += _id.sentido === 'entrada' ? -ateHoje : ateHoje;
    grupos.push({ categoriaId: _id.categoria, sentido: _id.sentido, cartaoTitularId: _id.cartao, faturaRef: _id.fatura, pago: _id.pago, total });
  }
  for (const o of previstas) if (o.tipo === 'receita') aReceber += o.valor ?? 0;
  const gastos = somarGastosDoMes(
    grupos,
    previstas.filter((o) => o.tipo === 'despesa' && o.valor !== null).map((o) => ({ categoriaId: o.dados.categoriaId, valor: o.valor ?? 0 })),
    p.quitadas,
  );
  return { gastos, entradas: { total: recebido + aReceber, recebido, aReceber }, gastosAteODia };
}

/** Gasto do mês somado na categoria mãe. */
export function gastoPorMae(categorias: readonly CategoriaDoc[], gastos: GastosDoMes): Map<string | null, number> {
  const mae = new Map(categorias.map((x) => [x._id, x.mae_id ?? x._id]));
  const soma = new Map<string | null, number>();
  for (const [id, { lancado, previsto }] of gastos.porCategoria) {
    const chave = id === null ? null : (mae.get(id) ?? null);
    soma.set(chave, (soma.get(chave) ?? 0) + lancado + previsto);
  }
  return soma;
}

/** Quanto conta no limite de uma categoria: ela e as filhas dela. */
export function gastoDaCategoria(categorias: readonly CategoriaDoc[], gastos: GastosDoMes, id: string): number {
  const filhas = new Set(categorias.filter((x) => x.mae_id === id).map((x) => x._id));
  let soma = 0;
  for (const [cat, { lancado, previsto }] of gastos.porCategoria) {
    if (cat === id || (cat !== null && filhas.has(cat))) soma += lancado + previsto;
  }
  return soma;
}
