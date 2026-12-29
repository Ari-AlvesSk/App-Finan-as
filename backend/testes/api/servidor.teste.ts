import Fastify from 'fastify';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { criarApp } from '../../src/app.ts';
import { type Config, lerConfig } from '../../src/config.ts';
import { rotas } from '../../src/contrato/index.ts';
import { registrarRotas } from '../../src/rotas/registrar.ts';
import { tratadores } from '../../src/rotas/tratadores.ts';
import { Limitador } from '../../src/util/limitador.ts';
import { semLog } from '../../src/util/log.ts';
import { type Api, SENHA, abrirApi } from '../apoio/api.ts';

let api: Api;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());
const pedir = (method: 'GET' | 'POST' | 'OPTIONS', url: string, extra: { headers?: Record<string, string>; payload?: string } = {}) => api.servidor.inject({ method, url, ...extra });
const json = { 'content-type': 'application/json' };

describe('site de outro endereço (CORS)', () => {
  const SITE = 'https://exemplo.github.io';
  it('o front liberado usa a API; os outros não, e o log diz como liberar', async () => {
    const certo = await pedir('GET', '/api/saude', { headers: { origin: SITE } });
    expect(certo.headers['access-control-allow-origin']).toBe(SITE);
    expect(certo.headers['access-control-expose-headers']).toContain('Content-Disposition');

    const antes = await pedir('OPTIONS', '/api/lancamentos', { headers: { origin: SITE, 'access-control-request-method': 'PATCH', 'access-control-request-headers': 'authorization,content-type' } });
    expect(antes.statusCode).toBe(204);
    expect(antes.headers['access-control-allow-methods']).toContain('PATCH');
    expect(antes.headers['access-control-max-age']).toBe('86400');

    for (let i = 0; i < 2; i += 1) {
      const outro = await pedir('GET', '/api/saude', { headers: { origin: 'https://intruso.example' } });
      expect(outro.headers['access-control-allow-origin']).toBeUndefined();
    }
    const avisos = api.log.filter((l) => l.mensagem.includes('CORS_ORIGENS'));
    expect(avisos).toEqual([{ nivel: 'warn', dados: { origem: 'https://intruso.example' }, mensagem: expect.any(String) }]);
  });
});

