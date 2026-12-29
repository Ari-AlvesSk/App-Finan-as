import { type ClientSession, type Db, MongoClient } from 'mongodb';
import { ErroDeConfiguracao } from '../config.ts';
import { bancoFora } from '../util/erros.ts';
import { Acessos } from './acessos.ts';
import { type DadosDaPessoa, dadosDaPessoa } from './escopo.ts';
import { prepararBanco } from './esquema.ts';

export interface LogDoBanco {
  info(dados: object, mensagem: string): void;
  warn(dados: object, mensagem: string): void;
}

/** O que está disponível dentro de uma transação. Usar só isto lá dentro, uma operação por vez. */
export interface DentroDaTransacao {
  dados(usuarioId: string): DadosDaPessoa;
  acessos: Acessos;
  /** Só para apagar tudo de uma pessoa. */
  sessao: ClientSession;
  db: Db;
}

const ESPERA_DA_PARTIDA = 10_000;

/**
 * Conexão com o MongoDB. A API abre a porta sem esperar por ela: enquanto o banco não responde, as
 * rotas que precisam dele devolvem 503 com uma mensagem calma.
 */
export class Banco {
  readonly #cliente: MongoClient;
  readonly #nome: string;
  readonly #log: LogDoBanco;
  readonly #agora: () => Date;
  #pronto = false;
  #comServidor = false;
  #fechado = false;
  #tentando: Promise<void> | null = null;
  #esperarAte = 0;
  #ajuda: string | null = null;

