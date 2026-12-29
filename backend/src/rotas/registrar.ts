import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type * as z from 'zod';
import type { App, Contexto } from '../contexto.ts';
import {
  type BuscaRecebida,
  type CorpoRecebido,
  type DefinicaoDeRota,
  type NomeDaRota,
  type ParametrosRecebidos,
  type RespostaEnviada,
  rotas,
} from '../contrato/index.ts';
import { ehBancoFora } from '../banco/conexao.ts';
import { contextoDaChave, contextoDaSessao } from '../servicos/autenticacao.ts';
import { garantirAutomaticas } from '../servicos/automaticas.ts';
import { ErroDaApi } from '../util/erros.ts';
import { criarFila } from '../util/fila.ts';
import { ipDoPedido } from '../util/ip.ts';

export interface Pedido<N extends NomeDaRota> {
  app: App;
  corpo: CorpoRecebido<N>;
  busca: BuscaRecebida<N>;
  parametros: ParametrosRecebidos<N>;
  ip: string;
  /** Nome do navegador, para a lista de aparelhos. */
  navegador: string;
  /** Endereço público desta API, para montar links. */
  urlDaApi: string;
  /** Para respostas que são arquivo. */
  resposta: { cabecalho(nome: string, valor: string): void };
}
type ContextoDaRota<N extends NomeDaRota> = (typeof rotas)[N]['acesso'] extends 'publico' ? null : Contexto;
export type Tratador<N extends NomeDaRota> = (c: ContextoDaRota<N>, pedido: Pedido<N>) => Promise<RespostaEnviada<N>>;
/** Um tratador para cada rota do contrato. Faltou um, o TypeScript reclama. */
export type Tratadores = { [N in NomeDaRota]: Tratador<N> };

const CORPO_PADRAO = 256 * 1024;

/** Respondem mesmo com o banco fora do ar. */
const SEM_BANCO = new Set<NomeDaRota>(['saude', 'configuracaoPublica']);

/** Rotas que não mostram nem mexem em dinheiro: não precisam das contas do dia em dia. */
const SEM_AUTOMATICAS = new Set<NomeDaRota>([
  'sair', 'eu', 'listarSessoes', 'encerrarSessao', 'encerrarOutrasSessoes', 'trocarSenha', 'gerarCodigoDeRecuperacao', 'mudarPerfil', 'mudarEmail',
  'excluirConta', 'primeirosPassos', 'restaurarDados', 'conversa', 'apagarConversa', 'estadoDaPlanilha', 'criarPlanilha', 'apagarPlanilha', 'listarChaves',
  'criarChave', 'apagarChave',
]);

/**
 * Leem ou gravam de uma vez tudo o que a pessoa tem: uns 40 MB para quem anotou 6.000 vezes. Uma por vez,
 * senão meia dúzia de cópias e planilhas pedidas juntas acaba com a memória e derruba o servidor.
 */
const PESADAS = new Set<NomeDaRota>(['baixarDados', 'restaurarDados', 'exportar', 'lerPlanilha', 'analisarArquivo', 'importar']);
const umaPorVez = criarFila(1);

export function registrarRotas(servidor: FastifyInstance, app: App, tratadores: Tratadores): void {
  for (const nome of Object.keys(rotas) as NomeDaRota[]) registrar(servidor, app, nome, tratadores[nome] as unknown as Tratador<NomeDaRota>);
}

