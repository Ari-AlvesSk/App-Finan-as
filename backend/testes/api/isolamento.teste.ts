import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import * as z from 'zod';
import { type DefinicaoDeRota, type NomeDaRota, rotas } from '../../src/contrato/index.ts';
import { type Api, Cliente, type Gente, SENHA, abrirApi } from '../apoio/api.ts';

/**
 * Para cada rota que recebe um id, no caminho, na busca ou no corpo: Bia tenta usar o que é da Ana.
 * Os campos de id saem do próprio contrato, então rota nova sem teste aqui faz o teste falhar.
 */

let api: Api;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());

const HOJE = '2026-12-28';
type Entrada = { parametros?: Record<string, string>; busca?: Record<string, string>; corpo?: unknown };

/** Um de cada coisa que tem id. `marca` aparece em todos os textos da pessoa. */
async function montar(nome: string, marca: string) {
  const p = await api.gente(nome);
  const { conta } = await p.certo('criarConta', { corpo: { nome: `Conta ${marca}`, tipo: 'corrente', saldoInicial: 100_000 } });
  const { conta: outraConta } = await p.certo('criarConta', { corpo: { nome: `Poupança ${marca}`, tipo: 'poupanca', saldoInicial: 50_000 } });
  const { cartao } = await p.certo('criarCartao', { corpo: { nome: `Cartão ${marca}`, diaFechamento: 20, diaVencimento: 27, limite: 1_000_000 } });
  const { cartao: outroCartao } = await p.certo('criarCartao', { corpo: { nome: `Outro ${marca}`, diaFechamento: 10, diaVencimento: 17 } });
  const { categoria } = await p.certo('criarCategoria', { corpo: { nome: `Cat ${marca}`, tipo: 'despesa', icone: 'star', cor: 'azul' } });
  const { categoria: outraCategoria } = await p.certo('criarCategoria', { corpo: { nome: `Cat2 ${marca}`, tipo: 'despesa', icone: 'star', cor: 'azul' } });
  const gasto = { tipo: 'despesa' as const, valor: 1_000, data: HOJE, categoriaId: categoria.id };
  const { lancamentos: [lancamento] } = await p.certo('criarLancamento', { corpo: { ...gasto, descricao: `Loja ${marca}`, contaId: conta.id } });
  await p.certo('criarLancamento', { corpo: { ...gasto, descricao: `No cartão ${marca}`, data: '2026-12-10', cartaoId: cartao.id } });
  const { lancamentos: [apagado] } = await p.certo('criarLancamento', { corpo: { ...gasto, descricao: `Apagado ${marca}`, contaId: conta.id } });
  const { desfazerId } = await p.certo('apagarLancamento', { parametros: { id: apagado?.id ?? '' } });
  await p.certo('mudarLancamento', { parametros: { id: lancamento?.id ?? '' }, corpo: { categoriaId: outraCategoria.id } });
  const { regras: [regra] } = await p.certo('listarRegras');
  const { lancamento: transferencia } = await p.certo('transferir', { corpo: { deContaId: conta.id, paraContaId: outraConta.id, valor: 200, data: HOJE } });
  const { recorrencia } = await p.certo('criarRecorrencia', {
    corpo: { tipo: 'despesa', descricao: `Fixa ${marca}`, valor: 9_000, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 }, inicio: '2026-11-01', contaId: conta.id },
  });
  const { reserva } = await p.certo('criarReserva', { corpo: { nome: `Reserva ${marca}`, guardado: 500, contaId: conta.id } });
  const { movimento } = await p.certo('moverReserva', { parametros: { id: reserva.id }, corpo: { tipo: 'guardar', valor: 700 } });
  const { emprestimo } = await p.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: `Tio ${marca}`, valor: 5_000, contaId: conta.id } });
  const { importacao } = await p.certo('importar', {
    corpo: { id: randomUUID(), nomeDoArquivo: `${marca}.csv`, formato: 'csv', destino: { contaId: conta.id }, linhas: [{ data: HOJE, descricao: `Linha ${marca}`, valor: 300, tipo: 'despesa' }] },
  });
  await p.certo('mudarLimites', { corpo: { limites: [{ categoriaId: categoria.id, valor: 77_700 }] } });
  const { chave } = await p.certo('criarChave', { corpo: { nome: `Celular ${marca}` } });
  await new Cliente(api.servidor).certo('entrar', { corpo: { email: p.email, senha: SENHA } });
  const sessao = (await p.certo('listarSessoes')).sessoes.find((s) => !s.atual);
  const { mensagens: [mensagem, resposta] } = await p.certo('enviarMensagem', { corpo: { texto: `gastei 50 na ${marca}` } });
  return {
    p,
    ids: {
      conta: conta.id, outraConta: outraConta.id, cartao: cartao.id, outroCartao: outroCartao.id, categoria: categoria.id, outraCategoria: outraCategoria.id,
      lancamento: lancamento?.id ?? '', transferencia: transferencia.id, regra: regra?.id ?? '', recorrencia: recorrencia.id, reserva: reserva.id, movimento: movimento.id, emprestimo: emprestimo.id,
      importacao: importacao.id, chave: chave.id, sessao: sessao?.id ?? '', mensagem: mensagem?.id ?? '', proposta: resposta?.propostas[0]?.id ?? '', desfazer: desfazerId ?? '',
    },
  };
}
type Tudo = Awaited<ReturnType<typeof montar>>['ids'];
type Especie = keyof Tudo;

