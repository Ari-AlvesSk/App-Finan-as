import * as z from 'zod';
import { centavos, dataTexto, identificador, identificadorOuNulo, instante, senhaAtual, texto } from './base.ts';

/** Exportar, cópia de segurança, planilha viva e registro automático. */

export const buscaDeExportacao = z.strictObject({
  de: dataTexto.optional(),
  ate: dataTexto.optional(),
  /** csv: arquivo pronto. linhas: JSON para o navegador montar o XLSX. */
  formato: z.enum(['csv', 'linhas']).default('csv'),
});
export const linhasParaPlanilha = z.object({
  nomeDoArquivo: z.string(),
  colunas: z.array(z.object({ titulo: z.string(), tipo: z.enum(['texto', 'data', 'dinheiro']), largura: z.int() })),
  /** Dinheiro em centavos, com sinal. Data como 2026-12-28. */
  linhas: z.array(z.array(z.union([z.string(), z.int(), z.null()]))),
});

export const copiaDosDados = z.looseObject({
  formato: z.literal('controle-de-gastos', 'Este arquivo não é uma cópia feita por este app.'),
  versao: z.literal(1, 'Esta cópia é de uma versão diferente do app.'),
  geradaEm: instante,
});
export const dadosRestaurados = z.object({ lancamentos: z.int(), contas: z.int(), cartoes: z.int(), recorrencias: z.int() });
export const exclusaoDeConta = z.strictObject({ senha: senhaAtual });

export const estadoDaPlanilha = z.object({
  /** O endereço só aparece quando é criado. Perdeu? Crie outro. */
  link: z.object({ criadoEm: instante, usadoEm: instante.nullable() }).nullable(),
});
export const linkDaPlanilha = z.object({
  url: z.string(),
  /** Pronto para colar no Google Planilhas. */
  formula: z.string(),
  criadoEm: instante,
});

export const chaveDeCaptura = z.object({
  id: identificador,
  nome: z.string(),
  /** Últimos caracteres, para reconhecer. */
  final: z.string(),
  criadaEm: instante,
  usadaEm: instante.nullable(),
});
export const listaDeChaves = z.object({ chaves: z.array(chaveDeCaptura) });
export const novaChaveDeCaptura = z.strictObject({ nome: texto(40) });
/** `segredo` só aparece aqui. */
export const chaveCriada = z.object({ chave: chaveDeCaptura, segredo: z.string(), url: z.string() });

/**
 * Registro automático. Vale um dos dois jeitos: `valor` com `estabelecimento`, ou o `texto` da
 * notificação. `valor` vem em reais, como o celular entrega: 24.9, "24,90" ou "R$ 24,90".
 */
export const captura = z
  .object({
    valor: z.union([z.number(), z.string().max(40)]).optional(),
    estabelecimento: z.string().max(200).optional(),
    cartao: z.string().max(80).optional(),
    texto: z.string().max(1000).optional(),
    data: z.string().max(40).optional(),
  })
  .refine((c) => (c.texto !== undefined && c.texto.trim() !== '') || c.valor !== undefined, {
    path: ['valor'],
    message: 'Mande o valor e o lugar, ou o texto da notificação.',
  });
export const capturaFeita = z.object({
  situacao: z.enum(['anotado', 'revisar', 'repetido', 'ignorado']),
  /** Curta, para virar notificação. */
  mensagem: z.string(),
  lancamentoId: identificadorOuNulo,
});
export const testeDeCaptura = z.object({
  mensagem: z.string(),
  entendido: z
    .object({
      valor: centavos,
      descricao: z.string(),
      data: dataTexto,
      contaId: identificadorOuNulo,
      cartaoId: identificadorOuNulo,
      categoriaId: identificadorOuNulo,
      revisar: z.boolean(),
      motivo: z.string().nullable(),
    })
    .nullable(),
});

export const saude = z.object({
  ok: z.literal(true),
  banco: z.enum(['conectado', 'conectando', 'fora']),
  versao: z.string(),
  /** Com o banco fora do ar: o que quem publicou o app precisa conferir. */
  ajuda: z.string().nullable(),
});
