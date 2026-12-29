import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pedir } from '../../src/api/cliente.ts';
import { ErroDaApi, ErroDeConexao, ehPassageiro, mensagemDoErro } from '../../src/api/erros.ts';
import { abrirSessao, comoSaiu, fecharSessao, sessaoAtual } from '../../src/api/sessao.ts';
import type { Pessoa } from '../../src/contrato/index.ts';

const pessoa = { id: 'ana', nome: 'Ana', fuso: 'America/Sao_Paulo', hoje: '2026-12-29' } as Pessoa;
const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } });
const recusa = (status: number, codigo: string, mensagem: string, campos?: Record<string, string>) => json(status, { erro: { codigo, mensagem, ...(campos ? { campos } : {}) } });

let pedidos: { url: string; init: RequestInit }[];
let responder: () => Response | Promise<Response>;

beforeEach(() => {
  pedidos = [];
  vi.stubGlobal('navigator', { onLine: true });
  vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
    if (String(url).endsWith('config.json')) return json(200, { apiUrl: 'https://api.exemplo/' });
    if (String(url).endsWith('/api/saude')) return json(200, { ok: true, banco: 'conectado', versao: '1', ajuda: null });
    pedidos.push({ url: String(url), init });
    return responder();
  });
  abrirSessao({ token: 'segredo', pessoa });
});
afterEach(() => {
  fecharSessao('saiu');
  vi.unstubAllGlobals();
});

it('monta o endereço, manda a sessão no cabeçalho e nunca no endereço', async () => {
  responder = () => json(200, { itens: [] });
  await pedir('extratoDaConta', { parametros: { id: 'a/b' }, busca: { mes: '2026-12' } });
  expect(pedidos[0]?.url).toBe('https://api.exemplo/api/contas/a%2Fb/extrato?mes=2026-12');
  expect(pedidos[0]?.init.headers).toEqual({ authorization: 'Bearer segredo' });
  expect(pedidos[0]?.init).toMatchObject({ credentials: 'omit', cache: 'no-store' });
});

it('o recado da API chega inteiro na tela, com o erro de cada campo', async () => {
  responder = () => recusa(400, 'dados_invalidos', 'Confira os campos.', { valor: 'O valor precisa ser maior que zero.' });
  const erro = await pedir('listarContas', {}).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ErroDaApi);
  expect(erro).toMatchObject({ status: 400, campos: { valor: 'O valor precisa ser maior que zero.' } });
  expect(mensagemDoErro(erro)).toBe('Confira os campos.');
  expect(ehPassageiro(erro)).toBe(false);
});

it('página de erro da hospedagem é servidor dormindo, não erro da pessoa', async () => {
  responder = () => new Response('<html>Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } });
  const erro = await pedir('listarContas', {}).catch((e: unknown) => e);
  expect(erro).toBeInstanceOf(ErroDeConexao);
  expect(ehPassageiro(erro)).toBe(true);
  expect(sessaoAtual()?.token).toBe('segredo');
});

it('sessão vencida leva para a entrada; resposta atrasada da sessão antiga não derruba a nova', async () => {
  let soltar = (_: Response) => {};
  responder = () => new Promise<Response>((ok) => (soltar = ok));
  const antiga = pedir('listarContas', {}).catch((e: unknown) => e);
  await vi.waitFor(() => expect(pedidos).toHaveLength(1));
  abrirSessao({ token: 'nova', pessoa });
  soltar(recusa(401, 'nao_entrou', 'Entre de novo.'));
  await antiga;
  expect(sessaoAtual()?.token).toBe('nova');

  responder = () => recusa(401, 'nao_entrou', 'Entre de novo.');
  await pedir('listarContas', {}).catch(() => undefined);
  expect(sessaoAtual()).toBeNull();
  expect(comoSaiu()).toBe('acabou');
});

it('sem sessão, nem chega a pedir', async () => {
  fecharSessao('saiu');
  await expect(pedir('listarContas', {})).rejects.toMatchObject({ status: 401 });
  expect(pedidos).toHaveLength(0);
});