describe('pedidos tortos', () => {
  const erro = async (r: ReturnType<typeof pedir>) => {
    const { statusCode, headers, body } = await r;
    expect(headers['content-type']).toBe('application/json; charset=utf-8');
    expect(headers).toMatchObject({ 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY' });
    const { erro: e } = JSON.parse(body) as { erro: { codigo: string; mensagem: string } };
    expect(e.mensagem.length).toBeGreaterThan(5);
    return [statusCode, e.codigo];
  };

  it('sempre respondem com o mesmo formato de erro', async () => {
    const entrar = '/api/auth/entrar';
    expect(await erro(pedir('GET', '/api/nao-existe'))).toEqual([404, 'nao_encontrado']);
    expect(await erro(pedir('GET', '/'))).toEqual([404, 'nao_encontrado']);
    expect(await erro(pedir('POST', entrar, { headers: json, payload: '{"email":' }))).toEqual([400, 'dados_invalidos']);
    expect(await erro(pedir('POST', entrar, { headers: json, payload: '' }))).toEqual([400, 'dados_invalidos']);
    expect(await erro(pedir('POST', entrar, { headers: json, payload: '[1,2]' }))).toEqual([400, 'dados_invalidos']);
    expect(await erro(pedir('POST', entrar, { headers: json, payload: '{"__proto__":{"admin":true},"email":"a@b.co","senha":"x"}' }))).toEqual([400, 'dados_invalidos']);
    expect(await erro(pedir('POST', entrar, { headers: { 'content-type': 'application/x-www-form-urlencoded' }, payload: 'email=a' }))).toEqual([415, 'dados_invalidos']);
    expect(await erro(pedir('POST', entrar, { headers: json, payload: JSON.stringify({ email: 'a'.repeat(300_000), senha: 'x' }) }))).toEqual([413, 'arquivo_grande']);
  });

  it('operador do banco no lugar de texto não passa em lugar nenhum', async () => {
    const ana = await api.gente();
    const operador = { $gt: '' };
    await api.visitante.erro('entrar', 400, 'dados_invalidos', { corpo: { email: operador, senha: operador } });
    await api.visitante.erro('entrar', 400, 'dados_invalidos', { corpo: { email: ana.email, senha: operador } });
    await api.visitante.erro('recuperarComCodigo', 400, 'dados_invalidos', { corpo: { email: ana.email, codigo: operador, novaSenha: SENHA } });
    await api.visitante.erro('redefinirSenha', 400, 'dados_invalidos', { corpo: { token: operador, novaSenha: SENHA } });
    await ana.erro('criarLancamento', 400, 'dados_invalidos', { corpo: { tipo: 'despesa', descricao: 'x', valor: operador, data: '2026-12-28' } });
    await ana.erro('criarLancamento', 400, 'dados_invalidos', { corpo: { tipo: 'despesa', descricao: 'x', valor: 1, data: '2026-12-28', usuario_id: 'outra', $where: '1' } });
    const r = await ana.servidor.inject({ method: 'GET', url: '/api/lancamentos?contaId[$ne]=x&busca[$gt]=', headers: { authorization: `Bearer ${ana.token}` } });
    expect(r.statusCode).toBe(400);
    // Texto com cara de operador ou de expressão é só texto.
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: '$where: .*(a+)+$', valor: 1, data: '2026-12-28' } });
    expect((await ana.certo('listarLancamentos', { busca: { busca: '.*' } })).itens).toHaveLength(1);
    expect((await ana.certo('listarLancamentos', { busca: { busca: 'zz.*' } })).itens).toHaveLength(0);
  });
});

describe('quando algo quebra por dentro', () => {
  const abertos: Awaited<ReturnType<typeof criarApp>>[] = [];
  const abrir = async (config: Partial<Config>, trocas: Parameters<typeof criarApp>[1]) => {
    const novo = await criarApp({ ...lerConfig({ MONGODB_URI: 'mongodb://127.0.0.1:1/x' }), ...config }, { log: semLog, ...trocas });
    abertos.push(novo);
    return novo;
  };
  afterEach(async () => {
    for (const { servidor, app } of abertos.splice(0)) {
      await servidor.close();
      await app.banco.fechar();
    }
  });

  it('banco fora do ar: a saúde responde na hora, e o resto devolve 503 com calma', async () => {
    const { servidor } = await abrir({}, {});
    const saude = await servidor.inject({ method: 'GET', url: '/api/saude' });
    expect([saude.statusCode, saude.json()]).toEqual([200, expect.objectContaining({ ok: true, banco: 'conectando', ajuda: null })]);
    for (const nome of ['entrar', 'inicio'] as const) {
      const r = await servidor.inject({
        method: rotas[nome].metodo, url: rotas[nome].caminho, headers: { authorization: `Bearer ${'a'.repeat(43)}` },
        ...(nome === 'entrar' ? { payload: { email: 'a@b.co', senha: 'qualquer-coisa' } } : {}),
      });
      expect([r.statusCode, r.json().erro.codigo]).toEqual([503, 'banco_fora']);
      expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
    }
  });

  it('depois da primeira falha, a saúde diz o que conferir', async () => {
    const { servidor, app } = await abrir({ mongoUri: 'mongodb://127.0.0.1:1/?serverSelectionTimeoutMS=300' }, {});
    void app.banco.conectar();
    await expect.poll(async () => (await servidor.inject({ method: 'GET', url: '/api/saude' })).json(), { timeout: 15_000 }).toMatchObject({ banco: 'fora', ajuda: expect.stringContaining('Network Access') });
  });

  it('banco que cai no meio também vira 503, sem travar', async () => {
    const outra = await abrirApi();
    const ana = await outra.gente();
    await outra.app.banco.db.dropDatabase();
    await outra.app.banco.fechar();
    const r = await ana.pedir('inicio');
    expect([r.status, r.corpo.erro.codigo]).toEqual([503, 'banco_fora']);
    await outra.servidor.close();
  });

  it('erro inesperado: a pessoa vê uma frase, e em produção nem o log repete o que veio dela', async () => {
    const linhas: object[] = [];
    const log = { ...semLog, error: (dados: object, mensagem: string) => void linhas.push({ dados, mensagem }) };
    class Quebrado extends Limitador {
      override gastar(): void {
        throw new TypeError('salário de 5000 da Ana');
      }
    }
    const { servidor } = await abrir({ producao: true }, { log, limitador: new Quebrado(() => 0) });
    const r = await servidor.inject({ method: 'GET', url: '/api/saude' });
    expect([r.statusCode, r.json().erro.codigo]).toEqual([500, 'erro_interno']);
    expect(r.headers['strict-transport-security']).toBe('max-age=31536000');
    expect(linhas).toEqual([{ dados: expect.objectContaining({ rota: 'GET /api/saude', tipo: 'TypeError' }), mensagem: 'erro inesperado' }]);
    expect(r.body + JSON.stringify(linhas)).not.toContain('5000');
  });
});

