import type { MensagemDoc, PropostaGuardada } from '../../banco/documentos.ts';
import type { SemDono } from '../../banco/escopo.ts';
import type { Contexto } from '../../contexto.ts';
import type { CorpoRecebido, DadosDaProposta, Mensagem, RespostaEnviada } from '../../contrato/index.ts';
import { interpretar } from '../../dominio/assistente/interpretar.ts';
import type { Interpretacao, PedidoDeApagar, PedidoDeCompra } from '../../dominio/assistente/tipos.ts';
import { sugerirCategoria } from '../../dominio/categorizacao.ts';
import { somarMesesNaData } from '../../dominio/datas.ts';
import { formatarReais } from '../../dominio/dinheiro.ts';
import { regexDeBusca } from '../../dominio/texto.ts';
import { conversarComIA } from '../../ia/conversar.ts';
import { estadoDaIA } from '../../ia/uso.ts';
import { ErroDaApi, conflito, ehRepetido, naoEncontrada } from '../../util/erros.ts';
import { idDerivado, novoId } from '../../util/ids.ts';
import { escolherMelhorCartao } from '../cartoes.ts';
import { carregarPanorama, compromissosAte } from '../panorama.ts';
import { simularCompra } from '../planejamento.ts';
import { responderConsulta } from './consultas.ts';
import { type Resposta, SEM_NOME, falarDasPropostas, falarDaSimulacao } from './fala.ts';
import { gravarProposta } from './gravar.ts';
import { type Mesa, abrirMesa, emOrdemDeConversa } from './mesa.ts';
import { aplicarEscolha, doMotor, prepararPropostas, propostaDeApagar } from './propostas.ts';

const MENSAGENS_POR_PAGINA = 30;
/** Freio para robô: ninguém digita tanto assim. */
const LIMITE_DE_MENSAGENS = { maximo: 60, janela: 300 };

export const mensagemParaApi = (m: MensagemDoc): Mensagem => ({
  id: m._id,
  autor: m.autor,
  texto: m.texto,
  criadaEm: m.criado_em.toISOString(),
  propostas: m.propostas,
  simulacao: m.simulacao,
  exemplos: m.exemplos,
  anexo: m.anexo,
  fonte: m.fonte,
});

// ---------------------------------------------------------------------------
// Histórico
// ---------------------------------------------------------------------------

export async function verConversa(c: Contexto, antesDe: string | undefined): Promise<RespostaEnviada<'conversa'>> {
  const marco = antesDe ? await c.d.mensagens.porId(antesDe) : null;
  if (antesDe && !marco) return { mensagens: [], temMais: false, ia: await estadoDaIA(c) };
  const [achadas, ia] = await Promise.all([
    c.d.mensagens.achar(marco ? { $or: [{ criado_em: { $lt: marco.criado_em } }, { criado_em: marco.criado_em, _id: { $lt: marco._id } }] } : {}, {
      sort: { criado_em: -1, _id: -1 },
      limit: MENSAGENS_POR_PAGINA + 1,
    }),
    estadoDaIA(c),
  ]);
  return {
    mensagens: achadas.slice(0, MENSAGENS_POR_PAGINA).sort(emOrdemDeConversa).map(mensagemParaApi),
    temMais: achadas.length > MENSAGENS_POR_PAGINA,
    ia,
  };
}

export async function apagarConversa(c: Contexto): Promise<void> {
  await c.d.mensagens.apagarVarios({});
}

// ---------------------------------------------------------------------------
// Mandar uma mensagem
// ---------------------------------------------------------------------------

