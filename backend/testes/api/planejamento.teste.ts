import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AGORA, type Api, type Gente, abrirApi } from '../apoio/api.ts';

let api: Api;
let ana: Gente;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());
beforeEach(async () => {
  api.em(AGORA);
  ana = await api.gente();
});

const HOJE = '2026-12-28';
const gastar = (descricao: string, valor: number, extra: object = {}) =>
  ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao, valor, data: HOJE, ...extra } });
const receber = (valor: number, data = HOJE) => ana.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Renda', valor, data } });
const fixa = (tipo: 'despesa' | 'receita', descricao: string, valor: number, dia: number, extra: object = {}) =>
  ana.certo('criarRecorrencia', { corpo: { tipo, descricao, valor, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia }, ...extra } });
const comSaldo = (saldoInicial: number) => ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial, saldoInicialData: '2026-06-01' } });
const novoCartao = async (extra: object = {}) =>
  (await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27, limite: 500_000, ...extra } })).cartao;
const porDia = async () => (await ana.certo('inicio')).porDia;

/** O exemplo obrigatório da seção 4.6. */
async function exemplo(saldo = 100_000) {
  await comSaldo(saldo);
  await fixa('despesa', 'Aluguel', 80_000, 5);
  await fixa('receita', 'Salário', 300_000, 8);
}

describe('quanto posso gastar por dia', () => {
  it('o exemplo da especificação dá R$ 18,18', async () => {
    await exemplo();
    const r = await porDia();
    expect(r).toMatchObject({ porDia: 1_818, falta: 0, diaMaisApertado: { data: '2027-01-07', saldo: 20_000, dias: 11 }, ate: '2027-01-26', saldo: 100_000, provisorio: false, motivos: [] });
    expect(r.eventos.map((e) => [e.data, e.valor, e.tipo])).toEqual([['2027-01-05', -80_000, 'conta_fixa'], ['2027-01-08', 300_000, 'renda']]);
    // A mesma conta aparece no Planejamento.
    expect((await ana.certo('planejamento')).porDia).toEqual(r);
  });

  it('sem dinheiro para as contas mostra zero e quanto falta', async () => {
    await exemplo(60_000);
    expect(await porDia()).toMatchObject({ porDia: 0, falta: 20_000, diaMaisApertado: { saldo: -20_000 } });
  });

  it('desconta reserva, fatura vencida e parcela de empréstimo', async () => {
    await exemplo();
    await ana.certo('criarReserva', { corpo: { nome: 'Emergência', contaId: ana.contaId, guardado: 10_000 } });
    expect((await porDia()).porDia).toBe(909); // 10.000 / 11
    const cartao = await novoCartao();
    await gastar('Loja', 2_000, { cartaoId: cartao.id, data: '2026-12-19' });
    const comFatura = await porDia();
    expect(comFatura.porDia).toBe(727); // 8.000 / 11
    expect(comFatura.eventos[0]).toMatchObject({ tipo: 'fatura', valor: -2_000, data: HOJE, dataOriginal: '2026-12-27', atrasado: true });
    await ana.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Tio', valor: 3_300, contaId: null, previsao: '2027-01-02' } });
    expect((await porDia()).porDia).toBe(427); // 4.700 / 11
    // O que me devem não entra na conta.
    await ana.certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Bia', valor: 9_900, contaId: null, previsao: '2027-01-02' } });
    expect((await porDia()).porDia).toBe(427);
  });

  it('renda atrasada não entra e avisa; sem renda cadastrada também avisa', async () => {
    await comSaldo(30_000);
    expect(await porDia()).toMatchObject({ porDia: 1_000, provisorio: true, motivos: ['sem_renda_cadastrada'] });
    await fixa('receita', 'Salário', 300_000, 20, { inicio: '2026-12-01' });
    const r = await porDia();
    expect(r.motivos).toEqual(['renda_atrasada']);
    expect(r.rendasAtrasadas).toEqual([expect.objectContaining({ descricao: 'Salário', valor: 300_000, data: '2026-12-20' })]);
    expect(r.porDia).toBe(1_304); // 30.000 / 23 dias, até 19/01
    await fixa('despesa', 'Luz', 0, 3, { valor: null, valorVariavel: true });
    expect((await porDia()).motivos).toEqual(['renda_atrasada', 'conta_sem_valor']);
  });
});

