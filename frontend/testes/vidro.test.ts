import { describe, expect, test } from 'vitest';
import { mapaDaLente, mola } from '../src/ui/vidro.ts';

describe('mola da lente', () => {
  const seguir = (alvo: number, segundos: number, inicio = { forca: 0, veloc: 0 }) => {
    const caminho = [inicio];
    for (let t = 0; t < segundos; t += 1 / 60) caminho.push(mola(caminho.at(-1) ?? inicio, alvo, 1 / 60));
    return caminho;
  };

  test('chega ao ponto, passando só um pouco dele', () => {
    const caminho = seguir(1, 1.2);
    expect(caminho.at(-1)?.forca).toBeCloseTo(1, 2);
    const maior = Math.max(...caminho.map((p) => p.forca));
    expect(maior).toBeGreaterThan(1);
    expect(maior).toBeLessThan(1.25);
  });

  test('volta para zero e para', () => {
    const fim = seguir(0, 1.5, { forca: 1, veloc: 0 }).at(-1);
    expect(fim?.forca).toBeCloseTo(0, 2);
    expect(fim?.veloc).toBeCloseTo(0, 1);
  });

  test('um quadro muito atrasado não faz a peça explodir', () => {
    const { forca } = mola({ forca: 0, veloc: 0 }, 1, 9);
    expect(forca).toBeGreaterThan(0);
    expect(forca).toBeLessThan(1.3);
  });
});

describe('mapa da lente', () => {
  const [largura, altura] = [80, 40];
  const mapa = mapaDaLente(largura, altura, 20, 16);
  const ponto = (x: number, y: number) => [...mapa.slice((y * largura + x) * 4, (y * largura + x) * 4 + 4)];

  test('o miolo não desvia nada', () => {
    expect(ponto(40, 20)).toEqual([128, 128, 128, 255]);
  });

  test('cada beira puxa a imagem para dentro', () => {
    expect(ponto(0, 20)[0]).toBeGreaterThan(200);
    expect(ponto(79, 20)[0]).toBeLessThan(56);
    expect(ponto(40, 0)[1]).toBeGreaterThan(200);
    expect(ponto(40, 39)[1]).toBeLessThan(56);
  });

  test('é igual dos dois lados', () => {
    for (const [x, y] of [[3, 12], [10, 4], [25, 1], [39, 19]] as const) {
      const [r = 0, g = 0] = ponto(x, y);
      const [rLado = 0, gLado = 0] = ponto(79 - x, y);
      expect(Math.abs(r + rLado - 256)).toBeLessThanOrEqual(1);
      expect(Math.abs(g - gLado)).toBeLessThanOrEqual(1);
    }
  });
});