  constructor(opcoes: { uri: string; nome: string; log: LogDoBanco; agora: () => Date }) {
    this.#cliente = criarCliente(opcoes.uri);
    this.#nome = opcoes.nome;
    this.#log = opcoes.log;
    this.#agora = opcoes.agora;
    this.#cliente.on('topologyDescriptionChanged', (e) => {
      const tipo = String(e.newDescription.type);
      this.#comServidor = tipo === 'ReplicaSetWithPrimary' || tipo === 'Single' || tipo === 'Sharded' || tipo === 'LoadBalanced';
    });
  }

  get estado(): 'conectado' | 'conectando' | 'fora' {
    if (!this.#pronto) return this.#ajuda === null ? 'conectando' : 'fora';
    return this.#comServidor ? 'conectado' : 'fora';
  }

  /** O que conferir quando ele não conecta. Sem nenhum dado do endereço. */
  get ajuda(): string | null {
    if (this.estado !== 'fora') return null;
    return this.#ajuda ?? AJUDA.acesso;
  }

  /** Conecta e prepara as coleções. Se falhar, tenta de novo sozinha até conseguir. */
  conectar(): Promise<void> {
    if (!this.#tentando) {
      this.#esperarAte = performance.now() + ESPERA_DA_PARTIDA;
      this.#tentando = this.#insistir();
    }
    return this.#tentando;
  }

  /**
   * Logo depois de ligar, o banco leva um ou dois segundos para responder: quem chega nessa hora
   * espera um pouco em vez de levar um erro. Se ele demorar demais, o erro vem na hora.
   */
  async esperar(): Promise<void> {
    const resta = this.#esperarAte - performance.now();
    if (this.#pronto || !this.#tentando || resta <= 0) return;
    let relogio: NodeJS.Timeout | undefined;
    await Promise.race([this.#tentando, new Promise<void>((ok) => (relogio = setTimeout(ok, resta)))]);
    clearTimeout(relogio);
  }

  async #insistir(): Promise<void> {
    for (let tentativa = 1; !this.#fechado; tentativa++) {
      try {
        const inicio = performance.now();
        await this.#cliente.connect();
        await prepararBanco(this.#cliente.db(this.#nome), this.#agora());
        this.#pronto = true;
        this.#ajuda = null;
        this.#log.info({ ms: Math.round(performance.now() - inicio) }, 'banco conectado');
        return;
      } catch (erro) {
        if (this.#fechado) return;
        const espera = Math.min(30_000, 1000 * 2 ** Math.min(tentativa, 5));
        this.#ajuda = ajudaPara(erro);
        this.#log.warn({ tentativa, proximaEmMs: espera, motivo: motivoSemSegredo(erro), ajuda: this.#ajuda }, 'banco fora, tentando de novo');
        await new Promise<void>((ok) => setTimeout(ok, espera).unref());
      }
    }
  }

  get db(): Db {
    if (!this.#pronto) throw bancoFora();
    return this.#cliente.db(this.#nome);
  }

  get acessos(): Acessos {
    return new Acessos(this.db);
  }

  dados(usuarioId: string): DadosDaPessoa {
    return dadosDaPessoa(this.db, usuarioId);
  }

  /**
   * Tudo ou nada. Em conflito com outra gravação ao mesmo tempo, o MongoDB repete a função inteira:
   * por isso ela não pode mexer em nada fora do banco.
   */
  async transacao<R>(tarefa: (t: DentroDaTransacao) => Promise<R>): Promise<R> {
    const db = this.db;
    return this.#cliente.withSession((sessao) =>
      sessao.withTransaction(
        () =>
          tarefa({
            dados: (usuarioId) => dadosDaPessoa(db, usuarioId, sessao),
            acessos: new Acessos(db, sessao),
            sessao,
            db,
          }),
        { readConcern: { level: 'snapshot' }, writeConcern: { w: 'majority' }, maxCommitTimeMS: 10_000 },
      ),
    );
  }

  async fechar(): Promise<void> {
    this.#fechado = true;
    await this.#cliente.close();
  }
}

/** Ainda não conecta: só confere se o endereço está bem escrito. */
function criarCliente(uri: string): MongoClient {
  try {
    return new MongoClient(uri, {
      appName: 'controle-de-gastos',
      maxPoolSize: 5,
      serverSelectionTimeoutMS: 6000,
      connectTimeoutMS: 8000,
      socketTimeoutMS: 30_000,
      retryReads: true,
      retryWrites: true,
    });
  } catch {
    // O erro original pode citar pedaços do endereço, que tem a senha.
    throw new ErroDeConfiguracao('O endereço em MONGODB_URI está escrito de um jeito que o MongoDB não entende. Copie de novo, inteiro, em Connect > Drivers, no Atlas.');
  }
}

/** Mensagem do erro sem endereço, usuário ou senha do banco. */
export function motivoSemSegredo(erro: unknown): string {
  const e = erro as { name?: string; codeName?: string; message?: string };
  const texto = (e.message ?? '').replace(/mongodb(?:\+srv)?:\/\/\S+/g, 'mongodb://...').slice(0, 300);
  return `${e.codeName ?? e.name ?? 'erro'}: ${texto}`;
}

const AJUDA = {
  senha: 'O MongoDB recusou o usuário ou a senha. Confira os dois em Database & Network Access, no Atlas, e o valor de MONGODB_URI, no Render.',
  endereco: 'O endereço em MONGODB_URI não existe. Copie de novo em Connect > Drivers, no Atlas, e veja se o banco não está pausado.',
  acesso: 'O MongoDB não respondeu. No Atlas, veja se o banco não está pausado e se o servidor está liberado em Database & Network Access > IP Access List.',
} as const;

/** Traduz o erro do banco para quem está publicando o app. */
export function ajudaPara(erro: unknown): string {
  const texto = (erro as { message?: string } | null)?.message ?? '';
  if (/\bauth|not allowed to do action/i.test(texto)) return AJUDA.senha;
  if (/ENOTFOUND|ENODATA|querySrv/i.test(texto)) return AJUDA.endereco;
  return AJUDA.acesso;
}

/** Falha de rede ou banco fora do ar. O resto é erro nosso. */
export function ehBancoFora(erro: unknown): boolean {
  const nome = (erro as { name?: string } | null)?.name ?? '';
  return /^Mongo(?:Network|ServerSelection|NotConnected|TopologyClosed|ServerClosed|PoolCleared|WaitQueueTimeout|OperationTimeout|ConnectionPool|ClientClosed)/.test(nome);
}
