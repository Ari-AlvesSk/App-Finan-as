import * as z from 'zod';
import { centavos, cor, dataTexto, identificador, identificadorOuNulo, instante, mesTexto, texto, valorPositivo } from './base.ts';
import { lancamento, ocorrenciaPrevista } from './lancamentos.ts';

export const cartao = z.object({
  id: identificador,
  nome: z.string(),
  instituicao: z.string().nullable(),
  cor: cor.nullable(),
  /** Últimos números, só para reconhecer o cartão. */
  final: z.string().nullable(),
  limite: z.int().nullable(),
  diaFechamento: z.int(),
  diaVencimento: z.int(),
  /** Compra feita no dia do fechamento entra na fatura que está fechando. */
  compraNoFechamentoEntra: z.boolean(),
  /** Cartão adicional usa a fatura e o limite do titular. */
  titularId: identificadorOuNulo,
  /** Conta de onde a fatura costuma sair. */
  contaPagamentoId: identificadorOuNulo,
  arquivado: z.boolean(),
  criadoEm: instante,
});
export type Cartao = z.infer<typeof cartao>;

export const situacaoDaFatura = z.enum(['aberta', 'fechada', 'vencida', 'parcial', 'paga']);

export const resumoDaFatura = z.object({
  cartaoId: identificador,
  /** Mês do vencimento. */
  ref: mesTexto,
  /** Compras menos estornos. */
  total: centavos,
  pago: centavos,
  falta: centavos,
  /** Contas fixas no cartão que ainda vão cair nesta fatura. */
  previsto: centavos,
  situacao: situacaoDaFatura,
  atrasada: z.boolean(),
  /** Primeiro e último dia de compra que entram nela. */
  inicio: dataTexto,
  fim: dataTexto,
  fechamento: dataTexto,
  vencimento: dataTexto,
});
export type ResumoDaFatura = z.infer<typeof resumoDaFatura>;

export const parcelamento = z.object({
  grupoId: identificador,
  descricao: z.string(),
  cartaoId: identificadorOuNulo,
  contaId: identificadorOuNulo,
  categoriaId: identificadorOuNulo,
  dataDaCompra: dataTexto,
  valorDaParcela: z.int(),
  parcelas: z.int(),
  /** Parcelas cuja fatura já foi quitada (ou pagas, se for em conta). */
  pagas: z.int(),
  valorTotal: centavos,
  falta: centavos,
  /** Mês em que a última parcela é paga. */
  termina: mesTexto,
});

export const cartaoComFaturas = cartao.extend({
  limiteUsado: centavos,
  /** nulo quando a pessoa não informou o limite. */
  limiteDisponivel: centavos.nullable(),
  /** A que está recebendo compras hoje. nulo em cartão adicional: veja a do titular. */
  faturaAtual: resumoDaFatura.nullable(),
  /** Fechadas e ainda não quitadas, da mais antiga para a mais nova. */
  emAberto: z.array(resumoDaFatura),
  /** Próximas faturas que já têm compra ou conta fixa, até 12 meses à frente. */
  proximas: z.array(resumoDaFatura),
  /** Quanto dá para gastar sem apertar o caixa quando a fatura vencer. */
  cabeNaProxima: centavos.nullable(),
});

export const melhorCartao = z.object({ cartaoId: identificador, vencimento: dataTexto, diasAtePagar: z.int() });

export const listaDeCartoes = z.object({
  hoje: dataTexto,
  cartoes: z.array(cartaoComFaturas),
  melhorCartao: melhorCartao.nullable(),
  parcelamentos: z.array(parcelamento),
});

const dia = z.int().min(1, 'Escolha um dia de 1 a 31.').max(31, 'Escolha um dia de 1 a 31.');
const final = z.string().regex(/^\d{4}$/, 'São os 4 últimos números.').nullish();

/** Compras que já estavam na fatura quando a pessoa começou a usar o app. */
export const faturaJaEmAndamento = z.strictObject({
  /** Sem dizer: a que está aberta hoje. */
  ref: mesTexto.optional(),
  valor: valorPositivo,
});

export const novoCartao = z.strictObject({
  id: identificador.optional(),
  nome: texto(40),
  instituicao: z.string().max(30).nullish(),
  cor: cor.nullish(),
  final,
  limite: valorPositivo.nullish(),
  /** Obrigatórios no cartão principal. O adicional usa os do titular. */
  diaFechamento: dia.optional(),
  diaVencimento: dia.optional(),
  compraNoFechamentoEntra: z.boolean().default(false),
  titularId: identificador.nullish(),
  contaPagamentoId: identificador.nullish(),
  faturasEmAndamento: z.array(faturaJaEmAndamento).max(12).optional(),
});
export const mudancaDeCartao = z.strictObject({
  nome: texto(40).optional(),
  instituicao: z.string().max(30).nullish(),
  cor: cor.nullish(),
  final,
  limite: valorPositivo.nullish(),
  diaFechamento: dia.optional(),
  diaVencimento: dia.optional(),
  compraNoFechamentoEntra: z.boolean().optional(),
  contaPagamentoId: identificador.nullish(),
  arquivado: z.boolean().optional(),
  /**
   * Mandar junto com os dias novos: põe as compras em aberto na fatura certa. Não mexe em fatura
   * paga nem em compra que a pessoa mudou de fatura.
   */
  recalcularFaturas: z.boolean().default(false),
});

export const cartaoMudado = z.object({ cartao, comprasMovidas: z.int() });

export const faturaDetalhada = z.object({
  hoje: dataTexto,
  cartao,
  fatura: resumoDaFatura,
  compras: z.array(lancamento),
  previstas: z.array(ocorrenciaPrevista),
  pagamentos: z.array(lancamento),
  porCategoria: z.array(z.object({ categoriaId: identificadorOuNulo, total: centavos })),
  anterior: mesTexto,
  proxima: mesTexto,
});

export const pagamentoDeFatura = z.strictObject({
  id: identificador.optional(),
  /** Sem dizer: tudo o que falta. */
  valor: valorPositivo.optional(),
  /** De onde saiu. nulo: já estava paga por fora, não mexe em conta nenhuma. */
  contaId: identificador.nullable(),
  /** Sem dizer: hoje. */
  data: dataTexto.optional(),
});
export const faturaPaga = z.object({ pagamento: lancamento, fatura: resumoDaFatura, repetido: z.boolean() });
