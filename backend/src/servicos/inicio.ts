import type { LancamentoDoc } from '../banco/documentos.ts';
import type { Pedaco } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, Pessoa, ResumoDaFatura, RespostaEnviada } from '../contrato/index.ts';
import { type Mes, mesDe, somarMeses, somarMesesNaData } from '../dominio/datas.ts';
import { avaliarLimite } from '../dominio/planejamento.ts';
import { conflito, invalido } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { pessoaParaApi } from './autenticacao.ts';
import { refazerAutomaticas } from './automaticas.ts';
import { montarAvisos } from './avisos.ts';
import { faturasDoCartao, lancamentosIniciais, montarCartao } from './cartoes.ts';
import { conferirInstituicao, guardadoNaConta } from './contas.ts';
import { contaParaApi, lancamentoParaApi } from './conversoes.ts';
import { maisNovoPrimeiro } from './lancamentos.ts';
import { type Panorama, carregarPanorama, compromissosAte, contasDoMes } from './panorama.ts';
import { limiteGeral, montarPorDia } from './planejamento.ts';
import { montarRecorrencia } from './recorrencias.ts';
import { carregarReferencias } from './referencias.ts';

const PARA_REVISAR: Pedaco = { de: 'lancamentos', etapas: [{ $match: { revisar: true } }, { $count: 'total' }] };

export async function verAvisos(c: Contexto): Promise<RespostaEnviada<'avisos'>> {
  const mes = mesDe(c.hoje);
  const p = await carregarPanorama<{ revisar: { total: number } }>(c, { meses: { de: mes, ate: mes }, extras: { revisar: PARA_REVISAR } });
  return { hoje: c.hoje, avisos: montarAvisos(p, c, p.extras.revisar[0]?.total ?? 0) };
}

/** Faturas que importam agora: as que faltam pagar e a que está recebendo compras. */
function faturasAgora(p: Panorama, c: Contexto): ResumoDaFatura[] {
  const previsto = compromissosAte(p, c.hoje, somarMesesNaData(c.hoje, 3)).previstoNasFaturas;
  return p.cartoes
    .filter((k) => k.titular_id === null)
    .flatMap((k) => {
      const f = faturasDoCartao(p, k, previsto, c.hoje);
      return k.arquivado ? f.emAberto : [...f.emAberto, f.atual];
    })
    .sort((a, b) => (a.vencimento < b.vencimento ? -1 : a.vencimento > b.vencimento ? 1 : 0));
}

export async function verInicio(c: Contexto, mes: Mes = mesDe(c.hoje)): Promise<RespostaEnviada<'inicio'>> {
  const agora = mesDe(c.hoje);
  const anterior = somarMeses(mes, -1);
  const p = await carregarPanorama<{ revisar: { total: number }; ultimos: LancamentoDoc }>(c, {
    meses: { de: anterior < agora ? anterior : agora, ate: mes > agora ? mes : agora },
    extras: {
      revisar: PARA_REVISAR,
      ultimos: {
        de: 'lancamentos',
        etapas: [{ $match: { data: { $lte: c.hoje }, tipo: { $in: ['despesa', 'receita'] } } }, { $sort: { data: -1, criado_em: -1, _id: -1 } }, { $limit: 6 }],
      },
    },
  });
  const doMes = contasDoMes(p, c, mes);
  const antes = contasDoMes(p, c, anterior);
  const limite = limiteGeral(p);
  const { porCategoria: _, ...gastos } = doMes.gastos;
  const viva = (tipo: 'despesa' | 'receita') => p.recorrencias.some((r) => r.tipo === tipo);
  return {
    hoje: c.hoje,
    mes,
    saldo: p.saldo,
    contas: p.contas
      .filter((x) => !x.arquivada)
      .map((x) => contaParaApi(x, { saldo: p.saldos.get(x._id) ?? 0, guardado: guardadoNaConta(p.reservas, x._id), padrao: x._id === c.pessoa.conta_padrao_id })),
    gastos: { ...gastos, ateHoje: mes === agora ? doMes.gastosAteODia : doMes.gastos.total, mesAnterior: antes.gastos.total, mesAnteriorAteHoje: mes === agora ? antes.gastosAteODia : antes.gastos.total },
    entradas: doMes.entradas,
    limite: limite === null ? null : avaliarLimite(limite, doMes.gastos.total),
    porDia: montarPorDia(p, c.hoje),
    avisos: montarAvisos(p, c, p.extras.revisar[0]?.total ?? 0),
    faturas: faturasAgora(p, c),
    ultimos: p.extras.ultimos.sort(maisNovoPrimeiro).map(lancamentoParaApi),
    passos: {
      renda: viva('receita') || p.extras.ultimos.some((l) => l.tipo === 'receita'),
      contasFixas: viva('despesa'),
      cartao: p.cartoes.length > 0,
      limite: p.limites.length > 0,
      lancamento: p.extras.ultimos.some((l) => l.origem !== 'sistema'),
    },
  };
}

/** Tudo o que a pessoa contou nos primeiros passos entra de uma vez, ou nada entra. */
export async function fazerPrimeirosPassos(c: Contexto, p: CorpoRecebido<'primeirosPassos'>): Promise<{ pessoa: Pessoa; criadas: number }> {
  if (c.pessoa.primeiros_passos_feitos) throw conflito('Você já passou por aqui. Mude o que quiser em cada tela.');
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  const conta = p.conta ? refs.contaPadrao() : null;
  const cartao = p.cartao ? montarCartao(c, refs, p.cartao) : null;
  const iniciais = cartao ? lancamentosIniciais(c, refs, cartao, p.cartao?.faturasEmAndamento ?? []) : [];
  const recorrencias = p.recorrencias.map((r) => montarRecorrencia(c, refs, r));
  if (new Set(recorrencias.map((r) => r._id)).size !== recorrencias.length) throw invalido({ recorrencias: 'Há contas repetidas na lista.' });

  const pessoa = await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    if (conta && p.conta) {
      await d.contas.atualizarUm(
        { _id: conta._id },
        {
          $set: {
            saldo_inicial: p.conta.saldo,
            saldo_inicial_data: c.hoje,
            ...(p.conta.nome === undefined ? {} : { nome: p.conta.nome }),
            ...(p.conta.instituicao === undefined ? {} : { instituicao: conferirInstituicao(p.conta.instituicao) }),
            atualizado_em: c.agora,
          },
        },
      );
    }
    if (cartao) await d.cartoes.inserir(cartao);
    await d.lancamentos.inserirVarios(iniciais);
    await d.recorrencias.inserirVarios(recorrencias);
    if (p.limiteMensal !== undefined) {
      await d.limites.mudar({ categoria_id: null }, { $set: { valor: p.limiteMensal, atualizado_em: c.agora } }, { criar: true, aoCriar: { _id: novoId(), criado_em: c.agora } });
    }
    // Só o primeiro pedido vale, mesmo com dois ao mesmo tempo.
    const nova = await t.acessos.terminarPrimeirosPassos(c.pessoa._id, c.agora);
    if (!nova) throw conflito('Você já passou por aqui. Mude o que quiser em cada tela.');
    return nova;
  });
  c.pessoa = pessoa;
  await refazerAutomaticas(c);
  return { pessoa: pessoaParaApi(pessoa, c.agora), criadas: recorrencias.length };
}