describe('posso comprar isso?', () => {
  const simular = (corpo: Parameters<typeof ana.certo<'simularCompra'>>[1] extends { corpo: infer C } | undefined ? C : never) => ana.certo('simularCompra', { corpo });

  it('cabe apertado, não cabe e quando passa a caber', async () => {
    await exemplo();
    const apertado = await simular({ valor: 15_000, contaId: ana.contaId });
    expect(apertado).toMatchObject({
      veredito: 'apertado', motivos: ['sobra_pouco'], piorDia: { data: '2027-01-05', semCompra: 20_000, comCompra: 5_000 }, porDia: { antes: 1_818, depois: 454 },
      primeiraParcela: { valor: 15_000, data: HOJE },
    });
    expect(apertado.explicacao).toContain('ainda sobram R$ 50,00');

    const naoCabe = await simular({ valor: 25_000, contaId: ana.contaId });
    expect(naoCabe).toMatchObject({ veredito: 'nao_cabe', motivos: ['caixa_negativo'], piorDia: { comCompra: -5_000 } });
    expect(naoCabe.comparacao.primeiraQueCabe).toBe('2027-01-08');
    expect(naoCabe.explicacao).toBe('Faltariam R$ 50,00 em 05/01. Se esperar até 08/01, ela cabe.');
    // Simular não grava nada.
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);
  });

  it('parcelada no cartão: sai no vencimento de cada fatura', async () => {
    await exemplo(200_000);
    const cartao = await novoCartao();
    const r = await simular({ descricao: 'TV', valor: 30_000, parcelas: 3, cartaoId: cartao.id });
    expect(r).toMatchObject({ veredito: 'cabe', motivos: [], primeiraParcela: { valor: 10_000, data: '2027-01-27' } });
    expect(r.meses.slice(0, 5).map((m) => [m.mes, m.saidaDaCompra, m.semCompra.saldoFinal, m.comCompra.saldoFinal])).toEqual([
      ['2026-12', 0, 200_000, 200_000],
      ['2027-01', 10_000, 420_000, 410_000],
      ['2027-02', 10_000, 640_000, 620_000],
      ['2027-03', 10_000, 860_000, 830_000],
      ['2027-04', 0, 1_080_000, 1_050_000],
    ]);
  });

  it('falta de limite, limite do mês e contas que já ficavam no vermelho', async () => {
    await exemplo(200_000);
    const pequeno = await novoCartao({ limite: 20_000 });
    const grande = await novoCartao({ nome: 'Inter' });
    expect(await simular({ valor: 30_000, cartaoId: pequeno.id })).toMatchObject({ veredito: 'nao_cabe', motivos: ['sem_limite_no_cartao'] });
    await ana.certo('mudarLimites', { corpo: { limites: [{ categoriaId: null, valor: 50_000 }] } });
    expect(await simular({ valor: 60_000, cartaoId: grande.id })).toMatchObject({ veredito: 'apertado', motivos: ['passa_do_limite_mensal'] });
    await ana.certo('mudarLimites', { corpo: { limites: [{ categoriaId: null, valor: null }, { categoriaId: ana.cat('Compras'), valor: 5_000 }] } });
    expect(await simular({ valor: 6_000, cartaoId: grande.id, categoriaId: ana.cat('Compras') })).toMatchObject({ motivos: ['passa_do_limite_da_categoria'] });

    await comSaldo(50_000);
    const vermelho = await simular({ valor: 1_000 });
    expect(vermelho.veredito).toBe('nao_cabe');
    expect(vermelho.motivos).toContain('ja_ficava_negativo');
    // R$ 500,00 e aluguel de R$ 800,00 no dia 5: acaba nesse dia, com ou sem a compra.
    expect(vermelho.acabaEm).toEqual({ semCompra: '2027-01-05', comCompra: '2027-01-05' });
    expect(vermelho.explicacao).toBe('No ritmo de agora, o dinheiro acabaria em 05/01, mesmo sem esta compra. Se esperar até 08/01, ela cabe.');
    expect((await simular({ valor: 60_000 })).explicacao).toBe('No ritmo de agora, o dinheiro acabaria em 05/01, mesmo sem esta compra. Com ela, acabaria hoje. Se esperar até 08/01, ela cabe.');
  });

  it('data longe leva o ano, e o que sai do vale não conta como gasto do caixa', async () => {
    // R$ 1.000,00 e saem R$ 90,00 por mês: a 12ª, em dezembro de 2027, já não cabe.
    await comSaldo(100_000);
    await ana.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Clube', valor: 9_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 }, contaId: ana.contaId } });
    const longe = await simular({ valor: 2_000 });
    expect(longe).toMatchObject({ veredito: 'nao_cabe', motivos: ['ja_ficava_negativo'], acabaEm: { semCompra: '2027-12-05', comCompra: '2027-11-05' } });
    expect(longe.explicacao).toBe('No ritmo de agora, o dinheiro acabaria em 05/12/2027, mesmo sem esta compra. Com ela, acabaria em 05/11/2027.');

    const { conta: vale } = await ana.certo('criarConta', { corpo: { nome: 'Vale', tipo: 'vale', saldoInicial: 50_000, incluirNoSaldo: false } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Mercado', valor: 28_000, data: HOJE, contaId: vale.id } });
    expect((await simular({ valor: 1_000 })).gastoMedio.porDia).toBe(0);
    await gastar('Mercado', 14_000);
    expect((await simular({ valor: 1_000 })).gastoMedio.porDia).toBe(1_000);
  });

  it('compra no vale olha só o vale, e não mexe no quanto posso gastar', async () => {
    await exemplo();
    const { conta: vale } = await ana.certo('criarConta', { corpo: { nome: 'Vale', tipo: 'vale', saldoInicial: 30_000, incluirNoSaldo: false } });
    const comprar = (valor: number, contaId: string) => ana.certo('simularCompra', { corpo: { valor, contaId, data: '2026-12-28' } });
    const cabe = await comprar(12_000, vale.id);
    expect(cabe).toMatchObject({ veredito: 'cabe', piorDia: { data: '2026-12-28', semCompra: 30_000, comCompra: 18_000 }, porDia: { antes: 1_818, depois: 1_818 }, provisorio: false, gastoMedio: { porDia: 0 } });
    expect(cabe.explicacao).toBe('No dia mais apertado (hoje), ainda sobram R$ 180,00. Olhei só o dinheiro da conta Vale, que fica fora do seu saldo.');
    expect(await comprar(40_000, vale.id)).toMatchObject({ veredito: 'nao_cabe', piorDia: { comCompra: -10_000 } });
    // O vale que cai todo dia 5 conta para o vale, e não vira renda do caixa.
    await fixa('receita', 'Vale do mês', 50_000, 5, { contaId: vale.id });
    expect((await comprar(40_000, vale.id)).comparacao.primeiraQueCabe).toBe('2027-01-05');
    expect((await comprar(12_000, ana.contaId)).porDia).toMatchObject({ antes: 1_818, depois: 727 });
  });

  it('desconta o gasto médio do dia a dia e avisa quando há pouco histórico', async () => {
    await comSaldo(100_000);
    await gastar('Mercado', 14_000);
    const r = await simular({ valor: 1_000 });
    // Um dia de história conta como 14: R$ 10,00 por dia.
    expect(r.gastoMedio).toEqual({ porDia: 1_000, dias: 1, provisorio: true });
    expect(r.provisorio).toBe(true);
    // A fatura que o cartão já tinha antes do app é uma dívida antiga, não um gasto de hoje.
    await novoCartao({ faturasEmAndamento: [{ valor: 45_000 }, { ref: '2026-12', valor: 30_000 }] });
    const { gastoMedio } = await ana.certo('projecao');
    expect(gastoMedio).toEqual({ porDia: 1_000, dias: 1, provisorio: true });
  });

  it('a projeção desconta o gasto médio até o fim de cada mês', async () => {
    await comSaldo(100_000);
    await gastar('Mercado', 14_000);
    const { meses, gastoMedio } = await ana.certo('projecao');
    expect(gastoMedio.porDia).toBe(1_000);
    expect(meses[0]).toMatchObject({ mes: '2026-12', saldoFinal: 86_000, saldoFinalComGastoMedio: 82_000 }); // de 28 a 31
  });

  it('recusa pedido sem sentido', async () => {
    const campos = async (corpo: object) => Object.keys((await ana.erro('simularCompra', 400, 'dados_invalidos', { corpo })).campos ?? {});
    expect(await campos({ valor: 0 })).toEqual(['valor']);
    expect(await campos({ valor: 100, parcelas: 361 })).toEqual(['parcelas']);
    expect(await campos({ valor: 5, parcelas: 10 })).toEqual(['valor']);
    expect(await campos({ valor: 100, data: '2026-12-01' })).toEqual(['data']);
    expect(await campos({ valor: 100, data: '2028-12-01' })).toEqual(['data']);
  });
});

describe('projeção e calendário', () => {
  it('12 meses com o menor saldo de cada um', async () => {
    await exemplo();
    const { meses, saldoHoje } = await ana.certo('projecao');
    expect(saldoHoje).toBe(100_000);
    expect(meses).toHaveLength(12);
    expect(meses[0]).toMatchObject({ mes: '2026-12', saldoInicial: 100_000, entradas: 0, saidas: 0, saldoFinal: 100_000 });
    expect(meses[1]).toMatchObject({ mes: '2027-01', entradas: 300_000, saidas: 80_000, porTipo: { contas: 80_000, faturas: 0, emprestimos: 0 }, saldoFinal: 320_000, menorSaldo: { valor: 20_000, data: '2027-01-05' } });
    expect(meses[11]).toMatchObject({ mes: '2027-11', saldoFinal: 100_000 + 11 * 220_000 });
  });

  it('calendário: o que aconteceu, o que vai acontecer e o saldo de cada dia', async () => {
    await exemplo();
    await gastar('Mercado', 5_000);
    await gastar('Padaria', 1_000, { data: '2026-12-10' });
    const dezembro = (await ana.certo('calendario')).dias;
    expect(dezembro).toHaveLength(31);
    const dia = (d: string) => dezembro.find((x) => x.data === d);
    expect(dia('2026-12-09')).toMatchObject({ saldo: 100_000 });
    expect(dia('2026-12-10')).toMatchObject({ sai: 1_000, saldo: 99_000, previsto: false });
    expect(dia(HOJE)).toMatchObject({ sai: 5_000, entra: 0, saldo: 94_000 });
    expect(dia('2026-12-31')).toMatchObject({ saldo: 94_000, previsto: true });

    const janeiro = (await ana.certo('calendario', { busca: { mes: '2027-01' } })).dias;
    expect(janeiro.find((x) => x.data === '2027-01-05')).toMatchObject({ sai: 80_000, saldo: 14_000, movimentos: [{ descricao: 'Aluguel', realizado: false, tipo: 'conta_fixa' }] });
    expect(janeiro.find((x) => x.data === '2027-01-08')).toMatchObject({ entra: 300_000, saldo: 314_000 });
    expect(janeiro.at(-1)).toMatchObject({ data: '2027-01-31', saldo: 314_000 });
    await ana.erro('calendario', 400, 'dados_invalidos', { busca: { mes: '2035-01' } });
  });
});

describe('limites e 50/30/20', () => {
  it('avisa em 80% e em 100%, e a filha soma na mãe', async () => {
    const mae = ana.cat('Comer fora');
    await ana.certo('mudarLimites', { corpo: { limites: [{ categoriaId: null, valor: 20_000 }, { categoriaId: mae, valor: 10_000 }] } });
    await gastar('Almoço', 5_000, { categoriaId: mae });
    await gastar('Jantar', 3_000, { categoriaId: ana.cat('Restaurante') });
    let p = await ana.certo('planejamento');
    expect(p.limites).toEqual([{ categoriaId: mae, limite: 10_000, gasto: 8_000, resta: 2_000, porcentagem: 80, alerta: 'atencao' }]);
    expect(p.limiteGeral).toMatchObject({ gasto: 8_000, porcentagem: 40, alerta: 'tranquilo' });
    expect(p.gastoPorCategoria).toEqual([{ categoriaId: mae, total: 8_000, mediaTresMeses: 0 }]);
    // Conta prevista para este mês também pesa no limite.
    await fixa('despesa', 'Internet', 12_000, 30);
    p = await ana.certo('planejamento');
    expect(p.limiteGeral).toMatchObject({ gasto: 20_000, resta: 0, porcentagem: 100, alerta: 'estourou' });
    expect((await ana.certo('avisos')).avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(['limite_estourado', 'limite_atencao']));

    await ana.certo('mudarLimites', { corpo: { limites: [{ categoriaId: mae, valor: null }] } });
    expect((await ana.certo('planejamento')).limites).toEqual([]);
    await ana.erro('mudarLimites', 400, 'dados_invalidos', { corpo: { limites: [{ categoriaId: ana.cat('Salário'), valor: 100 }] } });

    // O limite de uma categoria arquivada some junto com ela, e volta com ela.
    await ana.certo('mudarLimites', { corpo: { limites: [{ categoriaId: mae, valor: 10_000 }] } });
    await ana.certo('mudarCategoria', { parametros: { id: mae }, corpo: { arquivada: true } });
    expect((await ana.certo('planejamento')).limites).toEqual([]);
    await ana.certo('mudarCategoria', { parametros: { id: mae }, corpo: { arquivada: false } });
    expect((await ana.certo('planejamento')).limites).toHaveLength(1);
  });

  it('reparte a renda, e o que foi guardado conta como poupança', async () => {
    await receber(300_000);
    await gastar('Aluguel', 90_000, { categoriaId: ana.cat('Aluguel ou prestação') });
    await gastar('Cinema', 30_000, { categoriaId: ana.cat('Cinema, shows e festas') });
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Viagem', guardado: 100_000 } });
    await ana.certo('moverReserva', { parametros: { id: reserva.id }, corpo: { tipo: 'guardar', valor: 70_000 } });
    await ana.certo('moverReserva', { parametros: { id: reserva.id }, corpo: { tipo: 'retirar', valor: 10_000 } });
    const { regra } = await ana.certo('planejamento');
    expect(regra).toEqual({
      renda: 300_000,
      guardadoNoMes: 60_000,
      fatias: [
        { grupo: 'necessidade', ideal: 50, valorIdeal: 150_000, gasto: 90_000, porcentagem: 30, resta: 60_000 },
        { grupo: 'desejo', ideal: 30, valorIdeal: 90_000, gasto: 30_000, porcentagem: 10, resta: 60_000 },
        { grupo: 'poupanca', ideal: 20, valorIdeal: 60_000, gasto: 60_000, porcentagem: 20, resta: 0 },
      ],
    });
  });
});

describe('início e análises', () => {
  it('compara com o mesmo pedaço do mês passado e anda pelos meses', async () => {
    await gastar('A', 10_000, { data: '2026-11-10' });
    await gastar('B', 5_000, { data: '2026-11-29' });
    await gastar('C', 7_000, { data: '2026-12-05' });
    const dezembro = await ana.certo('inicio');
    expect(dezembro.gastos).toMatchObject({ total: 7_000, ateHoje: 7_000, mesAnterior: 15_000, mesAnteriorAteHoje: 10_000 });
    expect(dezembro.ultimos.map((l) => l.descricao)).toEqual(['C', 'B', 'A']);
    expect(dezembro.passos).toEqual({ renda: false, contasFixas: false, cartao: false, limite: false, lancamento: true });
    const novembro = await ana.certo('inicio', { busca: { mes: '2026-11' } });
    expect(novembro).toMatchObject({ mes: '2026-11', gastos: { total: 15_000, ateHoje: 15_000, mesAnterior: 0 } });
    // O saldo é sempre o de hoje.
    expect(novembro.saldo).toEqual(dezembro.saldo);
  });

  it('conta nova: tudo zerado e nada quebra', async () => {
    const i = await ana.certo('inicio');
    expect(i).toMatchObject({ saldo: { total: 0 }, gastos: { total: 0 }, limite: null, faturas: [], ultimos: [], passos: { lancamento: false } });
    const a = await ana.certo('analises');
    expect(a.resumo).toEqual(['Ainda não há nada anotado em dezembro.']);
    expect((await ana.certo('projecao')).meses).toHaveLength(12);
  });

  it('análises batem com a soma feita à mão', async () => {
    const mercado = ana.cat('Mercado');
    const comerFora = ana.cat('Comer fora');
    const restaurante = ana.cat('Restaurante');
    await gastar('Mercado do Bairro', 6_000, { data: '2026-11-10', categoriaId: mercado });
    await gastar('Mercado do Bairro', 10_000, { data: '2026-12-05', categoriaId: mercado });
    await gastar('MERCADO DO BAIRRO 22', 5_000, { data: '2026-12-12', categoriaId: mercado });
    await gastar('Cantina', 4_000, { data: '2026-12-07', categoriaId: restaurante });
    await gastar('Lanche', 1_000, { data: '2026-12-08', categoriaId: comerFora });
    await receber(50_000);
    const a = await ana.certo('analises');
    expect(a.categorias).toEqual([
      { categoriaId: mercado, total: 15_000, porcentagem: 75, mesAnterior: 6_000, filhas: [] },
      {
        categoriaId: comerFora, total: 5_000, porcentagem: 25, mesAnterior: 0,
        filhas: [
          { categoriaId: restaurante, total: 4_000, porcentagem: 80, mesAnterior: 0 },
          { categoriaId: comerFora, total: 1_000, porcentagem: 20, mesAnterior: 0 },
        ],
      },
    ]);
    expect(a.evolucao.map((m) => m.mes)).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(a.evolucao.slice(-2)).toEqual([{ mes: '2026-11', gastos: 6_000, entradas: 0, sobra: -6_000 }, { mes: '2026-12', gastos: 20_000, entradas: 50_000, sobra: 30_000 }]);
    expect(a.evolucaoPorCategoria[0]).toEqual({ categoriaId: mercado, totais: [0, 0, 0, 0, 6_000, 15_000] });
    expect(a.acumulado.atual).toHaveLength(28);
    expect([a.acumulado.atual[3], a.acumulado.atual[4], a.acumulado.atual[27]]).toEqual([0, 10_000, 20_000]);
    expect(a.acumulado.anterior).toHaveLength(30);
    expect(a.porDiaDaSemana).toEqual([0, 4_000, 1_000, 0, 0, 0, 15_000]);
    expect(a.estabelecimentos[0]).toMatchObject({ total: 15_000, quantidade: 2 });
    expect(a.resumo[0]).toBe('Em dezembro, seus gastos somam R$ 200,00.');
    expect(a.resumo.join(' ')).toContain('Mercado: R$ 150,00, 75% do total');
    expect((await ana.certo('analises', { busca: { meses: '3' } })).evolucao).toHaveLength(3);
    await ana.erro('analises', 400, 'dados_invalidos', { busca: { meses: '99' } });
  });
});

describe('valores no teto', () => {
  it('a soma passa do maior valor de uma anotação e nenhuma tela para de abrir', async () => {
    const TETO = 99_999_999_999;
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: TETO, saldoInicialData: HOJE } });
    await receber(TETO);
    await gastar('Reforma', TETO);
    const cartao = await novoCartao({ limite: TETO });
    const { lancamentos: [compra] } = await gastar('Casa', TETO, { cartaoId: cartao.id });
    await gastar('Carro', TETO, { cartaoId: cartao.id, parcelas: { quantidade: 360 } });
    const { recorrencia } = await fixa('despesa', 'Aluguel', TETO, 5);
    await fixa('receita', 'Salário', TETO, 8);
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Sonho', meta: TETO, guardado: TETO } });
    const { emprestimo } = await ana.certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Bia', valor: TETO, contaId: null } });
    await ana.certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Leo', valor: TETO, contaId: null } });
    await receber(TETO);

    expect((await ana.certo('listarContas')).saldo.bruto).toBe(2 * TETO);
    expect((await ana.certo('listarEmprestimos')).totais.meDevem).toBe(2 * TETO);
    expect(recorrencia.porAno).toBe(12 * TETO);
    // O teste confere cada resposta com o contrato: aqui basta abrir.
    for (const nome of ['inicio', 'avisos', 'listarCartoes', 'listarLancamentos', 'listarRecorrencias', 'planejamento', 'projecao', 'calendario', 'listarReservas', 'analises', 'baixarDados'] as const) await ana.certo(nome);
    await ana.certo('extratoDaConta', { parametros: { id: ana.contaId } });
    await ana.certo('verFatura', { parametros: { id: cartao.id, ref: compra?.faturaRef ?? '' } });
    await ana.certo('verReserva', { parametros: { id: reserva.id } });
    await ana.certo('verEmprestimo', { parametros: { id: emprestimo.id } });
    await ana.certo('exportar', { busca: { formato: 'linhas' } });
    await ana.certo('simularCompra', { corpo: { valor: TETO } });

    // O que a pessoa digita continua com teto.
    await ana.erro('criarLancamento', 400, 'dados_invalidos', { corpo: { tipo: 'despesa', descricao: 'Demais', valor: TETO + 1, data: HOJE } });
    await ana.erro('mudarConta', 400, 'dados_invalidos', { parametros: { id: ana.contaId }, corpo: { saldoInicial: -TETO - 1 } });
  });
});
