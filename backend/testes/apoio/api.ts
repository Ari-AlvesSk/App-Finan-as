import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { inject } from 'vitest';
import { criarApp } from '../../src/app.ts';
import { type Config, lerConfig } from '../../src/config.ts';
import type { App, Log } from '../../src/contexto.ts';
import { Cliente } from '../../src/dev/cliente.ts';
import type { ClienteDeIA } from '../../src/ia/cliente.ts';
import type { Email } from '../../src/servicos/email.ts';
import { Limitador } from '../../src/util/limitador.ts';

export { Cliente };

/** Meio-dia de 28/12/2026 em São Paulo, uma segunda-feira. */
export const AGORA = '2026-12-28T15:00:00Z';
export const SENHA = 'senha-de-teste-1';

interface Opcoes {
  agora?: string;
  /** Liga o freio de tentativas de verdade. Por padrão os testes não têm limite. */
  comLimites?: boolean;
  ia?: ClienteDeIA;
  config?: Partial<Config>;
}

class SemLimites extends Limitador {
  override gastar(): void {}
  override conferir(): void {}
}

export interface Gente extends Cliente {
  email: string;
  codigoRecuperacao: string;
  contaId: string;
  /** Id da categoria pelo nome. */
  cat(nome: string): string;
}

export interface Api {
  servidor: FastifyInstance;
  app: App;
  /** Cliente que não entrou. */
  visitante: Cliente;
  emails: Email[];
  log: { nivel: 'info' | 'warn' | 'error'; dados: object; mensagem: string }[];
  /** Muda o relógio do servidor. */
  em(instante: string): void;
  avancar(ms: number): void;
  /** Cria uma conta nova e já entra. Vem com a conta padrão que o cadastro cria. */
  gente(nome?: string, fuso?: string): Promise<Gente>;
  fechar(): Promise<void>;
}

export async function abrirApi(opcoes: Opcoes = {}): Promise<Api> {
  let agora = new Date(opcoes.agora ?? AGORA);
  const emails: Email[] = [];
  const log: Api['log'] = [];
  const registrar = (nivel: 'info' | 'warn' | 'error') => (dados: object, mensagem: string) => void log.push({ nivel, dados, mensagem });
  const escrever: Log = { info: registrar('info'), warn: registrar('warn'), error: registrar('error') };
  const relogio = () => new Date(agora);
  const config: Config = {
    ...lerConfig({ MONGODB_URI: inject('mongoUri'), MONGODB_BANCO: `t_${randomUUID().slice(0, 8)}`, URL_DO_APP: 'https://exemplo.github.io/app' }),
    // Senha barata: o custo de verdade é conferido num teste só.
    custoDaSenha: { N: 2 ** 10, r: 8, p: 1 },
    ...opcoes.config,
  };
  const { ia } = opcoes;
  const { servidor, app } = await criarApp(config, {
    agora: relogio,
    log: escrever,
    limitador: opcoes.comLimites ? new Limitador(() => agora.getTime()) : new SemLimites(() => 0),
    enviarEmail: async (e) => void emails.push(e),
    ia: ia ? async () => ia : null,
  });
  await app.banco.conectar();

  return {
    servidor,
    app,
    visitante: new Cliente(servidor),
    emails,
    log,
    em: (instante) => {
      agora = new Date(instante);
    },
    avancar: (ms) => {
      agora = new Date(agora.getTime() + ms);
    },
    gente: async (nome = 'Ana', fuso = 'America/Sao_Paulo') => {
      const email = `${nome.toLowerCase().replace(/\W/g, '')}-${randomUUID().slice(0, 8)}@exemplo.com`;
      const visitante = new Cliente(servidor);
      const { token, codigoRecuperacao, pessoa } = await visitante.certo('cadastrar', { corpo: { nome, email, senha: SENHA, fuso } });
      const pessoaDeTeste = new Cliente(servidor, token);
      const { categorias } = await pessoaDeTeste.certo('listarCategorias');
      return Object.assign(pessoaDeTeste, {
        email,
        codigoRecuperacao,
        contaId: pessoa.contaPadraoId ?? '',
        cat: (procurada: string) => {
          const achada = categorias.find((c) => c.nome === procurada);
          if (!achada) throw new Error(`não existe a categoria ${procurada}`);
          return achada.id;
        },
      });
    },
    fechar: async () => {
      await app.banco.db.dropDatabase();
      await servidor.close();
      await app.banco.fechar();
    },
  };
}
