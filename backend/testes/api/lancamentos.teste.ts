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
});

const HOJE = '2026-12-28';
const saldoDe = async (p: Gente, id = p.contaId) => (await p.certo('listarContas')).contas.find((c) => c.id === id)?.saldo;
const gasto = (descricao: string, valor: number, extra: object = {}) => ({ tipo: 'despesa' as const, descricao, valor, data: HOJE, ...extra });
/** Só o que importa para conferir as contas do mês. */
async function mes(p: Gente, qual?: string) {
  const i = await p.certo('inicio', { busca: qual ? { mes: qual } : {} });
  return { saldo: i.saldo.total, gastos: i.gastos.total, pago: i.gastos.pago, aPagar: i.gastos.aPagar, entradas: i.entradas.total, aReceber: i.entradas.aReceber };
}

describe('o que cada tipo faz com o saldo e com os totais (tabela 4.2)', () => {
  it('um depois do outro, conferindo no centavo', async () => {
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 100_000 } });
    const { conta: poupanca } = await ana.certo('criarConta', { corpo: { nome: 'Poupança', tipo: 'poupanca' } });
    expect(await mes(ana)).toEqual({ saldo: 100_000, gastos: 0, pago: 0, aPagar: 0, entradas: 0, aReceber: 0 });

    await ana.certo('criarLancamento', { corpo: gasto('Mercado', 5_000) });
    expect(await mes(ana)).toMatchObject({ saldo: 95_000, gastos: 5_000, pago: 5_000 });

    await ana.certo('criarLancamento', { corpo: gasto('Mercado', 2_000, { estorno: true }) });
    expect(await mes(ana)).toMatchObject({ saldo: 97_000, gastos: 3_000, pago: 3_000, entradas: 0 });

    await ana.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Freela', valor: 20_000, data: HOJE } });
    expect(await mes(ana)).toMatchObject({ saldo: 117_000, gastos: 3_000, entradas: 20_000 });

    // Transferência: sai de uma, entra na outra, e não infla nada.
    await ana.certo('transferir', { corpo: { deContaId: ana.contaId, paraContaId: poupanca.id, valor: 10_000, data: HOJE } });
    expect(await saldoDe(ana)).toBe(107_000);
    expect(await saldoDe(ana, poupanca.id)).toBe(10_000);
    expect(await mes(ana)).toMatchObject({ saldo: 117_000, gastos: 3_000, entradas: 20_000 });

    // Ajuste: diz quanto tem de verdade.
    const ajuste = await ana.certo('ajustarSaldo', { parametros: { id: ana.contaId }, corpo: { saldo: 106_000 } });
    expect(ajuste).toMatchObject({ diferenca: -1_000, lancamento: { tipo: 'ajuste', sentido: 'saida', valor: 1_000 }, conta: { saldo: 106_000 } });
    expect(await mes(ana)).toMatchObject({ saldo: 116_000, gastos: 3_000, entradas: 20_000 });
    const semDiferenca = await ana.certo('ajustarSaldo', { parametros: { id: ana.contaId }, corpo: { saldo: 106_000 } });
    expect(semDiferenca).toMatchObject({ diferenca: 0, lancamento: null });

    // Empréstimo entra no saldo e não é renda.
    await ana.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Tio Zé', valor: 50_000, contaId: ana.contaId } });
    expect(await mes(ana)).toMatchObject({ saldo: 166_000, gastos: 3_000, entradas: 20_000 });

    // Previsto não é lançado: aparece em "a pagar" e não mexe no saldo.
    await ana.certo('criarLancamento', { corpo: gasto('Dentista', 8_000, { data: '2026-12-30' }) });
    await ana.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Venda', valor: 7_000, data: '2026-12-31' } });
    expect(await mes(ana)).toEqual({ saldo: 166_000, gastos: 11_000, pago: 3_000, aPagar: 8_000, entradas: 27_000, aReceber: 7_000 });
  });

  it('movimento anterior ao saldo inicial aparece nas análises, mas não mexe no saldo', async () => {
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 30_000, saldoInicialData: '2026-12-15' } });
    await ana.certo('criarLancamento', { corpo: gasto('Antigo', 4_000, { data: '2026-12-14' }) });
    await ana.certo('criarLancamento', { corpo: gasto('No dia', 1_000, { data: '2026-12-15' }) });
    expect(await mes(ana)).toMatchObject({ saldo: 29_000, gastos: 5_000 });
  });

  it('conta fora do saldo não entra no total', async () => {
    await ana.certo('criarConta', { corpo: { nome: 'Vale', tipo: 'vale', saldoInicial: 60_000, incluirNoSaldo: false } });
    await ana.certo('criarConta', { corpo: { nome: 'Carteira', tipo: 'dinheiro', saldoInicial: 5_000 } });
    expect((await ana.certo('listarContas')).saldo).toEqual({ total: 5_000, bruto: 5_000, guardado: 0 });
  });

  it('não deixa marcar como pago algo que ainda não aconteceu', async () => {
    const erro = await ana.erro('criarLancamento', 400, 'dados_invalidos', { corpo: gasto('Viagem', 1_000, { data: '2027-01-02', pago: true }) });
    expect(erro.campos?.['data']).toContain('ainda não chegou');
  });
});

