import type { LancamentoDoc, PropostaGuardada, RecorrenciaDoc } from '../../banco/documentos.ts';
import type { Pedaco } from '../../banco/escopo.ts';
import type { Contexto } from '../../contexto.ts';
import type { DadosDaProposta } from '../../contrato/index.ts';
import type { OpcaoDeResposta, Pendencia, PropostaDoMotor } from '../../dominio/assistente/tipos.ts';
import { MESES_DE_ATRASO, casarComRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../../dominio/compromissos.ts';
import { type Data, type Mes, diasEntre, formatarDiaMes, maiorData, mesDe, nomeDoMes, somarDias, somarMesesNaData } from '../../dominio/datas.ts';
import { formatarReais } from '../../dominio/dinheiro.ts';
import { normalizarEstabelecimento } from '../../dominio/estabelecimento.ts';
import { mesmoNome } from '../../dominio/extrato.ts';
import { faturaDaCompra, restanteDaFatura } from '../../dominio/fatura.ts';
import { novoId } from '../../util/ids.ts';
import { cicloDoCartao, recorrenciaParaCaixa } from '../conversoes.ts';
import { RECORRENCIAS_VIVAS } from '../referencias.ts';
import type { Mesa } from './mesa.ts';

/** Transforma o que o motor (ou a IA) entendeu nos cartões que a pessoa confirma. Nada é salvo aqui. */

export type Rascunho = { dados: DadosDaProposta; pendencia: Pendencia | null; formaInformada: boolean };

export function doMotor(p: PropostaDoMotor): Rascunho {
  const { pendencia } = p;
  switch (p.tipo) {
    case 'lancamento': {
      const { tipo, ...l } = p.lancamento;
      return { dados: { tipo: 'lancamento', natureza: tipo, ...l, contaFixa: null }, pendencia, formaInformada: p.formaInformada };
    }
    case 'transferencia':
      return { dados: { tipo: 'transferencia', ...p.transferencia }, pendencia, formaInformada: true };
    case 'recorrencia': {
      const { tipo, ...r } = p.recorrencia;
      return { dados: { tipo: 'recorrencia', natureza: tipo, ...r, valorVariavel: false }, pendencia, formaInformada: true };
    }
    case 'pagamento_fatura':
      return { dados: { tipo: 'pagamento_fatura', ...p.pagamento, faturaRef: null }, pendencia, formaInformada: p.formaInformada };
    case 'reserva': {
      const { tipo, ...m } = p.movimento;
      return { dados: { tipo: 'reserva', ...m, movimento: tipo }, pendencia, formaInformada: true };
    }
    case 'emprestimo':
      return { dados: { tipo: 'emprestimo', ...p.emprestimo }, pendencia, formaInformada: true };
    case 'pagamento_emprestimo':
      return { dados: { tipo: 'pagamento_emprestimo', ...p.pagamento }, pendencia, formaInformada: true };
  }
}

type ValoresPorFatura = Map<string, { ref: Mes; falta: number }[]>;

const FATURAS: Pedaco = {
  de: 'lancamentos',
  etapas: [
    { $match: { cartao_titular_id: { $type: 'string' } } },
    {
      $group: {
        _id: { cartao: '$cartao_titular_id', ref: '$fatura_ref' },
        total: { $sum: { $cond: [{ $eq: ['$tipo', 'despesa'] }, { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] }, 0] } },
        pago: { $sum: { $cond: [{ $eq: ['$tipo', 'pagamento_fatura'] }, '$valor', 0] } },
      },
    },
  ],
};

/** Quanto falta em cada fatura, da mais antiga para a mais nova. */
export async function faltaNasFaturas(c: Contexto): Promise<ValoresPorFatura> {
  const { faturas } = await c.d.juntar<{ faturas: { _id: { cartao: string; ref: Mes }; total: number; pago: number } }>({ faturas: FATURAS });
  const saida: ValoresPorFatura = new Map();
  for (const f of faturas) {
    const falta = restanteDaFatura(f);
    if (falta > 0) saida.set(f._id.cartao, [...(saida.get(f._id.cartao) ?? []), { ref: f._id.ref, falta }]);
  }
  for (const lista of saida.values()) lista.sort((a, b) => (a.ref < b.ref ? -1 : 1));
  return saida;
}

