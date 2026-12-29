import * as z from 'zod';

/**
 * Contrato da API: o que o front manda e o que recebe. Esta pasta é copiada para o front, por isso
 * só pode importar o zod e ela mesma. Dinheiro é sempre um número inteiro em centavos.
 */

export const MAIOR_VALOR = 99_999_999_999;
export const MAXIMO_DE_PARCELAS = 360;

function dataExiste(texto: string): boolean {
  const [ano = 0, mes = 0, dia = 0] = texto.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  return ano >= 1970 && ano <= 2200 && d.getUTCMonth() === mes - 1 && d.getUTCDate() === dia;
}

/** Dia no formato 2026-12-28. */
export const dataTexto = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Escolha uma data.')
  .refine((t) => !/^\d{4}-\d{2}-\d{2}$/.test(t) || dataExiste(t), 'Essa data não existe.');
/** Mês no formato 2026-12. */
export const mesTexto = z.string().regex(/^(?:19[7-9]\d|2[01]\d\d)-(?:0[1-9]|1[0-2])$/, 'Escolha um mês.');
/** Instante no formato ISO, em UTC. */
export const instante = z.iso.datetime();

export const identificador = z.uuid('Identificador inválido.').toLowerCase();
export const identificadorOuNulo = identificador.nullable();

/** Dinheiro que a API devolve. Uma soma pode passar do maior valor de uma anotação só. */
export const centavos = z.int();
/** Saldo ou linha de extrato que chega de fora: pode ser negativo e tem o mesmo teto dos outros valores. */
export const valorComSinal = z.int().min(-MAIOR_VALOR, 'Valor alto demais.').max(MAIOR_VALOR, 'Valor alto demais.');
export const valorPositivo = z.int('Escreva um valor.').min(1, 'O valor precisa ser maior que zero.').max(MAIOR_VALOR, 'Valor alto demais.');
export const valorOuZero = z.int('Escreva um valor.').min(0, 'O valor não pode ser negativo.').max(MAIOR_VALOR, 'Valor alto demais.');

/** Uma linha de texto: sem espaços sobrando e sem caracteres invisíveis. */
export const texto = (maximo: number, minimo = 1) =>
  z
    .string()
    .overwrite((t) => t.normalize('NFC').replace(/[\s\u0000-\u001f\u007f\u200b-\u200f\u2028\u2029\ufeff]+/g, ' ').trim())
    .min(minimo)
    .max(maximo);
/** Texto livre, com quebra de linha. Vazio vira nulo. */
export const observacao = z
  .string()
  .overwrite((t) => t.normalize('NFC').replace(/[^\S\n]+/g, ' ').replace(/[\u0000-\u0009\u000b-\u001f\u007f\u200b-\u200f\ufeff]/g, '').trim())
  .max(500)
  .nullish();

export const email = z
  .string()
  .overwrite((t) => t.trim())
  .max(254)
  .pipe(z.email('Confira o e-mail. Ele tem este formato: nome@site.com'));
export const senhaNova = z.string().min(8, 'Use pelo menos 8 letras ou números.').max(200);
/** Senha que já existe: não reclama do tamanho, só confere se está certa. */
export const senhaAtual = z.string().min(1, 'Digite a sua senha.').max(200);

/** Parâmetro de endereço que liga uma opção: `?x=sim`. */
export const simOuNao = z.enum(['sim', 'nao']);
export const limiteDaPagina = z.coerce.number().int().min(1).max(100);

export const tudoCerto = z.object({ ok: z.literal(true) });

// ---------------------------------------------------------------------------
// Erros
// ---------------------------------------------------------------------------

export const CODIGOS_DE_ERRO = [
  'dados_invalidos',
  'nao_entrou',
  'login_invalido',
  'senha_errada',
  'codigo_invalido',
  'email_em_uso',
  'cadastro_fechado',
  'nao_encontrado',
  'conflito',
  'precisa_mover',
  'em_uso',
  'saldo_insuficiente',
  'recurso_desligado',
  'muitas_tentativas',
  'arquivo_grande',
  'banco_fora',
  'erro_interno',
] as const;
export const codigoDeErro = z.enum(CODIGOS_DE_ERRO);
export type CodigoDeErro = z.infer<typeof codigoDeErro>;

