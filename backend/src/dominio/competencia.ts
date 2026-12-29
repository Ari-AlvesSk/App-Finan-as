import { type Data, type Mes, mesDe } from './datas.ts';
import type { Sentido } from './saldo.ts';

/** Em que mês a compra no cartão conta: no mês da compra ou no mês em que a fatura vence. */
export type MesDoCartao = 'compra' | 'fatura';

export function mesDaCompetencia(l: { data: Data; faturaRef: Mes | null }, modo: MesDoCartao): Mes {
  return modo === 'fatura' && l.faturaRef !== null ? l.faturaRef : mesDe(l.data);
}

/** Soma de despesas do mês já agrupada pelo banco. */
export interface GrupoDeGasto {
  categoriaId: string | null;
  sentido: Sentido;
  /** Preenchido só em compra no cartão. */
  cartaoTitularId: string | null;
  faturaRef: Mes | null;
  /** Vale só para o que não é cartão. */
  pago: boolean;
  total: number;
}

/** Conta fixa prevista para o mês e ainda não confirmada. */
export interface GastoPrevisto {
  categoriaId: string | null;
  valor: number;
}

export interface GastosDoMes {
  total: number;
  pago: number;
  /** Lançado e ainda não pago, mais o previsto. */
  aPagar: number;
  /** Parte do "a pagar" que ainda não foi lançada (contas fixas previstas). */
  previsto: number;
  porCategoria: Map<string | null, { lancado: number; previsto: number }>;
}

export const chaveDaFatura = (cartaoTitularId: string, ref: Mes): string => `${cartaoTitularId}|${ref}`;

/**
 * total = pago + a pagar. No cartão, "pago" é quando a fatura está quitada. Estorno diminui.
 */
export function somarGastosDoMes(
  grupos: readonly GrupoDeGasto[],
  previstos: readonly GastoPrevisto[],
  faturasQuitadas: ReadonlySet<string>,
): GastosDoMes {
  const porCategoria: GastosDoMes['porCategoria'] = new Map();
  const daCategoria = (id: string | null) => {
    let c = porCategoria.get(id);
    if (!c) {
      c = { lancado: 0, previsto: 0 };
      porCategoria.set(id, c);
    }
    return c;
  };
  let pago = 0;
  let aPagar = 0;
  let previsto = 0;
  for (const g of grupos) {
    const valor = g.sentido === 'entrada' ? -g.total : g.total;
    const quitado =
      g.cartaoTitularId !== null && g.faturaRef !== null
        ? faturasQuitadas.has(chaveDaFatura(g.cartaoTitularId, g.faturaRef))
        : g.pago;
    if (quitado) pago += valor;
    else aPagar += valor;
    daCategoria(g.categoriaId).lancado += valor;
  }
  for (const p of previstos) {
    previsto += p.valor;
    aPagar += p.valor;
    daCategoria(p.categoriaId).previsto += p.valor;
  }
  return { total: pago + aPagar, pago, aPagar, previsto, porCategoria };
}
