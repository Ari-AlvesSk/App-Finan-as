import { describe, expect, it } from 'vitest';
import type { RecorrenciaDoc } from '../../src/banco/documentos.ts';
import { type Data, diasEntre, mesDe, somarDias } from '../../src/dominio/datas.ts';
import { type RegraDoDia, gerarOcorrencias, inicioNoCompasso, porSemana, primeiraDaAgenda } from '../../src/dominio/recorrencias.ts';
import { recorrenciaParaCaixa } from '../../src/servicos/conversoes.ts';
import { mudarDaquiEmDiante } from '../../src/servicos/recorrencias.ts';

const HOJE = '2026-12-28';

/** Sorteio que dá sempre a mesma sequência: um teste que falha hoje falha igual amanhã. */
function sorteio(semente: number) {
  let s = semente;
  const proximo = () => {
    s = (Math.imul(s ^ (s >>> 15), 2246822519) + 0x6d2b79f5) | 0;
    return ((s ^ (s >>> 13)) >>> 0) / 2 ** 32;
  };
  const inteiro = (de: number, ate: number) => de + Math.floor(proximo() * (ate - de + 1));
  return { inteiro, um: <T>(lista: readonly T[]): T => lista[inteiro(0, lista.length - 1)] as T };
}
type Sorteio = ReturnType<typeof sorteio>;

const sortearRegra = (s: Sorteio): RegraDoDia =>
  s.inteiro(0, 3) === 0 ? { tipo: 'dia_util', ordem: s.inteiro(1, 10), contarSabado: true } : { tipo: 'dia_do_mes', dia: s.inteiro(1, 31) };

const sortearRitmo = (s: Sorteio) => {
  const frequencia = s.um(['semanal', 'quinzenal', 'mensal', 'meses', 'anual'] as const);
  return { frequencia, intervalo_meses: frequencia === 'meses' ? s.inteiro(2, 7) : null };
};

function sortearConta(s: Sorteio): RecorrenciaDoc {
  const ritmo = sortearRitmo(s);
  return {
    _id: 'conta', descricao: 'Conta', valor: 100, valor_variavel: false, conta_id: 'c', cartao_id: null, categoria_id: null, ...ritmo,
    regra: porSemana(ritmo.frequencia) ? null : sortearRegra(s), inicio: somarDias(HOJE, s.inteiro(-300, 200)),
    tipo: 'despesa', fim: null, anteriores: [], excecoes: [], apagada: false,
  } as unknown as RecorrenciaDoc;
}

const cobrancas = (r: RecorrenciaDoc) => gerarOcorrencias(recorrenciaParaCaixa(r), '2025-01-01', '2030-12-31');

describe('mudar uma conta fixa', () => {
  it('mudar só o valor nunca mexe nas datas, em qualquer repetição e em qualquer dia', () => {
    const s = sorteio(7);
    for (let i = 0; i < 500; i++) {
      const antes = sortearConta(s);
      const aPartirDe = somarDias(HOJE, s.inteiro(-250, 500));
      const depois = { ...antes, ...mudarDaquiEmDiante(antes, { valor: 200 }, { aPartirDe, proximaEm: null }, HOJE) };
      const corte = porSemana(antes.frequencia) ? aPartirDe : `${mesDe(aPartirDe)}-01`;
      const esperado = cobrancas(antes).map((o) => [o.chave, o.data, o.data >= corte ? 200 : 100]);
      expect(cobrancas(depois).map((o) => [o.chave, o.data, o.dados.valor]), JSON.stringify({ antes, aPartirDe })).toEqual(esperado);
    }
  });

  it('nenhuma sequência de mudanças cobra o mesmo período duas vezes', () => {
    const s = sorteio(11);
    const perto = (de: number, ate: number): Data => somarDias(HOJE, s.inteiro(de, ate));
    for (let i = 0; i < 500; i++) {
      let conta = sortearConta(s);
      const historia: unknown[] = [{ ...conta }];
      for (let passo = 0; passo < 4; passo++) {
        const comData = { aPartirDe: s.inteiro(0, 1) ? perto(-120, 200) : null, proximaEm: null };
        const [m, quando] = s.um([
          () => [{ valor: 100 + passo }, comData] as const,
          () => [{ regra: sortearRegra(s) }, comData] as const,
          () => [sortearRitmo(s), comData] as const,
          () => [{}, { aPartirDe: null, proximaEm: perto(-20, 200) }] as const,
        ])();
        historia.push({ m, quando });
        conta = { ...conta, ...mudarDaquiEmDiante(conta, m, quando, HOJE) };
        const lista = cobrancas(conta);
        const chaves = lista.map((o) => o.chave);
        expect(new Set(chaves).size, JSON.stringify(historia)).toBe(chaves.length);
        // Cada parte acaba onde a seguinte começa.
        const partes = recorrenciaParaCaixa(conta).versoes;
        for (const [n, v] of partes.entries()) {
          const seguinte = partes[n + 1];
          if (seguinte) expect(primeiraDaAgenda(seguinte, seguinte.inicio) >= (v.ate ?? ''), JSON.stringify(historia)).toBe(true);
        }
        if (quando.proximaEm !== null && quando.proximaEm >= HOJE && conta.regra?.tipo !== 'dia_util') {
          expect(lista.find((o) => o.data >= HOJE)?.data, JSON.stringify(historia)).toBe(quando.proximaEm);
        }
      }
    }
  });

  it('acha a primeira cobrança a partir de uma data', () => {
    const anual = { frequencia: 'anual', intervaloMeses: null, regra: { tipo: 'dia_do_mes', dia: 31 }, inicio: '2026-02-01' } as const;
    expect(primeiraDaAgenda(anual, '2026-12-28')).toBe('2027-02-28');
    expect(primeiraDaAgenda(anual, '2025-01-01')).toBe('2026-02-28');
    const quinzenal = { frequencia: 'quinzenal', intervaloMeses: null, regra: null, inicio: '2026-12-21' } as const;
    expect(primeiraDaAgenda(quinzenal, '2026-12-22')).toBe('2027-01-04');
    expect(diasEntre('2026-12-21', primeiraDaAgenda(quinzenal, '2027-06-30')) % 14).toBe(0);
    expect(inicioNoCompasso(anual, { tipo: 'dia_do_mes', dia: 5 }, '2026-12-01', null)).toBe('2027-02-01');
    // A versão anterior vai até o dia 20: a cobrança no dia 5 fica para o próximo ciclo.
    expect(inicioNoCompasso(anual, { tipo: 'dia_do_mes', dia: 5 }, '2027-02-20', '2027-02-20')).toBe('2028-02-01');
  });
});
