import type { LancamentoDoc, LinkDaPlanilhaDoc } from '../banco/documentos.ts';
import type { App, Contexto } from '../contexto.ts';
import type { BuscaRecebida, RespostaEnviada } from '../contrato/index.ts';
import { type Data, primeiroDia, mesDe, somarMeses } from '../dominio/datas.ts';
import { type Celula, type TipoDeColuna, montarCsv, semFormula } from '../dominio/planilha.ts';
import { invalido, naoEncontrada } from '../util/erros.ts';
import { hashDoSegredo, novoId, novoSegredo } from '../util/ids.ts';
import { garantirAutomaticas } from './automaticas.ts';
import { montarContexto } from './autenticacao.ts';

interface Coluna {
  titulo: string;
  tipo: TipoDeColuna;
  largura: number;
}

const COLUNAS: Coluna[] = [
  { titulo: 'Data', tipo: 'data', largura: 12 },
  { titulo: 'Descrição', tipo: 'texto', largura: 32 },
  { titulo: 'Tipo', tipo: 'texto', largura: 20 },
  { titulo: 'Categoria', tipo: 'texto', largura: 20 },
  { titulo: 'Subcategoria', tipo: 'texto', largura: 20 },
  // Somar esta coluna dá o que entrou menos o que foi gasto.
  { titulo: 'Valor', tipo: 'dinheiro', largura: 14 },
  // Dinheiro que só mudou de lugar: não é gasto nem ganho.
  { titulo: 'Outros movimentos', tipo: 'dinheiro', largura: 18 },
  { titulo: 'Conta ou cartão', tipo: 'texto', largura: 22 },
  { titulo: 'Para a conta', tipo: 'texto', largura: 22 },
  { titulo: 'Situação', tipo: 'texto', largura: 12 },
  { titulo: 'Mês da fatura', tipo: 'texto', largura: 14 },
  { titulo: 'Parcela', tipo: 'texto', largura: 10 },
  { titulo: 'Observação', tipo: 'texto', largura: 40 },
];

const NOME_DO_TIPO: Record<LancamentoDoc['tipo'], string> = {
  despesa: 'Gasto',
  receita: 'Entrada',
  transferencia: 'Transferência',
  pagamento_fatura: 'Pagamento de fatura',
  emprestimo: 'Empréstimo',
  ajuste: 'Ajuste de saldo',
};
/** Mais do que isso não cabe na memória do servidor grátis nem ajuda numa planilha. */
const MAXIMO_DE_LINHAS = 40_000;
const MAXIMO_NA_PLANILHA_VIVA = 10_000;

async function montarLinhas(c: Contexto, periodo: { de?: Data | undefined; ate?: Data | undefined }, maximo: number): Promise<Celula[][]> {
  const data = { ...(periodo.de ? { $gte: periodo.de } : {}), ...(periodo.ate ? { $lte: periodo.ate } : {}) };
  const [lancamentos, contas, cartoes, categorias] = await Promise.all([
    // As mais novas ganham quando passa do máximo; a ordem da planilha é da mais antiga para a mais nova.
    c.d.lancamentos.achar(Object.keys(data).length > 0 ? { data } : {}, { sort: { data: -1, criado_em: -1, _id: -1 }, limit: maximo }),
    c.d.contas.achar(),
    c.d.cartoes.achar(),
    c.d.categorias.achar(),
  ]);
  const nomeDaConta = new Map([...contas, ...cartoes].map((x) => [x._id, x.nome]));
  const porId = new Map(categorias.map((x) => [x._id, x]));
  return lancamentos.reverse().map((l) => {
    const categoria = l.categoria_id === null ? undefined : porId.get(l.categoria_id);
    const mae = categoria?.mae_id ? porId.get(categoria.mae_id) : undefined;
    const comSinal = l.sentido === 'entrada' ? l.valor : -l.valor;
    const conta = l.tipo === 'despesa' || l.tipo === 'receita';
    return [
      l.data,
      l.descricao,
      l.tipo === 'despesa' && l.sentido === 'entrada' ? 'Estorno' : NOME_DO_TIPO[l.tipo],
      (mae ?? categoria)?.nome ?? null,
      mae ? (categoria?.nome ?? null) : null,
      conta ? comSinal : null,
      conta ? null : l.tipo === 'transferencia' ? l.valor : comSinal,
      nomeDaConta.get(l.cartao_id ?? l.conta_id ?? l.cartao_titular_id ?? '') ?? null,
      l.conta_destino_id === null ? null : (nomeDaConta.get(l.conta_destino_id) ?? null),
      l.situacao === 'na_fatura' ? 'Na fatura' : l.situacao === 'pago' ? (l.sentido === 'entrada' ? 'Recebido' : 'Pago') : l.sentido === 'entrada' ? 'A receber' : 'A pagar',
      l.fatura_ref === null ? null : `${l.fatura_ref.slice(5)}/${l.fatura_ref.slice(0, 4)}`,
      l.parcela ? `${l.parcela.numero} de ${l.parcela.total}` : null,
      l.observacao,
    ];
  });
}

