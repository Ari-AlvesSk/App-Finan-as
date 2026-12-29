/** Dinheiro é sempre um número inteiro de centavos. */

export const MAIOR_VALOR = 99_999_999_999;

const agrupar = (inteiro: string) => inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

/** 123456 vira "R$ 1.234,56" e -5000 vira "-R$ 50,00". O espaço não quebra a linha. */
export function reais(centavos: number, opcoes: { sinal?: boolean; semCentavos?: boolean } = {}): string {
  const valor = Math.abs(Math.round(centavos));
  const antes = centavos < 0 ? '-' : opcoes.sinal && centavos > 0 ? '+' : '';
  if (opcoes.semCentavos) return `${antes}R$\u00a0${agrupar(String(Math.round(valor / 100)))}`;
  return `${antes}R$\u00a0${agrupar(String(Math.floor(valor / 100)))},${String(valor % 100).padStart(2, '0')}`;
}

/** Para o dia do calendário, sem o "R$" para caber: "3.200" e, de 10 mil para cima, "12,5 mil" ou "3 mi". */
export function resumido(centavos: number, sinal = false): string {
  const valor = Math.abs(centavos) / 100;
  const antes = centavos < 0 ? '-' : sinal && centavos > 0 ? '+' : '';
  if (valor < 1) return `${antes}${valor.toFixed(2).replace('.', ',')}`;
  if (valor < 10_000) return antes + agrupar(String(Math.round(valor)));
  const [por, nome] = valor >= 999_500_000 ? [1_000_000_000, 'bi'] : valor >= 999_500 ? [1_000_000, 'mi'] : [1000, 'mil'];
  const n = valor / por;
  return `${antes}${(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10).toLocaleString('pt-BR')}\u00a0${nome}`;
}

/** 123456 vira "1.234,56": o jeito que o valor aparece dentro do campo. */
export function paraCampo(centavos: number | null): string {
  if (centavos === null) return '';
  const valor = Math.abs(centavos);
  return `${centavos < 0 ? '-' : ''}${agrupar(String(Math.floor(valor / 100)))},${String(valor % 100).padStart(2, '0')}`;
}

const emGrupos = (texto: string, separador: '.' | ',') => {
  const partes = texto.split(separador);
  return partes.every((p, i) => (i === 0 ? /^\d{1,3}$/ : /^\d{3}$/).test(p));
};

/**
 * Lê o que a pessoa digitou, do jeito brasileiro ou com ponto:
 * "50" = 50,00 | "24,9" = 24,90 | "24.90" = 24,90 | "1.234,56" | "1.200" = 1.200,00 | "R$ 10".
 * Devolve null quando não dá para ter certeza.
 */
export function lerDinheiro(texto: string): number | null {
  let t = texto.replace(/[\u00a0\u202f]/g, ' ').replace(/r\$|reais|real/gi, '').trim();
  let sinal = 1;
  const comSinal = /^([+\-\u2212])\s*(.*)$/.exec(t);
  if (comSinal) {
    if (comSinal[1] !== '+') sinal = -1;
    t = comSinal[2] ?? '';
  }
  t = t.replace(/\s+/g, '');
  // Quem ainda está digitando: "24," e "," valem como estão.
  if (/^[,.]\d/.test(t)) t = `0${t}`;
  if (!/^\d[\d.,]*$/.test(t)) return null;

  const virgula = t.lastIndexOf(',');
  const ponto = t.lastIndexOf('.');
  let inteiro = t;
  let decimal = '';
  if (virgula >= 0 && ponto >= 0) {
    const corte = Math.max(virgula, ponto);
    inteiro = t.slice(0, corte);
    decimal = t.slice(corte + 1);
    if (!emGrupos(inteiro, virgula > ponto ? '.' : ',')) return null;
  } else if (virgula >= 0 || ponto >= 0) {
    const sep = virgula >= 0 ? ',' : '.';
    const corte = Math.max(virgula, ponto);
    if (t.indexOf(sep) !== corte) {
      if (!emGrupos(t, sep)) return null;
    } else {
      const antes = t.slice(0, corte);
      const depois = t.slice(corte + 1);
      // "1.200" é mil e duzentos; "0.500" e "10.5" são decimais.
      if (sep === '.' && depois.length === 3 && /^[1-9]\d{0,2}$/.test(antes)) inteiro = antes + depois;
      else {
        inteiro = antes;
        decimal = depois;
      }
    }
  }
  inteiro = inteiro.replace(/[.,]/g, '');
  if (!/^\d+$/.test(inteiro) || !/^\d*$/.test(decimal)) return null;
  const resto = decimal.length > 2 ? Math.round(Number(`0.${decimal}`) * 100) : Number(decimal.padEnd(2, '0') || '0');
  const total = sinal * (Number(inteiro) * 100 + resto);
  if (!Number.isSafeInteger(total) || Math.abs(total) > MAIOR_VALOR) return null;
  return total === 0 ? 0 : total;
}

/** A soma bate no centavo e a sobra vai na primeira: 100,00 em 3x = 33,34 + 33,33 + 33,33. */
export function dividirEmParcelas(total: number, quantidade: number): { primeira: number; demais: number } {
  const demais = Math.floor(total / quantidade);
  return { primeira: demais + (total - demais * quantidade), demais };
}

/** Quanto a parte representa do total, sem casas. */
export const porcento = (parte: number, total: number): number => (total === 0 ? 0 : Math.round((parte / total) * 100));