/** Todo erro da API tem esta forma. `mensagem` pode ser mostrada na tela. */
export const respostaDeErro = z.object({
  erro: z.object({
    codigo: codigoDeErro,
    mensagem: z.string(),
    /** Erro de cada campo do formulário. A chave é o caminho: "valor", "parcelas.quantidade". */
    campos: z.record(z.string(), z.string()).optional(),
  }),
});
export type RespostaDeErro = z.infer<typeof respostaDeErro>;

/** Mensagens do zod em português simples. Usar com `z.config({ customError: mensagemDoZod })`. */
export function mensagemDoZod(problema: {
  code?: string;
  input?: unknown;
  origin?: string;
  minimum?: number | bigint;
  maximum?: number | bigint;
  format?: string;
  keys?: string[];
}): string {
  const letras = (n: unknown) => (Number(n) === 1 ? '1 letra' : `${String(n)} letras`);
  if (problema.input === undefined || problema.input === null) return 'Preencha este campo.';
  switch (problema.code) {
    case 'too_small':
      if (problema.origin === 'string') {
        return Number(problema.minimum) <= 1 ? 'Preencha este campo.' : `Escreva pelo menos ${letras(problema.minimum)}.`;
      }
      if (problema.origin === 'array') return Number(problema.minimum) <= 1 ? 'Escolha pelo menos um item.' : `Escolha pelo menos ${String(problema.minimum)} itens.`;
      return `O menor valor é ${String(problema.minimum)}.`;
    case 'too_big':
      if (problema.origin === 'string') return `Use no máximo ${letras(problema.maximum)}.`;
      if (problema.origin === 'array') return `São no máximo ${String(problema.maximum)} itens por vez.`;
      return `O maior valor é ${String(problema.maximum)}.`;
    case 'invalid_format':
      return problema.format === 'email' ? 'Confira o e-mail.' : 'Confira este campo.';
    case 'invalid_value':
    case 'invalid_union':
      return 'Escolha uma das opções.';
    case 'unrecognized_keys':
      return `Campo desconhecido: ${(problema.keys ?? []).slice(0, 3).join(', ')}.`;
    default:
      return 'Confira este campo.';
  }
}

// ---------------------------------------------------------------------------
// Opções de aparência que a pessoa escolhe
// ---------------------------------------------------------------------------

/** Nomes de cor. O tom de cada uma (claro e escuro) mora nos tokens do front. */
export const CORES = [
  'cinza', 'vermelho', 'laranja', 'ambar', 'amarelo', 'lima', 'verde', 'esmeralda', 'turquesa', 'azul', 'anil', 'violeta', 'rosa', 'marrom',
] as const;
export const cor = z.enum(CORES);
export type Cor = z.infer<typeof cor>;

/** Ícones de categoria e reserva (nomes do conjunto Lucide). */
export const ICONES = [
  'shopping-cart', 'carrot', 'beef', 'croissant', 'utensils', 'motorbike', 'coffee', 'beer', 'house', 'key-round', 'building',
  'lightbulb', 'droplets', 'flame', 'wifi', 'hammer', 'car', 'fuel', 'car-taxi-front', 'bus', 'parking-meter', 'wrench',
  'heart-pulse', 'pill', 'stethoscope', 'shield-plus', 'dumbbell', 'repeat', 'shopping-bag', 'shirt', 'smartphone', 'sparkles',
  'party-popper', 'clapperboard', 'gamepad-2', 'plane', 'graduation-cap', 'school', 'book-open', 'baby', 'paw-print', 'gift',
  'landmark', 'receipt', 'umbrella', 'hand-coins', 'trending-up', 'circle-ellipsis', 'wallet', 'briefcase', 'store', 'badge-dollar-sign',
  'percent', 'undo-2', 'piggy-bank', 'target', 'camera', 'eighth-notes', 'palette', 'scissors', 'church', 'trees', 'tv', 'laptop', 'sofa',
  'bed', 'star', 'circle-dollar-sign', 'banknote', 'credit-card', 'badge-check', 'circle-plus', 'ellipsis', 'ticket',
] as const;
export const icone = z.enum(ICONES);
export type Icone = z.infer<typeof icone>;
