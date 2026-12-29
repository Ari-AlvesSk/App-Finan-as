import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CorpoDaRota } from '../../src/contrato/index.ts';
import { AGORA, type Api, Cliente, type Gente, abrirApi } from '../apoio/api.ts';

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

/** Um pouco de tudo, com caminhos diferentes. */
async function encher(quem: Gente) {
  // Um segundo entre um passo e outro: no mesmo instante, a ordem de quem empata muda com os ids.
  const p = Object.assign(Object.create(quem) as Gente, {
    certo: ((...x: Parameters<Gente['certo']>) => {
      api.avancar(1_000);
      return quem.certo(...x);
    }) as Gente['certo'],
  });
  await p.certo('mudarConta', { parametros: { id: p.contaId }, corpo: { nome: 'Principal', saldoInicial: 500_000, saldoInicialData: '2026-11-01' } });
  const { conta: outra } = await p.certo('criarConta', { corpo: { nome: 'Poupança', tipo: 'poupanca', saldoInicial: 20_000 } });
  const { cartao } = await p.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27, limite: 300_000, contaPagamentoId: p.contaId } });
  const { cartao: adicional } = await p.certo('criarCartao', { corpo: { nome: 'Adicional', titularId: cartao.id } });
  const { categoria } = await p.certo('criarCategoria', { corpo: { nome: 'Violão', tipo: 'despesa', icone: 'star', maeId: p.cat('Lazer') } });
  await p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: '=SOMA(1;2)', valor: 12_345, data: '2026-12-02', observacao: 'aspas "e"; ponto\ne vírgula', categoriaId: categoria.id } });
  await p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'TV', valor: 100_000, data: '2026-11-25', cartaoId: adicional.id, parcelas: { quantidade: 3 } } });
  await p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Loja', valor: 3_000, data: '2026-12-26', cartaoId: cartao.id, estorno: true } });
  await p.certo('criarLancamento', { corpo: { tipo: 'receita', descricao: 'Freela', valor: 80_000, data: '2026-12-20' } });
  await p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Dentista', valor: 9_000, data: '2027-01-15' } });
  await p.certo('pagarFatura', { parametros: { id: cartao.id, ref: '2026-12' }, corpo: { valor: 10_000, contaId: p.contaId } });
  await p.certo('transferir', { corpo: { deContaId: p.contaId, paraContaId: outra.id, valor: 5_000, data: HOJE } });
  const { recorrencia } = await p.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 90_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, inicio: '2026-11-01' } });
  await p.certo('confirmarOcorrencia', { parametros: { id: recorrencia.id, ocorrencia: '2026-11' }, corpo: {} });
  await p.certo('mudarRecorrencia', { parametros: { id: recorrencia.id }, corpo: { valor: 95_000, aPartirDe: '2027-01-01' } });
  await p.certo('mudarOcorrencia', { parametros: { id: recorrencia.id, ocorrencia: '2027-02' }, corpo: { valor: 97_000 } });
  await p.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Netflix', valor: 4_490, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 }, cartaoId: cartao.id, inicio: '2026-12-01', assinatura: true } });
  await p.certo('criarRecorrencia', { corpo: { tipo: 'receita', descricao: 'Salário', valor: 350_000, frequencia: 'mensal', regra: { tipo: 'dia_util', ordem: 5 } } });
  const { reserva } = await p.certo('criarReserva', { corpo: { nome: 'Viagem', meta: 100_000, guardado: 7_000, contaId: outra.id } });
  await p.certo('moverReserva', { parametros: { id: reserva.id }, corpo: { tipo: 'guardar', valor: 1_500 } });
  const { emprestimo } = await p.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Tio', valor: 30_000, contaId: p.contaId, parcelas: 3, previsao: '2027-01-10' } });
  await p.certo('pagarEmprestimo', { parametros: { id: emprestimo.id }, corpo: { valor: 4_000, contaId: p.contaId } });
  await p.certo('mudarLimites', { corpo: { limites: [{ categoriaId: null, valor: 250_000 }, { categoriaId: p.cat('Lazer'), valor: 40_000 }] } });
  await p.certo('importar', {
    corpo: { id: randomUUID(), nomeDoArquivo: 'x.ofx', formato: 'ofx', destino: { contaId: outra.id }, linhas: [{ data: HOJE, descricao: 'Mercado', valor: 2_222, tipo: 'despesa', categoriaId: p.cat('Pets') }] },
  });
}

