import type { CartaoDoc, ChaveDeCapturaDoc, ContaDoc, LancamentoDoc, RecorrenciaDoc } from '../banco/documentos.ts';
import type { SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, RespostaEnviada } from '../contrato/index.ts';
import { INSTITUICOES } from '../contrato/instituicoes.ts';
import { apelidosDe } from '../dominio/assistente/carteira.ts';
import { MESES_DE_ATRASO, casarComRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../dominio/compromissos.ts';
import { diasEntre, formatarDiaMes, maiorData, mesDe, somarDias, somarMesesNaData } from '../dominio/datas.ts';
import { formatarReais, lerDinheiro, reaisParaCentavos } from '../dominio/dinheiro.ts';
import { normalizarEstabelecimento } from '../dominio/estabelecimento.ts';
import { mesmoNome, nomeParaMostrar } from '../dominio/extrato.ts';
import { type MovimentoLido, lerDataDaCaptura, lerNotificacao } from '../dominio/notificacao.ts';
import { simplificar } from '../dominio/texto.ts';
import { conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { hashDoSegredo, idDerivado, novoId, novoSegredo } from '../util/ids.ts';
import { recorrenciaParaCaixa } from './conversoes.ts';
import { type PedidoDeLancamento, documentosDoPedido } from './lancamentos.ts';
import { aprenderValor } from './recorrencias.ts';
import { RECORRENCIAS_VIVAS, type Referencias, carregarReferencias } from './referencias.ts';

/** Registro automático: Atalhos do iPhone e apps de automação do Android mandam a compra para cá. */

const TRES_MINUTOS = 180_000;
/** O app anota a assinatura no dia dela; a cobrança de verdade pode cair uns dias antes ou depois. */
const DIAS_DA_AUTOMATICA = 6;

type Corpo = CorpoRecebido<'capturar'>;

interface Entendido {
  pedido: PedidoDeLancamento;
  docs: SemDono<LancamentoDoc>[];
  onde: string;
  revisar: string | null;
  lugar: string | null;
  recorrencia: RecorrenciaDoc | null;
  /** Já estava anotado pelo próprio app, como conta fixa. */
  jaAnotado: LancamentoDoc | null;
}

function lerCorpo(corpo: Corpo, hoje: string): MovimentoLido | { tipo: 'ignorar'; motivo: string } {
  if (corpo.valor === undefined) return lerNotificacao(corpo.texto ?? '', hoje);
  const valor = typeof corpo.valor === 'number' ? reaisParaCentavos(corpo.valor) : lerDinheiro(corpo.valor);
  if (valor === null || valor === 0) throw invalido({ valor: 'Não entendi o valor. Mande só o número, como 24,90.' });
  return {
    tipo: 'gasto',
    valor: Math.abs(valor),
    lugar: corpo.estabelecimento?.trim() || null,
    final: null,
    forma: corpo.cartao?.trim() ? 'cartao' : null,
    parcelas: null,
    data: null,
  };
}

/** O nome que o celular manda ("Nubank Mastercard") combina com o cadastro? */
function achados<T extends { nome: string; instituicao: string | null }>(texto: string, itens: readonly T[]): T[] {
  if (texto === '') return [];
  const alvo = ` ${simplificar(texto).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ')} `;
  const pelo = (nomes: (item: T) => string[]) => itens.filter((i) => nomes(i).some((n) => n.length >= 2 && alvo.includes(` ${n} `)));
  const peloNome = pelo((i) => apelidosDe(i.nome).map((a) => a.texto));
  return peloNome.length > 0 ? peloNome : pelo((i) => INSTITUICOES.filter((x) => x.chave === i.instituicao).flatMap((x) => x.apelidos));
}

interface Forma {
  contaId?: string;
  cartaoId?: string;
  nome: string;
  duvida: string | null;
}

function acharForma(refs: Referencias, lido: MovimentoLido, nomeDado: string, igual: LancamentoDoc | undefined): Forma {
  const cartoes = [...refs.cartoes.values()].filter((k) => !k.arquivado);
  const contas = [...refs.contas.values()].filter((x) => !x.arquivada);
  const noCartao = (k: CartaoDoc, duvida: string | null = null): Forma => ({ cartaoId: k._id, nome: k.nome, duvida });
  const naConta = (x: ContaDoc, duvida: string | null = null): Forma => ({ contaId: x._id, nome: x.nome, duvida });

  const podeCartao = lido.tipo !== 'entrada' && lido.forma !== 'conta';
  const final = lido.final ?? /(\d{4})\D*$/.exec(nomeDado)?.[1] ?? null;
  if (podeCartao) {
    const peloFinal = final === null ? [] : cartoes.filter((k) => k.final === final);
    const lista = peloFinal.length > 0 ? peloFinal : achados(nomeDado, cartoes);
    const [primeiro] = lista;
    if (primeiro) return noCartao(primeiro, lista.length > 1 ? 'há mais de um cartão com esse nome.' : null);
  }
  const [conta, ...outras] = achados(nomeDado, contas);
  if (conta) return naConta(conta, outras.length > 0 ? 'há mais de uma conta com esse nome.' : lido.forma === 'cartao' ? `não achei o cartão ${nomeDado.slice(0, 40)}.` : null);

  const semPista = nomeDado === '' && final === null;
  if (semPista && lido.forma !== 'conta') {
    // Sem nenhuma pista: o mesmo lugar da última vez.
    const cartao = podeCartao && igual?.cartao_id ? cartoes.find((k) => k._id === igual.cartao_id) : undefined;
    if (cartao) return noCartao(cartao);
    const [unico] = cartoes;
    if (lido.forma === 'cartao' && unico && cartoes.length === 1) return noCartao(unico);
  }
  const mesma = igual?.conta_id ? contas.find((x) => x._id === igual.conta_id) : undefined;
  const padrao = refs.contaPadrao();
  if (lido.forma === 'cartao') return naConta(padrao, semPista ? 'não sei em qual cartão foi.' : `não achei o cartão ${(nomeDado || `final ${final}`).slice(0, 40)}.`);
  if (mesma) return naConta(mesma);
  return naConta(padrao, contas.length + (podeCartao ? cartoes.length : 0) > 1 ? 'veja se foi nesta conta mesmo.' : null);
}

/** Valor bem diferente do esperado não é a mesma conta: é outra compra no mesmo lugar. */
function valorPlausivel(esperado: number | null, valor: number, variavel: boolean): boolean {
  if (esperado === null) return true;
  return variavel ? valor <= esperado * 3 && valor >= esperado / 3 : Math.abs(valor - esperado) <= esperado * 0.3;
}

async function entender(c: Contexto, corpo: Corpo): Promise<Entendido | { ignorar: string }> {
  const lido = lerCorpo(corpo, c.hoje);
  if (lido.tipo === 'ignorar') return { ignorar: lido.motivo };
  const data = lerDataDaCaptura(corpo.data, c.hoje) ?? lido.data ?? c.hoje;
  const estabelecimento = normalizarEstabelecimento(lido.lugar ?? '');
  const tipo = lido.tipo === 'entrada' ? ('receita' as const) : ('despesa' as const);
  const desde = maiorData(somarDias(data, -31), somarMesesNaData(c.hoje, -MESES_DE_ATRASO));

  const { refs, extras } = await carregarReferencias<{ perto: LancamentoDoc; igual: LancamentoDoc; recorrencias: RecorrenciaDoc; resolvidas: { recorrencia_id: string; ocorrencia: string } }>(c.d, c.pessoa, {
    estabelecimentos: [estabelecimento],
    extras: {
      perto: { de: 'lancamentos', etapas: [{ $match: { data: { $gte: somarDias(data, -DIAS_DA_AUTOMATICA), $lte: somarDias(data, DIAS_DA_AUTOMATICA) }, tipo, valor: lido.valor } }] },
      igual: { de: 'lancamentos', etapas: [{ $match: { estabelecimento: estabelecimento || null, tipo } }, { $sort: { data: -1 } }, { $limit: 1 }] },
      recorrencias: RECORRENCIAS_VIVAS,
      resolvidas: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }] },
    },
  });

  const palavras = new Map(extras.recorrencias.map((r) => [r._id, r.palavras]));
  const combina = (l: LancamentoDoc) =>
    lido.lugar !== null && [l.estabelecimento, ...(palavras.get(l.recorrencia_id ?? '') ?? []).map(normalizarEstabelecimento)].some((n) => mesmoNome(n, estabelecimento));
  const jaAnotado = lido.tipo === 'estorno' ? null : (extras.perto.find((l) => l.origem === 'recorrencia' && l.sentido !== (tipo === 'receita' ? 'saida' : 'entrada') && combina(l)) ?? null);
  const aMao = extras.perto.find((l) => l.data === data && l.origem !== 'captura' && l !== jaAnotado && combina(l));

  const forma = acharForma(refs, lido, corpo.cartao?.trim() ?? '', extras.igual[0]);
  let revisar = forma.duvida;
  let descricao = lido.lugar === null ? (lido.tipo === 'entrada' ? 'Entrada' : lido.tipo === 'estorno' ? 'Estorno' : 'Gasto') : nomeParaMostrar(lido.lugar);
  const sugestao = lido.lugar === null ? null : refs.sugerir(lido.lugar, tipo);
  let categoriaId = sugestao?.categoriaId ?? refs.categoriaOutros(tipo);
  if (lido.lugar === null) revisar ??= 'o aviso não disse o lugar.';
  else if (sugestao === null || sugestao.origem === 'outros') revisar ??= 'escolha a categoria.';
  if (aMao) revisar = `parece repetido, você já anotou ${aMao.descricao} nesse dia.`;

  let recorrencia: RecorrenciaDoc | null = null;
  let ocorrencia: string | null = null;
  if (lido.tipo !== 'estorno' && lido.parcelas === null && lido.lugar !== null) {
    const emAberto = ocorrenciasEmAberto(extras.recorrencias.map(recorrenciaParaCaixa), new Set(extras.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia))), desde, somarDias(data, 31));
    const casada = casarComRecorrencia({ descricao: lido.lugar, valor: lido.valor, data, tipo }, emAberto, palavras, normalizarEstabelecimento, diasEntre);
    const rec = extras.recorrencias.find((r) => r._id === casada?.recorrenciaId);
    if (casada && rec && valorPlausivel(casada.valorEsperado, lido.valor, rec.valor_variavel)) {
      recorrencia = rec;
      ocorrencia = casada.chave;
      const dela = emAberto.find((o) => o.recorrenciaId === casada.recorrenciaId && o.chave === casada.chave);
      descricao = dela?.dados.descricao ?? descricao;
      categoriaId = dela?.dados.categoriaId ?? categoriaId;
      revisar = casada.mesmoValor || rec.valor_variavel || casada.valorEsperado === null ? forma.duvida : `esperava ${formatarReais(casada.valorEsperado)} nesta conta fixa.`;
    }
  }

  const pedido: PedidoDeLancamento = {
    tipo,
    estorno: lido.tipo === 'estorno',
    descricao,
    valor: lido.valor,
    data,
    categoriaId,
    ...(forma.cartaoId ? { cartaoId: forma.cartaoId } : { contaId: forma.contaId }),
    ...(forma.cartaoId && lido.parcelas !== null && lido.valor >= lido.parcelas ? { parcelas: { quantidade: lido.parcelas, aPartirDa: 1 } } : {}),
    ...(recorrencia && ocorrencia ? { recorrencia: { id: recorrencia._id, ocorrencia } } : {}),
  } as PedidoDeLancamento;
  const docs = documentosDoPedido(c, refs, pedido, novoId(), { origem: 'captura', revisar: revisar === null ? null : comPonto(revisar) }).map((d) => ({
    ...d,
    estabelecimento: estabelecimento || d.estabelecimento,
  }));
  return { pedido, docs, onde: forma.nome, revisar, lugar: lido.lugar === null ? null : estabelecimento, recorrencia, jaAnotado };
}

