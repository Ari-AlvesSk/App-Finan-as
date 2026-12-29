import { describe, expect, it } from 'vitest';
import { somarDias } from '../../src/dominio/datas.ts';
import {
  type FaturaPossivel,
  type JaAnotado,
  type LinhaParaComparar,
  acharRepetidas,
  classificarLinha,
  escolherFatura,
  lerParcela,
  nomeParaMostrar,
  pareceDaPropriaPessoa,
} from '../../src/dominio/extrato.ts';
import { lerDataDaCaptura, lerNotificacao } from '../../src/dominio/notificacao.ts';
import { montarCsv, semFormula } from '../../src/dominio/planilha.ts';

const HOJE = '2026-12-28';

describe('nome bom de ler', () => {
  it.each([
    ['PAG*PadariaDoZe 1234 SAO PAULO BR', 'Padariadoze'],
    ['IFD*Restaurante Bom Prato', 'Restaurante Bom Prato'],
    ['Transferência enviada pelo Pix - MARIA DE SOUZA - •••.123.456-•• - BANCO X (0001) Agência: 1 Conta: 2', 'Pix para Maria de Souza'],
    ['Transferência recebida pelo Pix - JOAO SILVA - •••.123.456-•• - BANCO X', 'Pix de Joao Silva'],
    ['CPFL ENERGIA 000123456', 'CPFL Energia'],
    ['Padaria do Zé', 'Padaria do Zé'],
    ['Compra no débito - Mercado Central', 'Mercado Central'],
  ])('%s vira %s', (original, esperado) => expect(nomeParaMostrar(original)).toBe(esperado));
});

describe('que tipo de linha é', () => {
  it.each([
    ['Compra no débito - Mercado', -5000, 'conta', 'despesa', false],
    ['Salário Empresa X', 350000, 'conta', 'receita', false],
    ['Pagamento de fatura', -80000, 'conta', 'pagamento_fatura', false],
    ['PAGTO FATURA CARTAO', -80000, 'conta', 'pagamento_fatura', false],
    ['PGTO CARTAO CREDITO', -80000, 'conta', 'pagamento_fatura', false],
    ['Pagamento de boleto efetuado - ENEL', -12000, 'conta', 'despesa', false],
    ['Aplicação RDB', -50000, 'conta', 'interno', false],
    ['Resgate RDB', 50000, 'conta', 'interno', false],
    ['Rendimento da conta', 12, 'conta', 'receita', false],
    ['Estorno - Loja Y', 3000, 'conta', 'despesa', true],
    ['UBER TRIP', -2490, 'cartao', 'despesa', false],
    ['Pagamento recebido', 120000, 'cartao', 'pagamento_fatura', false],
    ['PAGTO. POR DEB EM C/C', 120000, 'cartao', 'pagamento_fatura', false],
    ['Loja Z', 9900, 'cartao', 'despesa', true],
  ] as const)('%s (%i) em %s', (descricao, valor, destino, tipo, estorno) => {
    expect(classificarLinha({ descricao, valor }, destino)).toEqual({ tipo, estorno });
  });
});

