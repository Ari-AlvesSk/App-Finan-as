import { type Data, somarMesesNaData } from './datas.ts';
import { dividirEmParcelas } from './dinheiro.ts';

export interface EmprestimoParaConta {
  /** Quanto precisa ser devolvido no total. */
  total: number;
  /** Em quantas vezes vai ser devolvido, uma por mês. */
  parcelas: number;
  /** Data combinada da primeira (ou única) devolução. */
  previsao: Data | null;
  /** Soma dos pagamentos já feitos. */
  pago: number;
}

export interface ParcelaDoEmprestimo {
  numero: number;
  data: Data | null;
  valor: number;
  /** Quanto ainda falta desta parcela. Os pagamentos abatem primeiro as mais antigas. */
  falta: number;
}

export function cronogramaDoEmprestimo(e: EmprestimoParaConta): ParcelaDoEmprestimo[] {
  let abater = e.pago;
  return dividirEmParcelas(e.total, e.parcelas).map((valor, i) => {
    const pagoNesta = Math.min(valor, abater);
    abater -= pagoNesta;
    return {
      numero: i + 1,
      data: e.previsao === null ? null : somarMesesNaData(e.previsao, i),
      valor,
      falta: valor - pagoNesta,
    };
  });
}

export function faltaDoEmprestimo(e: Pick<EmprestimoParaConta, 'total' | 'pago'>): number {
  return Math.max(0, e.total - e.pago);
}
