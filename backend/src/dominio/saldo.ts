import type { Data } from './datas.ts';

export type TipoDeLancamento =
  | 'despesa'
  | 'receita'
  | 'transferencia'
  | 'pagamento_fatura'
  | 'emprestimo'
  | 'ajuste';

export type Sentido = 'entrada' | 'saida';

export interface MovimentoDeConta {
  tipo: TipoDeLancamento;
  sentido: Sentido;
  valor: number;
  data: Data;
  pago: boolean;
  contaId: string | null;
  /** Só na transferência. */
  contaDestinoId: string | null;
}

export interface ContaParaSaldo {
  id: string;
  saldoInicial: number;
  saldoInicialData: Data;
}

/**
 * Quanto um movimento muda o saldo de uma conta. Não olha a data do saldo inicial.
 * Compra no cartão não tem conta, por isso nunca mexe em saldo.
 */
export function efeitoNaConta(m: Pick<MovimentoDeConta, 'sentido' | 'valor' | 'pago' | 'contaId' | 'contaDestinoId'>, contaId: string): number {
  if (!m.pago) return 0;
  let efeito = 0;
  if (m.contaId === contaId) efeito += m.sentido === 'entrada' ? m.valor : -m.valor;
  if (m.contaDestinoId === contaId) efeito += m.valor;
  return efeito;
}

/**
 * Saldo = saldo inicial + movimentos pagos com data igual ou depois da data do saldo inicial.
 * Movimento mais antigo aparece nas análises, mas o saldo informado já o incluía.
 */
export function saldoDaConta(conta: ContaParaSaldo, movimentos: readonly MovimentoDeConta[]): number {
  let saldo = conta.saldoInicial;
  for (const m of movimentos) if (m.data >= conta.saldoInicialData) saldo += efeitoNaConta(m, conta.id);
  return saldo;
}

export interface ContaComSaldo {
  id: string;
  saldo: number;
  incluirNoSaldo: boolean;
  arquivada: boolean;
}

export interface ReservaNoSaldo {
  contaId: string | null;
  guardado: number;
}

/**
 * Saldo das contas = contas marcadas "incluir no saldo" menos o que está guardado em reservas
 * ligadas a elas ou sem conta.
 */
export function saldoDasContas(
  contas: readonly ContaComSaldo[],
  reservas: readonly ReservaNoSaldo[],
): { total: number; bruto: number; guardado: number } {
  const incluidas = new Set<string>();
  let bruto = 0;
  for (const c of contas) {
    if (!c.incluirNoSaldo || c.arquivada) continue;
    incluidas.add(c.id);
    bruto += c.saldo;
  }
  let guardado = 0;
  for (const r of reservas) if (r.contaId === null || incluidas.has(r.contaId)) guardado += r.guardado;
  return { total: bruto - guardado, bruto, guardado };
}
