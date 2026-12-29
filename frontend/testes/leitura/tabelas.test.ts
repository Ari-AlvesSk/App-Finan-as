import escreverXlsx from 'write-excel-file/universal-single-thread';
import { describe, expect, test } from 'vitest';
import { comprasNegativas, faturaPeloNome, lerArquivo, leituraDoTexto, trocarColunas } from '../../src/leitura/index.ts';
import { decodificar } from '../../src/leitura/texto.ts';

const HOJE = '2026-12-28';
const ler = (texto: string, nome = 'extrato.csv') => leituraDoTexto(texto, nome, HOJE);
const curtas = (l: ReturnType<typeof ler>) => l.linhas.map((x) => [x.data, x.descricao, x.valor]);

describe('CSV de cada banco', () => {
  test('Nubank conta', () => {
    const l = ler(
      `Data,Valor,Identificador,Descrição
01/12/2026,-45.90,656a1b2c-1,Compra no débito - PADARIA PAO QUENTE
02/12/2026,1500.00,656a1b2c-2,"Transferência recebida pelo Pix - JOAO, SILVA - •••.123.456-•• - ITAÚ"`,
      'NU_123456789_01DEZ2026_31DEZ2026.csv',
    );
    expect(l).toMatchObject({ banco: 'nubank', cartao: false, fatura: null, puladas: [] });
    expect(l.linhas).toEqual([
      { data: '2026-12-01', descricao: 'Compra no débito - PADARIA PAO QUENTE', valor: -4590, identificador: '656a1b2c-1' },
      { data: '2026-12-02', descricao: 'Transferência recebida pelo Pix - JOAO, SILVA - •••.123.456-•• - ITAÚ', valor: 150000, identificador: '656a1b2c-2' },
    ]);
  });

  test('Nubank cartão: compra vem positiva e o nome do arquivo diz a fatura', () => {
    const l = ler('date,title,amount\n2026-11-28,Ifood *Restaurante,45.90\n2026-12-02,Magazine Luiza - Parcela 2/10,120\n2026-12-05,Pagamento recebido,-1003.61\n', 'Nubank_2027-01-05.csv');
    expect(l).toMatchObject({ banco: 'nubank', cartao: true, fatura: '2027-01' });
    expect(comprasNegativas(l.linhas).map((x) => x.valor)).toEqual([-4590, -12000, 100361]);
  });

  test('Inter conta: cabeçalho no meio, histórico e descrição juntos', () => {
    const l = ler(` Extrato Conta Corrente
Conta ;12345678
Período ;01/12/2026 a 31/12/2026
Saldo ;1.234,56

Data Lançamento;Histórico;Descrição;Valor;Saldo
31/12/2026;Pix enviado ;Maria Souza;-50,00;1.234,56
30/12/2026;Compra no débito;No estabelecimento MERCADO;-1.215,10;1.284,56
05/12/2026;Salário;Empresa Ltda;3.500,00;2.499,66`);
    expect(l).toMatchObject({ banco: 'inter', cartao: false });
    expect(curtas(l)).toEqual([
      ['2026-12-31', 'Pix enviado - Maria Souza', -5000],
      ['2026-12-30', 'Compra no débito - No estabelecimento MERCADO', -121510],
      ['2026-12-05', 'Salário - Empresa Ltda', 350000],
    ]);
  });

  test('Inter cartão: valor com R$ e a parcela na coluna do tipo', () => {
    const l = ler(
      `"Data","Lançamento","Categoria","Tipo","Valor"
"12/11/2026","UBER *TRIP","TRANSPORTE","Compra à vista","R$ 24,90"
"20/11/2026","MAGAZINE LUIZA","COMPRAS","Parcela 2/10","R$ 1.120,00"
"05/11/2026","PAGAMENTO ON LINE","OUTROS","Pagamento","-R$ 1.200,00"`,
      'fatura-inter-2026-12.csv',
    );
    expect(l).toMatchObject({ banco: 'inter', cartao: true, fatura: '2026-12' });
    expect(curtas(l)).toEqual([
      ['2026-11-12', 'UBER *TRIP', 2490],
      ['2026-11-20', 'MAGAZINE LUIZA - Parcela 2 de 10', 112000],
      ['2026-11-05', 'PAGAMENTO ON LINE', -120000],
    ]);
  });

  test('C6 cartão: valor em real, não em dólar', () => {
    const l = ler(`Data de Compra;Nome no Cartão;Final do Cartão;Categoria;Descrição;Parcela;Valor (em US$);Cotação (em R$);Valor (em R$)
28/11/2026;BIA TESTE;1234;Restaurante;IFOOD;Única;0;0;45.90
29/11/2026;BIA TESTE;1234;Viagem;HOTEL;1/3;10;5.20;520.00`);
    expect(l).toMatchObject({ banco: 'c6', cartao: true });
    expect(curtas(l)).toEqual([
      ['2026-11-28', 'IFOOD', 4590],
      ['2026-11-29', 'HOTEL - Parcela 1 de 3', 52000],
    ]);
  });

  test('Bradesco: crédito e débito em colunas separadas, com saldo no meio', () => {
    const l = ler(`;Extrato de: Ag: 1234 | Conta: 12345-6 | Entre 01/12/2026 e 31/12/2026;;;;
Data;Histórico;Docto.;Crédito (R$);Débito (R$);Saldo (R$)
30/11/2026;SALDO ANTERIOR;;;;900,00
01/12/2026;PIX QR CODE DINAMICO DES: FULANO;1234567;;50,00;850,00
02/12/2026;TED RECEBIDA;7654321;2.000,00;;2.850,00
03/12/2026;TARIFA;1;;-12,50;2.837,50
;;Total;2.000,00;62,50;`);
    expect(curtas(l)).toEqual([
      ['2026-12-01', 'PIX QR CODE DINAMICO DES: FULANO', -5000],
      ['2026-12-02', 'TED RECEBIDA', 200000],
      ['2026-12-03', 'TARIFA', -1250],
    ]);
    expect(l.puladas).toEqual([]);
  });

  test('Caixa: sinal numa letra e data colada', () => {
    const l = ler(`"Conta";"Data_Mov";"Nr_Doc";"Historico";"Valor";"Deb_Cred"
"0000000000";"20261201";"000001";"PIX ENVIADO";"50.00";"D"
"0000000000";"20261202";"000002";"CRED TED";"1200.00";"C"`);
    expect(l).toMatchObject({ banco: 'caixa', cartao: false });
    expect(curtas(l)).toEqual([
      ['2026-12-01', 'PIX ENVIADO', -5000],
      ['2026-12-02', 'CRED TED', 120000],
    ]);
  });

  test('Banco do Brasil: saldo anterior fica de fora e o aviso diz o que não deu para ler', () => {
    const l = ler(`"Data","Dependencia Origem","Histórico","Data do Balancete","Número do documento","Valor",
"30/11/2026","","Saldo Anterior","","0","1234.56",
"02/12/2026","","Pix - Enviado - 02/12 10:15 FULANO","","120201","-50.00",
"02/12/2026","","Compra com Cartão","","120202","",
"31/12/2026","","S A L D O","","0","1184.56",`);
    expect(l.banco).toBe('bb');
    expect(curtas(l)).toEqual([['2026-12-02', 'Pix - Enviado - 02/12 10:15 FULANO', -5000]]);
    expect(l.puladas).toEqual(['02/12/2026 · Compra com Cartão']);
  });

  test('Mercado Pago: resumo em cima e datas com traço', () => {
    const l = ler(`INITIAL_BALANCE;CREDITS;DEBITS;FINAL_BALANCE
1.000,00;80,00;-50,00;1.030,00

RELEASE_DATE;TRANSACTION_TYPE;REFERENCE_ID;TRANSACTION_NET_AMOUNT;PARTIAL_BALANCE
01-12-2026;Transferência Pix enviada Maria;123456789;-50,00;950,00
02-12-2026;Rendimentos ;123456790;80,00;1.030,00`);
    expect(l).toMatchObject({ banco: 'mercadopago', cartao: false });
    expect(l.linhas).toEqual([
      { data: '2026-12-01', descricao: 'Transferência Pix enviada Maria', valor: -5000, identificador: '123456789' },
      { data: '2026-12-02', descricao: 'Rendimentos', valor: 8000, identificador: '123456790' },
    ]);
  });

  test('sem nome de coluna, como o Itaú: descobre pelo conteúdo', () => {
    const l = ler('01/12/2026;PIX TRANSF MARIA01/12;-50,00\n02/12/2026;REND PAGO APLIC AUT MAIS;0,35\n03/12/2026;INT VISA 1234;-1.003,61\n');
    expect(l.tabela?.cabecalho).toBe(-1);
    expect(curtas(l)).toEqual([
      ['2026-12-01', 'PIX TRANSF MARIA01/12', -5000],
      ['2026-12-02', 'REND PAGO APLIC AUT MAIS', 35],
      ['2026-12-03', 'INT VISA 1234', -100361],
    ]);
  });

  test('planilha feita em casa e data americana', () => {
    expect(curtas(ler('Dia\tItem\tGasto\n5/12/2026\tFeira\t82,5\n17/12/2026\tGás\tR$ 110'))).toEqual([
      ['2026-12-05', 'Feira', -8250],
      ['2026-12-17', 'Gás', -11000],
    ]);
    expect(curtas(ler('Date,Description,Amount\n12/05/2026,Coffee,-4.50\n12/25/2026,Books,-30.00'))).toEqual([
      ['2026-12-05', 'Coffee', -450],
      ['2026-12-25', 'Books', -3000],
    ]);
  });
});