export async function enviarMensagem(c: Contexto, p: CorpoRecebido<'enviarMensagem'>): Promise<RespostaEnviada<'enviarMensagem'>> {
  c.app.limitador.gastar(`assistente:${c.d.usuarioId}`, LIMITE_DE_MENSAGENS);
  if (p.anexo && !c.app.ia) {
    throw new ErroDaApi(409, 'recurso_desligado', 'A leitura de foto e PDF não está ligada neste site. Para trazer gastos de um arquivo do banco, use Importar extrato.');
  }
  const id = p.id ?? novoId();
  if (p.id) {
    const ja = await acharPar(c, id);
    if (ja) return { ...ja, ia: await estadoDaIA(c) };
  }

  const mesa = await abrirMesa(c);
  const r = await responder(c, mesa, p);
  const agora = c.app.agora();
  const pergunta: SemDono<MensagemDoc> = {
    _id: id,
    autor: 'pessoa',
    texto: p.texto,
    propostas: [],
    simulacao: null,
    exemplos: [],
    anexo: p.anexo?.nome ?? null,
    fonte: 'local',
    esperando: null,
    em_resposta_a: null,
    criado_em: agora,
  };
  const resposta: SemDono<MensagemDoc> = {
    _id: idDerivado('resposta', c.d.usuarioId, id),
    autor: 'assistente',
    texto: r.texto.slice(0, 6000),
    propostas: r.propostas ?? [],
    simulacao: r.simulacao ?? null,
    exemplos: r.exemplos ?? [],
    anexo: null,
    fonte: r.fonte ?? 'local',
    esperando: r.esperando ?? null,
    em_resposta_a: id,
    // Um instante depois, para a ordem da conversa nunca ficar em dúvida.
    criado_em: new Date(agora.getTime() + 1),
  };
  try {
    const { gravadas, mudada } = await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      let daVelha: MensagemDoc | null = null;
      let propostas = resposta.propostas;
      if (r.tiradasDe) {
        const velha = await d.mensagens.porId(r.tiradasDe);
        // Uma confirmada enquanto isso, em outro aparelho, fica onde está.
        const abertas = new Set(velha?.propostas.filter((x) => x.estado === 'aberta').map((x) => x.id));
        propostas = propostas.filter((x) => abertas.has(x.id));
        daVelha = await d.mensagens.mudar({ _id: r.tiradasDe }, { $pull: { propostas: { id: { $in: propostas.map((x) => x.id) } } } });
      }
      return { gravadas: await d.mensagens.inserirVarios([pergunta, { ...resposta, propostas }]), mudada: daVelha };
    });
    return {
      mensagens: gravadas.map(mensagemParaApi),
      atualizadas: [...(r.atualizadas ?? []), ...(mudada ? [mudada] : [])].map(mensagemParaApi),
      ia: await estadoDaIA(c),
      avisoDaIA: r.avisoDaIA ?? null,
    };
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    // O mesmo envio chegou duas vezes ao mesmo tempo: vale o primeiro.
    const ja = await acharPar(c, id);
    if (!ja) throw conflito('Não consegui enviar. Tente de novo.');
    return { ...ja, ia: await estadoDaIA(c) };
  }
}

/** A mensagem que já tinha chegado com este id e a resposta dela. */
async function acharPar(c: Contexto, id: string): Promise<Pick<RespostaEnviada<'enviarMensagem'>, 'mensagens' | 'atualizadas' | 'avisoDaIA'> | null> {
  const par = await c.d.mensagens.achar({ $or: [{ _id: id }, { em_resposta_a: id }] });
  if (par.length === 0) return null;
  return { mensagens: par.sort(emOrdemDeConversa).map(mensagemParaApi), atualizadas: [], avisoDaIA: null };
}

async function responder(c: Contexto, mesa: Mesa, p: CorpoRecebido<'enviarMensagem'>): Promise<Resposta> {
  const lida: Interpretacao = p.anexo ? { tipo: 'nao_entendi', entendi: null } : interpretar(p.texto, mesa.ctx);
  if (!c.app.ia || (!p.anexo && bastaOMotor(lida, p.texto))) return responderComMotor(c, mesa, lida);
  const r = await conversarComIA(c, mesa, { texto: p.texto, anexo: p.anexo ?? null });
  if (r.ok) return { ...r.resposta, fonte: 'ia', avisoDaIA: null };
  if (p.anexo) {
    return { texto: 'Não consegui ler esse arquivo agora. Tente daqui a pouco ou me diga o gasto por escrito, assim: mercado 50.', exemplos: ['mercado 50'], avisoDaIA: r.aviso };
  }
  return { ...(await responderComMotor(c, mesa, lida)), avisoDaIA: r.aviso };
}

/**
 * Com a IA ligada, o que é curto e certo continua com as regras do app: responde na hora e não
 * gasta o limite do dia. O resto vai para a IA.
 */
export function bastaOMotor(i: Interpretacao, texto: string): boolean {
  switch (i.tipo) {
    case 'confirmar':
    case 'descartar':
    case 'escolha':
    case 'nova_descricao':
    case 'conversa':
      return true;
    case 'propostas':
      return (
        texto.length <= 60 &&
        i.propostas.every((x) => x.pendencia === null && !(x.tipo === 'lancamento' && SEM_NOME.has(x.lancamento.descricao))) &&
        !/\b(?:mas|por[ée]m|menos|metade|dividi|dividimos|rachei|cada|exceto|desconto|troco|devolveu|errado|n[ãa]o)\b/i.test(texto)
      );
    default:
      return false;
  }
}

