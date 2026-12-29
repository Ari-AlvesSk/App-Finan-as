import { semAcento } from '../texto.ts';

/**
 * "Folha" é a frase da pessoa em duas versões do mesmo tamanho: a original (com acento e maiúscula)
 * e a simples (sem acento, minúscula). Cada leitor acha o que entende na versão simples e risca o
 * trecho. O que sobra sem riscar é a descrição, recortada da versão original.
 */
export class Folha {
  readonly original: string;
  /** Texto simples completo. Nunca muda. */
  readonly simples: string;
  /** Texto simples com os trechos já entendidos trocados por espaços. */
  resto: string;

  constructor(texto: string) {
    this.original = texto.normalize('NFC').replace(/[\u00a0\t\r\n]/g, ' ');
    // Letra a letra, para as duas versões terem sempre o mesmo tamanho.
    this.simples = Array.from({ length: this.original.length }, (_, i) => {
      const letra = this.original.charAt(i);
      const simples = semAcento(letra).toLowerCase();
      return simples.length === 1 ? simples : letra;
    }).join('');
    this.resto = this.simples;
  }

  riscar(inicio: number, fim: number): void {
    this.resto = this.resto.slice(0, inicio) + ' '.repeat(Math.max(0, fim - inicio)) + this.resto.slice(fim);
  }

  /** Acha no que ainda não foi riscado e risca. */
  tirar(regex: RegExp): RegExpExecArray | null {
    const m = regex.exec(this.resto);
    if (m) this.riscar(m.index, m.index + m[0].length);
    return m;
  }

  /** Pedaço da frase como uma folha nova. */
  recortar(inicio: number, fim: number): Folha {
    const pedaco = new Folha(this.original.slice(inicio, fim));
    pedaco.resto = this.resto.slice(inicio, fim);
    return pedaco;
  }
}
