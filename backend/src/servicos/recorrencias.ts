import type { CartaoDoc, LancamentoDoc, RecorrenciaDoc, VersaoDaRecorrencia } from '../banco/documentos.ts';
import type { DadosDaPessoa, SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, Recorrencia, RespostaEnviada } from '../contrato/index.ts';
import { MESES_DE_ATRASO, type OcorrenciaDeRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../dominio/compromissos.ts';
import { type Data, diaDe, maiorData, menorData, mesDe, nomeDoDiaDaSemana, primeiroDia, somarDias, somarMesesNaData } from '../dominio/datas.ts';
import {
  type Agenda,
  descreverAgenda,
  gerarOcorrencias,
  inicioNoCompasso,
  mesesDoIntervalo,
  mesmoRitmo,
  ocorrenciaDaChave,
  porSemana,
  primeiraDaAgenda,
  valorPorAno,
  valorPorMes,
} from '../dominio/recorrencias.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { idDaOcorrencia, lancamentoDaOcorrencia, refazerAutomaticas } from './automaticas.ts';
import { lancamentoParaApi, recorrenciaParaCaixa } from './conversoes.ts';
import { marcarPulada, previstaParaApi } from './lancamentos.ts';
import { RECORRENCIAS_VIVAS, type Referencias, carregarReferencias } from './referencias.ts';

const MAXIMO_DE_CONTAS_FIXAS = 300;
const MAXIMO_DE_MUDANCAS = 60;

/** Até quando procurar a próxima cobrança, contando alguns meses pulados ou já pagos adiantado. */
function ateQuando(r: RecorrenciaDoc, hoje: Data): Data {
  return somarMesesNaData(hoje, porSemana(r.frequencia) ? 3 : mesesDoIntervalo({ frequencia: r.frequencia, intervaloMeses: r.intervalo_meses }) * 4 + 1);
}

export function recorrenciaParaApi(r: RecorrenciaDoc, resolvidas: ReadonlySet<string>, hoje: Data): Recorrencia {
  const agenda = agendaDe(r);
  const abertas = r.apagada ? [] : ocorrenciasEmAberto([recorrenciaParaCaixa(r)], resolvidas, somarMesesNaData(hoje, -MESES_DE_ATRASO), ateQuando(r, hoje));
  const proxima = abertas.find((o) => o.data >= hoje);
  return {
    id: r._id,
    tipo: r.tipo,
    descricao: r.descricao,
    valor: r.valor,
    valorVariavel: r.valor_variavel,
    contaId: r.conta_id,
    cartaoId: r.cartao_id,
    categoriaId: r.categoria_id,
    frequencia: r.frequencia,
    intervaloMeses: r.intervalo_meses,
    regra: r.regra,
    inicio: r.anteriores[0]?.inicio ?? r.inicio,
    fim: r.fim,
    assinatura: r.assinatura,
    automatica: r.automatica,
    palavras: r.palavras,
    observacao: r.observacao,
    resumo: descreverAgenda(agenda, nomeDoDiaDaSemana),
    porMes: valorPorMes(r.valor ?? 0, agenda),
    porAno: valorPorAno(r.valor ?? 0, agenda),
    proxima: proxima ? previstaParaApi(proxima, hoje, r.assinatura) : null,
    atrasadas: abertas.filter((o) => o.data < hoje).length,
    encerrada: r.apagada || (r.fim !== null && r.fim < hoje),
    criadaEm: r.criado_em.toISOString(),
  };
}

const PEDACO_DAS_RESOLVIDAS = (hoje: Data, recorrenciaId?: string) => ({
  de: 'lancamentos' as const,
  etapas: [
    { $match: { recorrencia_id: recorrenciaId ?? { $type: 'string' }, ocorrencia: { $gte: mesDe(somarMesesNaData(hoje, -MESES_DE_ATRASO - 1)) } } },
    { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } },
  ],
});
type Resolvida = { recorrencia_id: string; ocorrencia: string };
const chaves = (lista: readonly Resolvida[]): Set<string> => new Set(lista.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia)));

