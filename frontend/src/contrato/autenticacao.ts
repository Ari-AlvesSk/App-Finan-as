import * as z from 'zod';
import { dataTexto, email, identificador, identificadorOuNulo, instante, senhaAtual, senhaNova, texto } from './base.ts';

export const tema = z.enum(['automatico', 'claro', 'escuro']);
/** Compra no cartão conta no mês da compra ou no mês em que a fatura vence. */
export const mesDoCartao = z.enum(['compra', 'fatura']);

export const pessoa = z.object({
  id: identificador,
  nome: z.string(),
  email: z.string(),
  /** Que dia é hoje para esta pessoa. O front usa este, não o relógio do aparelho. */
  hoje: dataTexto,
  fuso: z.string(),
  tema,
  mesDoCartao,
  esconderValores: z.boolean(),
  contaPadraoId: identificadorOuNulo,
  /** Já passou (ou pulou) os primeiros passos. */
  primeirosPassosFeitos: z.boolean(),
  criadaEm: instante,
});
export type Pessoa = z.infer<typeof pessoa>;

const aparelho = texto(80).optional();

export const pedidoDeCadastro = z.strictObject({
  nome: texto(60),
  email,
  senha: senhaNova,
  fuso: z.string().max(60).optional(),
  aparelho,
});
export const pedidoDeEntrada = z.strictObject({ email, senha: senhaAtual, aparelho });

export const sessaoAberta = z.object({
  /** Vai no cabeçalho `Authorization: Bearer ...`. Só aparece aqui. */
  token: z.string(),
  expiraEm: instante,
  pessoa,
});
export const cadastroFeito = sessaoAberta.extend({
  /** Aparece uma vez só. No servidor fica apenas o hash. */
  codigoRecuperacao: z.string(),
});

export const sessaoDoAparelho = z.object({
  id: identificador,
  aparelho: z.string(),
  criadaEm: instante,
  usadaEm: instante,
  atual: z.boolean(),
});

export const trocaDeSenha = z.strictObject({ senhaAtual, novaSenha: senhaNova });
export const pedidoComSenha = z.strictObject({ senha: senhaAtual });
export const codigoNovo = z.object({ codigoRecuperacao: z.string() });

export const recuperacaoComCodigo = z.strictObject({
  email,
  codigo: z.string().min(1).max(60),
  novaSenha: senhaNova,
  aparelho,
});
export const pedidoDeEmailDeSenha = z.strictObject({ email });
export const redefinicaoDeSenha = z.strictObject({ token: z.string().min(20).max(200), novaSenha: senhaNova, aparelho });

export const mudancaDePerfil = z.strictObject({
  nome: texto(60).optional(),
  fuso: z.string().min(1).max(60).optional(),
  tema: tema.optional(),
  mesDoCartao: mesDoCartao.optional(),
  esconderValores: z.boolean().optional(),
  contaPadraoId: identificador.optional(),
  primeirosPassosFeitos: z.boolean().optional(),
});
export const mudancaDeEmail = z.strictObject({ email, senha: senhaAtual });

export const configuracaoPublica = z.object({
  cadastroAberto: z.boolean(),
  /** Dá para pedir a troca de senha por e-mail. */
  emailLigado: z.boolean(),
  /** O assistente tem inteligência artificial neste site. */
  iaLigada: z.boolean(),
  versao: z.string(),
});
