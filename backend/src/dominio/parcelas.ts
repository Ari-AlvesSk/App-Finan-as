import { type Data, type Mes, somarMeses, somarMesesNaData } from './datas.ts';
import { dividirEmParcelas } from './dinheiro.ts';

export const MAXIMO_DE_PARCELAS = 360;

export interface Parcela {
  numero: number;
  total: number;
  valor: number;
  data: Data;
  /** Fatura em que a parcela cai. null quando a compra não é no cartão. */
  faturaRef: Mes | null;
}

export interface PedidoDeParcelas {
  /** Valor da compra inteira, com todas as parcelas. */
  valorTotal: number;
  quantidade: number;
  /** Data original da compra (a da parcela 1). */
  dataDaCompra: Data;
  /** Fatura da parcela 1. null quando a compra não é no cartão. */
  primeiraFatura: Mes | null;
  /** Primeira parcela a registrar, para compra que já está em andamento. Padrão: 1. */
  aPartirDa?: number;
}

/**
 * A parcela k tem a data da compra + (k-1) meses e cai na primeira fatura + (k-1) meses, sempre
 * contando da data original (31/01, 28/02, 31/03).
 */
export function gerarParcelas(pedido: PedidoDeParcelas): Parcela[] {
  const { valorTotal, quantidade, dataDaCompra, primeiraFatura } = pedido;
  const aPartirDa = pedido.aPartirDa ?? 1;
  if (!Number.isInteger(aPartirDa) || aPartirDa < 1 || aPartirDa > quantidade) {
    throw new RangeError('parcela inicial inválida');
  }
  if (valorTotal < quantidade) throw new RangeError('valor pequeno demais para essa quantidade de parcelas');
  return dividirEmParcelas(valorTotal, quantidade)
    .map(
      (valor, i): Parcela => ({
        numero: i + 1,
        total: quantidade,
        valor,
        data: somarMesesNaData(dataDaCompra, i),
        faturaRef: primeiraFatura === null ? null : somarMeses(primeiraFatura, i),
      }),
    )
    .slice(aPartirDa - 1);
}

export type EscopoDeEdicao = 'esta' | 'proximas' | 'todas';

/** Quais números de parcela entram numa edição ou exclusão. */
export function parcelaNoEscopo(numero: number, editada: number, escopo: EscopoDeEdicao): boolean {
  if (escopo === 'todas') return true;
  if (escopo === 'proximas') return numero >= editada;
  return numero === editada;
}

/**
 * Nova data de cada parcela quando a pessoa muda a data de uma delas e aplica ao grupo: as outras
 * ficam a meses inteiros de distância da data nova.
 */
export function dataDeslocada(novaData: Data, editada: number, numero: number): Data {
  return somarMesesNaData(novaData, numero - editada);
}
