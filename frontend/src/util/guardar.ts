/**
 * Guardar coisas no aparelho. Se o navegador não deixar (modo privado, armazenamento cheio), o app
 * continua funcionando com o que está na memória.
 *
 * Todas as chaves começam com "gastos.": o endereço do site pode ser dividido com outras páginas.
 */
const memoria = new Map<string, string>();

function caixa(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function ler(chave: string): string | null {
  try {
    const guardado = caixa()?.getItem(chave);
    if (guardado != null) return guardado;
  } catch {
    // Sem acesso: vale o que está na memória.
  }
  return memoria.get(chave) ?? null;
}

/** Devolve false quando não coube no aparelho (fica só na memória). */
export function guardar(chave: string, valor: string): boolean {
  try {
    const c = caixa();
    if (c) {
      c.setItem(chave, valor);
      memoria.delete(chave);
      return true;
    }
  } catch {
    // Cheio ou bloqueado.
  }
  memoria.set(chave, valor);
  return false;
}

export function apagar(chave: string): void {
  memoria.delete(chave);
  try {
    caixa()?.removeItem(chave);
  } catch {
    // Sem acesso: não havia nada guardado.
  }
}

/** Todas as chaves guardadas que começam com este texto. */
export function chavesCom(prefixo: string): string[] {
  const achadas = new Set([...memoria.keys()].filter((c) => c.startsWith(prefixo)));
  try {
    const c = caixa();
    for (let i = 0; c && i < c.length; i++) {
      const chave = c.key(i);
      if (chave?.startsWith(prefixo)) achadas.add(chave);
    }
  } catch {
    // Sem acesso.
  }
  return [...achadas];
}

export function lerJson<T>(chave: string): T | null {
  const texto = ler(chave);
  if (texto === null) return null;
  try {
    return JSON.parse(texto) as T;
  } catch {
    return null;
  }
}