export async function listarRecorrencias(c: Contexto): Promise<RespostaEnviada<'listarRecorrencias'>> {
  const r = await c.d.juntar<{ recorrencias: RecorrenciaDoc; resolvidas: Resolvida }>({
    recorrencias: RECORRENCIAS_VIVAS,
    resolvidas: PEDACO_DAS_RESOLVIDAS(c.hoje),
  });
  const resolvidas = chaves(r.resolvidas);
  const lista = r.recorrencias.map((x) => recorrenciaParaApi(x, resolvidas, c.hoje));
  // Quem cobra antes aparece antes. As encerradas ficam no fim.
  const ordem = (x: Recorrencia) => (x.encerrada ? '9999' : (x.proxima?.data ?? '9998'));
  lista.sort((a, b) => (ordem(a) < ordem(b) ? -1 : ordem(a) > ordem(b) ? 1 : a.descricao.localeCompare(b.descricao, 'pt-BR')));
  const somar = (filtro: (x: Recorrencia) => boolean) => {
    const itens = lista.filter((x) => !x.encerrada && filtro(x));
    return { quantidade: itens.length, porMes: itens.reduce((s, x) => s + x.porMes, 0), porAno: itens.reduce((s, x) => s + x.porAno, 0) };
  };
  return {
    hoje: c.hoje,
    recorrencias: lista,
    totais: {
      despesas: somar((x) => x.tipo === 'despesa'),
      assinaturas: somar((x) => x.tipo === 'despesa' && x.assinatura),
      receitas: somar((x) => x.tipo === 'receita'),
    },
  };
}

type NovaRecorrencia = CorpoRecebido<'criarRecorrencia'>;