// ---------------------------------------------------------------------------
// Motor local
// ---------------------------------------------------------------------------

const EXEMPLOS = ['gastei 50 no mercado', 'quanto gastei este mês?', 'quanto posso gastar hoje?', 'posso comprar uma TV de 2000 em 10x?'];
const MAIS_EXEMPLOS = [...EXEMPLOS, 'recebi 3 mil de salário', 'aluguel 1200 todo dia 10', 'o que tenho para pagar?', 'apaga o último gasto'];

export async function responderComMotor(c: Contexto, mesa: Mesa, i: Interpretacao): Promise<Resposta> {
  switch (i.tipo) {
    case 'propostas': {
      const propostas = await prepararPropostas(c, mesa, i.propostas.map(doMotor));
      return { propostas, ...falarDasPropostas(propostas) };
    }
    case 'pergunta':
      return { texto: i.pergunta, esperando: i.esperando };
    case 'escolha': {
      const origem = ultimaComAbertas(mesa);
      const alvo = origem?.propostas.find((x) => x.estado === 'aberta' && x.pendencia !== null);
      if (!origem || !alvo) return { texto: 'Certo. O que você quer anotar?', exemplos: EXEMPLOS };
      return passarAdiante(origem, alvo.id, await aplicarEscolha(c, mesa, alvo, i.opcao));
    }
    case 'nova_descricao': {
      const origem = ultimaComAbertas(mesa);
      const alvo = origem?.propostas.find((x) => x.estado === 'aberta' && x.dados.tipo === 'lancamento');
      if (!origem || alvo?.dados.tipo !== 'lancamento') return { texto: 'Certo. O que você quer anotar?', exemplos: EXEMPLOS };
      const { natureza } = alvo.dados;
      const categoriaId = sugerirCategoria(i.descricao, natureza, mesa.ctx.categorias, mesa.ctx.regras)?.categoriaId ?? alvo.dados.categoriaId;
      const [nova] = await prepararPropostas(c, mesa, [{ dados: { ...alvo.dados, descricao: i.descricao, categoriaId, contaFixa: null }, pendencia: alvo.pendencia, formaInformada: true }]);
      return passarAdiante(origem, alvo.id, { ...(nova ?? alvo), id: alvo.id });
    }
    case 'consulta':
      return { texto: await responderConsulta(c, i.consulta) };
    case 'simulacao':
      return simular(c, i.compra);
    case 'apagar':
      return proporApagar(c, i.alvo);
    case 'confirmar':
      return confirmarAbertas(c, mesa);
    case 'descartar':
      return descartarAbertas(c, mesa);
    case 'conversa':
      if (i.assunto === 'agradecimento') return { texto: 'Por nada! Se precisar, é só escrever.' };
      return {
        texto:
          i.assunto === 'saudacao'
            ? 'Oi! Me conte um gasto ou uma entrada que eu anoto, ou pergunte sobre o seu dinheiro.'
            : 'Eu anoto gastos, entradas, contas fixas, transferências, reservas e empréstimos. Também respondo sobre o seu dinheiro e digo se uma compra cabe. Só salvo depois que você confirma. Alguns exemplos:',
        exemplos: i.assunto === 'saudacao' ? EXEMPLOS : MAIS_EXEMPLOS,
      };
    case 'aviso':
      return { texto: i.mensagem };
    case 'nao_entendi': {
      const { esperando } = mesa.ctx;
      const pendente = esperando && esperando.opcoes.length > 0 ? ultimaComAbertas(mesa)?.propostas.find((x) => x.estado === 'aberta' && x.pendencia !== null)?.pendencia : null;
      if (pendente) {
        return { texto: `Não achei essa opção. ${pendente.pergunta}`, exemplos: pendente.opcoes.slice(0, 6).map((o) => o.rotulo), esperando };
      }
      return {
        texto: i.entendi
          ? `Entendi "${i.entendi}", mas não sei o que fazer com isso. Se foi um gasto, me diga também o valor.`
          : 'Não entendi. Tente de um destes jeitos:',
        exemplos: EXEMPLOS,
      };
    }
  }
}

