import * as z from 'zod';
import { cor, icone, identificador, identificadorOuNulo, instante, texto } from './base.ts';

export const grupoDeOrcamento = z.enum(['necessidade', 'desejo', 'poupanca']);

export const categoria = z.object({
  id: identificador,
  nome: z.string(),
  tipo: z.enum(['despesa', 'receita']),
  icone,
  cor,
  /** Grupo da regra 50/30/20. Só nas de gasto. */
  grupo: grupoDeOrcamento.nullable(),
  /** Categoria mãe. Só existe um nível. */
  maeId: identificadorOuNulo,
  arquivada: z.boolean(),
  /** "Outros" e "Outras entradas" não podem ser apagadas nem arquivadas. */
  fixa: z.boolean(),
});
export type Categoria = z.infer<typeof categoria>;

export const listaDeCategorias = z.object({ categorias: z.array(categoria) });

export const novaCategoria = z.strictObject({
  id: identificador.optional(),
  nome: texto(40),
  tipo: z.enum(['despesa', 'receita']),
  icone,
  /** Filha usa a cor da mãe. */
  cor: cor.optional(),
  grupo: grupoDeOrcamento.nullish(),
  maeId: identificador.nullish(),
});
export const mudancaDeCategoria = z.strictObject({
  nome: texto(40).optional(),
  icone: icone.optional(),
  cor: cor.optional(),
  grupo: grupoDeOrcamento.optional(),
  maeId: identificador.nullish(),
  arquivada: z.boolean().optional(),
});

export const regraAprendida = z.object({
  id: identificador,
  estabelecimento: z.string(),
  categoriaId: identificador,
  atualizadaEm: instante,
});
export const listaDeRegras = z.object({ regras: z.array(regraAprendida) });
export const aplicarRegra = z.strictObject({ estabelecimento: texto(80), categoriaId: identificador });
export const quantidadeAlterada = z.object({ alterados: z.int() });
