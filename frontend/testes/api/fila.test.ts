import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { type Pedido, enviarFila, filaAtual, porNaFila, tirarDaFila } from '../../src/api/fila.ts';
import { abrirSessao, fecharSessao } from '../../src/api/sessao.ts';
import type { Pessoa } from '../../src/contrato/index.ts';

const pessoa = (id: string) => ({ id, nome: id, fuso: 'America/Sao_Paulo', hoje: '2026-12-29' }) as Pessoa;
const gasto = (id: string, valor = 1000): Pedido => ({ rota: 'criarLancamento', corpo: { id, tipo: 'despesa', descricao: 'Padaria', valor, data: '2026-12-29', contaId: 'c1' } });
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const recusa = (status: number, codigo: string, mensagem: string) => json(status, { erro: { codigo, mensagem } });

const gravou = (repetido = false) => json(200, { lancamentos: [], repetido, aprendizado: null });

/** O que chegou no servidor, e o que ele responde a cada anotação. */
let chegou: { id: string; valor: number }[];
let responder: (id: string) => Response | Promise<Response>;

beforeEach(() => {
  chegou = [];
  responder = () => gravou();
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (String(url).endsWith('config.json')) return json(200, { apiUrl: 'https://api.exemplo' });
    if (String(url).endsWith('/api/saude')) return json(200, { ok: true, banco: 'conectado', versao: '1', ajuda: null });
    const corpo = JSON.parse(String(init?.body)) as { id: string; valor: number };
    const r = await responder(corpo.id);
    if (r.ok) chegou.push({ id: corpo.id, valor: corpo.valor });
    return r;
  });
  abrirSessao({ token: 't-ana', pessoa: pessoa('ana') });
});
afterEach(() => {
  fecharSessao('saiu');
  vi.unstubAllGlobals();
});

it('sem internet a anotação espera; quando volta, vai com o mesmo id e sai da fila', async () => {
  porNaFila(gasto('a'));
  porNaFila(gasto('b'));
  responder = () => Promise.reject(new TypeError('sem rede'));
  expect(await enviarFila()).toEqual({ enviados: 0, recusados: 0 });
  expect(filaAtual().map((i) => i.id)).toEqual(['a', 'b']);
  responder = () => gravou();
  expect(await enviarFila()).toEqual({ enviados: 2, recusados: 0 });
  expect(chegou.map((c) => c.id)).toEqual(['a', 'b']);
  expect(filaAtual()).toEqual([]);
});

it('o que a API recusa fica na fila com o motivo, e as outras seguem', async () => {
  porNaFila(gasto('ruim'));
  porNaFila(gasto('boa'));
  responder = (id) => (id === 'ruim' ? recusa(400, 'dados_invalidos', 'Esta conta foi arquivada.') : gravou());
  expect(await enviarFila()).toEqual({ enviados: 1, recusados: 1 });
  expect(filaAtual()).toEqual([expect.objectContaining({ id: 'ruim', recusa: 'Esta conta foi arquivada.' })]);
  // Não insiste no que já foi recusado: espera a pessoa corrigir.
  expect(await enviarFila()).toEqual({ enviados: 0, recusados: 0 });
  porNaFila(gasto('ruim', 2500));
  responder = () => gravou();
  await enviarFila();
  expect(chegou).toEqual([{ id: 'boa', valor: 1000 }, { id: 'ruim', valor: 2500 }]);
  expect(filaAtual()).toEqual([]);
});

it.each([
  [503, 'banco_fora'],
  [429, 'muitas_tentativas'],
  [500, 'nada'],
])('com o servidor respondendo %i, a anotação continua esperando sem culpa', async (status, codigo) => {
  porNaFila(gasto('a'));
  responder = () => (codigo === 'nada' ? new Response('<html>', { status }) : recusa(status, codigo, 'Agora não.'));
  await enviarFila();
  expect(filaAtual()).toEqual([expect.objectContaining({ id: 'a', recusa: null })]);
});

it('sessão vencida: a fila espera a mesma pessoa voltar e ninguém mais vê', async () => {
  porNaFila(gasto('a'));
  responder = () => recusa(401, 'nao_entrou', 'Entre de novo.');
  await enviarFila();
  await Promise.resolve();
  expect(filaAtual()).toEqual([]);
  abrirSessao({ token: 't-bia', pessoa: pessoa('bia') });
  await Promise.resolve();
  expect(filaAtual()).toEqual([]);
  fecharSessao('saiu');
  abrirSessao({ token: 't-ana-2', pessoa: pessoa('ana') });
  await Promise.resolve();
  expect(filaAtual().map((i) => i.id)).toEqual(['a']);
  tirarDaFila('a');
  expect(filaAtual()).toEqual([]);
});

it('dois envios ao mesmo tempo são um só', async () => {
  porNaFila(gasto('a'));
  await Promise.all([enviarFila(), enviarFila()]);
  expect(chegou).toHaveLength(1);
});

it('corrigiu o que já podia ter entrado: avisa em vez de perder a correção', async () => {
  porNaFila(gasto('a', 1000));
  // O servidor gravou, mas a resposta se perdeu no caminho.
  responder = () => Promise.reject(new TypeError('caiu no meio'));
  await enviarFila();
  porNaFila(gasto('a', 2500));
  responder = () => gravou(true);
  expect(await enviarFila()).toEqual({ enviados: 0, recusados: 1 });
  expect(filaAtual()[0]?.recusa).toContain('já tinha entrado');
  // Sem correção no meio, repetido é o normal: ela entrou da outra vez.
  tirarDaFila('a');
  porNaFila(gasto('b'), true);
  expect(await enviarFila()).toEqual({ enviados: 1, recusados: 0 });
});
