import { notifyManager } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { apagar, chavesCom, guardar, lerJson } from '../util/guardar.ts';
import { consultas } from './consultas.ts';
import { quandoTrocarDePessoa, sessaoAtual } from './sessao.ts';

/**
 * As últimas respostas das telas principais ficam no aparelho. O app abre na hora com os números de
 * antes e busca os novos por trás, mesmo com o servidor dormindo ou sem internet.
 */
const PREFIXO = 'gastos.tela.';
const PRAZO = 7 * 24 * 60 * 60_000;
/** Uma resposta por tela. Lista muito grande não vale o espaço. */
const TAMANHO_MAXIMO = 300_000;
const DO_MES = new Set(['inicio', 'planejamento', 'listarLancamentos']);
const TELAS = new Set(['inicio', 'listarCategorias', 'listarContas', 'listarCartoes', 'listarRecorrencias', 'listarReservas', 'listarEmprestimos', 'planejamento']);

interface Guardada {
  /** Cada publicação do site joga fora o que a anterior guardou: o formato pode ter mudado. */
  montagem: string;
  em: number;
  /** Virou o mês: os números do mês passado não servem de abertura. */
  mes: string;
  chave: readonly unknown[];
  dados: unknown;
}

const vazio = (v: unknown) => v === null || v === undefined || Object.keys(v as object).length === 0;

/** O nome para guardar, ou null se esta leitura não é a de abertura da tela (outro mês, filtro). */
export function nomeParaGuardar(chave: readonly unknown[], mesAtual: string): string | null {
  const [nome, segundo, busca] = chave;
  if (typeof nome !== 'string') return null;
  if (TELAS.has(nome)) return vazio(segundo) && vazio(busca) ? nome : null;
  if (nome === 'listarLancamentos' && segundo === 'paginas') {
    const filtros = Object.entries((busca ?? {}) as Record<string, unknown>);
    return filtros.length === 1 && filtros[0]?.[0] === 'mes' && filtros[0][1] === mesAtual ? nome : null;
  }
  return null;
}

/** Da lista por páginas fica só a primeira. */
const soAPrimeira = (dados: unknown) => {
  const d = dados as { pages?: unknown[]; pageParams?: unknown[] };
  return Array.isArray(d?.pages) && Array.isArray(d.pageParams) ? { pages: d.pages.slice(0, 1), pageParams: d.pageParams.slice(0, 1) } : dados;
};

function guardarTela(chave: readonly unknown[], dados: unknown, em: number): void {
  const pessoa = sessaoAtual()?.pessoa;
  if (!pessoa) return;
  const mes = pessoa.hoje.slice(0, 7);
  const nome = nomeParaGuardar(chave, mes);
  if (!nome) return;
  const texto = JSON.stringify({ montagem: __MONTAGEM__, em, mes, chave, dados: soAPrimeira(dados) } satisfies Guardada);
  if (texto.length <= TAMANHO_MAXIMO) guardar(`${PREFIXO}${pessoa.id}.${nome}`, texto);
}

function trazerGuardadas(): void {
  const pessoa = sessaoAtual()?.pessoa;
  const minhas = pessoa ? `${PREFIXO}${pessoa.id}.` : null;
  const mes = pessoa?.hoje.slice(0, 7);
  for (const c of chavesCom(PREFIXO)) {
    const g = minhas && c.startsWith(minhas) ? lerJson<Guardada>(c) : null;
    const serve =
      g !== null &&
      g.montagem === __MONTAGEM__ &&
      Array.isArray(g.chave) &&
      (g.mes === mes || !DO_MES.has(String(g.chave[0]))) &&
      g.em <= Date.now() &&
      Date.now() - g.em < PRAZO;
    if (serve) consultas.setQueryData(g.chave, g.dados, { updatedAt: g.em });
    else apagar(c);
  }
}

/** Liga tudo, uma vez, antes de a primeira tela aparecer. */
export function ligarTelasGuardadas(): void {
  trazerGuardadas();
  const esperando = new Map<string, () => void>();
  const gravar = () => {
    for (const f of esperando.values()) f();
    esperando.clear();
  };
  let relogio: ReturnType<typeof setTimeout> | undefined;
  consultas.getQueryCache().subscribe((e) => {
    if (e.type !== 'updated' || e.action.type !== 'success' || e.action.manual) return;
    const { query } = e;
    // Gravar no aparelho trava a tela por um instante: espera ela sossegar.
    esperando.set(query.queryHash, () => query.state.data !== undefined && guardarTela(query.queryKey, query.state.data, query.state.dataUpdatedAt));
    clearTimeout(relogio);
    relogio = setTimeout(gravar, 800);
  });
  // Saiu, trocou de pessoa ou a sessão acabou: não fica nada.
  quandoTrocarDePessoa(() => {
    esperando.clear();
    for (const c of chavesCom(PREFIXO)) apagar(c);
  });
}

/** De quando são os números que estão na tela, quando já passou um tempo. null: são os de agora. */
function maisVelha(): number | null {
  let menor: number | null = null;
  for (const q of consultas.getQueryCache().getAll()) {
    const em = q.state.dataUpdatedAt;
    if (em > 0 && q.isActive() && q.isStale() && (menor === null || em < menor)) menor = em;
  }
  return menor;
}
// Uma tela que abre cria leituras no meio do desenho: o aviso espera ela terminar.
const acompanhar = (mudou: () => void) => consultas.getQueryCache().subscribe(notifyManager.batchCalls(mudou));
export const useDeAntes = (): number | null => useSyncExternalStore(acompanhar, maisVelha, () => null);

const abertoEm = Date.now();
/** Na tela ainda estão os números guardados da outra vez. */
export const useGuardadas = (): boolean => (useDeAntes() ?? Infinity) < abertoEm;
