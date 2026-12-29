import { formatarData, type Data } from './datas.ts';
import { formatarDecimal } from './dinheiro.ts';

/** Texto que a planilha entenderia como fórmula ganha um apóstrofo na frente e vira só texto. */
export function semFormula(texto: string): string {
  return /^[\s\u0000-\u001f]*[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
}

export type TipoDeColuna = 'texto' | 'data' | 'dinheiro';
export type Celula = string | number | null;

export interface FormatoDoCsv {
  separador: ';' | ',';
  /** brasileira: 28/12/2026. iso: 2026-12-28. */
  data: 'brasileira' | 'iso';
  /** Marca no começo do arquivo para o Excel entender os acentos. */
  bom: boolean;
}

export function montarCsv(colunas: readonly { titulo: string; tipo: TipoDeColuna }[], linhas: readonly (readonly Celula[])[], f: FormatoDoCsv): string {
  const campo = (texto: string) => (/["\r\n;,]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto);
  const celula = (valor: Celula, tipo: TipoDeColuna): string => {
    if (valor === null) return '';
    if (typeof valor === 'number') return campo(tipo === 'dinheiro' ? formatarDecimal(valor) : String(valor));
    if (tipo === 'data') return f.data === 'iso' ? valor : formatarData(valor as Data);
    return campo(semFormula(valor));
  };
  const texto = [colunas.map((c) => campo(c.titulo)), ...linhas.map((l) => l.map((v, i) => celula(v, colunas[i]?.tipo ?? 'texto')))]
    .map((l) => l.join(f.separador))
    .join('\r\n');
  return `${f.bom ? '\ufeff' : ''}${texto}\r\n`;
}
