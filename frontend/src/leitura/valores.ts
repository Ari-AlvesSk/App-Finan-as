import { type Data, MESES, dataValida, montarData } from '../util/datas.ts';
import { MAIOR_VALOR, lerDinheiro } from '../util/dinheiro.ts';
import { simplificar } from '../util/texto.ts';
import type { Celula } from './tipos.ts';

/** Um espaço só, acento numa letra só e sinal de menos sempre igual: cada banco escreve de um jeito. */
export const arrumar = (texto: string): string => texto.normalize('NFC').replace(/[\u2212\u2010-\u2015]/g, '-').replace(/[\s\u00a0\u202f]+/g, ' ').trim();

const VALOR = /^(\()?\s?([-+])?\s?(?:R\$|BRL)?\s?([-+])?\s?(\d[\d.,]*)\s?(?:BRL)?\s?([-+])?(\))?\s?(?:\(([-+])\))?\s?([CD])?$/i;

/**
 * Centavos com sinal, do jeito que cada banco escreve: "-50,00", "50,00-", "(50,00)", "50,00 D",
 * "R$ -50,00", "50,00 (-)" ou número de planilha. null quando não é dinheiro.
 */
export function lerValor(celula: Celula): number | null {
  if (typeof celula === 'number') {
    const centavos = Math.round(celula * 100);
    return Math.abs(centavos) <= MAIOR_VALOR ? centavos || 0 : null;
  }
  if (typeof celula !== 'string') return null;
  const m = VALOR.exec(arrumar(celula));
  const valor = m?.[4] === undefined ? null : lerDinheiro(m[4]);
  if (!m || valor === null) return null;
  const sai = m[1] !== undefined || [m[2], m[3], m[5], m[7]].includes('-') || m[8]?.toUpperCase() === 'D';
  return sai && valor !== 0 ? -valor : valor;
}

const mesPeloNome = (nome: string): number => MESES.findIndex((m) => simplificar(m).startsWith(nome.slice(0, 3))) + 1;
const NOMES_DOS_MESES = MESES.map((m) => {
  const inteiro = simplificar(m);
  return `${inteiro.slice(0, 3)}(?:${inteiro.slice(3)})?`;
}).join('|');

const ISO = /^(\d{4})[-/](\d{2})[-/](\d{2})(?!\d)/;
const COLADA = /^(20\d{2})(\d{2})(\d{2})(?!\d)/;
const NUMERICA = /^(\d{1,2})([-/.])(\d{1,2})(?:\2(\d{4}|\d{2}))?(?![\d,])/;
const ESCRITA = new RegExp(`^(\\d{1,2})[ºo°]?(?:\\/|-| (?:de )?)(${NOMES_DOS_MESES})\\b\\.?(?:,? (?:de )?(\\d{4})(?!\\d)|[-/](\\d{4}|\\d{2})(?!\\d))?`);

export interface DataAchada {
  data: Data;
  /** Quantas letras do texto ela ocupa. */
  tamanho: number;
}
export interface JeitoDaData {
  /** Ano de uma data que veio só com dia e mês. */
  ano: (dia: number, mes: number) => number;
  /** Arquivo americano: mês antes do dia. */
  mesPrimeiro?: boolean;
}

/** Data no começo do texto, já passado por `arrumar`: "28/11", "28/11/2026", "2026-11-28", "20261128", "28 NOV", "28 de novembro de 2026". */
export function acharData(texto: string, jeito: JeitoDaData): DataAchada | null {
  const t = simplificar(texto);
  let ano: number | null = null;
  let mes = 0;
  let dia = 0;
  let tamanho = 0;
  const inteira = ISO.exec(t) ?? COLADA.exec(t);
  const numerica = inteira ? null : NUMERICA.exec(t);
  const escrita = inteira || numerica ? null : ESCRITA.exec(t);
  if (inteira) {
    [ano, mes, dia] = [Number(inteira[1]), Number(inteira[2]), Number(inteira[3])];
    tamanho = inteira[0].length;
  } else if (numerica) {
    // Com ponto e sem ano pode ser um número qualquer: "12.50".
    if (numerica[2] === '.' && numerica[4] === undefined) return null;
    [dia, mes] = jeito.mesPrimeiro ? [Number(numerica[3]), Number(numerica[1])] : [Number(numerica[1]), Number(numerica[3])];
    ano = numerica[4] === undefined ? null : Number(numerica[4]);
    tamanho = numerica[0].length;
  } else if (escrita) {
    dia = Number(escrita[1]);
    mes = mesPeloNome(escrita[2] ?? '');
    const escrito = escrita[3] ?? escrita[4];
    ano = escrito === undefined ? null : Number(escrito);
    tamanho = escrita[0].length;
  } else return null;
  if (ano === null) ano = jeito.ano(dia, mes);
  if (ano < 100) ano += 2000;
  const data = montarData(ano, mes, dia);
  return ano >= 2000 && ano <= 2100 && dataValida(data) ? { data, tamanho } : null;
}

/** O ano que falta: a data fica no passado, ou até `folga` dias depois da referência. */
export function anoPerto(referencia: Data, folga = 31): JeitoDaData['ano'] {
  const limite = Date.parse(referencia) + folga * 86_400_000;
  const ano = Number(referencia.slice(0, 4));
  return (dia, mes) => [ano + 1, ano, ano - 1].find((a) => Date.UTC(a, mes - 1, dia) <= limite) ?? ano;
}

/** A célula inteira é uma data (pode vir hora depois). Número é data de planilha. */
export function lerData(celula: Celula, jeito: JeitoDaData): Data | null {
  if (celula instanceof Date) return Number.isNaN(celula.getTime()) ? null : (acharData(celula.toISOString(), jeito)?.data ?? null);
  if (typeof celula === 'number') {
    if (celula >= 20_000_101 && celula <= 21_001_231) return acharData(String(celula), jeito)?.data ?? null;
    // Dias desde 30/12/1899, como o Excel guarda.
    return celula >= 36_526 && celula < 73_415 ? new Date(Math.round((celula - 25_569) * 86_400_000)).toISOString().slice(0, 10) : null;
  }
  if (typeof celula !== 'string') return null;
  const texto = arrumar(celula);
  const achada = acharData(texto, jeito);
  return achada && /^$|^[,T ]\s*(?:as )?\d{1,2}[:h]\d{2}/i.test(texto.slice(achada.tamanho).trimEnd()) ? achada.data : null;
}
