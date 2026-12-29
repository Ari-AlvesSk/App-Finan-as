/**
 * Dinheiro é sempre um número inteiro de centavos. Nunca fração de centavo.
 */

/** R$ 999.999.999,99. Acima disso é quase certo que foi erro de digitação. */
export const MAIOR_VALOR = 99_999_999_999;

export function ehCentavos(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isSafeInteger(valor);
}

function agruparMilhar(inteiro: string): string {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** 123456 vira "R$ 1.234,56" e -5000 vira "-R$ 50,00". */
export function formatarReais(centavos: number): string {
  const negativo = centavos < 0;
  const absoluto = Math.abs(Math.round(centavos));
  const reais = agruparMilhar(String(Math.floor(absoluto / 100)));
  const resto = String(absoluto % 100).padStart(2, '0');
  return `${negativo ? '-' : ''}R$ ${reais},${resto}`;
}

/** 123456 vira "1234,56". Sem símbolo e sem ponto de milhar, para planilhas. */
export function formatarDecimal(centavos: number, separador: ',' | '.' = ','): string {
  const negativo = centavos < 0;
  const absoluto = Math.abs(Math.round(centavos));
  const resto = String(absoluto % 100).padStart(2, '0');
  return `${negativo ? '-' : ''}${Math.floor(absoluto / 100)}${separador}${resto}`;
}

/**
 * Lê um valor escrito do jeito brasileiro (ou com ponto decimal) e devolve centavos.
 *
 * "1.234,56" = 1234,56 | "1.200" = 1200,00 | "24,90" = 24,90 | "10.5" = 10,50 | "1,5" = 1,50
 *
 * Devolve null quando não dá para ter certeza de que é um valor.
 */
export function lerDinheiro(texto: string): number | null {
  let limpo = texto
    .replace(/[\u00a0\u202f]/g, ' ')
    .replace(/r\$|brl|reais|real/gi, '')
    .trim();
  if (limpo === '') return null;

  let sinal = 1;
  if (/^\(.*\)$/.test(limpo)) {
    sinal = -1;
    limpo = limpo.slice(1, -1).trim();
  }
  const comSinal = /^([+\-\u2212])\s*(.*)$/.exec(limpo);
  if (comSinal) {
    if (comSinal[1] !== '+') sinal *= -1;
    limpo = (comSinal[2] ?? '').trim();
  } else if (/-$/.test(limpo)) {
    sinal *= -1;
    limpo = limpo.slice(0, -1).trim();
  }
  limpo = limpo.replace(/\s+/g, '');
  if (!/^\d[\d.,]*$/.test(limpo)) return null;

  const ultimaVirgula = limpo.lastIndexOf(',');
  const ultimoPonto = limpo.lastIndexOf('.');
  let inteiro = limpo;
  let decimal = '';

  if (ultimaVirgula >= 0 && ultimoPonto >= 0) {
    // Os dois aparecem: o último é o separador de centavos.
    const corte = Math.max(ultimaVirgula, ultimoPonto);
    const milhar = ultimaVirgula > ultimoPonto ? '.' : ',';
    inteiro = limpo.slice(0, corte);
    decimal = limpo.slice(corte + 1);
    if (!gruposDeMilharValidos(inteiro, milhar)) return null;
  } else if (ultimaVirgula >= 0) {
    if (limpo.indexOf(',') !== ultimaVirgula) {
      if (!gruposDeMilharValidos(limpo, ',')) return null;
    } else {
      inteiro = limpo.slice(0, ultimaVirgula);
      decimal = limpo.slice(ultimaVirgula + 1);
    }
  } else if (ultimoPonto >= 0) {
    if (limpo.indexOf('.') !== ultimoPonto) {
      if (!gruposDeMilharValidos(limpo, '.')) return null;
    } else {
      const depois = limpo.slice(ultimoPonto + 1);
      const antes = limpo.slice(0, ultimoPonto);
      // "1.200" é mil e duzentos; "0.500" e "10.5" são decimais.
      if (depois.length === 3 && /^[1-9]\d{0,2}$/.test(antes)) {
        inteiro = antes + depois;
      } else {
        inteiro = antes;
        decimal = depois;
      }
    }
  }

  inteiro = inteiro.replace(/[.,]/g, '');
  if (!/^\d+$/.test(inteiro) || !/^\d*$/.test(decimal)) return null;
  if (decimal.length > 2) {
    // Mais de duas casas: arredonda para o centavo mais próximo.
    const centavos = Math.round(Number(`0.${decimal}`) * 100);
    return validar(sinal * (Number(inteiro) * 100 + centavos));
  }
  return validar(sinal * (Number(inteiro) * 100 + Number(decimal.padEnd(2, '0') || '0')));
}

function validar(centavos: number): number | null {
  if (!Number.isSafeInteger(centavos)) return null;
  // Evita devolver -0.
  return centavos === 0 ? 0 : centavos;
}

function gruposDeMilharValidos(texto: string, separador: '.' | ','): boolean {
  const grupos = texto.split(separador);
  return grupos.every((g, i) => (i === 0 ? /^\d{1,3}$/.test(g) : /^\d{3}$/.test(g)));
}

/** Converte um número em reais (25.9) para centavos (2590) sem erro de ponto flutuante. */
export function reaisParaCentavos(reais: number): number | null {
  if (!Number.isFinite(reais)) return null;
  const centavos = Math.round((reais + Number.EPSILON * Math.sign(reais)) * 100);
  return validar(centavos);
}

/**
 * Divide um total em parcelas inteiras. A soma bate no centavo e a sobra vai na primeira:
 * R$ 100,00 em 3x = 33,34 + 33,33 + 33,33.
 */
export function dividirEmParcelas(total: number, quantidade: number): number[] {
  if (!ehCentavos(total) || total < 0) throw new RangeError('total inválido');
  if (!Number.isInteger(quantidade) || quantidade < 1) throw new RangeError('quantidade inválida');
  const base = Math.floor(total / quantidade);
  const sobra = total - base * quantidade;
  return Array.from({ length: quantidade }, (_, i) => (i === 0 ? base + sobra : base));
}

/** Quanto a parte representa do total, em porcentagem com uma casa. Total zero devolve 0. */
export function porcentagem(parte: number, total: number): number {
  if (total === 0) return 0;
  return Math.round((parte / total) * 1000) / 10;
}

export function somar(valores: Iterable<number>): number {
  let total = 0;
  for (const v of valores) total += v;
  return total;
}
