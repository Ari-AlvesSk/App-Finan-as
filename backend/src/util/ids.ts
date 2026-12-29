import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const novoId = (): string => randomUUID();

/**
 * Identificador que sai sempre igual para as mesmas partes. Serve para não duplicar: a parcela 3
 * de uma compra tem o mesmo id em todo reenvio. Não dá para adivinhar sem saber as partes.
 */
export function idDerivado(...partes: (string | number)[]): string {
  const h = createHash('sha256').update(JSON.stringify(partes)).digest();
  h[6] = ((h[6] ?? 0) & 0x0f) | 0x80;
  h[8] = ((h[8] ?? 0) & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

/** Segredo de 256 bits, em texto que cabe num endereço. */
export const novoSegredo = (): string => randomBytes(32).toString('base64url');

export const hashDoSegredo = (segredo: string): string => createHash('sha256').update(segredo).digest('hex');

// Sem 0, O, 1, I e L: ninguém confunde ao copiar do papel.
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Código de recuperação: 20 letras em 5 grupos (quase 100 bits). Ex.: "K7QM-...". */
export function novoCodigoDeRecuperacao(): string {
  const letras: string[] = [];
  while (letras.length < 20) {
    for (const b of randomBytes(32)) {
      // Descarta a sobra para todas as letras terem a mesma chance.
      if (b < 248 && letras.length < 20) letras.push(LETRAS[b % LETRAS.length] as string);
    }
  }
  return letras.join('').replace(/(.{4})(?=.)/g, '$1-');
}

/** Aceita o código com espaço, sem traço e em minúsculas. */
export const limparCodigo = (codigo: string): string => codigo.toUpperCase().replace(/[^A-Z0-9]/g, '');