/** "Paguei a fatura": a mais antiga em aberto. Se só houver a que ainda recebe compras, é ela. */
export function faturaParaPagar(mesa: Mesa, cartaoId: string | null, faltas: ValoresPorFatura, hoje: Data): { ref: Mes; falta: number } | null {
  const cartao = cartaoId === null ? undefined : mesa.refs.cartoes.get(cartaoId);
  if (!cartao) return null;
  const titular = mesa.refs.titular(cartao);
  const atual = faturaDaCompra(hoje, cicloDoCartao(titular));
  return (faltas.get(titular._id) ?? []).find((f) => f.ref <= atual) ?? null;
}

/** A conta que costuma pagar este cartão, se a pessoa escolheu uma. */
export function contaQuePaga(mesa: Mesa, cartaoId: string | null): string | null {
  const cartao = cartaoId === null ? undefined : mesa.refs.cartoes.get(cartaoId);
  const id = cartao ? mesa.refs.titular(cartao).conta_pagamento_id : null;
  return id !== null && mesa.refs.contas.get(id)?.arquivada === false ? id : null;
}

interface Achados {
  iguais: LancamentoDoc[];
  parecidos: LancamentoDoc[];
  recorrencias: RecorrenciaDoc[];
  resolvidas: { recorrencia_id: string; ocorrencia: string }[];
}

async function procurar(c: Contexto, rascunhos: readonly Rascunho[]): Promise<Achados> {
  const lancamentos = rascunhos.flatMap(({ dados }) => (dados.tipo === 'lancamento' ? [dados] : []));
  if (lancamentos.length === 0) return { iguais: [], parecidos: [], recorrencias: [], resolvidas: [] };
  const datas = lancamentos.map((l) => l.data).sort();
  const desde = maiorData(somarDias(datas[0] ?? c.hoje, -31), somarMesesNaData(c.hoje, -MESES_DE_ATRASO));
  return c.d.juntar<{ [K in keyof Achados]: Achados[K][number] }>({
    // O último gasto em cada um desses lugares, para sugerir onde foi pago.
    iguais: {
      de: 'lancamentos',
      etapas: [
        { $match: { estabelecimento: { $in: [...new Set(lancamentos.map((l) => normalizarEstabelecimento(l.descricao)))] }, tipo: { $in: ['despesa', 'receita'] } } },
        { $sort: { estabelecimento: 1, data: -1 } },
        { $group: { _id: { lugar: '$estabelecimento', tipo: '$tipo' }, doc: { $first: '$$ROOT' } } },
        { $replaceRoot: { newRoot: '$doc' } },
      ],
    },
    parecidos: { de: 'lancamentos', etapas: [{ $match: { $or: lancamentos.map((l) => ({ data: l.data, tipo: l.natureza, valor: l.valor })) } }, { $limit: 100 }] },
    recorrencias: RECORRENCIAS_VIVAS,
    resolvidas: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }] },
  });
}

export async function prepararPropostas(c: Contexto, mesa: Mesa, rascunhos: readonly Rascunho[]): Promise<PropostaGuardada[]> {
  const comFatura = rascunhos.some((r) => r.dados.tipo === 'pagamento_fatura');
  const [achados, faltas] = await Promise.all([procurar(c, rascunhos), comFatura ? faltaNasFaturas(c) : new Map() as ValoresPorFatura]);
  const palavras = new Map(achados.recorrencias.map((r) => [r._id, r.palavras]));
  const resolvidas = new Set(achados.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia)));
  const usadas = new Set<string>();

  return rascunhos.map(({ dados: originais, pendencia, formaInformada }) => {
    let dados = originais;
    let parecido: PropostaGuardada['parecido'] = null;
    if (dados.tipo === 'lancamento') {
      const l = dados;
      const lugar = normalizarEstabelecimento(l.descricao);
      const igual = achados.iguais.find((x) => x.estabelecimento === lugar && x.tipo === l.natureza);
      if (!formaInformada && pendencia === null) dados = { ...l, ...ondeFoiDaUltimaVez(mesa, l, igual) };

      if (!l.estorno && l.pago && l.parcelas === null) {
        const emAberto = ocorrenciasEmAberto(achados.recorrencias.map(recorrenciaParaCaixa), new Set([...resolvidas, ...usadas]), maiorData(somarDias(l.data, -31), somarMesesNaData(c.hoje, -MESES_DE_ATRASO)), somarDias(l.data, 31));
        const casada = casarComRecorrencia({ descricao: l.descricao, valor: l.valor, data: l.data, tipo: l.natureza }, emAberto, palavras, normalizarEstabelecimento, diasEntre);
        const o = casada && emAberto.find((x) => x.recorrenciaId === casada.recorrenciaId && x.chave === casada.chave);
        if (casada && o) {
          usadas.add(chaveDaOcorrencia(o.recorrenciaId, o.chave));
          dados = {
            ...dados,
            contaFixa: { id: o.recorrenciaId, ocorrencia: o.chave, descricao: casada.descricao },
            categoriaId: o.dados.categoriaId ?? dados.categoriaId,
            ...(!formaInformada && pendencia === null ? formaDaRecorrencia(mesa, o.dados) : {}),
          };
        }
      }
      const outro = achados.parecidos.find((x) => x.data === l.data && x.valor === l.valor && x.tipo === l.natureza && (x.sentido === 'entrada') === (l.estorno || l.natureza === 'receita') && mesmoNome(x.estabelecimento, lugar));
      if (outro) parecido = { id: outro._id, descricao: outro.descricao, valor: outro.valor, data: outro.data };
    }
    if (dados.tipo === 'pagamento_fatura') {
      dados = { ...dados, faturaRef: faturaParaPagar(mesa, dados.cartaoId, faltas, c.hoje)?.ref ?? null };
      if (!formaInformada) dados = { ...dados, contaId: contaQuePaga(mesa, dados.cartaoId) ?? dados.contaId };
    }
    return { id: novoId(), estado: 'aberta', titulo: tituloDaProposta(dados, mesa, faltas), dados, pendencia, parecido, resultadoId: null };
  });
}

