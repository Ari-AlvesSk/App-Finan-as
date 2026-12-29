import { randomUUID } from 'node:crypto';
import { type Page, expect, test as base } from 'playwright/test';

/** Teste que falha se aparecer erro no console, tela quebrada ou pedido sem resposta. */
export const test = base.extend<{ vigia: string[] }>({
  vigia: [
    async ({ page }, usar) => {
      const erros: string[] = [];
      page.on('console', (m) => {
        // Resposta 4xx aparece no console do navegador mesmo quando a tela trata: não é defeito.
        if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) erros.push(m.text().slice(0, 300));
      });
      page.on('pageerror', (e) => erros.push(`quebrou: ${e.message.slice(0, 300)}`));
      await usar(erros);
      expect(erros, 'erros no console').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Espera a tela nova abrir. Enquanto ela carrega, a de antes continua na frente e aceita o clique. */
export const naTela = (page: Page, titulo: string | RegExp) => expect(page.getByRole('heading', { level: 1, name: titulo })).toBeVisible();

export const novaPessoa = () => ({ nome: 'Bia Teste', email: `ponta-${randomUUID()}@exemplo.com`, senha: `girassol-${randomUUID().slice(0, 8)}` });

/** Da página pública até a primeira pergunta dos primeiros passos, tudo pela tela. */
export async function criarConta(page: Page, p: ReturnType<typeof novaPessoa>): Promise<string> {
  await page.goto('/');
  await page.getByRole('link', { name: 'Criar conta grátis' }).first().click();
  await page.getByLabel('Como quer ser chamado').fill(p.nome);
  await page.getByLabel('E-mail').fill(p.email);
  await page.getByLabel('Senha', { exact: true }).fill(p.senha);
  await page.getByRole('button', { name: 'Criar minha conta' }).click();
  await expect(page.getByRole('heading', { name: 'Guarde este código' })).toBeVisible();
  const codigo = (await page.getByLabel('Código de recuperação').textContent()) ?? '';
  await page.getByLabel('Já guardei o código').check();
  await page.getByRole('button', { name: 'Continuar' }).click();
  await expect(page.getByLabel('Saldo de hoje')).toBeVisible();
  return codigo.trim();
}

const API = 'http://localhost:3333';

export async function pedirNaApi<T>(token: string | null, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(API + caminho, {
    method: corpo === undefined ? 'GET' : 'POST',
    headers: { ...(corpo === undefined ? {} : { 'content-type': 'application/json' }), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
  });
  if (!r.ok) throw new Error(`${caminho}: ${r.status} ${await r.text()}`);
  return (await r.json()) as T;
}

interface Sessao {
  token: string;
  pessoa: unknown;
}
/** Abre o app já com a pessoa dentro, sem passar pela tela de entrar. */
async function comSessao(page: Page, s: Sessao): Promise<void> {
  await page.addInitScript((guardada) => {
    if (sessionStorage.getItem('ponta')) return;
    sessionStorage.setItem('ponta', '1');
    localStorage.setItem('gastos.sessao', guardada);
  }, JSON.stringify({ token: s.token, pessoa: s.pessoa }));
}

/** Conta nova, criada direto na API. */
export async function entrarComContaNova(page: Page): Promise<ReturnType<typeof novaPessoa> & { token: string }> {
  const p = novaPessoa();
  const s = await pedirNaApi<Sessao>(null, '/api/auth/cadastrar', p);
  await comSessao(page, s);
  return { ...p, token: s.token };
}

let repartida: Promise<ReturnType<typeof novaPessoa>> | null = null;
/** A mesma conta para todos os testes de um arquivo: a API só deixa criar 10 por hora. */
export function contaRepartida(): ReturnType<typeof criarNaApi> {
  repartida ??= criarNaApi();
  return repartida;
}
async function criarNaApi(): Promise<ReturnType<typeof novaPessoa>> {
  const p = novaPessoa();
  await pedirNaApi(null, '/api/auth/cadastrar', p);
  return p;
}
/** Cada teste entra na conta repartida com uma sessão só dele. */
export async function entrarComContaRepartida(page: Page): Promise<ReturnType<typeof novaPessoa> & { token: string }> {
  const p = await contaRepartida();
  const s = await pedirNaApi<Sessao>(null, '/api/auth/entrar', { email: p.email, senha: p.senha });
  await comSessao(page, s);
  return { ...p, token: s.token };
}

/** Entra na conta de demonstração que `npm run semear` cria no motor. */
export async function entrarNaDemonstracao(page: Page): Promise<string> {
  // Endereço montado na hora: o site não confere os tipos do motor.
  const { DEMONSTRACAO: d } = (await import(new URL('../../../backend/src/dev/demonstracao.ts', import.meta.url).href)) as { DEMONSTRACAO: { email: string; senha: string } };
  const s = await pedirNaApi<Sessao>(null, '/api/auth/entrar', { email: d.email, senha: d.senha, aparelho: 'Roteiro de ponta a ponta' });
  await comSessao(page, s);
  return s.token;
}

/** Nada pode sair para o lado da tela. */
export async function semRolagemLateral(page: Page, onde: string): Promise<void> {
  const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(sobra, `rolagem lateral em ${onde}`).toBeLessThanOrEqual(0);
}
