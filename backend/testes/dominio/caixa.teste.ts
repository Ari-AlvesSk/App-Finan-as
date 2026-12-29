import { describe, expect, it } from 'vitest';
import {
  type CenarioDaCompra,
  type CompromissoPrevisto,
  avaliarCompra,
  cabeNaFatura,
  calcularGastoMedio,
  calcularPorDia,
  comGastoMedio,
  compararMeses,
  folgaMinima,
  horizontePorDia,
  montarCalendario,
  prepararEventos,
  projetarMeses,
  saidasDaCompra,
  serieDeSaldos,
  tabelaPorMes,
} from '../../src/dominio/caixa.ts';
import { diasEntre, mesDe } from '../../src/dominio/datas.ts';

const HOJE = '2026-12-28';

const compromisso = (data: string, valor: number, extra: Partial<CompromissoPrevisto> = {}): CompromissoPrevisto => ({
  data,
  valor,
  tipo: valor > 0 ? 'renda' : 'conta',
  descricao: 'x',
  estimado: false,
  origem: { tipo: 'lancamento', id: 'x', detalhe: null },
  ...extra,
});

describe('quanto posso gastar por dia (seção 4.6)', () => {
  const eventosDoExemplo = [compromisso('2027-01-05', -80_000), compromisso('2027-01-08', 300_000)];

  it('exemplo obrigatório: R$ 18,18 por dia, dia mais apertado 07/01/2027', () => {
    const { eventos } = prepararEventos(eventosDoExemplo, HOJE, horizontePorDia(HOJE));
    expect(calcularPorDia(100_000, eventos, HOJE)).toEqual({
      porDia: 1818,
      falta: 0,
      diaMaisApertado: { data: '2027-01-07', saldo: 20_000, dias: 11 },
      ate: '2027-01-26',
    });
  });

  it('gastando isso todo dia, a conta nunca fica negativa; com um centavo a mais, fica', () => {
    const ate = horizontePorDia(HOJE);
    const { eventos } = prepararEventos(eventosDoExemplo, HOJE, ate);
    const serie = serieDeSaldos(100_000, eventos, HOJE, ate);
    const { porDia } = calcularPorDia(100_000, eventos, HOJE, ate);
    expect(Math.min(...comGastoMedio(serie, porDia))).toBeGreaterThanOrEqual(0);
    expect(Math.min(...comGastoMedio(serie, porDia + 1))).toBeLessThan(0);
  });

  it('o horizonte vai até hoje + 29 dias ou o fim do mês, o que for mais longe', () => {
    expect(horizontePorDia('2026-12-28')).toBe('2027-01-26');
    expect(horizontePorDia('2026-12-01')).toBe('2026-12-31');
    expect(horizontePorDia('2026-12-02')).toBe('2026-12-31');
    expect(horizontePorDia('2027-02-01')).toBe('2027-03-02');
  });

  it('sem nenhum compromisso, divide o saldo pelos dias do horizonte', () => {
    const r = calcularPorDia(100_000, [], HOJE);
    expect(r.porDia).toBe(Math.floor(100_000 / 30));
    expect(r.diaMaisApertado).toEqual({ data: '2027-01-26', saldo: 100_000, dias: 30 });
  });

  it('se fica negativo, mostra zero e quanto falta no pior dia', () => {
    const { eventos } = prepararEventos(
      [compromisso('2026-12-30', -110_000), compromisso('2027-01-10', -50_000), compromisso('2027-01-20', 500_000)],
      HOJE,
      horizontePorDia(HOJE),
    );
    const r = calcularPorDia(100_000, eventos, HOJE);
    expect(r.porDia).toBe(0);
    expect(r.falta).toBe(60_000);
    expect(r.diaMaisApertado).toEqual({ data: '2027-01-10', saldo: -60_000, dias: 14 });
  });

  it('saldo que zera em algum dia dá zero por dia, sem faltar nada', () => {
    const r = calcularPorDia(80_000, prepararEventos([compromisso('2027-01-05', -80_000)], HOJE, horizontePorDia(HOJE)).eventos, HOJE);
    expect(r.porDia).toBe(0);
    expect(r.falta).toBe(0);
    expect(r.diaMaisApertado.data).toBe('2027-01-05');
  });

  it('conta atrasada conta como hoje; renda atrasada não entra e é devolvida para o aviso', () => {
    const ate = horizontePorDia(HOJE);
    const { eventos, rendasAtrasadas } = prepararEventos(
      [compromisso('2026-12-20', -30_000), compromisso('2026-12-24', 200_000)],
      HOJE,
      ate,
    );
    expect(eventos).toHaveLength(1);
    expect(eventos[0]).toMatchObject({ data: HOJE, dataOriginal: '2026-12-20', atrasado: true, valor: -30_000 });
    expect(rendasAtrasadas).toHaveLength(1);
    expect(serieDeSaldos(100_000, eventos, HOJE, ate)[0]).toBe(70_000);
  });

  it('renda marcada para hoje entra na conta de hoje', () => {
    const { eventos } = prepararEventos([compromisso(HOJE, 50_000)], HOJE, horizontePorDia(HOJE));
    expect(serieDeSaldos(0, eventos, HOJE, horizontePorDia(HOJE))[0]).toBe(50_000);
  });
});

