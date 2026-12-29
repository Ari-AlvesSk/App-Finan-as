import { describe, expect, it } from 'vitest';
import { nomeDoDiaDaSemana } from '../../src/dominio/datas.ts';
import {
  type Agenda,
  type Excecao,
  type RecorrenciaParaGerar,
  type Versao,
  descreverAgenda,
  gerarOcorrencias,
  ocorrenciaDaChave,
  valorPorAno,
  valorPorMes,
} from '../../src/dominio/recorrencias.ts';

const agenda = (a: Partial<Agenda> & { inicio: string }): Agenda => ({
  frequencia: 'mensal',
  intervaloMeses: null,
  regra: { tipo: 'dia_do_mes', dia: Number(a.inicio.slice(8)) },
  ...a,
});

const versao = (a: Agenda, dados = 100, ate: string | null = null): Versao<number> => ({ ...a, ate, dados });

const rec = (
  versoes: Versao<number>[],
  extra: { fim?: string | null; excecoes?: Excecao[] } = {},
): RecorrenciaParaGerar<number> => ({ versoes, fim: extra.fim ?? null, excecoes: extra.excecoes ?? [] });

const datas = (r: RecorrenciaParaGerar<number>, de: string, ate: string) =>
  gerarOcorrencias(r, de, ate).map((o) => o.data);

