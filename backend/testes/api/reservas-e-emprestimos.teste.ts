import { randomUUID } from 'node:crypto';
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
  await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 100_000 } });
});
const saldo = async () => (await ana.certo('listarContas')).saldo;

describe('reservas', () => {
  it('guardar separa do saldo sem tirar da conta; retirar devolve', async () => {
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Viagem', meta: 60_000, dataDaMeta: '2027-06-28', guardado: 12_000, contaId: ana.contaId } });
    // Faltam 48.000 em 6 meses: 8.000 por mês.
    expect(reserva).toMatchObject({ guardado: 12_000, porcentagem: 20, falta: 48_000, mesesRestantes: 6, guardarPorMes: 8_000, concluida: false, atrasada: false });
    expect(await saldo()).toEqual({ total: 88_000, bruto: 100_000, guardado: 12_000 });

    const parametros = { id: reserva.id };
    const { reserva: maior } = await ana.certo('moverReserva', { parametros, corpo: { tipo: 'guardar', valor: 48_000, observacao: '13º' } });
    expect(maior).toMatchObject({ guardado: 60_000, porcentagem: 100, falta: 0, concluida: true });
    await ana.certo('moverReserva', { parametros, corpo: { tipo: 'retirar', valor: 10_000 } });
    expect(await saldo()).toEqual({ total: 50_000, bruto: 100_000, guardado: 50_000 });
    const i = await ana.certo('inicio');
    expect([i.gastos.total, i.entradas.total]).toEqual([0, 0]);

    const { movimentos } = await ana.certo('verReserva', { parametros });
    expect(movimentos.map((m) => [m.tipo, m.valor]).sort()).toEqual([['guardar', 12_000], ['guardar', 48_000], ['retirar', 10_000]]);
  });

  it('não deixa retirar mais do que tem, nem com dois pedidos juntos', async () => {
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Emergência', guardado: 10_000 } });
    const parametros = { id: reserva.id };
    const erro = await ana.erro('moverReserva', 409, 'saldo_insuficiente', { parametros, corpo: { tipo: 'retirar', valor: 10_001 } });
    expect(erro.mensagem).toContain('R$ 100,00');
    const status = (await Promise.all([1, 2, 3].map(() => ana.pedir('moverReserva', { parametros, corpo: { tipo: 'retirar', valor: 6_000 } })))).map((r) => r.status);
    expect(status.sort()).toEqual([200, 409, 409]);
    const corpo = { id: randomUUID(), tipo: 'guardar' as const, valor: 1_000 };
    const repetidos = await Promise.all([1, 2, 3].map(() => ana.certo('moverReserva', { parametros, corpo })));
    expect(repetidos.filter((r) => !r.repetido)).toHaveLength(1);
    expect((await ana.certo('verReserva', { parametros })).reserva.guardado).toBe(5_000);
  });

  it('apagar um movimento, arquivar vazia e apagar a reserva', async () => {
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Carro' } });
    const parametros = { id: reserva.id };
    const { movimento } = await ana.certo('moverReserva', { parametros, corpo: { tipo: 'guardar', valor: 5_000 } });
    await ana.certo('moverReserva', { parametros, corpo: { tipo: 'retirar', valor: 1_000 } });
    await ana.erro('apagarMovimentoDeReserva', 409, 'saldo_insuficiente', { parametros: { id: reserva.id, movimentoId: movimento.id } });
    await ana.erro('mudarReserva', 409, 'conflito', { parametros, corpo: { arquivada: true } });
    await ana.certo('apagarReserva', { parametros });
    expect(await saldo()).toEqual({ total: 100_000, bruto: 100_000, guardado: 0 });
    await ana.erro('verReserva', 404, 'nao_encontrado', { parametros });
  });

  it('meta e data andam juntas', async () => {
    const semMeta = await ana.erro('criarReserva', 400, 'dados_invalidos', { corpo: { nome: 'X', dataDaMeta: '2027-06-01' } });
    expect(semMeta.campos).toHaveProperty('meta');
    const passada = await ana.erro('criarReserva', 400, 'dados_invalidos', { corpo: { nome: 'X', meta: 100, dataDaMeta: '2026-01-01' } });
    expect(passada.campos).toHaveProperty('dataDaMeta');
  });
});

