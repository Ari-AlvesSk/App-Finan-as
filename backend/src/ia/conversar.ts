import type Anthropic from '@anthropic-ai/sdk';
import { ehBancoFora } from '../banco/conexao.ts';
import type { MensagemDoc } from '../banco/documentos.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido } from '../contrato/index.ts';
import { type Resposta, falarDasPropostas, falarDaSimulacao } from '../servicos/assistente/fala.ts';
import type { Mesa } from '../servicos/assistente/mesa.ts';
import type { ClienteDeIA, RespostaDeIA } from './cliente.ts';
import { FERRAMENTAS, Oficina, rodarFerramenta } from './ferramentas.ts';
import { INSTRUCOES } from './instrucoes.ts';
import { type Tokens, fecharPedido, reservarPedido } from './uso.ts';

type Mensagens = Anthropic.Beta.Messages.BetaMessageParam[];
type Blocos = Anthropic.Beta.Messages.BetaContentBlockParam[];
type Anexo = NonNullable<CorpoRecebido<'enviarMensagem'>['anexo']>;

/** Idas e voltas com ferramentas em uma mensagem só. */
const MAXIMO_DE_VOLTAS = 6;
/** Tempo total, para a pessoa não esperar sem fim. */
const PRAZO = 100_000;

const FALHOU = 'A inteligência artificial não respondeu agora. Por enquanto, respondo com as regras do app.';
const AVISO_DO_LIMITE = {
  dia: 'As respostas com inteligência artificial de hoje acabaram. Até amanhã, respondo com as regras do app.',
  mes: 'O site chegou ao limite de inteligência artificial deste mês. Por enquanto, respondo com as regras do app.',
};

class SemResposta extends Error {}

export async function conversarComIA(c: Contexto, mesa: Mesa, pedido: { texto: string; anexo: Anexo | null }): Promise<{ ok: true; resposta: Resposta } | { ok: false; aviso: string }> {
  const { ia } = c.app;
  const config = c.app.config.ia;
  if (!ia || !config) return { ok: false, aviso: FALHOU };
  const reserva = await reservarPedido(c, config);
  if (!reserva.ok) return { ok: false, aviso: AVISO_DO_LIMITE[reserva.motivo] };

  const tokens: Tokens = { entrada: 0, saida: 0, cache: 0 };
  try {
    return { ok: true, resposta: await conversar(c, mesa, await ia(), config.modelo, pedido, tokens) };
  } catch (erro) {
    // Banco fora do ar não é culpa da IA: quem cuida é o tratamento de erros da API.
    if (ehBancoFora(erro)) throw erro;
    const { status, name } = erro as { status?: number; name?: string };
    c.app.log.warn({ status, tipo: name, motivo: erro instanceof SemResposta ? erro.message : undefined }, 'a IA não respondeu');
    return { ok: false, aviso: FALHOU };
  } finally {
    await fecharPedido(c, reserva.contadores, tokens).catch((erro: unknown) => c.app.log.warn({ tipo: (erro as Error).name }, 'não registrei o uso da IA'));
  }
}

