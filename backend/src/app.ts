import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import * as z from 'zod';
import { Banco, ehBancoFora } from './banco/conexao.ts';
import type { Config } from './config.ts';
import type { App } from './contexto.ts';
import { mensagemDoZod, rotas } from './contrato/index.ts';
import { clienteOficial } from './ia/cliente.ts';
import { registrarRotas } from './rotas/registrar.ts';
import { tratadores } from './rotas/tratadores.ts';
import { criarEnvioDeEmail } from './servicos/email.ts';
import { ErroDaApi, bancoFora, conflito, ehRepetido } from './util/erros.ts';
import { Limitador } from './util/limitador.ts';
import { criarLog } from './util/log.ts';

// Erro de formulário sai em português. O front faz o mesmo com a cópia dele do contrato.
z.config({ customError: mensagemDoZod });

/** Monta o servidor sem abrir a porta. Nos testes dá para trocar relógio, log, e-mail e IA. */
export async function criarApp(config: Config, trocas: Partial<Omit<App, 'config'>> = {}): Promise<{ servidor: FastifyInstance; app: App }> {
  const { relogioFixo } = config;
  const agora = trocas.agora ?? (relogioFixo ? () => new Date(relogioFixo) : () => new Date());
  const log = trocas.log ?? criarLog();
  const app: App = {
    config,
    agora,
    log,
    banco: trocas.banco ?? new Banco({ uri: config.mongoUri, nome: config.mongoBanco, log, agora }),
    limitador: trocas.limitador ?? new Limitador(() => Date.now()),
    enviarEmail: trocas.enviarEmail !== undefined ? trocas.enviarEmail : config.email ? criarEnvioDeEmail(config.email) : null,
    ia: trocas.ia !== undefined ? trocas.ia : config.ia ? clienteOficial(config.ia.chave) : null,
  };

  const servidor = Fastify({
    logger: false,
    // O balanceador do Render reaproveita conexões por mais tempo que o padrão do Node.
    keepAliveTimeout: 120_000,
    requestTimeout: 60_000,
    routerOptions: { maxParamLength: 200 },
  });

  receberJson(servidor);
  protegerRespostas(servidor, config);
  avisarOrigemDesconhecida(servidor, app);
  await servidor.register(cors, {
    origin: config.origens,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: ['Content-Disposition', 'Retry-After'],
    maxAge: 86_400,
  });
  registrarPedidos(servidor, app);

  servidor.setNotFoundHandler((_, res) => {
    void res.status(404).send(new ErroDaApi(404, 'nao_encontrado', 'Este endereço não existe na API.').paraResposta());
  });
  servidor.setErrorHandler((erro, req, res) => {
    const amigavel = traduzirErro(erro, app, `${req.method} ${req.routeOptions.url ?? '?'}`);
    if (amigavel.tentarEm !== undefined) void res.header('retry-after', String(amigavel.tentarEm));
    // O tipo pode ter ficado de uma resposta que era arquivo.
    void res.removeHeader('content-disposition').status(amigavel.status).type('application/json; charset=utf-8').send(JSON.stringify(amigavel.paraResposta()));
  });

  registrarRotas(servidor, app, tratadores);
  return { servidor, app };
}

/**
 * Só JSON. Corpo vazio vale como "sem corpo", e chaves perigosas (__proto__) são recusadas.
 * O registro automático também aceita texto puro: o app do Android manda o aviso do banco do jeito que
 * ele veio, e uma aspa no meio quebraria o JSON.
 */
function receberJson(servidor: FastifyInstance): void {
  const padrao = servidor.getDefaultJsonParser('error', 'error');
  servidor.removeAllContentTypeParsers();
  servidor.addContentTypeParser('application/json', { parseAs: 'string' }, (req, corpo, pronto) => {
    if (corpo.length === 0) pronto(null, undefined);
    else void padrao(req, corpo as string, pronto);
  });
  servidor.addContentTypeParser('text/plain', { parseAs: 'string' }, (req, corpo, pronto) => {
    if (req.routeOptions.url === rotas.capturar.caminho) pronto(null, { texto: corpo.slice(0, 1000) });
    else pronto(new ErroDaApi(415, 'dados_invalidos', 'A API só recebe JSON.'));
  });
}

