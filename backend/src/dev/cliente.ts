import type { FastifyInstance } from 'fastify';
import {
  type BuscaDaRota,
  type CodigoDeErro,
  type CorpoDaRota,
  type DefinicaoDeRota,
  type NomeDaRota,
  type ParametrosDaRota,
  type RespostaDaRota,
  rotas,
} from '../contrato/index.ts';

export interface Resposta {
  status: number;
  // Quem usa o corpo solto confere cada campo.
  // biome-ignore lint/suspicious/noExplicitAny: corpo de erro ou de rota conferida à mão
  corpo: any;
  cabecalhos: Record<string, string | string[] | number | undefined>;
}
interface EntradaSolta {
  parametros?: Record<string, string>;
  busca?: Record<string, string | number | undefined>;
  corpo?: unknown;
}
type Sem<T> = undefined extends T ? { [K in never]: never } : unknown;
type EntradaCerta<N extends NomeDaRota> = (ParametrosDaRota<N> extends undefined ? Sem<undefined> : { parametros: ParametrosDaRota<N> }) &
  (BuscaDaRota<N> extends undefined ? Sem<undefined> : { busca?: BuscaDaRota<N> }) &
  (CorpoDaRota<N> extends undefined ? Sem<undefined> : { corpo: CorpoDaRota<N> });

/** Quem usa a API nos testes e na semente: monta o pedido a partir do contrato, como o front faz. */
export class Cliente {
  readonly servidor: FastifyInstance;
  token: string | null;
  cabecalhos: Record<string, string> = {};

  constructor(servidor: FastifyInstance, token: string | null = null) {
    this.servidor = servidor;
    this.token = token;
  }

  async pedir(nome: NomeDaRota, entrada: EntradaSolta = {}): Promise<Resposta> {
    const def: DefinicaoDeRota = rotas[nome];
    const url = def.caminho.replace(/:(\w+)/g, (_, p: string) => encodeURIComponent(entrada.parametros?.[p] ?? ''));
    const query = Object.fromEntries(Object.entries(entrada.busca ?? {}).flatMap(([k, v]) => (v === undefined ? [] : [[k, String(v)]])));
    const r = await this.servidor.inject({
      method: def.metodo,
      url,
      query,
      headers: { ...(this.token ? { authorization: `Bearer ${this.token}` } : {}), ...this.cabecalhos },
      ...(entrada.corpo === undefined ? {} : { payload: entrada.corpo as object }),
    });
    const ehJson = String(r.headers['content-type']).startsWith('application/json');
    return { status: r.statusCode, corpo: ehJson ? r.json() : r.payload, cabecalhos: r.headers };
  }

  /** Espera que dê certo e devolve a resposta com o tipo do contrato. */
  async certo<N extends NomeDaRota>(nome: N, entrada?: EntradaCerta<N>): Promise<RespostaDaRota<N>> {
    const r = await this.pedir(nome, entrada as EntradaSolta | undefined);
    if (r.status !== 200) throw new Error(`${nome} respondeu ${r.status}: ${JSON.stringify(r.corpo)}`);
    return r.corpo as RespostaDaRota<N>;
  }

  /** Espera um erro com este código e devolve o que veio nele. */
  async erro(nome: NomeDaRota, status: number, codigo: CodigoDeErro, entrada: EntradaSolta = {}): Promise<{ mensagem: string; campos?: Record<string, string> }> {
    const r = await this.pedir(nome, entrada);
    if (r.status !== status || r.corpo?.erro?.codigo !== codigo) {
      throw new Error(`${nome}: esperava ${status} ${codigo}, veio ${r.status} ${JSON.stringify(r.corpo).slice(0, 600)}`);
    }
    return r.corpo.erro;
  }
}
