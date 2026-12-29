import * as z from 'zod';
import { centavos, cor, dataTexto, icone, identificador, identificadorOuNulo, instante, observacao, texto, valorPositivo } from './base.ts';

export const reserva = z.object({
  id: identificador,
  nome: z.string(),
  icone,
  cor,
  meta: z.int().nullable(),
  dataDaMeta: dataTexto.nullable(),
  /** Conta onde o dinheiro está de verdade. */
  contaId: identificadorOuNulo,
  guardado: centavos,
  porcentagem: z.number().nullable(),
  falta: centavos.nullable(),
  guardarPorMes: centavos.nullable(),
  mesesRestantes: z.int().nullable(),
  concluida: z.boolean(),
  atrasada: z.boolean(),
  arquivada: z.boolean(),
  criadaEm: instante,
});
export type Reserva = z.infer<typeof reserva>;
export const listaDeReservas = z.object({ hoje: dataTexto, reservas: z.array(reserva), totalGuardado: centavos });

export const novaReserva = z.strictObject({
  id: identificador.optional(),
  nome: texto(40),
  icone: icone.default('piggy-bank'),
  cor: cor.default('esmeralda'),
  meta: valorPositivo.nullish(),
  dataDaMeta: dataTexto.nullish(),
  contaId: identificador.nullish(),
  /** Quanto já está guardado hoje. */
  guardado: valorPositivo.nullish(),
});
export const mudancaDeReserva = z.strictObject({
  nome: texto(40).optional(),
  icone: icone.optional(),
  cor: cor.optional(),
  meta: valorPositivo.nullish(),
  dataDaMeta: dataTexto.nullish(),
  contaId: identificador.nullish(),
  arquivada: z.boolean().optional(),
});

export const movimentoDeReserva = z.object({
  id: identificador,
  tipo: z.enum(['guardar', 'retirar']),
  valor: z.int(),
  data: dataTexto,
  observacao: z.string().nullable(),
  criadoEm: instante,
});
export const novoMovimentoDeReserva = z.strictObject({
  id: identificador.optional(),
  tipo: z.enum(['guardar', 'retirar']),
  valor: valorPositivo,
  data: dataTexto.optional(),
  observacao,
});
export const reservaComMovimentos = z.object({ reserva, movimentos: z.array(movimentoDeReserva) });
export const movimentoFeito = z.object({ reserva, movimento: movimentoDeReserva, repetido: z.boolean() });
