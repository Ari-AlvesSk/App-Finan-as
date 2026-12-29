import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { CorpoDaRota } from '../../src/contrato/index.ts';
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
  // Saldo informado há meses: tudo o que for pago mexe nele.
  await ana.certo('mudarConta', { parametros: { id: ana.contaId }, corpo: { saldoInicial: 1_000_000, saldoInicialData: '2026-01-01' } });
});

type Nova = CorpoDaRota<'criarRecorrencia'>;
const criar = async (extra: Partial<Nova> = {}) =>
  (await ana.certo('criarRecorrencia', { corpo: { tipo: 'despesa', descricao: 'Aluguel', valor: 120_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 10 }, ...extra } as Nova })).recorrencia;
const ver = async (id: string) => ana.certo('verRecorrencia', { parametros: { id } });
const saldo = async () => (await ana.certo('listarContas')).saldo.total;
const lista = async (busca: object = {}) => (await ana.certo('listarLancamentos', { busca })).itens;

describe('ocorrências são calculadas, não gravadas', () => {
  it('mostra a próxima, as atrasadas e quanto pesa por mês e por ano', async () => {
    const nova = await criar();
    expect(nova).toMatchObject({ resumo: 'todo dia 10', porMes: 120_000, porAno: 1_440_000, atrasadas: 0, encerrada: false });
    expect(nova.proxima).toMatchObject({ ocorrencia: '2027-01', data: '2027-01-10', valor: 120_000, atrasada: false });
    expect(await lista()).toEqual([]);

    const antiga = await criar({ descricao: 'Condomínio', inicio: '2026-11-01' });
    expect(antiga.atrasadas).toBe(2);
    const { emAberto } = await ver(antiga.id);
    expect(emAberto.slice(0, 3).map((o) => [o.ocorrencia, o.data, o.atrasada])).toEqual([['2026-11', '2026-11-10', true], ['2026-12', '2026-12-10', true], ['2027-01', '2027-01-10', false]]);
    expect(await saldo()).toBe(1_000_000);
  });

  it('totais por mês e por ano, com assinaturas à parte', async () => {
    await criar();
    await criar({ descricao: 'Netflix', valor: 4_490, assinatura: true });
    await criar({ descricao: 'Anuidade', valor: 12_000, frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 3 } });
    await criar({ tipo: 'receita', descricao: 'Salário', valor: 350_000, regra: { tipo: 'dia_util', ordem: 5 } });
    const { totais } = await ana.certo('listarRecorrencias');
    expect(totais).toEqual({
      despesas: { quantidade: 3, porMes: 120_000 + 4_490 + 1_000, porAno: 1_440_000 + 53_880 + 12_000 },
      assinaturas: { quantidade: 1, porMes: 4_490, porAno: 53_880 },
      receitas: { quantidade: 1, porMes: 350_000, porAno: 4_200_000 },
    });
  });

  it('salário no 5º dia útil segue a tabela, com e sem sábado', async () => {
    const datas = async (contarSabado: boolean) => {
      const r = await criar({ tipo: 'receita', descricao: 'Salário', valor: 300_000, regra: { tipo: 'dia_util', ordem: 5, contarSabado }, inicio: '2026-11-01' });
      return (await ver(r.id)).emAberto.filter((o) => ['2026-11', '2026-12', '2027-01', '2027-05'].includes(o.ocorrencia)).map((o) => o.data);
    };
    expect((await datas(true)).slice(0, 3)).toEqual(['2026-11-06', '2026-12-04', '2027-01-07']);
    expect((await datas(false)).slice(0, 3)).toEqual(['2026-11-09', '2026-12-07', '2027-01-08']);
  });

  it('semanal e quinzenal contam de data em data', async () => {
    const semanal = await criar({ descricao: 'Faxina', valor: 15_000, frequencia: 'semanal', regra: null, inicio: '2026-12-22' });
    const { emAberto } = await ver(semanal.id);
    expect(emAberto.slice(0, 3).map((o) => o.ocorrencia)).toEqual(['2026-12-22', '2026-12-29', '2027-01-05']);
    const quinzenal = await criar({ descricao: 'Jardineiro', valor: 15_000, frequencia: 'quinzenal', regra: null, inicio: '2026-12-22' });
    expect((await ver(quinzenal.id)).emAberto.slice(0, 2).map((o) => o.ocorrencia)).toEqual(['2026-12-22', '2027-01-05']);
  });
});

