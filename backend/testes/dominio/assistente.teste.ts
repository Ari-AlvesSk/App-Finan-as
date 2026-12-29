import { describe, expect, it } from 'vitest';
import { DESPESAS_PADRAO, RECEITAS_PADRAO } from '../../src/dominio/categoriasPadrao.ts';
import type { CategoriaDisponivel } from '../../src/dominio/categorizacao.ts';
import { interpretar } from '../../src/dominio/assistente/interpretar.ts';
import { acharValores } from '../../src/dominio/assistente/numeros.ts';
import { Folha } from '../../src/dominio/assistente/folha.ts';
import { tirarData } from '../../src/dominio/assistente/quando.ts';
import type { ContextoDoAssistente, Interpretacao, PropostaDoMotor } from '../../src/dominio/assistente/tipos.ts';

// Segunda-feira.
const HOJE = '2026-12-28';

const categorias: CategoriaDisponivel[] = [
  ...DESPESAS_PADRAO.flatMap((c) => [c, ...(c.filhas ?? [])]).map((c) => ({
    id: `cat-${c.chave}`, nome: c.nome, tipo: 'despesa' as const, chave: c.chave, arquivada: false,
  })),
  ...RECEITAS_PADRAO.map((c) => ({ id: `cat-${c.chave}`, nome: c.nome, tipo: 'receita' as const, chave: c.chave, arquivada: false })),
];
const nomeDaCategoria = (id: string | null) => categorias.find((c) => c.id === id)?.nome ?? null;

const ctx: ContextoDoAssistente = {
  hoje: HOJE,
  contas: [
    { id: 'conta-inter', nome: 'Inter', tipo: 'corrente' },
    { id: 'conta-nubank', nome: 'Nubank', tipo: 'corrente' },
    { id: 'conta-carteira', nome: 'Carteira', tipo: 'dinheiro' },
  ],
  cartoes: [
    { id: 'cartao-nubank', nome: 'Nubank' },
    { id: 'cartao-inter', nome: 'Inter Gold' },
  ],
  categorias,
  regras: new Map(),
  reservas: [
    { id: 'res-viagem', nome: 'Viagem' },
    { id: 'res-emergencia', nome: 'Reserva de emergência' },
  ],
  emprestimos: [{ id: 'emp-maria', pessoa: 'Maria', sentido: 'emprestei' }],
  contaPadraoId: 'conta-inter',
  esperando: null,
};
/** Pessoa simples: uma conta e um cartão, com nomes diferentes. */
const ctxSimples: ContextoDoAssistente = {
  ...ctx,
  contas: [{ id: 'conta-inter', nome: 'Inter', tipo: 'corrente' }],
  cartoes: [{ id: 'cartao-nubank', nome: 'Nubank' }],
};

function propostas(frase: string, c = ctx): PropostaDoMotor[] {
  const r = interpretar(frase, c);
  if (r.tipo !== 'propostas') throw new Error(`"${frase}" deveria virar proposta e virou ${JSON.stringify(r)}`);
  return r.propostas;
}
function lancamentos(frase: string, c = ctx) {
  return propostas(frase, c).map((p) => {
    if (p.tipo !== 'lancamento') throw new Error(`"${frase}" virou ${JSON.stringify(p)}`);
    return { ...p.lancamento, categoria: nomeDaCategoria(p.lancamento.categoriaId), pendencia: p.pendencia, informada: p.formaInformada };
  });
}
function um(frase: string, c = ctx) {
  const lista = lancamentos(frase, c);
  expect(lista, frase).toHaveLength(1);
  return lista[0]!;
}
function consulta(frase: string, c = ctx) {
  const r = interpretar(frase, c);
  if (r.tipo !== 'consulta') throw new Error(`"${frase}" deveria ser consulta e virou ${JSON.stringify(r)}`);
  return r.consulta;
}

