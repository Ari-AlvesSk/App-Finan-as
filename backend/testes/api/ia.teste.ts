import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CorpoDaRota, RespostaDaRota } from '../../src/contrato/index.ts';
import type { ClienteDeIA, PedidoDeIA, RespostaDeIA } from '../../src/ia/cliente.ts';
import { type Api, type Gente, abrirApi } from '../apoio/api.ts';

/** Cliente falso: devolve as respostas combinadas, na ordem, e guarda o que recebeu. */
type Falso = Partial<Pick<RespostaDeIA, 'stop_reason'>> & { content?: unknown[]; usage?: object };
const roteiro: (Falso | Error | ((p: PedidoDeIA) => Falso))[] = [];
const pedidos: PedidoDeIA[] = [];
const ia: ClienteDeIA = {
  criar: async (pedido) => {
    // Guarda uma cópia: a lista de mensagens continua crescendo depois.
    pedidos.push(structuredClone(pedido));
    const passo = roteiro.shift();
    if (!passo) throw new Error('o roteiro acabou');
    if (passo instanceof Error) throw passo;
    const r = typeof passo === 'function' ? passo(pedido) : passo;
    return { id: 'msg_1', type: 'message', role: 'assistant', model: pedido.model, stop_reason: 'end_turn', stop_sequence: null, content: [], usage: { input_tokens: 100, output_tokens: 20 }, ...r } as unknown as RespostaDeIA;
  },
};
const fala = (text: string): Falso => ({ content: [{ type: 'text', text }] });
const usar = (name: string, input: object, id = 'toolu_1'): Falso => ({ stop_reason: 'tool_use', content: [{ type: 'text', text: 'Um instante.' }, { type: 'tool_use', id, name, input }] });
/** O código (c1, k1, g3...) que o contexto deu para um cadastro. */
const codigo = (p: PedidoDeIA, nome: string): string => new RegExp(`([ckgrel]\\d+) [^;\\n]*?${nome}`).exec(contextoDe(p))?.[1] ?? 'nao-achei';
const contextoDe = (p: PedidoDeIA): string => {
  const doApp = p.messages.flatMap((m) => (Array.isArray(m.content) ? m.content : [])).find((b) => b.type === 'text' && b.text.startsWith('<dados_do_app>'));
  return doApp?.type === 'text' ? doApp.text : '';
};
const resultados = (p: PedidoDeIA | undefined) => {
  const ultima = p?.messages.at(-1);
  return Array.isArray(ultima?.content) ? ultima.content : [];
};

let api: Api;
let ana: Gente;
const LIMITES = { chave: 'chave-de-mentira', modelo: 'claude-opus-5-6', limiteDiario: 3, limiteMensalTotal: 1_000 };
beforeAll(async () => {
  api = await abrirApi({ ia, config: { ia: LIMITES } });
});
afterAll(() => api.fechar());
beforeEach(async () => {
  roteiro.length = 0;
  pedidos.length = 0;
  ana = await api.gente();
});
type Envio = CorpoDaRota<'enviarMensagem'>;
const mandar = async (corpo: Envio): Promise<RespostaDaRota<'enviarMensagem'> & { resposta: RespostaDaRota<'enviarMensagem'>['mensagens'][number] }> => {
  api.avancar(1_000);
  const r = await ana.certo('enviarMensagem', { corpo });
  const resposta = r.mensagens[1];
  if (!resposta) throw new Error('faltou a resposta');
  return { ...r, resposta };
};
const LONGA = 'fui ao mercado com a minha irmã e a conta deu 84 reais, mas ela me devolveu metade';

