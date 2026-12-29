import type { Banco } from './banco/conexao.ts';
import type { UsuarioDoc } from './banco/documentos.ts';
import type { DadosDaPessoa } from './banco/escopo.ts';
import type { Config } from './config.ts';
import type { Data } from './dominio/datas.ts';
import type { ClienteDeIA } from './ia/cliente.ts';
import type { EnviarEmail } from './servicos/email.ts';
import type { Limitador } from './util/limitador.ts';

export interface Log {
  info(dados: object, mensagem: string): void;
  warn(dados: object, mensagem: string): void;
  error(dados: object, mensagem: string): void;
}

/** O que existe uma vez só no servidor. Nos testes, cada peça pode ser trocada. */
export interface App {
  config: Config;
  banco: Banco;
  /** O único relógio do servidor. */
  agora: () => Date;
  log: Log;
  limitador: Limitador;
  enviarEmail: EnviarEmail | null;
  /** nulo quando não há chave: aí só o motor local responde. */
  ia: (() => Promise<ClienteDeIA>) | null;
}

/** Um pedido de alguém que já entrou. */
export interface Contexto {
  app: App;
  pessoa: UsuarioDoc;
  /** nulo quando o pedido veio pela chave de captura ou pelo link da planilha. */
  sessaoId: string | null;
  agora: Date;
  /** Que dia é hoje para esta pessoa. */
  hoje: Data;
  d: DadosDaPessoa;
}