export async function exportar(c: Contexto, busca: BuscaRecebida<'exportar'>): Promise<{ nome: string; csv: string | null; linhas: RespostaEnviada<'exportar'> }> {
  if (busca.de && busca.ate && busca.de > busca.ate) throw invalido({ ate: 'O fim precisa ser depois do começo.' });
  const linhas = await montarLinhas(c, busca, MAXIMO_DE_LINHAS);
  const nome = `gastos-${busca.de ?? linhas[0]?.[0] ?? c.hoje}-a-${busca.ate ?? c.hoje}`;
  if (busca.formato === 'csv') {
    const csv = montarCsv(COLUNAS, linhas, { separador: ';', data: 'brasileira', bom: true });
    return { nome: `${nome}.csv`, csv, linhas: csv };
  }
  return {
    nome: `${nome}.xlsx`,
    csv: null,
    linhas: { nomeDoArquivo: `${nome}.xlsx`, colunas: COLUNAS, linhas: linhas.map((l) => l.map((v) => (typeof v === 'string' ? semFormula(v) : v))) },
  };
}

// ---------------------------------------------------------------------------
// Planilha viva: um link secreto, só de leitura
// ---------------------------------------------------------------------------

export async function estadoDaPlanilha(c: Contexto): Promise<RespostaEnviada<'estadoDaPlanilha'>> {
  const link = await c.d.links_planilha.acharUm({});
  return { link: link && { criadoEm: link.criado_em.toISOString(), usadoEm: link.usado_em?.toISOString() ?? null } };
}

/** Cria o link. Se já havia um, ele para de funcionar. */
export async function criarPlanilha(c: Contexto, urlDaApi: string): Promise<RespostaEnviada<'criarPlanilha'>> {
  const token = novoSegredo();
  const novo: Pick<LinkDaPlanilhaDoc, 'token_hash' | 'criado_em' | 'usado_em'> = { token_hash: hashDoSegredo(token), criado_em: c.agora, usado_em: null };
  await c.d.links_planilha.mudar({}, { $set: novo }, { criar: true, aoCriar: { _id: novoId() } });
  const url = `${urlDaApi}/api/planilha/${token}.csv`;
  return { url, formula: `=IMPORTDATA("${url}")`, criadoEm: c.agora.toISOString() };
}

export async function apagarPlanilha(c: Contexto): Promise<void> {
  await c.d.links_planilha.apagarVarios({});
}

const LIMITE_DO_LINK = { maximo: 30, janela: 300 };
const LIMITE_DE_LINK_ERRADO = { maximo: 20, janela: 900 };

/** Quem tem o link lê os últimos 24 meses, e nada mais. */
export async function lerPlanilha(app: App, arquivo: string, ip: string): Promise<string> {
  app.limitador.conferir(`link-errado:${ip}`, LIMITE_DE_LINK_ERRADO);
  const hash = hashDoSegredo(arquivo.replace(/\.csv$/, ''));
  app.limitador.gastar(`link:${hash}`, LIMITE_DO_LINK);
  const pessoa = await app.banco.acessos.pessoaDoLink(hash, app.agora());
  if (!pessoa) {
    app.limitador.gastar(`link-errado:${ip}`, LIMITE_DE_LINK_ERRADO);
    throw naoEncontrada('Essa planilha');
  }
  const c = montarContexto(app, pessoa, null);
  await garantirAutomaticas(c);
  const linhas = await montarLinhas(c, { de: primeiroDia(somarMeses(mesDe(c.hoje), -23)) }, MAXIMO_NA_PLANILHA_VIVA);
  return montarCsv(COLUNAS, linhas, { separador: ',', data: 'iso', bom: false });
}
