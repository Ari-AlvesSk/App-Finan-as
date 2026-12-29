import type { Locator, Page } from 'playwright/test';
import { entrarComContaNova, entrarNaDemonstracao, expect, naTela, pedirNaApi, semRolagemLateral, test } from './apoio.ts';

const botao = (onde: Page | Locator, nome: string | RegExp, exato = true) => onde.getByRole('button', { name: nome, exact: exato }).first();
const janela = (page: Page) => page.getByRole('dialog').last();
/** O botão que grava a janela aberta. */
const gravar = (page: Page) => janela(page).locator('button[type=submit]').click();
const aviso = (page: Page, texto: string | RegExp) => expect(page.getByText(texto).first()).toBeVisible();

test.describe('cada formulário grava de verdade', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('contas, cartões, faturas e contas fixas', async ({ page }) => {
    await entrarComContaNova(page);

    // Conta nova e acerto do saldo.
    await page.goto('/#/contas');
    await botao(page, 'Nova conta').click();
    await page.getByLabel('Banco', { exact: true }).selectOption('nubank');
    await page.getByLabel('Nome', { exact: true }).fill('Nubank');
    await page.getByLabel('Quanto tem nela agora').fill('1000');
    await botao(page, 'Criar conta').click();
    await aviso(page, 'Nubank criada.');
    await page.getByRole('link', { name: /Nubank/ }).click();
    await naTela(page, 'Nubank');
    await botao(page, 'Acertar saldo').click();
    await page.getByLabel('Quanto tem em Nubank').fill('1.200,50');
    await gravar(page);
    await expect(page.locator('main').getByText('1.200').first()).toBeVisible();

    // Cartão novo, compra parcelada nele e fatura paga.
    await page.goto('/#/cartoes');
    await botao(page, 'Criar cartão').click();
    await page.getByLabel('Banco', { exact: true }).selectOption('nubank');
    await page.getByLabel('Nome', { exact: true }).fill('Roxo');
    await page.getByLabel('Dia que fecha').fill('5');
    await page.getByLabel('Dia que vence').fill('12');
    await page.getByLabel('Limite', { exact: true }).fill('2000');
    await gravar(page);
    await aviso(page, 'Cartão Roxo criado.');
    await botao(page, 'Anotar gasto').click();
    await page.getByRole('textbox', { name: 'Valor', exact: true }).fill('300');
    await page.getByLabel('No que foi').fill('Tênis');
    await page.getByRole('radio', { name: /Roxo/ }).check();
    await page.getByRole('radio', { name: '3x', exact: true }).check();
    await botao(page, 'Salvar gasto').click();
    await aviso(page, /Tênis.*3 parcelas/);
    await page.goto('/#/cartoes');
    await page.locator('main').getByRole('link', { name: /fatura/i }).first().click();
    await naTela(page, /^Fatura/);
    await expect(page.getByText('Tênis').first()).toBeVisible();
    await botao(page, /^Pagar/, false).click();
    await gravar(page);
    await expect(page.locator('main').getByText('Paga', { exact: true }).first()).toBeVisible();

    // Conta fixa e renda.
    await page.goto('/#/contas-fixas');
    await botao(page, 'Cadastrar a primeira').click();
    await page.getByLabel('Nome', { exact: true }).fill('Internet');
    await page.getByLabel('Valor', { exact: true }).fill('99,90');
    await page.getByLabel('Dia do mês').fill('15');
    await gravar(page);
    await aviso(page, /^Internet: /);
    await page.goto('/#/contas-fixas?ver=rendas');
    await botao(page, 'Nova conta fixa ou renda').click();
    await page.getByLabel('Nome', { exact: true }).fill('Salário');
    await page.getByLabel('Valor', { exact: true }).fill('3000');
    // Sem o dia não grava, e o recado fica à vista.
    await gravar(page);
    await expect(page.getByText('Escolha um dia de 1 a 31.')).toBeInViewport();
    await page.getByRole('radio', { name: 'Dia útil' }).check();
    await gravar(page);
    await aviso(page, /^Salário: /);
    await page.goto('/#/inicio');
    await expect(page.getByText('Pode gastar por dia')).toBeVisible();
  });

  test('reservas, empréstimos, categorias, planejamento e configurações', async ({ page }) => {
    const pessoa = await entrarComContaNova(page);

    await page.goto('/#/reservas');
    await botao(page, 'Nova reserva').click();
    await page.getByLabel('Para que é').fill('Viagem');
    await page.getByLabel('Quanto quer juntar').fill('1000');
    await gravar(page);
    await aviso(page, 'Reserva Viagem criada.');
    await page.getByRole('link', { name: /Viagem/ }).click();
    await naTela(page, 'Viagem');
    await botao(page, 'Guardar').click();
    await page.getByLabel('Valor', { exact: true }).fill('200');
    await gravar(page);
    await aviso(page, 'Viagem agora tem R$ 200,00.');

    await page.goto('/#/emprestimos');
    await botao(page, 'Anotar um empréstimo').click();
    await page.getByLabel('De quem você pegou').fill('Tia Célia');
    await page.getByLabel('Quanto pegou').fill('500');
    await gravar(page);
    await aviso(page, 'Anotado: você deve R$ 500,00 para Tia Célia.');
    await page.getByRole('link', { name: /Tia Célia/ }).click();
    await naTela(page, /Tia Célia/);
    await botao(page, 'Anotar pagamento').click();
    await page.getByLabel('Quanto pagou').fill('100');
    await gravar(page);
    await expect(page.locator('main').getByText('R$ 400,00').first()).toBeVisible();

    await page.goto('/#/categorias');
    await botao(page, 'Nova categoria').click();
    await page.getByLabel('Nome', { exact: true }).fill('Jardim');
    await gravar(page);
    await aviso(page, 'Categoria Jardim criada.');

    await page.goto('/#/planejamento');
    await botao(page, 'Pôr um limite').click();
    await page.getByLabel(/Quanto quer gastar por mês/).fill('2000');
    await botao(page, 'Salvar limite').click();
    await aviso(page, 'Limite de R$ 2.000,00 salvo.');
    await botao(page, 'Montar todos').click();
    await page.getByLabel('Limite para Mercado').fill('600');
    await botao(page, 'Salvar limites').click();
    await aviso(page, 'Limites salvos.');
    await expect(page.getByText('de R$ 600,00')).toBeVisible();
    await page.getByRole('link', { name: 'Posso comprar?' }).click();
    await page.getByLabel('Quanto custa').fill('50');
    await botao(page, 'Ver se cabe').click();
    await expect(page.getByRole('heading', { name: /Cabe|Não cabe/ })).toBeVisible();

    await page.goto('/#/configuracoes');
    await botao(page, /^Nome/, false).click();
    await page.getByLabel('Como quer ser chamado').fill('Bia Nova');
    await botao(page, 'Salvar nome').click();
    await aviso(page, 'Nome salvo.');
    await page.getByRole('radio', { name: 'Claro' }).check();
    await expect(page.locator('html')).toHaveAttribute('data-tema', 'claro');
    await botao(page, /Trocar senha/, false).click();
    await page.getByLabel('Senha de agora').fill(pessoa.senha);
    await page.getByLabel('Senha nova').fill(`${pessoa.senha}-outra`);
    await gravar(page);
    await aviso(page, /^Senha trocada\./);
    const baixou = page.waitForEvent('download');
    await botao(page, /Baixar/, false).click();
    await botao(page, 'Baixar cópia').click();
    expect((await baixou).suggestedFilename()).toMatch(/^controle-de-gastos-\d{4}-\d\d-\d\d\.json$/);
    await botao(page, /Excluir minha conta/, false).click();
    await page.getByLabel('Sua senha').fill(`${pessoa.senha}-outra`);
    await page.getByLabel('Entendi. Quero apagar tudo.').check();
    await botao(page, 'Excluir conta e dados').click();
    await expect(page.getByRole('heading', { name: 'Entrar' })).toBeVisible();
  });
});