async function conversar(c: Contexto, mesa: Mesa, cliente: ClienteDeIA, modelo: string, pedido: { texto: string; anexo: Anexo | null }, tokens: Tokens): Promise<Resposta> {
  const oficina = new Oficina(c, mesa);
  const mensagens: Mensagens = [...historico(mesa.ultimas), { role: 'user', content: mensagemAtual(oficina, pedido) }];
  const limite = Date.now() + PRAZO;

  for (let volta = 0; volta < MAXIMO_DE_VOLTAS; volta += 1) {
    const r = await comPrazo(
      cliente.criar({
        model: modelo,
        // O raciocínio conta neste limite: sobra espaço para ele e para uma fatura comprida.
        max_tokens: pedido.anexo ? 16_000 : 6_000,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: pedido.anexo ? 'medium' : 'low' },
        system: [{ type: 'text', text: INSTRUCOES, cache_control: { type: 'ephemeral' } }],
        tools: FERRAMENTAS.map((f) => f.definicao),
        messages: mensagens,
      }),
      limite - Date.now(),
    );
    somar(tokens, r);

    switch (r.stop_reason) {
      case 'end_turn':
      case 'stop_sequence':
        return fechar(oficina, textoDe(r));
      case 'tool_use': {
        const resultados: Blocos = [];
        for (const bloco of r.content) {
          if (bloco.type !== 'tool_use') continue;
          const { texto, erro } = await rodarFerramenta(oficina, bloco.name, bloco.input);
          resultados.push({ type: 'tool_result', tool_use_id: bloco.id, content: texto, ...(erro ? { is_error: true } : {}) });
        }
        // A resposta volta sem mudar nada, e os resultados vão sozinhos na mensagem seguinte.
        mensagens.push({ role: 'assistant', content: r.content as Blocos }, { role: 'user', content: resultados });
        break;
      }
      case 'pause_turn':
        mensagens.push({ role: 'assistant', content: r.content as Blocos });
        break;
      default:
        // Recusa, resposta cortada ou fora do formato: nada dela é aproveitado.
        throw new SemResposta(r.stop_reason ?? 'sem motivo');
    }
  }
  // Voltas demais: se já há cartões prontos, eles valem.
  if (oficina.propostas.length > 0) return fechar(oficina, '');
  throw new SemResposta('voltas demais');
}

function fechar(o: Oficina, texto: string): Resposta {
  const fala = o.propostas.length > 0 ? falarDasPropostas(o.propostas) : null;
  const final = texto || fala?.texto || (o.simulacao ? falarDaSimulacao(o.simulacao) : '');
  if (final === '') throw new SemResposta('resposta vazia');
  // A pergunta que falta ("foi no cartão ou na conta?") é respondida pelas regras do app.
  const esperando = fala?.esperando?.campo === 'descricao' ? null : (fala?.esperando ?? null);
  return { texto: final, propostas: o.propostas, simulacao: o.simulacao, esperando };
}

/** As últimas falas, só o texto que está no nosso banco. A conversa precisa começar pela pessoa. */
function historico(ultimas: readonly MensagemDoc[]): Mensagens {
  const inicio = ultimas.findIndex((m) => m.autor === 'pessoa');
  return (inicio === -1 ? [] : ultimas.slice(inicio)).map((m) => ({
    role: m.autor === 'pessoa' ? ('user' as const) : ('assistant' as const),
    content: [m.anexo ? `(mandou o arquivo ${m.anexo})` : '', m.texto].filter((t) => t.trim() !== '').join(' ') || '(sem texto)',
  }));
}

function mensagemAtual(o: Oficina, { texto, anexo }: { texto: string; anexo: Anexo | null }): Blocos {
  const arquivo: Blocos = !anexo
    ? []
    : anexo.tipo === 'application/pdf'
      ? [{ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: anexo.dados } }]
      : [{ type: 'image', source: { type: 'base64', media_type: anexo.tipo, data: anexo.dados } }];
  return [
    { type: 'text', text: o.contexto() },
    ...arquivo,
    { type: 'text', text: texto || 'Leia o arquivo e proponha os lançamentos que estão nele.' },
  ];
}

/** Junta os textos e tira enfeites que a tela não mostra. */
function textoDe(r: RespostaDeIA): string {
  return r.content
    .flatMap((b) => (b.type === 'text' ? [b.text] : []))
    .join('\n')
    .replace(/\*\*|__|`/g, '')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*\*\s+/gm, '- ')
    .replace(/\s+[—–]\s+/g, ', ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

function somar(t: Tokens, r: Pick<Anthropic.Beta.Messages.BetaMessage, 'usage'>): void {
  t.entrada += r.usage.input_tokens + (r.usage.cache_creation_input_tokens ?? 0);
  t.saida += r.usage.output_tokens;
  t.cache += r.usage.cache_read_input_tokens ?? 0;
}

async function comPrazo<T>(promessa: Promise<T>, ms: number): Promise<T> {
  let relogio: NodeJS.Timeout | undefined;
  const estouro = new Promise<never>((_, rejeitar) => {
    relogio = setTimeout(() => rejeitar(new SemResposta('demorou demais')), Math.max(1, ms));
  });
  try {
    return await Promise.race([promessa, estouro]);
  } finally {
    clearTimeout(relogio);
  }
}