/** Última resposta com cartão ainda aberto. Olha só as três últimas, para um "sim" não salvar algo antigo. */
function ultimaComAbertas(mesa: Mesa): MensagemDoc | null {
  const minhas = mesa.ultimas.filter((m) => m.autor === 'assistente').slice(-3).reverse();
  return minhas.find((m) => m.propostas.some((x) => x.estado === 'aberta')) ?? null;
}

/** Os cartões abertos descem para a resposta nova, com um deles já mudado. */
function passarAdiante(origem: MensagemDoc, id: string, nova: PropostaGuardada): Resposta {
  const abertas = origem.propostas.filter((x) => x.estado === 'aberta').map((x) => (x.id === id ? nova : x));
  return { propostas: abertas, tiradasDe: origem._id, ...falarDasPropostas(abertas) };
}

async function simular(c: Contexto, compra: PedidoDeCompra): Promise<Resposta> {
  let cartaoId = compra.cartaoIds[0] ?? null;
  const contaId = cartaoId ? null : (compra.contaIds[0] ?? null);
  const noCartao = compra.meio === 'cartao' || (compra.meio === null && compra.parcelas > 1);
  if (!cartaoId && !contaId && noCartao) {
    const p = await carregarPanorama(c);
    const previsto = compromissosAte(p, c.hoje, somarMesesNaData(c.hoje, 2)).previstoNasFaturas;
    cartaoId = escolherMelhorCartao(p, previsto, c.hoje, compra.valor)?.cartaoId ?? p.cartoes.find((k) => !k.arquivado && k.titular_id === null)?._id ?? null;
  }
  const simulacao = await simularCompra(c, { descricao: compra.descricao, valor: compra.valor, parcelas: compra.parcelas, cartaoId, contaId, categoriaId: compra.categoriaId });
  return { texto: falarDaSimulacao(simulacao), simulacao };
}

async function proporApagar(c: Contexto, alvo: PedidoDeApagar): Promise<Resposta> {
  const [doc] = await c.d.lancamentos.achar(
    {
      tipo: alvo.tipo ?? { $in: ['despesa', 'receita', 'transferencia', 'pagamento_fatura'] },
      ...(alvo.termo ? { descricao: { $regex: regexDeBusca(alvo.termo), $options: 'i' } } : {}),
      ...(alvo.valor === null ? {} : { valor: alvo.valor }),
      ...(alvo.data === null ? {} : { data: alvo.data }),
    },
    // "O último" é o que foi anotado por último, não o de data mais longe.
    { sort: { criado_em: -1, data: 1 }, limit: 1 },
  );
  if (!doc) return { texto: 'Não achei nenhum lançamento assim. Dá para procurar em Gastos e apagar por lá.', exemplos: ['apaga o último gasto'] };
  const propostas = [await propostaDeApagar(c, doc)];
  return { propostas, ...falarDasPropostas(propostas) };
}

// ---------------------------------------------------------------------------
// Confirmar e descartar
// ---------------------------------------------------------------------------

const feito = (d: DadosDaProposta, titulo: string): string => (d.tipo === 'apagar' ? `apaguei ${d.descricao}, de ${formatarReais(d.valor)}` : `salvei: ${titulo}`);

/** "Sim": confirma os cartões abertos, um de cada vez. O que falhar continua aberto, com o motivo. */
async function confirmarAbertas(c: Contexto, mesa: Mesa): Promise<Resposta> {
  const { esperando } = mesa.ctx;
  const origem = ultimaComAbertas(mesa);
  if (esperando?.campo === 'valor') return { texto: 'Falta só o valor. Quanto foi?', esperando };
  if (!origem) return { texto: 'Não há nada esperando confirmação. O que você quer anotar?', exemplos: EXEMPLOS };

  let atual = origem;
  const prontos: string[] = [];
  const erros: string[] = [];
  for (const p of origem.propostas) {
    if (p.estado !== 'aberta' || p.pendencia) continue;
    try {
      const r = await gravarProposta(c, atual, p, null);
      atual = r.mensagem;
      prontos.push(feito(r.proposta.dados, r.proposta.titulo));
    } catch (erro) {
      if (!(erro instanceof ErroDaApi) || erro.status >= 500) throw erro;
      erros.push(`Não consegui salvar "${p.titulo}": ${erro.message}`);
    }
  }
  const falta = atual.propostas.find((p) => p.estado === 'aberta' && p.pendencia)?.pendencia;
  const linhas = [
    ...(prontos.length === 1 ? [`Pronto, ${prontos[0]}.`] : prontos.length > 1 ? [`Pronto, ${prontos.length} coisas feitas:`, ...prontos.map((x) => x.replace(/^salvei: /, ''))] : []),
    ...erros,
    ...(falta ? [falta.pergunta] : []),
  ];
  return {
    texto: linhas.join('\n'),
    ...(prontos.length > 0 ? { atualizadas: [atual] } : {}),
    esperando: falta ? { campo: falta.campo, opcoes: falta.opcoes, frase: null } : null,
  };
}