describe('confirmar', () => {
  it('cinco toques ao mesmo tempo viram um pagamento só', async () => {
    const r = await criar({ inicio: '2026-12-01' });
    const parametros = { id: r.id, ocorrencia: '2026-12' };
    const respostas = await Promise.all([1, 2, 3, 4, 5].map(() => ana.certo('confirmarOcorrencia', { parametros, corpo: {} })));
    expect(respostas.filter((x) => !x.repetido)).toHaveLength(1);
    expect(new Set(respostas.map((x) => x.lancamento.id)).size).toBe(1);
    expect(respostas[0]?.lancamento).toMatchObject({ valor: 120_000, data: '2026-12-10', situacao: 'pago', origem: 'recorrencia', recorrencia: { id: r.id, ocorrencia: '2026-12' } });
    expect(await saldo()).toBe(880_000);
    expect(await lista()).toHaveLength(1);
    expect((await ver(r.id)).recorrencia.atrasadas).toBe(0);
  });

  it('pagar antes da data usa a data de hoje, e o mês não aparece mais como previsto', async () => {
    const r = await criar();
    const { lancamento } = await ana.certo('confirmarOcorrencia', { parametros: { id: r.id, ocorrencia: '2027-01' }, corpo: { valor: 121_500 } });
    expect(lancamento).toMatchObject({ data: '2026-12-28', valor: 121_500 });
    expect((await ver(r.id)).recorrencia.proxima?.ocorrencia).toBe('2027-02');
  });

  it('apagar o pagamento faz a cobrança voltar, e desfazer traz o pagamento', async () => {
    const r = await criar({ inicio: '2026-12-01' });
    const parametros = { id: r.id, ocorrencia: '2026-12' };
    const { lancamento } = await ana.certo('confirmarOcorrencia', { parametros, corpo: {} });
    const { desfazerId } = await ana.certo('apagarLancamento', { parametros: { id: lancamento.id } });
    expect((await ver(r.id)).recorrencia.atrasadas).toBe(1);
    await ana.certo('desfazerLancamentos', { corpo: { desfazerId: desfazerId ?? '' } });
    expect((await ver(r.id)).recorrencia.atrasadas).toBe(0);
    expect((await ana.certo('confirmarOcorrencia', { parametros, corpo: {} })).repetido).toBe(true);
  });

  it('conta que varia pede o valor e aprende o último', async () => {
    const luz = await criar({ descricao: 'Luz', valor: null, valorVariavel: true, inicio: '2026-11-01' });
    const erro = await ana.erro('confirmarOcorrencia', 400, 'dados_invalidos', { parametros: { id: luz.id, ocorrencia: '2026-11' }, corpo: {} });
    expect(erro.campos).toHaveProperty('valor');
    await ana.certo('confirmarOcorrencia', { parametros: { id: luz.id, ocorrencia: '2026-11' }, corpo: { valor: 18_750 } });
    const { recorrencia, emAberto } = await ver(luz.id);
    expect(recorrencia.valor).toBe(18_750);
    expect(emAberto[0]).toMatchObject({ ocorrencia: '2026-12', valor: 18_750, estimado: true });
  });

  it('não confirma cobrança que não existe', async () => {
    const r = await criar();
    await ana.erro('confirmarOcorrencia', 404, 'nao_encontrado', { parametros: { id: r.id, ocorrencia: '2026-05' }, corpo: {} });
    await ana.erro('confirmarOcorrencia', 404, 'nao_encontrado', { parametros: { id: r.id, ocorrencia: '2026-12-10' }, corpo: {} });
    await ana.erro('confirmarOcorrencia', 404, 'nao_encontrado', { parametros: { id: r.id, ocorrencia: 'xx' }, corpo: {} });
  });
});

