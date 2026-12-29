import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CorpoDaRota } from '../../src/contrato/index.ts';
import { type Api, type Gente, abrirApi } from '../apoio/api.ts';

let api: Api;
let ana: Gente;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());
beforeEach(async () => {
  ana = await api.gente();
});

const novoCartao = async (extra: Partial<CorpoDaRota<'criarCartao'>> = {}) =>
  (await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27, limite: 500_000, ...extra } })).cartao;
const comprar = async (cartaoId: string, valor: number, data: string, extra: Partial<CorpoDaRota<'criarLancamento'>> = {}) =>
  (await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Compra', valor, data, cartaoId, ...extra } })).lancamentos;
const doCartao = async (id: string) => {
  const achado = (await ana.certo('listarCartoes')).cartoes.find((c) => c.id === id);
  if (!achado) throw new Error('cadê o cartão?');
  return achado;
};
const saldo = async () => (await ana.certo('listarContas')).saldo.total;
const gastos = async (mes = '2026-12') => (await ana.certo('inicio', { busca: { mes } })).gastos;

describe('em qual fatura cai (tabela 4.3, pela API)', () => {
  it.each([
    [20, 27, '2026-12-19', false, '2026-12', '2026-12-27'],
    [20, 27, '2026-12-20', false, '2027-01', '2027-01-27'],
    [20, 27, '2026-12-20', true, '2026-12', '2026-12-27'],
    [28, 5, '2026-12-27', false, '2027-01', '2027-01-05'],
    [28, 5, '2026-12-28', false, '2027-02', '2027-02-05'],
    [31, 10, '2027-02-27', false, '2027-03', '2027-03-10'],
    [31, 10, '2027-02-28', false, '2027-04', '2027-04-10'],
  ])('fecha %i, vence %i, compra em %s (no fechamento entra: %s) vai para %s', async (diaFechamento, diaVencimento, data, compraNoFechamentoEntra, ref, vencimento) => {
    const cartao = await novoCartao({ diaFechamento, diaVencimento, compraNoFechamentoEntra });
    const [compra] = await comprar(cartao.id, 1_000, data);
    expect(compra).toMatchObject({ faturaRef: ref, situacao: 'na_fatura', contaId: null });
    const { fatura } = await ana.certo('verFatura', { parametros: { id: cartao.id, ref } });
    expect(fatura).toMatchObject({ total: 1_000, vencimento });
    expect(data >= fatura.inicio && data <= fatura.fim).toBe(true);
  });
});

describe('compra parcelada, fatura e pagamento', () => {
  it('R$ 100,00 em 3x: centavos certos, limite preso e fatura paga em partes', async () => {
    const cartao = await novoCartao();
    const parcelas = await comprar(cartao.id, 10_000, '2026-12-19', { parcelas: { quantidade: 3 } });
    expect(parcelas.map((p) => [p.valor, p.data, p.faturaRef, p.parcela?.numero, p.parcela?.total])).toEqual([
      [3_334, '2026-12-19', '2026-12', 1, 3],
      [3_333, '2027-01-19', '2027-01', 2, 3],
      [3_333, '2027-02-19', '2027-02', 3, 3],
    ]);

    let c = await doCartao(cartao.id);
    expect(c).toMatchObject({ limiteUsado: 10_000, limiteDisponivel: 490_000 });
    expect(c.faturaAtual).toEqual({
      cartaoId: cartao.id, ref: '2027-01', total: 3_333, pago: 0, falta: 3_333, previsto: 0, situacao: 'aberta', atrasada: false,
      inicio: '2026-12-20', fim: '2027-01-19', fechamento: '2027-01-20', vencimento: '2027-01-27',
    });
    expect(c.emAberto).toEqual([expect.objectContaining({ ref: '2026-12', total: 3_334, falta: 3_334, situacao: 'vencida', atrasada: true })]);
    expect(c.proximas).toEqual([expect.objectContaining({ ref: '2027-02', total: 3_333 })]);
    expect(await saldo()).toBe(0);
    expect(await gastos()).toMatchObject({ total: 3_334, pago: 0, aPagar: 3_334 });

    const parametros = { id: cartao.id, ref: '2026-12' };
    const parte = await ana.certo('pagarFatura', { parametros, corpo: { valor: 1_000, contaId: ana.contaId } });
    expect(parte).toMatchObject({ repetido: false, pagamento: { tipo: 'pagamento_fatura', valor: 1_000, sentido: 'saida' }, fatura: { pago: 1_000, falta: 2_334, situacao: 'parcial', atrasada: true } });
    expect(await saldo()).toBe(-1_000);
    expect((await doCartao(cartao.id)).limiteUsado).toBe(9_000);
    expect(await gastos()).toMatchObject({ total: 3_334, pago: 0 });

    const resto = await ana.certo('pagarFatura', { parametros, corpo: { contaId: ana.contaId } });
    expect(resto).toMatchObject({ pagamento: { valor: 2_334 }, fatura: { falta: 0, situacao: 'paga', atrasada: false } });
    // Pagar a fatura não é gasto: o total do mês continua o mesmo, só muda para "pago".
    expect(await saldo()).toBe(-3_334);
    expect(await gastos()).toMatchObject({ total: 3_334, pago: 3_334, aPagar: 0 });
    c = await doCartao(cartao.id);
    expect(c).toMatchObject({ limiteUsado: 6_666, emAberto: [] });
    const erro = await ana.erro('pagarFatura', 409, 'conflito', { parametros, corpo: { contaId: ana.contaId } });
    expect(erro.mensagem).toContain('já está paga');

    const { parcelamentos } = await ana.certo('listarCartoes');
    expect(parcelamentos).toEqual([
      expect.objectContaining({ descricao: 'Compra', valorDaParcela: 3_333, parcelas: 3, pagas: 1, valorTotal: 10_000, falta: 6_666, termina: '2027-02' }),
    ]);
    const detalhe = await ana.certo('verFatura', { parametros });
    expect(detalhe).toMatchObject({ anterior: '2026-11', proxima: '2027-01' });
    expect(detalhe.pagamentos.map((p) => p.valor).sort()).toEqual([1_000, 2_334]);
    expect(detalhe.compras).toHaveLength(1);
  });

  it('dois toques em "pagar tudo" ao mesmo tempo não pagam em dobro', async () => {
    const cartao = await novoCartao();
    await comprar(cartao.id, 5_000, '2026-12-10');
    const parametros = { id: cartao.id, ref: '2026-12' };
    const status = (await Promise.all([1, 2, 3].map(() => ana.pedir('pagarFatura', { parametros, corpo: { contaId: ana.contaId } })))).map((r) => r.status);
    expect(status.sort()).toEqual([200, 409, 409]);
    expect(await saldo()).toBe(-5_000);

    await comprar(cartao.id, 700, '2026-12-11');
    const corpo = { id: randomUUID(), contaId: ana.contaId };
    const respostas = await Promise.all([1, 2, 3].map(() => ana.certo('pagarFatura', { parametros, corpo })));
    expect(respostas.filter((r) => !r.repetido)).toHaveLength(1);
    expect(await saldo()).toBe(-5_700);
  });

  it('fatura paga por fora não mexe em conta nenhuma', async () => {
    const cartao = await novoCartao();
    await comprar(cartao.id, 5_000, '2026-12-10');
    const r = await ana.certo('pagarFatura', { parametros: { id: cartao.id, ref: '2026-12' }, corpo: { contaId: null } });
    expect(r.fatura.situacao).toBe('paga');
    expect(await saldo()).toBe(0);
    await ana.erro('pagarFatura', 400, 'dados_invalidos', { parametros: { id: cartao.id, ref: '2027-01' }, corpo: { contaId: null, valor: 1, data: '2027-01-02' } });
  });

  it('apagar o pagamento reabre a fatura', async () => {
    const cartao = await novoCartao();
    await comprar(cartao.id, 5_000, '2026-12-10');
    const { pagamento } = await ana.certo('pagarFatura', { parametros: { id: cartao.id, ref: '2026-12' }, corpo: { contaId: ana.contaId } });
    await ana.certo('apagarLancamento', { parametros: { id: pagamento.id } });
    expect((await doCartao(cartao.id)).emAberto).toEqual([expect.objectContaining({ ref: '2026-12', falta: 5_000 })]);
    expect(await saldo()).toBe(0);
  });

  it('estorno diminui a fatura e o gasto do mês', async () => {
    const cartao = await novoCartao();
    await comprar(cartao.id, 5_000, '2026-12-21', { categoriaId: ana.cat('Compras') });
    await comprar(cartao.id, 2_000, '2026-12-22', { estorno: true, categoriaId: ana.cat('Compras') });
    const { fatura, porCategoria } = await ana.certo('verFatura', { parametros: { id: cartao.id, ref: '2027-01' } });
    expect(fatura.total).toBe(3_000);
    expect(porCategoria).toEqual([{ categoriaId: ana.cat('Compras'), total: 3_000 }]);
    expect((await gastos()).total).toBe(3_000);
    expect((await doCartao(cartao.id)).limiteUsado).toBe(3_000);
  });

  it('compra que já está na parcela 4 de 10 registra só o que falta', async () => {
    const cartao = await novoCartao();
    const parcelas = await comprar(cartao.id, 100_000, '2026-09-22', { parcelas: { quantidade: 10, aPartirDa: 4 } });
    expect(parcelas).toHaveLength(7);
    expect(parcelas[0]).toMatchObject({ valor: 10_000, data: '2026-12-22', faturaRef: '2027-01', parcela: { numero: 4, total: 10, dataDaCompra: '2026-09-22' } });
    expect(parcelas.at(-1)).toMatchObject({ data: '2027-06-22', faturaRef: '2027-07', parcela: { numero: 10 } });
  });

  it('parcela em 31 cai no último dia de cada mês, sem escorregar', async () => {
    const cartao = await novoCartao({ diaFechamento: 5, diaVencimento: 12 });
    const parcelas = await comprar(cartao.id, 3_000, '2027-01-31', { parcelas: { quantidade: 3 } });
    expect(parcelas.map((p) => [p.data, p.faturaRef])).toEqual([['2027-01-31', '2027-02'], ['2027-02-28', '2027-03'], ['2027-03-31', '2027-04']]);
  });
});

describe('editar e apagar parcelas', () => {
  it('só esta, esta e as próximas, ou todas', async () => {
    const cartao = await novoCartao();
    const [p1, p2, p3] = await comprar(cartao.id, 30_000, '2026-12-22', { parcelas: { quantidade: 3 } });
    const id = { p1: p1?.id ?? '', p2: p2?.id ?? '', p3: p3?.id ?? '' };
    const ver = async () => (await ana.certo('verLancamento', { parametros: { id: id.p1 } })).parcelas;

    await ana.certo('mudarLancamento', { parametros: { id: id.p2 }, corpo: { valor: 12_000 } });
    expect((await ver()).map((p) => p.valor)).toEqual([10_000, 12_000, 10_000]);

    await ana.certo('mudarLancamento', { parametros: { id: id.p2 }, corpo: { descricao: 'Sofá', escopo: 'proximas' } });
    expect((await ver()).map((p) => p.descricao)).toEqual(['Compra', 'Sofá', 'Sofá']);

    const casa = ana.cat('Casa');
    await ana.certo('mudarLancamento', { parametros: { id: id.p3 }, corpo: { categoriaId: casa, escopo: 'todas' } });
    expect((await ver()).every((p) => p.categoriaId === casa)).toBe(true);

    // Mudou a data da compra: todas andam juntas, mês a mês.
    await ana.certo('mudarLancamento', { parametros: { id: id.p1 }, corpo: { data: '2026-12-10', escopo: 'todas' } });
    expect((await ver()).map((p) => [p.data, p.faturaRef])).toEqual([['2026-12-10', '2026-12'], ['2027-01-10', '2027-01'], ['2027-02-10', '2027-02']]);

    // Mover só uma de fatura.
    await ana.certo('mudarLancamento', { parametros: { id: id.p3 }, corpo: { faturaRef: '2027-05' } });
    expect((await ver()).map((p) => p.faturaRef)).toEqual(['2026-12', '2027-01', '2027-05']);
  });

  it('mudar a data de todas muda a data da compra, e o recálculo das faturas acompanha', async () => {
    const cartao = await novoCartao();
    const [p1, p2] = await comprar(cartao.id, 30_000, '2026-12-22', { parcelas: { quantidade: 3 } });
    const ver = async () => (await ana.certo('verLancamento', { parametros: { id: p1?.id ?? '' } })).parcelas.map((p) => [p.data, p.faturaRef, p.parcela?.dataDaCompra]);
    // A parcela 2 vai para 10/01: a compra passa a ser de 10/12.
    await ana.certo('mudarLancamento', { parametros: { id: p2?.id ?? '' }, corpo: { data: '2027-01-10', escopo: 'todas' } });
    expect(await ver()).toEqual([['2026-12-10', '2026-12', '2026-12-10'], ['2027-01-10', '2027-01', '2026-12-10'], ['2027-02-10', '2027-02', '2026-12-10']]);
    // Fechando dia 5, a compra de 10/12 cai na fatura de janeiro.
    expect((await ana.certo('mudarCartao', { parametros: { id: cartao.id }, corpo: { diaFechamento: 5, recalcularFaturas: true } })).comprasMovidas).toBe(3);
    expect((await ver()).map(([, ref]) => ref)).toEqual(['2027-01', '2027-02', '2027-03']);
  });

  it('apagar uma parcela mexe só na fatura dela, e desfazer devolve', async () => {
    const cartao = await novoCartao();
    const [p1, p2, p3] = await comprar(cartao.id, 30_000, '2026-12-22', { parcelas: { quantidade: 3 } });
    expect(await ana.certo('apagarLancamento', { parametros: { id: p3?.id ?? '' } })).toMatchObject({ quantidade: 1 });
    expect((await doCartao(cartao.id)).limiteUsado).toBe(20_000);
    expect((await ana.certo('verFatura', { parametros: { id: cartao.id, ref: '2027-03' } })).fatura.total).toBe(0);

    const { quantidade, desfazerId } = await ana.certo('apagarLancamento', { parametros: { id: p2?.id ?? '' }, busca: { escopo: 'proximas' } });
    expect(quantidade).toBe(1);
    expect((await ana.certo('verLancamento', { parametros: { id: p1?.id ?? '' } })).parcelas).toHaveLength(1);
    await ana.certo('desfazerLancamentos', { corpo: { desfazerId: desfazerId ?? '' } });
    expect((await ana.certo('verLancamento', { parametros: { id: p1?.id ?? '' } })).parcelas).toHaveLength(2);
    expect(await ana.certo('apagarLancamento', { parametros: { id: p2?.id ?? '' }, busca: { escopo: 'todas' } })).toMatchObject({ quantidade: 2 });
    expect((await doCartao(cartao.id)).limiteUsado).toBe(0);
  });
});

describe('o cartão', () => {
  it('adicional usa a fatura e o limite do titular, e mostra quem comprou', async () => {
    const titular = await novoCartao();
    const { cartao: filho } = await ana.certo('criarCartao', { corpo: { nome: 'Do filho', titularId: titular.id, final: '4321' } });
    await comprar(titular.id, 1_000, '2026-12-28');
    await comprar(filho.id, 7_000, '2026-12-28');
    const c = await doCartao(titular.id);
    expect(c).toMatchObject({ limiteUsado: 8_000, limiteDisponivel: 492_000 });
    expect(c.faturaAtual?.total).toBe(8_000);
    expect((await doCartao(filho.id)).faturaAtual).toBeNull();
    const { compras } = await ana.certo('verFatura', { parametros: { id: titular.id, ref: '2027-01' } });
    expect(compras.map((l) => l.cartaoId).sort()).toEqual([titular.id, filho.id].sort());

    await ana.certo('pagarFatura', { parametros: { id: filho.id, ref: '2027-01' }, corpo: { contaId: ana.contaId } });
    expect((await doCartao(titular.id)).faturaAtual).toMatchObject({ pago: 8_000, falta: 0 });

    await ana.erro('criarCartao', 400, 'dados_invalidos', { corpo: { nome: 'Neto', titularId: filho.id } });
    await ana.erro('mudarCartao', 409, 'conflito', { parametros: { id: filho.id }, corpo: { diaFechamento: 3 } });
    await ana.erro('apagarCartao', 409, 'em_uso', { parametros: { id: titular.id } });
  });

  it('mudar o dia de fechamento só mexe nas compras se a pessoa pedir, e nunca em fatura paga', async () => {
    const cartao = await novoCartao();
    const parametros = { id: cartao.id };
    const [paga] = await comprar(cartao.id, 900, '2026-11-22');
    await ana.certo('pagarFatura', { parametros: { id: cartao.id, ref: '2026-12' }, corpo: { contaId: null } });
    // Compra de 22/01: fechando dia 20 é da fatura de fevereiro; fechando dia 25, da de janeiro.
    const [compra] = await comprar(cartao.id, 1_000, '2027-01-22');
    const [movida] = await comprar(cartao.id, 2_000, '2027-01-23', { faturaRef: '2027-06' });
    const ref = async (id = '') => (await ana.certo('verLancamento', { parametros: { id } })).lancamento.faturaRef;

    expect((await ana.certo('mudarCartao', { parametros, corpo: { diaVencimento: 28 } })).comprasMovidas).toBe(0);
    expect(await ref(compra?.id)).toBe('2027-02');
    expect((await ana.certo('mudarCartao', { parametros, corpo: { diaFechamento: 25, recalcularFaturas: true } })).comprasMovidas).toBe(1);
    expect(await ref(compra?.id)).toBe('2027-01');
    expect(await ref(movida?.id)).toBe('2027-06');
    expect(await ref(paga?.id)).toBe('2026-12');
  });

  it('o melhor cartão de hoje é o que deixa pagar mais tarde e ainda tem limite', async () => {
    const vence27 = await novoCartao();
    const vence5 = await novoCartao({ nome: 'Inter', diaFechamento: 28, diaVencimento: 5, limite: 10_000 });
    expect((await ana.certo('listarCartoes')).melhorCartao).toEqual({ cartaoId: vence5.id, vencimento: '2027-02-05', diasAtePagar: 39 });
    await comprar(vence5.id, 10_000, '2026-12-28');
    expect((await ana.certo('listarCartoes')).melhorCartao).toEqual({ cartaoId: vence27.id, vencimento: '2027-01-27', diasAtePagar: 30 });
  });

  it('cabe na próxima fatura: o caixa do mês seguinte, sem passar do limite', async () => {
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 100_000 } });
    const semLimite = await novoCartao({ limite: null });
    const comLimite = await novoCartao({ limite: 50_000 });
    expect((await doCartao(semLimite.id)).cabeNaProxima).toBe(100_000);
    expect((await doCartao(comLimite.id)).cabeNaProxima).toBe(50_000);
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'IPTU', valor: 70_000, data: '2027-02-10' } });
    expect((await doCartao(semLimite.id)).cabeNaProxima).toBe(30_000);
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Reforma', valor: 90_000, data: '2027-01-10' } });
    expect((await doCartao(semLimite.id)).cabeNaProxima).toBe(0);
  });

  it('contar o gasto no mês em que a fatura vence', async () => {
    const cartao = await novoCartao();
    await comprar(cartao.id, 5_000, '2026-12-22');
    expect([(await gastos('2026-12')).total, (await gastos('2027-01')).total]).toEqual([5_000, 0]);
    await ana.certo('mudarPerfil', { corpo: { mesDoCartao: 'fatura' } });
    expect([(await gastos('2026-12')).total, (await gastos('2027-01')).total]).toEqual([0, 5_000]);
    expect((await ana.certo('listarLancamentos', { busca: { mes: '2027-01' } })).itens).toHaveLength(1);
    expect((await ana.certo('listarLancamentos', { busca: { mes: '2026-12' } })).itens).toHaveLength(0);
  });

  it('cartão que já tinha fatura antes do app', async () => {
    const cartao = await novoCartao({ faturasEmAndamento: [{ valor: 45_000 }, { ref: '2026-12', valor: 30_000 }] });
    const c = await doCartao(cartao.id);
    expect(c.faturaAtual).toMatchObject({ ref: '2027-01', total: 45_000 });
    expect(c.emAberto).toEqual([expect.objectContaining({ ref: '2026-12', total: 30_000 })]);
    expect(c.limiteUsado).toBe(75_000);
    // Quem anotou foi o app: não vira lugar onde ela compra nem conta como o primeiro lançamento dela.
    expect((await ana.certo('analises', { busca: { mes: '2026-12' } })).estabelecimentos).toEqual([]);
    expect((await ana.certo('inicio')).passos).toMatchObject({ cartao: true, lancamento: false });
  });

  it('apagar: sem uso some, com compra é arquivado, com conta fixa pergunta para onde vai', async () => {
    const semUso = await novoCartao();
    expect(await ana.certo('apagarCartao', { parametros: { id: semUso.id } })).toEqual({ resultado: 'apagado' });
    const usado = await novoCartao();
    await comprar(usado.id, 1_000, '2026-12-22');
    const { recorrencia } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Netflix', valor: 4_490, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, cartaoId: usado.id, assinatura: true },
    });
    const erro = await ana.erro('apagarCartao', 409, 'precisa_mover', { parametros: { id: usado.id } });
    expect(erro.mensagem).toContain('1 conta fixa');
    expect(await ana.certo('apagarCartao', { parametros: { id: usado.id }, busca: { moverPara: ana.contaId } })).toEqual({ resultado: 'arquivado' });
    expect((await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } })).recorrencia).toMatchObject({ contaId: ana.contaId, cartaoId: null });
    // O que já foi comprado continua devendo.
    expect((await doCartao(usado.id))).toMatchObject({ arquivado: true, limiteUsado: 1_000 });
    await ana.erro('criarLancamento', 409, 'conflito', { corpo: { tipo: 'despesa', descricao: 'Compra', valor: 1, data: '2026-12-28', cartaoId: usado.id } });
  });

  it('com a troca de cartão já marcada para o mês que vem, o antigo sai sem perguntar e leva junto o que faltava', async () => {
    const velho = await novoCartao({ nome: 'Velho' });
    const novo = await novoCartao({ nome: 'Novo' });
    const { recorrencia } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Netflix', valor: 4_490, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, cartaoId: velho.id },
    });
    await ana.certo('mudarRecorrencia', { parametros: { id: recorrencia.id }, corpo: { cartaoId: novo.id, aPartirDe: '2027-02-10' } });
    expect(await ana.certo('apagarCartao', { parametros: { id: velho.id } })).toEqual({ resultado: 'apagado' });
    const { emAberto } = await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } });
    expect(emAberto.slice(0, 2).map((o) => [o.data, o.cartaoId])).toEqual([['2027-01-10', novo.id], ['2027-02-10', novo.id]]);
  });
});
