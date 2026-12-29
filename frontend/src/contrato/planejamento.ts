import * as z from 'zod';
import { MAXIMO_DE_PARCELAS, centavos, dataTexto, identificador, identificadorOuNulo, mesTexto, texto, valorPositivo } from './base.ts';
import { entradasDoMes, gastosDoMes, mesComSaldo, origemDoEvento, quantoPossoGastar, tipoDeEvento, usoDoLimite } from './caixa.ts';
import { grupoDeOrcamento } from './categorias.ts';
import { melhorCartao } from './cartoes.ts';

export const buscaDoMes = z.strictObject({ mes: mesTexto.optional() });

export const limiteDeCategoria = usoDoLimite.extend({ categoriaId: identificador });

export const planejamento = z.object({
  hoje: dataTexto,
  mes: mesTexto,
  gastos: gastosDoMes,
  entradas: entradasDoMes,
  limiteGeral: usoDoLimite.nullable(),
  limites: z.array(limiteDeCategoria),
  /** Gasto por categoria mãe (filhas somadas), para sugerir limites. */
  gastoPorCategoria: z.array(z.object({ categoriaId: identificadorOuNulo, total: centavos, mediaTresMeses: centavos })),
  regra: z.object({
    renda: centavos,
    guardadoNoMes: centavos,
    fatias: z.array(
      z.object({
        grupo: grupoDeOrcamento,
        ideal: z.int(),
        valorIdeal: centavos,
        gasto: centavos,
        porcentagem: z.number(),
        resta: centavos,
      }),
    ),
  }),
  porDia: quantoPossoGastar,
});

/** Manda só o que mudou. `valor` nulo tira o limite. `categoriaId` nulo é o limite geral. */
export const mudancaDeLimites = z.strictObject({
  limites: z.array(z.strictObject({ categoriaId: identificador.nullable(), valor: valorPositivo.nullable() })).min(1).max(100),
});

export const projecao = z.object({
  hoje: dataTexto,
  saldoHoje: centavos,
  gastoMedio: z.object({ porDia: z.int(), dias: z.int(), provisorio: z.boolean() }),
  meses: z.array(mesComSaldo),
});

export const calendario = z.object({
  hoje: dataTexto,
  mes: mesTexto,
  dias: z.array(
    z.object({
      data: dataTexto,
      entra: centavos,
      sai: centavos,
      saldo: centavos,
      previsto: z.boolean(),
      movimentos: z.array(
        z.object({
          data: dataTexto,
          valor: centavos,
          descricao: z.string(),
          realizado: z.boolean(),
          tipo: z.enum([...tipoDeEvento.options, 'movimento', 'transferencia', 'ajuste', 'reserva']),
          atrasado: z.boolean(),
          origem: origemDoEvento.nullable(),
        }),
      ),
    }),
  ),
});

export const pedidoDeSimulacao = z
  .strictObject({
    descricao: texto(80).optional(),
    valor: valorPositivo,
    parcelas: z.int().min(1).max(MAXIMO_DE_PARCELAS, 'São no máximo 360 parcelas.').default(1),
    contaId: identificador.nullish(),
    cartaoId: identificador.nullish(),
    categoriaId: identificador.nullish(),
    /** Dia da compra. Sem dizer: hoje. */
    data: dataTexto.optional(),
  })
  .refine((s) => !(s.contaId && s.cartaoId), { path: ['cartaoId'], message: 'Escolha a conta ou o cartão, não os dois.' });

export const veredito = z.enum(['cabe', 'apertado', 'nao_cabe']);
export const motivoDaSimulacao = z.enum([
  'caixa_negativo', 'ja_ficava_negativo', 'sem_limite_no_cartao', 'sobra_pouco', 'passa_do_limite_mensal', 'passa_do_limite_da_categoria',
]);
const saldosDoMes = z.object({ saldoFinal: centavos, menorSaldo: centavos });

export const simulacao = z.object({
  hoje: dataTexto,
  compra: z.object({
    descricao: z.string().nullable(),
    valor: z.int(),
    parcelas: z.int(),
    data: dataTexto,
    contaId: identificadorOuNulo,
    cartaoId: identificadorOuNulo,
  }),
  veredito,
  motivos: z.array(motivoDaSimulacao),
  /** Uma ou duas frases prontas para mostrar. */
  explicacao: z.string(),
  primeiraParcela: z.object({ valor: z.int(), data: dataTexto }),
  piorDia: z.object({ data: dataTexto, semCompra: centavos, comCompra: centavos }),
  /** Primeiro dia em que o dinheiro acaba, sem e com a compra. null: não acaba nos próximos 12 meses. */
  acabaEm: z.object({ semCompra: dataTexto.nullable(), comCompra: dataTexto.nullable() }),
  porDia: z.object({ antes: z.int(), depois: z.int() }),
  meses: z.array(z.object({ mes: mesTexto, saidaDaCompra: centavos, semCompra: saldosDoMes, comCompra: saldosDoMes })),
  comparacao: z.object({
    opcoes: z.array(z.object({ mes: mesTexto, data: dataTexto, veredito, sobraNoPiorDia: centavos })),
    primeiraQueCabe: dataTexto.nullable(),
    primeiraQueCabeApertado: dataTexto.nullable(),
  }),
  melhorCartao: melhorCartao.nullable(),
  gastoMedio: z.object({ porDia: z.int(), dias: z.int(), provisorio: z.boolean() }),
  /** Pouco histórico ou falta renda cadastrada. */
  provisorio: z.boolean(),
});
export type Simulacao = z.infer<typeof simulacao>;
