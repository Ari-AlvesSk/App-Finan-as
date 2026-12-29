import { describe, expect, it } from 'vitest';
import { DESPESAS_PADRAO, RECEITAS_PADRAO } from '../../src/dominio/categoriasPadrao.ts';
import {
  CHAVES_DO_DICIONARIO,
  type CategoriaDisponivel,
  chavePeloDicionario,
  sugerirCategoria,
} from '../../src/dominio/categorizacao.ts';
import { normalizarEstabelecimento } from '../../src/dominio/estabelecimento.ts';

describe('normalizar o nome do lugar', () => {
  it.each([
    ['PAG*PadariaDoZe 1234 SAO PAULO BR', 'PADARIADOZE'],
    ['MP *MERCADINHO BOM', 'MERCADINHO BOM'],
    ['MERCADOPAGO*LOJA', 'LOJA'],
    ['IFD*Restaurante Bom Prato', 'RESTAURANTE BOM PRATO'],
    ['Padaria Pão Quente', 'PADARIA PAO QUENTE'],
    ['padaria pao quente', 'PADARIA PAO QUENTE'],
    ['UBER *TRIP HELP.UBER.COM', 'UBER TRIP HELP UBER'],
    ['UBER TRIP SAO PAULO BRA', 'UBER TRIP'],
    ['MERCADO EXTRA-1234 CAMPINAS SP', 'MERCADO EXTRA'],
    ['Bar Santos', 'BAR SANTOS'],
    ['99APP *99APP', '99'],
    ['99* POP 12/05', '99'],
    ['99FOOD *REST', '99 FOOD'],
    ['123MILHAS', '123 MILHAS'],
    ['MAGAZINE LUIZA - Parcela 2/10', 'MAGAZINE LUIZA'],
    ['LOJA X PARC 02/10', 'LOJA X'],
    ['DROGARIA 24 HORAS', 'DROGARIA'],
    ['Compra no débito - PADARIA DO JOAO LTDA', 'PADARIA DO JOAO'],
    ['Transferência enviada pelo Pix - JOAO DA SILVA - •••.123.456-•• - NU PAGAMENTOS - IP (0260)', 'JOAO DA SILVA'],
    ['PIX ENVIADO  MARIA SOUZA', 'MARIA SOUZA'],
    ['12345', '12345'],
  ])('%s vira %s', (original, esperado) => {
    expect(normalizarEstabelecimento(original)).toBe(esperado);
  });

  it('o mesmo lugar escrito de jeitos diferentes vira o mesmo nome', () => {
    const variacoes = ['PAG*Padaria do Zé 001', 'Padaria do Zé', 'PADARIA DO ZE   SAO PAULO   BR', 'MP *PADARIA DO ZE 9981'];
    expect(new Set(variacoes.map(normalizarEstabelecimento))).toEqual(new Set(['PADARIA DO ZE']));
  });
});

