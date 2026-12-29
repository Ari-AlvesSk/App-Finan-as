import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CorpoDaRota, RespostaDaRota } from '../../src/contrato/index.ts';
import { AGORA, type Api, type Gente, abrirApi } from '../apoio/api.ts';

let api: Api;
let ana: Gente;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());
beforeEach(async () => {
  api.em(AGORA);
  ana = await api.gente('Ana Souza');
  await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 100_000, saldoInicialData: '2026-12-01' } });
});

type Linha = CorpoDaRota<'analisarArquivo'>['linhas'][number];
type Analisada = RespostaDaRota<'analisarArquivo'>['linhas'][number];
const analisar = async (linhas: Linha[], destino: object = { contaId: ana.contaId }) => ana.certo('analisarArquivo', { corpo: { destino, linhas } as CorpoDaRota<'analisarArquivo'> });
/** O que a tela manda depois da conferência: as linhas marcadas, como o app sugeriu. */
const paraImportar = (linhas: Analisada[], originais: Linha[]): CorpoDaRota<'importar'>['linhas'] =>
  linhas.filter((l) => l.marcada).map((l) => ({
    data: l.data, descricao: l.descricao, original: l.original, valor: l.valor, tipo: l.tipo, estorno: l.estorno, categoriaId: l.categoriaId, identificador: originais[l.indice]?.identificador ?? null,
    contaFixa: l.contaFixa && { id: l.contaFixa.id, ocorrencia: l.contaFixa.ocorrencia }, fatura: l.fatura, faturaRef: l.faturaRef,
  }));
const importar = async (linhas: Linha[], destino: object = { contaId: ana.contaId }, id = randomUUID()) => {
  const { linhas: lidas } = await analisar(linhas, destino);
  return ana.certo('importar', { corpo: { id, nomeDoArquivo: 'extrato.csv', formato: 'csv', destino, linhas: paraImportar(lidas, linhas) } as CorpoDaRota<'importar'> });
};
const saldo = async () => (await ana.certo('listarContas')).saldo.total;

