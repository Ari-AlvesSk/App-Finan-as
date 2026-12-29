import * as z from 'zod';
import {
  MAXIMO_DE_PARCELAS,
  centavos,
  dataTexto,
  identificador,
  identificadorOuNulo,
  instante,
  limiteDaPagina,
  mesTexto,
  observacao,
  simOuNao,
  texto,
  valorPositivo,
} from './base.ts';

export const tipoDeLancamento = z.enum(['despesa', 'receita', 'transferencia', 'pagamento_fatura', 'emprestimo', 'ajuste']);
export const sentido = z.enum(['entrada', 'saida']);
/** Compra no cartão fica "na_fatura": quem é paga é a fatura. */
export const situacaoDoLancamento = z.enum(['pago', 'pendente', 'na_fatura']);
export const origemDoLancamento = z.enum(['manual', 'assistente', 'recorrencia', 'importacao', 'captura', 'sistema']);
export const escopoDaEdicao = z.enum(['esta', 'proximas', 'todas']);

export const lancamento = z.object({
  id: identificador,
  tipo: tipoDeLancamento,
  /** Despesa com sentido "entrada" é estorno. */
  sentido,
  descricao: z.string(),
  valor: z.int().positive(),
  data: dataTexto,
  situacao: situacaoDoLancamento,
  contaId: identificadorOuNulo,
  /** Só na transferência: para onde foi. */
  contaDestinoId: identificadorOuNulo,
  cartaoId: identificadorOuNulo,
  /** Mês em que vence a fatura desta compra. */
  faturaRef: mesTexto.nullable(),
  categoriaId: identificadorOuNulo,
  observacao: z.string().nullable(),
  origem: origemDoLancamento,
  parcela: z
    .object({ grupoId: identificador, numero: z.int(), total: z.int(), dataDaCompra: dataTexto })
    .nullable(),
  recorrencia: z.object({ id: identificador, ocorrencia: z.string() }).nullable(),
  emprestimoId: identificadorOuNulo,
  importacaoId: identificadorOuNulo,
  /** Veio de um registro automático e alguma coisa ficou em dúvida. */
  revisar: z.boolean(),
  motivoRevisar: z.string().nullable(),
  criadoEm: instante,
});
export type Lancamento = z.infer<typeof lancamento>;

/** Conta fixa ou renda que ainda não foi confirmada. Não está no banco: é calculada. */
export const ocorrenciaPrevista = z.object({
  recorrenciaId: identificador,
  /** "2026-12" nas mensais, "2026-12-28" nas semanais. */
  ocorrencia: z.string(),
  tipo: z.enum(['despesa', 'receita']),
  descricao: z.string(),
  /** nulo: a conta varia e ninguém disse o valor. */
  valor: z.int().nullable(),
  /** O valor é só uma estimativa. */
  estimado: z.boolean(),
  data: dataTexto,
  atrasada: z.boolean(),
  contaId: identificadorOuNulo,
  cartaoId: identificadorOuNulo,
  categoriaId: identificadorOuNulo,
  assinatura: z.boolean(),
});
export type OcorrenciaPrevista = z.infer<typeof ocorrenciaPrevista>;

export const chaveDeOcorrencia = z.string().regex(/^\d{4}-\d{2}(?:-\d{2})?$/, 'Identificador inválido.');

export const parcelasDoPedido = z.strictObject({
  quantidade: z.int().min(2, 'São pelo menos 2 parcelas.').max(MAXIMO_DE_PARCELAS, 'São no máximo 360 parcelas.'),
  /** Compra que já está em andamento: registra desta parcela em diante. */
  aPartirDa: z.int().min(1).max(MAXIMO_DE_PARCELAS).default(1),
});

export const novoLancamento = z
  .strictObject({
    /** Mandar sempre: repetir o envio com o mesmo id não duplica. */
    id: identificador.optional(),
    tipo: z.enum(['despesa', 'receita']),
    /** Dinheiro que voltou de uma compra. */
    estorno: z.boolean().default(false),
    descricao: texto(80),
    /** Valor da compra inteira, mesmo parcelada. */
    valor: valorPositivo,
    data: dataTexto,
    /** Sem dizer: pago se a data já chegou. No cartão não se usa. */
    pago: z.boolean().optional(),
    /** Conta ou cartão, um só. Sem nenhum dos dois, vai para a conta padrão. */
    contaId: identificador.nullish(),
    cartaoId: identificador.nullish(),
    /** Sem dizer, o servidor sugere. */
    categoriaId: identificador.nullish(),
    observacao,
    parcelas: parcelasDoPedido.nullish(),
    /** Coloca a compra em outra fatura (mês do vencimento). */
    faturaRef: mesTexto.nullish(),
    /** Este gasto é o pagamento de uma conta fixa. */
    recorrencia: z.strictObject({ id: identificador, ocorrencia: chaveDeOcorrencia }).nullish(),
  })
  .refine((l) => !(l.contaId && l.cartaoId), { path: ['cartaoId'], message: 'Escolha a conta ou o cartão, não os dois.' })
  .refine((l) => !(l.tipo === 'receita' && l.cartaoId), { path: ['cartaoId'], message: 'Entrada vai para uma conta. Se a loja devolveu dinheiro no cartão, use estorno.' })
  .refine((l) => !(l.tipo === 'receita' && l.estorno), { path: ['estorno'], message: 'Estorno só vale para gasto.' })
  .refine((l) => !(l.parcelas && (l.estorno || l.tipo === 'receita')), { path: ['parcelas'], message: 'Só gasto pode ser parcelado.' })
  .refine((l) => !(l.parcelas && l.recorrencia), { path: ['parcelas'], message: 'Conta fixa não é parcelada.' })
  .refine((l) => !l.parcelas || l.parcelas.aPartirDa <= l.parcelas.quantidade, { path: ['parcelas', 'aPartirDa'], message: 'A parcela inicial passa do total.' });
