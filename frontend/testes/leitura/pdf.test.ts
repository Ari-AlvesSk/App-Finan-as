import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { describe, expect, test } from 'vitest';
import { PedeSenha, comprasNegativas, leituraDoPdf } from '../../src/leitura/index.ts';
import { lerPdf } from '../../src/leitura/pdf.ts';
import { type Texto, montarPdf } from '../apoio/pdf.ts';

const HOJE = '2026-12-28';
const ler = async (paginas: Texto[][], nome = 'arquivo.pdf', senha?: string) => leituraDoPdf(await lerPdf(pdfjs, montarPdf(paginas, senha), senha), nome, HOJE);
/** Linhas de cima para baixo, a cada 14 pontos. */
const tabela = (linhas: readonly (readonly (readonly [number, string])[])[], topo = 780): Texto[] => linhas.flatMap((l, i) => l.map(([x, t]): Texto => [x, topo - i * 14, t]));

describe('fatura em PDF', () => {
  const nubank = tabela([
    [[40, 'Nu Pagamentos S.A.']],
    [[40, 'FATURA 05 JAN 2027'], [300, 'EMISSÃO E ENVIO 28 DEZ 2026']],
    [[40, 'Data de vencimento: 05 JAN 2027']],
    [[40, 'Total a pagar'], [480, 'R$ 245,70']],
    [[40, 'Pagamento mínimo para não ficar em atraso'], [480, 'R$ 36,85']],
    [[40, 'TRANSAÇÕES DE 28 NOV A 28 DEZ']],
    [[40, '28 NOV'], [110, '•••• 1234'], [180, 'Ifood *Restaurante da Esquina'], [480, 'R$ 45,90']],
    [[40, '02 DEZ'], [110, '•••• 1234'], [180, 'Magazine Luiza - Parcela 2/10'], [480, 'R$ 120,00']],
    [[40, '05 DEZ'], [180, 'Pagamento em 05 DEZ'], [480, '\u2212R$ 1.003,61']],
    [[40, '12 DEZ'], [110, '•••• 1234'], [180, 'Posto Shell'], [480, 'R$ 99,80']],
    [[40, '13 DEZ'], [110, '•••• 1234'], [180, 'Estorno de "Loja X"'], [480, '\u2212R$ 20,00']],
  ]);

  test('acha as compras, o ano que falta, o vencimento e a soma', async () => {
    const l = await ler([nubank]);
    expect(l).toMatchObject({ formato: 'pdf', banco: 'nubank', cartao: true, fatura: '2027-01' });
    expect(l.linhas).toEqual([
      { data: '2026-11-28', descricao: 'Ifood *Restaurante da Esquina', valor: 4590 },
      { data: '2026-12-02', descricao: 'Magazine Luiza - Parcela 2/10', valor: 12000 },
      { data: '2026-12-05', descricao: 'Pagamento recebido', valor: -100361 },
      { data: '2026-12-12', descricao: 'Posto Shell', valor: 9980 },
      { data: '2026-12-13', descricao: 'Estorno de "Loja X"', valor: -2000 },
    ]);
    expect(l.totais).toContain(4590 + 12000 + 9980 - 2000);
    expect(comprasNegativas(l.linhas).map((x) => x.valor)).toEqual([-4590, -12000, 100361, -9980, 2000]);
  });

  test('duas colunas de compras lado a lado, com as próximas faturas de fora', async () => {
    const linhas = tabela([
      [[40, 'Banco Itaú'], [320, 'Vencimento'], [420, 'Total desta fatura'], [500, 'Pagamento mínimo']],
      [[320, '10/01/2027'], [420, 'R$ 310,00'], [500, 'R$ 46,50']],
      [[40, 'Lançamentos: compras e saques'], [320, 'Lançamentos: compras e saques']],
      [[40, '28/11'], [80, 'PADARIA PAO QUENTE'], [250, '10,00'], [320, '05/12'], [360, 'UBER *TRIP'], [540, '24,90']],
      [[80, 'ALIMENTAÇÃO .SAO PAULO'], [360, 'VEÍCULOS .SAO PAULO']],
      [[40, '30/11'], [80, 'MERCADO BOM PRECO'], [250, '1.215,10'], [320, '09/12'], [360, 'FARMACIA CENTRAL'], [540, '60,00']],
      [[40, '01/12'], [80, 'LOJA DE ROUPA 02/03'], [250, '100,00'], [320, '11/12'], [360, 'CINEMA'], [540, '40,00']],
      [[320, 'Compras parceladas - próximas faturas']],
      [[320, '01/12'], [360, 'LOJA DE ROUPA 03/03'], [540, '100,00']],
      [[320, 'Total para próximas faturas'], [540, '100,00']],
    ]);
    const l = await ler([linhas]);
    expect(l).toMatchObject({ banco: 'itau', cartao: true, fatura: '2027-01' });
    expect(l.linhas.map((x) => [x.data, x.descricao, x.valor])).toEqual([
      ['2026-11-28', 'PADARIA PAO QUENTE', 1000],
      ['2026-11-30', 'MERCADO BOM PRECO', 121510],
      ['2026-12-01', 'LOJA DE ROUPA 02/03', 10000],
      ['2026-12-05', 'UBER *TRIP', 2490],
      ['2026-12-09', 'FARMACIA CENTRAL', 6000],
      ['2026-12-11', 'CINEMA', 4000],
    ]);
  });
});

