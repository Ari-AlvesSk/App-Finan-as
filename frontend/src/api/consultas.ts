import { type QueryKey, QueryClient, type UseMutationResult, type UseQueryResult, keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { NomeDaRota, RespostaDaRota } from '../contrato/index.ts';
import { type EntradaDaRota, pedir } from './cliente.ts';
import { ErroDaApi, ehPassageiro } from './erros.ts';
import { estadoDoServidor, esperarServidor, ouvirServidor } from './servidor.ts';
import { quandoTrocarDePessoa } from './sessao.ts';

/** Não falam de dinheiro: não precisam ser buscadas de novo quando um gasto muda. */
const FORA_DO_DINHEIRO = new Set<string>(['configuracaoPublica', 'eu', 'listarSessoes', 'listarChaves', 'estadoDaPlanilha', 'conversa', 'sugerirLancamento']);

export const consultas = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 30 * 60_000,
      // Conexão tem tratamento próprio em `buscar`. Aqui só se insiste em falha passageira do servidor.
      networkMode: 'always',
      retry: (vezes, erro) => vezes < 2 && !(erro instanceof ErroDaApi && erro.status < 500),
      retryDelay: (vez) => 800 * 2 ** vez,
      refetchOnWindowFocus: true,
      refetchOnReconnect: false,
    },
    mutations: { networkMode: 'always', retry: false },
  },
});

/**
 * Leitura que não desiste: se o servidor está dormindo ou a internet caiu, espera ele voltar e pede
 * de novo. Enquanto isso a tela mostra o aviso certo.
 */
export async function buscar<N extends NomeDaRota>(nome: N, entrada: EntradaDaRota<N>, sinal: AbortSignal): Promise<RespostaDaRota<N>> {
  for (let vez = 0; ; vez++) {
    try {
      return await pedir(nome, entrada, { sinal });
    } catch (erro) {
      if (sinal.aborted || !ehPassageiro(erro) || vez >= 20) throw erro;
      const espera = erro instanceof ErroDaApi ? (erro.tentarEm ?? 1) * 1000 : 400;
      await new Promise((pronto) => setTimeout(pronto, espera));
      await esperarServidor(sinal);
    }
  }
}

export const chaveDa = <N extends NomeDaRota>(nome: N, entrada: EntradaDaRota<N> = {} as EntradaDaRota<N>): QueryKey => [nome, entrada.parametros ?? null, entrada.busca ?? null];

export interface OpcoesDaConsulta {
  /** false: ainda não busca. */
  ligada?: boolean;
  /** Enquanto busca outro mês ou filtro, continua mostrando o anterior. */
  manterAnterior?: boolean;
  /** Por quanto tempo o que já veio vale sem buscar de novo, em milissegundos. */
  valePor?: number;
}

type SeExige<N extends NomeDaRota> = Record<never, never> extends EntradaDaRota<N> ? [entrada?: EntradaDaRota<N>, opcoes?: OpcoesDaConsulta] : [entrada: EntradaDaRota<N>, opcoes?: OpcoesDaConsulta];

/** Lê uma rota da API. A mesma leitura em duas telas usa a mesma resposta. */
export function useRota<N extends NomeDaRota>(nome: N, ...[entrada, opcoes = {}]: SeExige<N>): UseQueryResult<RespostaDaRota<N>> {
  const pedido = (entrada ?? {}) as EntradaDaRota<N>;
  return useQuery<RespostaDaRota<N>>({
    queryKey: chaveDa(nome, pedido),
    queryFn: ({ signal }) => buscar(nome, pedido, signal),
    enabled: opcoes.ligada ?? true,
    ...(opcoes.manterAnterior ? { placeholderData: keepPreviousData as never } : {}),
    ...(opcoes.valePor === undefined ? {} : { staleTime: opcoes.valePor }),
  });
}

/** Grava pela API e, dando certo, refaz os números que estão na tela. */
export function useEnvio<N extends NomeDaRota>(nome: N): UseMutationResult<RespostaDaRota<N>, Error, EntradaDaRota<N>> {
  const cliente = useQueryClient();
  return useMutation<RespostaDaRota<N>, Error, EntradaDaRota<N>>({
    mutationFn: (entrada) => pedir(nome, entrada),
    onSuccess: () => atualizarNumeros(cliente),
  });
}

/** Qualquer gasto muda saldo, fatura, limite e previsão: tudo o que está na tela é refeito. */
export function atualizarNumeros(cliente: QueryClient = consultas): void {
  void cliente.invalidateQueries({ predicate: (q) => !FORA_DO_DINHEIRO.has(String(q.queryKey[0])) });
}

export function esquecerTudo(): void {
  void consultas.cancelQueries();
  consultas.clear();
}

// Os dados de uma pessoa nunca aparecem para outra.
quandoTrocarDePessoa(esquecerTudo);

// O servidor voltou: refaz o que tinha dado errado.
ouvirServidor(() => {
  if (estadoDoServidor().fase !== 'no_ar') return;
  void consultas.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
});