/** Fotografia do que a pessoa tem, inclusive o que não vai na cópia de segurança. */
async function foto(p: Gente): Promise<string> {
  const { geradoEm: _, ...dados } = await p.certo('baixarDados');
  const resto = await Promise.all([p.certo('eu'), p.certo('conversa'), p.certo('listarChaves'), p.certo('listarSessoes'), p.certo('listarRegras'), p.certo('estadoDaPlanilha')]);
  return JSON.stringify([dados, resto]);
}

// ---------------------------------------------------------------------------
// Pedidos que dão certo com o que é da própria Bia
// ---------------------------------------------------------------------------

interface Receita {
  rota: NomeDaRota;
  pedido: (b: Tudo, novo: string) => Entrada;
  /** De que tipo é o id novo que o aparelho escolhe em `corpo.id`. */
  novo?: Especie;
  /** Busca com id de outra pessoa pode responder 200, desde que venha vazia. */
  vazia?: boolean;
}
const gasto = { tipo: 'despesa', descricao: 'Teste', valor: 100, data: HOJE };
const fixa = { tipo: 'despesa', descricao: 'Fixa nova', valor: 100, frequencia: 'mensal', regra: { tipo: 'dia_do_mes', dia: 5 } };
const cartaoNovo = { nome: 'Novo', diaFechamento: 1, diaVencimento: 8 };
const linha = { data: HOJE, descricao: 'Linha', valor: 100, tipo: 'despesa' };
const arquivo = { nomeDoArquivo: 'x.csv', formato: 'csv' };
const proposto = { tipo: 'lancamento', natureza: 'despesa', estorno: false, descricao: 'Teste', valor: 100, data: HOJE, pago: true, contaId: null, cartaoId: null, categoriaId: null, parcelas: null, contaFixa: null };