describe('repetir o envio não duplica', () => {
  it('cinco pedidos iguais ao mesmo tempo gravam um lançamento só', async () => {
    const corpo = { ...gasto('Farmácia', 3_210), id: randomUUID() };
    const respostas = await Promise.all([1, 2, 3, 4, 5].map(() => ana.certo('criarLancamento', { corpo })));
    expect(respostas.filter((r) => !r.repetido)).toHaveLength(1);
    for (const r of respostas) expect(r.lancamentos.map((l) => l.id)).toEqual([corpo.id]);
    expect(await saldoDe(ana)).toBe(-3_210);
  });

  it('parcelado, transferência e ajuste também', async () => {
    const { conta: outra } = await ana.certo('criarConta', { corpo: { nome: 'Outra' } });
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Cartão', diaFechamento: 20, diaVencimento: 27 } });
    const compra = { ...gasto('Geladeira', 100_00, { cartaoId: cartao.id, parcelas: { quantidade: 3 } }), id: randomUUID() };
    const parceladas = await Promise.all([1, 2, 3].map(() => ana.certo('criarLancamento', { corpo: compra })));
    for (const r of parceladas) expect(r.lancamentos.map((l) => l.valor)).toEqual([3_334, 3_333, 3_333]);
    expect(parceladas.filter((r) => !r.repetido)).toHaveLength(1);

    const envio = { id: randomUUID(), deContaId: ana.contaId, paraContaId: outra.id, valor: 1_000, data: HOJE };
    const feitas = await Promise.all([1, 2, 3].map(() => ana.certo('transferir', { corpo: envio })));
    expect(feitas.filter((r) => !r.repetido)).toHaveLength(1);
    expect(await saldoDe(ana, outra.id)).toBe(1_000);

    const ajuste = { id: randomUUID(), saldo: 5_000 };
    await Promise.all([1, 2, 3].map(() => ana.certo('ajustarSaldo', { parametros: { id: outra.id }, corpo: ajuste })));
    expect(await saldoDe(ana, outra.id)).toBe(5_000);
    expect((await ana.certo('listarLancamentos', { busca: { tipo: 'ajuste' } })).itens).toHaveLength(1);
  });

  it('o id de outra pessoa não revela nem estraga nada', async () => {
    const beto = await api.gente('Beto');
    const id = randomUUID();
    await ana.certo('criarLancamento', { corpo: { ...gasto('Segredo', 999), id } });
    const erro = await beto.pedir('criarLancamento', { corpo: { ...gasto('Do Beto', 111), id } });
    expect(erro.status).toBeGreaterThanOrEqual(400);
    expect(JSON.stringify(erro.corpo)).not.toContain('Segredo');
    expect((await ana.certo('verLancamento', { parametros: { id } })).lancamento.descricao).toBe('Segredo');
  });
});