async function descartarAbertas(c: Contexto, mesa: Mesa): Promise<Resposta> {
  // "Não" para "quanto foi?" só desiste da pergunta.
  const origem = mesa.ctx.esperando?.campo === 'valor' ? null : ultimaComAbertas(mesa);
  if (!origem) return { texto: 'Tudo bem, não anotei nada.' };
  const mudada = await c.d.mensagens.mudar({ _id: origem._id }, { $set: { 'propostas.$[aberta].estado': 'descartada' } }, { arrayFilters: [{ 'aberta.estado': 'aberta' }] });
  return { texto: 'Certo, descartei. Nada foi salvo.', ...(mudada ? { atualizadas: [mudada] } : {}) };
}

async function acharProposta(c: Contexto, id: string): Promise<{ mensagem: MensagemDoc; proposta: PropostaGuardada }> {
  const mensagem = await c.d.mensagens.acharUm({ 'propostas.id': id });
  const proposta = mensagem?.propostas.find((p) => p.id === id);
  if (!mensagem || !proposta) throw naoEncontrada('Essa sugestão');
  return { mensagem, proposta };
}

export async function confirmarProposta(c: Contexto, id: string, dados: DadosDaProposta | null): Promise<RespostaEnviada<'confirmarProposta'>> {
  const { mensagem, proposta } = await acharProposta(c, id);
  if (proposta.estado === 'confirmada') return { proposta, mensagem: mensagemParaApi(mensagem) };
  if (proposta.estado === 'descartada') throw conflito('Você descartou esta sugestão. Escreva de novo para eu anotar.');
  try {
    const r = await gravarProposta(c, mensagem, proposta, dados);
    return { proposta: r.proposta, mensagem: mensagemParaApi(r.mensagem) };
  } catch (erro) {
    // Dois toques ao mesmo tempo num "apagar": o segundo não acha mais nada, mas deu certo.
    const agora = erro instanceof ErroDaApi && erro.status === 404 ? await acharProposta(c, id).catch(() => null) : null;
    if (agora?.proposta.estado === 'confirmada') return { proposta: agora.proposta, mensagem: mensagemParaApi(agora.mensagem) };
    throw erro;
  }
}

export async function descartarProposta(c: Contexto, id: string): Promise<RespostaEnviada<'descartarProposta'>> {
  const mudada = await c.d.mensagens.mudar({ propostas: { $elemMatch: { id, estado: 'aberta' } } }, { $set: { 'propostas.$.estado': 'descartada' } });
  const { mensagem, proposta } = mudada ? { mensagem: mudada, proposta: mudada.propostas.find((p) => p.id === id) as PropostaGuardada } : await acharProposta(c, id);
  if (proposta.estado === 'confirmada') throw conflito('Isto já foi salvo. Se não era para salvar, apague em Gastos.');
  return { proposta, mensagem: mensagemParaApi(mensagem) };
}

// ---------------------------------------------------------------------------
// Frase solta, fora da conversa
// ---------------------------------------------------------------------------

/** Lê uma frase e devolve o que entendeu, sem gravar e sem entrar na conversa. */
export async function lerFrase(c: Contexto, texto: string): Promise<RespostaEnviada<'lerFrase'>> {
  const mesa = await abrirMesa(c, { semConversa: true });
  const i = interpretar(texto, mesa.ctx);
  if (i.tipo === 'propostas') {
    const propostas = await prepararPropostas(c, mesa, i.propostas.map(doMotor));
    return { propostas, mensagem: propostas.find((p) => p.pendencia)?.pendencia?.pergunta ?? null };
  }
  const mensagem =
    i.tipo === 'pergunta' ? i.pergunta
    : i.tipo === 'aviso' ? i.mensagem
    : i.tipo === 'consulta' || i.tipo === 'simulacao' || i.tipo === 'apagar' ? 'Isso é com o Assistente. Aqui, escreva um gasto ou uma entrada.'
    : 'Não entendi. Escreva o que foi e o valor, assim: mercado 50.';
  return { propostas: [], mensagem };
}