const comPonto = (motivo: string): string => motivo.charAt(0).toUpperCase() + motivo.slice(1);

function contar(e: Entendido): string {
  const valor = formatarReais(e.pedido.valor);
  const { descricao } = e.pedido;
  const vezes = e.pedido.parcelas ? ` em ${e.pedido.parcelas.quantidade}x` : '';
  const oQue =
    e.pedido.tipo === 'receita'
      ? `a entrada de ${valor}${descricao === 'Entrada' ? '' : `: ${descricao}`}`
      : e.pedido.estorno
        ? `o estorno de ${valor}${descricao === 'Estorno' ? '' : ` de ${descricao}`}`
        : `${valor}${vezes}${descricao === 'Gasto' ? '' : ` em ${descricao}`}`;
  return `${oQue} (${e.onde}).${e.revisar === null ? '' : ` Confira no app: ${e.revisar}`}`;
}

export async function capturar(c: Contexto, corpo: Corpo): Promise<RespostaEnviada<'capturar'>> {
  const e = await entender(c, corpo);
  if ('ignorar' in e) return { situacao: 'ignorado', mensagem: e.ignorar, lancamentoId: null };
  const repetido = (l: LancamentoDoc) => ({ situacao: 'repetido' as const, mensagem: `${l.descricao} de ${formatarReais(l.valor)} já estava anotado em ${formatarDiaMes(l.data)}.`, lancamentoId: l._id });
  if (e.jaAnotado) return repetido(e.jaAnotado);

  const [primeiro] = e.docs;
  if (!primeiro) throw conflito('Não consegui anotar. Tente de novo.');
  try {
    const antes = await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      // Dois avisos da mesma compra chegam quase juntos: quem mexe aqui faz o outro esperar.
      const trava = idDerivado('captura', c.d.usuarioId, primeiro.valor);
      await d.capturas_recentes.mudar({ _id: trava }, { $set: { lancamento_id: primeiro._id, expira_em: new Date(c.agora.getTime() + TRES_MINUTOS) } }, { criar: true });
      const recentes = await d.lancamentos.achar({
        data: { $gte: somarDias(c.hoje, -60) },
        origem: 'captura',
        sentido: primeiro.sentido,
        valor: primeiro.valor,
        criado_em: { $gt: new Date(c.agora.getTime() - TRES_MINUTOS) },
      });
      const igual = recentes.find((l) => e.lugar === null || SEM_LUGAR.test(l.estabelecimento) || mesmoNome(l.estabelecimento, e.lugar));
      if (igual) return igual;
      await d.lancamentos.inserirVarios(e.docs);
      return null;
    });
    if (antes) return repetido(antes);
  } catch (erro) {
    if (!ehRepetido(erro) || !e.pedido.recorrencia) throw erro;
    // A conta fixa foi confirmada enquanto o aviso chegava.
    const paga = await c.d.lancamentos.acharUm({ recorrencia_id: e.pedido.recorrencia.id, ocorrencia: e.pedido.recorrencia.ocorrencia });
    if (!paga) throw erro;
    return repetido(paga);
  }
  if (e.recorrencia) await aprenderValor(c, e.recorrencia, e.pedido.valor);
  return { situacao: e.revisar === null ? 'anotado' : 'revisar', mensagem: `Anotei ${contar(e)}`, lancamentoId: primeiro._id };
}

