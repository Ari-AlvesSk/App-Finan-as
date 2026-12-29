import escrever, { type Row } from 'write-excel-file/universal-single-thread';
import type { RespostaDaRota } from '../../contrato/index.ts';

type Linhas = Exclude<RespostaDaRota<'exportar'>, string>;
type Coluna = Linhas['colunas'][number]['tipo'];

/** Data vira data e dinheiro vira número de verdade: dá para somar e ordenar no Excel. */
function celula(valor: string | number | null, tipo: Coluna | undefined): Row[number] {
  if (valor === null) return null;
  if (typeof valor === 'number') return tipo === 'dinheiro' ? { value: valor / 100, type: Number, format: '#,##0.00' } : { value: valor, type: Number };
  // Meia-noite em UTC: assim o dia não muda com o fuso do aparelho.
  if (tipo === 'data') return { value: new Date(`${valor}T00:00:00Z`), type: Date, format: 'dd/mm/yyyy' };
  return { value: valor, type: String };
}

export function montarExcel({ colunas, linhas }: Linhas): Promise<Blob> {
  const titulos: Row = colunas.map((c) => ({ value: c.titulo, type: String, fontWeight: 'bold' }));
  const corpo = linhas.map((l): Row => l.map((v, i) => celula(v, colunas[i]?.tipo)));
  return escrever([titulos, ...corpo], { sheet: 'Gastos', columns: colunas.map((c) => ({ width: c.largura })), stickyRowsCount: 1 }).toBlob();
}