describe('valores escritos do jeito que a pessoa fala', () => {
  it.each([
    ['30 conto de lanche', 3000],
    ['2k', 200000],
    ['1,5 mil', 150000],
    ['R$ 1.234,56', 123456],
    ['10 reais e 50 centavos', 1050],
    ['vinte e cinco reais', 2500],
    ['3 mil', 300000],
    ['1.200,00', 120000],
    ['24,90', 2490],
    ['24.90', 2490],
    ['1200', 120000],
    ['1.200', 120000],
    ['R$50', 5000],
    ['50 centavos', 50],
    ['cem reais', 10000],
    ['cento e vinte reais', 12000],
    ['mil e quinhentos', 150000],
    ['dois mil e trezentos reais', 230000],
    ['duzentos e cinquenta', 25000],
    ['15 pila', 1500],
    ['3,5k', 350000],
    ['dez reais e vinte e cinco centavos', 1025],
    ['2 mil e 300 reais', 230000],
    ['cinquenta e cinco e noventa no mercado', 5590],
    ['55 e 90 na padaria', 5590],
    ['mil e 50 reais', 105000],
  ])('%s', (texto, centavos) => {
    expect(acharValores(new Folha(texto).simples).map((v) => v.centavos)).toEqual([centavos]);
  });

  it.each([['10% de desconto'], ['no 3º dia'], ['às 15h30'], ['2 kg de carne'], ['sem número nenhum'], ['um pão']])(
    'não vê dinheiro em "%s"',
    (texto) => {
      expect(acharValores(new Folha(texto).simples)).toEqual([]);
    },
  );
});

describe('datas escritas do jeito que a pessoa fala', () => {
  it.each([
    ['hoje', '2026-12-28'],
    ['ontem', '2026-12-27'],
    ['anteontem', '2026-12-26'],
    ['dia 15', '2026-12-15'],
    ['dia 28', '2026-12-28'],
    ['dia 30', '2026-11-30'],
    ['dia 31', '2026-10-31'],
    ['sexta passada', '2026-12-25'],
    ['na sexta', '2026-12-25'],
    ['sexta-feira', '2026-12-25'],
    ['segunda', '2026-12-28'],
    ['segunda passada', '2026-12-21'],
    ['sábado', '2026-12-26'],
    ['terça', '2026-12-22'],
    ['12/11', '2026-11-12'],
    ['29/12', '2025-12-29'],
    ['12/11/2025', '2025-11-12'],
    ['05/01/26', '2026-01-05'],
    ['3 de dezembro', '2026-12-03'],
    ['dia 3 de novembro', '2026-11-03'],
    ['1º de dezembro', '2026-12-01'],
    ['há 3 dias', '2026-12-25'],
    ['3 dias atrás', '2026-12-25'],
    ['semana passada', '2026-12-21'],
    ['29/02', '2024-02-29'],
  ])('%s', (texto, data) => {
    expect(tirarData(new Folha(`almoço 32,50 ${texto}`), HOJE)?.data).toBe(data);
  });

  it('quando a frase fala do futuro, vale a próxima', () => {
    expect(tirarData(new Folha('vou pagar dia 5'), HOJE)?.data).toBe('2027-01-05');
    expect(tirarData(new Folha('vence dia 30'), HOJE)?.data).toBe('2026-12-30');
    expect(tirarData(new Folha('vou pagar amanhã'), HOJE)?.data).toBe('2026-12-29');
    expect(tirarData(new Folha('vence 10/01'), HOJE)?.data).toBe('2027-01-10');
  });

  it('data que não existe não vira data', () => {
    expect(tirarData(new Folha('almoço 32,50 30/02'), HOJE)).toBeNull();
    expect(tirarData(new Folha('comprei 1 set de panelas'), HOJE)).toBeNull();
  });
});

