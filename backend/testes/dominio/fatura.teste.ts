import { describe, expect, it } from 'vitest';
import {
  type CicloDoCartao,
  datasDaFatura,
  faturaAtrasada,
  faturaDaCompra,
  limiteUsado,
  melhorCartao,
  restanteDaFatura,
  situacaoDaFatura,
} from '../../src/dominio/fatura.ts';
import { dataDeslocada, gerarParcelas, parcelaNoEscopo } from '../../src/dominio/parcelas.ts';
import { somar } from '../../src/dominio/dinheiro.ts';
import { dataDoNumero, numeroDoDia } from '../../src/dominio/datas.ts';

const ciclo = (F: number, V: number, compraNoFechamentoEntra = false): CicloDoCartao => ({
  diaFechamento: F,
  diaVencimento: V,
  compraNoFechamentoEntra,
});

describe('em qual fatura a compra cai (tabela da seção 4.3)', () => {
  it.each([
    [20, 27, '2026-12-19', '2026-12'],
    [20, 27, '2026-12-20', '2027-01'],
    [28, 5, '2026-12-27', '2027-01'],
    [28, 5, '2026-12-28', '2027-02'],
    [31, 10, '2027-02-27', '2027-03'],
    [31, 10, '2027-02-28', '2027-04'],
  ])('F=%i V=%i compra em %s cai na fatura %s', (F, V, compra, fatura) => {
    expect(faturaDaCompra(compra, ciclo(F, V))).toBe(fatura);
  });

  it('com a opção invertida, a compra no dia do fechamento entra na que está fechando', () => {
    expect(faturaDaCompra('2026-12-20', ciclo(20, 27, true))).toBe('2026-12');
    expect(faturaDaCompra('2026-12-21', ciclo(20, 27, true))).toBe('2027-01');
  });

  it('os vencimentos batem com a tabela', () => {
    expect(datasDaFatura('2027-01', ciclo(28, 5)).vencimento).toBe('2027-01-05');
    expect(datasDaFatura('2027-02', ciclo(28, 5)).vencimento).toBe('2027-02-05');
    expect(datasDaFatura('2027-01', ciclo(28, 5)).fechamento).toBe('2026-12-28');
    expect(datasDaFatura('2026-12', ciclo(20, 27)).fechamento).toBe('2026-12-20');
  });

  it('o período da fatura e a fatura da compra sempre concordam, em qualquer ciclo', () => {
    const de = numeroDoDia('2026-01-01');
    for (const F of [1, 5, 15, 28, 29, 30, 31]) {
      for (const V of [1, 5, 10, 15, 27, 31]) {
        for (const invertido of [false, true]) {
          const c = ciclo(F, V, invertido);
          let anterior = '';
          for (let i = 0; i < 800; i += 1) {
            const dia = dataDoNumero(de + i);
            const ref = faturaDaCompra(dia, c);
            const datas = datasDaFatura(ref, c);
            expect(dia >= datas.inicio && dia <= datas.fim, `${dia} F${F} V${V} ${ref}`).toBe(true);
            // A fatura nunca anda para trás e nunca pula um mês.
            expect(ref >= anterior).toBe(true);
            anterior = ref;
          }
        }
      }
    }
  });
});

describe('situação da fatura', () => {
  const datas = datasDaFatura('2027-01', ciclo(28, 5)); // compras até 27/12, vence 05/01

  it('aberta, fechada e vencida', () => {
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, datas, '2026-12-27')).toBe('aberta');
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, datas, '2026-12-28')).toBe('fechada');
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, datas, '2027-01-05')).toBe('fechada');
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, datas, '2027-01-06')).toBe('vencida');
  });

  it('paga em parte continua devendo; paga inteira não', () => {
    expect(situacaoDaFatura({ total: 5000, pago: 2000 }, datas, '2026-12-30')).toBe('parcial');
    expect(restanteDaFatura({ total: 5000, pago: 2000 })).toBe(3000);
    expect(faturaAtrasada({ total: 5000, pago: 2000 }, datas, '2027-01-06')).toBe(true);
    expect(situacaoDaFatura({ total: 5000, pago: 5000 }, datas, '2027-01-06')).toBe('paga');
    expect(faturaAtrasada({ total: 5000, pago: 5000 }, datas, '2027-01-06')).toBe(false);
  });

  it('fatura sem nada não vira vencida', () => {
    expect(situacaoDaFatura({ total: 0, pago: 0 }, datas, '2027-01-06')).toBe('fechada');
    expect(situacaoDaFatura({ total: 0, pago: 0 }, datas, '2026-12-20')).toBe('aberta');
  });

  it('com a opção invertida, no dia do fechamento ainda está aberta', () => {
    const inv = datasDaFatura('2027-01', ciclo(28, 5, true));
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, inv, '2026-12-28')).toBe('aberta');
    expect(situacaoDaFatura({ total: 5000, pago: 0 }, inv, '2026-12-29')).toBe('fechada');
  });
});