describe('hoje é o dia de quem usa, não o do servidor', () => {
  it('23h30 em São Paulo já é outro dia em UTC', async () => {
    api.em('2027-01-01T02:30:00Z');
    expect((await ana.certo('eu')).pessoa.hoje).toBe('2026-12-31');
    await ana.certo('criarLancamento', { corpo: gasto('Ceia', 9_000, { data: '2026-12-31' }) });
    expect(await mes(ana)).toMatchObject({ saldo: -9_000, gastos: 9_000 });
    await ana.erro('criarLancamento', 400, 'dados_invalidos', { corpo: gasto('Amanhã', 100, { data: '2027-01-01', pago: true }) });

    const joao = await api.gente('João', 'Asia/Tokyo');
    expect((await joao.certo('eu')).pessoa.hoje).toBe('2027-01-01');
    expect((await joao.certo('inicio')).mes).toBe('2027-01');
  });
});

describe('lista', () => {
  it('pagina sem repetir nem pular, mesmo com muitos no mesmo dia', async () => {
    for (let i = 0; i < 65; i++) {
      api.avancar(1_000);
      await ana.certo('criarLancamento', { corpo: gasto(`Item ${String(i).padStart(2, '0')}`, 100 + i, { data: i < 40 ? HOJE : '2026-12-20' }) });
    }
    const vistos: string[] = [];
    let cursor: string | undefined;
    let paginas = 0;
    do {
      const p = await ana.certo('listarLancamentos', { busca: { mes: '2026-12', limite: 20, ...(cursor ? { cursor } : {}) } });
      if (paginas === 0) expect(p.resumo).toEqual({ quantidade: 65, entradas: 0, saidas: 65 * 100 + (64 * 65) / 2 });
      else expect(p.resumo).toBeNull();
      vistos.push(...p.itens.map((l) => l.descricao));
      cursor = p.proximoCursor ?? undefined;
      paginas += 1;
    } while (cursor);
    expect(paginas).toBe(4);
    expect(new Set(vistos).size).toBe(65);
    // Do mais novo para o mais antigo: o último anotado do dia vem primeiro.
    expect(vistos[0]).toBe('Item 39');
    expect(vistos.at(-1)).toBe('Item 40');
    await ana.erro('listarLancamentos', 400, 'dados_invalidos', { busca: { cursor: 'inventado' } });
  });

  it('acha por texto sem acento, por valor, e não entende símbolo como comando', async () => {
    await ana.certo('criarLancamento', { corpo: gasto('Pão de Açúcar', 12_345) });
    await ana.certo('criarLancamento', { corpo: gasto('Café (.*) especial', 1_500, { observacao: 'com a Júlia' }) });
    await ana.certo('criarLancamento', { corpo: gasto('Posto', 20_000) });
    const buscar = async (busca: string) => (await ana.certo('listarLancamentos', { busca: { busca } })).itens.map((l) => l.descricao);
    expect(await buscar('pao de acucar')).toEqual(['Pão de Açúcar']);
    expect(await buscar('AÇÚCAR')).toEqual(['Pão de Açúcar']);
    expect(await buscar('.*')).toEqual(['Café (.*) especial']);
    expect(await buscar('(')).toEqual(['Café (.*) especial']);
    expect(await buscar('julia')).toEqual(['Café (.*) especial']);
    expect(await buscar('123,45')).toEqual(['Pão de Açúcar']);
    expect(await buscar('nada disso')).toEqual([]);
  });

  it('filtra por categoria (com as filhas), conta, situação e tipo', async () => {
    const mae = ana.cat('Comer fora');
    const { categoria: filha } = await ana.certo('criarCategoria', { corpo: { nome: 'Feira', tipo: 'despesa', icone: 'carrot', maeId: mae } });
    const { conta: carteira } = await ana.certo('criarConta', { corpo: { nome: 'Carteira', tipo: 'dinheiro' } });
    await ana.certo('criarLancamento', { corpo: gasto('Na mãe', 100, { categoriaId: mae }) });
    await ana.certo('criarLancamento', { corpo: gasto('Na filha', 200, { categoriaId: filha.id, contaId: carteira.id }) });
    await ana.certo('criarLancamento', { corpo: gasto('Atrasada', 300, { categoriaId: ana.cat('Casa'), data: '2026-12-10', pago: false }) });
    await ana.certo('criarLancamento', { corpo: gasto('Futura', 400, { categoriaId: ana.cat('Casa'), data: '2026-12-30' }) });
    const nomes = async (busca: object) => (await ana.certo('listarLancamentos', { busca })).itens.map((l) => l.descricao).sort();
    expect(await nomes({ categoriaId: mae })).toEqual(['Na filha', 'Na mãe']);
    expect(await nomes({ categoriaId: filha.id })).toEqual(['Na filha']);
    expect(await nomes({ contaId: carteira.id })).toEqual(['Na filha']);
    expect(await nomes({ situacao: 'pendente' })).toEqual(['Atrasada', 'Futura']);
    expect(await nomes({ situacao: 'atrasado' })).toEqual(['Atrasada']);
    expect(await nomes({ situacao: 'pago' })).toEqual(['Na filha', 'Na mãe']);
    expect(await nomes({ de: '2026-12-29', ate: '2026-12-31' })).toEqual(['Futura']);
    expect(await nomes({ tipo: 'receita' })).toEqual([]);
  });
});

