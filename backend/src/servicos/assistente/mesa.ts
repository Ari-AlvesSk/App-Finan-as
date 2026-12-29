import type { EmprestimoDoc, MensagemDoc, ReservaDoc } from '../../banco/documentos.ts';
import type { Contexto } from '../../contexto.ts';
import type { ContextoDoAssistente } from '../../dominio/assistente/tipos.ts';
import { faltaDoEmprestimo } from '../../dominio/emprestimos.ts';
import { categoriasDisponiveis } from '../conversoes.ts';
import { type Referencias, carregarReferencias } from '../referencias.ts';

/** O que o assistente tem na mão para entender uma frase: cadastros da pessoa e o fim da conversa. */
export interface Mesa {
  refs: Referencias;
  /** Só as ativas. */
  reservas: ReservaDoc[];
  /** Só os que ainda não foram quitados. */
  emprestimos: (EmprestimoDoc & { falta: number })[];
  /** Da mais antiga para a mais nova. */
  ultimas: MensagemDoc[];
  ctx: ContextoDoAssistente;
}

export const MENSAGENS_LEMBRADAS = 12;

export async function abrirMesa(c: Contexto, opcoes: { semConversa?: boolean } = {}): Promise<Mesa> {
  const { refs, extras } = await carregarReferencias<{
    todasAsRegras: { estabelecimento: string; categoria_id: string };
    reservas: ReservaDoc;
    emprestimos: EmprestimoDoc;
    pagos: { _id: string; total: number };
    ultimas: MensagemDoc;
  }>(c.d, c.pessoa, {
    extras: {
      todasAsRegras: { de: 'regras_categoria', etapas: [{ $sort: { atualizado_em: -1 } }, { $limit: 3000 }, { $project: { _id: 0, estabelecimento: 1, categoria_id: 1 } }] },
      reservas: { de: 'reservas', etapas: [{ $match: { arquivada: false } }] },
      emprestimos: { de: 'emprestimos' },
      pagos: { de: 'lancamentos', etapas: [{ $match: { emprestimo_id: { $type: 'string' }, emprestimo_papel: 'pagamento' } }, { $group: { _id: '$emprestimo_id', total: { $sum: '$valor' } } }] },
      ultimas: { de: 'mensagens', etapas: opcoes.semConversa ? [{ $match: { _id: null } }] : [{ $sort: { criado_em: -1, _id: -1 } }, { $limit: MENSAGENS_LEMBRADAS }] },
    },
  });
  const pagos = new Map(extras.pagos.map((p) => [p._id, p.total]));
  const emprestimos = extras.emprestimos
    .map((e) => ({ ...e, falta: faltaDoEmprestimo({ total: e.total, pago: pagos.get(e._id) ?? 0 }) }))
    .filter((e) => e.falta > 0)
    .sort((a, b) => b.criado_em.getTime() - a.criado_em.getTime());
  const reservas = extras.reservas.sort((a, b) => a.criado_em.getTime() - b.criado_em.getTime());
  const ultimas = extras.ultimas.sort(emOrdemDeConversa);
  const ultima = ultimas.at(-1);
  const contas = [...refs.contas.values()].filter((x) => !x.arquivada);
  return {
    refs,
    reservas,
    emprestimos,
    ultimas,
    ctx: {
      hoje: c.hoje,
      contas: contas.map((x) => ({ id: x._id, nome: x.nome, tipo: x.tipo })),
      cartoes: [...refs.cartoes.values()].filter((k) => !k.arquivado).map((k) => ({ id: k._id, nome: k.nome })),
      categorias: categoriasDisponiveis([...refs.categorias.values()]),
      regras: new Map(extras.todasAsRegras.map((r) => [r.estabelecimento, r.categoria_id])),
      reservas: reservas.map((r) => ({ id: r._id, nome: r.nome })),
      emprestimos: emprestimos.map((e) => ({ id: e._id, pessoa: e.pessoa, sentido: e.sentido })),
      contaPadraoId: contas.length === 0 ? null : refs.contaPadrao()._id,
      esperando: ultima?.autor === 'assistente' ? ultima.esperando : null,
    },
  };
}

/** A pergunta e a resposta são gravadas no mesmo instante: a da pessoa vem antes. */
export function emOrdemDeConversa(a: MensagemDoc, b: MensagemDoc): number {
  const quando = a.criado_em.getTime() - b.criado_em.getTime();
  if (quando !== 0) return quando;
  if (a.autor !== b.autor) return a.autor === 'pessoa' ? -1 : 1;
  return a._id < b._id ? -1 : 1;
}