const SEM_LUGAR = /^(?:GASTO|ENTRADA|ESTORNO)$/;

/** Mostra o que o app entenderia, sem gravar nada. */
export async function testarCaptura(c: Contexto, corpo: Corpo): Promise<RespostaEnviada<'testarCaptura'>> {
  const e = await entender(c, corpo);
  if ('ignorar' in e) return { mensagem: e.ignorar, entendido: null };
  const [primeiro] = e.docs;
  return {
    mensagem: e.jaAnotado ? `${e.jaAnotado.descricao} já está anotado em ${formatarDiaMes(e.jaAnotado.data)}: eu não anotaria de novo.` : `Eu anotaria ${contar(e)}`,
    entendido: {
      valor: e.pedido.valor,
      descricao: e.pedido.descricao,
      data: e.pedido.data,
      contaId: primeiro?.conta_id ?? null,
      cartaoId: primeiro?.cartao_id ?? null,
      categoriaId: e.pedido.categoriaId ?? null,
      revisar: e.revisar !== null,
      motivo: e.revisar === null ? null : comPonto(e.revisar),
    },
  };
}

// ---------------------------------------------------------------------------
// Chaves
// ---------------------------------------------------------------------------

const MAXIMO_DE_CHAVES = 10;

const chaveParaApi = (k: ChaveDeCapturaDoc) => ({ id: k._id, nome: k.nome, final: k.final, criadaEm: k.criado_em.toISOString(), usadaEm: k.usada_em?.toISOString() ?? null });

export async function listarChaves(c: Contexto): Promise<RespostaEnviada<'listarChaves'>> {
  return { chaves: (await c.d.chaves_captura.achar({}, { sort: { criado_em: -1 } })).map(chaveParaApi) };
}

export async function criarChave(c: Contexto, nome: string, urlDaApi: string): Promise<RespostaEnviada<'criarChave'>> {
  if ((await c.d.chaves_captura.contar()) >= MAXIMO_DE_CHAVES) throw conflito(`São no máximo ${MAXIMO_DE_CHAVES} chaves. Apague uma que você não usa mais.`);
  const segredo = `cap_${novoSegredo()}`;
  const chave = await c.d.chaves_captura.inserir({ _id: novoId(), nome, chave_hash: hashDoSegredo(segredo), final: segredo.slice(-4), criado_em: c.agora, usada_em: null });
  return { chave: chaveParaApi(chave), segredo, url: `${urlDaApi}/api/captura` };
}

export async function apagarChave(c: Contexto, id: string): Promise<void> {
  if (!(await c.d.chaves_captura.apagarUm({ _id: id }))) throw naoEncontrada('Essa chave');
}