function protegerRespostas(servidor: FastifyInstance, config: Config): void {
  servidor.addHook('onRequest', async (_, res) => {
    res.headers({
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'x-frame-options': 'DENY',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
      ...(config.producao ? { 'strict-transport-security': 'max-age=31536000' } : {}),
    });
  });
}

/** Erro mais comum na hora de publicar: o endereço do front não está na lista. Diz isso no log. */
function avisarOrigemDesconhecida(servidor: FastifyInstance, app: App): void {
  const conhecidas = new Set(app.config.origens);
  const avisadas = new Set<string>();
  servidor.addHook('onRequest', async (req) => {
    const { origin } = req.headers;
    if (!origin || conhecidas.has(origin) || avisadas.has(origin) || avisadas.size >= 20) return;
    avisadas.add(origin);
    app.log.warn({ origem: origin.slice(0, 200) }, 'site não liberado tentou usar a API; se for o seu, coloque em CORS_ORIGENS');
  });
}

/** Uma linha por pedido, com o molde da rota no lugar do endereço: ids e segredos não vão para o log. */
function registrarPedidos(servidor: FastifyInstance, app: App): void {
  servidor.addHook('onResponse', async (req, res) => {
    const rota = req.routeOptions.url ?? '(sem rota)';
    if (rota === '/api/saude' && res.statusCode === 200) return;
    app.log.info({ metodo: req.method, rota, status: res.statusCode, ms: Math.round(res.elapsedTime) }, 'pedido');
  });
}

const DO_FASTIFY: Record<string, () => ErroDaApi> = {
  FST_ERR_CTP_BODY_TOO_LARGE: () => new ErroDaApi(413, 'arquivo_grande', 'O arquivo é grande demais.'),
  FST_ERR_CTP_INVALID_MEDIA_TYPE: () => new ErroDaApi(415, 'dados_invalidos', 'A API só recebe JSON.'),
};

/** Transforma qualquer erro em algo que a pessoa entende. Detalhe técnico só vai para o log. */
function traduzirErro(erro: unknown, app: App, rota: string): ErroDaApi {
  if (erro instanceof ErroDaApi) return erro;
  const e = erro as { name?: string; code?: unknown; statusCode?: number; message?: string; stack?: string; hasErrorLabel?: (r: string) => boolean };
  if (ehBancoFora(erro)) {
    app.log.warn({ rota, tipo: e.name }, 'banco não respondeu');
    return bancoFora();
  }
  if (ehRepetido(erro)) return conflito('Isso já foi salvo por outro pedido. Atualize a tela.');
  const conhecido = typeof e.code === 'string' ? DO_FASTIFY[e.code] : undefined;
  if (conhecido) return conhecido();
  if (e.statusCode !== undefined && e.statusCode >= 400 && e.statusCode < 500) return new ErroDaApi(400, 'dados_invalidos', 'Não entendi os dados enviados.');
  if (/space quota/i.test(e.message ?? '')) {
    app.log.error({ rota }, 'o banco de dados está cheio: apague dados antigos ou aumente o plano no Atlas');
    return new ErroDaApi(503, 'banco_fora', 'O banco de dados do site está cheio. Avise quem cuida do site.');
  }
  if (typeof e.hasErrorLabel === 'function' && e.hasErrorLabel('TransientTransactionError')) {
    app.log.warn({ rota, codigo: e.code }, 'muitos pedidos no mesmo dado');
    return new ErroDaApi(503, 'conflito', 'Muita coisa ao mesmo tempo. Tente de novo.', { tentarEm: 1 });
  }
  // A mensagem pode repetir dado da pessoa: em produção vai só o tipo e o caminho no código.
  const caminho = (e.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).map((l) => l.trim());
  app.log.error({ rota, tipo: e.name, codigo: e.code, caminho, ...(app.config.producao ? {} : { motivo: e.message }) }, 'erro inesperado');
  return new ErroDaApi(500, 'erro_interno', 'Algo deu errado do nosso lado. Tente de novo em instantes.');
}
