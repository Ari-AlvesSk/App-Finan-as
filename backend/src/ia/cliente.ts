import type Anthropic from '@anthropic-ai/sdk';

/** O pedaço do SDK que usamos. Nos testes entra um cliente falso: nunca se faz chamada paga. */
export type PedidoDeIA = Anthropic.Beta.Messages.MessageCreateParamsNonStreaming;
export type RespostaDeIA = Anthropic.Beta.Messages.BetaMessage;
export interface ClienteDeIA {
  criar(pedido: PedidoDeIA): Promise<RespostaDeIA>;
}

/** O SDK só é carregado quando há chave e alguém usa: a partida continua rápida. */
export function clienteOficial(chave: string): () => Promise<ClienteDeIA> {
  let cliente: Promise<ClienteDeIA> | null = null;
  return () => {
    cliente ??= import('@anthropic-ai/sdk').then(({ default: SDK }) => {
      const sdk = new SDK({ apiKey: chave, timeout: 90_000, maxRetries: 1 });
      return { criar: (pedido) => sdk.beta.messages.create(pedido) };
    });
    return cliente;
  };
}