/** Confere tudo e monta o documento. Usado também nos primeiros passos e no assistente. */
export function montarRecorrencia(c: Contexto, refs: Referencias, r: NovaRecorrencia): SemDono<RecorrenciaDoc> {
  const inicio = r.inicio ?? c.hoje;
  if (inicio < somarMesesNaData(c.hoje, -MESES_DE_ATRASO)) throw invalido({ inicio: 'O começo pode ser no máximo 12 meses atrás.' });
  if (r.fim && r.fim < inicio) throw invalido({ fim: 'O fim precisa ser depois do começo.' });
  const cartao = r.cartaoId ? refs.cartao(r.cartaoId) : null;
  const conta = cartao ? null : r.contaId ? refs.conta(r.contaId) : refs.contaPadrao();
  const categoriaId = r.categoriaId ? refs.categoria(r.categoriaId, r.tipo)._id : (refs.sugerir(r.descricao, r.tipo)?.categoriaId ?? null);
  return {
    _id: r.id ?? novoId(),
    tipo: r.tipo,
    descricao: r.descricao,
    valor: r.valor,
    valor_variavel: r.valorVariavel,
    conta_id: conta?._id ?? null,
    cartao_id: cartao?._id ?? null,
    categoria_id: categoriaId,
    frequencia: r.frequencia,
    intervalo_meses: r.frequencia === 'meses' ? (r.intervaloMeses ?? null) : null,
    regra: regraPara(r.frequencia, r.regra ?? null, inicio),
    inicio,
    fim: r.fim ?? null,
    assinatura: r.tipo === 'despesa' && r.assinatura,
    automatica: r.automatica,
    palavras: [...new Set(r.palavras)],
    observacao: r.observacao || null,
    anteriores: [],
    excecoes: [],
    apagada: false,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
}

const regraPara = (frequencia: RecorrenciaDoc['frequencia'], regra: RecorrenciaDoc['regra'], inicio: Data): RecorrenciaDoc['regra'] =>
  porSemana(frequencia) ? null : (regra ?? { tipo: 'dia_do_mes', dia: diaDe(inicio) });

export async function criarRecorrencia(c: Contexto, pedido: NovaRecorrencia): Promise<Recorrencia> {
  if (pedido.id) {
    const ja = await c.d.recorrencias.porId(pedido.id);
    if (ja) return comResolvidas(c, ja);
  }
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const doc = montarRecorrencia(c, refs, pedido);
  if ((await c.d.recorrencias.contar({ apagada: false }, MAXIMO_DE_CONTAS_FIXAS)) >= MAXIMO_DE_CONTAS_FIXAS) {
    throw conflito(`São no máximo ${MAXIMO_DE_CONTAS_FIXAS} contas fixas. Apague alguma que não usa mais.`);
  }
  try {
    const gravada = await c.d.recorrencias.inserir(doc);
    await refazerAutomaticas(c);
    return comResolvidas(c, gravada);
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const ja = await c.d.recorrencias.porId(doc._id);
    if (!ja) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return comResolvidas(c, ja);
  }
}

async function comResolvidas(c: Contexto, r: RecorrenciaDoc): Promise<Recorrencia> {
  const { resolvidas } = await c.d.juntar<{ resolvidas: Resolvida }>({ resolvidas: PEDACO_DAS_RESOLVIDAS(c.hoje, r._id) });
  return recorrenciaParaApi(r, chaves(resolvidas), c.hoje);
}

export async function exigirRecorrencia(d: DadosDaPessoa, id: string): Promise<RecorrenciaDoc> {
  const r = await d.recorrencias.porId(id);
  if (!r) throw naoEncontrada('Essa conta fixa');
  return r;
}

export async function verRecorrencia(c: Contexto, id: string): Promise<RespostaEnviada<'verRecorrencia'>> {
  const r = await c.d.juntar<{ recorrencia: RecorrenciaDoc; confirmadas: LancamentoDoc; resolvidas: Resolvida }>({
    recorrencia: { de: 'recorrencias', etapas: [{ $match: { _id: id } }] },
    confirmadas: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: id } }, { $sort: { ocorrencia: -1 } }, { $limit: 24 }] },
    resolvidas: PEDACO_DAS_RESOLVIDAS(c.hoje, id),
  });
  const [rec] = r.recorrencia;
  if (!rec) throw naoEncontrada('Essa conta fixa');
  const resolvidas = chaves(r.resolvidas);
  const paraCaixa = recorrenciaParaCaixa(rec);
  const desde = somarMesesNaData(c.hoje, -MESES_DE_ATRASO);
  const ate = ateQuando(rec, c.hoje);
  const abertas = rec.apagada ? [] : ocorrenciasEmAberto([paraCaixa], resolvidas, desde, ate);
  const atrasadas = abertas.filter((o) => o.data < c.hoje);
  const proximas = abertas.filter((o) => o.data >= c.hoje).slice(0, 12);
  const puladas = gerarOcorrencias(paraCaixa, desde, ate)
    .filter((o) => o.pulada)
    .map((o): OcorrenciaDeRecorrencia => ({ ...o, recorrenciaId: rec._id, tipo: rec.tipo, valor: o.valorDaExcecao ?? o.dados.valor }));
  const mostrar = (o: OcorrenciaDeRecorrencia) => previstaParaApi(o, c.hoje, rec.assinatura);
  return {
    recorrencia: recorrenciaParaApi(rec, resolvidas, c.hoje),
    emAberto: [...atrasadas, ...proximas].map(mostrar),
    puladas: puladas.map(mostrar),
    confirmadas: r.confirmadas.sort((a, b) => ((a.ocorrencia ?? '') < (b.ocorrencia ?? '') ? 1 : -1)).map(lancamentoParaApi),
  };
}

// ---------------------------------------------------------------------------
// Mudar
// ---------------------------------------------------------------------------

const versaoAtual = (r: RecorrenciaDoc): VersaoDaRecorrencia => ({
  descricao: r.descricao,
  valor: r.valor,
  valor_variavel: r.valor_variavel,
  conta_id: r.conta_id,
  cartao_id: r.cartao_id,
  categoria_id: r.categoria_id,
  frequencia: r.frequencia,
  intervalo_meses: r.intervalo_meses,
  regra: r.regra,
  inicio: r.inicio,
});

type MudancaDaVersao = Partial<Omit<VersaoDaRecorrencia, 'inicio'>>;
type PartesQueMudam = Pick<RecorrenciaDoc, keyof VersaoDaRecorrencia | 'anteriores' | 'excecoes'>;
type Quando = { aPartirDe: Data | null; proximaEm: Data | null };

const agendaDe = (v: Pick<VersaoDaRecorrencia, 'frequencia' | 'intervalo_meses' | 'regra' | 'inicio'>): Agenda => ({
  frequencia: v.frequencia,
  intervaloMeses: v.intervalo_meses,
  regra: v.regra,
  inicio: v.inicio,
});

