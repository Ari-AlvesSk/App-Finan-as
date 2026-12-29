import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mensagem, Proposta } from '../../src/contrato/index.ts';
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
  await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { nome: 'Itaú', saldoInicial: 100_000, saldoInicialData: '2026-06-01' } });
});

const HOJE = '2026-12-28';
/** Manda a frase e devolve a resposta do assistente. */
async function dizer(texto: string): Promise<Mensagem & { atualizadas: Mensagem[] }> {
  api.avancar(1_000);
  const { mensagens, atualizadas } = await ana.certo('enviarMensagem', { corpo: { texto } });
  const resposta = mensagens[1];
  if (!resposta) throw new Error('faltou a resposta');
  return { ...resposta, atualizadas };
}
const unica = (m: Mensagem): Proposta => {
  expect(m.propostas).toHaveLength(1);
  return m.propostas[0] as Proposta;
};
const confirmar = (p: Proposta, dados?: Proposta['dados']) => ana.certo('confirmarProposta', { parametros: { id: p.id }, corpo: dados ? { dados } : {} });
const anotados = async () => (await ana.certo('listarLancamentos', { busca: { limite: 100 } })).itens;
const novoCartao = async (nome: string, extra: object = {}) =>
  (await ana.certo('criarCartao', { corpo: { nome, diaFechamento: 20, diaVencimento: 27, limite: 500_000, ...extra } })).cartao;

