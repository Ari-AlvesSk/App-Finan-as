import * as z from 'zod';
import { centavos, dataTexto, identificador, identificadorOuNulo, instante, observacao, texto, valorPositivo } from './base.ts';
import { lancamento, ocorrenciaPrevista } from './lancamentos.ts';

export const frequencia = z.enum(['semanal', 'quinzenal', 'mensal', 'meses', 'anual']);
export const regraDoDia = z.discriminatedUnion('tipo', [
  z.strictObject({ tipo: z.literal('dia_do_mes'), dia: z.int().min(1, 'Escolha um dia de 1 a 31.').max(31, 'Escolha um dia de 1 a 31.') }),
  z.strictObject({
    tipo: z.literal('dia_util'),
    ordem: z.int().min(1).max(22, 'São no máximo 22 dias úteis.'),
    /** Regra do salário na lei: sábado conta. Se cair no sábado, vale a sexta. */
    contarSabado: z.boolean().default(true),
  }),
]);

export const recorrencia = z.object({
  id: identificador,
  tipo: z.enum(['despesa', 'receita']),
  descricao: z.string(),
  /** nulo: a conta varia e a pessoa ainda não disse uma estimativa. */
  valor: z.int().nullable(),
  /** O valor muda todo mês (luz, água). O que está aqui é estimativa. */
  valorVariavel: z.boolean(),
  contaId: identificadorOuNulo,
  cartaoId: identificadorOuNulo,
  categoriaId: identificadorOuNulo,
  frequencia,
  intervaloMeses: z.int().nullable(),
  regra: regraDoDia.nullable(),
  inicio: dataTexto,
  fim: dataTexto.nullable(),
  assinatura: z.boolean(),
  /** Confirma sozinha quando chega a data. */
  automatica: z.boolean(),
  /** Nomes que aparecem no extrato ou no Pix desta conta. */
  palavras: z.array(z.string()),
  observacao: z.string().nullable(),
  /** "todo dia 10", "todo mês, no 5º dia útil". */
  resumo: z.string(),
  porMes: centavos,
  porAno: centavos,
  /** Próxima ainda não confirmada, de hoje em diante. */
  proxima: ocorrenciaPrevista.nullable(),
  /** Já passaram da data e ninguém confirmou nem pulou. */
  atrasadas: z.int(),
  encerrada: z.boolean(),
  criadaEm: instante,
});
export type Recorrencia = z.infer<typeof recorrencia>;

const totais = z.object({ quantidade: z.int(), porMes: centavos, porAno: centavos });
export const listaDeRecorrencias = z.object({
  hoje: dataTexto,
  recorrencias: z.array(recorrencia),
  totais: z.object({ despesas: totais, assinaturas: totais, receitas: totais }),
});

const camposDaRecorrencia = {
  descricao: texto(80),
  valor: valorPositivo.nullable(),
  valorVariavel: z.boolean(),
  contaId: identificador.nullish(),
  cartaoId: identificador.nullish(),
  categoriaId: identificador.nullish(),
  frequencia,
  intervaloMeses: z.int().min(2, 'Escolha de 2 a 60 meses.').max(60, 'Escolha de 2 a 60 meses.').nullish(),
  regra: regraDoDia.nullish(),
  inicio: dataTexto,
  fim: dataTexto.nullish(),
  assinatura: z.boolean(),
  automatica: z.boolean(),
  palavras: z.array(texto(40, 3)).max(10),
  observacao,
};

export const novaRecorrencia = z
  .strictObject({
    id: identificador.optional(),
    tipo: z.enum(['despesa', 'receita']),
    ...camposDaRecorrencia,
    valor: camposDaRecorrencia.valor.default(null),
    valorVariavel: camposDaRecorrencia.valorVariavel.default(false),
    /** Primeira data em que vale. Sem dizer: hoje. No máximo 12 meses atrás. */
    inicio: dataTexto.optional(),
    assinatura: z.boolean().default(false),
    automatica: z.boolean().default(false),
    palavras: camposDaRecorrencia.palavras.default([]),
  })
  .refine((r) => r.valor !== null || r.valorVariavel, { path: ['valor'], message: 'Escreva o valor ou marque que ele muda todo mês.' })
  .refine((r) => !(r.contaId && r.cartaoId), { path: ['cartaoId'], message: 'Escolha a conta ou o cartão, não os dois.' })
  .refine((r) => !(r.tipo === 'receita' && r.cartaoId), { path: ['cartaoId'], message: 'Renda cai numa conta, não no cartão.' })
  .refine((r) => r.frequencia !== 'meses' || !!r.intervaloMeses, { path: ['intervaloMeses'], message: 'Diga de quantos em quantos meses.' });

export const mudancaDeRecorrencia = z.strictObject({
  descricao: camposDaRecorrencia.descricao.optional(),
  valor: camposDaRecorrencia.valor.optional(),
  valorVariavel: z.boolean().optional(),
  contaId: identificador.optional(),
  cartaoId: identificador.optional(),
  categoriaId: identificador.optional(),
  frequencia: frequencia.optional(),
  intervaloMeses: camposDaRecorrencia.intervaloMeses,
  regra: camposDaRecorrencia.regra,
  fim: camposDaRecorrencia.fim,
  assinatura: z.boolean().optional(),
  automatica: z.boolean().optional(),
  palavras: camposDaRecorrencia.palavras.optional(),
  observacao,
  /**
   * "Mudar deste em diante": a data da primeira ocorrência que já usa os dados novos. As anteriores
   * ficam como eram. Sem isso, a mudança vale para tudo o que ainda não foi confirmado.
   */
  aPartirDe: dataTexto.optional(),
  /**
   * Em que data cai a próxima cobrança. É assim que se troca o dia da semana de uma semanal ou o mês
   * de uma anual. Vale daí em diante; o que ficou atrasado continua como era. Usar esta ou `aPartirDe`.
   */
  proximaEm: dataTexto.optional(),
}).refine((r) => !(r.aPartirDe && r.proximaEm), { path: ['proximaEm'], message: 'Escolha só uma data: a da próxima cobrança ou a partir de quando muda.' });

export const buscaParaApagarRecorrencia = z.strictObject({
  /** encerrar: não cobra mais, mas guarda. apagar: some da lista. O que já foi pago fica nos dois. */
  modo: z.enum(['encerrar', 'apagar']).default('apagar'),
});

export const detalheDaRecorrencia = z.object({
  recorrencia,
  /** Em aberto (atrasadas e próximas), das mais antigas para as mais novas. */
  emAberto: z.array(ocorrenciaPrevista),
  puladas: z.array(ocorrenciaPrevista),
  /** Já confirmadas, da mais nova para a mais antiga (até 24). */
  confirmadas: z.array(lancamento),
});

export const confirmacaoDeOcorrencia = z.strictObject({
  /** Sem dizer: o valor previsto. Obrigatório quando a conta não tem valor. */
  valor: valorPositivo.optional(),
  /** Sem dizer: a data prevista ou hoje, o que vier primeiro. */
  data: dataTexto.optional(),
  contaId: identificador.optional(),
  cartaoId: identificador.optional(),
});
export const ocorrenciaConfirmada = z.object({ lancamento, repetido: z.boolean() });
export const mudancaDeOcorrencia = z.strictObject({ valor: valorPositivo.nullish(), data: dataTexto.nullish() });
