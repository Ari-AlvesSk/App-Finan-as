import { describe, expect, it } from 'vitest';
import { type Mensagem, rotas } from '../src/contrato/index.ts';
import { degraus } from '../src/graficos/escala.ts';
import { type Conversa, juntar } from '../src/telas/assistente/conversa.ts';
import { type LinhaRevisada, paraEnviar, revisar, somaDaFatura, somarMarcadas } from '../src/telas/importar/revisao.ts';
import { type Passo, RESPOSTAS_VAZIAS, type Respostas, conferirPasso, montarPedido, novaContaDoMes } from '../src/telas/primeiros-passos/passos.ts';

describe('conferir o extrato antes de importar', () => {
  const linha = (indice: number, extra: Partial<LinhaRevisada> = {}) =>
    ({ indice, data: '2026-12-01', descricao: 'Padaria', original: 'PADARIA', valor: 1000, tipo: 'despesa', estorno: false, categoriaId: 'outros', contaFixa: null, fatura: null, faturaRef: null, marcada: true, identificador: null, entrou: false, ...extra }) as LinhaRevisada;

  it('trocar a categoria de um lugar vale para as outras compras nele, e só para elas', () => {
    const antes = [linha(0), linha(1, { descricao: 'PADARIA' }), linha(2, { categoriaId: 'mercado' }), linha(3, { descricao: 'Posto' }), linha(4, { tipo: 'receita' })];
    const depois = revisar(antes, { fazer: 'mudar', indice: 0, mudanca: { categoriaId: 'padaria' } });
    expect(depois.map((l) => l.categoriaId)).toEqual(['padaria', 'padaria', 'mercado', 'outros', 'outros']);
  });

  it('soma só o marcado; a soma da fatura desconta estorno e ignora o pagamento', () => {
    const linhas = [linha(0), linha(1, { valor: 300, estorno: true, entrou: true }), linha(2, { valor: 5000, marcada: false }), linha(3, { tipo: 'pagamento_fatura', valor: 9000, entrou: true, marcada: false })];
    expect(somarMarcadas(linhas)).toEqual({ quantas: 2, saidas: 1000, entradas: 300 });
    expect(somaDaFatura(linhas)).toBe(1000 - 300 + 5000);
    expect(paraEnviar(linhas).map((l) => l.valor)).toEqual([1000, 300]);
  });
});

describe('primeiros passos', () => {
  const r: Respostas = {
    ...RESPOSTAS_VAZIAS,
    banco: 'nubank',
    saldo: 150_000,
    rendaValor: 320_000,
    fixas: [{ ...novaContaDoMes('Aluguel'), valor: 120_000, dia: '10' }, { ...novaContaDoMes('Netflix', { assinatura: true }), valor: 4490, dia: '31' }],
    usaCartao: 'sim',
    cartaoBanco: 'nubank',
    cartaoNome: 'Nubank',
    fecha: '28',
    vence: '5',
    jaTemNaFatura: 80_000,
    limiteMensal: 250_000,
  };
  const todos: Passo[] = ['conta', 'renda', 'fixas', 'cartao', 'limite'];

  it('o que foi respondido vira um pedido que a API aceita', () => {
    expect(todos.map((p) => conferirPasso(p, r))).toEqual([{}, {}, {}, {}, {}]);
    const pedido = montarPedido(r, new Set(todos), () => 'Nubank');
    expect(rotas.primeirosPassos.corpo.safeParse(pedido).error).toBeUndefined();
    expect(pedido).toMatchObject({ conta: { saldo: 150_000 }, cartao: { diaFechamento: 28, diaVencimento: 5 }, limiteMensal: 250_000 });
    expect(pedido.recorrencias).toHaveLength(3);
  });

  it('passo pulado não manda nada, mesmo com algo escrito', () => {
    const pedido = montarPedido(r, new Set<Passo>(['conta']), () => undefined);
    expect(pedido).toEqual({ conta: { saldo: 150_000 }, recorrencias: [] });
    expect(rotas.primeirosPassos.corpo.safeParse(pedido).success).toBe(true);
  });
});

it('a resposta do assistente entra no lugar certo, sem repetir', () => {
  const m = (id: string, texto = id) => ({ id, texto }) as unknown as Mensagem;
  const conversa = { mensagens: [m('1'), m('2')], temMais: false, ia: null } as unknown as Conversa;
  const depois = juntar(conversa, [m('2', 'nova'), m('3')], [m('1', 'confirmada')]);
  expect(depois.mensagens).toEqual([m('1', 'confirmada'), m('2', 'nova'), m('3')]);
});

it('as marcas do gráfico cobrem todos os valores, passam pelo zero e não lotam o eixo', () => {
  for (const [menor, maior] of [[0, 0], [0, 1], [0, 99_999], [-35_000, 120_000], [-900, 0], [0, 99_999_999_999], [12_345, 67_890]] as const) {
    const marcas = degraus(menor, maior);
    expect(marcas[0]).toBeLessThanOrEqual(Math.min(0, menor));
    expect(marcas.at(-1)).toBeGreaterThanOrEqual(maior);
    expect(marcas).toContain(0);
    expect(marcas.length).toBeLessThanOrEqual(7);
  }
});