type Lancamento = Extract<DadosDaProposta, { tipo: 'lancamento' }>;

function ondeFoiDaUltimaVez(mesa: Mesa, l: Lancamento, igual: LancamentoDoc | undefined): Partial<Pick<Lancamento, 'contaId' | 'cartaoId'>> {
  if (igual?.cartao_id && l.natureza === 'despesa' && mesa.refs.cartoes.get(igual.cartao_id)?.arquivado === false) return { contaId: null, cartaoId: igual.cartao_id };
  if (igual?.conta_id && l.parcelas === null && mesa.refs.contas.get(igual.conta_id)?.arquivada === false) return { contaId: igual.conta_id, cartaoId: null };
  return {};
}

function formaDaRecorrencia(mesa: Mesa, o: { contaId: string | null; cartaoId: string | null }): Partial<Pick<Lancamento, 'contaId' | 'cartaoId'>> {
  if (o.cartaoId && mesa.refs.cartoes.get(o.cartaoId)?.arquivado === false) return { contaId: null, cartaoId: o.cartaoId };
  if (o.contaId && mesa.refs.contas.get(o.contaId)?.arquivada === false) return { contaId: o.contaId, cartaoId: null };
  return {};
}

/** Uma linha que diz tudo: "Gasto de R$ 50,00: Mercado". */
export function tituloDaProposta(d: DadosDaProposta, mesa: Mesa, faltas: ValoresPorFatura = new Map()): string {
  const conta = (id: string | null) => (id === null ? null : (mesa.refs.contas.get(id)?.nome ?? null));
  const valor = 'valor' in d && d.valor !== null ? formatarReais(d.valor) : null;
  switch (d.tipo) {
    case 'lancamento': {
      const nome = d.estorno ? 'Estorno' : d.natureza === 'receita' ? 'Entrada' : d.parcelas ? 'Compra' : 'Gasto';
      return `${nome} de ${valor}${d.parcelas ? ` em ${d.parcelas.quantidade}x` : ''}${d.descricao === nome ? '' : `: ${d.descricao}`}`;
    }
    case 'transferencia':
      return `Transferir ${valor}${conta(d.deContaId) ? ` de ${conta(d.deContaId)}` : ''}${conta(d.paraContaId) ? ` para ${conta(d.paraContaId)}` : ''}`;
    case 'recorrencia':
      return `${d.natureza === 'receita' ? 'Renda' : d.assinatura ? 'Assinatura' : 'Conta fixa'} de ${valor}: ${d.descricao}`;
    case 'pagamento_fatura': {
      const cartao = d.cartaoId === null ? undefined : mesa.refs.cartoes.get(d.cartaoId);
      const titular = cartao && mesa.refs.titular(cartao);
      const falta = titular && faltas.get(titular._id)?.find((f) => f.ref === d.faturaRef)?.falta;
      const quanto = valor ?? (falta ? formatarReais(falta) : null);
      return `Pagar fatura${cartao ? ` ${cartao.nome}` : ''}${d.faturaRef ? ` de ${nomeDoMes(d.faturaRef, false)}` : ''}${quanto ? `: ${quanto}` : ''}`;
    }
    case 'reserva': {
      const nome = mesa.reservas.find((r) => r._id === d.reservaId)?.nome;
      return d.movimento === 'guardar' ? `Guardar ${valor}${nome ? ` em ${nome}` : ''}` : `Retirar ${valor}${nome ? ` de ${nome}` : ''}`;
    }
    case 'emprestimo':
      return d.sentido === 'emprestei' ? `Emprestei ${valor} para ${d.pessoa}` : `Peguei ${valor} emprestado: ${d.pessoa}`;
    case 'pagamento_emprestimo': {
      const e = mesa.emprestimos.find((x) => x._id === d.emprestimoId);
      return e?.sentido === 'emprestei' ? `${e.pessoa} me devolveu ${valor}` : `Devolvi ${valor}${e ? ` para ${e.pessoa}` : ''}`;
    }
    case 'apagar':
      return `Apagar ${d.descricao} de ${valor}, ${formatarDiaMes(d.data, mesa.ctx.hoje)}`;
  }
}