describe('pedido para a IA', () => {
  it('vai do jeito que o modelo aceita, com as instruções em cache e o contexto depois', async () => {
    await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    roteiro.push(fala('Você gastou pouco.'));
    const r = await mandar({ texto: LONGA });
    expect(r.resposta).toMatchObject({ texto: 'Você gastou pouco.', fonte: 'ia' });
    expect(r).toMatchObject({ avisoDaIA: null, ia: { ligada: true, restamHoje: 2 } });

    const [p] = pedidos;
    expect(p).toMatchObject({ model: 'claude-opus-5-6', max_tokens: 6_000, output_config: { effort: 'low' }, fallbacks: 'default', betas: ['server-side-fallback-2026-07-01'] });
    for (const proibido of ['thinking', 'temperature', 'top_p', 'top_k', 'tool_choice']) expect(p).not.toHaveProperty(proibido);
    expect(p?.system).toEqual([expect.objectContaining({ cache_control: { type: 'ephemeral' } })]);
    expect(JSON.stringify(p?.system)).not.toMatch(/2026|Nubank/);
    const contexto = contextoDe(p as PedidoDeIA);
    expect(contexto).toContain('Hoje é segunda-feira, 2026-12-28.');
    expect(contexto).toMatch(/Cartões: k1 Nubank\./);
    // Nenhum id do banco nem dado de contato vai para fora.
    expect(JSON.stringify(p?.messages)).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-/);
    expect(JSON.stringify(p?.messages)).not.toContain(ana.email);
  });

  it('frase curta e certa, "sim" e "oi" ficam com as regras do app, sem gastar', async () => {
    expect((await mandar({ texto: 'mercado 50' })).resposta).toMatchObject({ fonte: 'local', propostas: [expect.anything()] });
    await mandar({ texto: 'sim' });
    expect((await mandar({ texto: 'oi' })).ia.restamHoje).toBe(3);
    expect(pedidos).toEqual([]);
  });

  it('leva a conversa recente, começando pela pessoa', async () => {
    await mandar({ texto: 'mercado 50' });
    roteiro.push(fala('Certo.'));
    await mandar({ texto: LONGA });
    expect(pedidos[0]?.messages.map((m) => m.role)).toEqual(['user', 'assistant', 'user']);
    expect(pedidos[0]?.messages[0]?.content).toBe('mercado 50');
    expect(contextoDe(pedidos[0] as PedidoDeIA)).toContain('Gasto de R$ 50,00: Mercado (esperando confirmação)');
  });
});

