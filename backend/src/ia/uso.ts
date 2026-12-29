import type { Contexto } from '../contexto.ts';

/** Contagem de uso da IA: por pessoa a cada dia e do site inteiro a cada mês. */

const DIAS_GUARDADOS = 400;
const contadorDoDia = (c: Contexto): string => `dia:${c.d.usuarioId}:${c.hoje}`;
const contadorDoMes = (c: Contexto): string => `mes:${c.agora.toISOString().slice(0, 7)}`;

export interface EstadoDaIA {
  ligada: boolean;
  restamHoje: number | null;
}

export async function estadoDaIA(c: Contexto): Promise<EstadoDaIA> {
  const limites = c.app.config.ia;
  if (!c.app.ia || !limites) return { ligada: false, restamHoje: null };
  const usados = await c.app.banco.acessos.pedidosDeIA(contadorDoDia(c));
  return { ligada: true, restamHoje: Math.max(0, limites.limiteDiario - usados) };
}

export type Reserva = { ok: true; contadores: string[] } | { ok: false; motivo: 'dia' | 'mes' };

/** Conta o pedido antes de chamar a IA. Sem vaga, não chama. */
export async function reservarPedido(c: Contexto, limites: { limiteDiario: number; limiteMensalTotal: number }): Promise<Reserva> {
  const { limiteDiario, limiteMensalTotal } = limites;
  const expiraEm = new Date(c.agora.getTime() + DIAS_GUARDADOS * 86_400_000);
  const comum = { agora: c.agora, expiraEm };
  const dia = contadorDoDia(c);
  if ((await c.app.banco.acessos.reservarPedidoDeIA({ ...comum, id: dia, usuarioId: c.d.usuarioId, limite: limiteDiario })) === null) return { ok: false, motivo: 'dia' };
  const mes = contadorDoMes(c);
  if ((await c.app.banco.acessos.reservarPedidoDeIA({ ...comum, id: mes, usuarioId: null, limite: limiteMensalTotal })) === null) {
    await c.app.banco.acessos.devolverPedidoDeIA(dia);
    return { ok: false, motivo: 'mes' };
  }
  return { ok: true, contadores: [dia, mes] };
}

export interface Tokens {
  entrada: number;
  saida: number;
  cache: number;
}

/** Registra os tokens. Se nada chegou a ser gasto (a IA nem respondeu), devolve o pedido. */
export async function fecharPedido(c: Contexto, contadores: readonly string[], tokens: Tokens): Promise<void> {
  if (tokens.entrada + tokens.saida + tokens.cache === 0) {
    for (const id of contadores) await c.app.banco.acessos.devolverPedidoDeIA(id);
    return;
  }
  await c.app.banco.acessos.somarTokensDeIA(contadores, tokens);
}