describe('mudar', () => {
  it('pular e trazer de volta um mês', async () => {
    const r = await criar({ inicio: '2026-12-01' });
    const parametros = { id: r.id, ocorrencia: '2026-12' };
    expect((await ana.certo('pularOcorrencia', { parametros })).recorrencia.atrasadas).toBe(0);
    expect((await ver(r.id)).puladas.map((o) => o.ocorrencia)).toEqual(['2026-12']);
    await ana.erro('confirmarOcorrencia', 409, 'conflito', { parametros, corpo: {} });
    expect((await ana.certo('voltarOcorrencia', { parametros })).recorrencia.atrasadas).toBe(1);
  });

  it('mudar só um mês', async () => {
    const r = await criar();
    await ana.certo('mudarOcorrencia', { parametros: { id: r.id, ocorrencia: '2027-01' }, corpo: { valor: 99_000, data: '2027-01-15' } });
    const { emAberto } = await ver(r.id);
    expect(emAberto.slice(0, 2).map((o) => [o.data, o.valor])).toEqual([['2027-01-15', 99_000], ['2027-02-10', 120_000]]);
    await ana.erro('mudarOcorrencia', 400, 'dados_invalidos', { parametros: { id: r.id, ocorrencia: '2027-01' }, corpo: { data: '2027-05-15' } });
  });

  it('mudar deste mês em diante deixa os anteriores como eram', async () => {
    const r = await criar({ inicio: '2026-11-01' });
    await ana.certo('confirmarOcorrencia', { parametros: { id: r.id, ocorrencia: '2026-11' }, corpo: {} });
    await ana.certo('mudarRecorrencia', { parametros: { id: r.id }, corpo: { valor: 132_000, regra: { tipo: 'dia_do_mes', dia: 5 }, aPartirDe: '2027-01-05' } });
    const { emAberto, confirmadas } = await ver(r.id);
    expect(emAberto.slice(0, 3).map((o) => [o.data, o.valor])).toEqual([['2026-12-10', 120_000], ['2027-01-05', 132_000], ['2027-02-05', 132_000]]);
    expect(confirmadas.map((l) => l.valor)).toEqual([120_000]);
  });

  const datas = async (id: string, quantas = 4) => (await ver(id)).emAberto.slice(0, quantas).map((o) => [o.data, o.valor]);
  const mudar = async (id: string, corpo: CorpoDaRota<'mudarRecorrencia'>) => (await ana.certo('mudarRecorrencia', { parametros: { id }, corpo })).recorrencia;

  it('mudar o valor não tira a conta do compasso', async () => {
    // IPVA de janeiro, mudado em dezembro, continua em janeiro.
    const ipva = await criar({ frequencia: 'anual', inicio: '2026-01-15', regra: { tipo: 'dia_do_mes', dia: 15 } });
    expect(await mudar(ipva.id, { valor: 150_000, aPartirDe: '2026-12-28' })).toMatchObject({ resumo: 'todo ano, em 15/01' });
    expect(await datas(ipva.id, 3)).toEqual([['2026-01-15', 120_000], ['2027-01-15', 150_000], ['2028-01-15', 150_000]]);

    const trimestral = await criar({ frequencia: 'meses', intervaloMeses: 3, inicio: '2026-07-10' });
    await mudar(trimestral.id, { valor: 150_000, aPartirDe: '2026-12-28' });
    expect(await datas(trimestral.id)).toEqual([['2026-07-10', 120_000], ['2026-10-10', 120_000], ['2027-01-10', 150_000], ['2027-04-10', 150_000]]);

    // Toda segunda, mudada numa quarta, continua na segunda.
    const semanal = await criar({ frequencia: 'semanal', regra: null, inicio: '2026-12-21' });
    await mudar(semanal.id, { valor: 5_000, aPartirDe: '2026-12-30' });
    expect(await datas(semanal.id)).toEqual([['2026-12-21', 120_000], ['2026-12-28', 120_000], ['2027-01-04', 5_000], ['2027-01-11', 5_000]]);

    // A que ainda não começou não começa antes por causa da mudança.
    const futura = await criar({ frequencia: 'quinzenal', regra: null, inicio: '2027-01-11' });
    await mudar(futura.id, { valor: 5_000, aPartirDe: '2026-12-28' });
    expect(await datas(futura.id, 2)).toEqual([['2027-01-11', 5_000], ['2027-01-25', 5_000]]);
  });

  it('trocar só o dia não pula nem adianta o mês', async () => {
    const mensal = await criar({ inicio: '2026-12-10' });
    await mudar(mensal.id, { regra: { tipo: 'dia_do_mes', dia: 5 } });
    expect(await datas(mensal.id, 2)).toEqual([['2026-12-05', 120_000], ['2027-01-05', 120_000]]);

    const anual = await criar({ frequencia: 'anual', regra: { tipo: 'dia_do_mes', dia: 15 } });
    expect(anual.proxima?.data).toBe('2027-01-15');
    expect((await mudar(anual.id, { regra: { tipo: 'dia_do_mes', dia: 30 } })).proxima?.data).toBe('2027-01-30');

    const criadaHoje = await criar();
    await mudar(criadaHoje.id, { regra: { tipo: 'dia_do_mes', dia: 30 }, aPartirDe: '2027-01-10' });
    expect(await datas(criadaHoje.id, 1)).toEqual([['2027-01-30', 120_000]]);
  });

  it('dizer quando cai a próxima troca o dia da semana ou o mês, e guarda o que atrasou', async () => {
    const semanal = await criar({ frequencia: 'semanal', regra: null, inicio: '2026-12-21' });
    expect(await mudar(semanal.id, { proximaEm: '2026-12-30' })).toMatchObject({ resumo: 'toda semana, na quarta-feira', atrasadas: 1 });
    expect((await datas(semanal.id, 3)).map(([data]) => data)).toEqual(['2026-12-21', '2026-12-30', '2027-01-06']);

    const ipva = await criar({ frequencia: 'anual', inicio: '2026-12-28', regra: { tipo: 'dia_do_mes', dia: 15 } });
    expect(await mudar(ipva.id, { proximaEm: '2027-02-20', valor: 90_000 })).toMatchObject({ resumo: 'todo ano, em 20/02', proxima: { data: '2027-02-20', valor: 90_000 }, atrasadas: 0 });

    // No mesmo mês, a cobrança só muda de dia: não vira uma segunda.
    const mensal = await criar({ inicio: '2026-12-01' });
    await mudar(mensal.id, { proximaEm: '2026-12-30' });
    expect((await datas(mensal.id, 2)).map(([data]) => data)).toEqual(['2026-12-30', '2027-01-30']);

    const erro = await ana.erro('mudarRecorrencia', 400, 'dados_invalidos', { parametros: { id: mensal.id }, corpo: { proximaEm: '2027-01-10', aPartirDe: '2027-01-10' } });
    expect(Object.keys(erro.campos ?? {})).toEqual(['proximaEm']);
  });

  it('trocar de mensal para semanal não inventa atrasos', async () => {
    const r = await criar({ inicio: '2026-11-01' });
    for (const ocorrencia of ['2026-11', '2026-12']) await ana.certo('confirmarOcorrencia', { parametros: { id: r.id, ocorrencia }, corpo: {} });
    const { recorrencia } = await ana.certo('mudarRecorrencia', { parametros: { id: r.id }, corpo: { frequencia: 'semanal', valor: 30_000 } });
    expect(recorrencia).toMatchObject({ frequencia: 'semanal', atrasadas: 0, proxima: { data: '2026-12-28' } });
  });

  it('encerrar para de cobrar e apagar some da lista; o que foi pago fica', async () => {
    const r = await criar({ inicio: '2026-12-01' });
    await ana.certo('confirmarOcorrencia', { parametros: { id: r.id, ocorrencia: '2026-12' }, corpo: {} });
    await ana.certo('apagarRecorrencia', { parametros: { id: r.id }, busca: { modo: 'encerrar' } });
    const { recorrencias } = await ana.certo('listarRecorrencias');
    expect(recorrencias).toEqual([expect.objectContaining({ id: r.id, encerrada: true, proxima: null })]);
    await ana.certo('apagarRecorrencia', { parametros: { id: r.id } });
    expect((await ana.certo('listarRecorrencias')).recorrencias).toEqual([]);
    expect(await lista()).toHaveLength(1);
    expect(await saldo()).toBe(880_000);
  });

  it('confere os campos: valor, conta e cartão, começo e fim', async () => {
    const base = { tipo: 'despesa', descricao: 'X', frequencia: 'mensal' };
    const campos = async (corpo: object) => Object.keys((await ana.erro('criarRecorrencia', 400, 'dados_invalidos', { corpo: { ...base, ...corpo } })).campos ?? {});
    expect(await campos({})).toEqual(['valor']);
    expect(await campos({ valor: 100, contaId: ana.contaId, cartaoId: ana.contaId })).toEqual(['cartaoId']);
    expect(await campos({ valor: 100, frequencia: 'meses' })).toEqual(['intervaloMeses']);
    expect(await campos({ valor: 100, inicio: '2027-01-10', fim: '2027-01-01' })).toEqual(['fim']);
    expect(await campos({ valor: 100, inicio: '2024-01-10' })).toEqual(['inicio']);
    expect(await campos({ valor: 100, regra: { tipo: 'dia_do_mes', dia: 40 } })).toEqual(['regra.dia']);
  });
});

