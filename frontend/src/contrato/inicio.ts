import * as z from 'zod';
import { centavos, dataTexto, mesTexto, texto, valorComSinal, valorPositivo } from './base.ts';
import { entradasDoMes, gastosDoMes, quantoPossoGastar, usoDoLimite } from './caixa.ts';
import { novoCartao, resumoDaFatura } from './cartoes.ts';
import { conta, resumoDoSaldo } from './contas.ts';
import { lancamento } from './lancamentos.ts';
import { novaRecorrencia } from './recorrencias.ts';
import { pessoa } from './autenticacao.ts';

export const aviso = z.object({
  /** Sempre o mesmo para o mesmo assunto: serve para a pessoa esconder. */
  id: z.string(),
  tipo: z.enum([
    'conta_atrasada', 'conta_vencendo', 'conta_sem_valor', 'fatura_atrasada', 'fatura_vencendo', 'renda_a_confirmar', 'revisar',
    'limite_atencao', 'limite_estourado', 'emprestimo_vencendo', 'saldo_negativo',
  ]),
  nivel: z.enum(['info', 'atencao', 'urgente']),
  titulo: z.string(),
  texto: z.string(),
  valor: centavos.nullable(),
  data: dataTexto.nullable(),
  /** O que abrir quando a pessoa toca. */
  origem: z.object({
    tipo: z.enum(['lancamento', 'recorrencia', 'fatura', 'emprestimo', 'limite', 'revisar', 'conta']),
    id: z.string().nullable(),
    detalhe: z.string().nullable(),
  }),
});
export type Aviso = z.infer<typeof aviso>;
export const listaDeAvisos = z.object({ hoje: dataTexto, avisos: z.array(aviso) });

export const inicio = z.object({
  hoje: dataTexto,
  mes: mesTexto,
  saldo: resumoDoSaldo,
  contas: z.array(conta),
  gastos: gastosDoMes.extend({
    /** Já lançado até hoje. Comparar com `mesAnteriorAteHoje`: o mesmo pedaço do mês passado. */
    ateHoje: centavos,
    mesAnterior: centavos,
    mesAnteriorAteHoje: centavos,
  }),
  entradas: entradasDoMes,
  limite: usoDoLimite.nullable(),
  porDia: quantoPossoGastar,
  avisos: z.array(aviso),
  /** Faturas em aberto e a atual de cada cartão. */
  faturas: z.array(resumoDaFatura),
  ultimos: z.array(lancamento),
  /** O que a pessoa já fez, para mostrar o próximo passo. */
  passos: z.object({ renda: z.boolean(), contasFixas: z.boolean(), cartao: z.boolean(), limite: z.boolean(), lancamento: z.boolean() }),
});
export type Inicio = z.infer<typeof inicio>;

export const primeirosPassos = z.strictObject({
  /** A conta que já veio com o cadastro ganha nome e o saldo de hoje. */
  conta: z.strictObject({ nome: texto(40).optional(), instituicao: z.string().max(30).nullish(), saldo: valorComSinal }).optional(),
  /** Renda e contas fixas, tudo de uma vez. */
  recorrencias: z.array(novaRecorrencia).max(40).default([]),
  cartao: novoCartao.optional(),
  limiteMensal: valorPositivo.optional(),
});
export const primeirosPassosFeitos = z.object({ pessoa, criadas: z.int() });
