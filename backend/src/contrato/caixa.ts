import * as z from 'zod';
import { centavos, dataTexto, identificador, mesTexto } from './base.ts';

/** Peças que aparecem em mais de uma tela: quanto posso gastar por dia, eventos, limites. */

export const tipoDeEvento = z.enum(['renda', 'conta', 'conta_fixa', 'fatura', 'emprestimo']);
export const origemDoEvento = z.object({
  tipo: z.enum(['lancamento', 'recorrencia', 'fatura', 'emprestimo']),
  id: identificador,
  /** Recorrência: a ocorrência. Fatura: o mês. Empréstimo: o número da parcela. */
  detalhe: z.string().nullable(),
});

export const eventoDeCaixa = z.object({
  data: dataTexto,
  /** Data combinada. Diferente de `data` quando está atrasado e conta como hoje. */
  dataOriginal: dataTexto,
  atrasado: z.boolean(),
  /** Positivo entra, negativo sai. */
  valor: centavos,
  tipo: tipoDeEvento,
  descricao: z.string(),
  estimado: z.boolean(),
  origem: origemDoEvento,
});

export const motivoProvisorio = z.enum(['sem_renda_cadastrada', 'renda_atrasada', 'conta_sem_valor']);

export const quantoPossoGastar = z.object({
  porDia: z.int().min(0),
  /** Quanto falta para fechar o pior dia. Zero quando está tudo coberto. */
  falta: z.int().min(0),
  diaMaisApertado: z.object({ data: dataTexto, saldo: centavos, dias: z.int() }),
  ate: dataTexto,
  saldo: centavos,
  eventos: z.array(eventoDeCaixa),
  /** O número ainda é uma estimativa provisória. */
  provisorio: z.boolean(),
  motivos: z.array(motivoProvisorio),
  rendasAtrasadas: z.array(z.object({ descricao: z.string(), valor: centavos, data: dataTexto, origem: origemDoEvento })),
  contasSemValor: z.array(z.object({ recorrenciaId: identificador, descricao: z.string(), data: dataTexto })),
  gastoMedio: z.object({ porDia: z.int(), dias: z.int(), provisorio: z.boolean() }),
});
export type QuantoPossoGastar = z.infer<typeof quantoPossoGastar>;

export const usoDoLimite = z.object({
  limite: z.int(),
  gasto: centavos,
  resta: centavos,
  porcentagem: z.number(),
  alerta: z.enum(['tranquilo', 'atencao', 'estourou']),
});

export const gastosDoMes = z.object({
  total: centavos,
  pago: centavos,
  /** Lançado e ainda não pago, mais as contas fixas previstas. */
  aPagar: centavos,
  /** Parte do "a pagar" que ainda não foi lançada. */
  previsto: centavos,
});
export const entradasDoMes = z.object({ total: centavos, recebido: centavos, aReceber: centavos });

export const mesComSaldo = z.object({
  mes: mesTexto,
  saldoInicial: centavos,
  entradas: centavos,
  saidas: centavos,
  porTipo: z.object({ contas: centavos, faturas: centavos, emprestimos: centavos }),
  saldoFinal: centavos,
  menorSaldo: z.object({ valor: centavos, data: dataTexto }),
  /** Contando também o gasto médio do dia a dia. */
  saldoFinalComGastoMedio: centavos,
});
