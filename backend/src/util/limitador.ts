import { muitasTentativas } from './erros.ts';

/**
 * Freio de tentativas em memória. O servidor é um só (plano grátis), então não precisa de banco.
 * Cada chave tem um balde que enche aos poucos: `maximo` tentativas em `janela` segundos.
 */
export interface RegraDeLimite {
  maximo: number;
  janela: number;
}

interface Balde {
  usadas: number;
  em: number;
}

const MAXIMO_DE_CHAVES = 20_000;

export class Limitador {
  readonly #baldes = new Map<string, Balde>();
  readonly #agora: () => number;

  constructor(agora: () => number) {
    this.#agora = agora;
  }

  #balde(chave: string, regra: RegraDeLimite): Balde {
    const agora = this.#agora();
    const b = this.#baldes.get(chave);
    if (!b) return { usadas: 0, em: agora };
    const devolvidas = ((agora - b.em) / 1000) * (regra.maximo / regra.janela);
    return { usadas: Math.max(0, b.usadas - Math.max(0, devolvidas)), em: agora };
  }

  /** Conta uma tentativa. Passou do limite: erro 429 com o tempo de espera. */
  gastar(chave: string, regra: RegraDeLimite, quantidade = 1): void {
    const b = this.#balde(chave, regra);
    if (b.usadas + quantidade > regra.maximo) {
      const espera = Math.ceil(((b.usadas + quantidade - regra.maximo) * regra.janela) / regra.maximo);
      throw muitasTentativas(espera);
    }
    b.usadas += quantidade;
    this.#guardar(chave, b);
  }

  /** Só olha se ainda pode, sem contar. */
  conferir(chave: string, regra: RegraDeLimite): void {
    const b = this.#balde(chave, regra);
    if (b.usadas + 1 > regra.maximo) throw muitasTentativas(Math.ceil(((b.usadas + 1 - regra.maximo) * regra.janela) / regra.maximo));
  }

  /** Desfaz um `gastar`, quando a tentativa deu certo. */
  devolver(chave: string, regra: RegraDeLimite, quantidade = 1): void {
    const b = this.#balde(chave, regra);
    b.usadas = Math.max(0, b.usadas - quantidade);
    this.#guardar(chave, b);
  }

  /** Acertou a senha: zera. */
  limpar(chave: string): void {
    this.#baldes.delete(chave);
  }

  #guardar(chave: string, b: Balde): void {
    this.#baldes.delete(chave);
    this.#baldes.set(chave, b);
    // Chaves demais (ataque com muitos endereços): esquece as mais antigas.
    if (this.#baldes.size > MAXIMO_DE_CHAVES) {
      for (const antiga of this.#baldes.keys()) {
        this.#baldes.delete(antiga);
        if (this.#baldes.size <= MAXIMO_DE_CHAVES * 0.9) break;
      }
    }
  }
}
