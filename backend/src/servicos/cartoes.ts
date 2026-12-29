import type { CartaoDoc, LancamentoDoc, RecorrenciaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa, SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, ResumoDaFatura, RespostaEnviada } from '../contrato/index.ts';
import { cabeNaFatura, comGastoMedio, prepararEventos, serieDeSaldos } from '../dominio/caixa.ts';
import { chaveDaFatura } from '../dominio/competencia.ts';
import { MESES_DE_ATRASO, type OcorrenciaDeRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../dominio/compromissos.ts';
import { type Data, type Mes, menorData, mesDe, mesesEntre, somarDias, somarMeses, somarMesesNaData } from '../dominio/datas.ts';
import {
  type CicloDoCartao,
  type ValoresDaFatura,
  datasDaFatura,
  faturaAtrasada,
  faturaDaCompra,
  faturaQuitada,
  limiteUsado,
  melhorCartao,
  restanteDaFatura,
  situacaoDaFatura,
} from '../dominio/fatura.ts';
import { juntarComE, plural } from '../dominio/texto.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrado } from '../util/erros.ts';
import { idDerivado, novoId } from '../util/ids.ts';
import { conferirInstituicao } from './contas.ts';
import { cartaoParaApi, cicloDoCartao, lancamentoParaApi, recorrenciaParaCaixa } from './conversoes.ts';
import { maisNovoPrimeiro, montarLancamento, previstaParaApi } from './lancamentos.ts';
import { type Panorama, carregarPanorama, compromissosAte } from './panorama.ts';
import { VIVAS, levarContasFixas } from './recorrencias.ts';
import { RECORRENCIAS_VIVAS, Referencias, carregarReferencias } from './referencias.ts';

const MAXIMO_DE_CARTOES = 100;
/** Quantas faturas futuras a tela mostra. */
const FATURAS_FUTURAS = 12;

const SEM_NADA: ValoresDaFatura = { total: 0, pago: 0 };

export function resumirFatura(cartaoId: string, ref: Mes, v: ValoresDaFatura, previsto: number, ciclo: CicloDoCartao, hoje: Data): ResumoDaFatura {
  const datas = datasDaFatura(ref, ciclo);
  return {
    cartaoId,
    ref,
    total: v.total,
    pago: v.pago,
    falta: restanteDaFatura(v),
    previsto,
    situacao: situacaoDaFatura(v, datas, hoje),
    atrasada: faturaAtrasada(v, datas, hoje),
    inicio: datas.inicio,
    fim: datas.fim,
    fechamento: datas.fechamento,
    vencimento: datas.vencimento,
  };
}

export interface FaturasDoCartao {
  usado: number;
  disponivel: number | null;
  atual: ResumoDaFatura;
  emAberto: ResumoDaFatura[];
  proximas: ResumoDaFatura[];
}

/** Situação de um cartão principal: limite e faturas. */
export function faturasDoCartao(p: Pick<Panorama, 'faturas'>, cartao: CartaoDoc, previsto: ReadonlyMap<string, number>, hoje: Data): FaturasDoCartao {
  const ciclo = cicloDoCartao(cartao);
  const valores = new Map(p.faturas.filter((f) => f.cartaoId === cartao._id).map((f) => [f.ref, f]));
  const usado = limiteUsado(valores.values());
  const refAtual = faturaDaCompra(hoje, ciclo);
  const resumir = (ref: Mes) => resumirFatura(cartao._id, ref, valores.get(ref) ?? SEM_NADA, previsto.get(chaveDaFatura(cartao._id, ref)) ?? 0, ciclo, hoje);
  const comPrevisto = [...previsto.keys()].filter((k) => k.startsWith(`${cartao._id}|`)).map((k) => k.slice(cartao._id.length + 1));
  const refs = [...new Set([...valores.keys(), ...comPrevisto])].sort();
  const limiteDasFuturas = somarMeses(refAtual, FATURAS_FUTURAS);
  return {
    usado,
    disponivel: cartao.limite === null ? null : cartao.limite - usado,
    atual: resumir(refAtual),
    emAberto: refs.filter((r) => r < refAtual).map(resumir).filter((f) => f.falta > 0 || f.previsto > 0),
    proximas: refs.filter((r) => r > refAtual && r <= limiteDasFuturas).map(resumir).filter((f) => f.total !== 0 || f.previsto > 0),
  };
}

/** Saldo previsto dia a dia, já descontando o gasto médio. */
export function serieComGasto(p: Panorama, hoje: Data, ate: Data): number[] {
  const { eventos } = prepararEventos(compromissosAte(p, hoje, ate).lista, hoje, ate);
  return comGastoMedio(serieDeSaldos(p.saldo.total, eventos, hoje, ate), p.gastoMedio.porDia);
}

interface GrupoDeParcelas {
  _id: string;
  parcelas: { numero: number; total: number; valor: number; data: Data; ref: Mes | null; titular: string | null; situacao: LancamentoDoc['situacao'] }[];
  descricao: string;
  cartao: string | null;
  conta: string | null;
  categoria: string | null;
  compra: Data;
}

const PARCELAS_EM_ANDAMENTO = (hoje: Data) => ({
  de: 'lancamentos' as const,
  etapas: [
    { $match: { 'parcela.grupo_id': { $type: 'string' } } },
    { $sort: { 'parcela.numero': 1 } },
    {
      $group: {
        _id: '$parcela.grupo_id',
        ultima: { $max: '$data' },
        parcelas: {
          $push: { numero: '$parcela.numero', total: '$parcela.total', valor: '$valor', data: '$data', ref: '$fatura_ref', titular: '$cartao_titular_id', situacao: '$situacao' },
        },
        descricao: { $last: '$descricao' },
        cartao: { $last: '$cartao_id' },
        conta: { $last: '$conta_id' },
        categoria: { $last: '$categoria_id' },
        compra: { $first: '$parcela.data_da_compra' },
      },
    },
    // Uma parcela pode ficar em aberto até uns três meses depois da data dela.
    { $match: { ultima: { $gte: somarMesesNaData(hoje, -3) } } },
  ],
});

function parcelamentos(grupos: readonly GrupoDeParcelas[], quitadas: ReadonlySet<string>) {
  return grupos
    .map((g) => {
      const parcelas = [...g.parcelas].sort((a, b) => a.numero - b.numero);
      const paga = (x: GrupoDeParcelas['parcelas'][number]) => (x.titular !== null && x.ref !== null ? quitadas.has(chaveDaFatura(x.titular, x.ref)) : x.situacao === 'pago');
      const abertas = parcelas.filter((x) => !paga(x));
      const ultima = parcelas.at(-1);
      const total = ultima?.total ?? parcelas.length;
      return {
        grupoId: g._id,
        descricao: g.descricao,
        cartaoId: g.cartao,
        contaId: g.conta,
        categoriaId: g.categoria,
        dataDaCompra: g.compra,
        valorDaParcela: abertas[0]?.valor ?? ultima?.valor ?? 0,
        parcelas: total,
        // Compra que entrou já em andamento: as parcelas de antes contam como pagas.
        pagas: total - abertas.length,
        valorTotal: parcelas.reduce((s, x) => s + x.valor, 0),
        falta: abertas.reduce((s, x) => s + x.valor, 0),
        termina: ultima?.ref ?? mesDe(ultima?.data ?? g.compra),
      };
    })
    .filter((g) => g.falta > 0)
    .sort((a, b) => (a.termina < b.termina ? -1 : a.termina > b.termina ? 1 : b.falta - a.falta));
}

export function escolherMelhorCartao(p: Panorama, previsto: ReadonlyMap<string, number>, hoje: Data, valor = 0) {
  const candidatos = p.cartoes
    .filter((k) => !k.arquivado && k.titular_id === null)
    .map((k) => ({ id: k._id, ...cicloDoCartao(k), limiteDisponivel: faturasDoCartao(p, k, previsto, hoje).disponivel }));
  const melhor = melhorCartao(candidatos, hoje, valor);
  return melhor ? { cartaoId: melhor.id, vencimento: melhor.vencimento, diasAtePagar: melhor.diasAtePagar } : null;
}

export async function listarCartoes(c: Contexto): Promise<RespostaEnviada<'listarCartoes'>> {
  const p = await carregarPanorama<{ grupos: GrupoDeParcelas }>(c, { extras: { grupos: PARCELAS_EM_ANDAMENTO(c.hoje) } });
  const previsto = compromissosAte(p, c.hoje, somarMesesNaData(c.hoje, FATURAS_FUTURAS + 1)).previstoNasFaturas;
  // A fatura que recebe compras hoje vence em no máximo uns 62 dias; depois dela, mais 30.
  const serie = serieComGasto(p, c.hoje, somarDias(c.hoje, 100));
  const cartoes = [...p.cartoes].sort((a, b) => Number(a.arquivado) - Number(b.arquivado) || a.criado_em.getTime() - b.criado_em.getTime());
  return {
    hoje: c.hoje,
    cartoes: cartoes.map((k) => {
      const titular = k.titular_id === null ? k : (p.cartoes.find((x) => x._id === k.titular_id) ?? k);
      const f = faturasDoCartao(p, titular, previsto, c.hoje);
      const proprio = titular._id === k._id;
      return {
        ...cartaoParaApi(k),
        limite: titular.limite,
        limiteUsado: f.usado,
        limiteDisponivel: f.disponivel,
        faturaAtual: proprio ? f.atual : null,
        emAberto: proprio ? f.emAberto : [],
        proximas: proprio ? f.proximas : [],
        cabeNaProxima: proprio && !k.arquivado ? cabeNaFatura(serie, c.hoje, f.atual.vencimento, f.disponivel) : null,
      };
    }),
    melhorCartao: escolherMelhorCartao(p, previsto, c.hoje),
    parcelamentos: parcelamentos(p.extras.grupos, p.quitadas),
  };
}

// ---------------------------------------------------------------------------
// Criar, mudar e apagar
// ---------------------------------------------------------------------------

export function montarCartao(c: Contexto, refs: Referencias, p: CorpoRecebido<'criarCartao'>): SemDono<CartaoDoc> {
  let titular: CartaoDoc | null = null;
  if (p.titularId) {
    titular = refs.cartao(p.titularId);
    if (titular.titular_id !== null) throw invalido({ titularId: 'Esse já é um cartão adicional. Escolha o cartão principal.' });
  } else {
    const campos: Record<string, string> = {};
    if (p.diaFechamento === undefined) campos['diaFechamento'] = 'Diga em que dia a fatura fecha.';
    if (p.diaVencimento === undefined) campos['diaVencimento'] = 'Diga em que dia a fatura vence.';
    if (Object.keys(campos).length > 0) throw invalido(campos);
  }
  return {
    _id: p.id ?? novoId(),
    nome: p.nome,
    instituicao: conferirInstituicao(p.instituicao ?? titular?.instituicao),
    cor: p.cor ?? null,
    final: p.final ?? null,
    limite: titular ? null : (p.limite ?? null),
    dia_fechamento: titular?.dia_fechamento ?? p.diaFechamento ?? 1,
    dia_vencimento: titular?.dia_vencimento ?? p.diaVencimento ?? 10,
    compra_no_fechamento_entra: titular?.compra_no_fechamento_entra ?? p.compraNoFechamentoEntra,
    titular_id: titular?._id ?? null,
    conta_pagamento_id: titular ? null : p.contaPagamentoId ? refs.conta(p.contaPagamentoId)._id : null,
    arquivado: false,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
}

/** Compras feitas antes de a pessoa usar o app: entram como um lançamento só em cada fatura. */
export function lancamentosIniciais(c: Contexto, refs: Referencias, cartao: SemDono<CartaoDoc>, faturas: NonNullable<CorpoRecebido<'criarCartao'>['faturasEmAndamento']>) {
  if (faturas.length > 0 && cartao.titular_id !== null) throw invalido({ faturasEmAndamento: 'A fatura é a do cartão principal.' });
  const ciclo = cicloDoCartao(cartao as CartaoDoc);
  const atual = faturaDaCompra(c.hoje, ciclo);
  return faturas.map((f, i) => {
    const ref = f.ref ?? atual;
    const distancia = mesesEntre(atual, ref);
    if (distancia < -3 || distancia > 24) throw invalido({ [`faturasEmAndamento.${i}.ref`]: 'Escolha uma fatura mais perto de hoje.' });
    const datas = datasDaFatura(ref, ciclo);
    return montarLancamento({
      _id: idDerivado('fatura-inicial', c.d.usuarioId, cartao._id, i),
      tipo: 'despesa',
      sentido: 'saida',
      descricao: `Compras anteriores no ${cartao.nome}`.slice(0, 80),
      valor: f.valor,
      data: c.hoje < datas.inicio ? datas.inicio : menorData(c.hoje, datas.fim),
      situacao: 'na_fatura',
      cartao_id: cartao._id,
      cartao_titular_id: cartao._id,
      fatura_ref: ref,
      categoria_id: refs.categoriaOutros('despesa'),
      origem: 'sistema',
      criado_em: c.agora,
    });
  });
}

export async function criarCartao(c: Contexto, p: CorpoRecebido<'criarCartao'>): Promise<CartaoDoc> {
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const ja = p.id ? refs.cartoes.get(p.id) : undefined;
  if (ja) return ja;
  if (refs.cartoes.size >= MAXIMO_DE_CARTOES) throw conflito(`São no máximo ${MAXIMO_DE_CARTOES} cartões. Apague algum que não usa mais.`);
  const cartao = montarCartao(c, refs, p);
  const iniciais = lancamentosIniciais(c, refs, cartao, p.faturasEmAndamento ?? []);
  try {
    return await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      const gravado = await d.cartoes.inserir(cartao);
      await d.lancamentos.inserirVarios(iniciais);
      return gravado;
    });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const outro = await c.d.cartoes.porId(cartao._id);
    if (!outro) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return outro;
  }
}

