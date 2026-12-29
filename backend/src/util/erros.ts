import type { CodigoDeErro, RespostaDeErro } from '../contrato/index.ts';

/** Erro que a pessoa pode ver. A mensagem vai para a tela do jeito que está aqui. */
export class ErroDaApi extends Error {
  readonly status: number;
  readonly codigo: CodigoDeErro;
  readonly campos: Record<string, string> | undefined;
  /** Segundos até poder tentar de novo. */
  readonly tentarEm: number | undefined;

  constructor(status: number, codigo: CodigoDeErro, mensagem: string, extras: { campos?: Record<string, string>; tentarEm?: number } = {}) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
    this.campos = extras.campos;
    this.tentarEm = extras.tentarEm;
  }

  paraResposta(): RespostaDeErro {
    return { erro: { codigo: this.codigo, mensagem: this.message, ...(this.campos ? { campos: this.campos } : {}) } };
  }
}

/** Recurso que não existe ou é de outra pessoa: a resposta é a mesma. */
export const naoEncontrado = (oQue = 'Isso'): ErroDaApi =>
  new ErroDaApi(404, 'nao_encontrado', `${oQue} não foi encontrado. Pode ter sido apagado em outro aparelho.`);

export const naoEncontrada = (oQue: string): ErroDaApi =>
  new ErroDaApi(404, 'nao_encontrado', `${oQue} não foi encontrada. Pode ter sido apagada em outro aparelho.`);

/** Um ou mais campos do formulário com problema. */
export function invalido(campos: Record<string, string>, mensagem?: string): ErroDaApi {
  const [primeira = 'Confira os dados.'] = Object.values(campos);
  return new ErroDaApi(400, 'dados_invalidos', mensagem ?? primeira, { campos });
}

export const conflito = (mensagem: string): ErroDaApi => new ErroDaApi(409, 'conflito', mensagem);

export const muitasTentativas = (segundos: number): ErroDaApi => {
  const minutos = Math.ceil(segundos / 60);
  const espera = segundos < 60 ? 'menos de 1 minuto' : minutos === 1 ? '1 minuto' : `${minutos} minutos`;
  return new ErroDaApi(429, 'muitas_tentativas', `Foram muitas tentativas seguidas. Espere ${espera} e tente de novo.`, { tentarEm: segundos });
};

export const bancoFora = (): ErroDaApi =>
  new ErroDaApi(503, 'banco_fora', 'Não consegui falar com o banco de dados agora. Seus dados estão guardados. Tente de novo em instantes.', { tentarEm: 5 });

/** Erro de chave repetida do MongoDB. */
export const ehRepetido = (erro: unknown): boolean => (erro as { code?: number } | null)?.code === 11000;