export type NovoLancamento = z.input<typeof novoLancamento>;

/** A categoria foi corrigida: o app aprendeu e oferece arrumar os antigos. */
export const aprendizado = z.object({
  estabelecimento: z.string(),
  categoriaId: identificador,
  /** Quantos lançamentos antigos iguais estão em outra categoria. */
  antigos: z.int(),
});

export const lancamentosGravados = z.object({
  lancamentos: z.array(lancamento),
  /** Este id já tinha sido gravado antes. Nada foi duplicado. */
  repetido: z.boolean(),
  aprendizado: aprendizado.nullable(),
});

export const mudancaDeLancamento = z.strictObject({
  descricao: texto(80).optional(),
  /** Valor deste lançamento (da parcela, se for parcelado). */
  valor: valorPositivo.optional(),
  data: dataTexto.optional(),
  /**
   * Marcar como pago sem mandar a data: vale a data que estava anotada, ou hoje se ela ainda não
   * chegou ou é mais antiga que o saldo informado da conta.
   */
  pago: z.boolean().optional(),
  contaId: identificador.optional(),
  cartaoId: identificador.optional(),
  contaDestinoId: identificador.optional(),
  categoriaId: identificador.optional(),
  observacao,
  faturaRef: mesTexto.optional(),
  /** Marca como conferido. */
  revisar: z.literal(false).optional(),
  /** Em compra parcelada: só esta, esta e as próximas, ou todas. */
  escopo: escopoDaEdicao.default('esta'),
});

export const buscaDeEscopo = z.strictObject({ escopo: escopoDaEdicao.default('esta') });

export const apagados = z.object({
  quantidade: z.int(),
  /** Usar em `desfazerLancamentos`. Vale por 1 dia. */
  desfazerId: identificador.nullable(),
});

export const pedidoDeDesfazer = z.strictObject({ desfazerId: identificador });

export const filtroDeLancamentos = z.strictObject({
  mes: mesTexto.optional(),
  de: dataTexto.optional(),
  ate: dataTexto.optional(),
  busca: z.string().trim().max(80).optional(),
  tipo: tipoDeLancamento.optional(),
  /** Id da categoria (soma as filhas) ou "sem". */
  categoriaId: z.union([identificador, z.literal('sem')]).optional(),
  contaId: identificador.optional(),
  cartaoId: identificador.optional(),
  situacao: z.enum(['pago', 'pendente', 'na_fatura', 'atrasado']).optional(),
  revisar: simOuNao.optional(),
  limite: limiteDaPagina.default(50),
  cursor: z.string().max(200).optional(),
});

export const paginaDeLancamentos = z.object({
  itens: z.array(lancamento),
  proximoCursor: z.string().nullable(),
  /**
   * Contas fixas e rendas do mês ainda não confirmadas, da mais antiga para a mais nova. Só na
   * primeira página de um mês, com filtro de no máximo tipo, conta, cartão, categoria e busca.
   */
  previstas: z.array(ocorrenciaPrevista),
  /** Soma de tudo o que o filtro achou (não só desta página). Só na primeira página. */
  resumo: z.object({ quantidade: z.int(), entradas: centavos, saidas: centavos }).nullable(),
});

export const detalheDoLancamento = z.object({
  lancamento,
  /** Todas as parcelas da mesma compra, em ordem. Vazio se não é parcelado. */
  parcelas: z.array(lancamento),
});

export const pedidoEmLote = z.strictObject({
  ids: z.array(identificador).min(1).max(200),
  acao: z.discriminatedUnion('tipo', [
    z.strictObject({ tipo: z.literal('apagar') }),
    /** Marca como pago, com a mesma regra de data de `mudarLancamento`. */
    z.strictObject({ tipo: z.literal('pagar') }),
    z.strictObject({ tipo: z.literal('categorizar'), categoriaId: identificador }),
    z.strictObject({ tipo: z.literal('conferir') }),
  ]),
});
export const loteFeito = z.object({ alterados: z.int(), desfazerId: identificador.nullable() });

export const buscaDeSugestao = z.strictObject({ descricao: z.string().trim().min(1).max(80), tipo: z.enum(['despesa', 'receita']).default('despesa') });
export const sugestaoDeLancamento = z.object({
  categoriaId: identificadorOuNulo,
  origem: z.enum(['regra', 'dicionario', 'outros']).nullable(),
  /** Onde a pessoa costuma pagar este lugar. */
  contaId: identificadorOuNulo,
  cartaoId: identificadorOuNulo,
  /** Descrições parecidas já usadas, da mais recente para a mais antiga. */
  parecidos: z.array(z.object({ descricao: z.string(), valor: z.int(), data: dataTexto, categoriaId: identificadorOuNulo })),
});

export const novaTransferencia = z
  .strictObject({
    id: identificador.optional(),
    deContaId: identificador,
    paraContaId: identificador,
    valor: valorPositivo,
    data: dataTexto,
    descricao: texto(80).optional(),
    observacao,
  })
  .refine((t) => t.deContaId !== t.paraContaId, { path: ['paraContaId'], message: 'Escolha duas contas diferentes.' });