/** A pessoa escolheu uma das opções que faltavam ("no cartão", "a segunda"). */
export async function aplicarEscolha(c: Contexto, mesa: Mesa, p: PropostaGuardada, opcao: Pick<OpcaoDeResposta, 'contaId' | 'cartaoId' | 'reservaId'>): Promise<PropostaGuardada> {
  let { dados } = p;
  let faltas: ValoresPorFatura = new Map();
  switch (dados.tipo) {
    case 'lancamento':
    case 'recorrencia':
      dados = { ...dados, contaId: opcao.contaId, cartaoId: opcao.cartaoId };
      break;
    case 'transferencia':
      dados = dados.deContaId === null ? { ...dados, deContaId: opcao.contaId } : { ...dados, paraContaId: opcao.contaId };
      break;
    case 'pagamento_fatura':
      faltas = await faltaNasFaturas(c);
      if (opcao.cartaoId) {
        const contaId = dados.contaId === mesa.ctx.contaPadraoId ? (contaQuePaga(mesa, opcao.cartaoId) ?? dados.contaId) : dados.contaId;
        dados = { ...dados, contaId, cartaoId: opcao.cartaoId, faturaRef: faturaParaPagar(mesa, opcao.cartaoId, faltas, c.hoje)?.ref ?? null };
      }
      else dados = { ...dados, contaId: opcao.contaId };
      break;
    case 'reserva':
      dados = { ...dados, reservaId: opcao.reservaId };
      break;
    case 'emprestimo':
    case 'pagamento_emprestimo':
      dados = { ...dados, contaId: opcao.contaId };
      break;
    case 'apagar':
      break;
  }
  return { ...p, dados, pendencia: null, titulo: tituloDaProposta(dados, mesa, faltas) };
}

/** Propõe apagar um lançamento. Compra parcelada sai inteira: é o que a pessoa enxerga como "a compra". */
export async function propostaDeApagar(c: Contexto, doc: LancamentoDoc, soEstaParcela = false): Promise<PropostaGuardada> {
  let dados: Extract<DadosDaProposta, { tipo: 'apagar' }> = {
    tipo: 'apagar',
    lancamentoId: doc._id,
    descricao: doc.descricao,
    valor: doc.valor,
    data: doc.data,
    escopo: 'esta',
    parcelas: null,
  };
  if (doc.parcela && !soEstaParcela) {
    const grupo = await c.d.lancamentos.achar({ 'parcela.grupo_id': doc.parcela.grupo_id }, { projection: { valor: 1 } });
    dados = { ...dados, valor: grupo.reduce((s, x) => s + x.valor, 0), data: doc.parcela.data_da_compra, escopo: 'todas', parcelas: grupo.length };
  }
  const titulo = `Apagar ${dados.descricao} de ${formatarReais(dados.valor)}${dados.parcelas ? ` em ${dados.parcelas}x` : ''}, ${formatarDiaMes(dados.data, c.hoje)}`;
  return { id: novoId(), estado: 'aberta', titulo, dados, pendencia: null, parecido: null, resultadoId: null };
}