describe('propor e confirmar', () => {
  it('nada é salvo antes de confirmar; confirmar várias vezes salva uma vez', async () => {
    const r = await dizer('gastei 50 no mercado');
    const p = unica(r);
    expect(p).toMatchObject({
      estado: 'aberta', titulo: 'Gasto de R$ 50,00: Mercado', pendencia: null, parecido: null,
      dados: { tipo: 'lancamento', natureza: 'despesa', valor: 5_000, data: HOJE, pago: true, contaId: ana.contaId, categoriaId: ana.cat('Mercado') },
    });
    expect(await anotados()).toEqual([]);

    const todas = await Promise.all([1, 2, 3].map(() => confirmar(p)));
    const [primeira] = todas;
    expect(new Set(todas.map((x) => x.proposta.resultadoId)).size).toBe(1);
    const itens = await anotados();
    expect(itens).toEqual([expect.objectContaining({ id: primeira?.proposta.resultadoId, descricao: 'Mercado', valor: 5_000, origem: 'assistente' })]);
    await ana.erro('descartarProposta', 409, 'conflito', { parametros: { id: p.id } });
  });

  it('"sim" salva os cartões abertos, e "não" descarta', async () => {
    const aberta = await dizer('mercado 50, padaria 12,50 e uber 20');
    expect(aberta.propostas.map((p) => p.titulo)).toEqual(['Gasto de R$ 50,00: Mercado', 'Gasto de R$ 12,50: Padaria', 'Gasto de R$ 20,00: Uber']);
    const sim = await dizer('sim');
    expect(sim.texto).toContain('Pronto, 3 coisas feitas');
    expect(sim.atualizadas).toEqual([expect.objectContaining({ id: aberta.id })]);
    expect(sim.atualizadas[0]?.propostas.every((p) => p.estado === 'confirmada')).toBe(true);
    expect((await anotados()).map((l) => l.valor).sort((a, b) => a - b)).toEqual([1_250, 2_000, 5_000]);
    expect((await dizer('sim')).texto).toContain('Não há nada esperando');

    const outra = unica(await dizer('gastei 99 na farmácia'));
    expect((await dizer('não')).texto).toContain('Nada foi salvo');
    await ana.erro('confirmarProposta', 409, 'conflito', { parametros: { id: outra.id }, corpo: {} });
    expect(await anotados()).toHaveLength(3);
  });

  it('editar o cartão na hora de confirmar grava o editado e ensina a categoria', async () => {
    const p = unica(await dizer('gastei 40 no xyz pet center'));
    if (p.dados.tipo !== 'lancamento') throw new Error('era um lançamento');
    const { proposta } = await confirmar(p, { ...p.dados, valor: 4_250, categoriaId: ana.cat('Pets') });
    expect(proposta).toMatchObject({ estado: 'confirmada', titulo: expect.stringContaining('R$ 42,50') });
    expect(await anotados()).toEqual([expect.objectContaining({ valor: 4_250, categoriaId: ana.cat('Pets') })]);
    const depois = unica(await dizer('gastei 10 no xyz pet center'));
    expect(depois.dados).toMatchObject({ categoriaId: ana.cat('Pets') });
    // Trocar o tipo do cartão ou mandar algo inválido não passa.
    await ana.erro('confirmarProposta', 400, 'dados_invalidos', { parametros: { id: depois.id }, corpo: { dados: { ...depois.dados, valor: 0 } } });
    await ana.erro('confirmarProposta', 400, 'dados_invalidos', {
      parametros: { id: depois.id }, corpo: { dados: { tipo: 'transferencia', deContaId: ana.contaId, paraContaId: ana.contaId, valor: 1, data: HOJE } },
    });
  });

  it('pergunta o que falta e continua de onde parou', async () => {
    const semValor = await dizer('gastei no mercado');
    expect(semValor.texto).toMatch(/Quanto/);
    expect(unica(await dizer('50')).titulo).toBe('Gasto de R$ 50,00: Mercado');

    const semNome = await dizer('gastei 30');
    expect(semNome.texto).toContain('Com o que foi?');
    const comNome = await dizer('farmácia');
    expect(unica(comNome)).toMatchObject({ id: unica(semNome).id, dados: { valor: 3_000, categoriaId: ana.cat('Farmácia') } });
    // O cartão passou para a resposta nova: a antiga fica sem ele.
    expect(comNome.atualizadas).toEqual([expect.objectContaining({ id: semNome.id, propostas: [] })]);
  });

  it('com dois cartões, pergunta em qual foi a compra parcelada', async () => {
    const nubank = await novoCartao('Nubank');
    await novoCartao('Inter');
    const r = await dizer('comprei uma tv de 2000 em 10x');
    const p = unica(r);
    expect(p.pendencia).toMatchObject({ campo: 'cartao' });
    expect(p.pendencia?.opcoes.map((o) => o.rotulo)).toEqual(['Cartão Nubank', 'Cartão Inter']);
    await ana.erro('confirmarProposta', 400, 'dados_invalidos', { parametros: { id: p.id }, corpo: {} });
    // Resposta que não serve: repete a pergunta, com as opções para tocar.
    const errada = await dizer('no vermelhinho');
    expect(errada).toMatchObject({ propostas: [], exemplos: ['Cartão Nubank', 'Cartão Inter'] });
    expect(errada.texto).toContain('Em qual cartão foi?');
    const escolhida = unica(await dizer('no nubank'));
    expect(escolhida).toMatchObject({ pendencia: null, titulo: 'Compra de R$ 2.000,00 em 10x: TV', dados: { cartaoId: nubank.id, contaId: null } });
    await confirmar(escolhida);
    const itens = await anotados();
    expect(itens).toHaveLength(10);
    expect(itens.reduce((s, l) => s + l.valor, 0)).toBe(200_000);
  });

  it('avisa quando parece repetido', async () => {
    await confirmar(unica(await dizer('gastei 50 no mercado')));
    const r = await dizer('gastei 50 no mercado');
    expect(unica(r).parecido).toMatchObject({ valor: 5_000, data: HOJE });
    expect(r.texto).toContain('Já existe um igual em 28/12');
  });

  it('pagar uma conta fixa pela conversa fecha a ocorrência, sem lançar de novo', async () => {
    const { recorrencia } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 120_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 27 }, inicio: '2026-12-01' },
    });
    const r = await dizer('paguei o aluguel 1200');
    expect(r.texto).toContain('É o pagamento de Aluguel');
    await confirmar(unica(r));
    const { recorrencia: depois, confirmadas } = await ana.certo('verRecorrencia', { parametros: { id: recorrencia.id } });
    expect([depois.atrasadas, confirmadas.length]).toEqual([0, 1]);
  });
});