async function exigirCartao(d: DadosDaPessoa, id: string): Promise<CartaoDoc> {
  const cartao = await d.cartoes.porId(id);
  if (!cartao) throw naoEncontrado('Esse cartão');
  return cartao;
}

export async function mudarCartao(c: Contexto, id: string, m: CorpoRecebido<'mudarCartao'>): Promise<{ cartao: CartaoDoc; movidas: number }> {
  const cartao = await exigirCartao(c.d, id);
  const mudaCiclo = m.diaFechamento !== undefined || m.diaVencimento !== undefined || m.compraNoFechamentoEntra !== undefined;
  if (cartao.titular_id !== null && (mudaCiclo || m.limite !== undefined || m.contaPagamentoId !== undefined)) {
    throw conflito('Cartão adicional usa o limite e os dias do cartão principal. Mude no principal.');
  }
  if (m.contaPagamentoId) {
    const conta = await c.d.contas.porId(m.contaPagamentoId);
    if (!conta) throw new ErroDaApi(404, 'nao_encontrado', 'Essa conta não foi encontrada. Pode ter sido apagada em outro aparelho.');
    if (conta.arquivada) throw conflito(`A conta ${conta.nome} está arquivada. Reative em Contas para usar.`);
  }
  if (m.arquivado === true && !cartao.arquivado) await tirarCartaoDeUso(c, cartao, undefined);
  if (m.arquivado === false && cartao.titular_id !== null) {
    const titular = await c.d.cartoes.porId(cartao.titular_id);
    if (titular?.arquivado) throw conflito('Reative primeiro o cartão principal.');
  }

  const $set: Partial<CartaoDoc> = { atualizado_em: c.agora };
  if (m.nome !== undefined) $set.nome = m.nome;
  if (m.instituicao !== undefined) $set.instituicao = conferirInstituicao(m.instituicao);
  if (m.cor !== undefined) $set.cor = m.cor;
  if (m.final !== undefined) $set.final = m.final;
  if (m.limite !== undefined) $set.limite = m.limite;
  if (m.contaPagamentoId !== undefined) $set.conta_pagamento_id = m.contaPagamentoId;
  if (m.arquivado !== undefined) $set.arquivado = m.arquivado;
  const ciclo: Partial<CartaoDoc> = {};
  if (m.diaFechamento !== undefined) ciclo.dia_fechamento = m.diaFechamento;
  if (m.diaVencimento !== undefined) ciclo.dia_vencimento = m.diaVencimento;
  if (m.compraNoFechamentoEntra !== undefined) ciclo.compra_no_fechamento_entra = m.compraNoFechamentoEntra;

  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const novo = await d.cartoes.mudar({ _id: id }, { $set: { ...$set, ...ciclo } });
    if (!novo) throw naoEncontrado('Esse cartão');
    if (!mudaCiclo) return { cartao: novo, movidas: 0 };
    // O adicional guarda uma cópia dos dias do principal.
    await d.cartoes.atualizarVarios({ titular_id: id }, { $set: { ...ciclo, atualizado_em: c.agora } });
    return { cartao: novo, movidas: m.recalcularFaturas ? await recalcularFaturas(d, cicloDoCartao(cartao), novo, c.agora) : 0 };
  });
}

