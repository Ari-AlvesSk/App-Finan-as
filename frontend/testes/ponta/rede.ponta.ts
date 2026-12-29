import type { BrowserContext, Page } from 'playwright/test';
import { contaRepartida, entrarComContaRepartida, expect, naTela, pedirNaApi, test } from './apoio.ts';

/** Internet que cai, servidor que dorme, sessão que vence e dedo apressado: nada some e nada entra duas vezes. */
test.use({ viewport: { width: 390, height: 844 } });

/** O dia daqui a tantos dias, em São Paulo. */
const dia = (daqui: number) => new Date(Date.now() + daqui * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const esperando = (page: Page) => page.getByRole('heading', { name: 'Esperando enviar' });
const campoDoValor = (page: Page) => page.getByRole('textbox', { name: 'Valor', exact: true });
const anotar = (page: Page) => page.getByRole('button', { name: 'Anotar gasto' }).click();
/** `antesDeSalvar` roda com a janela já aberta. */
async function escrever(page: Page, noQueFoi: string, valor: string, antesDeSalvar?: () => Promise<void>): Promise<void> {
  await anotar(page);
  await expect(campoDoValor(page)).toBeFocused();
  await antesDeSalvar?.();
  await campoDoValor(page).fill(valor);
  await page.getByLabel('No que foi').fill(noQueFoi);
}
const salvar = (page: Page) => page.getByRole('button', { name: 'Salvar gasto' });
async function quantas(token: string, descricao: string): Promise<number[]> {
  const { itens } = await pedirNaApi<{ itens: { descricao: string; valor: number }[] }>(token, '/api/lancamentos');
  return itens.filter((l) => l.descricao === descricao).map((l) => l.valor);
}
/** Como no Render: o pedido fica preso até o servidor acordar. */
async function dormir(context: BrowserContext): Promise<() => void> {
  let acordar = (): void => undefined;
  const acordou = new Promise<void>((ok) => (acordar = ok));
  await context.route('http://localhost:3333/**', async (rota) => {
    await acordou;
    await rota.continue().catch(() => undefined);
  });
  return () => acordar();
}

test('duas abas abertas: a anotação sem internet aparece nas duas e entra uma vez só', async ({ page, context }) => {
  const { token } = await entrarComContaRepartida(page);
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  const outra = await context.newPage();
  await outra.goto('/#/inicio');
  await naTela(outra, 'Início');
  await escrever(page, 'Duas abas', '12,34', () => context.setOffline(true));
  await salvar(page).click();
  await expect(esperando(page)).toBeVisible();
  await expect(esperando(outra)).toBeVisible();
  await context.setOffline(false);
  await expect(esperando(page)).toHaveCount(0);
  await expect(esperando(outra)).toHaveCount(0);
  expect(await quantas(token, 'Duas abas')).toEqual([1234]);
});

test('sessão vencida com anotação esperando: depois de entrar de novo ela chega', async ({ page, context }) => {
  const p = await entrarComContaRepartida(page);
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  await escrever(page, 'Antes de vencer', '20', () => context.setOffline(true));
  await salvar(page).click();
  await expect(esperando(page)).toBeVisible();
  await pedirNaApi(p.token, '/api/auth/sair', {});
  await context.setOffline(false);
  await page.getByLabel('E-mail').fill(p.email);
  await page.getByLabel('Senha', { exact: true }).fill(p.senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await naTela(page, 'Início');
  await expect(esperando(page)).toHaveCount(0);
  const { token } = await pedirNaApi<{ token: string }>(null, '/api/auth/entrar', { email: p.email, senha: p.senha });
  await expect.poll(() => quantas(token, 'Antes de vencer')).toEqual([2000]);
});

test('tocar duas vezes em Salvar, com a resposta demorando, anota uma vez só', async ({ page, context }) => {
  const { token } = await entrarComContaRepartida(page);
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  await context.route('http://localhost:3333/api/lancamentos', async (rota) => {
    if (rota.request().method() === 'POST') await new Promise((ok) => setTimeout(ok, 700));
    await rota.continue();
  });
  await escrever(page, 'Dois toques', '7,77');
  await salvar(page).evaluate((b: HTMLButtonElement) => {
    b.click();
    b.click();
    setTimeout(() => b.click(), 60);
  });
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Dois toques').first()).toBeVisible();
  expect(await quantas(token, 'Dois toques')).toEqual([777]);
});

test('resposta de um mês que chega depois de trocar de mês não toma o lugar do mês na tela', async ({ page, context }) => {
  const { token } = await entrarComContaRepartida(page);
  await pedirNaApi(token, '/api/lancamentos', { tipo: 'despesa', descricao: 'Deste mês', valor: 500, data: dia(0) });
  await page.goto('/#/gastos');
  const deste = page.getByText('Deste mês').first();
  await expect(deste).toBeVisible();
  let chegou = false;
  await context.route('http://localhost:3333/api/lancamentos?*', async (rota) => {
    const doMes = rota.request().url().includes(`mes=${dia(0).slice(0, 7)}`);
    if (!doMes) await new Promise((ok) => setTimeout(ok, 1_500));
    await rota.continue().catch(() => undefined);
    if (!doMes) chegou = true;
  });
  await page.getByRole('button', { name: 'Mês anterior' }).click();
  await expect(deste).toBeHidden();
  await page.getByRole('button', { name: 'Próximo mês' }).click();
  await expect.poll(() => chegou).toBe(true);
  await page.waitForTimeout(500);
  await expect(deste).toBeVisible();
});

test('servidor dormindo, já tendo entrado: os números guardados aparecem, dá para anotar, e tudo se acerta quando ele acorda', async ({ page, context }) => {
  const { token } = await entrarComContaRepartida(page);
  await pedirNaApi(token, '/api/lancamentos', { tipo: 'despesa', descricao: 'Antes do sono', valor: 1000, data: dia(0) });
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  await expect(page.getByLabel('Saldo', { exact: true })).toBeVisible();
  const saldo = await page.getByLabel('Saldo', { exact: true }).textContent();
  // A tela é guardada no aparelho um instante depois de aparecer.
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some((c) => /^gastos\.tela\..*\.inicio$/.test(c)))).toBe(true);
  const acordar = await dormir(context);
  await page.reload();
  await naTela(page, 'Início');
  await expect(page.getByLabel('Saldo', { exact: true })).toHaveText(saldo ?? '');
  await escrever(page, 'Com sono', '3,21');
  await salvar(page).click();
  await expect(esperando(page)).toBeVisible({ timeout: 20_000 });
  acordar();
  await expect(esperando(page)).toHaveCount(0);
  await expect.poll(() => quantas(token, 'Com sono')).toEqual([321]);
  await expect(page.getByLabel('Saldo', { exact: true })).not.toHaveText(saldo ?? '');
});

