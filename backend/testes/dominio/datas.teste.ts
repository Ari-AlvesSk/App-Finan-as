import { describe, expect, it } from 'vitest';
import {
  dataNoMes,
  dataValida,
  diaDaSemana,
  diasEntre,
  formatarData,
  fusoValido,
  hojeNoFuso,
  listaDeMeses,
  mesValido,
  mesesEntre,
  nomeDoMes,
  somarDias,
  somarMeses,
  somarMesesNaData,
  ultimoDia,
} from '../../src/dominio/datas.ts';
import { ehDiaUtil, ehFeriadoNacional, enesimoDiaUtil, pascoa } from '../../src/dominio/diasUteis.ts';

describe('datas', () => {
  it('valida datas de verdade', () => {
    expect(dataValida('2026-12-28')).toBe(true);
    expect(dataValida('2024-02-29')).toBe(true);
    expect(dataValida('2026-02-29')).toBe(false);
    expect(dataValida('2026-02-30')).toBe(false);
    expect(dataValida('2026-13-01')).toBe(false);
    expect(dataValida('28/12/2026')).toBe(false);
    expect(dataValida('2026-1-1')).toBe(false);
    expect(dataValida('1999-12-31')).toBe(false);
    expect(mesValido('2026-12')).toBe(true);
    expect(mesValido('2026-00')).toBe(false);
  });

  it('dia que não existe no mês cai no último dia', () => {
    expect(dataNoMes('2027-02', 31)).toBe('2027-02-28');
    expect(dataNoMes('2028-02', 31)).toBe('2028-02-29');
    expect(dataNoMes('2027-04', 31)).toBe('2027-04-30');
    expect(dataNoMes('2027-01', 31)).toBe('2027-01-31');
  });

  it('soma meses sempre a partir da data original', () => {
    expect([0, 1, 2, 3].map((n) => somarMesesNaData('2027-01-31', n))).toEqual([
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('vira o ano para frente e para trás', () => {
    expect(somarMeses('2026-12', 1)).toBe('2027-01');
    expect(somarMeses('2027-01', -1)).toBe('2026-12');
    expect(somarMeses('2026-03', -27)).toBe('2023-12');
    expect(mesesEntre('2026-11', '2027-02')).toBe(3);
    expect(listaDeMeses('2026-11', '2027-02')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']);
    expect(somarDias('2026-12-28', 29)).toBe('2027-01-26');
    expect(diasEntre('2026-12-28', '2027-01-07')).toBe(10);
    expect(ultimoDia('2027-02')).toBe('2027-02-28');
  });

  it('sabe o dia da semana', () => {
    expect(diaDaSemana('2026-12-28')).toBe(1);
    expect(diaDaSemana('2026-11-01')).toBe(0);
    expect(diaDaSemana('2027-05-01')).toBe(6);
  });

  it('escreve em português', () => {
    expect(formatarData('2026-12-05')).toBe('05/12/2026');
    expect(nomeDoMes('2027-03')).toBe('março de 2027');
    expect(nomeDoMes('2027-03', false)).toBe('março');
  });
});

describe('hoje é do fuso da pessoa', () => {
  it('23h30 em São Paulo já é outro dia em UTC, mas continua sendo o mesmo dia para a pessoa', () => {
    const instante = new Date('2026-12-29T02:30:00Z');
    expect(hojeNoFuso(instante, 'America/Sao_Paulo')).toBe('2026-12-28');
    expect(hojeNoFuso(instante, 'UTC')).toBe('2026-12-29');
  });

  it('vale para os outros fusos do Brasil', () => {
    const instante = new Date('2027-01-01T03:30:00Z');
    expect(hojeNoFuso(instante, 'America/Sao_Paulo')).toBe('2027-01-01');
    expect(hojeNoFuso(instante, 'America/Manaus')).toBe('2026-12-31');
    expect(hojeNoFuso(instante, 'America/Rio_Branco')).toBe('2026-12-31');
    expect(hojeNoFuso(instante, 'America/Noronha')).toBe('2027-01-01');
  });

  it('recusa fuso inventado', () => {
    expect(fusoValido('America/Sao_Paulo')).toBe(true);
    expect(fusoValido('Marte/Cratera')).toBe(false);
    expect(fusoValido('../../etc')).toBe(false);
    expect(fusoValido('')).toBe(false);
  });
});

describe('feriados e dias úteis', () => {
  it('acha a Páscoa e a Sexta-feira Santa', () => {
    expect(pascoa(2026)).toBe('2026-04-05');
    expect(pascoa(2027)).toBe('2027-03-28');
    expect(ehFeriadoNacional('2026-04-03')).toBe(true);
    expect(ehFeriadoNacional('2027-03-26')).toBe(true);
  });

  it.each([
    '2026-01-01',
    '2026-04-21',
    '2026-05-01',
    '2026-09-07',
    '2026-10-12',
    '2026-11-02',
    '2026-11-15',
    '2026-11-20',
    '2026-12-25',
  ])('%s é feriado nacional', (data) => {
    expect(ehFeriadoNacional(data)).toBe(true);
    expect(ehDiaUtil(data, true)).toBe(false);
  });

  // Tabela da especificação, seção 4.5.
  it.each([
    ['2026-11', '2026-11-06', '2026-11-09'],
    ['2026-12', '2026-12-04', '2026-12-07'],
    ['2027-01', '2027-01-07', '2027-01-08'],
    ['2027-05', '2027-05-07', '2027-05-07'],
  ])('5º dia útil de %s: %s contando sábado, %s sem contar', (mes, comSabado, semSabado) => {
    expect(enesimoDiaUtil(mes, 5, true)).toBe(comSabado);
    expect(enesimoDiaUtil(mes, 5, false)).toBe(semSabado);
  });

  it('por padrão conta o sábado', () => {
    expect(enesimoDiaUtil('2026-11', 5)).toBe('2026-11-06');
  });

  it('se a sexta também é feriado, volta até o dia útil anterior', () => {
    // Abril de 2011: o 18º dia útil caiu no sábado 23. A sexta 22 foi Sexta-feira Santa e a
    // quinta 21, Tiradentes. Volta para a quarta 20.
    expect(enesimoDiaUtil('2011-04', 18, true)).toBe('2011-04-20');
  });

  it('mês com menos dias úteis do que o pedido usa o último', () => {
    expect(enesimoDiaUtil('2027-02', 25, false)).toBe('2027-02-26');
  });
});
