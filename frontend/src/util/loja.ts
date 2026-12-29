import { useSyncExternalStore } from 'react';

/** Um valor compartilhado entre telas, com aviso quando muda. */
export interface Loja<T> {
  ler(): T;
  mudar(novo: T | ((atual: T) => T)): void;
  ouvir(fazer: () => void): () => void;
}

export function criarLoja<T>(inicial: T): Loja<T> {
  let valor = inicial;
  const ouvintes = new Set<() => void>();
  return {
    ler: () => valor,
    mudar(novo) {
      const proximo = typeof novo === 'function' ? (novo as (atual: T) => T)(valor) : novo;
      if (Object.is(proximo, valor)) return;
      valor = proximo;
      for (const f of [...ouvintes]) f();
    },
    ouvir(fazer) {
      ouvintes.add(fazer);
      return () => void ouvintes.delete(fazer);
    },
  };
}

export const useLoja = <T>(loja: Loja<T>): T => useSyncExternalStore(loja.ouvir, loja.ler, loja.ler);
