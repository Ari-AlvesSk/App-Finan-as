import { describe, expect, it } from 'vitest';
import { MAIOR_VALOR, dividirEmParcelas, lerDinheiro, paraCampo, reais, resumido } from '../src/util/dinheiro.ts';

describe('o que a pessoa digita vira centavos', () => {
  it.each<[string, number]>([
    ['50', 5000],
    ['24,9', 2490],
    ['24,90', 2490],
    ['24.90', 2490],
    ['1.200', 120000],
    ['1.234,56', 123456],
    ['1,234.56', 123456],
    ['12.345.678', 1234567800],
    ['0,05', 5],
    [',5', 50],
    ['24,', 2400],
    ['R$ 1.234,56', 123456],
    ['R$\u00a010', 1000],
    ['10 reais', 1000],
    ['0.500', 50],
    ['-50', -5000],
    ['\u221250,10', -5010],
    ['0', 0],
  ])('%s', (texto, centavos) => expect(lerDinheiro(texto)).toBe(centavos));

  it.each(['', ',', 'abc', '12a', '1.23.4', '1,2,3', '10-5', '--5', '99999999999999'])('na dúvida, não inventa: "%s"', (texto) => expect(lerDinheiro(texto)).toBeNull());

  it('o que o campo escreve, ele mesmo lê igual', () => {
    for (const v of [0, 1, 99, 100, 12345, 100_000, 123_456_789, MAIOR_VALOR, -1, -250_050]) expect(lerDinheiro(paraCampo(v))).toBe(v);
  });
});

it('escreve do jeito brasileiro', () => {
  expect(reais(123456)).toBe('R$\u00a01.234,56');
  expect(reais(-5)).toBe('-R$\u00a00,05');
  expect(reais(2000, { sinal: true })).toBe('+R$\u00a020,00');
  expect(reais(0, { sinal: true })).toBe('R$\u00a00,00');
});

it('no dia do calendário, resume de 10 mil para cima', () => {
  const curtos = [320_000, 999_900, 1_000_000, 1_234_560, 12_345_600, 99_949_900, 99_950_000, 250_000_000, 99_999_999_999].map((v) => resumido(v));
  expect(curtos).toEqual(['3.200', '9.999', '10 mil', '12,3 mil', '123 mil', '999 mil', '1 mi', '2,5 mi', '1 bi'].map((x) => x.replace(' ', '\u00a0')));
  expect([resumido(-1_500_000), resumido(1_500_000, true), resumido(-5_000), resumido(-40)]).toEqual(['-15\u00a0mil', '+15\u00a0mil', '-50', '-0,40']);
});

it('a soma das parcelas dá sempre o total, no centavo', () => {
  expect(dividirEmParcelas(10_000, 3)).toEqual({ primeira: 3334, demais: 3333 });
  for (const total of [1, 99, 10_000, 99_999, 1_234_567]) {
    for (let n = 1; n <= 48; n++) {
      const { primeira, demais } = dividirEmParcelas(total, n);
      expect(primeira + demais * (n - 1)).toBe(total);
    }
  }
});