describe('linhas repetidas', () => {
  const linha = (p: Partial<LinhaParaComparar> = {}): LinhaParaComparar => ({ data: HOJE, valor: 5000, sentido: 'saida', estabelecimento: 'MERCADO CENTRAL', identificador: null, parcela: null, ...p });
  const anotado = (id: string, p: Partial<JaAnotado> = {}): JaAnotado => ({
    ...linha(),
    id,
    descricao: 'Mercado',
    apelidos: [],
    feitoAMao: true,
    automatico: false,
    emOutroLugar: false,
    ...p,
  });

  it('mesmo código do banco é certeza, mesmo com outro nome e outra data', () => {
    const r = acharRepetidas([linha({ identificador: 'x1' })], [anotado('a', { identificador: 'x1', estabelecimento: 'OUTRO', data: '2026-12-01', feitoAMao: false })]);
    expect(r[0]).toMatchObject({ id: 'a', certeza: true });
  });
  it('códigos diferentes são compras diferentes', () => {
    expect(acharRepetidas([linha({ identificador: 'x1' })], [anotado('a', { identificador: 'x2', feitoAMao: false })])).toEqual([null]);
  });
  it('mesmo valor e lugar em até 3 dias', () => {
    expect(acharRepetidas([linha()], [anotado('a')])[0]?.certeza).toBe(true);
    expect(acharRepetidas([linha()], [anotado('a', { data: '2026-12-25' })])[0]?.certeza).toBe(false);
    expect(acharRepetidas([linha()], [anotado('a', { data: '2026-12-24' })])).toEqual([null]);
  });
  it('nome diferente só conta se a pessoa anotou à mão e no mesmo dia ou no vizinho', () => {
    expect(acharRepetidas([linha()], [anotado('a', { estabelecimento: 'ALMOCO', data: '2026-12-27' })])[0]).toMatchObject({ id: 'a', certeza: false });
    expect(acharRepetidas([linha()], [anotado('a', { estabelecimento: 'ALMOCO', data: '2026-12-26' })])).toEqual([null]);
    expect(acharRepetidas([linha()], [anotado('a', { estabelecimento: 'ALMOCO', feitoAMao: false })])).toEqual([null]);
  });
  it('cada anotação serve para uma linha só, e a mais parecida ganha', () => {
    const passagens = [linha({ estabelecimento: 'METRO', valor: 440 }), linha({ estabelecimento: 'METRO', valor: 440 })];
    expect(acharRepetidas(passagens, [anotado('a', { estabelecimento: 'METRO', valor: 440 })]).filter(Boolean)).toHaveLength(1);
    const r = acharRepetidas([linha({ estabelecimento: 'PADARIA' }), linha()], [anotado('a'), anotado('b', { estabelecimento: 'PADARIA' })]);
    expect(r.map((x) => x?.id)).toEqual(['b', 'a']);
  });
  it('parcela é reconhecida pelo número, mesmo com a data da compra', () => {
    const terceira = linha({ estabelecimento: 'LOJA X', valor: 10000, data: '2026-10-10', parcela: { numero: 3, total: 10 } });
    const outra = anotado('b', { estabelecimento: 'LOJA X', valor: 10000, data: '2026-10-10', parcela: { numero: 1, total: 10 } });
    const certa = anotado('a', { estabelecimento: 'LOJA X', valor: 10000, data: '2026-12-10', parcela: { numero: 3, total: 10 } });
    expect(acharRepetidas([terceira], [outra, certa])[0]).toMatchObject({ id: 'a', certeza: true });
    expect(acharRepetidas([terceira], [outra])).toEqual([null]);
  });
  it('conta fixa automática com o valor novo ainda é a mesma conta', () => {
    const netflix = anotado('a', { estabelecimento: 'STREAMING', apelidos: ['NETFLIX'], valor: 4490, automatico: true, feitoAMao: false, data: '2026-12-24' });
    expect(acharRepetidas([linha({ estabelecimento: 'NETFLIX', valor: 5590 })], [netflix])[0]).toMatchObject({ id: 'a', certeza: false, valor: 4490 });
    expect(acharRepetidas([linha({ estabelecimento: 'NETFLIX', valor: 5590 })], [{ ...netflix, automatico: false }])).toEqual([null]);
  });
  it('anotado em outra conta só conta com o mesmo nome e no mesmo dia', () => {
    expect(acharRepetidas([linha()], [anotado('a', { emOutroLugar: true })])[0]).toMatchObject({ id: 'a', certeza: false });
    expect(acharRepetidas([linha()], [anotado('a', { emOutroLugar: true, estabelecimento: 'ALMOCO' })])).toEqual([null]);
    expect(acharRepetidas([linha({ identificador: 'x' })], [anotado('a', { emOutroLugar: true, identificador: 'x', feitoAMao: false })])).toEqual([null]);
  });
  it('arquivo grande contra anos de anotações não prende o servidor, que atende todo mundo', () => {
    const dia = (i: number) => somarDias(HOJE, -(i % 365));
    const linhas = Array.from({ length: 2_000 }, (_, i) => linha({ valor: 1_000 + i, data: dia(i) }));
    const anotados = Array.from({ length: 6_000 }, (_, i) => anotado(`a${i}`, { valor: 10_000 + i, data: dia(i) }));
    const comeco = performance.now();
    const r = acharRepetidas(linhas, [...anotados, anotado('igual', { valor: 1_007, data: dia(7) })]);
    expect(performance.now() - comeco).toBeLessThan(1_000);
    expect(r.flatMap((x, i) => (x ? [[i, x.id]] : []))).toEqual([[7, 'igual']]);
  });
  it('sinal diferente não é a mesma coisa', () => {
    expect(acharRepetidas([linha({ sentido: 'entrada' })], [anotado('a')])).toEqual([null]);
  });
});