for (const [largura, altura] of [[360, 780], [1280, 860]] as const) {
  test.describe(`todas as telas em ${largura} px`, () => {
    test.use({ viewport: { width: largura, height: altura } });

    test('as de quem ainda não entrou', async ({ page }) => {
      for (const t of ['/', '/entrar', '/criar-conta', '/recuperar-senha', '/privacidade', '/termos']) {
        await page.goto(`/#${t}`);
        await expect(page.locator('h1').first(), t).toBeVisible();
        await semRolagemLateral(page, t);
      }
    });

    test('abrem sem erro e sem rolar para o lado', async ({ page }) => {
      const token = await entrarNaDemonstracao(page);
      const um = async (caminho: string, lista: string) => ((await pedirNaApi<Record<string, { id: string }[]>>(token, caminho))[lista] ?? [])[0]?.id ?? '';
      const telas = [
        '/inicio', '/gastos', '/gastos?mes=todos', '/contas', `/contas/${await um('/api/contas', 'contas')}`, '/cartoes', `/cartoes/${await um('/api/cartoes', 'cartoes')}`,
        '/contas-fixas', '/contas-fixas?ver=assinaturas', '/contas-fixas?ver=rendas', `/contas-fixas/${await um('/api/recorrencias', 'recorrencias')}`,
        '/reservas', `/reservas/${await um('/api/reservas', 'reservas')}`, '/emprestimos', `/emprestimos/${await um('/api/emprestimos', 'emprestimos')}`,
        '/planejamento', '/planejamento?ver=previsao', '/planejamento?ver=calendario', '/planejamento?ver=comprar', '/planejamento?ver=regra',
        '/analises', '/analises?meses=12', '/categorias', '/categorias?ver=entradas', '/categorias?ver=aprendidas', '/configuracoes', '/mais', '/endereco-que-nao-existe',
        '/assistente', '/importar', '/exportar', '/planilha', '/registro-automatico', '/privacidade', '/termos',
      ];
      for (const t of telas) {
        await page.goto(`/#${t}`);
        await expect(page.locator('main h1').first(), t).toBeVisible();
        await expect(page.locator('.esqueleto'), t).toHaveCount(0);
        await semRolagemLateral(page, t);
      }
    });
  });
}