function registrar(servidor: FastifyInstance, app: App, nome: NomeDaRota, tratar: Tratador<NomeDaRota>): void {
  const def: DefinicaoDeRota = rotas[nome];
  servidor.route({
    method: def.metodo,
    url: def.caminho,
    bodyLimit: def.corpoMaximo ?? CORPO_PADRAO,
    // Quem é a pessoa vem antes de ler o corpo: sem login, nem gasta memória com ele.
    onRequest: async (req) => {
      const ip = ipDoPedido(req.headers, req.socket.remoteAddress, app.config.atrasDoRender);
      app.limitador.gastar(`ip:${ip}`, { maximo: 600, janela: 60 });
      if (!SEM_BANCO.has(nome)) await app.banco.esperar();
      req.dadosDoPedido = {
        ip,
        contexto:
          def.acesso === 'pessoa'
            ? await contextoDaSessao(app, tokenDoCabecalho(req))
            : def.acesso === 'chave'
              ? await contextoDaChave(app, chaveDoCabecalho(req), ip)
              : null,
      };
    },
    handler: async (req, res) => {
      const atender = async () => {
        const { ip, contexto } = req.dadosDoPedido;
        const campos: Record<string, string> = {};
        const parametros = conferir(def.parametros, req.params, campos, true);
        const busca = conferir(def.busca, req.query, campos, false);
        const corpo = conferir(def.corpo, req.body ?? {}, campos, false);
        const [primeira] = Object.values(campos);
        if (primeira !== undefined) throw new ErroDaApi(400, 'dados_invalidos', primeira, { campos });

        if (contexto && !SEM_AUTOMATICAS.has(nome)) await lancarAsDoDia(contexto);
        return tratar(contexto as never, {
          app,
          corpo: corpo as never,
          busca: busca as never,
          parametros: parametros as never,
          ip,
          navegador: String(req.headers['user-agent'] ?? ''),
          urlDaApi: app.config.urlDaApi ?? `${req.protocol}://${req.host}`,
          resposta: { cabecalho: (n, v) => void res.header(n, v) },
        });
      };
      const valor = await (PESADAS.has(nome) ? umaPorVez(atender) : atender());
      return enviar(app, nome, def, valor, res);
    },
  });
}

/** Se as contas automáticas falharem, a tela abre mesmo assim. Só o banco fora do ar interrompe. */
async function lancarAsDoDia(c: Contexto): Promise<void> {
  try {
    await garantirAutomaticas(c);
  } catch (erro) {
    if (ehBancoFora(erro) || erro instanceof ErroDaApi) throw erro;
    c.app.log.error({ tipo: (erro as Error).name, codigo: (erro as { code?: unknown }).code }, 'não lancei as contas automáticas de hoje');
  }
}

function enviar(app: App, nome: string, def: DefinicaoDeRota, valor: unknown, res: FastifyReply): unknown {
  if (app.config.conferirRespostas) {
    const conferida = def.resposta.safeParse(valor);
    if (!conferida.success) {
      const onde = conferida.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`);
      throw new Error(`a resposta de ${nome} não segue o contrato (${onde.join('; ')})`);
    }
  }
  if (typeof valor === 'string') return res.send(valor);
  return res.type('application/json; charset=utf-8').send(JSON.stringify(valor));
}

/** Confere com o contrato e junta os erros de cada campo, já em português. */
function conferir(esquema: z.ZodType | undefined, valor: unknown, campos: Record<string, string>, ehEndereco: boolean): unknown {
  if (!esquema) return undefined;
  const lido = esquema.safeParse(valor);
  if (lido.success) return lido.data;
  // Id torto no endereço é o mesmo que não existir.
  if (ehEndereco) throw new ErroDaApi(404, 'nao_encontrado', 'Não achei o que você procura. Pode ter sido apagado em outro aparelho.');
  for (const problema of lido.error.issues) campos[problema.path.join('.') || 'geral'] ??= problema.message;
  return undefined;
}

function tokenDoCabecalho(req: FastifyRequest): string | null {
  return /^Bearer ([A-Za-z0-9_-]{43})$/.exec(req.headers.authorization ?? '')?.[1] ?? null;
}

/** Atalhos do iPhone e apps de automação põem a chave onde for mais fácil. */
function chaveDoCabecalho(req: FastifyRequest): string | null {
  const solta = req.headers['x-chave'];
  const texto = typeof solta === 'string' ? solta : (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  return /^cap_[A-Za-z0-9_-]{43}$/.exec(texto.trim())?.[0] ?? null;
}

declare module 'fastify' {
  interface FastifyRequest {
    dadosDoPedido: { ip: string; contexto: Contexto | null };
  }
}