describe('quando o app não descobre as colunas', () => {
  const texto = 'Quando;O que;Quanto custou\n01/12/2026;Feira;82,50\n02/12/2026;Gás;110,00';
  test('a pessoa diz quais são', () => {
    const l = ler('A;B;C\nprimeiro;Feira;82,50\nsegundo;Gás;110,00');
    expect(l.linhas).toEqual([]);
    expect(l.tabela?.colunas).toBeNull();
  });
  test('e a leitura é refeita com elas', () => {
    const l = ler(texto);
    const outra = trocarColunas(l, { data: 0, descricao: [1], valor: 2, entrada: null, saida: null, sinal: null, parcela: null, identificador: null }, HOJE);
    expect(curtas(outra)).toEqual([
      ['2026-12-01', 'Feira', 8250],
      ['2026-12-02', 'Gás', 11000],
    ]);
  });
});

describe('OFX', () => {
  const cabecalho = 'OFXHEADER:100\nDATA:OFXSGML\nVERSION:102\nENCODING:USASCII\nCHARSET:1252\n\n<OFX><SIGNONMSGSRSV1><SONRS><FI><ORG>NU PAGAMENTOS S.A.<FID>260</FI></SONRS></SIGNONMSGSRSV1>';
  test('marcas sem fechar, valor com vírgula e código do banco', () => {
    const l = ler(
      `${cabecalho}<BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>0260<ACCTID>1234</BANKACCTFROM><BANKTRANLIST>
<STMTTRN>
<TRNTYPE>DEBIT
<DTPOSTED>20261201000000[-3:BRT]
<TRNAMT>-45,90
<FITID>abc-1
<MEMO>Compra no débito - PADARIA &amp; CIA
</STMTTRN>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261202<TRNAMT>1500.00<FITID>abc-2<NAME>Pix - Recebido<MEMO>02/12 10:15 FULANO</STMTTRN>
</BANKTRANLIST><LEDGERBAL><BALAMT>1000</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`,
      'extrato.ofx',
    );
    expect(l).toMatchObject({ formato: 'ofx', banco: 'nubank', cartao: false });
    expect(l.linhas).toEqual([
      { data: '2026-12-01', descricao: 'Compra no débito - PADARIA & CIA', valor: -4590, identificador: 'abc-1' },
      { data: '2026-12-02', descricao: 'Pix - Recebido - 02/12 10:15 FULANO', valor: 150000, identificador: 'abc-2' },
    ]);
  });
  test('cartão, com o mesmo código repetido pelo banco: ele não vale', () => {
    const linha = (dia: string, valor: string, codigo: string) => `<STMTTRN><DTPOSTED>202612${dia}</DTPOSTED><TRNAMT>${valor}</TRNAMT><FITID>${codigo}</FITID><MEMO>LOJA</MEMO></STMTTRN>`;
    const l = ler(`${cabecalho}<CREDITCARDMSGSRSV1><CCSTMTTRNRS><CCSTMTRS>${linha('01', '-10.00', 'x')}${linha('02', '-20.00', 'x')}${linha('03', '-30.00', 'y')}</CCSTMTRS></CCSTMTTRNRS></CREDITCARDMSGSRSV1></OFX>`, 'fatura.ofx');
    expect(l.cartao).toBe(true);
    expect(l.linhas.map((x) => x.identificador)).toEqual([undefined, undefined, 'y']);
  });
  test('sem nenhum lançamento, explica', () => {
    expect(() => ler(`${cabecalho}</OFX>`, 'vazio.ofx')).toThrow('não achei nenhum lançamento');
  });
});

