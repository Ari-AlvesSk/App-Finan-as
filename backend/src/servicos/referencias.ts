import type { CartaoDoc, CategoriaDoc, ContaDoc, RegraDeCategoriaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa, Pedaco } from '../banco/escopo.ts';
import type { UsuarioDoc } from '../banco/documentos.ts';
import { CHAVE_OUTRAS_RECEITAS, CHAVE_OUTROS } from '../dominio/categoriasPadrao.ts';
import { type Sugestao, sugerirCategoria } from '../dominio/categorizacao.ts';
import { conflito, invalido, naoEncontrada, naoEncontrado } from '../util/erros.ts';
import { categoriasDisponiveis } from './conversoes.ts';

/**
 * O MongoDB não tem chave estrangeira. Toda conta, cartão ou categoria que chega de fora passa por
 * aqui antes de ser gravada: precisa existir e ser da pessoa. A de outra pessoa simplesmente não
 * aparece, então a resposta é "não encontrada".
 */
export class Referencias {
  readonly contas: ReadonlyMap<string, ContaDoc>;
  readonly cartoes: ReadonlyMap<string, CartaoDoc>;
  readonly categorias: ReadonlyMap<string, CategoriaDoc>;
  readonly regras: ReadonlyMap<string, string>;
  readonly #contaPadraoId: string | null;

  constructor(dados: { contas: ContaDoc[]; cartoes: CartaoDoc[]; categorias: CategoriaDoc[]; regras?: RegraDeCategoriaDoc[] }, pessoa: Pick<UsuarioDoc, 'conta_padrao_id'>) {
    this.contas = new Map(dados.contas.map((x) => [x._id, x]));
    this.cartoes = new Map(dados.cartoes.map((x) => [x._id, x]));
    this.categorias = new Map([...dados.categorias].sort((a, b) => a.ordem - b.ordem).map((x) => [x._id, x]));
    this.regras = new Map((dados.regras ?? []).map((r) => [r.estabelecimento, r.categoria_id]));
    this.#contaPadraoId = pessoa.conta_padrao_id;
  }

  conta(id: string, opcoes: { arquivada?: boolean } = {}): ContaDoc {
    const conta = this.contas.get(id);
    if (!conta) throw naoEncontrada('Essa conta');
    if (conta.arquivada && !opcoes.arquivada) throw conflito(`A conta ${conta.nome} está arquivada. Reative em Contas para usar.`);
    return conta;
  }

  cartao(id: string, opcoes: { arquivado?: boolean } = {}): CartaoDoc {
    const cartao = this.cartoes.get(id);
    if (!cartao) throw naoEncontrado('Esse cartão');
    if (cartao.arquivado && !opcoes.arquivado) throw conflito(`O cartão ${cartao.nome} está arquivado. Reative em Cartões para usar.`);
    return cartao;
  }

  /** Quem é o dono da fatura: o próprio cartão ou o titular, se for adicional. */
  titular(cartao: CartaoDoc): CartaoDoc {
    return cartao.titular_id === null ? cartao : (this.cartoes.get(cartao.titular_id) ?? cartao);
  }

  categoria(id: string, tipo: 'despesa' | 'receita', opcoes: { arquivada?: boolean } = {}): CategoriaDoc {
    const categoria = this.categorias.get(id);
    if (!categoria) throw naoEncontrada('Essa categoria');
    if (categoria.tipo !== tipo) {
      throw invalido({ categoriaId: tipo === 'despesa' ? 'Essa categoria é de entradas. Escolha uma de gastos.' : 'Essa categoria é de gastos. Escolha uma de entradas.' });
    }
    if (categoria.arquivada && !opcoes.arquivada) throw conflito(`A categoria ${categoria.nome} está arquivada. Escolha outra.`);
    return categoria;
  }

  /** A conta principal, ou a primeira ativa se ela foi arquivada. */
  contaPadrao(): ContaDoc {
    const principal = this.#contaPadraoId ? this.contas.get(this.#contaPadraoId) : undefined;
    if (principal && !principal.arquivada) return principal;
    for (const conta of this.contas.values()) if (!conta.arquivada) return conta;
    throw invalido({ contaId: 'Você ainda não tem conta ativa. Crie uma em Contas.' });
  }

  sugerir(descricao: string, tipo: 'despesa' | 'receita'): Sugestao | null {
    return sugerirCategoria(descricao, tipo, categoriasDisponiveis([...this.categorias.values()]), this.regras);
  }

  categoriaOutros(tipo: 'despesa' | 'receita'): string | null {
    const chave = tipo === 'despesa' ? CHAVE_OUTROS : CHAVE_OUTRAS_RECEITAS;
    for (const categoria of this.categorias.values()) if (categoria.chave === chave) return categoria._id;
    return null;
  }
}

/** Contas fixas que ainda valem. As apagadas só existem para o histórico. */
export const RECORRENCIAS_VIVAS: Pedaco = { de: 'recorrencias', etapas: [{ $match: { apagada: false } }] };

/** Os cadastros usados em quase toda gravação, numa consulta só. */
export async function carregarReferencias<E extends Record<string, unknown> = Record<never, never>>(
  d: DadosDaPessoa,
  pessoa: Pick<UsuarioDoc, 'conta_padrao_id'>,
  opcoes: { estabelecimentos?: readonly string[]; extras?: { [K in keyof E]: Pedaco } } = {},
): Promise<{ refs: Referencias; extras: { [K in keyof E]: E[K][] } }> {
  const nomes = [...new Set(opcoes.estabelecimentos ?? [])].filter((n) => n !== '');
  const extras = (opcoes.extras ?? {}) as Record<string, Pedaco>;
  const r = (await d.juntar<Record<string, unknown>>({
    contas: { de: 'contas' },
    cartoes: { de: 'cartoes' },
    categorias: { de: 'categorias' },
    ...(nomes.length > 0 ? { regras: { de: 'regras_categoria', etapas: [{ $match: { estabelecimento: { $in: nomes } } }] } } : {}),
    ...extras,
  })) as Record<string, unknown[]>;
  return {
    refs: new Referencias(
      {
        contas: r['contas'] as ContaDoc[],
        cartoes: r['cartoes'] as CartaoDoc[],
        categorias: r['categorias'] as CategoriaDoc[],
        regras: (r['regras'] ?? []) as RegraDeCategoriaDoc[],
      },
      pessoa,
    ),
    extras: Object.fromEntries(Object.keys(extras).map((k) => [k, r[k] ?? []])) as { [K in keyof E]: E[K][] },
  };
}