/** Tira os ids, que mudam de propósito, para comparar o resto. */
const semIds = (valor: unknown): unknown =>
  JSON.parse(JSON.stringify(valor, (chave, v: unknown) => (/^(?:id|.*Id|criad[ao]Em|chave)$/.test(chave) ? undefined : v)).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'id'));

async function telas(p: Gente) {
  const [inicio, planejamento, projecao, calendario, analises, cartoes, contas, recorrencias, reservas, emprestimos, lancamentos] = await Promise.all([
    p.certo('inicio'), p.certo('planejamento'), p.certo('projecao'), p.certo('calendario', { busca: { mes: '2027-01' } }), p.certo('analises'), p.certo('listarCartoes'),
    p.certo('listarContas'), p.certo('listarRecorrencias'), p.certo('listarReservas'), p.certo('listarEmprestimos'), p.certo('listarLancamentos', { busca: { limite: 100 } }),
  ]);
  return semIds({ inicio, planejamento, projecao, calendario, analises, cartoes, contas, recorrencias, reservas, emprestimos, lancamentos });
}

describe('baixar e restaurar', () => {
  it('numa conta nova, todas as telas ficam iguais, número por número', async () => {
    await encher(ana);
    const copia = await ana.certo('baixarDados');
    const texto = JSON.stringify(copia);
    expect(texto).not.toMatch(/senha|token|hash|usuario_id/);

    const nova = await api.gente('Ana');
    const r = await nova.certo('restaurarDados', { corpo: JSON.parse(texto) as CorpoDaRota<'restaurarDados'> });
    expect(r).toEqual({ lancamentos: copia['lancamentos'] && (copia['lancamentos'] as unknown[]).length, contas: 2, cartoes: 2, recorrencias: 3 });
    expect(await telas(nova)).toEqual(await telas(ana));

    // Mexer na restaurada não mexe na original.
    const [primeiro] = (await nova.certo('listarLancamentos')).itens;
    await nova.certo('apagarLancamento', { parametros: { id: primeiro?.id ?? '' } });
    expect((await ana.certo('listarLancamentos', { busca: { limite: 100 } })).itens).toHaveLength((copia['lancamentos'] as unknown[]).length);
  });

  it('só entra em conta vazia, e recusa arquivo estragado sem apagar nada', async () => {
    await encher(ana);
    const copia = JSON.parse(JSON.stringify(await ana.certo('baixarDados')));
    const erro = await ana.erro('restaurarDados', 409, 'conflito', { corpo: copia });
    expect(erro.mensagem).toContain('conta sem nada anotado');

    const nova = await api.gente();
    const estragar = async (mexer: (c: typeof copia) => void) => {
      const torta = structuredClone(copia);
      mexer(torta);
      return (await nova.pedir('restaurarDados', { corpo: torta })).status;
    };
    expect(await estragar((c) => (c.formato = 'outro'))).toBe(400);
    expect(await estragar((c) => (c.versao = 2))).toBe(400);
    expect(await estragar((c) => delete c.contas)).toBe(400);
    expect(await estragar((c) => (c.lancamentos[0].valor = 10.5))).toBe(400);
    expect(await estragar((c) => (c.lancamentos[0].valor = { $gt: 0 }))).toBe(400);
    expect(await estragar((c) => (c.lancamentos[0].conta_id = randomUUID()))).toBe(400);
    expect(await estragar((c) => (c.lancamentos[0].usuario_id = randomUUID()))).toBe(400);
    expect(await estragar((c) => c.contas.push(c.contas[0]))).toBe(400);
    // Dia que não existe, ou tão longe que as contas de mês a mês não acabariam mais.
    expect(await estragar((c) => (c.lancamentos[0].data = '2026-02-31'))).toBe(400);
    expect(await estragar((c) => (c.recorrencias[0].inicio = '0001-01-01'))).toBe(400);
    expect(await estragar((c) => (c.emprestimos[0].previsao = '9999-12-31'))).toBe(400);
    expect(await estragar((c) => (c.lancamentos.find((l: { fatura_ref: string | null }) => l.fatura_ref).fatura_ref = '9999-12'))).toBe(400);
    expect(await estragar((c) => (c.recorrencias[0].excecoes = [{ ocorrencia: '2026-99', pulada: true, valor: null, data: null }]))).toBe(400);
    // Cartão adicional do adicional e categoria dentro dela mesma: as telas andariam em círculo.
    expect(await estragar((c) => (c.cartoes[0].titular_id = c.cartoes[0]._id))).toBe(400);
    expect(await estragar((c) => (c.categorias[0].mae_id = c.categorias[0]._id))).toBe(400);
    expect((await nova.certo('listarContas')).contas).toHaveLength(1);
    expect((await nova.certo('listarCategorias')).categorias.length).toBeGreaterThan(20);
    await nova.certo('restaurarDados', { corpo: copia });
  });
});

