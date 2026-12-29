import { criarConta, entrarComContaNova, expect, naTela, novaPessoa, pedirNaApi, test } from './apoio.ts';

test.use({ viewport: { width: 390, height: 844 } });

test('criar conta, primeiros passos, anotar, ver no início, editar, apagar, pagar a fatura, sair e entrar', async ({ page }) => {
  const pessoa = novaPessoa();
  await criarConta(page, pessoa);

  // Primeiros passos: saldo e cartão. Renda, contas fixas e limite ficam para depois.
  const seguir = (nome: string) => page.getByRole('button', { name: nome, exact: true }).click();
  await page.getByLabel('Saldo de hoje').fill('1000');
  await seguir('Continuar');
  await seguir('Pular esta parte');
  await seguir('Seguir sem isso');
  await page.getByRole('radio', { name: 'Uso', exact: true }).check();
  await page.getByLabel('Banco', { exact: true }).selectOption({ label: 'Nubank' });
  await page.getByLabel('Dia que fecha').fill('28');
  await page.getByLabel('Dia que vence').fill('5');
  await page.getByLabel('Quanto já tem na fatura aberta').fill('80');
  await seguir('Continuar');
  await seguir('Terminar');
  await expect(page.locator('main').getByText(pessoa.nome)).toBeVisible();
  await expect(page.getByLabel('Saldo', { exact: true })).toContainText('R$ 1.000,00');

  // Anotar: o foco já está no valor e o Enter salva.
  await page.getByRole('button', { name: 'Anotar gasto' }).click();
  await expect(page.getByRole('textbox', { name: 'Valor', exact: true })).toBeFocused();
  await page.keyboard.type('24,9');
  await page.getByLabel('No que foi').fill('Mercado da esquina');
  await expect(page.getByRole('radio', { name: 'Mercado', exact: true })).toBeChecked();
  await page.getByLabel('No que foi').press('Enter');
  await expect(page.getByText('Salvo: Mercado da esquina, R$ 24,90.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Mercado da esquina/ })).toBeVisible();
  await expect(page.getByLabel('Saldo', { exact: true })).toContainText('R$ 975,10');

  // Sem valor não salva, e diz por quê.
  await page.getByRole('button', { name: 'Anotar outro' }).click();
  await page.getByRole('button', { name: 'Salvar gasto' }).click();
  await expect(page.getByText('O valor precisa ser maior que zero.')).toBeVisible();
  await page.getByRole('button', { name: 'Fechar', exact: true }).click();

  // Por frase: mostra o que entendeu antes de salvar.
  await page.getByRole('button', { name: 'Anotar gasto' }).click();
  await page.getByRole('button', { name: 'Escrever ou falar uma frase' }).click();
  await page.getByLabel(/Escreva como se/).fill('recebi 3 mil de salário');
  await page.getByRole('button', { name: 'Ver o que entendi' }).click();
  await expect(page.getByText('R$ 3.000,00')).toBeVisible();
  await page.getByRole('button', { name: 'Salvar', exact: true }).click();
  await expect(page.getByLabel('Saldo', { exact: true })).toContainText('R$ 3.975,10');

  // Editar o valor.
  await page.getByRole('link', { name: 'Gastos', exact: true }).click();
  await naTela(page, 'Gastos');
  await page.getByRole('button', { name: /Mercado da esquina/ }).click();
  await page.getByRole('button', { name: 'Editar' }).click();
  await page.getByRole('textbox', { name: 'Valor', exact: true }).fill('30');
  await page.getByRole('button', { name: 'Salvar mudança' }).click();
  await expect(page.getByText('Mudança salva.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Mercado da esquina.*30,00/ })).toBeVisible();

  // Apagar e desfazer.
  await page.getByRole('button', { name: /Mercado da esquina/ }).click();
  await page.getByRole('button', { name: 'Apagar' }).click();
  await expect(page.getByText('Mercado da esquina foi apagado.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Mercado da esquina/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(page.getByRole('button', { name: /Mercado da esquina/ })).toBeVisible();

  // Pagar a fatura tira da conta uma vez só.
  await page.goto('/#/cartoes');
  await naTela(page, 'Cartões');
  await page.locator('main').getByRole('link', { name: /fatura/i }).first().click();
  await naTela(page, /^Fatura/);
  await page.getByRole('button', { name: /^Pagar/ }).first().click();
  await page.getByRole('dialog').last().locator('button[type=submit]').click();
  await expect(page.locator('main').getByText('Paga', { exact: true }).first()).toBeVisible();

  // Sair e entrar de novo.
  await page.getByRole('link', { name: 'Início' }).click();
  await page.getByRole('button', { name: 'Sua conta' }).click();
  await page.getByRole('button', { name: 'Sair da conta' }).click();
  await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  await page.getByLabel('E-mail').fill(pessoa.email);
  await page.getByLabel('Senha', { exact: true }).fill('senha errada mesmo');
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: /senha/i })).toBeVisible();
  await page.getByLabel('Senha', { exact: true }).fill(pessoa.senha);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
  await expect(page.getByLabel('Saldo', { exact: true })).toContainText('R$ 3.890,00');
});

test('sem internet a anotação espera no aparelho e chega uma vez só', async ({ page, context }) => {
  const { token } = await entrarComContaNova(page);
  await page.goto('/#/inicio');
  await page.getByRole('button', { name: 'Anotar gasto' }).click();
  await expect(page.getByRole('textbox', { name: 'Valor', exact: true })).toBeFocused();
  await context.setOffline(true);
  await page.getByRole('textbox', { name: 'Valor', exact: true }).fill('42,50');
  await page.getByLabel('No que foi').fill('Feira');
  await page.getByRole('button', { name: 'Salvar gasto' }).click();
  await expect(page.getByRole('heading', { name: 'Esperando enviar' })).toBeVisible();
  await page.getByRole('button', { name: /Feira.*Esperando/ }).click();
  await page.getByRole('button', { name: 'Corrigir' }).click();
  await page.getByRole('textbox', { name: 'Valor', exact: true }).fill('45');
  await page.getByRole('button', { name: 'Salvar gasto' }).click();
  await expect(page.getByRole('button', { name: /Feira.*45,00.*Esperando/ })).toBeVisible();

  await context.setOffline(false);
  await expect(page.getByText('A anotação guardada foi enviada.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Esperando enviar' })).toHaveCount(0);
  const { itens } = await pedirNaApi<{ itens: { descricao: string; valor: number }[] }>(token, '/api/lancamentos');
  expect(itens.map((l) => [l.descricao, l.valor])).toEqual([['Feira', 4500]]);
});