/**
 * Como a conta fica depois da mudança.
 *
 * Com uma data, o jeito antigo é guardado e vale até ali. Trocar de "todo mês" para "toda semana"
 * também abre uma parte nova a partir de hoje: senão apareceriam semanas atrasadas que nunca existiram.
 * Fora isso, a conta segue no mesmo compasso (veja `inicioNoCompasso`).
 */
export function mudarDaquiEmDiante(r: PartesQueMudam, m: MudancaDaVersao, { aPartirDe, proximaEm }: Quando, hoje: Data): PartesQueMudam {
  const antiga = versaoAtual(r as RecorrenciaDoc);
  const nova: VersaoDaRecorrencia = { ...antiga, ...m };
  if (nova.frequencia !== 'meses') nova.intervalo_meses = null;
  const semanal = porSemana(nova.frequencia);
  const trocouRitmo = !mesmoRitmo(agendaDe(antiga), agendaDe(nova));
  const corte = proximaEm ?? aPartirDe ?? (trocouRitmo && antiga.inicio < hoje ? hoje : null);
  if (semanal) nova.regra = null;
  else if (!m.regra) {
    // Continua o dia que já era. Se a pessoa disse a próxima data, ou se era semanal, vale o dia dela.
    const continua = antiga.regra !== null && (proximaEm === null || antiga.regra.tipo === 'dia_util');
    nova.regra = continua ? antiga.regra : { tipo: 'dia_do_mes', dia: diaDe(corte ?? antiga.inicio) };
  }

  if (corte === null) {
    if (m.regra && !semanal && !trocouRitmo) {
      // Trocar só o dia não pula nem adianta o mês. Na mensal, o dia novo ainda pode cair neste.
      const noMes = inicioNoCompasso(agendaDe(antiga), nova.regra, antiga.inicio, r.anteriores.at(-1)?.ate ?? null);
      nova.inicio = mesesDoIntervalo(agendaDe(nova)) === 1 ? menorData(antiga.inicio, noMes) : noMes;
    }
    // Sem data: nome, lugar e categoria valem também para o que ficou em aberto lá atrás.
    const comuns: Partial<VersaoDaRecorrencia> = {};
    if (m.descricao !== undefined) comuns.descricao = m.descricao;
    if (m.categoria_id !== undefined) comuns.categoria_id = m.categoria_id;
    if (m.conta_id !== undefined) comuns.conta_id = m.conta_id;
    if (m.cartao_id !== undefined) comuns.cartao_id = m.cartao_id;
    return { ...nova, anteriores: r.anteriores.map((v) => ({ ...v, ...comuns })), excecoes: r.excecoes };
  }

  // A mudança pode começar antes de outra que já estava marcada para o futuro: vale a de agora.
  const versoes: (VersaoDaRecorrencia & { ate: Data | null })[] = [...r.anteriores, { ...antiga, ate: null }];
  const base = versoes.findLast((v) => v.inicio <= corte) ?? versoes[0] ?? antiga;
  // Nas mensais a cobrança é do mês: trocar do dia 10 para o dia 5 vale para o mês inteiro.
  const doDia = semanal || porSemana(base.frequencia);
  let de = doDia ? corte : primeiroDia(mesDe(corte));
  if (proximaEm !== null) de = menorData(de, hoje);
  const anteriores = versoes
    .filter((v) => primeiraDaAgenda(agendaDe(v), v.inicio) < de)
    .map((v) => ({ ...v, ate: v.ate === null ? de : menorData(v.ate, de) }));

  if (proximaEm !== null) nova.inicio = semanal ? proximaEm : maiorData(primeiroDia(mesDe(proximaEm)), de);
  else if (mesmoRitmo(agendaDe(base), agendaDe(nova))) nova.inicio = inicioNoCompasso(agendaDe(base), nova.regra, de, anteriores.at(-1)?.ate ?? null);
  else nova.inicio = semanal ? corte : maiorData(base.inicio, de);

  const mudouDia = m.regra !== undefined || trocouRitmo || proximaEm !== null;
  const excecoes = r.excecoes
    .map((e) => (e.ocorrencia >= de.slice(0, e.ocorrencia.length) ? { ...e, valor: m.valor === undefined ? e.valor : null, data: mudouDia ? null : e.data } : e))
    .filter((e) => e.pulada || e.valor !== null || e.data !== null);
  return { ...nova, anteriores, excecoes };
}