describe('gasto médio do dia a dia', () => {
  it('divide pelos dias de histórico, até 90', () => {
    expect(calcularGastoMedio(90_000, '2026-01-01', HOJE)).toEqual({ porDia: 1000, dias: 90, provisorio: false });
    expect(calcularGastoMedio(30_000, '2026-11-29', HOJE)).toEqual({ porDia: 1000, dias: 30, provisorio: false });
  });

  it('com menos de 14 dias de histórico avisa que é provisório', () => {
    expect(calcularGastoMedio(14_000, HOJE, HOJE)).toEqual({ porDia: 1000, dias: 1, provisorio: true });
    expect(calcularGastoMedio(14_000, '2026-12-15', HOJE)).toEqual({ porDia: 1000, dias: 14, provisorio: false });
    expect(calcularGastoMedio(0, null, HOJE)).toEqual({ porDia: 0, dias: 0, provisorio: true });
  });
});

const cenario = (extra: Partial<CenarioDaCompra> & { saldo?: number; eventos?: CompromissoPrevisto[]; media?: number } = {}): CenarioDaCompra => {
  const ate = extra.ate ?? '2027-12-31';
  const { eventos } = prepararEventos(extra.eventos ?? [], HOJE, ate);
  return {
    hoje: HOJE,
    ate,
    serieBase: comGastoMedio(serieDeSaldos(extra.saldo ?? 500_000, eventos, HOJE, ate), extra.media ?? 0),
    rendaMensal: 300_000,
    cartao: null,
    limiteMensal: null,
    limiteDaCategoria: null,
    gastoDoMes: () => ({ geral: 0, categoria: 0 }),
    competencia: (p) => mesDe(p.data),
    ...extra,
  };
};