/**
 * Os dias do cartão mudaram: põe cada compra na fatura certa. Não mexe em fatura já paga nem em
 * compra que a pessoa mudou de fatura à mão.
 */
async function recalcularFaturas(d: DadosDaPessoa, antigo: CicloDoCartao, cartao: CartaoDoc, agora: Date): Promise<number> {
  const novo = cicloDoCartao(cartao);
  const compras = await d.lancamentos.achar(
    { cartao_titular_id: cartao._id },
    { projection: { tipo: 1, sentido: 1, valor: 1, data: 1, fatura_ref: 1, parcela: 1 } },
  );
  const valores = new Map<Mes, ValoresDaFatura>();
  for (const l of compras) {
    const ref = l.fatura_ref ?? '';
    const v = valores.get(ref) ?? { total: 0, pago: 0 };
    if (l.tipo === 'pagamento_fatura') v.pago += l.valor;
    else v.total += l.sentido === 'entrada' ? -l.valor : l.valor;
    valores.set(ref, v);
  }
  const quitada = (ref: Mes) => faturaQuitada(valores.get(ref) ?? SEM_NADA);
  const refEm = (l: LancamentoDoc, ciclo: CicloDoCartao) =>
    l.parcela ? somarMeses(faturaDaCompra(l.parcela.data_da_compra, ciclo), l.parcela.numero - 1) : faturaDaCompra(l.data, ciclo);
  const mudancas = compras.flatMap((l) => {
    if (l.tipo !== 'despesa' || l.fatura_ref === null || quitada(l.fatura_ref) || refEm(l, antigo) !== l.fatura_ref) return [];
    const ref = refEm(l, novo);
    return ref === l.fatura_ref || quitada(ref) ? [] : [{ id: l._id, mudanca: { $set: { fatura_ref: ref, atualizado_em: agora } } }];
  });
  await d.lancamentos.atualizarCadaUm(mudancas);
  return mudancas.length;
}

