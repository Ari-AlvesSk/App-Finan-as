import { useMemo, useState } from 'react';
import type { Categoria, Conta, RespostaDaRota } from '../contrato/index.ts';
import { useRota } from './consultas.ts';
import { usePessoa } from './pessoa.ts';

export type CartaoDaLista = RespostaDaRota<'listarCartoes'>['cartoes'][number];

/** Onde o dinheiro saiu ou entrou: uma conta ou um cartão. */
export type Onde = { tipo: 'conta' | 'cartao'; id: string };
export const paraOnde = (l: { contaId?: string | null; cartaoId?: string | null }): Onde | null =>
  l.cartaoId ? { tipo: 'cartao', id: l.cartaoId } : l.contaId ? { tipo: 'conta', id: l.contaId } : null;
export const deOnde = (o: Onde | null): { contaId?: string; cartaoId?: string } => (o === null ? {} : o.tipo === 'cartao' ? { cartaoId: o.id } : { contaId: o.id });

export interface Referencias {
  prontas: boolean;
  categorias: Categoria[];
  contas: Conta[];
  cartoes: CartaoDaLista[];
  categoria(id: string | null | undefined): Categoria | undefined;
  conta(id: string | null | undefined): Conta | undefined;
  cartao(id: string | null | undefined): CartaoDaLista | undefined;
  /** "Nubank" (o nome da conta ou do cartão). */
  nomeDe(l: { contaId?: string | null; cartaoId?: string | null }): string;
  /** Categorias de um tipo que a pessoa ainda usa: cada principal com as suas subcategorias. */
  arvore(tipo: 'despesa' | 'receita'): { mae: Categoria; filhas: Categoria[] }[];
}

/** Categorias, contas e cartões: quase toda tela precisa dos nomes deles. */
export function useReferencias(): Referencias {
  const pessoa = usePessoa();
  const categorias = useRota('listarCategorias', {}, { valePor: 10 * 60_000 }).data?.categorias;
  const contas = useRota('listarContas', {}, { valePor: 60_000 }).data?.contas;
  const cartoes = useRota('listarCartoes', {}, { valePor: 60_000 }).data?.cartoes;
  return useMemo(() => {
    const porCategoria = new Map(categorias?.map((c) => [c.id, c]));
    const porConta = new Map(contas?.map((c) => [c.id, c]));
    const porCartao = new Map(cartoes?.map((c) => [c.id, c]));
    // A conta padrão vem primeiro nas escolhas.
    const emOrdem = [...(contas ?? [])].sort((a, b) => Number(b.id === pessoa.contaPadraoId) - Number(a.id === pessoa.contaPadraoId));
    return {
      prontas: categorias !== undefined && contas !== undefined && cartoes !== undefined,
      categorias: categorias ?? [],
      contas: emOrdem,
      cartoes: cartoes ?? [],
      categoria: (id) => (id ? porCategoria.get(id) : undefined),
      conta: (id) => (id ? porConta.get(id) : undefined),
      cartao: (id) => (id ? porCartao.get(id) : undefined),
      nomeDe: (l) => (l.cartaoId ? (porCartao.get(l.cartaoId)?.nome ?? 'Cartão') : l.contaId ? (porConta.get(l.contaId)?.nome ?? 'Conta') : ''),
      arvore: (tipo) => {
        const vivas = (categorias ?? []).filter((c) => c.tipo === tipo && !c.arquivada);
        const ids = new Set(vivas.map((c) => c.id));
        return vivas
          .filter((c) => c.maeId === null || !ids.has(c.maeId))
          .map((mae) => ({ mae, filhas: vivas.filter((f) => f.maeId === mae.id) }));
      },
    };
  }, [categorias, contas, cartoes, pessoa.contaPadraoId]);
}

/** A conta que já vem marcada nos formulários: a preferida ou a principal. Espera a lista chegar. */
export function useContaInicial(preferida?: string | null): [onde: Onde | null, escolher: (o: Onde) => void] {
  const refs = useReferencias();
  const { contaPadraoId } = usePessoa();
  const [escolhida, escolher] = useState<Onde | null>(null);
  const viva = (c: Conta | undefined) => (c && !c.arquivada ? c : undefined);
  const conta = viva(refs.conta(preferida)) ?? viva(refs.conta(contaPadraoId)) ?? refs.contas.find((c) => !c.arquivada);
  return [escolhida ?? (conta ? { tipo: 'conta', id: conta.id } : null), escolher];
}
