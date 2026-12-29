import * as z from 'zod';
import { centavos, dataTexto, identificador, identificadorOuNulo, instante, mesTexto, texto, valorComSinal, valorPositivo } from './base.ts';
import { chaveDeOcorrencia } from './lancamentos.ts';

/** O arquivo é lido no navegador. Para cá só vêm as linhas. */

export const MAXIMO_DE_LINHAS = 2000;
export const formatoDoArquivo = z.enum(['csv', 'ofx', 'xlsx', 'pdf']);

export const destinoDaImportacao = z
  .strictObject({
    contaId: identificador.optional(),
    cartaoId: identificador.optional(),
    /** Fatura inteira num mês só. Sem dizer, cada compra vai para a fatura da data dela. */
    faturaRef: mesTexto.optional(),
  })
  .refine((d) => (d.contaId === undefined) !== (d.cartaoId === undefined), { path: ['contaId'], message: 'Escolha a conta ou o cartão deste arquivo.' });

export const linhaDoArquivo = z.strictObject({
  data: dataTexto,
  descricao: texto(200),
  /** Negativo sai (gasto), positivo entra. */
  valor: valorComSinal.refine((v) => v !== 0, 'Linha com valor zero.'),
  /** Código do banco para a transação (FITID no OFX, Identificador no CSV). */
  identificador: z.string().trim().max(120).nullish(),
});

export const pedidoDeAnalise = z.strictObject({
  destino: destinoDaImportacao,
  linhas: z.array(linhaDoArquivo).min(1, 'Não achei nenhuma linha neste arquivo.').max(MAXIMO_DE_LINHAS, 'São no máximo 2.000 linhas por vez. Divida o arquivo.'),
});

export const linhaAnalisada = z.object({
  indice: z.int(),
  data: dataTexto,
  descricao: z.string(),
  /** Como veio do banco. */
  original: z.string(),
  valor: z.int().positive(),
  tipo: z.enum(['despesa', 'receita', 'pagamento_fatura']),
  estorno: z.boolean(),
  categoriaId: identificadorOuNulo,
  /** Já marcada para importar? Repetida e movimento interno vêm desmarcados. */
  marcada: z.boolean(),
  repetida: z.object({ certeza: z.boolean(), descricao: z.string(), data: dataTexto }).nullable(),
  contaFixa: z.object({ id: identificador, ocorrencia: z.string(), descricao: z.string(), valorEsperado: z.int().nullable() }).nullable(),
  /** Em "pagamento de fatura": qual cartão e qual fatura parece ser. */
  fatura: z.object({ cartaoId: identificador, ref: mesTexto }).nullable(),
  faturaRef: mesTexto.nullable(),
  /** Mais antiga que o saldo inicial da conta: aparece nas análises, mas não mexe no saldo. */
  antesDoSaldo: z.boolean(),
  /** Por que veio desmarcada ou merece atenção. */
  aviso: z.string().nullable(),
});
export const analiseDoArquivo = z.object({
  linhas: z.array(linhaAnalisada),
  resumo: z.object({ total: z.int(), marcadas: z.int(), repetidas: z.int(), antesDoSaldo: z.int() }),
});

export const novaImportacao = z.strictObject({
  /** Mandar sempre: repetir o envio não importa duas vezes. */
  id: identificador,
  nomeDoArquivo: texto(120),
  formato: formatoDoArquivo,
  destino: destinoDaImportacao,
  linhas: z
    .array(
      z.strictObject({
        data: dataTexto,
        descricao: texto(80),
        /** O texto do banco, para reconhecer este lugar da próxima vez. */
        original: z.string().trim().max(200).nullish(),
        valor: valorPositivo,
        tipo: z.enum(['despesa', 'receita', 'pagamento_fatura']),
        estorno: z.boolean().default(false),
        categoriaId: identificador.nullish(),
        identificador: z.string().trim().max(120).nullish(),
        contaFixa: z.strictObject({ id: identificador, ocorrencia: chaveDeOcorrencia }).nullish(),
        fatura: z.strictObject({ cartaoId: identificador, ref: mesTexto }).nullish(),
        faturaRef: mesTexto.nullish(),
      }),
    )
    .min(1, 'Escolha pelo menos uma linha.')
    .max(MAXIMO_DE_LINHAS, 'São no máximo 2.000 linhas por vez. Divida o arquivo.'),
});

export const importacao = z.object({
  id: identificador,
  nomeDoArquivo: z.string(),
  formato: formatoDoArquivo,
  contaId: identificadorOuNulo,
  cartaoId: identificadorOuNulo,
  quantidade: z.int(),
  entradas: centavos,
  saidas: centavos,
  de: dataTexto,
  ate: dataTexto,
  criadaEm: instante,
  desfeitaEm: instante.nullable(),
});
export const importacaoFeita = z.object({ importacao, repetida: z.boolean() });
export const listaDeImportacoes = z.object({ importacoes: z.array(importacao) });
export const importacaoDesfeita = z.object({ apagados: z.int() });
