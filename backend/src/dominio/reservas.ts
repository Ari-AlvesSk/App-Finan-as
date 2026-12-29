import { type Data, mesDe, mesesEntre } from './datas.ts';
import { porcentagem } from './dinheiro.ts';

export interface ReservaParaConta {
  meta: number | null;
  /** Até quando a pessoa quer juntar. */
  dataDaMeta: Data | null;
  guardado: number;
}

export interface ProgressoDaReserva {
  /** Porcentagem da meta, até 100. null quando não há meta. */
  porcentagem: number | null;
  falta: number | null;
  /** Quanto guardar por mês para chegar na data. null sem meta, sem data ou meta já batida. */
  guardarPorMes: number | null;
  mesesRestantes: number | null;
  concluida: boolean;
  atrasada: boolean;
}

export function progressoDaReserva(r: ReservaParaConta, hoje: Data): ProgressoDaReserva {
  if (r.meta === null) {
    return { porcentagem: null, falta: null, guardarPorMes: null, mesesRestantes: null, concluida: false, atrasada: false };
  }
  const falta = Math.max(0, r.meta - r.guardado);
  const concluida = falta === 0;
  const meses = r.dataDaMeta === null ? null : Math.max(1, mesesEntre(mesDe(hoje), mesDe(r.dataDaMeta)));
  return {
    porcentagem: Math.min(100, porcentagem(r.guardado, r.meta)),
    falta,
    guardarPorMes: concluida || meses === null ? null : Math.ceil(falta / meses),
    mesesRestantes: meses,
    concluida,
    atrasada: !concluida && r.dataDaMeta !== null && r.dataDaMeta < hoje,
  };
}
