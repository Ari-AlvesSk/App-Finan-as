import { expect, it } from 'vitest';
import { dataFalada, dataNoMes, dataValida, diaDaSemana, diasEntre, hojeNoFuso, mesesEntre, quando, somarDias, somarMeses, somarMesesNaData } from '../src/util/datas.ts';

it('soma e subtrai atravessando o ano', () => {
  expect(somarMeses('2026-12', 1)).toBe('2027-01');
  expect(somarMeses('2026-01', -1)).toBe('2025-12');
  expect(somarMeses('2026-05', -17)).toBe('2024-12');
  expect(mesesEntre('2025-11', '2027-02')).toBe(15);
  expect(somarDias('2026-12-31', 1)).toBe('2027-01-01');
  expect(diasEntre('2026-12-29', '2027-01-05')).toBe(7);
});

it('dia que não existe cai no último do mês', () => {
  expect(dataNoMes('2026-02', 31)).toBe('2026-02-28');
  expect(dataNoMes('2028-02', 31)).toBe('2028-02-29');
  expect(somarMesesNaData('2026-01-31', 1)).toBe('2026-02-28');
  expect(dataValida('2028-02-29')).toBe(true);
  expect(dataValida('2026-02-29')).toBe(false);
  expect(dataValida('2026-13-01')).toBe(false);
});

it('o dia vira na meia-noite da pessoa, não na de Londres', () => {
  const instante = new Date('2026-12-30T02:30:00Z');
  expect(hojeNoFuso(instante, 'America/Sao_Paulo')).toBe('2026-12-29');
  expect(hojeNoFuso(instante, 'America/Rio_Branco')).toBe('2026-12-29');
  expect(hojeNoFuso(instante, 'Europe/Lisbon')).toBe('2026-12-30');
});

it('fala a data como gente', () => {
  const hoje = '2026-12-29';
  expect(diaDaSemana(hoje)).toBe(2);
  expect(dataFalada(hoje, hoje)).toBe('Hoje');
  expect(dataFalada('2026-12-28', hoje)).toBe('Ontem');
  expect(dataFalada('2026-12-26', hoje)).toBe('Sábado, 26 de dezembro');
  expect(quando('2027-01-01', hoje)).toBe('em 3 dias');
  expect(quando('2027-01-15', hoje)).toBe('em 15/01');
});