describe('memória do plano grátis', () => {
  it('cópia e planilha esperam a vez: juntas elas derrubariam o servidor. As outras telas não esperam, e uma que falha não trava a fila', async () => {
    const { token } = await api.gente();
    const ordem: string[] = [];
    let dentro = 0;
    let maisJuntas = 0;
    const pesada = async () => {
      dentro += 1;
      maisJuntas = Math.max(maisJuntas, dentro);
      await new Promise((ok) => setTimeout(ok, 150));
      dentro -= 1;
      ordem.push('pesada');
      throw new Error('falhou no meio');
    };
    const servidor = Fastify();
    registrarRotas(servidor, api.app, { ...tratadores, baixarDados: pesada, exportar: pesada });
    const abrirTela = async (url: string) => (await servidor.inject({ url, headers: { authorization: `Bearer ${token}` } })).statusCode;
    const leve = async () => {
      const status = await abrirTela('/api/categorias');
      ordem.push('leve');
      return status;
    };
    const respostas = await Promise.all([...['/api/dados/baixar', '/api/exportar', '/api/dados/baixar', '/api/exportar'].map(abrirTela), leve()]);
    await servidor.close();
    expect(maisJuntas).toBe(1);
    expect(respostas).toEqual([500, 500, 500, 500, 200]);
    expect(ordem).toHaveLength(5);
    expect(ordem.at(-1)).toBe('pesada');
  });
});

describe('log', () => {
  it('não guarda senha, sessão, e-mail, valor nem descrição', async () => {
    const ana = await api.gente('Fulana');
    const { segredo } = await ana.certo('criarChave', { corpo: { nome: 'Celular' } });
    const { url } = await ana.certo('criarPlanilha');
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Remédio controlado', valor: 987_654, data: '2026-12-28' } });
    await ana.certo('listarLancamentos', { busca: { busca: 'Remédio' } });
    await ana.pedir('entrar', { corpo: { email: ana.email, senha: 'senha-errada-aqui' } });
    await api.visitante.pedir('lerPlanilha', { parametros: { arquivo: url.split('/').at(-1) ?? '' } });
    const tudo = JSON.stringify(api.log);
    expect(tudo).toContain('/api/planilha/:arquivo');
    for (const segredoDela of [ana.token ?? '', ana.email, ana.codigoRecuperacao, SENHA, 'senha-errada-aqui', segredo, url.split('/').at(-1) ?? '', 'Rem', '987654', 'Fulana', ana.contaId]) {
      expect(tudo).not.toContain(segredoDela);
    }
  });
});