/** O que ainda vai cair neste cartão precisa ir para outro lugar antes. */
async function tirarCartaoDeUso(c: Contexto, cartao: CartaoDoc, moverPara: string | undefined): Promise<void> {
  if (moverPara === cartao._id) throw invalido({ moverPara: 'Escolha outro cartão ou uma conta.' });
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const adicionais = [...refs.cartoes.values()].filter((k) => k.titular_id === cartao._id && !k.arquivado);
  if (adicionais.length > 0) {
    throw new ErroDaApi(409, 'em_uso', `Este cartão tem ${plural(adicionais.length, 'adicional', 'adicionais')} (${juntarComE(adicionais.map((k) => k.nome))}). Tire primeiro.`);
  }
  const outro = moverPara && refs.cartoes.has(moverPara) ? refs.cartao(moverPara) : null;
  const conta = moverPara && !outro ? refs.conta(moverPara) : null;
  const fixas = await c.d.recorrencias.contar({ cartao_id: cartao._id, ...VIVAS(c.hoje) });
  if (fixas > 0 && !outro && !conta) {
    throw new ErroDaApi(409, 'precisa_mover', `${cartao.nome} ainda recebe ${plural(fixas, 'conta fixa', 'contas fixas')}. Escolha outro cartão ou conta para ${fixas === 1 ? 'ela' : 'elas'}.`);
  }
  const destino = outro || conta ? { cartao_id: outro?._id ?? null, conta_id: conta?._id ?? null } : null;
  await c.app.banco.transacao((t) => levarContasFixas(c, t.dados(c.d.usuarioId), cartao._id, destino));
}