describe('ocorrências das contas fixas', () => {
  it('mensal no dia 31 cai no último dia dos meses curtos', () => {
    const r = rec([versao(agenda({ inicio: '2026-12-31' }))]);
    expect(datas(r, '2026-12-01', '2027-04-30')).toEqual([
      '2026-12-31',
      '2027-01-31',
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });

  it('salário no 5º dia útil', () => {
    const r = rec([
      versao(agenda({ inicio: '2026-11-01', regra: { tipo: 'dia_util', ordem: 5, contarSabado: true } })),
    ]);
    expect(datas(r, '2026-11-01', '2027-01-31')).toEqual(['2026-11-06', '2026-12-04', '2027-01-07']);
  });

  it('semanal e quinzenal contam a partir do início', () => {
    const semanal = rec([versao(agenda({ inicio: '2026-12-22', frequencia: 'semanal', regra: null }))]);
    expect(datas(semanal, '2026-12-25', '2027-01-12')).toEqual(['2026-12-29', '2027-01-05', '2027-01-12']);
    const quinzenal = rec([versao(agenda({ inicio: '2026-12-22', frequencia: 'quinzenal', regra: null }))]);
    expect(datas(quinzenal, '2026-12-01', '2027-01-31')).toEqual(['2026-12-22', '2027-01-05', '2027-01-19']);
  });

  it('o mesmo mês nunca aparece duas vezes, mesmo com duas versões dentro dele', () => {
    const r = rec([versao(agenda({ inicio: '2026-10-11' }), 100, '2026-12-28'), versao(agenda({ inicio: '2026-12-28', frequencia: 'meses', intervaloMeses: 2 }), 200)]);
    expect(gerarOcorrencias(r, '2026-11-01', '2027-04-30').map((o) => [o.chave, o.data, o.dados])).toEqual([
      ['2026-11', '2026-11-11', 100],
      ['2026-12', '2026-12-11', 100],
      ['2027-02', '2027-02-28', 200],
      ['2027-04', '2027-04-28', 200],
    ]);
  });

  it('a cada N meses e anual mantêm o ciclo', () => {
    const trimestral = rec([versao(agenda({ inicio: '2026-11-10', frequencia: 'meses', intervaloMeses: 3 }))]);
    expect(datas(trimestral, '2026-11-01', '2027-12-31')).toEqual([
      '2026-11-10',
      '2027-02-10',
      '2027-05-10',
      '2027-08-10',
      '2027-11-10',
    ]);
    const anual = rec([versao(agenda({ inicio: '2024-02-29', frequencia: 'anual' }))]);
    expect(datas(anual, '2026-01-01', '2028-12-31')).toEqual(['2026-02-28', '2027-02-28', '2028-02-29']);
  });

  it('o ciclo começa no primeiro mês em que o dia ainda não passou', () => {
    const r = rec([
      versao(
        agenda({ inicio: '2026-12-28', frequencia: 'meses', intervaloMeses: 2, regra: { tipo: 'dia_do_mes', dia: 5 } }),
      ),
    ]);
    expect(datas(r, '2026-12-01', '2027-06-30')).toEqual(['2027-01-05', '2027-03-05', '2027-05-05']);
  });

  it('não gera nada antes do início nem depois do fim', () => {
    const r = rec([versao(agenda({ inicio: '2026-12-15', regra: { tipo: 'dia_do_mes', dia: 10 } }))], {
      fim: '2027-02-10',
    });
    expect(datas(r, '2026-01-01', '2028-01-01')).toEqual(['2027-01-10', '2027-02-10']);
  });
});

describe('mudanças', () => {
  const base = versao(agenda({ inicio: '2026-10-10' }), 100);

  it('pular um mês e mudar só um mês', () => {
    const r = rec([base], {
      excecoes: [
        { ocorrencia: '2026-11', pulada: true, valor: null, data: null },
        { ocorrencia: '2026-12', pulada: false, valor: 150, data: '2026-12-15' },
      ],
    });
    const o = gerarOcorrencias(r, '2026-10-01', '2027-01-31');
    expect(o.map((x) => [x.chave, x.data, x.valorDaExcecao, x.pulada])).toEqual([
      ['2026-10', '2026-10-10', null, false],
      ['2026-11', '2026-11-10', null, true],
      ['2026-12', '2026-12-15', 150, false],
      ['2027-01', '2027-01-10', null, false],
    ]);
  });

  it('a data mudada só naquele mês entra e sai do período certo', () => {
    const r = rec([base], { excecoes: [{ ocorrencia: '2026-12', pulada: false, valor: null, data: '2027-01-02' }] });
    expect(datas(r, '2026-12-01', '2026-12-31')).toEqual([]);
    expect(datas(r, '2027-01-01', '2027-01-31')).toEqual(['2027-01-02', '2027-01-10']);
  });

  it('mudar deste em diante guarda o jeito antigo dos meses anteriores', () => {
    const r = rec([
      versao(agenda({ inicio: '2026-10-10' }), 100, '2026-12-01'),
      versao(agenda({ inicio: '2026-12-01', regra: { tipo: 'dia_do_mes', dia: 5 } }), 120),
    ]);
    const o = gerarOcorrencias(r, '2026-10-01', '2027-01-31');
    expect(o.map((x) => [x.chave, x.data, x.dados])).toEqual([
      ['2026-10', '2026-10-10', 100],
      ['2026-11', '2026-11-10', 100],
      ['2026-12', '2026-12-05', 120],
      ['2027-01', '2027-01-05', 120],
    ]);
  });

  it('a chave das mensais é o mês: mudar o dia não cria segunda cobrança no mesmo mês', () => {
    const antes = rec([versao(agenda({ inicio: '2026-10-10' }))]);
    const depois = rec([versao(agenda({ inicio: '2026-10-10', regra: { tipo: 'dia_do_mes', dia: 25 } }))]);
    const chaves = (r: RecorrenciaParaGerar<number>) =>
      gerarOcorrencias(r, '2026-12-01', '2026-12-31').map((o) => o.chave);
    expect(chaves(antes)).toEqual(['2026-12']);
    expect(chaves(depois)).toEqual(['2026-12']);
  });

  it('acha a ocorrência pela chave e recusa a que não existe', () => {
    const r = rec([base], { excecoes: [{ ocorrencia: '2026-12', pulada: false, valor: 150, data: '2027-01-02' }] });
    expect(ocorrenciaDaChave(r, '2026-12')).toMatchObject({ dataOriginal: '2026-12-10', data: '2027-01-02', valorDaExcecao: 150 });
    expect(ocorrenciaDaChave(r, '2026-09')).toBeNull();
    expect(ocorrenciaDaChave(r, '2026-12-10')).toBeNull();
    const semanal = rec([versao(agenda({ inicio: '2026-12-22', frequencia: 'semanal', regra: null }))]);
    expect(ocorrenciaDaChave(semanal, '2026-12-29')?.data).toBe('2026-12-29');
    expect(ocorrenciaDaChave(semanal, '2026-12-30')).toBeNull();
  });
});

describe('peso por mês e por ano', () => {
  it.each([
    ['semanal', null, 10000, 520000, 43333],
    ['quinzenal', null, 10000, 260000, 21667],
    ['mensal', null, 4490, 53880, 4490],
    ['meses', 3, 30000, 120000, 10000],
    ['anual', null, 120000, 120000, 10000],
  ] as const)('%s', (frequencia, intervaloMeses, valor, ano, mes) => {
    expect(valorPorAno(valor, { frequencia, intervaloMeses })).toBe(ano);
    expect(valorPorMes(valor, { frequencia, intervaloMeses })).toBe(mes);
  });
});

describe('descrição da repetição', () => {
  it('sai em português simples', () => {
    const texto = (a: Agenda) => descreverAgenda(a, nomeDoDiaDaSemana);
    expect(texto(agenda({ inicio: '2026-12-10' }))).toBe('todo dia 10');
    expect(texto(agenda({ inicio: '2026-12-01', regra: { tipo: 'dia_util', ordem: 5, contarSabado: true } }))).toBe(
      'todo mês, no 5º dia útil',
    );
    expect(texto(agenda({ inicio: '2026-12-28', frequencia: 'semanal', regra: null }))).toBe(
      'toda semana, na segunda-feira',
    );
    expect(texto(agenda({ inicio: '2026-12-26', frequencia: 'quinzenal', regra: null }))).toBe(
      'a cada 2 semanas, no sábado',
    );
    expect(texto(agenda({ inicio: '2026-12-10', frequencia: 'meses', intervaloMeses: 3 }))).toBe(
      'a cada 3 meses, no dia 10',
    );
    // Anual: a primeira data que cai no começo ou depois dele.
    expect(texto(agenda({ inicio: '2027-03-20', frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 20 } }))).toBe('todo ano, em 20/03');
    expect(texto(agenda({ inicio: '2026-12-28', frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 15 } }))).toBe('todo ano, em 15/01');
    expect(texto(agenda({ inicio: '2027-02-01', frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 31 } }))).toBe('todo ano, em 28/02');
    expect(texto(agenda({ inicio: '2027-05-01', frequencia: 'anual', regra: { tipo: 'dia_util', ordem: 5, contarSabado: true } }))).toBe('todo ano, no 5º dia útil de maio');
  });
});