test('app que ficou aberto de um dia para o outro anota no dia novo, mesmo com o servidor dormindo', async ({ page, context }) => {
  await page.clock.install({ time: new Date(`${dia(1)}T22:00:00-03:00`) });
  await entrarComContaRepartida(page);
  const respondeu = page.waitForResponse(/\/api\/(?:auth\/)?eu$/);
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  await respondeu;
  await page.waitForTimeout(500);
  const acordar = await dormir(context);
  // O celular dormiu com o app aberto: a hora pula e nenhum relógio do app toca.
  await page.clock.setSystemTime(new Date(`${dia(2)}T07:30:00-03:00`));
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await escrever(page, 'Café do dia novo', '8');
  await salvar(page).click();
  await expect(esperando(page)).toBeVisible({ timeout: 20_000 });
  const fila = await page.evaluate(() => Object.entries(localStorage).filter(([c]) => c.startsWith('gastos.fila.')).map(([, v]) => v).join(''));
  expect(fila).toContain(`"data":"${dia(2)}"`);
  acordar();
});

test('a janela de anotar que não baixou avisa, a tela continua inteira e tocar de novo resolve', async ({ page, context }) => {
  await entrarComContaRepartida(page);
  await context.route(/\/Anotar\.tsx/, (rota) => rota.abort());
  await page.goto('/#/gastos');
  await naTela(page, 'Gastos');
  await anotar(page);
  await expect(page.getByText(/tente de novo|abra de novo/i).first()).toBeVisible();
  await naTela(page, 'Gastos');
  await context.unroute(/\/Anotar\.tsx/);
  await anotar(page);
  await expect(campoDoValor(page)).toBeFocused();
});

test('sem internet e sem nada guardado no aparelho, a janela de anotar explica a espera e abre sozinha depois', async ({ page, context }) => {
  await entrarComContaRepartida(page);
  await context.route('http://localhost:3333/api/categorias', (rota) => rota.abort());
  await page.goto('/#/gastos');
  await naTela(page, 'Gastos');
  // A janela em si já foi baixada; faltam as categorias.
  await page.waitForTimeout(2_500);
  await context.setOffline(true);
  await anotar(page);
  const janela = page.getByRole('dialog', { name: 'Anotar gasto' });
  await expect(janela.getByText('Você está sem internet')).toBeVisible();
  await context.unroute('http://localhost:3333/api/categorias');
  await context.setOffline(false);
  await expect(campoDoValor(page)).toBeVisible({ timeout: 20_000 });
});

test('servidor dormindo, sem ter entrado: avisa que está acordando e entra sozinho', async ({ page, context }) => {
  const p = await contaRepartida();
  const acordar = await dormir(context);
  await page.goto('/#/entrar');
  await page.getByLabel('E-mail').fill(p.email);
  await page.getByLabel('Senha', { exact: true }).fill(p.senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByText('não precisa tocar de novo')).toBeVisible();
  acordar();
  await naTela(page, 'Início');
});