export async function mudarRecorrencia(c: Contexto, id: string, m: CorpoRecebido<'mudarRecorrencia'>): Promise<Recorrencia> {
  const { refs, extras } = await carregarReferencias<{ rec: RecorrenciaDoc }>(c.d, c.pessoa, { extras: { rec: { de: 'recorrencias', etapas: [{ $match: { _id: id } }] } } });
  const rec = extras.rec[0];
  if (!rec || rec.apagada) throw naoEncontrada('Essa conta fixa');
  if (m.contaId && m.cartaoId) throw invalido({ cartaoId: 'Escolha a conta ou o cartão, não os dois.' });
  if (m.cartaoId && rec.tipo === 'receita') throw invalido({ cartaoId: 'Renda cai numa conta, não no cartão.' });
  if (m.contaId) refs.conta(m.contaId, { arquivada: m.contaId === rec.conta_id });
  if (m.cartaoId) refs.cartao(m.cartaoId, { arquivado: m.cartaoId === rec.cartao_id });
  if (m.categoriaId) refs.categoria(m.categoriaId, rec.tipo, { arquivada: m.categoriaId === rec.categoria_id });
  for (const campo of ['aPartirDe', 'proximaEm'] as const) {
    const data = m[campo];
    if (data && (data < somarMesesNaData(c.hoje, -MESES_DE_ATRASO) || data > somarMesesNaData(c.hoje, 60))) throw invalido({ [campo]: 'Escolha uma data mais perto de hoje.' });
  }

  const versao: MudancaDaVersao = {};
  if (m.descricao !== undefined) versao.descricao = m.descricao;
  if (m.valor !== undefined) versao.valor = m.valor;
  if (m.valorVariavel !== undefined) versao.valor_variavel = m.valorVariavel;
  if (m.contaId) Object.assign(versao, { conta_id: m.contaId, cartao_id: null });
  if (m.cartaoId) Object.assign(versao, { cartao_id: m.cartaoId, conta_id: null });
  if (m.categoriaId) versao.categoria_id = m.categoriaId;
  if (m.frequencia !== undefined) versao.frequencia = m.frequencia;
  if (m.intervaloMeses !== undefined) versao.intervalo_meses = m.intervaloMeses;
  if (m.regra !== undefined) versao.regra = m.regra;

  const agenda = mudarDaquiEmDiante(rec, versao, { aPartirDe: m.aPartirDe ?? null, proximaEm: m.proximaEm ?? null }, c.hoje);
  if (agenda.valor === null && !agenda.valor_variavel) throw invalido({ valor: 'Escreva o valor ou marque que ele muda todo mês.' });
  if (agenda.frequencia === 'meses' && !agenda.intervalo_meses) throw invalido({ intervaloMeses: 'Diga de quantos em quantos meses.' });
  if (agenda.anteriores.length > MAXIMO_DE_MUDANCAS) throw conflito('Esta conta já mudou vezes demais. Encerre esta e crie outra.');
  const fim = m.fim === undefined ? rec.fim : m.fim;
  if (fim !== null && fim < agenda.inicio) {
    throw invalido(m.fim === undefined ? { geral: 'Esta conta termina antes dessa data. Mude também o fim.' } : { fim: 'O fim precisa ser depois do começo.' });
  }

  const nova = await c.d.recorrencias.mudar(
    { _id: id, atualizado_em: rec.atualizado_em },
    {
      $set: {
        ...agenda,
        fim,
        ...(m.assinatura === undefined ? {} : { assinatura: rec.tipo === 'despesa' && m.assinatura }),
        ...(m.automatica === undefined ? {} : { automatica: m.automatica }),
        ...(m.palavras === undefined ? {} : { palavras: [...new Set(m.palavras)] }),
        ...(m.observacao === undefined ? {} : { observacao: m.observacao || null }),
        atualizado_em: c.agora,
      },
    },
  );
  if (!nova) throw mudouAoMesmoTempo();
  await refazerAutomaticas(c);
  return comResolvidas(c, nova);
}

const mudouAoMesmoTempo = (): ErroDaApi => conflito('Essa conta fixa mudou em outro aparelho agora mesmo. Abra de novo e repita a mudança.');

type Lugar = Pick<VersaoDaRecorrencia, 'conta_id' | 'cartao_id'>;

