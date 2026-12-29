import type { DadosDaPessoa } from '../banco/escopo.ts';
import { novoId } from '../util/ids.ts';

/** Nomes que não dizem onde foi. Aprender com eles jogaria tudo na mesma categoria. */
const GENERICOS =
  /^(?:|GASTO|GASTOS|COMPRA|COMPRAS|PAGAMENTO|PIX|BOLETO|ENTRADA|CONTA|DESPESA|RECEITA|TRANSFERENCIA|TED|DOC|DEBITO|CREDITO|CARTAO|DINHEIRO|OUTROS|OUTRO|DIVERSOS|TESTE|VALOR|CONTA FIXA|RENDA)$/;

export const ensinaAlgo = (estabelecimento: string): boolean => estabelecimento.length >= 2 && !GENERICOS.test(estabelecimento);

export interface Aprendizado {
  estabelecimento: string;
  categoriaId: string;
  antigos: number;
}

/**
 * A pessoa escolheu uma categoria diferente da que o app sugeriu: guarda para as próximas vezes e
 * conta quantos lançamentos antigos do mesmo lugar estão em outra categoria.
 */
export async function aprender(
  d: DadosDaPessoa,
  p: { estabelecimento: string; categoriaId: string; tipo: 'despesa' | 'receita'; menos: readonly string[]; agora: Date },
): Promise<Aprendizado | null> {
  if (!ensinaAlgo(p.estabelecimento)) return null;
  await d.regras_categoria.mudar(
    { estabelecimento: p.estabelecimento },
    { $set: { categoria_id: p.categoriaId, atualizado_em: p.agora } },
    { criar: true, aoCriar: { _id: novoId(), criado_em: p.agora } },
  );
  const antigos = await d.lancamentos.contar({
    estabelecimento: p.estabelecimento,
    tipo: p.tipo,
    categoria_id: { $ne: p.categoriaId },
    _id: { $nin: [...p.menos] },
  });
  return { estabelecimento: p.estabelecimento, categoriaId: p.categoriaId, antigos };
}