describe('outras pistas do extrato', () => {
  it.each([
    ['LOJA X 02/10', { numero: 2, total: 10 }],
    ['Loja X - Parcela 3/12', { numero: 3, total: 12 }],
    ['LOJA X PARC 01 DE 06', { numero: 1, total: 6 }],
    ['LOJA X (4/5)', { numero: 4, total: 5 }],
    ['COMPRA 28/12', null],
    ['LOJA 1/1', null],
    ['UBER TRIP', null],
  ])('parcela em %s', (texto, esperado) => expect(lerParcela(texto)).toEqual(esperado));

  it('reconhece dinheiro indo para a própria pessoa', () => {
    const linha = 'Transferência enviada pelo Pix - MARIA CLARA DE SOUZA - •••.123 - BANCO X';
    expect(pareceDaPropriaPessoa(linha, 'Maria Souza')).toBe(true);
    expect(pareceDaPropriaPessoa(linha, 'Maria Silva')).toBe(false);
    expect(pareceDaPropriaPessoa(linha, 'Maria')).toBe(false);
    expect(pareceDaPropriaPessoa('LOJA MARIA SOUZA', 'Maria Souza')).toBe(false);
  });

  it('escolhe a fatura do pagamento', () => {
    const f = (p: Partial<FaturaPossivel>): FaturaPossivel => ({ cartaoId: 'c1', ref: '2026-12', vencimento: '2026-12-10', falta: 50000, total: 50000, citado: false, ...p });
    const faturas = [f({}), f({ ref: '2027-01', vencimento: '2027-01-10', falta: 80000, total: 80000 }), f({ cartaoId: 'c2', vencimento: '2026-12-12', falta: 30000, total: 90000, citado: true })];
    expect(escolherFatura({ valor: 80000, data: '2026-12-15' }, faturas)).toEqual({ cartaoId: 'c1', ref: '2027-01' });
    expect(escolherFatura({ valor: 90000, data: '2026-12-12' }, faturas)).toEqual({ cartaoId: 'c2', ref: '2026-12' });
    expect(escolherFatura({ valor: 12345, data: '2026-12-10' }, faturas)).toEqual({ cartaoId: 'c2', ref: '2026-12' });
    expect(escolherFatura({ valor: 12345, data: '2026-12-10' }, faturas.slice(0, 2))).toEqual({ cartaoId: 'c1', ref: '2026-12' });
    expect(escolherFatura({ valor: 50000, data: '2026-06-01' }, faturas)).toBeNull();
  });
});