describe('o resto do dinheiro', () => {
  it('conta fixa, transferência, reserva, empréstimo e fatura', async () => {
    const cartao = await novoCartao('Nubank', { contaPagamentoId: ana.contaId });
    const { conta: poupanca } = await ana.certo('criarConta', { corpo: { nome: 'Poupança', tipo: 'poupanca' } });
    const { reserva } = await ana.certo('criarReserva', { corpo: { nome: 'Viagem', contaId: poupanca.id } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Loja', valor: 12_345, data: '2026-12-10', cartaoId: cartao.id } });

    await confirmar(unica(await dizer('netflix 44,90 todo mês dia 10 no nubank')));
    const [netflix] = (await ana.certo('listarRecorrencias')).recorrencias;
    expect(netflix).toMatchObject({ descricao: 'Netflix', valor: 4_490, cartaoId: cartao.id, assinatura: true, regra: { tipo: 'dia_do_mes', dia: 10 }, frequencia: 'mensal' });

    await confirmar(unica(await dizer('transferi 300 do itaú para a poupança')));
    const contas = async () => Object.fromEntries((await ana.certo('listarContas')).contas.map((c) => [c.nome, c.saldo]));
    expect(await contas()).toEqual({ Itaú: 70_000, Poupança: 30_000 });

    await confirmar(unica(await dizer('guardei 200 na viagem')));
    expect((await ana.certo('verReserva', { parametros: { id: reserva.id } })).reserva.guardado).toBe(20_000);

    await confirmar(unica(await dizer('emprestei 100 para o João')));
    expect(await contas()).toEqual({ Itaú: 60_000, Poupança: 30_000 });
    await confirmar(unica(await dizer('o João me devolveu 40')));
    expect((await ana.certo('listarEmprestimos')).totais).toEqual({ euDevo: 0, meDevem: 6_000 });
    expect(await contas()).toEqual({ Itaú: 64_000, Poupança: 30_000 });

    const fatura = unica(await dizer('paguei a fatura do nubank'));
    expect(fatura.titulo).toBe('Pagar fatura Nubank de dezembro: R$ 123,45');
    await confirmar(fatura);
    expect((await ana.certo('verFatura', { parametros: { id: cartao.id, ref: '2026-12' } })).fatura).toMatchObject({ pago: 12_345, situacao: 'paga' });
    expect((await contas())['Itaú']).toBe(64_000 - 12_345);
    // Só a loja é gasto: o resto é dinheiro trocando de lugar.
    expect((await ana.certo('inicio')).gastos.total).toBe(12_345);
  });

  it('apaga com confirmação e dá para desfazer; parcelada sai inteira', async () => {
    const cartao = await novoCartao('Nubank');
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Sofá', valor: 90_000, data: '2026-12-10', cartaoId: cartao.id, parcelas: { quantidade: 3 } } });
    const r = await dizer('apaga o último gasto');
    const p = unica(r);
    expect(p).toMatchObject({ titulo: 'Apagar Sofá de R$ 900,00 em 3x, 10/12', dados: { tipo: 'apagar', escopo: 'todas', parcelas: 3 } });
    expect(await anotados()).toHaveLength(3);
    const dois = await Promise.all([confirmar(p), confirmar(p)]);
    expect(dois.every((x) => x.proposta.estado === 'confirmada')).toBe(true);
    expect(await anotados()).toEqual([]);
    await ana.certo('desfazerLancamentos', { corpo: { desfazerId: dois[0]?.proposta.resultadoId ?? '' } });
    expect((await anotados()).reduce((s, l) => s + l.valor, 0)).toBe(90_000);
    expect((await dizer('apaga o gasto da padaria')).texto).toContain('Não achei');
  });
});

describe('perguntas', () => {
  it('responde com os mesmos números das telas', async () => {
    const cartao = await novoCartao('Nubank');
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Mercado Extra', valor: 23_450, data: '2026-12-05', categoriaId: ana.cat('Mercado') } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Pizza', valor: 6_000, data: '2026-12-20', cartaoId: cartao.id, categoriaId: ana.cat('Delivery') } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Salário', valor: 300_000, data: '2026-12-08' } });
    await ana.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Internet', valor: 9_990, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 } } });
    const texto = async (p: string) => (await dizer(p)).texto;
    const i = await ana.certo('inicio');

    expect(i.gastos.total).toBe(29_450);
    expect(await texto('quanto gastei este mês?')).toContain('R$ 294,50');
    expect(await texto('quanto gastei com mercado?')).toContain('R$ 234,50');
    expect(await texto('quanto gastei no nubank este mês?')).toContain('R$ 60,00');
    expect(await texto('quanto recebi em dezembro?')).toContain('R$ 3.000,00');
    expect(await texto('qual é o meu saldo?')).toContain('R$ 3.765,50'); // 1.000 + 3.000 - 234,50
    expect(await texto('quanto está a fatura do nubank?')).toContain('R$ 60,00');
    expect(await texto('o que tenho para pagar?')).toContain('05/01 Internet: R$ 99,90');
    expect(await texto('para onde foi meu dinheiro?')).toContain('1. Mercado: R$ 234,50 (80%)');
    expect(await texto('quais são minhas contas fixas?')).toContain('R$ 99,90 por mês, ou R$ 1.198,80 por ano');
    const porDia = await texto('quanto posso gastar hoje?');
    expect(porDia).toContain(`${(i.porDia.porDia / 100).toFixed(2).replace('.', ',')} por dia`);
    expect(await texto('quanto gastei em novembro?')).toContain('Não há gasto anotado em novembro');
    expect(await anotados()).toHaveLength(3);
  });

  it('"posso comprar" devolve a simulação completa, sem gravar', async () => {
    await novoCartao('Nubank');
    await ana.certo('criarRecorrencia', { corpo: { tipo: 'receita', descricao: 'Salário', valor: 300_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 8 } } });
    const r = await dizer('posso comprar uma TV de 2000 em 10x?');
    expect(r.simulacao).toMatchObject({ veredito: 'cabe', compra: { valor: 200_000, parcelas: 10 }, primeiraParcela: { valor: 20_000 } });
    expect(r.texto).toMatch(/^Cabe no seu dinheiro\./);
    expect(await anotados()).toEqual([]);
  });

  it('cumprimenta, ajuda e admite quando não entende', async () => {
    expect((await dizer('oi')).exemplos.length).toBeGreaterThan(0);
    expect((await dizer('o que você faz?')).texto).toContain('Só salvo depois que você confirma');
    expect((await dizer('blá blá blá')).texto).toMatch(/[Nn]ão (?:entendi|sei)/);
    expect((await dizer('obrigada')).texto).toContain('Por nada');
  });
});

