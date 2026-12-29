import { useMemo } from 'react';
import { useSearchParams } from 'react-router';
import type { BuscaDaRota } from '../../contrato/index.ts';
import { type Mes, mesDe } from '../../util/datas.ts';

/** Os filtros moram no endereço: dá para voltar, recarregar e guardar nos favoritos. */
const NOMES = ['mes', 'busca', 'tipo', 'categoriaId', 'contaId', 'cartaoId', 'situacao', 'revisar'] as const;
type Nome = (typeof NOMES)[number];
export type Filtros = Partial<Record<Nome, string>>;

const TIPOS = new Set(['despesa', 'receita', 'transferencia', 'pagamento_fatura', 'emprestimo', 'ajuste']);
const SITUACOES = new Set(['pago', 'pendente', 'na_fatura', 'atrasado']);
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Endereço torto (link antigo, digitado à mão) não vira erro: o filtro estranho é ignorado. */
const VALE: Record<Nome, (v: string) => boolean> = {
  mes: (v) => v === 'todos' || /^(?:19[7-9]\d|2[01]\d\d)-(?:0[1-9]|1[0-2])$/.test(v),
  busca: (v) => v.trim() !== '',
  tipo: (v) => TIPOS.has(v),
  categoriaId: (v) => v === 'sem' || ID.test(v),
  contaId: (v) => ID.test(v),
  cartaoId: (v) => ID.test(v),
  situacao: (v) => SITUACOES.has(v),
  revisar: (v) => v === 'sim',
};

export interface UsoDosFiltros {
  filtros: Filtros;
  /** Mês mostrado. null: todos os meses. */
  mes: Mes | null;
  /** Quantos filtros estão ligados, sem contar mês e busca. */
  quantos: number;
  mudar: (m: Filtros) => void;
  limpar: () => void;
  busca: NonNullable<BuscaDaRota<'listarLancamentos'>>;
}

export function useFiltros(hoje: string): UsoDosFiltros {
  const [endereco, setEndereco] = useSearchParams();
  return useMemo(() => {
    const filtros: Filtros = {};
    for (const n of NOMES) {
      const v = endereco.get(n);
      if (v !== null && VALE[n](v)) filtros[n] = v;
    }
    const mes = filtros.mes === 'todos' ? null : (filtros.mes ?? mesDe(hoje));
    const { mes: _, busca, ...outros } = filtros;
    return {
      filtros,
      mes,
      quantos: Object.keys(outros).length,
      mudar: (m) =>
        setEndereco(
          (antes) => {
            const novo = new URLSearchParams(antes);
            for (const [n, v] of Object.entries(m)) {
              if (v === undefined || v === '' || (n === 'mes' && v === mesDe(hoje))) novo.delete(n);
              else novo.set(n, v);
            }
            return novo;
          },
          { replace: true, preventScrollReset: true },
        ),
      limpar: () => setEndereco((antes) => new URLSearchParams(antes.get('mes') ? { mes: antes.get('mes') ?? '' } : {}), { replace: true, preventScrollReset: true }),
      busca: { ...outros, ...(busca ? { busca: busca.trim().slice(0, 80) } : {}), ...(mes ? { mes } : {}) } as NonNullable<BuscaDaRota<'listarLancamentos'>>,
    };
  }, [endereco, setEndereco, hoje]);
}
