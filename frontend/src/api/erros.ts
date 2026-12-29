import type { CodigoDeErro } from '../contrato/index.ts';
import { ErroDaPeca } from '../util/peca.ts';

/** O servidor respondeu e recusou. A mensagem pode ir para a tela do jeito que veio. */
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: CodigoDeErro;
  /** Erro de cada campo do formulário. */
  readonly campos: Record<string, string>;
  /** Segundos até poder tentar de novo. */
  readonly tentarEm: number | null;

  constructor(status: number, codigo: CodigoDeErro, mensagem: string, campos: Record<string, string> = {}, tentarEm: number | null = null) {
    super(mensagem);
    this.name = 'ErroDaApi';
    this.status = status;
    this.codigo = codigo;
    this.campos = campos;
    this.tentarEm = tentarEm;
  }
}

/** O pedido nem chegou ao servidor, ou ele não respondeu. */
export class ErroDeConexao extends Error {
  readonly motivo: 'sem_internet' | 'servidor';

  constructor(motivo: 'sem_internet' | 'servidor') {
    super(motivo === 'sem_internet' ? 'Você está sem internet. Confira a conexão e tente de novo.' : 'O servidor não respondeu. Tente de novo em instantes.');
    this.name = 'ErroDeConexao';
    this.motivo = motivo;
  }
}

/** Texto para mostrar de qualquer erro. Nunca mostra detalhe técnico. */
export function mensagemDoErro(erro: unknown): string {
  if (erro instanceof ErroDaApi || erro instanceof ErroDeConexao || erro instanceof ErroDaPeca) return erro.message;
  return 'Algo deu errado. Tente de novo.';
}

/** Vale a pena tentar de novo sozinho: o problema é passageiro, não dos dados. */
export function ehPassageiro(erro: unknown): boolean {
  return erro instanceof ErroDeConexao || (erro instanceof ErroDaApi && erro.status >= 502 && erro.status <= 504);
}
