import * as z from 'zod';
import { centavos, cor, dataTexto, identificador, instante, mesTexto, texto, valorComSinal } from './base.ts';
import { lancamento } from './lancamentos.ts';

export const tipoDeConta = z.enum(['corrente', 'poupanca', 'dinheiro', 'vale', 'investimento', 'outra']);

export const conta = z.object({
  id: identificador,
  nome: z.string(),
  tipo: tipoDeConta,
  /** Chave da lista de instituições, para a cor e a inicial. */
  instituicao: z.string().nullable(),
  cor: cor.nullable(),
  saldo: centavos,
  saldoInicial: centavos,
  /** Movimento antes deste dia não mexe no saldo. */
  saldoInicialData: dataTexto,
  incluirNoSaldo: z.boolean(),
  /** Guardado em reservas ligadas a esta conta. */
  guardado: centavos,
  arquivada: z.boolean(),
  padrao: z.boolean(),
  criadaEm: instante,
});
export type Conta = z.infer<typeof conta>;

export const resumoDoSaldo = z.object({
  /** O que aparece na tela inicial: contas incluídas menos o que está guardado. */
  total: centavos,
  bruto: centavos,
  guardado: centavos,
});

export const listaDeContas = z.object({ hoje: dataTexto, contas: z.array(conta), saldo: resumoDoSaldo });

export const novaConta = z.strictObject({
  id: identificador.optional(),
  nome: texto(40),
  tipo: tipoDeConta.default('corrente'),
  instituicao: z.string().max(30).nullish(),
  cor: cor.nullish(),
  /** Quanto tem na conta agora. Pode ser negativo. */
  saldoInicial: valorComSinal.default(0),
  /** Sem dizer: hoje. */
  saldoInicialData: dataTexto.optional(),
  incluirNoSaldo: z.boolean().default(true),
});
export const mudancaDeConta = z.strictObject({
  nome: texto(40).optional(),
  tipo: tipoDeConta.optional(),
  instituicao: z.string().max(30).nullish(),
  cor: cor.nullish(),
  saldoInicial: valorComSinal.optional(),
  saldoInicialData: dataTexto.optional(),
  incluirNoSaldo: z.boolean().optional(),
  arquivada: z.boolean().optional(),
});

/** Quem está em uso é arquivado (o histórico fica). Quem não está é apagado. */
export const buscaParaApagar = z.strictObject({
  /** Para onde vão as contas fixas, faturas e reservas ligadas a este item. */
  moverPara: identificador.optional(),
});
export const apagadoOuArquivado = z.object({ resultado: z.enum(['apagado', 'arquivado']) });

export const ajusteDeSaldo = z.strictObject({
  id: identificador.optional(),
  /** Quanto tem na conta de verdade, agora. */
  saldo: valorComSinal,
});
export const saldoAjustado = z.object({ conta, diferenca: centavos, lancamento: lancamento.nullable() });

export const buscaDoExtrato = z.strictObject({ mes: mesTexto.optional() });
export const extrato = z.object({
  conta,
  mes: mesTexto,
  saldoNoInicio: centavos,
  entradas: centavos,
  saidas: centavos,
  saldoNoFim: centavos,
  /** Do mais novo para o mais antigo, com o saldo depois de cada movimento. */
  movimentos: z.array(z.object({ lancamento, efeito: centavos, saldoDepois: centavos, contaNoSaldo: z.boolean() })),
  /** Contas a pagar e a receber desta conta, ainda pendentes. */
  pendentes: z.array(lancamento),
});
