import * as z from 'zod';
import { centavos, dataTexto, identificador, identificadorOuNulo, instante, observacao, texto, valorPositivo } from './base.ts';
import { lancamento } from './lancamentos.ts';

export const emprestimo = z.object({
  id: identificador,
  sentido: z.enum(['peguei', 'emprestei']),
  pessoa: z.string(),
  /** Quanto mudou de mão no dia. */
  valor: z.int(),
  /** Quanto precisa ser devolvido (com juros, se houver). */
  total: z.int(),
  parcelas: z.int(),
  data: dataTexto,
  /** Data da primeira devolução. */
  previsao: dataTexto.nullable(),
  contaId: identificadorOuNulo,
  observacao: z.string().nullable(),
  pago: centavos,
  falta: centavos,
  quitado: z.boolean(),
  atrasado: z.boolean(),
  /** Próxima parcela ainda não coberta. */
  proxima: z.object({ numero: z.int(), data: dataTexto.nullable(), falta: centavos }).nullable(),
  criadoEm: instante,
});
export type Emprestimo = z.infer<typeof emprestimo>;

export const listaDeEmprestimos = z.object({
  hoje: dataTexto,
  emprestimos: z.array(emprestimo),
  totais: z.object({ euDevo: centavos, meDevem: centavos }),
});

export const novoEmprestimo = z.strictObject({
  id: identificador.optional(),
  sentido: z.enum(['peguei', 'emprestei']),
  pessoa: texto(60),
  valor: valorPositivo,
  /** Sem dizer: o mesmo que o valor. */
  total: valorPositivo.nullish(),
  parcelas: z.int().min(1).max(360).default(1),
  data: dataTexto.optional(),
  previsao: dataTexto.nullish(),
  /** Conta por onde o dinheiro passou. nulo: não mexe em conta nenhuma (empréstimo antigo). */
  contaId: identificador.nullable(),
  observacao,
});
export const mudancaDeEmprestimo = z.strictObject({
  pessoa: texto(60).optional(),
  total: valorPositivo.optional(),
  parcelas: z.int().min(1).max(360).optional(),
  previsao: dataTexto.nullish(),
  observacao,
});
export const novoPagamentoDeEmprestimo = z.strictObject({
  id: identificador.optional(),
  valor: valorPositivo,
  data: dataTexto.optional(),
  contaId: identificador.nullable(),
});
export const detalheDoEmprestimo = z.object({
  emprestimo,
  cronograma: z.array(z.object({ numero: z.int(), data: dataTexto.nullable(), valor: centavos, falta: centavos })),
  pagamentos: z.array(lancamento),
});
export const pagamentoDeEmprestimoFeito = z.object({ emprestimo, pagamento: lancamento, repetido: z.boolean() });