describe('tabela de frases da especificação', () => {
  it('gastei 50 no mercado no nubank: pergunta se foi conta ou cartão', () => {
    const g = um('gastei 50 no mercado no nubank');
    expect(g).toMatchObject({ tipo: 'despesa', valor: 5000, descricao: 'Mercado', categoria: 'Mercado', data: HOJE, pago: true });
    expect(g.contaId).toBeNull();
    expect(g.cartaoId).toBeNull();
    expect(g.pendencia?.pergunta).toBe('Foi no cartão ou na conta Nubank?');
    expect(g.pendencia?.opcoes.map((o) => o.cartaoId ?? o.contaId)).toEqual(['cartao-nubank', 'conta-nubank']);
  });
  it('gastei 50 no mercado no nubank: com um só, já escolhe', () => {
    expect(um('gastei 50 no mercado no nubank', ctxSimples)).toMatchObject({ cartaoId: 'cartao-nubank', contaId: null, pendencia: null, informada: true });
  });

  it('uber 24,90', () => {
    const g = um('uber 24,90');
    expect(g).toMatchObject({ tipo: 'despesa', valor: 2490, descricao: 'Uber', contaId: 'conta-inter', informada: false });
    expect(g.categoriaId).toBe('cat-app_transporte');
  });

  it('paguei 1.200,00 de aluguel ontem', () => {
    expect(um('paguei 1.200,00 de aluguel ontem')).toMatchObject({
      tipo: 'despesa', valor: 120000, descricao: 'Aluguel', data: '2026-12-27', pago: true, categoriaId: 'cat-aluguel',
    });
  });

  it('comprei um tênis de 300 reais em 3x no cartão inter', () => {
    expect(um('comprei um tênis de 300 reais em 3x no cartão inter')).toMatchObject({
      tipo: 'despesa', valor: 30000, descricao: 'Tênis', cartaoId: 'cartao-inter', contaId: null, parcelas: { quantidade: 3, aPartirDa: 1 }, pendencia: null,
    });
  });

  it('recebi 3 mil de salário', () => {
    expect(um('recebi 3 mil de salário')).toMatchObject({ tipo: 'receita', valor: 300000, descricao: 'Salário', categoriaId: 'cat-salario' });
  });

  it('gastei 50 no mercado e 20 de uber', () => {
    expect(lancamentos('gastei 50 no mercado e 20 de uber').map((g) => [g.valor, g.descricao])).toEqual([[5000, 'Mercado'], [2000, 'Uber']]);
  });

  it('gastei vinte e cinco reais na padaria', () => {
    expect(um('gastei vinte e cinco reais na padaria')).toMatchObject({ valor: 2500, descricao: 'Padaria', categoriaId: 'cat-padaria' });
  });

  it.each([
    ['30 conto de lanche', 3000, 'Lanche'],
    ['gastei 2k no notebook', 200000, 'Notebook'],
    ['paguei 1,5 mil no dentista', 150000, 'Dentista'],
    ['mercado R$ 1.234,56', 123456, 'Mercado'],
    ['café 10 reais e 50 centavos', 1050, 'Café'],
  ])('%s', (frase, valor, descricao) => {
    expect(um(frase)).toMatchObject({ valor, descricao });
  });

  it.each([
    ['almoço 32,50 dia 15', '2026-12-15'],
    ['almoço 32,50 sexta passada', '2026-12-25'],
    ['almoço 32,50 anteontem', '2026-12-26'],
    ['almoço 32,50 12/11', '2026-11-12'],
    ['almoço 32,50 3 de dezembro', '2026-12-03'],
  ])('%s', (frase, data) => {
    expect(um(frase)).toMatchObject({ valor: 3250, descricao: 'Almoço', data });
  });

  it('transferi 200 do inter para o nubank', () => {
    expect(propostas('transferi 200 do inter para o nubank')).toEqual([
      { tipo: 'transferencia', transferencia: { deContaId: 'conta-inter', paraContaId: 'conta-nubank', valor: 20000, data: HOJE }, pendencia: null },
    ]);
  });

  it('aluguel 1200 todo dia 10', () => {
    expect(propostas('aluguel 1200 todo dia 10')).toMatchObject([
      {
        tipo: 'recorrencia',
        recorrencia: { tipo: 'despesa', descricao: 'Aluguel', valor: 120000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, assinatura: false, categoriaId: 'cat-aluguel' },
      },
    ]);
  });

  it('netflix 44,90 todo mês no cartão nubank', () => {
    expect(propostas('netflix 44,90 todo mês no cartão nubank')).toMatchObject([
      {
        tipo: 'recorrencia',
        recorrencia: { tipo: 'despesa', descricao: 'Netflix', valor: 4490, frequencia: 'mensal', cartaoId: 'cartao-nubank', contaId: null, assinatura: true },
        pendencia: null,
      },
    ]);
  });

  it('meu salário é 3500 no quinto dia útil', () => {
    expect(propostas('meu salário é 3500 no quinto dia útil')).toMatchObject([
      {
        tipo: 'recorrencia',
        recorrencia: { tipo: 'receita', descricao: 'Salário', valor: 350000, frequencia: 'mensal', regra: { tipo: 'dia_util', ordem: 5, contarSabado: true }, categoriaId: 'cat-salario' },
      },
    ]);
  });

  it('guardei 100 na reserva viagem', () => {
    expect(propostas('guardei 100 na reserva viagem')).toEqual([
      { tipo: 'reserva', movimento: { reservaId: 'res-viagem', tipo: 'guardar', valor: 10000, data: HOJE }, pendencia: null },
    ]);
  });

  it('emprestei 50 pro joão', () => {
    expect(propostas('emprestei 50 pro joão')).toEqual([
      { tipo: 'emprestimo', emprestimo: { sentido: 'emprestei', pessoa: 'João', valor: 5000, data: HOJE, contaId: 'conta-inter' }, pendencia: null },
    ]);
  });

  it('paguei a fatura do nubank: paga o que falta', () => {
    expect(propostas('paguei a fatura do nubank')).toEqual([
      { tipo: 'pagamento_fatura', pagamento: { cartaoId: 'cartao-nubank', contaId: 'conta-inter', valor: null, data: HOJE }, formaInformada: false, pendencia: null },
    ]);
  });

  it('quanto gastei esse mês?', () => {
    expect(consulta('quanto gastei esse mês?')).toMatchObject({ assunto: 'gastos', categoriaId: null, termo: null, periodo: { mes: '2026-12' } });
  });
  it('quanto gastei com mercado em novembro?', () => {
    expect(consulta('quanto gastei com mercado em novembro?')).toMatchObject({ assunto: 'gastos', categoriaId: 'cat-mercado', periodo: { mes: '2026-11' } });
    expect(consulta('com mercado em novembro?')).toMatchObject({ assunto: 'gastos', categoriaId: 'cat-mercado', periodo: { mes: '2026-11' } });
  });
  it('quanto posso gastar hoje?', () => expect(consulta('quanto posso gastar hoje?')).toEqual({ assunto: 'por_dia' }));
  it('qual a fatura do nubank?', () => {
    expect(consulta('qual a fatura do nubank?')).toEqual({ assunto: 'fatura', cartaoIds: ['cartao-nubank'] });
  });
  it('o que tenho para pagar?', () => expect(consulta('o que tenho para pagar?')).toEqual({ assunto: 'a_pagar' }));

  it('posso comprar uma tv de 2000 em 10x?', () => {
    expect(interpretar('posso comprar uma tv de 2000 em 10x?', ctx)).toMatchObject({
      tipo: 'simulacao', compra: { descricao: 'TV', valor: 200000, parcelas: 10, cartaoIds: [], contaIds: [] },
    });
  });

  it('apaga o último gasto', () => {
    expect(interpretar('apaga o último gasto', ctx)).toEqual({ tipo: 'apagar', alvo: { tipo: 'despesa', termo: null, valor: null, data: null } });
  });
});

