import type { CartaoDoc, LancamentoDoc, RecorrenciaDoc } from '../banco/documentos.ts';
import type { SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import { type DadosDaRecorrencia, MESES_DE_ATRASO, chaveDaOcorrencia } from '../dominio/compromissos.ts';
import { type Data, mesDe, somarMesesNaData } from '../dominio/datas.ts';
import { faturaDaCompra } from '../dominio/fatura.ts';
import { type Ocorrencia, gerarOcorrencias } from '../dominio/recorrencias.ts';
import { idDerivado } from '../util/ids.ts';
import { cicloDoCartao, recorrenciaParaCaixa } from './conversoes.ts';
import { montarLancamento } from './lancamentos.ts';
import { RECORRENCIAS_VIVAS } from './referencias.ts';

/** O id sai sempre igual para a mesma cobrança: nem dois pedidos juntos criam duas. */
export const idDaOcorrencia = (usuarioId: string, recorrenciaId: string, chave: string): string =>
  idDerivado('ocorrencia', usuarioId, recorrenciaId, chave);

export function lancamentoDaOcorrencia(
  c: Pick<Contexto, 'agora' | 'd'>,
  rec: RecorrenciaDoc,
  o: Ocorrencia<DadosDaRecorrencia>,
  p: { valor: number; data: Data; contaId: string | null; cartao: CartaoDoc | null; titular: CartaoDoc | null },
): SemDono<LancamentoDoc> {
  return montarLancamento({
    _id: idDaOcorrencia(c.d.usuarioId, rec._id, o.chave),
    tipo: rec.tipo,
    sentido: rec.tipo === 'receita' ? 'entrada' : 'saida',
    descricao: o.dados.descricao,
    valor: p.valor,
    data: p.data,
    situacao: p.cartao ? 'na_fatura' : 'pago',
    conta_id: p.cartao ? null : p.contaId,
    cartao_id: p.cartao?._id ?? null,
    cartao_titular_id: p.titular?._id ?? null,
    fatura_ref: p.titular ? faturaDaCompra(p.data, cicloDoCartao(p.titular)) : null,
    categoria_id: o.dados.categoriaId,
    origem: 'recorrencia',
    recorrencia_id: rec._id,
    ocorrencia: o.chave,
    criado_em: c.agora,
  });
}

/**
 * O servidor dorme, então não existe agendador: na primeira leitura do dia, lança o que já devia
 * estar lançado. Vale para conta marcada como automática e para toda conta fixa no cartão.
 */
export async function garantirAutomaticas(c: Contexto): Promise<void> {
  if (c.pessoa.recorrencias_processadas_em === c.hoje) return;
  const versao = c.pessoa.recorrencias_versao;
  const desde = somarMesesNaData(c.hoje, -MESES_DE_ATRASO);
  const r = await c.d.juntar<{ recorrencias: RecorrenciaDoc; cartoes: CartaoDoc; resolvidas: { recorrencia_id: string; ocorrencia: string } }>({
    recorrencias: RECORRENCIAS_VIVAS,
    cartoes: { de: 'cartoes' },
    resolvidas: {
      de: 'lancamentos',
      etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }],
    },
  });
  const resolvidas = new Set(r.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia)));
  const cartoes = new Map(r.cartoes.map((k) => [k._id, k]));

  const novos: SemDono<LancamentoDoc>[] = [];
  for (const rec of r.recorrencias) {
    for (const o of gerarOcorrencias(recorrenciaParaCaixa(rec), desde, c.hoje)) {
      const { cartaoId, contaId } = o.dados;
      const valor = o.valorDaExcecao ?? o.dados.valor;
      if (o.pulada || valor === null || resolvidas.has(chaveDaOcorrencia(rec._id, o.chave))) continue;
      if (cartaoId === null) {
        if (rec.automatica) novos.push(lancamentoDaOcorrencia(c, rec, o, { valor, data: o.data, contaId, cartao: null, titular: null }));
        continue;
      }
      const cartao = cartoes.get(cartaoId);
      const titular = cartao?.titular_id ? cartoes.get(cartao.titular_id) : cartao;
      if (cartao && titular) novos.push(lancamentoDaOcorrencia(c, rec, o, { valor, data: o.data, contaId: null, cartao, titular }));
    }
  }
  await c.d.lancamentos.inserirNovos(novos);
  await c.app.banco.acessos.marcarRecorrencias(c.pessoa._id, versao, c.hoje);
  c.pessoa.recorrencias_processadas_em = c.hoje;
}

/** As contas fixas mudaram: lança agora o que já devia estar lançado. */
export async function refazerAutomaticas(c: Contexto): Promise<void> {
  const nova = await c.app.banco.acessos.refazerRecorrencias(c.pessoa._id);
  c.pessoa.recorrencias_processadas_em = null;
  if (nova) c.pessoa.recorrencias_versao = nova.recorrencias_versao;
  await garantirAutomaticas(c);
}