describe('ferramentas', () => {
  const item = { tipo: 'gasto', descricao: 'Mercado Extra', valor: 42, data: '2026-12-28', ja_pago: true, conta_ou_cartao: '', categoria: '', parcelas: 1 };

  it('proposta da IA vira cartão, e só a pessoa salva', async () => {
    roteiro.push((p) => usar('propor_lancamentos', { itens: [{ ...item, categoria: codigo(p, 'Mercado') }] }), fala('**Confira** o cartão — e confirme.'));
    const { resposta } = await mandar({ texto: LONGA });
    expect(resposta.texto).toBe('Confira o cartão, e confirme.');
    expect(resposta.propostas).toEqual([
      expect.objectContaining({ estado: 'aberta', dados: expect.objectContaining({ tipo: 'lancamento', valor: 4_200, categoriaId: ana.cat('Mercado'), contaId: ana.contaId }) }),
    ]);
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);

    // A resposta da IA voltou inteira, e o resultado foi sozinho na mensagem seguinte.
    const segunda = pedidos[1];
    expect(segunda?.messages.at(-2)).toEqual({ role: 'assistant', content: [{ type: 'text', text: 'Um instante.' }, expect.objectContaining({ type: 'tool_use', id: 'toolu_1' })] });
    expect(resultados(segunda)).toEqual([{ type: 'tool_result', tool_use_id: 'toolu_1', content: expect.stringContaining('Nada foi salvo') }]);

    expect((await mandar({ texto: 'sim' })).resposta.texto).toContain('Pronto, salvei');
    expect((await ana.certo('listarLancamentos')).itens).toEqual([expect.objectContaining({ valor: 4_200, origem: 'assistente' })]);
  });

  it('chamada errada volta como erro para a IA corrigir; código inventado não abre dado nenhum', async () => {
    roteiro.push(
      usar('propor_lancamentos', { itens: [{ ...item, conta_ou_cartao: 'k9' }] }, 'a'),
      usar('propor_lancamentos', { itens: [{ ...item, valor: 0 }] }, 'b'),
      usar('propor_lancamentos', { itens: 'nada' }, 'c'),
      usar('apagar_tudo', {}, 'd'),
      usar('propor_lancamentos', { itens: [item] }, 'e'),
      fala('Pronto para conferir.'),
    );
    const { resposta } = await mandar({ texto: LONGA });
    expect(resposta.propostas).toHaveLength(1);
    const erros = pedidos.slice(1, 5).map((p) => resultados(p)[0]);
    expect(erros).toEqual([1, 2, 3, 4].map(() => expect.objectContaining({ type: 'tool_result', is_error: true })));
    expect(JSON.stringify(erros[0])).toContain('não está na lista');
  });

  it('consulta, simulação, lista e proposta de apagar usam os dados de quem perguntou', async () => {
    const outra = await api.gente('Bia');
    await outra.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Segredo da Bia', valor: 77_700, data: '2026-12-28' } });
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Padaria', valor: 1_500, data: '2026-12-28' } });
    roteiro.push(
      usar('ver_gastos', { de: '2026-12-01', ate: '2026-12-31', categoria: '', texto: '', conta_ou_cartao: '' }),
      usar('ver_resumo', { assunto: 'saldo', de: '2026-12-28', ate: '2026-12-28' }),
      usar('listar_lancamentos', { de: '2026-12-01', ate: '2026-12-31', texto: '', tipo: 'todos' }),
      usar('propor_apagar', { lancamento: 'l1', compra_inteira: true }),
      usar('simular_compra', { descricao: 'TV', valor: 2000, parcelas: 10, conta_ou_cartao: '' }),
      fala('Veja só.'),
    );
    const { resposta } = await mandar({ texto: `${LONGA}. e aí?` });
    const textos = pedidos.slice(1).map((p) => JSON.stringify(resultados(p)));
    expect(textos[0]).toContain('R$ 15,00');
    expect(textos[2]).toContain('l1 | 2026-12-28 | gasto | Padaria | R$ 15,00');
    expect(textos.join('')).not.toMatch(/Segredo|777/);
    expect(resposta.propostas).toEqual([expect.objectContaining({ titulo: 'Apagar Padaria de R$ 15,00, 28/12' })]);
    expect(resposta.simulacao).toMatchObject({ compra: { valor: 200_000, parcelas: 10 } });
  });

  it('conta fixa, transferência, fatura, reserva e empréstimo também viram cartões', async () => {
    await ana.certo('criarConta', { corpo: { nome: 'Poupança', tipo: 'poupanca' } });
    await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    await ana.certo('criarReserva', { corpo: { nome: 'Viagem' } });
    roteiro.push(
      (p) => ({
        stop_reason: 'tool_use',
        content: [
          ['propor_conta_fixa', { tipo: 'gasto', descricao: 'Luz', valor: 150.5, valor_muda: true, frequencia: 'mensal', intervalo_em_meses: 0, dia_do_mes: 10, dia_util: 0, primeira_vez: '2027-01-10', assinatura: false, conta_ou_cartao: '', categoria: codigo(p, 'Luz') }],
          ['propor_transferencia', { de_conta: 'c1', para_conta: codigo(p, 'Poupança'), valor: 100, data: '2026-12-28' }],
          ['propor_pagamento_de_fatura', { cartao: 'k1', conta: '', valor: 0, data: '2026-12-28' }],
          ['propor_movimento_de_reserva', { reserva: 'r1', movimento: 'guardar', valor: 50, data: '2026-12-28' }],
          ['propor_emprestimo', { acao: 'emprestei', quem: 'João', emprestimo: '', valor: 20, data: '2026-12-28', conta: '' }],
        ].map(([name, input], i) => ({ type: 'tool_use', id: `t${i}`, name, input })),
      }),
      fala('Confira os cinco.'),
    );
    const { resposta } = await mandar({ texto: LONGA });
    expect(resultados(pedidos[1])).toHaveLength(5);
    expect(resposta.propostas.map((p) => p.dados.tipo)).toEqual(['recorrencia', 'transferencia', 'pagamento_fatura', 'reserva', 'emprestimo']);
    expect(resposta.propostas[0]?.dados).toMatchObject({ valor: 15_050, valorVariavel: true, categoriaId: ana.cat('Luz') });
  });
});