describe('editar', () => {
  it('muda valor, data, conta e situação, e o saldo acompanha', async () => {
    const { conta: outra } = await ana.certo('criarConta', { corpo: { nome: 'Outra' } });
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000) });
    const parametros = { id: lancamentos[0]?.id ?? '' };
    await ana.certo('mudarLancamento', { parametros, corpo: { valor: 2_500, contaId: outra.id } });
    expect([await saldoDe(ana), await saldoDe(ana, outra.id)]).toEqual([0, -2_500]);
    await ana.certo('mudarLancamento', { parametros, corpo: { pago: false } });
    expect(await saldoDe(ana, outra.id)).toBe(0);
    await ana.certo('mudarLancamento', { parametros, corpo: { pago: true, observacao: 'nota\nfiscal' } });
    const { lancamento } = await ana.certo('verLancamento', { parametros });
    expect(lancamento).toMatchObject({ valor: 2_500, situacao: 'pago', contaId: outra.id, observacao: 'nota\nfiscal' });
    await ana.erro('mudarLancamento', 400, 'dados_invalidos', { parametros, corpo: { data: '2027-02-01', pago: true } });
    // Jogou para uma data que ainda não chegou: volta a ser "a pagar".
    const { lancamentos: adiado } = await ana.certo('mudarLancamento', { parametros, corpo: { data: '2027-02-01' } });
    expect(adiado[0]).toMatchObject({ data: '2027-02-01', situacao: 'pendente' });
    expect(await saldoDe(ana, outra.id)).toBe(0);
  });

  it('passa da conta para o cartão e volta', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Cartão', diaFechamento: 20, diaVencimento: 27 } });
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000) });
    const parametros = { id: lancamentos[0]?.id ?? '' };
    const noCartao = await ana.certo('mudarLancamento', { parametros, corpo: { cartaoId: cartao.id } });
    expect(noCartao.lancamentos[0]).toMatchObject({ contaId: null, cartaoId: cartao.id, situacao: 'na_fatura', faturaRef: '2027-01' });
    expect(await saldoDe(ana)).toBe(0);
    const naConta = await ana.certo('mudarLancamento', { parametros, corpo: { contaId: ana.contaId } });
    expect(naConta.lancamentos[0]).toMatchObject({ contaId: ana.contaId, cartaoId: null, situacao: 'pago', faturaRef: null });
    expect(await saldoDe(ana)).toBe(-1_000);
  });

  it('corrigir a categoria ensina o app e oferece arrumar os antigos', async () => {
    const compras = ana.cat('Compras');
    const casa = ana.cat('Casa');
    for (const data of ['2026-10-02', '2026-11-02', '2026-12-02']) await ana.certo('criarLancamento', { corpo: gasto('LOJA DO ZEZINHO 123', 1_000, { data, categoriaId: compras }) });
    const [ultimo] = (await ana.certo('listarLancamentos')).itens;
    const r = await ana.certo('mudarLancamento', { parametros: { id: ultimo?.id ?? '' }, corpo: { categoriaId: casa } });
    expect(r.aprendizado).toMatchObject({ categoriaId: casa, antigos: 2 });

    const novo = await ana.certo('criarLancamento', { corpo: gasto('Loja do Zezinho 456', 500) });
    expect(novo.lancamentos[0]?.categoriaId).toBe(casa);
    expect((await ana.certo('sugerirLancamento', { busca: { descricao: 'loja do zezinho' } }))).toMatchObject({ categoriaId: casa, origem: 'regra', contaId: ana.contaId });

    expect(await ana.certo('aplicarRegra', { corpo: { estabelecimento: r.aprendizado?.estabelecimento ?? '', categoriaId: casa } })).toEqual({ alterados: 2 });
    expect((await ana.certo('listarLancamentos', { busca: { categoriaId: compras } })).itens).toEqual([]);

    const { regras } = await ana.certo('listarRegras');
    expect(regras).toEqual([expect.objectContaining({ categoriaId: casa })]);
    await ana.certo('apagarRegra', { parametros: { id: regras[0]?.id ?? '' } });
    expect((await ana.certo('listarRegras')).regras).toEqual([]);
  });

  it('sem categoria informada, o app sugere pelo nome do lugar', async () => {
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('IFD*PIZZARIA CENTRAL', 4_500) });
    expect(lancamentos[0]?.categoriaId).toBe(ana.cat('Delivery'));
    const { lancamentos: estranho } = await ana.certo('criarLancamento', { corpo: gasto('Xyzw Qrst', 4_500) });
    expect(estranho[0]?.categoriaId).toBe(ana.cat('Outros'));
  });
});