describe('limite', () => {
  it('ocupa tudo o que ainda não foi pago, inclusive parcelas futuras', () => {
    expect(
      limiteUsado([
        { total: 10000, pago: 10000 },
        { total: 5000, pago: 2000 },
        { total: 3334, pago: 0 },
        { total: 3333, pago: 0 },
      ]),
    ).toBe(3000 + 3334 + 3333);
  });

  it('estorno devolve limite; pagar a mais não cria crédito', () => {
    expect(limiteUsado([{ total: 5000, pago: 0 }, { total: -2000, pago: 0 }])).toBe(3000);
    expect(limiteUsado([{ total: 5000, pago: 6000 }, { total: 1000, pago: 0 }])).toBe(1000);
    expect(limiteUsado([{ total: -2000, pago: 0 }])).toBe(0);
  });
});

describe('melhor cartão para comprar hoje', () => {
  const nu = { id: 'nu', ...ciclo(28, 5), limiteDisponivel: 100000 };
  const inter = { id: 'inter', ...ciclo(10, 17), limiteDisponivel: 50000 };

  it('escolhe o que joga o vencimento mais para a frente', () => {
    // Dia 28: a fatura do nu acabou de fechar, então a compra só vence em 05/02.
    expect(melhorCartao([inter, nu], '2026-12-28')).toEqual({
      id: 'nu',
      ref: '2027-02',
      vencimento: '2027-02-05',
      diasAtePagar: 39,
    });
    // Dia 27: no nu vence em 05/01; no inter, em 17/01.
    expect(melhorCartao([inter, nu], '2026-12-27')?.id).toBe('inter');
  });

  it('pula cartão sem limite e respeita o valor da compra', () => {
    expect(melhorCartao([{ ...nu, limiteDisponivel: 0 }, inter], '2026-12-28')?.id).toBe('inter');
    expect(melhorCartao([nu, inter], '2026-12-28', 80000)?.id).toBe('nu');
    expect(melhorCartao([nu, inter], '2026-12-28', 200000)).toBeNull();
    expect(melhorCartao([{ ...nu, limiteDisponivel: null }], '2026-12-28', 200000)?.id).toBe('nu');
  });
});

describe('parcelas', () => {
  it('R$ 100,00 em 3x no cartão: valores, datas e faturas', () => {
    const primeira = faturaDaCompra('2027-01-31', ciclo(20, 27));
    const parcelas = gerarParcelas({
      valorTotal: 10000,
      quantidade: 3,
      dataDaCompra: '2027-01-31',
      primeiraFatura: primeira,
    });
    expect(parcelas).toEqual([
      { numero: 1, total: 3, valor: 3334, data: '2027-01-31', faturaRef: '2027-02' },
      { numero: 2, total: 3, valor: 3333, data: '2027-02-28', faturaRef: '2027-03' },
      { numero: 3, total: 3, valor: 3333, data: '2027-03-31', faturaRef: '2027-04' },
    ]);
  });

  it('cada parcela em uma fatura, sem repetir nem pular mês, mesmo com datas espremidas em fevereiro', () => {
    const parcelas = gerarParcelas({
      valorTotal: 120000,
      quantidade: 12,
      dataDaCompra: '2026-12-31',
      primeiraFatura: faturaDaCompra('2026-12-31', ciclo(31, 10)),
    });
    expect(parcelas.map((p) => p.faturaRef)).toEqual([
      '2027-02',
      '2027-03',
      '2027-04',
      '2027-05',
      '2027-06',
      '2027-07',
      '2027-08',
      '2027-09',
      '2027-10',
      '2027-11',
      '2027-12',
      '2028-01',
    ]);
    expect(somar(parcelas.map((p) => p.valor))).toBe(120000);
  });

  it('compra já em andamento começa da parcela X de N, com o valor certo de cada uma', () => {
    const parcelas = gerarParcelas({
      valorTotal: 10000,
      quantidade: 3,
      dataDaCompra: '2026-11-15',
      primeiraFatura: '2026-12',
      aPartirDa: 2,
    });
    expect(parcelas).toEqual([
      { numero: 2, total: 3, valor: 3333, data: '2026-12-15', faturaRef: '2027-01' },
      { numero: 3, total: 3, valor: 3333, data: '2027-01-15', faturaRef: '2027-02' },
    ]);
  });

  it('recusa parcela inicial fora do intervalo e valor menor que um centavo por parcela', () => {
    const base = { valorTotal: 10000, quantidade: 3, dataDaCompra: '2026-11-15', primeiraFatura: null };
    expect(() => gerarParcelas({ ...base, aPartirDa: 4 })).toThrow();
    expect(() => gerarParcelas({ ...base, aPartirDa: 0 })).toThrow();
    expect(() => gerarParcelas({ ...base, valorTotal: 2 })).toThrow();
  });

  it('escopo de edição: só esta, esta e as próximas, todas', () => {
    const numeros = [1, 2, 3, 4];
    expect(numeros.filter((n) => parcelaNoEscopo(n, 2, 'esta'))).toEqual([2]);
    expect(numeros.filter((n) => parcelaNoEscopo(n, 2, 'proximas'))).toEqual([2, 3, 4]);
    expect(numeros.filter((n) => parcelaNoEscopo(n, 2, 'todas'))).toEqual(numeros);
    expect(numeros.map((n) => dataDeslocada('2027-02-10', 2, n))).toEqual([
      '2027-01-10',
      '2027-02-10',
      '2027-03-10',
      '2027-04-10',
    ]);
  });
});