describe('quando a IA falha', () => {
  it.each(['refusal', 'max_tokens', 'model_context_window_exceeded', 'schema_enforcement_failed'])('%s: nada dela é aproveitado e as regras do app respondem', async (motivo) => {
    roteiro.push({ stop_reason: motivo as RespostaDeIA['stop_reason'], content: [{ type: 'tool_use', id: 'x', name: 'propor_lancamentos', input: { itens: [{ descricao: 'Errado', valor: 999 }] } }] });
    const r = await mandar({ texto: 'quanto gastei este mês com mercado e padaria juntos, por favor?' });
    expect(r.resposta.fonte).toBe('local');
    expect(r.avisoDaIA).toContain('regras do app');
    expect(JSON.stringify(r)).not.toContain('Errado');
  });

  it('erro de rede: responde do mesmo jeito, e o pedido não conta no limite do dia', async () => {
    roteiro.push(Object.assign(new Error('chave-de-mentira vazou aqui'), { status: 529 }));
    const r = await mandar({ texto: 'quanto gastei este mês?' });
    expect(r).toMatchObject({ resposta: { fonte: 'local' }, ia: { restamHoje: 3 }, avisoDaIA: expect.any(String) });
    expect(JSON.stringify(api.log)).not.toContain('chave-de-mentira');
  });

  it('voltas demais: para sozinha, e fica com os cartões que já estavam prontos', async () => {
    const ver = usar('ver_resumo', { assunto: 'saldo', de: '2026-12-28', ate: '2026-12-28' });
    roteiro.push(...Array.from({ length: 10 }, () => ver));
    const r = await mandar({ texto: LONGA });
    expect(pedidos).toHaveLength(6);
    expect(r.avisoDaIA).not.toBeNull();
  });

  it('passou do limite do dia: avisa e segue com as regras; no dia seguinte volta', async () => {
    for (let i = 0; i < 3; i += 1) {
      roteiro.push(fala('ok'));
      await mandar({ texto: LONGA });
    }
    const r = await mandar({ texto: 'quanto gastei este mês?' });
    expect(pedidos).toHaveLength(3);
    expect(r).toMatchObject({ resposta: { fonte: 'local' }, ia: { restamHoje: 0 }, avisoDaIA: expect.stringContaining('Até amanhã') });
    api.avancar(24 * 3_600_000);
    expect((await ana.certo('conversa')).ia.restamHoje).toBe(3);
  });

  it('o limite do mês vale para o site inteiro, e o pedido do dia é devolvido', async () => {
    const pequena = await abrirApi({ ia, config: { ia: { ...LIMITES, limiteMensalTotal: 1 } } });
    try {
      const [um, dois] = [await pequena.gente('Um'), await pequena.gente('Dois')];
      roteiro.push(fala('ok'));
      await um.certo('enviarMensagem', { corpo: { texto: LONGA } });
      const r = await dois.certo('enviarMensagem', { corpo: { texto: LONGA } });
      expect(r).toMatchObject({ avisoDaIA: expect.stringContaining('deste mês'), ia: { restamHoje: 3 } });
      expect(pedidos).toHaveLength(1);
    } finally {
      await pequena.fechar();
    }
  });
});

describe('foto e PDF', () => {
  it('lê o cupom com mais esforço, e o arquivo não fica guardado', async () => {
    const dados = Buffer.from('imagem-de-teste').toString('base64');
    roteiro.push(usar('propor_lancamentos', { itens: [{ tipo: 'gasto', descricao: 'Drogasil', valor: 45.9, data: '2026-12-27', ja_pago: true, conta_ou_cartao: '', categoria: '', parcelas: 1 }] }), fala('Achei uma compra.'));
    const { resposta, mensagens } = await mandar({ texto: '', anexo: { nome: 'cupom.jpg', tipo: 'image/jpeg', dados } });
    expect(pedidos[0]).toMatchObject({ max_tokens: 16_000, output_config: { effort: 'medium' } });
    expect(resultados(pedidos[0])[1]).toEqual({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: dados } });
    expect(mensagens[0]).toMatchObject({ anexo: 'cupom.jpg', texto: '' });
    expect(resposta.propostas[0]?.dados).toMatchObject({ valor: 4_590, categoriaId: ana.cat('Farmácia') });
    expect(JSON.stringify(await api.app.banco.db.collection('mensagens').find().toArray())).not.toContain(dados);

    roteiro.push(fala('ok'));
    await mandar({ texto: 'e este?', anexo: { nome: 'fatura.pdf', tipo: 'application/pdf', dados } });
    expect(resultados(pedidos.at(-1))[1]).toMatchObject({ type: 'document', source: { media_type: 'application/pdf' } });
    expect(JSON.stringify(pedidos.at(-1)?.messages[0])).toContain('mandou o arquivo cupom.jpg');
  });

  it('se não der para ler, diz isso em vez de inventar', async () => {
    roteiro.push({ stop_reason: 'refusal' });
    const r = await mandar({ texto: '', anexo: { nome: 'x.png', tipo: 'image/png', dados: 'AAAA' } });
    expect(r.resposta.texto).toContain('Não consegui ler esse arquivo');
    await ana.erro('enviarMensagem', 400, 'dados_invalidos', { corpo: { texto: '', anexo: { nome: 'x.gif', tipo: 'image/gif', dados: 'AAAA' } } });
  });
});
