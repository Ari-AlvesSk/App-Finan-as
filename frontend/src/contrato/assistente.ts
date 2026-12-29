import * as z from 'zod';
import { dataTexto, identificador, identificadorOuNulo, instante, mesTexto, texto, valorPositivo } from './base.ts';
import { chaveDeOcorrencia, escopoDaEdicao, parcelasDoPedido } from './lancamentos.ts';
import { simulacao } from './planejamento.ts';
import { frequencia, regraDoDia } from './recorrencias.ts';

/**
 * O assistente nunca grava sozinho: ele propõe, e a pessoa confirma, edita ou descarta. Editar é
 * mandar `dados` de volta, já mudado, na hora de confirmar.
 */

const conta = identificadorOuNulo;

export const dadosDaProposta = z.discriminatedUnion('tipo', [
  z.strictObject({
    tipo: z.literal('lancamento'),
    natureza: z.enum(['despesa', 'receita']),
    estorno: z.boolean(),
    descricao: texto(80),
    valor: valorPositivo,
    data: dataTexto,
    pago: z.boolean(),
    contaId: conta,
    cartaoId: conta,
    categoriaId: conta,
    parcelas: parcelasDoPedido.nullable(),
    /** Parece o pagamento desta conta fixa que está em aberto. */
    contaFixa: z.strictObject({ id: identificador, ocorrencia: chaveDeOcorrencia, descricao: z.string().max(120) }).nullable(),
  }),
  z.strictObject({
    tipo: z.literal('transferencia'),
    deContaId: conta,
    paraContaId: conta,
    valor: valorPositivo,
    data: dataTexto,
  }),
  z.strictObject({
    tipo: z.literal('recorrencia'),
    natureza: z.enum(['despesa', 'receita']),
    descricao: texto(80),
    valor: valorPositivo,
    valorVariavel: z.boolean(),
    frequencia,
    intervaloMeses: z.int().min(2).max(60).nullable(),
    regra: regraDoDia.nullable(),
    inicio: dataTexto,
    assinatura: z.boolean(),
    contaId: conta,
    cartaoId: conta,
    categoriaId: conta,
  }),
  z.strictObject({
    tipo: z.literal('pagamento_fatura'),
    cartaoId: conta,
    /** Mês do vencimento. nulo: a mais antiga em aberto. */
    faturaRef: mesTexto.nullable(),
    contaId: conta,
    /** nulo: tudo o que falta. */
    valor: valorPositivo.nullable(),
    data: dataTexto,
  }),
  z.strictObject({
    tipo: z.literal('reserva'),
    reservaId: conta,
    movimento: z.enum(['guardar', 'retirar']),
    valor: valorPositivo,
    data: dataTexto,
  }),
  z.strictObject({
    tipo: z.literal('emprestimo'),
    sentido: z.enum(['peguei', 'emprestei']),
    pessoa: texto(60),
    valor: valorPositivo,
    data: dataTexto,
    contaId: conta,
  }),
  z.strictObject({
    tipo: z.literal('pagamento_emprestimo'),
    emprestimoId: identificador,
    valor: valorPositivo,
    data: dataTexto,
    contaId: conta,
  }),
  z.strictObject({
    tipo: z.literal('apagar'),
    lancamentoId: identificador,
    descricao: z.string().max(80),
    valor: valorPositivo,
    data: dataTexto,
    escopo: escopoDaEdicao,
    parcelas: z.int().nullable(),
  }),
]);
export type DadosDaProposta = z.infer<typeof dadosDaProposta>;

export const proposta = z.object({
  id: identificador,
  estado: z.enum(['aberta', 'confirmada', 'descartada']),
  /** "Gasto de R$ 50,00 em Mercado". */
  titulo: z.string(),
  dados: dadosDaProposta,
  /** Falta escolher uma coisa antes de confirmar. */
  pendencia: z
    .object({
      campo: z.enum(['forma', 'conta', 'cartao', 'reserva']),
      pergunta: z.string(),
      opcoes: z.array(z.object({ rotulo: z.string(), contaId: conta, cartaoId: conta, reservaId: conta })),
    })
    .nullable(),
  /** Já existe um lançamento igual: pode ser repetido. */
  parecido: z.object({ id: identificador, descricao: z.string(), valor: z.int(), data: dataTexto }).nullable(),
  /** O que foi criado, depois de confirmar. Quando a proposta é apagar: o id para desfazer. */
  resultadoId: identificadorOuNulo,
});
export type Proposta = z.infer<typeof proposta>;

export const mensagem = z.object({
  id: identificador,
  autor: z.enum(['pessoa', 'assistente']),
  texto: z.string(),
  criadaEm: instante,
  propostas: z.array(proposta),
  simulacao: simulacao.nullable(),
  /** Frases prontas para a pessoa tocar. */
  exemplos: z.array(z.string()),
  /** Nome da foto ou do PDF que foi junto. O arquivo não fica guardado. */
  anexo: z.string().nullable(),
  /** Quem respondeu: as regras do app ou a inteligência artificial. */
  fonte: z.enum(['local', 'ia']),
});
export type Mensagem = z.infer<typeof mensagem>;

export const estadoDaIA = z.object({
  ligada: z.boolean(),
  /** Pedidos que ainda cabem hoje. nulo com a IA desligada. */
  restamHoje: z.int().nullable(),
});

export const TIPOS_DE_ANEXO = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'] as const;
/** Tamanho máximo do arquivo, em bytes, antes do base64. */
export const MAIOR_ANEXO = 5 * 1024 * 1024;

export const novaMensagem = z
  .strictObject({
    id: identificador.optional(),
    texto: z.string().trim().max(1000).default(''),
    anexo: z
      .strictObject({
        nome: texto(120),
        tipo: z.enum(TIPOS_DE_ANEXO),
        dados: z.base64().min(1).max(Math.ceil((MAIOR_ANEXO * 4) / 3) + 4, 'O arquivo passa de 5 MB. Tire uma foto menor.'),
      })
      .optional(),
  })
  .refine((m) => m.texto !== '' || m.anexo !== undefined, { path: ['texto'], message: 'Escreva alguma coisa.' });

export const buscaDeMensagens = z.strictObject({ antesDe: identificador.optional() });
export const conversa = z.object({
  /** Da mais antiga para a mais nova. */
  mensagens: z.array(mensagem),
  temMais: z.boolean(),
  ia: estadoDaIA,
});
export const mensagensNovas = z.object({
  /** A da pessoa e a resposta. */
  mensagens: z.array(mensagem),
  /** Mensagens antigas que mudaram (proposta confirmada pelo texto, por exemplo). */
  atualizadas: z.array(mensagem),
  ia: estadoDaIA,
  /** Por que a IA não respondeu desta vez. */
  avisoDaIA: z.string().nullable(),
});

export const confirmacaoDeProposta = z.strictObject({
  /** Dados editados pela pessoa. Sem isso, vale o que foi proposto. */
  dados: dadosDaProposta.optional(),
});
export const propostaResolvida = z.object({ proposta, mensagem });

export const fraseParaLer = z.strictObject({ texto: z.string().trim().min(1, 'Escreva o que você gastou.').max(300) });
export const fraseLida = z.object({
  propostas: z.array(proposta),
  /** O que falta ou o que não deu para entender. */
  mensagem: z.string().nullable(),
});