describe('lança sozinha quando a data chega', () => {
  it('conta fixa no cartão vira compra na primeira leitura do dia, uma vez só', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    const r = await criar({ descricao: 'Netflix', valor: 4_490, cartaoId: cartao.id, assinatura: true, inicio: '2026-12-01' });
    expect((await lista()).map((l) => [l.descricao, l.data, l.faturaRef, l.origem])).toEqual([['Netflix', '2026-12-10', '2026-12', 'recorrencia']]);

    api.em('2027-01-10T15:00:00Z');
    await Promise.all([1, 2, 3, 4].map((i) => (i % 2 ? ana.certo('inicio') : ana.certo('listarCartoes'))));
    expect((await lista({ cartaoId: cartao.id })).map((l) => l.data)).toEqual(['2027-01-10', '2026-12-10']);
    expect((await ver(r.id)).recorrencia.proxima?.data).toBe('2027-02-10');
  });

  it('a marcada como automática entra como paga; a manual espera a pessoa', async () => {
    await criar({ descricao: 'Internet', valor: 9_990, automatica: true });
    await criar({ descricao: 'Condomínio', valor: 50_000 });
    api.em('2027-01-10T15:00:00Z');
    const i = await ana.certo('inicio');
    expect(i.saldo.total).toBe(1_000_000 - 9_990);
    expect(i.gastos).toMatchObject({ pago: 9_990, aPagar: 50_000, previsto: 50_000 });
    expect((await lista({ mes: '2027-01' })).map((l) => l.descricao)).toEqual(['Internet']);
  });

  it('apagar a que entrou sozinha não a faz voltar no dia seguinte', async () => {
    const r = await criar({ descricao: 'Internet', valor: 9_990, automatica: true, inicio: '2026-12-01' });
    const [lancada] = await lista();
    const { desfazerId } = await ana.certo('apagarLancamento', { parametros: { id: lancada?.id ?? '' } });
    api.avancar(24 * 3_600_000 - 1_000);
    await ana.certo('inicio');
    expect(await lista()).toEqual([]);
    expect((await ver(r.id)).puladas.map((o) => o.ocorrencia)).toEqual(['2026-12']);
    await ana.certo('desfazerLancamentos', { corpo: { desfazerId: desfazerId ?? '' } });
    expect(await lista()).toHaveLength(1);
    expect((await ver(r.id)).puladas).toEqual([]);
  });

  it('a do cartão, paga desta vez pela conta e depois apagada, também não volta', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    const r = await criar({ descricao: 'Netflix', valor: 4_490, cartaoId: cartao.id, inicio: '2026-12-01' });
    const parametros = { id: (await lista())[0]?.id ?? '' };
    await ana.certo('mudarLancamento', { parametros, corpo: { contaId: ana.contaId } });
    await ana.certo('apagarLancamento', { parametros });
    api.em('2026-12-29T15:00:00Z');
    expect(await lista()).toEqual([]);
    expect((await ver(r.id)).puladas.map((o) => o.ocorrencia)).toEqual(['2026-12']);
  });

  it('a manual, paga desta vez no cartão e depois apagada, volta a ficar em aberto', async () => {
    const { cartao } = await ana.certo('criarCartao', { corpo: { nome: 'Nubank', diaFechamento: 20, diaVencimento: 27 } });
    const r = await criar({ inicio: '2026-12-01' });
    const { lancamento } = await ana.certo('confirmarOcorrencia', { parametros: { id: r.id, ocorrencia: '2026-12' }, corpo: { cartaoId: cartao.id } });
    await ana.certo('apagarLancamento', { parametros: { id: lancamento.id } });
    expect(await ver(r.id)).toMatchObject({ recorrencia: { atrasadas: 1 }, puladas: [] });
  });

  it('marcar como automática lança na hora o que já venceu', async () => {
    const r = await criar({ inicio: '2026-11-01' });
    await ana.certo('mudarRecorrencia', { parametros: { id: r.id }, corpo: { automatica: true } });
    expect((await lista()).map((l) => l.data)).toEqual(['2026-12-10', '2026-11-10']);
  });
});

