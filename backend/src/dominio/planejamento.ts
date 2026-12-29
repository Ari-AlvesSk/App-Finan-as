import { porcentagem } from './dinheiro.ts';

export type Alerta = 'tranquilo' | 'atencao' | 'estourou';

export interface UsoDoLimite {
  limite: number;
  gasto: number;
  resta: number;
  porcentagem: number;
  alerta: Alerta;
}

/** Aviso em 80% e em 100%. */
export function avaliarLimite(limite: number, gasto: number): UsoDoLimite {
  const p = porcentagem(gasto, limite);
  // Compara os centavos, não a porcentagem arredondada: 99,96% ainda não estourou.
  const alerta: Alerta = gasto >= limite ? 'estourou' : gasto * 100 >= limite * 80 ? 'atencao' : 'tranquilo';
  return { limite, gasto, resta: limite - gasto, porcentagem: p, alerta };
}

export type GrupoDeOrcamento = 'necessidade' | 'desejo' | 'poupanca';

export interface FatiaDaRegra {
  grupo: GrupoDeOrcamento;
  /** 50, 30 ou 20. */
  ideal: number;
  valorIdeal: number;
  gasto: number;
  /** Quanto da renda esse grupo levou. */
  porcentagem: number;
  /** Positivo: ainda pode usar (ou falta guardar, na poupança). Negativo: passou. */
  resta: number;
}

const IDEAIS: readonly (readonly [GrupoDeOrcamento, number])[] = [
  ['necessidade', 50],
  ['desejo', 30],
  ['poupanca', 20],
];

/** Regra 50/30/20 sobre a renda do mês. Aporte em reserva entra em poupança. */
export function regra503020(renda: number, gastos: Record<GrupoDeOrcamento, number>): FatiaDaRegra[] {
  return IDEAIS.map(([grupo, ideal]) => {
    const valorIdeal = Math.round((renda * ideal) / 100);
    const gasto = gastos[grupo];
    return { grupo, ideal, valorIdeal, gasto, porcentagem: porcentagem(gasto, renda), resta: valorIdeal - gasto };
  });
}