describe('conversa', () => {
  it('reenviar a mesma mensagem não repete nada', async () => {
    const corpo = { id: randomUUID(), texto: 'gastei 50 no mercado' };
    const r = await Promise.all([1, 2, 3].map(() => ana.certo('enviarMensagem', { corpo })));
    expect(new Set(r.map((x) => x.mensagens[1]?.propostas[0]?.id)).size).toBe(1);
    expect((await ana.certo('conversa')).mensagens).toHaveLength(2);
  });

  it('vem em páginas, da mais antiga para a mais nova; apagar a conversa não apaga os gastos', async () => {
    await confirmar(unica(await dizer('gastei 50 no mercado')));
    for (let i = 0; i < 16; i += 1) await dizer(`qual é o meu saldo? ${i}`);
    const fim = await ana.certo('conversa');
    expect([fim.mensagens.length, fim.temMais]).toEqual([30, true]);
    expect(fim.mensagens.at(-2)?.texto).toBe('qual é o meu saldo? 15');
    expect(fim.mensagens.map((m) => m.autor).slice(0, 2)).toEqual(['pessoa', 'assistente']);
    const comeco = await ana.certo('conversa', { busca: { antesDe: fim.mensagens[0]?.id } });
    expect([comeco.mensagens.length, comeco.temMais, comeco.mensagens[0]?.texto]).toEqual([4, false, 'gastei 50 no mercado']);
    expect(fim.ia).toEqual({ ligada: false, restamHoje: null });

    await ana.certo('apagarConversa');
    expect((await ana.certo('conversa')).mensagens).toEqual([]);
    expect(await anotados()).toHaveLength(1);
  });

  it('sem IA, foto e PDF dizem que o recurso está desligado', async () => {
    const corpo = { texto: '', anexo: { nome: 'cupom.png', tipo: 'image/png', dados: 'iVBORw0KGgo=' } };
    const erro = await ana.erro('enviarMensagem', 409, 'recurso_desligado', { corpo });
    expect(erro.mensagem).toContain('Importar extrato');
    await ana.erro('enviarMensagem', 400, 'dados_invalidos', { corpo: { texto: '   ' } });
    await ana.erro('enviarMensagem', 400, 'dados_invalidos', { corpo: { texto: 'a'.repeat(1001) } });
  });

  it('ler uma frase solta não entra na conversa nem salva', async () => {
    const { propostas, mensagem } = await ana.certo('lerFrase', { corpo: { texto: 'ontem gastei 37,90 na farmácia' } });
    expect(propostas).toEqual([expect.objectContaining({ dados: expect.objectContaining({ valor: 3_790, data: '2026-12-27', categoriaId: ana.cat('Farmácia') }) })]);
    expect(mensagem).toBeNull();
    expect((await ana.certo('lerFrase', { corpo: { texto: 'qual meu saldo?' } })).mensagem).toContain('Assistente');
    expect((await ana.certo('conversa')).mensagens).toEqual([]);
    expect(await anotados()).toEqual([]);
  });
});

describe('freio', () => {
  it('60 mensagens em 5 minutos, e depois pede para esperar', async () => {
    const comFreio = await abrirApi({ comLimites: true });
    try {
      const bia = await comFreio.gente('Bia');
      for (let i = 0; i < 60; i += 1) await bia.certo('enviarMensagem', { corpo: { texto: 'oi' } });
      const r = await bia.pedir('enviarMensagem', { corpo: { texto: 'oi' } });
      expect([r.status, r.corpo.erro.codigo]).toEqual([429, 'muitas_tentativas']);
      expect(Number(r.cabecalhos['retry-after'])).toBeGreaterThan(0);
      comFreio.avancar(5 * 60_000);
      await bia.certo('enviarMensagem', { corpo: { texto: 'oi' } });
    } finally {
      await comFreio.fechar();
    }
  }, 60_000);
});
