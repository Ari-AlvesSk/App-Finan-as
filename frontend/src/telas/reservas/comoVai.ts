import type { Reserva } from '../../contrato/index.ts';
import { mesCurto, mesDe } from '../../util/datas.ts';

/** Em uma frase: quanto falta e quanto guardar por mês para chegar na data. */
export function comoVai(r: Reserva, texto: (centavos: number) => string): string {
  if (r.meta === null || r.falta === null) return 'Sem meta. Guarde quando quiser.';
  if (r.concluida) return `Chegou na meta de ${texto(r.meta)}.`;
  if (r.atrasada) return `Faltam ${texto(r.falta)}. A data que você marcou já passou.`;
  if (r.guardarPorMes !== null && r.dataDaMeta) return `Faltam ${texto(r.falta)}. Guardando ${texto(r.guardarPorMes)} por mês, chega em ${mesCurto(mesDe(r.dataDaMeta), true)}.`;
  return `Faltam ${texto(r.falta)} para ${texto(r.meta)}.`;
}
