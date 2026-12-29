/** O arquivo não serve. A mensagem já diz o que fazer e vai para a tela. */
export class ArquivoRecusado extends Error {}

/** PDF com senha. `errada` quando a pessoa já digitou uma. */
export class PedeSenha extends Error {
  readonly errada: boolean;
  constructor(errada: boolean) {
    super('Este PDF tem senha.');
    this.errada = errada;
  }
}