describe('extrato em PDF', () => {
  test('dia no título e o sinal dito pelo "Total de saídas"', async () => {
    const l = await ler([
      tabela([
        [[40, 'Nu Pagamentos S.A.'], [300, '01 DE DEZEMBRO DE 2026 a 31 DE DEZEMBRO DE 2026']],
        [[40, 'Saldo inicial'], [480, '100,00']],
        [[40, 'Total de entradas'], [480, '+1.500,00']],
        [[40, 'Movimentações']],
        [[40, '01 DEZ 2026'], [110, 'Total de entradas'], [480, '+ 1.500,00']],
        [[110, 'Transferência recebida pelo Pix'], [260, 'JOAO DA SILVA - 0260'], [490, '1.500,00']],
        [[260, 'Agência: 1 Conta: 12345-6']],
        [[110, 'Total de saídas'], [480, '- 45,90']],
        [[110, 'Compra no débito'], [260, 'PADARIA PAO QUENTE'], [495, '45,90']],
        [[40, '03 DEZ 2026'], [110, 'Total de saídas'], [480, '- 200,00']],
        [[110, 'Pagamento de fatura'], [495, '200,00']],
        [[40, 'Saldo final do período'], [480, 'R$ 1.354,10']],
      ]),
    ]);
    expect(l).toMatchObject({ banco: 'nubank', cartao: false, fatura: null });
    expect(l.linhas).toEqual([
      { data: '2026-12-01', descricao: 'Transferência recebida pelo Pix JOAO DA SILVA - 0260', valor: 150000 },
      { data: '2026-12-01', descricao: 'Compra no débito PADARIA PAO QUENTE', valor: -4590 },
      { data: '2026-12-03', descricao: 'Pagamento de fatura', valor: -20000 },
    ]);
  });

  test('valor com sinal e saldo ao lado', async () => {
    const l = await ler([
      tabela([
        [[40, 'Banco Inter'], [300, 'Extrato Conta Corrente']],
        [[40, '1 de Dezembro de 2026 Saldo do dia: R$ 1.234,56']],
        [[40, 'Pix enviado: "Cp :123-MARIA SOUZA"'], [400, '-R$ 50,00'], [500, 'R$ 1.184,56']],
        [[40, 'Pix recebido: "Cp :9-JOAO"'], [400, 'R$ 80,00'], [500, 'R$ 1.264,56']],
      ]),
    ]);
    expect(l.banco).toBe('inter');
    expect(l.linhas.map((x) => [x.data, x.valor])).toEqual([
      ['2026-12-01', -5000],
      ['2026-12-01', 8000],
    ]);
  });

  test('colunas de crédito e débito, com a data só na primeira do dia', async () => {
    const l = await ler([
      tabela([
        [[40, 'Bradesco Extrato'], [300, 'Ag: 1234 | Conta: 12345-6 | Entre 01/12/2026 e 31/12/2026']],
        [[40, 'Data'], [110, 'Histórico'], [300, 'Docto.'], [370, 'Crédito (R$)'], [440, 'Débito (R$)'], [510, 'Saldo (R$)']],
        [[40, '30/11/2026'], [110, 'SALDO ANTERIOR'], [520, '900,00']],
        [[40, '01/12/2026'], [110, 'PIX QR CODE DINAMICO'], [300, '1234567'], [460, '50,00'], [520, '850,00']],
        [[110, 'TED RECEBIDA EMPRESA LTDA'], [300, '7654321'], [385, '2.000,00'], [520, '2.850,00']],
        [[40, '02/12/2026'], [110, 'CONTA DE LUZ'], [300, '1112223'], [455, '180,40'], [520, '2.669,60']],
      ]),
    ]);
    expect(l.linhas.map((x) => [x.data, x.descricao, x.valor])).toEqual([
      ['2026-12-01', 'PIX QR CODE DINAMICO', -5000],
      ['2026-12-01', 'TED RECEBIDA EMPRESA LTDA', 200000],
      ['2026-12-02', 'CONTA DE LUZ', -18040],
    ]);
  });

  test('sem sinal nenhum, o saldo diz o que entrou e o que saiu', async () => {
    const l = await ler([
      tabela([
        [[40, 'Extrato de conta corrente'], [300, 'Agência 0001']],
        [[40, '30/11/2026'], [110, 'SALDO ANTERIOR'], [520, '900,00']],
        [[40, '01/12/2026'], [110, 'COMPRA CARTAO PADARIA'], [440, '50,00'], [520, '850,00']],
        [[40, '02/12/2026'], [110, 'TRANSF FULANO'], [440, '100,00'], [520, '950,00']],
      ]),
    ]);
    expect(l.linhas.map((x) => x.valor)).toEqual([-5000, 10000]);
  });
});

describe('PDF com senha', () => {
  const paginas = [tabela([[[40, 'Extrato']], [[40, '01/12/2026'], [110, 'PADARIA PAO QUENTE'], [440, '-50,00']]])];
  const trancado = () => montarPdf(paginas, '12345');
  test('pede a senha, avisa quando está errada e abre com a certa', async () => {
    await expect(lerPdf(pdfjs, trancado(), undefined)).rejects.toMatchObject({ errada: false });
    await expect(lerPdf(pdfjs, trancado(), '999')).rejects.toBeInstanceOf(PedeSenha);
    await expect(lerPdf(pdfjs, trancado(), '999')).rejects.toMatchObject({ errada: true });
    const l = leituraDoPdf(await lerPdf(pdfjs, trancado(), '12345'), 'extrato.pdf', HOJE);
    expect(l.linhas).toEqual([{ data: '2026-12-01', descricao: 'PADARIA PAO QUENTE', valor: -5000 }]);
  });
});

test('PDF escaneado, sem texto, explica o que fazer', async () => {
  await expect(ler([[]])).rejects.toThrow('Este PDF é uma foto');
});
test('arquivo que não é PDF por dentro não quebra', async () => {
  await expect(lerPdf(pdfjs, new TextEncoder().encode('%PDF-1.4 lixo'), undefined)).rejects.toThrow('Não consegui abrir este PDF');
});