describe('arquivo inteiro', () => {
  test('acento gravado no padrão antigo do Windows', () => {
    const antigo = Uint8Array.from('Descrição', (c) => c.charCodeAt(0));
    expect(decodificar(antigo)).toBe('Descrição');
    expect(decodificar(new TextEncoder().encode('\ufeffDescrição'))).toBe('Descrição');
  });
  test('planilha do Excel, com data e número de verdade', async () => {
    const quando = new Date('2026-12-01T00:00:00Z');
    const arquivo = await escreverXlsx([
      [{ value: 'Extrato da conta' }],
      ['Data', 'Descrição', 'Valor'].map((value) => ({ value })),
      [{ value: quando, type: Date, format: 'dd/mm/yyyy' }, { value: 'Padaria' }, { value: -45.9, type: Number }],
      [{ value: '02/12/2026' }, { value: 'Salário' }, { value: 3500, type: Number }],
    ]).toBlob();
    const l = await lerArquivo(new File([arquivo], 'extrato.xlsx'), { hoje: HOJE });
    expect(l).toMatchObject({ formato: 'xlsx', cartao: false });
    expect(l.linhas).toEqual([
      { data: '2026-12-01', descricao: 'Padaria', valor: -4590 },
      { data: '2026-12-02', descricao: 'Salário', valor: 350000 },
    ]);
  });
  test.each([
    ['foto', [0xff, 0xd8, 0xff, 0xe0], 'Isto é uma foto'],
    ['Excel antigo', [0xd0, 0xcf, 0x11, 0xe0], 'Excel antigo'],
    ['zip que não é planilha', [0x50, 0x4b, 3, 4, 0, 0], 'Não consegui abrir esta planilha'],
    ['vazio', [], 'vazio'],
  ])('%s é recusado com explicação', async (_, bytes, mensagem) => {
    await expect(lerArquivo(new File([Uint8Array.from(bytes)], 'x'), { hoje: HOJE })).rejects.toThrow(mensagem);
  });
  test('mês da fatura no nome do arquivo', () => {
    expect(['Nubank_2026-12-05.csv', 'fatura-inter-2026-12.csv', 'nubank-2026-01.csv', 'Fatura_20270110.pdf', 'extrato.csv'].map(faturaPeloNome)).toEqual(['2026-12', '2026-12', '2026-01', '2027-01', null]);
  });
});
