import { type InfiniteData, type UseInfiniteQueryResult, keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { buscar } from '../../api/consultas.ts';
import type { BuscaDaRota, Lancamento, OcorrenciaPrevista, RespostaDaRota } from '../../contrato/index.ts';
import type { Data } from '../../util/datas.ts';

type Pagina = RespostaDaRota<'listarLancamentos'>;
type Busca = NonNullable<BuscaDaRota<'listarLancamentos'>>;

/** A lista de lançamentos, página por página. */
export const useLista = (busca: Busca): UseInfiniteQueryResult<InfiniteData<Pagina>> =>
  useInfiniteQuery({
    queryKey: ['listarLancamentos', 'paginas', busca],
    queryFn: ({ pageParam, signal }) => buscar('listarLancamentos', { busca: pageParam ? { ...busca, cursor: pageParam } : busca }, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (ultima) => ultima.proximoCursor,
    placeholderData: keepPreviousData,
  });

export interface Dia {
  data: Data;
  itens: Lancamento[];
  previstas: OcorrenciaPrevista[];
  /** Entradas menos gastos do dia, só do que conta como ganho ou gasto. */
  total: number;
}

/** Previstas e lançadas juntas, por dia, do mais novo para o mais antigo. */
export function useDias(paginas: Pagina[] | undefined): Dia[] {
  return useMemo(() => {
    const dias = new Map<Data, Dia>();
    const doDia = (data: Data) => {
      let d = dias.get(data);
      if (!d) dias.set(data, (d = { data, itens: [], previstas: [], total: 0 }));
      return d;
    };
    const acabou = paginas?.at(-1)?.proximoCursor === null;
    const ultimo = paginas?.at(-1)?.itens.at(-1)?.data;
    for (const p of paginas?.[0]?.previstas ?? []) {
      // Enquanto há mais para carregar, a prevista de um dia ainda não carregado espera.
      if (acabou || ultimo === undefined || p.data >= ultimo) doDia(p.data).previstas.push(p);
    }
    for (const pagina of paginas ?? []) {
      for (const l of pagina.itens) {
        const d = doDia(l.data);
        d.itens.push(l);
        if (l.tipo === 'despesa' || l.tipo === 'receita') d.total += l.sentido === 'entrada' ? l.valor : -l.valor;
      }
    }
    return [...dias.values()].sort((a, b) => (a.data < b.data ? 1 : -1));
  }, [paginas]);
}