describe('conferir o arquivo', () => {
  it('reconhece gasto, entrada, conta fixa, fatura, dinheiro guardado e o que já foi anotado', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Compra', valor: 33_340, data: '2026-12-10', cartaoId: cartao.id } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Padaria do Zé', valor: 1_250, data: '2026-12-15' } });
    const { recorrencia: aluguel } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 90_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, inicio: '2026-12-01', palavras: ['Imobiliaria Lar'] },
    });
    const { linhas, resumo } = await analisar([
      { data: '2026-12-11', descricao: 'Pagamento de boleto efetuado - IMOBILIARIA LAR LTDA', valor: -91_500 },
      { data: '2026-12-15', descricao: 'Compra no débito - PADARIA DO ZE', valor: -1_250 },
      { data: '2026-12-16', descricao: 'Compra no débito - DROGASIL 1234 SAO PAULO', valor: -4_590 },
      { data: '2026-12-18', descricao: 'Aplicação RDB', valor: -20_000 },
      { data: '2026-12-20', descricao: 'Transferência recebida pelo Pix - EMPRESA XPTO LTDA', valor: 350_000 },
      { data: '2026-12-22', descricao: 'Transferência enviada pelo Pix - ANA SOUZA - •••.123', valor: -5_000 },
      { data: '2026-12-27', descricao: 'Pagamento de fatura', valor: -33_340 },
      { data: '2026-11-20', descricao: 'Mercado Central', valor: -7_000 },
    ]);
    const [boleto, padaria, drogaria, rdb, empresa, propria, fatura, antiga] = linhas;
    expect(boleto).toMatchObject({ descricao: 'Aluguel', valor: 91_500, marcada: true, contaFixa: { id: aluguel.id, ocorrencia: '2026-12', valorEsperado: 90_000 } });
    expect(padaria).toMatchObject({ marcada: false, repetida: { descricao: 'Padaria do Zé', data: '2026-12-15' } });
    expect(drogaria).toMatchObject({ descricao: 'Drogasil', categoriaId: ana.cat('Farmácia'), marcada: true, repetida: null });
    expect(rdb).toMatchObject({ marcada: false, aviso: expect.stringContaining('guardado') });
    expect(empresa).toMatchObject({ tipo: 'receita', valor: 350_000, marcada: true });
    expect(propria).toMatchObject({ marcada: false, aviso: expect.stringContaining('entre contas suas') });
    expect(fatura).toMatchObject({ tipo: 'pagamento_fatura', categoriaId: null, fatura: { cartaoId: cartao.id, ref: '2026-12' }, marcada: true });
    expect(antiga).toMatchObject({ antesDoSaldo: true, marcada: true, aviso: expect.stringContaining('não muda o saldo') });
    expect(resumo).toEqual({ total: 8, marcadas: 5, repetidas: 1, antesDoSaldo: 1 });
    // Só olhou: nada foi gravado.
    expect((await ana.certo('listarImportacoes')).importacoes).toEqual([]);
  });

  it('arquivo do cartão: compra negativa, estorno positivo, pagamento desmarcado e fatura escolhida', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    const linhas: Linha[] = [
      { data: '2026-12-21', descricao: 'Netflix.com', valor: -4_490 },
      { data: '2026-12-22', descricao: 'Estorno de Loja X', valor: 2_000 },
      { data: '2026-12-23', descricao: 'Pagamento recebido', valor: 33_340 },
      { data: '2026-12-10', descricao: 'Loja Y - Parcela 2/5', valor: -10_000 },
    ];
    const solto = await analisar(linhas, { cartaoId: cartao.id });
    expect(solto.linhas.map((l) => [l.tipo, l.estorno, l.marcada, l.faturaRef])).toEqual([
      ['despesa', false, true, '2027-01'], ['despesa', true, true, '2027-01'], ['pagamento_fatura', false, false, null], ['despesa', false, true, '2026-12'],
    ]);
    const inteira = await analisar(linhas, { cartaoId: cartao.id, faturaRef: '2027-01' });
    expect(inteira.linhas.filter((l) => l.tipo === 'despesa').every((l) => l.faturaRef === '2027-01')).toBe(true);
    await importar(linhas, { cartaoId: cartao.id, faturaRef: '2027-01' });
    expect((await ana.certo('verFatura', { parametros: { id: cartao.id, ref: '2027-01' } })).fatura.total).toBe(4_490 - 2_000 + 10_000);
    expect(await saldo()).toBe(100_000);
  });
});

