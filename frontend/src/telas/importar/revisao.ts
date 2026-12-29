import type { CorpoDaRota, RespostaDaRota } from '../../contrato/index.ts';
import type { LinhaLida } from '../../leitura/index.ts';
import { simplificar } from '../../util/texto.ts';

/** As linhas do arquivo enquanto a pessoa confere. Nada aqui foi salvo ainda. */

export type LinhaRevisada = RespostaDaRota<'analisarArquivo'>['linhas'][number] & { identificador: string | null; /** No arquivo o valor veio positivo: salário, Pix recebido, estorno. */ entrou: boolean };

/** O código do banco e o sinal não voltam na análise: vêm da linha que foi lida do arquivo. */
export const comecarRevisao = (analise: RespostaDaRota<'analisarArquivo'>, lidas: readonly LinhaLida[]): LinhaRevisada[] =>
  analise.linhas.map((l) => ({ ...l, identificador: lidas[l.indice]?.identificador ?? null, entrou: (lidas[l.indice]?.valor ?? 0) > 0 }));

export type Mudanca = Partial<Pick<LinhaRevisada, 'marcada' | 'descricao' | 'categoriaId' | 'contaFixa' | 'fatura'>>;
export type Acao = { fazer: 'recomecar'; linhas: LinhaRevisada[] } | { fazer: 'mudar'; indice: number; mudanca: Mudanca } | { fazer: 'marcar'; indices: ReadonlySet<number>; marcada: boolean };

const mesmoNome = (a: LinhaRevisada, b: LinhaRevisada) => a.tipo === b.tipo && simplificar(a.descricao) === simplificar(b.descricao);

/** As outras linhas do mesmo lugar que ainda estão com a categoria que esta tinha. */
export const iguais = (linhas: readonly LinhaRevisada[], a: LinhaRevisada): LinhaRevisada[] => linhas.filter((b) => b.indice !== a.indice && b.contaFixa === null && mesmoNome(a, b) && b.categoriaId === a.categoriaId);

export function revisar(linhas: LinhaRevisada[], acao: Acao): LinhaRevisada[] {
  if (acao.fazer === 'recomecar') return acao.linhas;
  if (acao.fazer === 'marcar') return linhas.map((l) => (acao.indices.has(l.indice) && l.marcada !== acao.marcada ? { ...l, marcada: acao.marcada } : l));
  const atual = linhas.find((l) => l.indice === acao.indice);
  if (!atual) return linhas;
  // Trocou a categoria de uma padaria: vale para todas as compras nela.
  const { categoriaId } = acao.mudanca;
  const juntas = new Set(categoriaId === undefined || categoriaId === atual.categoriaId ? [] : iguais(linhas, atual).map((l) => l.indice));
  return linhas.map((l) => (l.indice === acao.indice ? { ...l, ...acao.mudanca } : juntas.has(l.indice) ? { ...l, categoriaId: categoriaId ?? null } : l));
}

export function somarMarcadas(linhas: readonly LinhaRevisada[]): { quantas: number; saidas: number; entradas: number } {
  const soma = { quantas: 0, saidas: 0, entradas: 0 };
  for (const l of linhas) {
    if (!l.marcada) continue;
    soma.quantas += 1;
    if (l.entrou) soma.entradas += l.valor;
    else soma.saidas += l.valor;
  }
  return soma;
}

/** Compras menos estornos, sem o pagamento da fatura passada: tem que dar o total escrito na fatura. */
export const somaDaFatura = (linhas: readonly LinhaRevisada[]): number => linhas.reduce((n, l) => (l.tipo === 'despesa' ? n + (l.estorno ? -l.valor : l.valor) : n), 0);

export const paraEnviar = (linhas: readonly LinhaRevisada[]): CorpoDaRota<'importar'>['linhas'] =>
  linhas
    .filter((l) => l.marcada)
    .map((l) => ({
      data: l.data,
      descricao: l.descricao.trim().slice(0, 80) || 'Sem descrição',
      original: l.original.slice(0, 200),
      valor: l.valor,
      tipo: l.tipo,
      estorno: l.estorno,
      categoriaId: l.categoriaId,
      identificador: l.identificador,
      contaFixa: l.contaFixa && { id: l.contaFixa.id, ocorrencia: l.contaFixa.ocorrencia },
      fatura: l.fatura,
      faturaRef: l.faturaRef,
    }));