describe('posso comprar isso? (seção 4.7)', () => {
  it('folga mínima é 10% da renda, pelo menos R$ 100', () => {
    expect(folgaMinima(300_000)).toBe(30_000);
    expect(folgaMinima(50_000)).toBe(10_000);
    expect(folgaMinima(0)).toBe(10_000);
  });

  it('cabe, cabe apertado e não cabe, à vista', () => {
    const compra = { valor: 100_000, parcelas: 1, data: HOJE };
    expect(avaliarCompra(cenario({ saldo: 500_000 }), compra).veredito).toBe('cabe');
    // Sobra exatamente a folga mínima: ainda cabe. Um centavo a menos já é apertado.
    expect(avaliarCompra(cenario({ saldo: 130_000 }), compra).veredito).toBe('cabe');
    expect(avaliarCompra(cenario({ saldo: 129_999 }), compra)).toMatchObject({ veredito: 'apertado', motivos: ['sobra_pouco'] });
    expect(avaliarCompra(cenario({ saldo: 99_999 }), compra)).toMatchObject({ veredito: 'nao_cabe', motivos: ['caixa_negativo'] });
    // Zerar a conta não é ficar negativo.
    expect(avaliarCompra(cenario({ saldo: 100_000 }), compra).veredito).toBe('apertado');
  });

  it('diz quando já ficava negativo sem a compra', () => {
    const c = cenario({ saldo: 100_000, eventos: [compromisso('2027-01-10', -200_000)] });
    const r = avaliarCompra(c, { valor: 1_000, parcelas: 1, data: HOJE });
    expect(r.veredito).toBe('nao_cabe');
    expect(r.motivos).toContain('ja_ficava_negativo');
    expect(r.piorDia).toEqual({ data: '2027-01-10', semCompra: -100_000, comCompra: -101_000 });
  });

  it('desconta o gasto médio de cada dia', () => {
    // 369 dias até 31/12/2027 x R$ 10 = R$ 3.690 de gasto do dia a dia.
    expect(diasEntre(HOJE, '2027-12-31') + 1).toBe(369);
    const c = cenario({ saldo: 500_000, media: 1000 });
    expect(avaliarCompra(c, { valor: 100_000, parcelas: 1, data: HOJE }).piorDia.comCompra).toBe(500_000 - 369_000 - 100_000);
    expect(avaliarCompra(c, { valor: 140_000, parcelas: 1, data: HOJE }).veredito).toBe('nao_cabe');
  });

  it('no cartão, cada parcela sai no vencimento da fatura', () => {
    const saidas = saidasDaCompra(
      { valor: 10_000, parcelas: 3, data: '2026-12-28' },
      { diaFechamento: 28, diaVencimento: 5, compraNoFechamentoEntra: false },
    );
    expect(saidas.map((s) => [s.valor, s.data, s.faturaRef])).toEqual([
      [3334, '2027-02-05', '2027-02'],
      [3333, '2027-03-05', '2027-03'],
      [3333, '2027-04-05', '2027-04'],
    ]);
  });

  it('sem limite no cartão não cabe, mesmo com dinheiro na conta', () => {
    const cartao = {
      diaFechamento: 28,
      diaVencimento: 5,
      compraNoFechamentoEntra: false,
      limiteDisponivelEm: () => 50_000,
    };
    const r = avaliarCompra(cenario({ saldo: 5_000_000, cartao }), { valor: 60_000, parcelas: 6, data: HOJE });
    expect(r).toMatchObject({ veredito: 'nao_cabe', motivos: ['sem_limite_no_cartao'] });
    expect(avaliarCompra(cenario({ saldo: 5_000_000, cartao }), { valor: 50_000, parcelas: 6, data: HOJE }).veredito).toBe('cabe');
  });

  it('estourar o limite mensal ou da categoria deixa apertado', () => {
    const c = cenario({
      saldo: 5_000_000,
      limiteMensal: 200_000,
      limiteDaCategoria: 50_000,
      gastoDoMes: () => ({ geral: 150_000, categoria: 45_000 }),
    });
    expect(avaliarCompra(c, { valor: 4_000, parcelas: 1, data: HOJE }).veredito).toBe('cabe');
    expect(avaliarCompra(c, { valor: 6_000, parcelas: 1, data: HOJE })).toMatchObject({
      veredito: 'apertado',
      motivos: ['passa_do_limite_da_categoria'],
    });
    expect(avaliarCompra(c, { valor: 60_000, parcelas: 1, data: HOJE }).motivos).toEqual([
      'passa_do_limite_mensal',
      'passa_do_limite_da_categoria',
    ]);
  });

  it('tabela por mês com e sem a compra', () => {
    const c = cenario({ saldo: 100_000, ate: '2027-02-28', eventos: [compromisso('2027-01-15', 50_000)] });
    expect(tabelaPorMes(c, { valor: 30_000, parcelas: 3, data: '2026-12-30' })).toEqual([
      {
        mes: '2026-12',
        saidaDaCompra: 10_000,
        semCompra: { saldoFinal: 100_000, menorSaldo: 100_000 },
        comCompra: { saldoFinal: 90_000, menorSaldo: 90_000 },
      },
      {
        mes: '2027-01',
        saidaDaCompra: 10_000,
        semCompra: { saldoFinal: 150_000, menorSaldo: 100_000 },
        comCompra: { saldoFinal: 130_000, menorSaldo: 90_000 },
      },
      {
        mes: '2027-02',
        saidaDaCompra: 10_000,
        semCompra: { saldoFinal: 150_000, menorSaldo: 150_000 },
        comCompra: { saldoFinal: 120_000, menorSaldo: 120_000 },
      },
    ]);
  });

  it('comparar meses acha a primeira data em que cabe', () => {
    const c = cenario({
      saldo: 20_000,
      eventos: [compromisso('2027-01-08', 300_000), compromisso('2027-02-05', 300_000)],
    });
    const r = compararMeses(c, { valor: 200_000, parcelas: 1, data: HOJE });
    expect(r.primeiraQueCabe).toBe('2027-01-08');
    expect(r.opcoes[0]).toMatchObject({ mes: '2026-12', veredito: 'nao_cabe' });
    expect(r.opcoes[1]).toMatchObject({ mes: '2027-01', data: '2027-01-08', veredito: 'cabe' });
    expect(r.opcoes.map((o) => o.mes)).toEqual(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05', '2027-06']);
  });

  it('quando não cabe em nenhum dos próximos 6 meses, devolve null', () => {
    const r = compararMeses(cenario({ saldo: 10_000 }), { valor: 200_000, parcelas: 1, data: HOJE });
    expect(r.primeiraQueCabe).toBeNull();
    expect(r.primeiraQueCabeApertado).toBeNull();
  });
});

describe('cabe na próxima fatura', () => {
  const ate = '2027-03-31';

  it('é o menor saldo entre o vencimento e 30 dias depois, limitado ao disponível', () => {
    const { eventos } = prepararEventos(
      [compromisso('2027-01-05', -80_000), compromisso('2027-01-08', 300_000), compromisso('2027-02-20', -150_000)],
      HOJE,
      ate,
    );
    const serie = serieDeSaldos(100_000, eventos, HOJE, ate);
    // De 05/02 a 07/03: cai para 170.000 no dia 20/02.
    expect(cabeNaFatura(serie, HOJE, '2027-02-05', null)).toBe(170_000);
    expect(cabeNaFatura(serie, HOJE, '2027-02-05', 60_000)).toBe(60_000);
    expect(cabeNaFatura(serie, HOJE, '2027-02-05', -10)).toBe(0);
  });

  it('nunca é negativo', () => {
    const { eventos } = prepararEventos([compromisso('2027-01-05', -80_000)], HOJE, ate);
    expect(cabeNaFatura(serieDeSaldos(10_000, eventos, HOJE, ate), HOJE, '2027-02-05', null)).toBe(0);
  });
});

describe('projeção de 12 meses', () => {
  it('encadeia os saldos e separa o que sai por tipo', () => {
    const { eventos } = prepararEventos(
      [
        compromisso('2026-12-30', -20_000),
        compromisso('2027-01-05', -80_000, { tipo: 'conta_fixa' }),
        compromisso('2027-01-08', 300_000),
        compromisso('2027-01-10', -50_000, { tipo: 'fatura' }),
        compromisso('2027-02-10', -10_000, { tipo: 'emprestimo' }),
      ],
      HOJE,
      '2027-11-30',
    );
    const meses = projetarMeses(100_000, eventos, 1000, HOJE);
    expect(meses).toHaveLength(12);
    expect(meses[0]).toEqual({
      mes: '2026-12',
      saldoInicial: 100_000,
      entradas: 0,
      saidas: 20_000,
      porTipo: { contas: 20_000, faturas: 0, emprestimos: 0 },
      saldoFinal: 80_000,
      menorSaldo: { valor: 80_000, data: '2026-12-30' },
      saldoFinalComGastoMedio: 80_000 - 4_000,
    });
    expect(meses[1]).toMatchObject({
      saldoInicial: 80_000,
      entradas: 300_000,
      saidas: 130_000,
      porTipo: { contas: 80_000, faturas: 50_000, emprestimos: 0 },
      saldoFinal: 250_000,
      menorSaldo: { valor: 0, data: '2027-01-05' },
    });
    expect(meses[2]).toMatchObject({ saldoFinal: 240_000, porTipo: { emprestimos: 10_000 } });
    expect(meses[11]?.mes).toBe('2027-11');
  });
});

describe('calendário do dinheiro', () => {
  it('dias passados mostram o saldo real; de hoje em diante, o previsto', () => {
    const { eventos } = prepararEventos([compromisso('2026-12-30', -20_000)], HOJE, '2026-12-31');
    const realizado = (data: string, valor: number) => ({
      data,
      valor,
      descricao: 'y',
      realizado: true,
      tipo: 'movimento' as const,
      atrasado: false,
      origem: null,
    });
    const dias = montarCalendario('2026-12', HOJE, 100_000, [realizado('2026-12-10', -5_000), realizado('2026-12-28', 30_000)], eventos);
    expect(dias).toHaveLength(31);
    const dia = (d: string) => dias.find((x) => x.data === d);
    expect(dia('2026-12-09')).toMatchObject({ saldo: 75_000, previsto: false });
    expect(dia('2026-12-10')).toMatchObject({ saldo: 70_000, sai: 5_000, previsto: false });
    expect(dia('2026-12-27')).toMatchObject({ saldo: 70_000 });
    expect(dia('2026-12-28')).toMatchObject({ saldo: 100_000, entra: 30_000, previsto: true });
    expect(dia('2026-12-30')).toMatchObject({ saldo: 80_000, sai: 20_000, previsto: true });
    expect(dia('2026-12-31')).toMatchObject({ saldo: 80_000 });
  });
});