describe('marcar como pago sem dizer a data', () => {
  it('a que estava em aberto quando o saldo foi informado sai do saldo hoje', async () => {
    // O saldo da conta foi informado em 28/12. A luz venceu dia 10 e estava em aberto.
    const criar = async (data: string) => (await ana.certo('criarLancamento', { corpo: gasto('Luz', 1_000, { data, pago: false }) })).lancamentos[0]?.id ?? '';
    const [uma, outra, futura] = [await criar('2026-12-10'), await criar('2026-12-11'), await criar('2027-01-05')];
    expect(await saldoDe(ana)).toBe(0);
    const r = await ana.certo('mudarLancamento', { parametros: { id: uma }, corpo: { pago: true } });
    expect(r.lancamentos[0]).toMatchObject({ situacao: 'pago', data: HOJE });
    await ana.certo('mudarVariosLancamentos', { corpo: { ids: [outra, futura], acao: { tipo: 'pagar' } } });
    expect((await ana.certo('listarLancamentos')).itens.map((l) => [l.situacao, l.data])).toEqual([['pago', HOJE], ['pago', HOJE], ['pago', HOJE]]);
    expect(await saldoDe(ana)).toBe(-3_000);
    // Se ela disser a data, vale a que ela disse.
    const antiga = await criar('2026-12-12');
    await ana.certo('mudarLancamento', { parametros: { id: antiga }, corpo: { pago: true, data: '2026-12-12' } });
    expect(await saldoDe(ana)).toBe(-3_000);
  });

  it('todas as parcelas de uma vez: a mesma regra vale para cada uma, e a do cartão espera a fatura', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Cartão', diaFechamento: 20, diaVencimento: 27 } });
    // Carnê com duas em aberto de antes do saldo, uma que passou para o cartão e uma que ainda vai vencer.
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('Sofá', 40_000, { data: '2026-10-10', pago: false, parcelas: { quantidade: 4 } }) });
    const [primeira = '', , terceira = ''] = lancamentos.map((l) => l.id);
    await ana.certo('mudarLancamento', { parametros: { id: terceira }, corpo: { cartaoId: cartao.id } });
    await ana.certo('mudarLancamento', { parametros: { id: primeira }, corpo: { pago: true, escopo: 'todas' } });
    const { parcelas } = await ana.certo('verLancamento', { parametros: { id: primeira } });
    expect(parcelas.map((p) => [p.data, p.situacao])).toEqual([[HOJE, 'pago'], [HOJE, 'pago'], ['2026-12-10', 'na_fatura'], ['2027-01-10', 'pendente']]);
    expect(await saldoDe(ana)).toBe(-20_000);

    // Mudar a fatura de todas também só mexe na que está no cartão.
    await ana.certo('mudarLancamento', { parametros: { id: terceira }, corpo: { faturaRef: '2027-03', escopo: 'todas' } });
    expect((await ana.certo('verLancamento', { parametros: { id: primeira } })).parcelas.map((p) => p.faturaRef)).toEqual([null, null, '2027-03', null]);
  });
});

