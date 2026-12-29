import { type Data, type Mes, dataNoMes, diasEntre, mesDe, somarDias, somarMeses } from './datas.ts';

/** O que define o ciclo de um cartão. */
export interface CicloDoCartao {
  /** Dia de fechamento (F). */
  diaFechamento: number;
  /** Dia de vencimento (V). */
  diaVencimento: number;
  /** Compra feita no próprio dia do fechamento entra na fatura que está fechando. Padrão: não. */
  compraNoFechamentoEntra: boolean;
}

/** Quantos meses o vencimento fica depois do fechamento: 0 se V > F, senão 1. */
function mesesAteVencer(ciclo: CicloDoCartao): 0 | 1 {
  return ciclo.diaVencimento > ciclo.diaFechamento ? 0 : 1;
}

/**
 * Em qual fatura a compra cai. A fatura é identificada pelo mês do VENCIMENTO.
 *
 * Compra antes do fechamento entra na fatura que está aberta. Compra no dia do fechamento vai para
 * a seguinte, a não ser que o cartão esteja configurado ao contrário.
 */
export function faturaDaCompra(data: Data, ciclo: CicloDoCartao): Mes {
  const mes = mesDe(data);
  const fechamento = dataNoMes(mes, ciclo.diaFechamento);
  const entraNesta = ciclo.compraNoFechamentoEntra ? data <= fechamento : data < fechamento;
  const mesDoFechamento = entraNesta ? mes : somarMeses(mes, 1);
  return somarMeses(mesDoFechamento, mesesAteVencer(ciclo));
}

export interface DatasDaFatura {
  ref: Mes;
  /** Primeiro dia de compra que entra nesta fatura. */
  inicio: Data;
  /** Último dia de compra que entra nesta fatura. */
  fim: Data;
  fechamento: Data;
  vencimento: Data;
}

export function datasDaFatura(ref: Mes, ciclo: CicloDoCartao): DatasDaFatura {
  const mesDoFechamento = somarMeses(ref, -mesesAteVencer(ciclo));
  const fechamento = dataNoMes(mesDoFechamento, ciclo.diaFechamento);
  const anterior = dataNoMes(somarMeses(mesDoFechamento, -1), ciclo.diaFechamento);
  return {
    ref,
    inicio: ciclo.compraNoFechamentoEntra ? somarDias(anterior, 1) : anterior,
    fim: ciclo.compraNoFechamentoEntra ? fechamento : somarDias(fechamento, -1),
    fechamento,
    vencimento: dataNoMes(ref, ciclo.diaVencimento),
  };
}

export type SituacaoDaFatura = 'aberta' | 'fechada' | 'vencida' | 'parcial' | 'paga';

export interface ValoresDaFatura {
  /** Compras menos estornos. Pode ser negativo quando só há estorno. */
  total: number;
  /** Soma dos pagamentos. */
  pago: number;
}

/** Quanto ainda falta pagar. Nunca negativo. */
export function restanteDaFatura(v: ValoresDaFatura): number {
  return Math.max(0, v.total - v.pago);
}

/** Uma fatura está quitada quando havia algo a pagar e não falta mais nada. */
export function faturaQuitada(v: ValoresDaFatura): boolean {
  return v.total > 0 && v.pago >= v.total;
}

/**
 * Situação da fatura:
 * - paga: tudo o que foi lançado até agora está pago;
 * - parcial: houve pagamento, mas ainda falta;
 * - vencida: passou do vencimento sem nenhum pagamento;
 * - fechada: já fechou e ainda não venceu (ou não tinha nada a pagar);
 * - aberta: ainda recebe compras.
 *
 * Quem está em atraso (inclusive a parcial) sai em `faturaAtrasada`.
 */
export function situacaoDaFatura(v: ValoresDaFatura, datas: DatasDaFatura, hoje: Data): SituacaoDaFatura {
  if (faturaQuitada(v)) return 'paga';
  if (v.pago > 0 && v.total > 0) return 'parcial';
  if (v.total > 0 && hoje > datas.vencimento) return 'vencida';
  return hoje > datas.fim ? 'fechada' : 'aberta';
}

export function faturaAtrasada(v: ValoresDaFatura, datas: DatasDaFatura, hoje: Data): boolean {
  return hoje > datas.vencimento && restanteDaFatura(v) > 0;
}

/**
 * Quanto do limite está ocupado: tudo o que ainda não foi pago, inclusive parcelas futuras.
 *
 * Fatura só com estorno (total negativo) é crédito e devolve limite. Já pagar mais do que o
 * registrado não vira crédito: quase sempre é compra que a pessoa esqueceu de anotar.
 */
export function limiteUsado(faturas: Iterable<ValoresDaFatura>): number {
  let usado = 0;
  for (const f of faturas) usado += f.total < 0 ? f.total : restanteDaFatura(f);
  return Math.max(0, usado);
}

export interface CartaoParaEscolha extends CicloDoCartao {
  id: string;
  /** null quando a pessoa não informou o limite. */
  limiteDisponivel: number | null;
}

export interface MelhorCartao {
  id: string;
  ref: Mes;
  vencimento: Data;
  diasAtePagar: number;
}

/**
 * Melhor cartão para comprar hoje: o que joga o vencimento mais para a frente e ainda tem limite.
 * Com `valor`, só vale cartão em que a compra cabe. Empate: o que tem mais limite.
 */
export function melhorCartao(cartoes: readonly CartaoParaEscolha[], hoje: Data, valor = 0): MelhorCartao | null {
  let melhor: (MelhorCartao & { limite: number }) | null = null;
  for (const c of cartoes) {
    const limite = c.limiteDisponivel ?? Number.POSITIVE_INFINITY;
    if (limite <= 0 || limite < valor) continue;
    const ref = faturaDaCompra(hoje, c);
    const vencimento = datasDaFatura(ref, c).vencimento;
    const candidato = { id: c.id, ref, vencimento, diasAtePagar: diasEntre(hoje, vencimento), limite };
    if (
      melhor === null ||
      candidato.vencimento > melhor.vencimento ||
      (candidato.vencimento === melhor.vencimento && candidato.limite > melhor.limite)
    ) {
      melhor = candidato;
    }
  }
  if (melhor === null) return null;
  return { id: melhor.id, ref: melhor.ref, vencimento: melhor.vencimento, diasAtePagar: melhor.diasAtePagar };
}
