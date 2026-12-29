import dados from '../marca.json';

/** Nome, frase e contato do app. Para trocar, mude só o arquivo marca.json. */
export const marca = {
  nome: dados.nome,
  nomeCurto: dados.nomeCurto,
  frase: dados.frase,
  corDoTema: dados.corDoTema,
  /** E-mail ou endereço de quem cuida do site. null: ninguém informou. */
  contato: dados.contato.trim() === '' ? null : dados.contato.trim(),
};
export const VERSAO = __VERSAO__;