describe('apagar e desfazer', () => {
  it('apagar devolve o saldo, e desfazer traz de volta igual', async () => {
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000, { observacao: 'presente' }) });
    const [antes] = lancamentos;
    const parametros = { id: antes?.id ?? '' };
    const { quantidade, desfazerId } = await ana.certo('apagarLancamento', { parametros });
    expect(quantidade).toBe(1);
    expect(await saldoDe(ana)).toBe(0);
    await ana.erro('verLancamento', 404, 'nao_encontrado', { parametros });
    const [a, b] = await Promise.all([1, 2].map(() => ana.pedir('desfazerLancamentos', { corpo: { desfazerId } })));
    expect([a?.status, b?.status].filter((s) => s === 200).length).toBeGreaterThanOrEqual(1);
    expect((await ana.certo('verLancamento', { parametros })).lancamento).toEqual(antes);
    expect(await saldoDe(ana)).toBe(-1_000);
  });

  it('em grupo: categoriza, paga, confere, apaga e desfaz', async () => {
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicialData: '2026-12-01' } });
    const ids: string[] = [];
    for (const [descricao, data] of [['Luz', '2026-12-10'], ['Água', '2026-12-11'], ['Gás', '2026-12-30']] as const) {
      const r = await ana.certo('criarLancamento', { corpo: gasto(descricao, 1_000, { data, pago: false }) });
      ids.push(r.lancamentos[0]?.id ?? '');
    }
    const casa = ana.cat('Casa');
    expect(await ana.certo('mudarVariosLancamentos', { corpo: { ids, acao: { tipo: 'categorizar', categoriaId: casa } } })).toMatchObject({ alterados: 3 });
    expect((await ana.certo('listarLancamentos', { busca: { categoriaId: casa } })).itens).toHaveLength(3);
    await ana.certo('mudarVariosLancamentos', { corpo: { ids, acao: { tipo: 'pagar' } } });
    const pagos = (await ana.certo('listarLancamentos', { busca: { situacao: 'pago' } })).itens;
    expect(pagos.map((l) => l.data).sort()).toEqual(['2026-12-10', '2026-12-11', HOJE]);
    expect(await saldoDe(ana)).toBe(-3_000);
    const { alterados, desfazerId } = await ana.certo('mudarVariosLancamentos', { corpo: { ids, acao: { tipo: 'apagar' } } });
    expect(alterados).toBe(3);
    expect(await saldoDe(ana)).toBe(0);
    expect(await ana.certo('desfazerLancamentos', { corpo: { desfazerId: desfazerId ?? '' } })).toEqual({ restaurados: 3 });
    expect(await saldoDe(ana)).toBe(-3_000);
  });

  it('o desfazer vale por um dia', async () => {
    const { lancamentos } = await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000) });
    const { desfazerId } = await ana.certo('apagarLancamento', { parametros: { id: lancamentos[0]?.id ?? '' } });
    api.avancar(25 * 3_600_000);
    await ana.erro('desfazerLancamentos', 404, 'nao_encontrado', { corpo: { desfazerId } });
  });
});