describe('exportar', () => {
  it('CSV que o Excel brasileiro abre certo, com fórmula neutralizada', async () => {
    await encher(ana);
    const r = await ana.pedir('exportar', { busca: { de: '2026-12-01', ate: '2026-12-31' } });
    expect(r.cabecalhos['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.cabecalhos['content-disposition']).toBe('attachment; filename="gastos-2026-12-01-a-2026-12-31.csv"');
    const csv = r.corpo as string;
    expect(csv.startsWith('\ufeff')).toBe(true);
    const linhas = csv.slice(1).split('\r\n');
    expect(linhas[0]).toContain('Data;Descrição;Tipo');
    const gasto = linhas.find((l) => l.includes('SOMA')) ?? '';
    expect(gasto).toContain("'=SOMA(1;2)");
    expect(gasto).toContain('-123,45');
    expect(gasto).toMatch(/^02\/12\/2026;/);
    expect(csv).toContain('"aspas ""e""; ponto\ne vírgula"');
  });

  it('linhas para o XLSX vêm em centavos, e o período é conferido', async () => {
    await encher(ana);
    const r = await ana.certo('exportar', { busca: { formato: 'linhas' } });
    if (typeof r === 'string') throw new Error('era para ser JSON');
    expect(r.nomeDoArquivo).toMatch(/\.xlsx$/);
    const [cabecalho] = r.linhas;
    expect(cabecalho).toHaveLength(r.colunas.length);
    expect(r.linhas.flat()).toContain(-12_345);
    await ana.erro('exportar', 400, 'dados_invalidos', { busca: { de: '2026-12-31', ate: '2026-12-01' } });
  });
});

describe('planilha viva', () => {
  it('o link secreto mostra os lançamentos sem login e pode ser cortado', async () => {
    await encher(ana);
    expect((await ana.certo('estadoDaPlanilha')).link).toBeNull();
    const { url, formula } = await ana.certo('criarPlanilha');
    expect(formula).toBe(`=IMPORTDATA("${url}")`);
    const arquivo = url.split('/').at(-1) ?? '';
    const r = await api.visitante.pedir('lerPlanilha', { parametros: { arquivo } });
    expect(r.status).toBe(200);
    expect(r.cabecalhos['content-type']).toBe('text/csv; charset=utf-8');
    expect(r.corpo).toContain('2026-12-02,');
    expect(r.corpo).toContain('"-123,45"'); // vírgula decimal, como o Google Planilhas em português espera
    expect((await ana.certo('estadoDaPlanilha')).link).toMatchObject({ usadoEm: expect.any(String) });
    // O endereço secreto não fica no banco nem no log.
    const guardado = JSON.stringify(await api.app.banco.db.collection('links_planilha').find().toArray());
    expect(guardado + JSON.stringify(api.log)).not.toContain(arquivo.replace('.csv', ''));

    const { url: outra } = await ana.certo('criarPlanilha');
    await api.visitante.erro('lerPlanilha', 404, 'nao_encontrado', { parametros: { arquivo } });
    await ana.certo('apagarPlanilha');
    await api.visitante.erro('lerPlanilha', 404, 'nao_encontrado', { parametros: { arquivo: outra.split('/').at(-1) ?? '' } });
    await api.visitante.erro('lerPlanilha', 404, 'nao_encontrado', { parametros: { arquivo: 'qualquer.csv' } });
  });
});

describe('registro automático', () => {
  const celular = async (p: Gente) => {
    const { segredo, chave, url } = await p.certo('criarChave', { corpo: { nome: 'iPhone' } });
    const c = new Cliente(api.servidor);
    c.cabecalhos = { authorization: `Bearer ${segredo}` };
    return { c, segredo, chave, url };
  };

  it('anota a compra no cartão certo e responde curto', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    const { c, url } = await celular(ana);
    expect(url).toMatch(/\/api\/captura$/);
    const r = await c.certo('capturar', { corpo: { valor: 24.9, estabelecimento: 'DROGASIL 1234', cartao: 'Nubank Mastercard' } });
    expect(r).toMatchObject({ situacao: 'anotado', mensagem: 'Anotei R$ 24,90 em Drogasil (Nubank).' });
    const { lancamento } = await ana.certo('verLancamento', { parametros: { id: r.lancamentoId ?? '' } });
    expect(lancamento).toMatchObject({ valor: 2_490, cartaoId: cartao.id, origem: 'captura', categoriaId: ana.cat('Farmácia'), revisar: false, data: HOJE });
    expect((await ana.certo('listarChaves')).chaves[0]).toMatchObject({ nome: 'iPhone', usadaEm: expect.any(String) });
  });

  it('a mesma compra em até 3 minutos não duplica; depois disso é outra', async () => {
    const { c } = await celular(ana);
    const corpo = { valor: '12,50', estabelecimento: 'Padaria do Zé' };
    const juntas = await Promise.all([1, 2, 3].map(() => c.certo('capturar', { corpo })));
    expect(juntas.filter((r) => r.situacao === 'repetido')).toHaveLength(2);
    api.avancar(2 * 60_000);
    expect((await c.certo('capturar', { corpo: { texto: 'Compra aprovada de R$ 12,50 em PADARIA DO ZE' } })).situacao).toBe('repetido');
    api.avancar(2 * 60_000);
    expect((await c.certo('capturar', { corpo })).situacao).not.toBe('repetido');
    expect((await ana.certo('listarLancamentos')).itens).toHaveLength(2);
  });

  it('o que vier incerto fica para revisar, e aviso que não é compra é ignorado', async () => {
    const { c } = await celular(ana);
    const r = await c.certo('capturar', { corpo: { valor: 'R$ 1.234,56', estabelecimento: 'Zxcv Qwer' } });
    expect(r).toMatchObject({ situacao: 'revisar', mensagem: expect.stringContaining('Confira no app') });
    const { avisos } = await ana.certo('avisos');
    expect(avisos.map((a) => a.tipo)).toContain('revisar');
    const pendentes = (await ana.certo('listarLancamentos', { busca: { revisar: 'sim' } })).itens;
    expect(pendentes).toEqual([expect.objectContaining({ valor: 123_456, revisar: true })]);
    await ana.certo('mudarLancamento', { parametros: { id: pendentes[0]?.id ?? '' }, corpo: { revisar: false } });
    expect((await ana.certo('listarLancamentos', { busca: { revisar: 'sim' } })).itens).toEqual([]);

    expect((await c.certo('capturar', { corpo: { texto: 'Sua fatura fecha amanhã. Confira no app.' } })).situacao).toBe('ignorado');
    await c.erro('capturar', 400, 'dados_invalidos', { corpo: {} });
    await c.erro('capturar', 400, 'dados_invalidos', { corpo: { valor: 'abc', estabelecimento: 'X' } });
  });

  it('paga a conta fixa que estava em aberto, e não repete a que o app já anotou', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    await ana.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Netflix', valor: 4_490, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 26 }, cartaoId: cartao.id, inicio: '2026-12-01', assinatura: true } });
    const { recorrencia } = await ana.certo('criarRecorrencia', {
      corpo: { tipo: 'despesa', descricao: 'Academia', valor: 9_990, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 28 }, inicio: '2026-12-01', palavras: ['SMARTFIT'] },
    });
    const { c } = await celular(ana);
    expect((await c.certo('capturar', { corpo: { valor: 44.9, estabelecimento: 'NETFLIX.COM', cartao: 'Nubank' } })).situacao).toBe('repetido');
    const r = await c.certo('capturar', { corpo: { valor: 99.9, estabelecimento: 'SMARTFIT ESCOLA' } });
    expect((await ana.certo('verLancamento', { parametros: { id: r.lancamentoId ?? '' } })).lancamento).toMatchObject({ descricao: 'Academia', recorrencia: { id: recorrencia.id, ocorrencia: '2026-12' } });
  });

  it('aceita o aviso do banco como texto puro, com aspas e quebra de linha, e só nesta rota', async () => {
    const { segredo } = await celular(ana);
    const mandar = (url: string, payload: string) => api.servidor.inject({ method: 'POST', url, headers: { 'x-chave': segredo, 'content-type': 'text/plain; charset=utf-8' }, payload });
    const r = await mandar('/api/captura', 'Compra aprovada\nCompra de R$ 18,40 em "PADARIA DO ZE"');
    expect(r.statusCode).toBe(200);
    expect((await ana.certo('listarLancamentos')).itens).toEqual([expect.objectContaining({ valor: 1_840, origem: 'captura' })]);
    expect((await mandar('/api/captura', '')).statusCode).toBe(400);
    expect((await mandar('/api/auth/entrar', 'oi')).statusCode).toBe(415);
  });

  it('testar não grava, e chave apagada ou inventada não entra', async () => {
    const { c, segredo, chave } = await celular(ana);
    const teste = await ana.certo('testarCaptura', { corpo: { texto: 'Compra de R$ 30,00 APROVADA em UBER TRIP' } });
    expect(teste).toMatchObject({ mensagem: expect.stringContaining('Eu anotaria R$ 30,00'), entendido: { valor: 3_000, categoriaId: ana.cat('Carro por aplicativo') } });
    expect((await ana.certo('listarLancamentos')).itens).toEqual([]);

    // A chave serve só para anotar: não abre o resto da conta.
    await new Cliente(api.servidor, segredo).erro('inicio', 401, 'nao_entrou');
    await ana.certo('apagarChave', { parametros: { id: chave.id } });
    await c.erro('capturar', 401, 'nao_entrou', { corpo: { valor: 1 } });
    c.cabecalhos = { 'x-chave': `cap_${'a'.repeat(43)}` };
    await c.erro('capturar', 401, 'nao_entrou', { corpo: { valor: 1 } });
    await api.visitante.erro('capturar', 401, 'nao_entrou', { corpo: { valor: 1 } });
  });
});