export async function apagarCartao(c: Contexto, id: string, moverPara: string | undefined): Promise<'apagado' | 'arquivado'> {
  const cartao = await exigirCartao(c.d, id);
  if (!cartao.arquivado) await tirarCartaoDeUso(c, cartao, moverPara);
  const usos = await Promise.all([
    c.d.lancamentos.existe({ $or: [{ cartao_id: id }, { cartao_titular_id: id }] }),
    c.d.recorrencias.existe({ $or: [{ cartao_id: id }, { 'anteriores.cartao_id': id }] }),
    c.d.cartoes.existe({ titular_id: id }),
    c.d.importacoes.existe({ cartao_id: id }),
  ]);
  if (usos.some(Boolean)) {
    await c.d.cartoes.atualizarUm({ _id: id }, { $set: { arquivado: true, atualizado_em: c.agora } });
    return 'arquivado';
  }
  await c.d.cartoes.apagarUm({ _id: id });
  return 'apagado';
}

// ---------------------------------------------------------------------------
// Fatura
// ---------------------------------------------------------------------------

export async function verFatura(c: Contexto, id: string, ref: Mes): Promise<RespostaEnviada<'verFatura'>> {
  const pedido = await exigirCartao(c.d, id);
  // Adicional não tem fatura própria: mostra a do principal.
  const cartao = pedido.titular_id === null ? pedido : await exigirCartao(c.d, pedido.titular_id);
  const desde = somarMesesNaData(c.hoje, -MESES_DE_ATRASO);
  const r = await c.d.juntar<{ itens: LancamentoDoc; recorrencias: RecorrenciaDoc; adicionais: CartaoDoc; resolvidas: { recorrencia_id: string; ocorrencia: string } }>({
    itens: { de: 'lancamentos', etapas: [{ $match: { cartao_titular_id: cartao._id, fatura_ref: ref } }] },
    recorrencias: RECORRENCIAS_VIVAS,
    adicionais: { de: 'cartoes', etapas: [{ $match: { titular_id: cartao._id } }] },
    resolvidas: {
      de: 'lancamentos',
      etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }],
    },
  });
  const itens = r.itens.sort(maisNovoPrimeiro);
  const compras = itens.filter((l) => l.tipo === 'despesa');
  const pagamentos = itens.filter((l) => l.tipo === 'pagamento_fatura');
  const v: ValoresDaFatura = {
    total: compras.reduce((s, l) => s + (l.sentido === 'entrada' ? -l.valor : l.valor), 0),
    pago: pagamentos.reduce((s, l) => s + l.valor, 0),
  };
  const ciclo = cicloDoCartao(cartao);
  const datas = datasDaFatura(ref, ciclo);
  const daqui = new Set([cartao._id, ...r.adicionais.map((k) => k._id)]);
  const previstas: OcorrenciaDeRecorrencia[] =
    datas.fim < desde
      ? []
      : ocorrenciasEmAberto(
          r.recorrencias.map(recorrenciaParaCaixa),
          new Set(r.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia))),
          datas.inicio < desde ? desde : datas.inicio,
          datas.fim,
        ).filter((o) => o.dados.cartaoId !== null && daqui.has(o.dados.cartaoId));
  const assinaturas = new Set(r.recorrencias.filter((x) => x.assinatura).map((x) => x._id));
  const porCategoria = new Map<string | null, number>();
  for (const l of compras) porCategoria.set(l.categoria_id, (porCategoria.get(l.categoria_id) ?? 0) + (l.sentido === 'entrada' ? -l.valor : l.valor));
  return {
    hoje: c.hoje,
    cartao: cartaoParaApi(cartao),
    fatura: resumirFatura(cartao._id, ref, v, previstas.reduce((s, o) => s + (o.valor ?? 0), 0), ciclo, c.hoje),
    compras: compras.map(lancamentoParaApi),
    previstas: previstas.map((o) => previstaParaApi(o, c.hoje, assinaturas.has(o.recorrenciaId))),
    pagamentos: pagamentos.map(lancamentoParaApi),
    porCategoria: [...porCategoria].map(([categoriaId, total]) => ({ categoriaId, total })).sort((a, b) => b.total - a.total),
    anterior: somarMeses(ref, -1),
    proxima: somarMeses(ref, 1),
  };
}

