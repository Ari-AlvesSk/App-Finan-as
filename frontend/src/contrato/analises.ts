import * as z from 'zod';
import { centavos, dataTexto, identificador, identificadorOuNulo, mesTexto } from './base.ts';
import { entradasDoMes, gastosDoMes } from './caixa.ts';

export const buscaDeAnalises = z.strictObject({
  mes: mesTexto.optional(),
  /** Quantos meses na evolução. */
  meses: z.coerce.number().int().min(3).max(24).default(6),
});

const fatia = z.object({
  /** nulo: sem categoria. */
  categoriaId: identificadorOuNulo,
  total: centavos,
  porcentagem: z.number(),
  mesAnterior: centavos,
});

export const analises = z.object({
  hoje: dataTexto,
  mes: mesTexto,
  gastos: gastosDoMes,
  entradas: entradasDoMes,
  /** Categorias mãe, da maior para a menor. `filhas` inclui a própria mãe quando há gasto direto nela. */
  categorias: z.array(fatia.extend({ filhas: z.array(fatia) })),
  evolucao: z.array(z.object({ mes: mesTexto, gastos: centavos, entradas: centavos, sobra: centavos })),
  /** Evolução das maiores categorias, na mesma ordem dos meses. */
  evolucaoPorCategoria: z.array(z.object({ categoriaId: identificador, totais: z.array(centavos) })),
  /** Gasto somado dia a dia. O mês atual para no dia de hoje. */
  acumulado: z.object({ atual: z.array(centavos), anterior: z.array(centavos) }),
  estabelecimentos: z.array(z.object({ nome: z.string(), chave: z.string(), total: centavos, quantidade: z.int() })),
  porDiaDaSemana: z.array(centavos).length(7),
  /** O mês em palavras: frases curtas e prontas. */
  resumo: z.array(z.string()),
});
export type Analises = z.infer<typeof analises>;