describe('empréstimos', () => {
  it('peguei emprestado com juros e vou pagando', async () => {
    const { emprestimo } = await ana.certo('criarEmprestimo', {
      corpo: { sentido: 'peguei', pessoa: 'Tio Zé', valor: 30_000, total: 33_000, parcelas: 3, data: '2026-12-28', previsao: '2027-01-10', contaId: ana.contaId },
    });
    expect(emprestimo).toMatchObject({ pago: 0, falta: 33_000, quitado: false, atrasado: false, proxima: { numero: 1, data: '2027-01-10', falta: 11_000 } });
    expect((await saldo()).total).toBe(130_000);

    const parametros = { id: emprestimo.id };
    const primeiro = await ana.certo('pagarEmprestimo', { parametros, corpo: { valor: 15_000, contaId: ana.contaId } });
    expect(primeiro).toMatchObject({ repetido: false, pagamento: { tipo: 'emprestimo', sentido: 'saida', valor: 15_000 }, emprestimo: { pago: 15_000, falta: 18_000, proxima: { numero: 2, falta: 7_000 } } });
    expect((await saldo()).total).toBe(115_000);
    const { cronograma } = await ana.certo('verEmprestimo', { parametros });
    expect(cronograma).toEqual([
      { numero: 1, data: '2027-01-10', valor: 11_000, falta: 0 },
      { numero: 2, data: '2027-02-10', valor: 11_000, falta: 7_000 },
      { numero: 3, data: '2027-03-10', valor: 11_000, falta: 11_000 },
    ]);

    const demais = await ana.erro('pagarEmprestimo', 400, 'dados_invalidos', { parametros, corpo: { valor: 18_001, contaId: ana.contaId } });
    expect(demais.campos?.['valor']).toBe('Faltam só R$ 180,00.');
    // Não é gasto nem renda.
    const i = await ana.certo('inicio');
    expect([i.gastos.total, i.entradas.total]).toEqual([0, 0]);
    const { totais } = await ana.certo('listarEmprestimos');
    expect(totais).toEqual({ euDevo: 18_000, meDevem: 0 });

    // Dois toques em "quitar" pagam uma vez só.
    const status = (await Promise.all([1, 2, 3].map(() => ana.pedir('pagarEmprestimo', { parametros, corpo: { valor: 18_000, contaId: ana.contaId } })))).map((r) => r.status);
    expect(status.sort()).toEqual([200, 409, 409]);
    expect((await saldo()).total).toBe(97_000);
    expect((await ana.certo('verEmprestimo', { parametros })).emprestimo).toMatchObject({ quitado: true, falta: 0, proxima: null });
  });

  it('emprestei: sai da conta e volta quando me pagam', async () => {
    const { emprestimo } = await ana.certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Bia', valor: 5_000, contaId: ana.contaId } });
    expect((await saldo()).total).toBe(95_000);
    await ana.certo('pagarEmprestimo', { parametros: { id: emprestimo.id }, corpo: { valor: 5_000, contaId: ana.contaId } });
    expect((await saldo()).total).toBe(100_000);
  });

  it('empréstimo antigo não mexe na conta; apagar desfaz tudo', async () => {
    const { emprestimo: antigo } = await ana.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Banco', valor: 5_000, contaId: null, data: '2026-01-10' } });
    expect((await saldo()).total).toBe(100_000);
    const { emprestimo } = await ana.certo('criarEmprestimo', { corpo: { sentido: 'emprestei', pessoa: 'Léo', valor: 7_000, contaId: ana.contaId } });
    await ana.certo('pagarEmprestimo', { parametros: { id: emprestimo.id }, corpo: { valor: 2_000, contaId: ana.contaId } });
    expect((await saldo()).total).toBe(95_000);
    await ana.certo('apagarEmprestimo', { parametros: { id: emprestimo.id } });
    expect((await saldo()).total).toBe(100_000);
    expect((await ana.certo('listarEmprestimos')).emprestimos.map((e) => e.id)).toEqual([antigo.id]);
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);
  });

  it('o lançamento inicial não se mexe pela lista de gastos, e o total não fica menor que o já pago', async () => {
    const { emprestimo } = await ana.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Tio', valor: 5_000, contaId: ana.contaId } });
    const [inicial] = (await ana.certo('listarLancamentos')).itens;
    await ana.erro('mudarLancamento', 409, 'conflito', { parametros: { id: inicial?.id ?? '' }, corpo: { valor: 1 } });
    await ana.erro('apagarLancamento', 409, 'conflito', { parametros: { id: inicial?.id ?? '' } });
    await ana.erro('mudarEmprestimo', 400, 'dados_invalidos', { parametros: { id: emprestimo.id }, corpo: { total: 4_999 } });
    const { emprestimo: novo } = await ana.certo('mudarEmprestimo', { parametros: { id: emprestimo.id }, corpo: { pessoa: 'Tio João', total: 6_000 } });
    expect(novo).toMatchObject({ pessoa: 'Tio João', falta: 6_000 });
    expect((await ana.certo('listarLancamentos')).itens[0]?.descricao).toContain('Tio João');
  });
});
