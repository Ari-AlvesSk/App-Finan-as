import { describe, expect, it } from 'vitest';
import {
  dividirEmParcelas,
  formatarDecimal,
  formatarReais,
  lerDinheiro,
  porcentagem,
  reaisParaCentavos,
  somar,
} from '../../src/dominio/dinheiro.ts';

describe('formatarReais', () => {
  it.each([
    [0, 'R$ 0,00'],
    [5, 'R$ 0,05'],
    [123456, 'R$ 1.234,56'],
    [123456789, 'R$ 1.234.567,89'],
    [-5000, '-R$ 50,00'],
    [100000, 'R$ 1.000,00'],
  ])('%i centavos vira %s', (centavos, texto) => {
    expect(formatarReais(centavos)).toBe(texto);
  });

  it('para planilha sai sem símbolo e sem ponto de milhar', () => {
    expect(formatarDecimal(123456)).toBe('1234,56');
    expect(formatarDecimal(-5)).toBe('-0,05');
    expect(formatarDecimal(123456, '.')).toBe('1234.56');
  });
});

describe('lerDinheiro', () => {
  it.each([
    ['1.234,56', 123456],
    ['R$ 1.234,56', 123456],
    ['R$\u00a01.234,56', 123456],
    ['1234,56', 123456],
    ['1234.56', 123456],
    ['1,234.56', 123456],
    ['1.200', 120000],
    ['1.200,00', 120000],
    ['24,90', 2490],
    ['24,9', 2490],
    ['10.5', 1050],
    ['10.50', 1050],
    ['0.500', 50],
    ['50', 5000],
    ['50 reais', 5000],
    ['1.234.567,89', 123456789],
    ['-35,00', -3500],
    ['(35,00)', -3500],
    ['35,00-', -3500],
    ['- R$ 35,00', -3500],
    ['+ 35,00', 3500],
    ['0', 0],
    ['10,999', 1100],
  ])('lê %s', (texto, centavos) => {
    expect(lerDinheiro(texto)).toBe(centavos);
  });

  it.each(['', 'abc', '12a', '1.23.45', '1,2,3', '..', ',', '12/10', '1.2345.678'])('recusa "%s"', (texto) => {
    expect(lerDinheiro(texto)).toBeNull();
  });
});

describe('reaisParaCentavos', () => {
  it.each([
    [25.9, 2590],
    [1.005, 101],
    [0.1 + 0.2, 30],
    [19.99, 1999],
    [1234.56, 123456],
    [50, 5000],
  ])('%d reais = %i centavos', (reais, centavos) => {
    expect(reaisParaCentavos(reais)).toBe(centavos);
  });

  it('recusa o que não é número de verdade', () => {
    expect(reaisParaCentavos(Number.NaN)).toBeNull();
    expect(reaisParaCentavos(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('dividirEmParcelas', () => {
  it('R$ 100,00 em 3x = 33,34 + 33,33 + 33,33', () => {
    expect(dividirEmParcelas(10000, 3)).toEqual([3334, 3333, 3333]);
  });

  it('a soma bate no centavo para qualquer total e quantidade', () => {
    for (const total of [1, 99, 100, 10000, 99999, 123457, 98765432]) {
      for (const n of [1, 2, 3, 7, 10, 11, 12, 24, 48, 360]) {
        const partes = dividirEmParcelas(total, n);
        expect(partes).toHaveLength(n);
        expect(somar(partes)).toBe(total);
        // A sobra vai inteira na primeira; as outras são todas iguais.
        expect(new Set(partes.slice(1)).size).toBeLessThanOrEqual(1);
      }
    }
  });

  it('recusa quantidade ou total que não fazem sentido', () => {
    expect(() => dividirEmParcelas(100, 0)).toThrow();
    expect(() => dividirEmParcelas(100, 1.5)).toThrow();
    expect(() => dividirEmParcelas(10.5, 2)).toThrow();
  });
});

describe('porcentagem', () => {
  it('uma casa decimal e zero quando não há total', () => {
    expect(porcentagem(1, 3)).toBe(33.3);
    expect(porcentagem(80, 100)).toBe(80);
    expect(porcentagem(10, 0)).toBe(0);
  });
});