/** Contas fixas que ainda cobram. */
export const VIVAS = (hoje: Data) => ({ apagada: false, $or: [{ fim: null }, { fim: { $gte: hoje } }] });

/**
 * Uma conta ou um cartão saiu de uso: as contas fixas que cobravam ali vão para outro lugar. O que
 * ficou em aberto de antes de um "mudar deste em diante" acompanha.
 */
export async function levarContasFixas(c: Contexto, d: DadosDaPessoa, saiu: string, destino: Lugar | null): Promise<void> {
  const daqui = (v: Lugar) => v.conta_id === saiu || v.cartao_id === saiu;
  const passamPorAqui = ['conta_id', 'cartao_id', 'anteriores.conta_id', 'anteriores.cartao_id'].map((campo) => ({ [campo]: saiu }));
  const vivas = await d.recorrencias.achar({ $and: [VIVAS(c.hoje), { $or: passamPorAqui }] });
  await d.recorrencias.atualizarCadaUm(
    vivas.flatMap((r) => {
      const lugar = daqui(r) ? destino : { conta_id: r.conta_id, cartao_id: r.cartao_id };
      if (!lugar) return [];
      return [{ id: r._id, mudanca: { $set: { ...lugar, anteriores: r.anteriores.map((v) => (daqui(v) ? { ...v, ...lugar } : v)), atualizado_em: c.agora } } }];
    }),
  );
}

/** Com pagamentos antigos, só some da lista: eles continuam ligados a ela. */
export async function apagarRecorrencia(c: Contexto, id: string, modo: 'encerrar' | 'apagar'): Promise<void> {
  const rec = await exigirRecorrencia(c.d, id);
  if (modo === 'encerrar') {
    const ontem = somarDias(c.hoje, -1);
    await c.d.recorrencias.atualizarUm({ _id: id }, { $set: { fim: rec.fim === null ? ontem : menorData(rec.fim, ontem), atualizado_em: c.agora } });
  } else if (await c.d.lancamentos.existe({ recorrencia_id: id })) {
    await c.d.recorrencias.atualizarUm({ _id: id }, { $set: { apagada: true, atualizado_em: c.agora } });
  } else {
    await c.d.recorrencias.apagarUm({ _id: id });
  }
}

// ---------------------------------------------------------------------------
// Uma cobrança só
// ---------------------------------------------------------------------------

async function acharOcorrencia(d: DadosDaPessoa, id: string, chave: string) {
  const rec = await exigirRecorrencia(d, id);
  const o = rec.apagada ? null : ocorrenciaDaChave(recorrenciaParaCaixa(rec), chave);
  if (!o) throw naoEncontrada('Essa cobrança');
  return { rec, o };
}

export async function confirmarOcorrencia(
  c: Contexto,
  id: string,
  chave: string,
  p: CorpoRecebido<'confirmarOcorrencia'>,
  origem: LancamentoDoc['origem'] = 'recorrencia',
): Promise<{ doc: LancamentoDoc; repetido: boolean }> {
  const { refs, extras } = await carregarReferencias<{ rec: RecorrenciaDoc; feito: LancamentoDoc }>(c.d, c.pessoa, {
    extras: {
      rec: { de: 'recorrencias', etapas: [{ $match: { _id: id } }] },
      feito: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: id, ocorrencia: chave } }, { $limit: 1 }] },
    },
  });
  const [rec] = extras.rec;
  if (!rec) throw naoEncontrada('Essa conta fixa');
  const [feito] = extras.feito;
  if (feito) return { doc: feito, repetido: true };
  const o = rec.apagada ? null : ocorrenciaDaChave(recorrenciaParaCaixa(rec), chave);
  if (!o) throw naoEncontrada('Essa cobrança');
  if (o.pulada) throw conflito('Essa cobrança foi pulada. Traga de volta antes de confirmar.');
  if (p.contaId && p.cartaoId) throw invalido({ cartaoId: 'Escolha a conta ou o cartão, não os dois.' });
  if (p.cartaoId && rec.tipo === 'receita') throw invalido({ cartaoId: 'Renda cai numa conta, não no cartão.' });

  const cartaoId = p.cartaoId ?? (p.contaId ? null : o.dados.cartaoId);
  const cartao: CartaoDoc | null = cartaoId ? refs.cartao(cartaoId, { arquivado: cartaoId === o.dados.cartaoId }) : null;
  // A conta daquela época pode ter sido arquivada: aí vale a de agora ou, sem ela, a principal.
  const viva = [o.dados.contaId, rec.conta_id].find((x) => x !== null && refs.contas.get(x)?.arquivada === false);
  const contaId = cartao ? null : (p.contaId ? refs.conta(p.contaId) : viva ? refs.conta(viva) : refs.contaPadrao())._id;
  const valor = p.valor ?? o.valorDaExcecao ?? o.dados.valor;
  if (valor === null) throw invalido({ valor: 'Escreva o valor desta conta.' });
  // No cartão a cobrança cai na data dela. Em conta, quem paga antes paga hoje.
  const data = p.data ?? (cartao ? o.data : menorData(o.data, c.hoje));
  if (!cartao && data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });

  const doc = lancamentoDaOcorrencia(c, rec, o, { valor, data, contaId, cartao, titular: cartao ? refs.titular(cartao) : null });
  let gravado: LancamentoDoc;
  try {
    gravado = await c.d.lancamentos.inserir({ ...doc, origem });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const outro = (await c.d.lancamentos.acharUm({ recorrencia_id: id, ocorrencia: chave })) ?? (await c.d.lancamentos.porId(idDaOcorrencia(c.d.usuarioId, id, chave)));
    if (!outro) throw conflito('Não consegui confirmar. Tente de novo.');
    return { doc: outro, repetido: true };
  }
  await aprenderValor(c, rec, valor);
  return { doc: gravado, repetido: false };
}

