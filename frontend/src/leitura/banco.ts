import { INSTITUICOES } from '../contrato/index.ts';
import { simplificar } from '../util/texto.ts';

/** Número de cada banco no sistema brasileiro, que vem nos arquivos OFX. */
const NUMEROS: Record<number, string> = {
  1: 'bb', 4: 'bnb', 33: 'santander', 41: 'banrisul', 77: 'inter', 102: 'xp', 104: 'caixa', 208: 'btg', 212: 'original', 237: 'bradesco', 260: 'nubank', 290: 'pagbank',
  318: 'bmg', 323: 'mercadopago', 335: 'digio', 336: 'c6', 341: 'itau', 380: 'picpay', 422: 'safra', 536: 'neon', 623: 'pan', 748: 'sicredi', 756: 'sicoob',
};

export const bancoPeloNumero = (codigo: string): string | null => (/^\d{1,4}$/.test(codigo) ? (NUMEROS[Number(codigo)] ?? null) : null);

/** Banco citado no nome do arquivo ou no cabeçalho dele. Ganha o que aparece primeiro. */
export function bancoPeloTexto(texto: string): string | null {
  const t = ` ${simplificar(texto).replace(/[^a-z0-9]+/g, ' ')} `;
  let achado: { chave: string; em: number } | null = null;
  for (const i of INSTITUICOES) {
    for (const apelido of i.apelidos) {
      // "caixa", "neon" e "next" também são palavras comuns: só valem com "banco" na frente.
      const em = i.ambigua && !apelido.includes(' ') ? t.search(new RegExp(` banco (?:do )?${apelido} `)) : t.indexOf(` ${apelido} `);
      if (em >= 0 && (achado === null || em < achado.em)) achado = { chave: i.chave, em };
    }
  }
  return achado?.chave ?? null;
}