describe('outras frases do dia a dia', () => {
  it.each([
    ['50 mercado nubank', 5000, 'Mercado'],
    ['ifood 45,80 no crédito', 4580, 'iFood'],
    ['comprei pão de queijo por 8 reais', 800, 'Pão de queijo'],
    ['paguei 189,90 na conta de luz', 18990, 'Conta de luz'],
    ['conta de luz 189,90', 18990, 'Conta de luz'],
    ['dei 20 de gorjeta', 2000, 'Gorjeta'],
    ['mandei 50 pro joão', 5000, 'João'],
    ['2 pizzas por 80', 8000, '2 pizzas'],
    ['99 12,50', 1250, '99'],
    ['gastei 18 no 99', 1800, '99'],
    ['comprei 3 camisetas por 120 reais', 12000, '3 camisetas'],
    ['Comprei no Assaí: 230,45', 23045, 'Assaí'],
    ['MERCADO 50', 5000, 'Mercado'],
    ['farmácia 35,00 no débito', 3500, 'Farmácia'],
  ])('%s', (frase, valor, descricao) => {
    expect(um(frase, ctxSimples)).toMatchObject({ tipo: 'despesa', valor, descricao });
  });

  it('usa a forma de pagamento dita de um jeito solto', () => {
    expect(um('ifood 45,80 no crédito', ctxSimples)).toMatchObject({ cartaoId: 'cartao-nubank', contaId: null });
    expect(um('farmácia 35,00 no débito', ctxSimples)).toMatchObject({ cartaoId: null, contaId: 'conta-inter' });
    expect(um('feira 40 no dinheiro')).toMatchObject({ contaId: 'conta-carteira' });
    expect(um('padaria 12 no pix')).toMatchObject({ contaId: 'conta-inter', informada: true });
    expect(um('mercado 80 no débito do nubank')).toMatchObject({ contaId: 'conta-nubank', cartaoId: null, pendencia: null });
    expect(um('mercado 80 no cartão nubank')).toMatchObject({ contaId: null, cartaoId: 'cartao-nubank', pendencia: null });
    expect(um('mercado 80 no cartão').pendencia).toMatchObject({ campo: 'cartao' });
  });

  it('parcelas ditas de vários jeitos', () => {
    expect(um('geladeira 12x de 199,90 no cartão nubank')).toMatchObject({ valor: 239880, parcelas: { quantidade: 12, aPartirDa: 1 } });
    expect(um('comprei um celular de 1500 parcelado em dez vezes no nubank', ctxSimples)).toMatchObject({ valor: 150000, parcelas: { quantidade: 10 }, cartaoId: 'cartao-nubank' });
    expect(um('sofá 2400 em 12 vezes sem juros', ctxSimples)).toMatchObject({ valor: 240000, descricao: 'Sofá', parcelas: { quantidade: 12 }, cartaoId: 'cartao-nubank' });
    expect(um('parcela 3 de 10 do notebook 250 reais', ctxSimples)).toMatchObject({ valor: 250000, parcelas: { quantidade: 10, aPartirDa: 3 } });
  });

  it('jeitos de falar que já confundiram o motor', () => {
    expect(um('minha mãe me deu 100 reais')).toMatchObject({ tipo: 'receita', valor: 10000 });
    expect(um('comprei uma blusa de 89,90 na renner parcelado em 3x', ctxSimples)).toMatchObject({ descricao: 'Blusa na renner', valor: 8990 });
    expect(um('bom dia, gastei 20 no pão')).toMatchObject({ descricao: 'Pão', valor: 2000 });
    expect(um('13º salário 2500')).toMatchObject({ tipo: 'receita', valor: 250000, descricao: '13º salário' });
    expect(um('recebi 13º de 2500')).toMatchObject({ tipo: 'receita', valor: 250000 });
    expect(um('paguei boleto 189')).toMatchObject({ descricao: 'Boleto', valor: 18900 });
    expect(um('no mercado gastei 50')).toMatchObject({ descricao: 'Mercado', valor: 5000 });
    expect(lancamentos('gastei 100 reais, 50 no mercado e 50 na farmácia').map((g) => [g.valor, g.descricao])).toEqual([[5000, 'Mercado'], [5000, 'Farmácia']]);
    expect(interpretar('quanto custa um carro?', ctx).tipo).toBe('nao_entendi');
    expect(interpretar('me lembra de pagar o ipva', ctx).tipo).toBe('aviso');
    expect(interpretar('salário', ctx)).toMatchObject({ tipo: 'pergunta', pergunta: 'Quanto você recebeu (Salário)?' });
  });

  it('vários gastos numa frase só', () => {
    expect(lancamentos('almoço 30, café 8 e uber 15,50').map((g) => [g.valor, g.descricao])).toEqual([[3000, 'Almoço'], [800, 'Café'], [1550, 'Uber']]);
    expect(lancamentos('gastei 100 no mercado, 35 na farmácia e 20 de gasolina ontem').map((g) => [g.valor, g.descricao, g.data])).toEqual([
      [10000, 'Mercado', '2026-12-27'], [3500, 'Farmácia', '2026-12-27'], [2000, 'Gasolina', '2026-12-27'],
    ]);
    expect(lancamentos('50 mercado 20 uber').map((g) => [g.valor, g.descricao])).toEqual([[5000, 'Mercado'], [2000, 'Uber']]);
    expect(lancamentos('gastei 50 no mercado e recebi 200 do freela').map((g) => [g.tipo, g.valor])).toEqual([['despesa', 5000], ['receita', 20000]]);
    expect(lancamentos('gastei 50 no mercado no nubank e 20 no uber no cartão inter').map((g) => g.cartaoId)).toEqual([null, 'cartao-inter']);
  });

  it('entradas', () => {
    expect(um('ganhei 150 de presente da minha tia')).toMatchObject({ tipo: 'receita', valor: 15000 });
    expect(um('caiu 80 de cashback')).toMatchObject({ tipo: 'receita', valor: 8000 });
    expect(um('vendi o videogame por 900')).toMatchObject({ tipo: 'receita', valor: 90000, descricao: 'Videogame' });
  });

  it('estorno diminui a despesa', () => {
    expect(um('estorno de 60 da shopee no cartão nubank')).toMatchObject({ tipo: 'despesa', estorno: true, valor: 6000, cartaoId: 'cartao-nubank' });
  });

  it('conta que ainda vai ser paga fica pendente', () => {
    expect(um('vou pagar 90 de internet dia 5')).toMatchObject({ valor: 9000, data: '2027-01-05', pago: false });
  });

  it('banco que a pessoa não cadastrou vira pergunta', () => {
    expect(um('gastei 50 no mercado no bradesco').pendencia?.pergunta).toBe('Não achei Bradesco nas suas contas e cartões. Onde foi?');
  });

  it('palavra comum não vira banco', () => {
    expect(um('paguei 30 no caixa da padaria', ctxSimples).pendencia).toBeNull();
    expect(um('presente pro bb 80 reais', ctxSimples).pendencia).toBeNull();
  });

  it('regra aprendida vence o dicionário', () => {
    const c = { ...ctxSimples, regras: new Map([['MERCADO', 'cat-lazer']]) };
    expect(um('50 mercado', c).categoriaId).toBe('cat-lazer');
  });

  it('transferência incompleta pergunta a conta', () => {
    const [t] = propostas('transferi 100 para o nubank');
    expect(t).toMatchObject({ tipo: 'transferencia', transferencia: { deContaId: 'conta-inter', paraContaId: 'conta-nubank' } });
    expect(interpretar('transferi 100 do nubank para o nubank', ctx).tipo).toBe('aviso');
    expect(propostas('saquei 50 do nubank')).toMatchObject([{ tipo: 'transferencia', transferencia: { deContaId: 'conta-nubank', paraContaId: 'conta-carteira', valor: 5000 } }]);
  });

  it('empréstimos: pegar, devolver e receber de volta', () => {
    expect(propostas('peguei 500 emprestado com o Carlos')).toMatchObject([{ tipo: 'emprestimo', emprestimo: { sentido: 'peguei', pessoa: 'Carlos', valor: 50000 } }]);
    expect(propostas('minha irmã me emprestou 200')).toMatchObject([{ tipo: 'emprestimo', emprestimo: { sentido: 'peguei', valor: 20000 } }]);
    expect(propostas('a maria me pagou 30')).toMatchObject([{ tipo: 'pagamento_emprestimo', pagamento: { emprestimoId: 'emp-maria', valor: 3000 } }]);
  });

  it('reservas: tirar, e perguntar quando não sabe qual', () => {
    expect(propostas('tirei 40 da reserva de emergência')).toMatchObject([{ tipo: 'reserva', movimento: { reservaId: 'res-emergencia', tipo: 'retirar', valor: 4000 } }]);
    expect(propostas('guardei 100')[0]?.pendencia).toMatchObject({ campo: 'reserva', pergunta: 'Em qual reserva?' });
    expect(propostas('guardei 100 na reserva carro')[0]?.pendencia).toMatchObject({ campo: 'reserva', pergunta: 'Não achei essa reserva. Qual delas é?' });
  });

  it('repetições de outros tipos', () => {
    expect(propostas('academia 99,90 por mês')).toMatchObject([{ tipo: 'recorrencia', recorrencia: { valor: 9990, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 28 } } }]);
    expect(propostas('diarista 150 toda quinta')).toMatchObject([{ tipo: 'recorrencia', recorrencia: { frequencia: 'semanal', inicio: '2026-12-31', regra: null } }]);
    expect(propostas('ipva 1800 todo ano dia 15')).toMatchObject([{ tipo: 'recorrencia', recorrencia: { frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 15 } } }]);
    expect(propostas('assinei o spotify por 21,90')).toMatchObject([{ tipo: 'recorrencia', recorrencia: { descricao: 'Spotify', valor: 2190, assinatura: true } }]);
    expect(propostas('recebo 800 de aluguel todo dia 5')).toMatchObject([{ tipo: 'recorrencia', recorrencia: { tipo: 'receita', valor: 80000 } }]);
  });

  it('perguntas de outros jeitos', () => {
    expect(consulta('gastos de hoje')).toMatchObject({ assunto: 'gastos', periodo: { de: HOJE, ate: HOJE } });
    expect(consulta('quanto gastei no nubank esse mês?')).toMatchObject({ assunto: 'gastos', termo: null, contaIds: ['conta-nubank'], cartaoIds: ['cartao-nubank'] });
    expect(consulta('gastei muito esse mês?')).toMatchObject({ assunto: 'gastos', termo: null, periodo: { mes: '2026-12' } });
    expect(consulta('quanto gastei ontem?')).toMatchObject({ assunto: 'gastos', periodo: { de: '2026-12-27', ate: '2026-12-27' } });
    expect(consulta('quanto gastei com ifood mês passado?')).toMatchObject({ assunto: 'gastos', periodo: { mes: '2026-11' }, termo: 'iFood' });
    expect(consulta('quanto gastei de gasolina essa semana')).toMatchObject({ assunto: 'gastos', categoriaId: 'cat-combustivel', periodo: { de: '2026-12-28', ate: '2027-01-03' } });
    expect(consulta('onde gastei mais?')).toMatchObject({ assunto: 'maiores_gastos' });
    expect(consulta('quanto eu recebi em novembro?')).toMatchObject({ assunto: 'receitas', periodo: { mes: '2026-11' } });
    expect(consulta('qual meu saldo?')).toEqual({ assunto: 'saldo', contaId: null });
    expect(consulta('quanto tenho no nubank?')).toEqual({ assunto: 'saldo', contaId: 'conta-nubank' });
    expect(consulta('qual cartão usar hoje?')).toMatchObject({ assunto: 'melhor_cartao' });
    expect(consulta('quanto tenho guardado?')).toEqual({ assunto: 'reservas', reservaId: null });
    expect(consulta('quem me deve?')).toEqual({ assunto: 'emprestimos', emprestimoId: null });
    expect(consulta('quais são minhas assinaturas?')).toEqual({ assunto: 'assinaturas' });
    expect(consulta('como estão meus limites?')).toEqual({ assunto: 'limites' });
    expect(consulta('quais contas vencem essa semana?')).toEqual({ assunto: 'a_pagar' });
  });

  it('simulações de outros jeitos', () => {
    expect(interpretar('dá para gastar 200 no mercado?', ctx)).toMatchObject({ tipo: 'simulacao', compra: { valor: 20000, parcelas: 1 } });
    expect(interpretar('posso comprar um celular em 12x de 150 no cartão nubank?', ctx)).toMatchObject({
      tipo: 'simulacao', compra: { valor: 180000, parcelas: 12, cartaoIds: ['cartao-nubank'], contaIds: [] },
    });
    expect(interpretar('posso comprar uma bicicleta?', ctx)).toMatchObject({ tipo: 'pergunta', esperando: { campo: 'valor' } });
  });

  it('apagar com pistas', () => {
    expect(interpretar('apaga o uber de ontem', ctx)).toEqual({ tipo: 'apagar', alvo: { tipo: null, termo: 'uber', valor: null, data: '2026-12-27' } });
    expect(interpretar('exclui o gasto de 50 no mercado', ctx)).toEqual({ tipo: 'apagar', alvo: { tipo: 'despesa', termo: 'mercado', valor: 5000, data: null } });
  });

  it('sim, não, oi, obrigado e ajuda', () => {
    const tipo = (f: string): Interpretacao => interpretar(f, ctx);
    expect(tipo('sim')).toEqual({ tipo: 'confirmar' });
    expect(tipo('Pode salvar!')).toEqual({ tipo: 'confirmar' });
    expect(tipo('não')).toEqual({ tipo: 'descartar' });
    expect(tipo('deixa pra lá')).toEqual({ tipo: 'descartar' });
    expect(tipo('Oi, tudo bem?')).toEqual({ tipo: 'conversa', assunto: 'saudacao' });
    expect(tipo('valeu!')).toEqual({ tipo: 'conversa', assunto: 'agradecimento' });
    expect(tipo('o que você faz?')).toEqual({ tipo: 'conversa', assunto: 'ajuda' });
  });
});