describe('contas', () => {
  it('extrato do mês com saldo depois de cada movimento', async () => {
    await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 10_000, saldoInicialData: '2026-11-01' } });
    await ana.certo('criarLancamento', { corpo: gasto('Novembro', 1_000, { data: '2026-11-20' }) });
    await ana.certo('criarLancamento', { corpo: gasto('Padaria', 500, { data: '2026-12-05' }) });
    await ana.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Venda', valor: 3_000, data: '2026-12-06' } });
    await ana.certo('criarLancamento', { corpo: gasto('A pagar', 700, { data: '2026-12-29' }) });
    const e = await ana.certo('extratoDaConta', { parametros: { id: ana.contaId } });
    expect(e).toMatchObject({ mes: '2026-12', saldoNoInicio: 9_000, entradas: 3_000, saidas: 500, saldoNoFim: 11_500 });
    expect(e.movimentos.map((m) => [m.lancamento.descricao, m.efeito, m.saldoDepois])).toEqual([['Venda', 3_000, 11_500], ['Padaria', -500, 8_500]]);
    expect(e.pendentes.map((l) => l.descricao)).toEqual(['A pagar']);
    const novembro = await ana.certo('extratoDaConta', { parametros: { id: ana.contaId }, busca: { mes: '2026-11' } });
    expect(novembro).toMatchObject({ saldoNoInicio: 10_000, saldoNoFim: 9_000 });
  });

  it('conta com histórico é arquivada; sem uso é apagada; a única não sai', async () => {
    await ana.erro('apagarConta', 409, 'conflito', { parametros: { id: ana.contaId } });
    const { conta: nova } = await ana.certo('criarConta', { corpo: { nome: 'Nova' } });
    expect(await ana.certo('apagarConta', { parametros: { id: nova.id } })).toEqual({ resultado: 'apagado' });
    const { conta: usada } = await ana.certo('criarConta', { corpo: { nome: 'Usada' } });
    await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000, { contaId: usada.id }) });
    expect(await ana.certo('apagarConta', { parametros: { id: usada.id } })).toEqual({ resultado: 'arquivado' });
    expect((await ana.certo('listarContas')).contas.find((c) => c.id === usada.id)).toMatchObject({ arquivada: true });
    expect((await ana.certo('listarLancamentos')).itens).toHaveLength(1);
  });

  it('conta com conta fixa e reserva pergunta para onde levar', async () => {
    const { conta: velha } = await ana.certo('criarConta', { corpo: { nome: 'Velha' } });
    const { recorrencia } = await ana.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 90_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 }, contaId: velha.id } });
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Viagem', contaId: velha.id, guardado: 1_000 } });
    const erro = await ana.erro('apagarConta', 409, 'precisa_mover', { parametros: { id: velha.id } });
    expect(erro.mensagem.length).toBeGreaterThan(20);
    await ana.certo('apagarConta', { parametros: { id: velha.id }, busca: { moverPara: ana.contaId } });
    expect((await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } })).recorrencia.contaId).toBe(ana.contaId);
    expect((await ana.certo('verReserva', { parametros: { id: reserva.id } })).reserva.contaId).toBe(ana.contaId);
  });

  it('o que ficou em aberto de antes também sai da conta arquivada', async () => {
    const { conta: velha } = await ana.certo('criarConta', { corpo: { nome: 'Velha' } });
    const base = { tipo: 'despesa', valor: 90_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 }, inicio: '2026-11-01', contaId: velha.id } as const;
    const { recorrencia: aluguel } = await ana.certo('criarRecorrencia', { corpo: { ...base, descricao: 'Aluguel' } });
    const { recorrencia: curso } = await ana.certo('criarRecorrencia', { corpo: { ...base, descricao: 'Curso', fim: '2026-12-10' } });
    await ana.certo('mudarRecorrencia', { parametros: { id: aluguel.id }, corpo: { valor: 95_000, aPartirDe: '2027-01-05' } });
    await ana.certo('criarLancamento', { corpo: gasto('Loja', 1_000, { contaId: velha.id }) });
    expect(await ana.certo('apagarConta', { parametros: { id: velha.id }, busca: { moverPara: ana.contaId } })).toEqual({ resultado: 'arquivado' });

    const { emAberto } = await ana.certo('verRecorrencia', { parametros: { id: aluguel.id } });
    expect(emAberto.slice(0, 3).map((o) => [o.data, o.valor, o.contaId])).toEqual([
      ['2026-11-05', 90_000, ana.contaId],
      ['2026-12-05', 90_000, ana.contaId],
      ['2027-01-05', 95_000, ana.contaId],
    ]);
    // Conta fixa que já acabou, mas ainda deve um mês: o pagamento não cai na conta arquivada.
    const { lancamento } = await ana.certo('confirmarOcorrencia', { parametros: { id: curso.id, ocorrencia: '2026-12' }, corpo: {} });
    expect(lancamento.contaId).toBe(ana.contaId);
  });
});