describe('importar e desfazer', () => {
  const linhas: Linha[] = [
    { data: '2026-12-16', descricao: 'Compra no débito - DROGASIL 1234', valor: -4_590, identificador: 'abc-1' },
    { data: '2026-12-20', descricao: 'Transferência recebida pelo Pix - EMPRESA XPTO', valor: 350_000, identificador: 'abc-2' },
    { data: '2026-11-20', descricao: 'Mercado Central', valor: -7_000, identificador: 'abc-3' },
  ];

  it('entra uma vez só, mesmo com envio repetido, e o mesmo arquivo depois vem todo desmarcado', async () => {
    const id = randomUUID();
    const { linhas: lidas } = await analisar(linhas);
    const corpo = { id, nomeDoArquivo: 'extrato.csv', formato: 'csv' as const, destino: { contaId: ana.contaId }, linhas: paraImportar(lidas, linhas) };
    const respostas = await Promise.all([1, 2, 3].map(() => ana.certo('importar', { corpo })));
    expect(respostas.filter((r) => !r.repetida)).toHaveLength(1);
    expect(respostas[0]?.importacao).toMatchObject({ quantidade: 3, entradas: 350_000, saidas: 11_590, de: '2026-11-20', ate: '2026-12-20' });
    // O de novembro é de antes do saldo inicial: não mexe nele.
    expect(await saldo()).toBe(100_000 + 350_000 - 4_590);
    const { itens } = await ana.certo('listarLancamentos');
    expect(itens).toHaveLength(3);
    expect(itens.every((l) => l.origem === 'importacao' && l.importacaoId === id)).toBe(true);

    const deNovo = await analisar(linhas);
    expect(deNovo.linhas.every((l) => !l.marcada && l.repetida?.certeza)).toBe(true);
  });

  it('desfazer tira tudo o que entrou e deixa importar de novo', async () => {
    const { importacao } = await importar(linhas);
    expect(await ana.certo('desfazerImportacao', { parametros: { id: importacao.id } })).toEqual({ apagados: 3 });
    expect(await saldo()).toBe(100_000);
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);
    expect((await ana.certo('listarImportacoes')).importacoes).toEqual([expect.objectContaining({ id: importacao.id, desfeitaEm: expect.any(String) })]);
    await ana.erro('desfazerImportacao', 409, 'conflito', { parametros: { id: importacao.id } });
    expect((await analisar(linhas)).resumo.marcadas).toBe(3);
    await importar(linhas);
    expect((await ana.certo('listarLancamentos')).itens).toHaveLength(3);
  });

  it('paga a conta fixa casada, e desfazer a deixa em aberto outra vez', async () => {
    const { recorrencia } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Luz', valor: 15_000, valorVariavel: true, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, inicio: '2026-12-01', palavras: ['ENEL'] },
    });
    const { importacao } = await importar([{ data: '2026-12-12', descricao: 'ENEL DISTRIBUICAO SP', valor: -18_330 }]);
    let r = await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } });
    expect(r.recorrencia).toMatchObject({ atrasadas: 0, valor: 18_330 });
    expect(r.confirmadas).toEqual([expect.objectContaining({ valor: 18_330, data: '2026-12-12' })]);
    await ana.certo('desfazerImportacao', { parametros: { id: importacao.id } });
    r = await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } });
    expect(r.recorrencia.atrasadas).toBe(1);
  });

  it('corrigir a categoria na conferência ensina o app', async () => {
    const { linhas: lidas } = await analisar([{ data: '2026-12-16', descricao: 'XYZ COMERCIO', valor: -4_590 }]);
    const marcadas = paraImportar(lidas, []).map((l) => ({ ...l, categoriaId: ana.cat('Pets') }));
    await ana.certo('importar', { corpo: { id: randomUUID(), nomeDoArquivo: 'x.csv', formato: 'csv', destino: { contaId: ana.contaId }, linhas: marcadas } });
    expect((await analisar([{ data: '2026-12-18', descricao: 'XYZ COMERCIO', valor: -999 }])).linhas[0]?.categoriaId).toBe(ana.cat('Pets'));
  });

  it('diz em qual linha está o problema e não grava nada', async () => {
    const boa = { data: '2026-12-16', descricao: 'Boa', valor: 100, tipo: 'despesa' as const };
    const corpo = { id: randomUUID(), nomeDoArquivo: 'x.csv', formato: 'csv' as const, destino: { contaId: ana.contaId } };
    const erro = await ana.erro('importar', 400, 'dados_invalidos', { corpo: { ...corpo, linhas: [boa, { ...boa, categoriaId: randomUUID() }] } });
    expect(Object.keys(erro.campos ?? {})).toEqual(['linhas.1']);
    expect(erro.mensagem).toMatch(/^Linha 2 \(Boa\)/);
    await ana.erro('importar', 400, 'dados_invalidos', { corpo: { ...corpo, linhas: [] } });
    await ana.erro('analisarArquivo', 400, 'dados_invalidos', { corpo: { destino: {}, linhas: [{ data: '2026-12-16', descricao: 'x', valor: -1 }] } });
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);
  });

  it('2.000 linhas de uma vez, em poucos segundos', async () => {
    const muitas: Linha[] = Array.from({ length: 2000 }, (_, i) => ({ data: `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, descricao: `Loja número ${i % 300} do bairro`, valor: -(100 + i), identificador: `t${i}` }));
    const comeco = performance.now();
    const { importacao } = await importar(muitas);
    expect(importacao.quantidade).toBe(2000);
    expect(performance.now() - comeco).toBeLessThan(15_000);
    expect(await ana.certo('desfazerImportacao', { parametros: { id: importacao.id } })).toEqual({ apagados: 2000 });
  }, 60_000);
});