describe('dicionário', () => {
  it.each([
    ['mercado', 'mercado'],
    ['Supermercado Bom Preço', 'mercado'],
    ['uber', 'app_transporte'],
    ['UBER *TRIP', 'app_transporte'],
    ['UBER EATS', 'delivery'],
    ['IFD*PIZZARIA DO JOAO', 'delivery'],
    ['IFD*RESTAURANTE BOM PRATO', 'delivery'],
    ['ifood pizza', 'delivery'],
    ['IFD*DROGARIA SAO PAULO', 'farmacia'],
    ['ifood mercado', 'mercado'],
    ['pizzaria do joão', 'lanche'],
    ['IFD*JOAO E MARIA', 'delivery'],
    ['99APP *99APP', 'app_transporte'],
    ['aluguel', 'aluguel'],
    ['conta de luz', 'luz'],
    ['ENEL DISTRIBUICAO SP', 'luz'],
    ['netflix', 'assinaturas'],
    ['Drogasil 1234', 'farmacia'],
    ['farmácia', 'farmacia'],
    ['padaria', 'padaria'],
    ['lanche', 'lanche'],
    ['almoço', 'restaurante'],
    ['tênis', 'roupas'],
    ['gasolina', 'combustivel'],
    ['POSTO SHELL', 'combustivel'],
    ['Mercado Livre', 'compras'],
    ['ração do cachorro', 'pets'],
    ['IPTU 2027', 'impostos'],
    ['tv', 'eletronicos'],
  ])('%s cai em %s', (descricao, chave) => {
    expect(chavePeloDicionario(descricao, 'despesa')).toBe(chave);
  });

  it.each([
    ['salário', 'salario'],
    ['freela do site', 'extras'],
    ['venda de bolos', 'vendas'],
    ['rendimento da poupança', 'rendimentos'],
    ['reembolso da viagem', 'reembolsos'],
  ])('renda: %s cai em %s', (descricao, chave) => {
    expect(chavePeloDicionario(descricao, 'receita')).toBe(chave);
  });

  it('devolve null quando não reconhece nada', () => {
    expect(chavePeloDicionario('XPTO QWERTY', 'despesa')).toBeNull();
  });

  it('toda chave do dicionário existe nas categorias padrão', () => {
    const chaves = (lista: typeof DESPESAS_PADRAO) =>
      new Set(lista.flatMap((c) => [c.chave, ...(c.filhas ?? []).map((f) => f.chave)]));
    const despesas = chaves(DESPESAS_PADRAO);
    const receitas = chaves(RECEITAS_PADRAO);
    expect(CHAVES_DO_DICIONARIO.despesa.filter((c) => !despesas.has(c))).toEqual([]);
    expect(CHAVES_DO_DICIONARIO.receita.filter((c) => !receitas.has(c))).toEqual([]);
  });
});

describe('sugerir categoria: regra da pessoa, dicionário, Outros', () => {
  const categorias: CategoriaDisponivel[] = [
    { id: 'c-mercado', nome: 'Mercado', tipo: 'despesa', chave: 'mercado', arquivada: false },
    { id: 'c-padaria', nome: 'Padaria', tipo: 'despesa', chave: 'padaria', arquivada: true },
    { id: 'c-minha', nome: 'Feijoada da firma', tipo: 'despesa', chave: null, arquivada: false },
    { id: 'c-outros', nome: 'Outros', tipo: 'despesa', chave: 'outros', arquivada: false },
    { id: 'r-outras', nome: 'Outras entradas', tipo: 'receita', chave: 'outras_receitas', arquivada: false },
  ];

  it('a regra ensinada ganha do dicionário, mesmo com o nome escrito diferente', () => {
    const regras = new Map([['MERCADO EXTRA', 'c-minha']]);
    expect(sugerirCategoria('PAG*Mercado Extra 123', 'despesa', categorias, regras)).toEqual({
      categoriaId: 'c-minha',
      origem: 'regra',
    });
    expect(sugerirCategoria('mercado', 'despesa', categorias, regras)).toEqual({
      categoriaId: 'c-mercado',
      origem: 'dicionario',
    });
  });

  it('categoria criada pela pessoa é reconhecida pelo nome', () => {
    expect(sugerirCategoria('almoço feijoada da firma', 'despesa', categorias, new Map())).toEqual({
      categoriaId: 'c-minha',
      origem: 'regra',
    });
  });

  it('categoria arquivada cai na mãe', () => {
    expect(sugerirCategoria('padaria', 'despesa', categorias, new Map())).toEqual({
      categoriaId: 'c-mercado',
      origem: 'dicionario',
    });
  });

  it('regra que aponta para categoria arquivada é ignorada', () => {
    expect(sugerirCategoria('XPTO', 'despesa', categorias, new Map([['XPTO', 'c-padaria']]))).toEqual({
      categoriaId: 'c-outros',
      origem: 'outros',
    });
  });

  it('sem nada conhecido, vai para Outros do tipo certo', () => {
    expect(sugerirCategoria('XPTO', 'despesa', categorias, new Map())?.categoriaId).toBe('c-outros');
    expect(sugerirCategoria('XPTO', 'receita', categorias, new Map())?.categoriaId).toBe('r-outras');
  });
});