describe('notificação do banco', () => {
  const ler = (t: string) => lerNotificacao(t, HOJE);

  it.each([
    ['Compra de R$ 24,90 APROVADA em UBER *TRIP para o cartão com final 1234', { tipo: 'gasto', valor: 2490, lugar: 'UBER *TRIP', final: '1234', forma: 'cartao' }],
    ['Compra aprovada no cartão final 5678, valor R$ 1.250,00, em 27/12 às 12:30, em POSTO SHELL.', { tipo: 'gasto', valor: 125000, lugar: 'POSTO SHELL', final: '5678', data: '2026-12-27' }],
    ['BRADESCO CARTOES: COMPRA APROVADA NO CARTAO FINAL 4321 EM 28/12/2026 10:13 NO VALOR DE R$ 12,50 EM PADARIA REAL', { valor: 1250, lugar: 'PADARIA REAL', final: '4321', data: HOJE }],
    ['Compra no débito aprovada: R$ 10,00 em Mercado X', { valor: 1000, lugar: 'Mercado X', forma: 'conta' }],
    ['Compra de R$ 300,00 em 3x aprovada em LOJA Y. Limite disponível: R$ 4.000,00', { valor: 30000, lugar: 'LOJA Y', parcelas: 3 }],
    ['Você enviou um Pix de R$ 50,00 para João Silva', { tipo: 'gasto', valor: 5000, lugar: 'João Silva', forma: 'conta' }],
    ['Pix recebido! Você recebeu R$ 100,00 de Maria Souza.', { tipo: 'entrada', valor: 10000, lugar: 'Maria Souza' }],
    ['Transferência recebida: R$ 1.500,00 de EMPRESA LTDA', { tipo: 'entrada', valor: 150000, lugar: 'EMPRESA LTDA' }],
    ['Estorno de R$ 30,00 em Loja Z', { tipo: 'estorno', valor: 3000, lugar: 'Loja Z' }],
    ['PADARIA DO ZE\nR$ 12,00 com Visa •••• 1234', { tipo: 'gasto', valor: 1200, lugar: 'PADARIA DO ZE', final: '1234' }],
  ])('%s', (texto, esperado) => expect(ler(texto)).toMatchObject(esperado));

  it.each([
    'Compra de R$ 50,00 NEGADA em LOJA X. Fale com a gente.',
    'Compra não autorizada: R$ 80,00 em LOJA X',
    'Sua fatura fechou em R$ 1.234,00 e vence dia 05/01',
    'Recebemos o seu pagamento de R$ 500,00',
    'Seu limite aumentou para R$ 5.000,00',
    'Oferta: TV por R$ 1.999,00 só hoje',
    'Bom dia! Confira as novidades.',
    '',
  ])('não anota: %s', (texto) => expect(ler(texto).tipo).toBe('ignorar'));

  it('a data só vale se for de poucos dias atrás', () => {
    expect(ler('Compra de R$ 5,00 em X9 LANCHES dia 03/02')).toMatchObject({ data: null });
    expect(lerNotificacao('Compra de R$ 5,00 em LANCHES dia 31/12', '2027-01-02')).toMatchObject({ data: '2026-12-31' });
  });

  it('data mandada pelo celular', () => {
    expect(lerDataDaCaptura('2026-12-27T22:10:00-03:00', HOJE)).toBe('2026-12-27');
    expect(lerDataDaCaptura('27/12/2026 22:10', HOJE)).toBe('2026-12-27');
    expect(lerDataDaCaptura('2027-01-05', HOJE)).toBeNull();
    expect(lerDataDaCaptura('ontem', HOJE)).toBeNull();
    expect(lerDataDaCaptura(undefined, HOJE)).toBeNull();
  });
});

describe('planilha', () => {
  it.each([
    ['=SOMA(A1)', "'=SOMA(A1)"],
    ['+55 11', "'+55 11"],
    ['-10', "'-10"],
    ['@nome', "'@nome"],
    [' =1+1', "' =1+1"],
    ['\t=1', "'\t=1"],
    ['Mercado = bom', 'Mercado = bom'],
  ])('neutraliza fórmula: %j', (texto, esperado) => expect(semFormula(texto)).toBe(esperado));

  const colunas = [{ titulo: 'Data', tipo: 'data' }, { titulo: 'Descrição', tipo: 'texto' }, { titulo: 'Valor', tipo: 'dinheiro' }] as const;
  const linhas = [['2026-12-28', 'Pão "da casa"; 2 un', -123456], ['2026-12-01', '=1+1', null]];
  it('CSV do Excel brasileiro', () => {
    expect(montarCsv(colunas, linhas, { separador: ';', data: 'brasileira', bom: true })).toBe(
      '\ufeffData;Descrição;Valor\r\n28/12/2026;"Pão ""da casa""; 2 un";"-1234,56"\r\n01/12/2026;\'=1+1;\r\n',
    );
  });
  it('CSV da planilha viva', () => {
    expect(montarCsv(colunas, linhas, { separador: ',', data: 'iso', bom: false })).toBe(
      'Data,Descrição,Valor\r\n2026-12-28,"Pão ""da casa""; 2 un","-1234,56"\r\n2026-12-01,\'=1+1,\r\n',
    );
  });
});