async function valoresDaFatura(d: DadosDaPessoa, cartaoId: string, ref: Mes): Promise<ValoresDaFatura> {
  const itens = await d.lancamentos.achar({ cartao_titular_id: cartaoId, fatura_ref: ref }, { projection: { tipo: 1, sentido: 1, valor: 1 } });
  const v = { total: 0, pago: 0 };
  for (const l of itens) {
    if (l.tipo === 'pagamento_fatura') v.pago += l.valor;
    else v.total += l.sentido === 'entrada' ? -l.valor : l.valor;
  }
  return v;
}

export async function pagarFatura(
  c: Contexto,
  id: string,
  ref: Mes,
  p: CorpoRecebido<'pagarFatura'>,
  origem: LancamentoDoc['origem'] = 'manual',
): Promise<{ doc: LancamentoDoc; fatura: ResumoDaFatura; repetido: boolean }> {
  const data = p.data ?? c.hoje;
  if (data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  const idDoPagamento = p.id ?? novoId();
  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const pedido = await exigirCartao(d, id);
    // Dois toques em "pagar tudo" não pagam em dobro: o segundo espera e vê a fatura já paga.
    const cartao = await d.cartoes.segurar(pedido.titular_id ?? pedido._id, c.agora);
    if (!cartao) throw naoEncontrado('Esse cartão');
    const resumir = (v: ValoresDaFatura) => resumirFatura(cartao._id, ref, v, 0, cicloDoCartao(cartao), c.hoje);
    const ja = await d.lancamentos.porId(idDoPagamento);
    if (ja) return { doc: ja, fatura: resumir(await valoresDaFatura(d, cartao._id, ref)), repetido: true };

    let contaId: string | null = null;
    if (p.contaId !== null) {
      const refs = new Referencias({ contas: await d.contas.achar({ _id: p.contaId }), cartoes: [], categorias: [] }, c.pessoa);
      contaId = refs.conta(p.contaId)._id;
    }
    const v = await valoresDaFatura(d, cartao._id, ref);
    const falta = restanteDaFatura(v);
    if (p.valor === undefined && falta === 0) throw conflito(v.total > 0 ? 'Esta fatura já está paga.' : 'Esta fatura ainda não tem nada para pagar.');
    const valor = p.valor ?? falta;
    const doc = await d.lancamentos.inserir(
      montarLancamento({
        _id: idDoPagamento,
        tipo: 'pagamento_fatura',
        sentido: 'saida',
        descricao: `Fatura ${cartao.nome}`.slice(0, 80),
        valor,
        data,
        situacao: 'pago',
        conta_id: contaId,
        cartao_titular_id: cartao._id,
        fatura_ref: ref,
        origem,
        criado_em: c.agora,
      }),
    );
    return { doc, fatura: resumir({ total: v.total, pago: v.pago + valor }), repetido: false };
  });
}
