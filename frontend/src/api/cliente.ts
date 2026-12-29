import { type BuscaDaRota, type CorpoDaRota, type DefinicaoDeRota, type NomeDaRota, type ParametrosDaRota, type RespostaDaRota, type RespostaDeErro, rotas } from '../contrato/index.ts';
import { ErroDaApi, ErroDeConexao } from './erros.ts';
import { acordar, enderecoDaApi, estadoDoServidor } from './servidor.ts';
import { fecharSessao, sessaoAtual } from './sessao.ts';

/** O que cada rota pede, tirado do contrato: faltou um campo, o TypeScript reclama. */
export type EntradaDaRota<N extends NomeDaRota> = (undefined extends ParametrosDaRota<N> ? { parametros?: undefined } : { parametros: ParametrosDaRota<N> }) &
  (undefined extends BuscaDaRota<N> ? { busca?: undefined } : { busca?: BuscaDaRota<N> }) &
  (undefined extends CorpoDaRota<N> ? { corpo?: undefined } : { corpo: CorpoDaRota<N> });

interface EntradaSolta {
  parametros?: Record<string, string>;
  busca?: Record<string, string | number | undefined>;
  corpo?: unknown;
}
export interface OpcoesDoPedido {
  sinal?: AbortSignal | undefined;
  /** Desiste depois deste tempo, em milissegundos. */
  limite?: number;
}

/** Monta o endereço de uma rota: troca `:id` e acrescenta a busca. */
export function montarCaminho(def: DefinicaoDeRota, entrada: EntradaSolta): string {
  const caminho = def.caminho.replace(/:(\w+)/g, (_, nome: string) => encodeURIComponent(entrada.parametros?.[nome] ?? ''));
  const busca = new URLSearchParams();
  for (const [nome, valor] of Object.entries(entrada.busca ?? {})) if (valor !== undefined && valor !== '') busca.set(nome, String(valor));
  const texto = busca.toString();
  return texto ? `${caminho}?${texto}` : caminho;
}

/** Faz um pedido à API. Erro do servidor vira `ErroDaApi`; falta de resposta vira `ErroDeConexao`. */
export async function pedir<N extends NomeDaRota>(nome: N, entrada: EntradaDaRota<N>, opcoes: OpcoesDoPedido = {}): Promise<RespostaDaRota<N>> {
  const def: DefinicaoDeRota = rotas[nome];
  const solta = entrada as EntradaSolta;
  const sessao = def.acesso === 'pessoa' ? sessaoAtual() : null;
  if (def.acesso === 'pessoa' && !sessao) throw new ErroDaApi(401, 'nao_entrou', 'Entre de novo para continuar.');

  const sinais = [opcoes.sinal, AbortSignal.timeout(opcoes.limite ?? 90_000)].filter((s) => s !== undefined);
  let resposta: Response;
  let texto: string;
  try {
    const base = await enderecoDaApi();
    if (!base) throw new Error('sem endereço');
    resposta = await fetch(`${base}${montarCaminho(def, solta)}`, {
      method: def.metodo,
      cache: 'no-store',
      credentials: 'omit',
      headers: {
        ...(sessao ? { authorization: `Bearer ${sessao.token}` } : {}),
        ...(solta.corpo === undefined ? {} : { 'content-type': 'application/json' }),
      },
      ...(solta.corpo === undefined ? {} : { body: JSON.stringify(solta.corpo) }),
      signal: AbortSignal.any(sinais),
    });
    texto = await resposta.text();
  } catch (erro) {
    // Quem pediu desistiu (saiu da tela): não é problema de conexão.
    if (opcoes.sinal?.aborted) throw erro;
    void acordar();
    throw new ErroDeConexao(navigator.onLine ? 'servidor' : 'sem_internet');
  }

  const ehJson = (resposta.headers.get('content-type') ?? '').includes('json');
  if (resposta.ok) return (ehJson ? JSON.parse(texto) : texto) as RespostaDaRota<N>;
  throw traduzirErro(resposta, ehJson ? texto : null, sessao?.token ?? null);
}

function traduzirErro(resposta: Response, json: string | null, token: string | null): Error {
  let erro: RespostaDeErro['erro'] | undefined;
  try {
    erro = json === null ? undefined : (JSON.parse(json) as RespostaDeErro).erro;
  } catch {
    // Resposta cortada no meio.
  }
  if (!erro?.codigo) {
    // Sem o formato da API: quem respondeu foi a hospedagem, com o servidor dormindo ou reiniciando.
    if (resposta.status >= 500 || resposta.status === 429) {
      void acordar();
      return new ErroDeConexao('servidor');
    }
    return new ErroDaApi(resposta.status, 'erro_interno', 'Não entendi a resposta do servidor. Tente de novo.');
  }
  // A sessão acabou (ou foi encerrada em outro aparelho): só vale se ainda é a mesma.
  if (resposta.status === 401 && erro.codigo === 'nao_entrou' && token !== null && sessaoAtual()?.token === token) fecharSessao();
  if (erro.codigo === 'banco_fora' && estadoDoServidor().fase === 'no_ar') void acordar();
  const espera = Number(resposta.headers.get('retry-after'));
  return new ErroDaApi(resposta.status, erro.codigo, erro.mensagem, erro.campos, Number.isFinite(espera) && espera > 0 ? espera : null);
}
