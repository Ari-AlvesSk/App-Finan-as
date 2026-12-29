import type { Onde } from '../../api/referencias.ts';
import { criarLoja, useLoja } from '../../util/loja.ts';

export type TipoDeAnotacao = 'despesa' | 'receita' | 'transferencia';

/** O que está escrito na janela de anotar. */
export interface Rascunho {
  /** Anotação que ainda não foi enviada e está sendo corrigida. null: anotação nova. */
  id: string | null;
  tipo: TipoDeAnotacao;
  valor: number | null;
  descricao: string;
  /** null: hoje. */
  data: string | null;
  /** De onde saiu, ou onde entrou. */
  onde: Onde | null;
  /** Transferência: para qual conta foi. */
  para: string | null;
  categoriaId: string | null;
  parcelas: number;
  aPartirDa: number;
  /** null: pago se o dia já chegou. */
  pago: boolean | null;
  estorno: boolean;
  /** null: a que o fechamento do cartão manda. */
  faturaRef: string | null;
  observacao: string;
}

export const RASCUNHO_VAZIO: Rascunho = {
  id: null,
  tipo: 'despesa',
  valor: null,
  descricao: '',
  data: null,
  onde: null,
  para: null,
  categoriaId: null,
  parcelas: 1,
  aPartirDa: 1,
  pago: null,
  estorno: false,
  faturaRef: null,
  observacao: '',
};

interface Estado {
  aberta: boolean;
  /** Cada abertura é uma janela nova, limpa. */
  vez: number;
  comeco: Partial<Rascunho>;
  porFrase: boolean;
}
const loja = criarLoja<Estado>({ aberta: false, vez: 0, comeco: {}, porFrase: false });

export const useAnotar = (): Estado => useLoja(loja);

/** Abre a janela de anotar por cima de qualquer tela, já com o que se sabe. */
export function abrirAnotar(comeco: Partial<Rascunho> = {}, porFrase = false): void {
  loja.mudar((e) => ({ aberta: true, vez: e.vez + 1, comeco, porFrase }));
}
export const fecharAnotar = (): void => loja.mudar((e) => ({ ...e, aberta: false }));