describe('na lista e nos avisos', () => {
  it('as previstas do mês aparecem na primeira página e respeitam o filtro', async () => {
    await criar({ inicio: '2026-12-01', categoriaId: ana.cat('Aluguel ou prestação') });
    await criar({ tipo: 'receita', descricao: 'Salário', valor: 350_000, regra: { tipo: 'dia_do_mes', dia: 30 } });
    const previstas = async (busca: object) => (await ana.certo('listarLancamentos', { busca })).previstas.map((p) => [p.descricao, p.data, p.atrasada]);
    expect(await previstas({ mes: '2026-12' })).toEqual([['Aluguel', '2026-12-10', true], ['Salário', '2026-12-30', false]]);
    expect(await previstas({ mes: '2026-12', tipo: 'receita' })).toEqual([['Salário', '2026-12-30', false]]);
    expect(await previstas({ mes: '2026-12', categoriaId: ana.cat('Casa') })).toEqual([['Aluguel', '2026-12-10', true]]);
    expect(await previstas({ mes: '2026-12', situacao: 'pago' })).toEqual([]);
  });

  it('avisa conta atrasada, conta chegando, renda que não caiu e conta sem valor', async () => {
    await criar({ inicio: '2026-12-01' });
    await criar({ descricao: 'Internet', valor: 9_990, regra: { tipo: 'dia_do_mes', dia: 30 } });
    await criar({ descricao: 'Água', valor: null, valorVariavel: true, regra: { tipo: 'dia_do_mes', dia: 29 } });
    await criar({ tipo: 'receita', descricao: 'Salário', valor: 350_000, regra: { tipo: 'dia_do_mes', dia: 20 }, inicio: '2026-12-01' });
    const { avisos } = await ana.certo('avisos');
    expect(avisos.map((a) => a.tipo)).toEqual(expect.arrayContaining(['conta_atrasada', 'conta_vencendo', 'renda_a_confirmar', 'conta_sem_valor']));
    const atrasada = avisos.find((a) => a.tipo === 'conta_atrasada');
    expect(atrasada).toMatchObject({ valor: 120_000, data: '2026-12-10', origem: { tipo: 'recorrencia', detalhe: '2026-12' } });
    expect(`${atrasada?.titulo} ${atrasada?.texto}`).toContain('Aluguel');

    // Conta esquecida há muito tempo diz de que ano é.
    await ana.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'IPVA', valor: 90_000, data: '2026-02-10', pago: false } });
    expect((await ana.certo('avisos')).avisos.find((a) => a.titulo.startsWith('IPVA'))?.texto).toContain('10/02/2026');
  });
});