/** Conta que varia: o último valor pago vira a estimativa do próximo mês. */
export async function aprenderValor(c: Contexto, rec: Pick<RecorrenciaDoc, '_id' | 'valor' | 'valor_variavel'>, valor: number): Promise<void> {
  if (rec.valor_variavel && rec.valor !== valor) await c.d.recorrencias.atualizarUm({ _id: rec._id, valor_variavel: true }, { $set: { valor } });
}

/** Mexe numa cobrança só, desde que ela ainda não tenha sido paga. */
async function mudarUma(c: Contexto, id: string, chave: string, mexer: (d: DadosDaPessoa, rec: RecorrenciaDoc, dataOriginal: Data) => Promise<void>): Promise<Recorrencia> {
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const { rec, o } = await acharOcorrencia(d, id, chave);
    if (await d.lancamentos.existe({ recorrencia_id: id, ocorrencia: chave })) {
      throw conflito('Essa cobrança já foi confirmada. Mude o lançamento dela.');
    }
    await mexer(d, rec, o.dataOriginal);
  });
  await refazerAutomaticas(c);
  return comResolvidas(c, await exigirRecorrencia(c.d, id));
}

export const pularOcorrencia = (c: Contexto, id: string, chave: string): Promise<Recorrencia> =>
  mudarUma(c, id, chave, (d, rec) => marcarPulada(d, rec, chave, true, c.agora));

export const voltarOcorrencia = (c: Contexto, id: string, chave: string): Promise<Recorrencia> =>
  mudarUma(c, id, chave, (d, rec) => marcarPulada(d, rec, chave, false, c.agora));

export function mudarOcorrencia(c: Contexto, id: string, chave: string, m: CorpoRecebido<'mudarOcorrencia'>): Promise<Recorrencia> {
  return mudarUma(c, id, chave, async (d, rec, dataOriginal) => {
    if (m.data && (m.data < somarDias(dataOriginal, -31) || m.data > somarDias(dataOriginal, 31))) {
      throw invalido({ data: 'Escolha uma data até 31 dias antes ou depois da original.' });
    }
    const atual = rec.excecoes.find((e) => e.ocorrencia === chave) ?? { ocorrencia: chave, pulada: false, valor: null, data: null };
    const nova = { ...atual, valor: m.valor === undefined ? atual.valor : m.valor, data: m.data === undefined ? atual.data : m.data };
    const outras = rec.excecoes.filter((e) => e.ocorrencia !== chave);
    const excecoes = nova.pulada || nova.valor !== null || nova.data !== null ? [...outras, nova] : outras;
    await d.recorrencias.atualizarUm({ _id: id }, { $set: { excecoes, atualizado_em: c.agora } });
  });
}
