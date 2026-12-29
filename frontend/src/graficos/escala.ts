/** Contas do desenho: marcas redondas no eixo e posição de cada ponto. Sem React, para testar fácil. */

/** Marcas redondas que cobrem do menor ao maior valor, sempre passando pelo zero. */
export function degraus(menor: number, maior: number, quantos = 4): number[] {
  const de = Math.min(0, menor);
  const ate = Math.max(0, maior);
  if (de === 0 && ate === 0) return [0, 100_00];
  const bruto = (ate - de) / quantos;
  // Abaixo de 1 real não faz sentido marcar.
  const casa = 10 ** Math.max(2, Math.floor(Math.log10(Math.max(bruto, 1))));
  const passo = ([1, 2, 2.5, 5, 10].map((n) => n * casa).find((n) => n >= bruto) ?? 10 * casa) || 100;
  const saida: number[] = [];
  for (let v = Math.floor(de / passo) * passo; v < ate + passo; v += passo) saida.push(Math.round(v));
  return saida;
}

/** Valor do eixo sem o "R$", para caber: 600000 vira "6 mil". */
export function curto(centavos: number): string {
  const valor = Math.abs(centavos) / 100;
  const sinal = centavos < 0 ? '-' : '';
  const casas = (n: number) => (Math.round(n * 100) / 100).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  if (valor >= 1_000_000_000) return `${sinal}${casas(valor / 1_000_000_000)} bi`;
  if (valor >= 1_000_000) return `${sinal}${casas(valor / 1_000_000)} mi`;
  if (valor >= 1_000) return `${sinal}${casas(valor / 1_000)} mil`;
  return `${sinal}${casas(valor)}`;
}

/** De quantos em quantos rótulos mostrar para um não encostar no outro. */
export const pular = (quantos: number, larguraDeCada: number, larguraDoTexto: number): number => Math.max(1, Math.ceil(larguraDoTexto / Math.max(1, larguraDeCada)) || quantos);
