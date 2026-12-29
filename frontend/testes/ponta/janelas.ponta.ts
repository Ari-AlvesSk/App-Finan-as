import type { Page } from 'playwright/test';
import { entrarComContaRepartida, expect, naTela, test } from './apoio.ts';

/**
 * O botão voltar fecha a janela aberta em vez de sair da tela, e trocar de tela não deixa janela da
 * tela de antes para trás. Nem um caso nem outro pode sobrar como "voltar" que não faz nada.
 */
test.use({ viewport: { width: 390, height: 844 } });

const janela = (page: Page, nome: string | RegExp) => page.getByRole('dialog', { name: nome });
const anotar = (page: Page) => page.getByRole('button', { name: 'Anotar gasto' }).click();
const valor = (page: Page) => page.getByRole('textbox', { name: 'Valor', exact: true });
/** O botão do celular e o do navegador fazem a mesma coisa. */
const voltar = (page: Page) => page.evaluate(() => history.back());

/** Início e depois Gastos, para haver uma tela para onde voltar. */
async function abrirGastos(page: Page): Promise<void> {
  await entrarComContaRepartida(page);
  await page.goto('/#/inicio');
  await naTela(page, 'Início');
  await page.getByRole('link', { name: 'Gastos', exact: true }).click();
  await naTela(page, 'Gastos');
}

test('voltar fecha a janela e fica na tela; voltar de novo sai dela', async ({ page }) => {
  await abrirGastos(page);
  await anotar(page);
  await expect(valor(page)).toBeFocused();
  await voltar(page);
  await expect(janela(page, 'Anotar gasto')).toBeHidden();
  await naTela(page, 'Gastos');
  await voltar(page);
  await naTela(page, 'Início');

  // Avançar não traz a janela de volta nem prende ninguém.
  await page.evaluate(() => history.forward());
  await naTela(page, 'Gastos');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('com algo escrito, voltar avisa que não salvou e deixa retomar', async ({ page }) => {
  await abrirGastos(page);
  await anotar(page);
  await valor(page).fill('37,50');
  await page.getByLabel('No que foi').fill('Livraria');
  await voltar(page);
  await expect(janela(page, 'Anotar gasto')).toBeHidden();
  await expect(page.getByText('A anotação não foi salva.')).toBeVisible();
  await naTela(page, 'Gastos');
  await page.getByRole('button', { name: 'Voltar', exact: true }).last().click();
  await expect(valor(page)).toHaveValue('37,50');
  await expect(page.getByLabel('No que foi')).toHaveValue('Livraria');
});

test('uma janela em cima da outra: voltar fecha só a de cima', async ({ page }) => {
  await abrirGastos(page);
  await anotar(page);
  await page.getByRole('button', { name: 'Ver todas' }).click();
  await expect(janela(page, 'Escolha a categoria')).toBeVisible();
  await voltar(page);
  await expect(janela(page, 'Escolha a categoria')).toBeHidden();
  await expect(janela(page, 'Anotar gasto')).toBeVisible();
  await voltar(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await naTela(page, 'Gastos');
  await voltar(page);
  await naTela(page, 'Início');
});

test('fechada pelo X, a janela não deixa um voltar sem efeito', async ({ page }) => {
  await abrirGastos(page);
  for (let vez = 0; vez < 2; vez += 1) {
    await anotar(page);
    await janela(page, 'Anotar gasto').getByRole('button', { name: 'Fechar', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
  await voltar(page);
  await naTela(page, 'Início');
});

test('trocar de tela pelo endereço ou por um botão da janela fecha a janela', async ({ page }) => {
  await abrirGastos(page);
  await anotar(page);
  await valor(page).fill('12');
  await page.evaluate(() => void (location.hash = '#/contas'));
  await naTela(page, 'Contas');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await voltar(page);
  await naTela(page, 'Gastos');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // O botão que leva a outra tela: um voltar só traz de volta.
  await page.getByRole('link', { name: 'Início', exact: true }).click();
  await naTela(page, 'Início');
  await page.getByRole('button', { name: 'Sua conta' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Configurações' }).click();
  await naTela(page, 'Configurações');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await voltar(page);
  await naTela(page, 'Início');
});

test('o filtro aplicado na janela não vira uma volta a mais', async ({ page }) => {
  await abrirGastos(page);
  await page.getByRole('button', { name: /^Filtros/ }).click();
  await janela(page, 'Filtros').getByRole('radio', { name: 'Entradas' }).check();
  await janela(page, 'Filtros').getByRole('button', { name: 'Ver', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/tipo=receita/);
  await voltar(page);
  await naTela(page, 'Início');
});

test('o atalho de anotar abre por cima do Início, e voltar fica no Início', async ({ page }) => {
  await entrarComContaRepartida(page);
  await page.goto('/#/rapido?valor=12,34&descricao=Padaria');
  await expect(valor(page)).toHaveValue('12,34');
  await voltar(page);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/inicio$/);
  await naTela(page, 'Início');
});