describe('primeiros passos', () => {
  it('grava tudo de uma vez, e só uma vez', async () => {
    const corpo: CorpoDaRota<'primeirosPassos'> = {
      conta: { nome: 'Nubank', instituicao: 'nubank', saldo: 100_000 },
      recorrencias: [
        { tipo: 'receita', descricao: 'Salário', valor: 300_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 8 } },
        { tipo: 'despesa', descricao: 'Aluguel', valor: 80_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 } },
      ],
      cartao: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27, limite: 200_000, faturasEmAndamento: [{ valor: 5_500 }] },
      limiteMensal: 250_000,
    };
    const respostas = await Promise.all([1, 2].map(() => ana.pedir('primeirosPassos', { corpo })));
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409]);
    const i = await ana.certo('inicio');
    expect(i).toMatchObject({ saldo: { total: 100_000 }, limite: { limite: 250_000 }, passos: { renda: true, contasFixas: true, cartao: true, limite: true } });
    // O exemplo da especificação, agora com uma fatura de R$ 55,00 no dia 27/01, fora do horizonte.
    expect(i.porDia).toMatchObject({ porDia: 1_818, provisorio: false });
    expect(i.contas[0]).toMatchObject({ nome: 'Nubank', instituicao: 'nubank' });
    expect((await ana.certo('listarRecorrencias')).recorrencias).toHaveLength(2);
    expect((await ana.certo('eu')).pessoa.primeirosPassosFeitos).toBe(true);
  });

  it('pular também conta como feito', async () => {
    const { pessoa } = await ana.certo('primeirosPassos', { corpo: {} });
    expect(pessoa.primeirosPassosFeitos).toBe(true);
  });
});