const RECEITAS: Receita[] = [
  { rota: 'encerrarSessao', pedido: (b) => ({ parametros: { id: b.sessao } }) },
  { rota: 'mudarPerfil', pedido: (b) => ({ corpo: { contaPadraoId: b.conta } }) },
  { rota: 'primeirosPassos', novo: 'recorrencia', pedido: (b, id) => ({ corpo: { recorrencias: [{ ...fixa, id, contaId: b.conta, categoriaId: b.categoria }, { ...fixa, cartaoId: b.cartao }], cartao: { ...cartaoNovo, contaPagamentoId: b.conta } } }) },
  { rota: 'primeirosPassos', novo: 'cartao', pedido: (b, id) => ({ corpo: { cartao: { id, nome: 'Adicional', titularId: b.cartao } } }) },
  { rota: 'criarConta', novo: 'conta', pedido: (_, id) => ({ corpo: { id, nome: 'Nova', tipo: 'corrente' } }) },
  { rota: 'mudarConta', pedido: (b) => ({ parametros: { id: b.conta }, corpo: { nome: 'Mudei' } }) },
  { rota: 'apagarConta', pedido: (b) => ({ parametros: { id: b.conta }, busca: { moverPara: b.outraConta } }) },
  { rota: 'ajustarSaldo', novo: 'lancamento', pedido: (b, id) => ({ parametros: { id: b.conta }, corpo: { id, saldo: 1 } }) },
  { rota: 'extratoDaConta', pedido: (b) => ({ parametros: { id: b.conta } }) },
  { rota: 'transferir', novo: 'lancamento', pedido: (b, id) => ({ corpo: { id, deContaId: b.conta, paraContaId: b.outraConta, valor: 100, data: HOJE } }) },
  { rota: 'criarCartao', novo: 'cartao', pedido: (b, id) => ({ corpo: { ...cartaoNovo, id, contaPagamentoId: b.conta } }) },
  { rota: 'criarCartao', pedido: (b) => ({ corpo: { nome: 'Adicional', titularId: b.cartao } }) },
  { rota: 'mudarCartao', pedido: (b) => ({ parametros: { id: b.cartao }, corpo: { nome: 'Mudei', contaPagamentoId: b.conta } }) },
  { rota: 'apagarCartao', pedido: (b) => ({ parametros: { id: b.cartao }, busca: { moverPara: b.outroCartao } }) },
  { rota: 'verFatura', pedido: (b) => ({ parametros: { id: b.cartao, ref: '2026-12' } }) },
  { rota: 'pagarFatura', novo: 'lancamento', pedido: (b, id) => ({ parametros: { id: b.cartao, ref: '2026-12' }, corpo: { id, contaId: b.conta, valor: 100 } }) },
  { rota: 'listarLancamentos', vazia: true, pedido: (b) => ({ busca: { contaId: b.conta, categoriaId: b.outraCategoria } }) },
  { rota: 'listarLancamentos', vazia: true, pedido: (b) => ({ busca: { cartaoId: b.cartao } }) },
  { rota: 'criarLancamento', novo: 'lancamento', pedido: (b, id) => ({ corpo: { ...gasto, id, contaId: b.conta, categoriaId: b.categoria, recorrencia: { id: b.recorrencia, ocorrencia: '2026-12' } } }) },
  { rota: 'criarLancamento', pedido: (b) => ({ corpo: { ...gasto, cartaoId: b.cartao } }) },
  { rota: 'verLancamento', pedido: (b) => ({ parametros: { id: b.lancamento } }) },
  { rota: 'mudarLancamento', pedido: (b) => ({ parametros: { id: b.lancamento }, corpo: { contaId: b.outraConta, categoriaId: b.categoria } }) },
  { rota: 'mudarLancamento', pedido: (b) => ({ parametros: { id: b.lancamento }, corpo: { cartaoId: b.cartao } }) },
  { rota: 'mudarLancamento', pedido: (b) => ({ parametros: { id: b.transferencia }, corpo: { contaId: b.outraConta, contaDestinoId: b.conta } }) },
  { rota: 'apagarLancamento', pedido: (b) => ({ parametros: { id: b.lancamento } }) },
  { rota: 'desfazerLancamentos', pedido: (b) => ({ corpo: { desfazerId: b.desfazer } }) },
  { rota: 'mudarVariosLancamentos', pedido: (b) => ({ corpo: { ids: [b.lancamento], acao: { tipo: 'categorizar', categoriaId: b.categoria } } }) },
  { rota: 'mudarVariosLancamentos', pedido: (b) => ({ corpo: { ids: [b.lancamento], acao: { tipo: 'pagar' } } }) },
  { rota: 'mudarVariosLancamentos', pedido: (b) => ({ corpo: { ids: [b.lancamento], acao: { tipo: 'conferir' } } }) },
  { rota: 'mudarVariosLancamentos', pedido: (b) => ({ corpo: { ids: [b.lancamento], acao: { tipo: 'apagar' } } }) },
  { rota: 'criarRecorrencia', novo: 'recorrencia', pedido: (b, id) => ({ corpo: { ...fixa, id, contaId: b.conta, categoriaId: b.categoria } }) },
  { rota: 'criarRecorrencia', pedido: (b) => ({ corpo: { ...fixa, cartaoId: b.cartao } }) },
  { rota: 'verRecorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia } }) },
  { rota: 'mudarRecorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia }, corpo: { contaId: b.outraConta, categoriaId: b.categoria } }) },
  { rota: 'mudarRecorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia }, corpo: { cartaoId: b.cartao } }) },
  { rota: 'apagarRecorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia } }) },
  { rota: 'confirmarOcorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia, ocorrencia: '2026-12' }, corpo: { contaId: b.conta } }) },
  { rota: 'confirmarOcorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia, ocorrencia: '2026-12' }, corpo: { cartaoId: b.cartao } }) },
  { rota: 'mudarOcorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia, ocorrencia: '2026-12' }, corpo: { valor: 5 } }) },
  { rota: 'pularOcorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia, ocorrencia: '2026-12' } }) },
  { rota: 'voltarOcorrencia', pedido: (b) => ({ parametros: { id: b.recorrencia, ocorrencia: '2026-12' } }) },
  { rota: 'criarCategoria', novo: 'categoria', pedido: (b, id) => ({ corpo: { id, nome: 'Filha', tipo: 'despesa', icone: 'star', maeId: b.categoria } }) },
  { rota: 'mudarCategoria', pedido: (b) => ({ parametros: { id: b.outraCategoria }, corpo: { maeId: b.categoria } }) },
  { rota: 'apagarCategoria', pedido: (b) => ({ parametros: { id: b.categoria }, busca: { moverPara: b.outraCategoria } }) },
  { rota: 'apagarRegra', pedido: (b) => ({ parametros: { id: b.regra } }) },
  { rota: 'aplicarRegra', pedido: (b) => ({ corpo: { estabelecimento: 'LOJA', categoriaId: b.categoria } }) },
  { rota: 'mudarLimites', pedido: (b) => ({ corpo: { limites: [{ categoriaId: b.categoria, valor: 5 }] } }) },
  { rota: 'mudarLimites', pedido: (b) => ({ corpo: { limites: [{ categoriaId: b.categoria, valor: null }] } }) },
  { rota: 'simularCompra', pedido: (b) => ({ corpo: { valor: 100, contaId: b.conta, categoriaId: b.categoria } }) },
  { rota: 'simularCompra', pedido: (b) => ({ corpo: { valor: 100, cartaoId: b.cartao } }) },
  { rota: 'criarReserva', novo: 'reserva', pedido: (b, id) => ({ corpo: { id, nome: 'Nova', contaId: b.conta } }) },
  { rota: 'verReserva', pedido: (b) => ({ parametros: { id: b.reserva } }) },
  { rota: 'mudarReserva', pedido: (b) => ({ parametros: { id: b.reserva }, corpo: { nome: 'Mudei', contaId: b.outraConta } }) },
  { rota: 'apagarReserva', pedido: (b) => ({ parametros: { id: b.reserva } }) },
  { rota: 'moverReserva', novo: 'movimento', pedido: (b, id) => ({ parametros: { id: b.reserva }, corpo: { id, tipo: 'retirar', valor: 100 } }) },
  { rota: 'apagarMovimentoDeReserva', pedido: (b) => ({ parametros: { id: b.reserva, movimentoId: b.movimento } }) },
  { rota: 'criarEmprestimo', novo: 'emprestimo', pedido: (b, id) => ({ corpo: { id, sentido: 'peguei', pessoa: 'Zé', valor: 100, contaId: b.conta } }) },
  { rota: 'verEmprestimo', pedido: (b) => ({ parametros: { id: b.emprestimo } }) },
  { rota: 'mudarEmprestimo', pedido: (b) => ({ parametros: { id: b.emprestimo }, corpo: { pessoa: 'Mudei' } }) },
  { rota: 'apagarEmprestimo', pedido: (b) => ({ parametros: { id: b.emprestimo } }) },
  { rota: 'pagarEmprestimo', novo: 'lancamento', pedido: (b, id) => ({ parametros: { id: b.emprestimo }, corpo: { id, valor: 100, contaId: b.conta } }) },
  { rota: 'conversa', vazia: true, pedido: (b) => ({ busca: { antesDe: b.mensagem } }) },
  { rota: 'enviarMensagem', novo: 'mensagem', pedido: (_, id) => ({ corpo: { id, texto: 'oi' } }) },
  { rota: 'confirmarProposta', pedido: (b) => ({ parametros: { id: b.proposta }, corpo: { dados: { ...proposto, contaId: b.conta, categoriaId: b.categoria, contaFixa: { id: b.recorrencia, ocorrencia: '2026-12', descricao: 'x' } } } }) },
  { rota: 'confirmarProposta', pedido: (b) => ({ parametros: { id: b.proposta }, corpo: { dados: { ...proposto, cartaoId: b.cartao } } }) },
  { rota: 'descartarProposta', pedido: (b) => ({ parametros: { id: b.proposta } }) },
  { rota: 'analisarArquivo', pedido: (b) => ({ corpo: { destino: { contaId: b.conta }, linhas: [{ data: HOJE, descricao: 'x', valor: -100 }] } }) },
  { rota: 'analisarArquivo', pedido: (b) => ({ corpo: { destino: { cartaoId: b.cartao }, linhas: [{ data: HOJE, descricao: 'x', valor: -100 }] } }) },
  { rota: 'importar', novo: 'importacao', pedido: (b, id) => ({ corpo: { ...arquivo, id, destino: { contaId: b.conta }, linhas: [{ ...linha, categoriaId: b.categoria, contaFixa: { id: b.recorrencia, ocorrencia: '2026-12' } }] } }) },
  { rota: 'importar', pedido: (b, id) => ({ corpo: { ...arquivo, id, destino: { contaId: b.conta }, linhas: [{ ...linha, tipo: 'pagamento_fatura', fatura: { cartaoId: b.cartao, ref: '2026-12' } }] } }) },
  { rota: 'importar', pedido: (b, id) => ({ corpo: { ...arquivo, id, destino: { cartaoId: b.cartao }, linhas: [linha] } }) },
  { rota: 'desfazerImportacao', pedido: (b) => ({ parametros: { id: b.importacao } }) },
  { rota: 'apagarChave', pedido: (b) => ({ parametros: { id: b.chave } }) },
];

// ---------------------------------------------------------------------------
// Achar e trocar os ids
// ---------------------------------------------------------------------------

type Json = Record<string, unknown>;
/** Campos do contrato que são ids: "corpo.linhas.*.categoriaId". */
function camposDeId(nome: NomeDaRota): Set<string> {
  const saida = new Set<string>();
  const andar = (s: Json | undefined, caminho: string) => {
    if (!s || typeof s !== 'object') return;
    if (s['format'] === 'uuid') saida.add(caminho);
    for (const [k, v] of Object.entries((s['properties'] ?? {}) as Json)) andar(v as Json, `${caminho}.${k}`);
    andar(s['items'] as Json | undefined, `${caminho}.*`);
    for (const j of ['anyOf', 'oneOf', 'allOf']) for (const v of (s[j] ?? []) as Json[]) andar(v, caminho);
  };
  const def: DefinicaoDeRota = rotas[nome];
  for (const onde of ['parametros', 'busca', 'corpo'] as const) {
    const esquema = def[onde];
    if (esquema) andar(z.toJSONSchema(esquema, { io: 'input', unrepresentable: 'any' }) as Json, onde);
  }
  return saida;
}

/** Cada lugar do pedido em que há um id conhecido, com o caminho até ele. */
function idsDoPedido(valor: unknown, conhecidos: ReadonlyMap<string, Especie>, caminho: (string | number)[] = []): { caminho: (string | number)[]; especie: Especie }[] {
  if (typeof valor === 'string') {
    const especie = conhecidos.get(valor);
    return especie ? [{ caminho, especie }] : [];
  }
  if (valor === null || typeof valor !== 'object') return [];
  return Object.entries(valor).flatMap(([k, v]) => idsDoPedido(v, conhecidos, [...caminho, Array.isArray(valor) ? Number(k) : k]));
}
function trocar(pedido: Entrada, caminho: readonly (string | number)[], novo: string): Entrada {
  const copia = structuredClone(pedido);
  let dono = copia as Record<string | number, unknown>;
  for (const p of caminho.slice(0, -1)) dono = dono[p] as Record<string | number, unknown>;
  dono[caminho.at(-1) ?? ''] = novo;
  return copia;
}
const semIndice = (caminho: readonly (string | number)[]) => caminho.map((p) => (typeof p === 'number' ? '*' : p)).join('.');

describe('o que é da Ana, a Bia não vê, não muda, não apaga e não usa', () => {
  const testados = new Map<NomeDaRota, Set<string>>();
  let ana: Awaited<ReturnType<typeof montar>>;
  let fotoDaAna: string;
  beforeAll(async () => {
    ana = await montar('Ana', 'Segredo');
    fotoDaAna = await foto(ana.p);
  });

  it.each(RECEITAS.map((r, i) => [`${r.rota} (${i + 1})`, r] as const))('%s', async (_, { rota, pedido, novo, vazia }) => {
    const bia = await montar('Bia', 'Propria');
    const idNovo = randomUUID();
    const conhecidos = new Map<string, Especie>([...Object.entries(bia.ids).map(([k, v]) => [v, k as Especie] as const), ...(novo ? [[idNovo, novo] as const] : [])]);
    const certo = pedido(bia.ids, idNovo);
    const antes = await foto(bia.p);
    const lugares = idsDoPedido(certo, conhecidos);
    expect(lugares.length).toBeGreaterThan(0);

    for (const { caminho, especie } of lugares) {
      const onde = semIndice(caminho);
      testados.set(rota, (testados.get(rota) ?? new Set()).add(onde));
      const r = await bia.p.pedir(rota, trocar(certo, caminho, ana.ids[especie]));
      const texto = JSON.stringify(r.corpo);
      expect(texto, onde).not.toContain('Segredo');
      if (vazia && r.status === 200) expect(texto, onde).toMatch(/"(?:itens|mensagens)":\[\]/);
      else expect([400, 404, 409], `${onde}: ${r.status} ${texto.slice(0, 200)}`).toContain(r.status);
      if (r.status !== 200) expect(Object.keys(r.corpo.erro)).toEqual(expect.arrayContaining(['codigo', 'mensagem']));
      expect(await foto(bia.p), `${onde} gravou pela metade`).toBe(antes);
    }
    expect(await foto(ana.p)).toBe(fotoDaAna);

    // O mesmo pedido, só com o que é dela, funciona: a recusa acima não era por outro motivo.
    const r = await bia.p.pedir(rota, certo);
    expect(r.status, JSON.stringify(r.corpo)).toBe(200);
    expect(await foto(ana.p)).toBe(fotoDaAna);
  });

  it('proposta de transferência, reserva, empréstimo e apagar também não aceitam id de outra pessoa', async () => {
    const bia = { p: await api.gente('Bia') };
    await bia.p.certo('criarConta', { corpo: { nome: 'Alfa', tipo: 'corrente', saldoInicial: 10_000 } });
    await bia.p.certo('criarConta', { corpo: { nome: 'Beta', tipo: 'corrente' } });
    await bia.p.certo('criarReserva', { corpo: { nome: 'Gama' } });
    await bia.p.certo('criarEmprestimo', { corpo: { sentido: 'peguei', pessoa: 'Delta', valor: 5_000, contaId: bia.p.contaId } });
    await bia.p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Loja', valor: 100, data: HOJE } });
    const casos: { frase: string; campos: Partial<Record<string, Especie>> }[] = [
      { frase: 'transferi 1 do alfa para o beta', campos: { deContaId: 'conta', paraContaId: 'conta' } },
      { frase: 'guardei 1 na gama', campos: { reservaId: 'reserva' } },
      { frase: 'devolvi 1 para o Delta', campos: { emprestimoId: 'emprestimo', contaId: 'conta' } },
      { frase: 'apaga o último gasto', campos: { lancamentoId: 'lancamento' } },
    ];
    const feitos = testados.get('confirmarProposta') ?? new Set();
    testados.set('confirmarProposta', feitos);
    for (const { frase, campos } of casos) {
      const { mensagens } = await bia.p.certo('enviarMensagem', { corpo: { texto: frase } });
      const proposta = mensagens[1]?.propostas[0];
      expect(proposta, frase).toBeDefined();
      const antes = await foto(bia.p);
      for (const [campo, especie] of Object.entries(campos)) {
        expect(Object.keys(proposta?.dados ?? {}), frase).toContain(campo);
        const corpo = { dados: { ...proposta?.dados, [campo]: ana.ids[especie as Especie] } };
        const r = await bia.p.pedir('confirmarProposta', { parametros: { id: proposta?.id ?? '' }, corpo });
        expect([400, 404, 409], `${frase}: ${campo}`).toContain(r.status);
        expect(await foto(bia.p)).toBe(antes);
        feitos.add(`corpo.dados.${campo}`);
      }
      await bia.p.certo('confirmarProposta', { parametros: { id: proposta?.id ?? '' }, corpo: {} });
    }
    expect(await foto(ana.p)).toBe(fotoDaAna);
  });

  it('nenhum campo de id do contrato ficou sem teste', () => {
    const faltam = (Object.keys(rotas) as NomeDaRota[]).flatMap((nome) => [...camposDeId(nome)].filter((campo) => !testados.get(nome)?.has(campo)).map((campo) => `${nome}: ${campo}`));
    expect(faltam).toEqual([]);
  });
});

describe('sem entrar', () => {
  const fechadas = (Object.keys(rotas) as NomeDaRota[]).filter((n) => rotas[n].acesso === 'pessoa');
  it('nenhuma rota de dados responde sem sessão, com sessão inventada ou encerrada', async () => {
    const antiga = await api.gente();
    const encerrada = new Cliente(api.servidor, antiga.token);
    await antiga.certo('sair');
    const inventada = new Cliente(api.servidor, 'a'.repeat(43));
    expect(fechadas.length).toBeGreaterThan(70);
    for (const nome of fechadas) {
      const parametros = { id: randomUUID(), ref: '2026-12', ocorrencia: '2026-12', movimentoId: randomUUID() };
      for (const quem of [api.visitante, inventada, encerrada]) {
        const r = await quem.pedir(nome, { parametros, ...(rotas[nome].metodo === 'GET' ? {} : { corpo: {} }) });
        expect([r.status, r.corpo.erro?.codigo], nome).toEqual([401, 'nao_entrou']);
      }
    }
  });
});