describe('quando falta alguma coisa, pergunta', () => {
  it('sem valor: pergunta e junta com a resposta', () => {
    const r = interpretar('gastei no mercado', ctx);
    expect(r).toMatchObject({ tipo: 'pergunta', pergunta: 'Quanto foi (Mercado)?', esperando: { campo: 'valor' } });
    if (r.tipo !== 'pergunta') return;
    expect(um('50 reais', { ...ctx, esperando: r.esperando })).toMatchObject({ valor: 5000, descricao: 'Mercado' });
  });

  it('escolha entre conta e cartão', () => {
    const { pendencia } = um('gastei 50 no mercado no nubank');
    const esperando = { campo: 'forma' as const, opcoes: pendencia!.opcoes, frase: null };
    const escolher = (f: string) => {
      const r = interpretar(f, { ...ctx, esperando });
      return r.tipo === 'escolha' ? (r.opcao.cartaoId ?? r.opcao.contaId) : r.tipo;
    };
    expect(escolher('cartão')).toBe('cartao-nubank');
    expect(escolher('na conta')).toBe('conta-nubank');
    expect(escolher('no crédito')).toBe('cartao-nubank');
    expect(escolher('no débito')).toBe('conta-nubank');
    expect(escolher('a primeira')).toBe('cartao-nubank');
    expect(escolher('2')).toBe('conta-nubank');
    // Mudou de assunto: não força a escolha.
    expect(escolher('uber 24,90')).toBe('propostas');
  });

  it('escolha do cartão só pelo nome dele, do jeito que a pessoa fala', () => {
    const { pendencia } = um('comprei uma tv de 2000 em 10x');
    expect(pendencia).toMatchObject({ campo: 'cartao' });
    const escolher = (f: string, opcoes = pendencia!.opcoes) => {
      const r = interpretar(f, { ...ctx, esperando: { campo: 'cartao', opcoes, frase: null } });
      return r.tipo === 'escolha' ? (r.opcao.cartaoId ?? r.opcao.contaId) : r.tipo;
    };
    expect(escolher('no nubank')).toBe('cartao-nubank');
    expect(escolher('foi no roxinho')).toBe('cartao-nubank');
    expect(escolher('inter')).toBe('cartao-inter');
    expect(escolher('gold')).toBe('cartao-inter');
    // Serve para o cartão e para a conta: não escolhe pela pessoa.
    const dois = um('gastei 50 no mercado no nubank').pendencia!.opcoes;
    expect(escolher('nubank', dois)).toBe('nao_entendi');
    expect(escolher('cartão nubank', dois)).toBe('cartao-nubank');
  });

  it('escolha da reserva pelo nome', () => {
    const { pendencia } = propostas('guardei 100')[0]!;
    const r = interpretar('na viagem', { ...ctx, esperando: { campo: 'reserva', opcoes: pendencia!.opcoes, frase: null } });
    expect(r).toMatchObject({ tipo: 'escolha', opcao: { reservaId: 'res-viagem' } });
  });

  it('o que não faz sentido não vira gasto nem valor inventado', () => {
    for (const f of ['asdf qwer', 'o céu é azul', '???', 'me conta uma piada', 'blá blá']) {
      expect(interpretar(f, ctx).tipo, f).toBe('nao_entendi');
    }
  });

  it('frase enorme ou estranha não trava nem quebra', () => {
    const antes = Date.now();
    for (const f of ['a '.repeat(1000), '1'.repeat(500), '1,1,1,1,1,1,1,1,1,1,1,1,1', '(((((((', 'gastei '.repeat(200) + '50', 'mil '.repeat(300), 'e '.repeat(500) + '20', '9'.repeat(20) + ' reais']) {
      interpretar(f, ctx);
    }
    expect(Date.now() - antes).toBeLessThan(1500);
  });
});
