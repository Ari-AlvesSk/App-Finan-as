import type { CartaoDoc, ContaDoc, ImportacaoDoc, LancamentoDoc, RecorrenciaDoc } from '../banco/documentos.ts';
import type { Pedaco, SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, RespostaEnviada } from '../contrato/index.ts';
import { MESES_DE_ATRASO, type OcorrenciaDeRecorrencia, casarComRecorrencia, chaveDaOcorrencia, ocorrenciasEmAberto } from '../dominio/compromissos.ts';
import { type Data, type Mes, diasEntre, formatarDiaMes, listaDeMeses, maiorData, menorData, mesDe, somarDias, somarMeses, somarMesesNaData } from '../dominio/datas.ts';
import { formatarReais } from '../dominio/dinheiro.ts';
import { normalizarEstabelecimento } from '../dominio/estabelecimento.ts';
import {
  type FaturaPossivel,
  type JaAnotado,
  type LinhaParaComparar,
  acharRepetidas,
  classificarLinha,
  escolherFatura,
  lerParcela,
  nomeParaMostrar,
  pareceDaPropriaPessoa,
} from '../dominio/extrato.ts';
import { datasDaFatura, faturaDaCompra, restanteDaFatura } from '../dominio/fatura.ts';
import { ocorrenciaDaChave } from '../dominio/recorrencias.ts';
import { acharPeloNome } from '../dominio/assistente/carteira.ts';
import { conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { idDerivado, novoId } from '../util/ids.ts';
import { ensinaAlgo } from './aprendizado.ts';
import { refazerAutomaticas } from './automaticas.ts';
import { cicloDoCartao, importacaoParaApi, recorrenciaParaCaixa } from './conversoes.ts';
import { montarLancamento } from './lancamentos.ts';
import { RECORRENCIAS_VIVAS, type Referencias, carregarReferencias } from './referencias.ts';

type Destino = { conta: ContaDoc; cartao: null; titular: null } | { conta: null; cartao: CartaoDoc; titular: CartaoDoc };

function acharDestino(refs: Referencias, d: CorpoRecebido<'importar'>['destino']): Destino {
  if (d.cartaoId) {
    const cartao = refs.cartao(d.cartaoId);
    return { conta: null, cartao, titular: refs.titular(cartao) };
  }
  if (d.faturaRef) throw invalido({ faturaRef: 'Só arquivo de cartão tem fatura.' });
  return { conta: refs.conta(d.contaId ?? ''), cartao: null, titular: null };
}

/** Pagamento de fatura tem um nome em cada banco. Para comparar, todos viram um só. */
const PAGAMENTO = 'PAGAMENTO DE FATURA';
/** Quem paga a fatura depois do vencimento ou bem antes ainda é reconhecido. */
const FOLGA_DE_DIAS = 7;

type Anotado = Pick<
  LancamentoDoc,
  '_id' | 'tipo' | 'sentido' | 'descricao' | 'estabelecimento' | 'valor' | 'data' | 'origem' | 'parcela' | 'conta_id' | 'conta_destino_id' | 'cartao_id' | 'cartao_titular_id' | 'recorrencia_id' | 'identificador_externo'
>;

// ---------------------------------------------------------------------------
// Conferir o arquivo antes de importar
// ---------------------------------------------------------------------------

export async function analisarArquivo(c: Contexto, pedido: CorpoRecebido<'analisarArquivo'>): Promise<RespostaEnviada<'analisarArquivo'>> {
  const lidas = pedido.linhas.map((l) => ({
    ...l,
    valorPositivo: Math.abs(l.valor),
    codigo: l.identificador || null,
    lugar: normalizarEstabelecimento(l.descricao),
    parcela: pedido.destino.cartaoId ? lerParcela(l.descricao) : null,
    ...classificarLinha(l, pedido.destino.cartaoId ? 'cartao' : 'conta'),
  }));
  const datas = lidas.map((l) => l.data).sort();
  const de = datas[0] ?? c.hoje;
  const ate = datas.at(-1) ?? c.hoje;
  const codigos = [...new Set(lidas.flatMap((l) => l.codigo ?? []))];
  const parceladas = [...new Set(lidas.flatMap((l) => (l.parcela ? [l.valorPositivo] : [])))];
  const naJanela = { data: { $gte: somarDias(de, -FOLGA_DE_DIAS), $lte: somarDias(ate, FOLGA_DE_DIAS) } };

  const { refs, extras } = await carregarReferencias<{
    anotados: Anotado;
    recorrencias: RecorrenciaDoc;
    resolvidas: { recorrencia_id: string; ocorrencia: string };
    faturas: { _id: { cartao: string; ref: Mes }; total: number; pago: number };
  }>(c.d, c.pessoa, {
    estabelecimentos: lidas.map((l) => l.lugar),
    extras: {
      anotados: {
        de: 'lancamentos',
        etapas: [
          {
            $match: {
              $or: [
                naJanela,
                ...(codigos.length > 0 ? [{ identificador_externo: { $in: codigos } }] : []),
                ...(parceladas.length > 0 ? [{ 'parcela.total': { $gte: 2 }, valor: { $in: parceladas } }] : []),
              ],
            },
          },
          { $project: { tipo: 1, sentido: 1, descricao: 1, estabelecimento: 1, valor: 1, data: 1, origem: 1, parcela: 1, conta_id: 1, conta_destino_id: 1, cartao_id: 1, cartao_titular_id: 1, recorrencia_id: 1, identificador_externo: 1 } },
        ],
      },
      recorrencias: RECORRENCIAS_VIVAS,
      resolvidas: RESOLVIDAS(maiorData(somarDias(de, -31), somarMesesNaData(c.hoje, -MESES_DE_ATRASO))),
      faturas: FATURAS(somarMeses(mesDe(de), -2), somarMeses(mesDe(ate), 2)),
    },
  });
  const destino = acharDestino(refs, pedido.destino);
  const palavras = new Map(extras.recorrencias.map((r) => [r._id, r.palavras]));

  const repetidas = acharRepetidas(
    lidas.map(
      (l): LinhaParaComparar => ({
        data: l.data,
        valor: l.valorPositivo,
        sentido: l.valor < 0 ? 'saida' : 'entrada',
        estabelecimento: l.tipo === 'pagamento_fatura' ? PAGAMENTO : l.lugar,
        identificador: l.codigo,
        parcela: l.parcela,
      }),
    ),
    extras.anotados.map((a) => paraComparar(a, destino, palavras)),
  );

  let emAberto = ocorrenciasEmAberto(
    extras.recorrencias.map(recorrenciaParaCaixa),
    new Set(extras.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia))),
    maiorData(somarDias(de, -31), somarMesesNaData(c.hoje, -MESES_DE_ATRASO)),
    somarDias(ate, 31),
  );
  const faturas = faturasPossiveis(refs, extras.faturas, destino, listaDeMeses(somarMeses(mesDe(de), -2), somarMeses(mesDe(ate), 2)));

  const linhas = lidas.map((l, indice) => {
    const repetida = repetidas[indice] ?? null;
    const pagamento = l.tipo === 'pagamento_fatura';
    const interno = l.tipo === 'interno';
    const fatura = !pagamento ? null : destino.titular ? { cartaoId: destino.titular._id, ref: pedido.destino.faturaRef ?? faturaDaCompra(l.data, cicloDoCartao(destino.titular)) } : escolherFatura({ valor: l.valorPositivo, data: l.data }, citadasPrimeiro(faturas, l.descricao));
    if (fatura && !repetida) {
      // Dois pagamentos no mesmo arquivo: o segundo olha o que sobrou.
      const usada = faturas.find((f) => f.cartaoId === fatura.cartaoId && f.ref === fatura.ref);
      if (usada) usada.falta = Math.max(0, usada.falta - l.valorPositivo);
    }
    // Sem cartão cadastrado não há fatura para pagar: conta como gasto, senão ele sumiria.
    const tipo = interno || (pagamento && !fatura) ? (l.valor < 0 ? ('despesa' as const) : ('receita' as const)) : (l.tipo as 'despesa' | 'receita' | 'pagamento_fatura');
    const descricao = pagamento ? 'Pagamento de fatura' : nomeParaMostrar(l.descricao);
    const propria = !pagamento && !interno && destino.conta !== null && pareceDaPropriaPessoa(l.descricao, c.pessoa.nome);

    let contaFixa: OcorrenciaDeRecorrencia | null = null;
    if (!repetida && !interno && !propria && !l.estorno && tipo !== 'pagamento_fatura') {
      const casada = casarComRecorrencia({ descricao: l.descricao, valor: l.valorPositivo, data: l.data, tipo }, emAberto, palavras, normalizarEstabelecimento, diasEntre);
      if (casada) {
        contaFixa = emAberto.find((o) => o.recorrenciaId === casada.recorrenciaId && o.chave === casada.chave) ?? null;
        // Cada cobrança só é paga uma vez.
        emAberto = emAberto.filter((o) => o !== contaFixa);
      }
    }
    const antesDoSaldo = destino.conta !== null && l.data < destino.conta.saldo_inicial_data;
    return {
      indice,
      data: l.data,
      descricao: contaFixa?.dados.descricao ?? descricao,
      original: l.descricao,
      valor: l.valorPositivo,
      tipo,
      estorno: l.estorno,
      categoriaId: tipo === 'pagamento_fatura' ? null : (contaFixa?.dados.categoriaId ?? refs.sugerir(l.descricao, tipo)?.categoriaId ?? null),
      marcada: !repetida && !interno && !propria && !(pagamento && destino.cartao !== null),
      repetida: repetida && { certeza: repetida.certeza, descricao: repetida.descricao, data: repetida.data },
      contaFixa: contaFixa && { id: contaFixa.recorrenciaId, ocorrencia: contaFixa.chave, descricao: contaFixa.dados.descricao, valorEsperado: contaFixa.valor },
      fatura,
      faturaRef: destino.titular && tipo === 'despesa' ? (pedido.destino.faturaRef ?? faturaDaCompra(l.data, cicloDoCartao(destino.titular))) : null,
      antesDoSaldo,
      aviso: repetida
        ? repetida.valor === l.valorPositivo
          ? `Parece já anotado: ${repetida.descricao}, ${formatarDiaMes(repetida.data)}.`
          : `Já existe ${repetida.descricao} de ${formatarDiaMes(repetida.data)}, com ${formatarReais(repetida.valor)}. Se for a mesma conta, mude o valor lá.`
        : interno
          ? 'Parece dinheiro guardado ou resgatado, não um gasto.'
          : propria
            ? 'Parece dinheiro entre contas suas. Se for, anote como transferência.'
            : pagamento && destino.cartao
              ? 'É o pagamento da fatura, não uma compra. Ele entra pelo extrato da conta.'
              : pagamento && !fatura
                ? 'Parece pagamento de fatura. Cadastre o cartão para ver as compras uma a uma, sem contar em dobro.'
                : antesDoSaldo
                  ? 'É de antes do saldo inicial da conta: aparece nas análises, mas não muda o saldo.'
                  : null,
    };
  });
  return {
    linhas,
    resumo: {
      total: linhas.length,
      marcadas: linhas.filter((l) => l.marcada).length,
      repetidas: linhas.filter((l) => l.repetida).length,
      antesDoSaldo: linhas.filter((l) => l.antesDoSaldo).length,
    },
  };
}

const RESOLVIDAS = (desde: Data): Pedaco => ({
  de: 'lancamentos',
  etapas: [{ $match: { recorrencia_id: { $type: 'string' }, ocorrencia: { $gte: mesDe(desde) } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }],
});

const FATURAS = (de: Mes, ate: Mes): Pedaco => ({
  de: 'lancamentos',
  etapas: [
    { $match: { cartao_titular_id: { $type: 'string' }, fatura_ref: { $gte: de, $lte: ate } } },
    {
      $group: {
        _id: { cartao: '$cartao_titular_id', ref: '$fatura_ref' },
        total: { $sum: { $cond: [{ $eq: ['$tipo', 'despesa'] }, { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] }, 0] } },
        pago: { $sum: { $cond: [{ $eq: ['$tipo', 'pagamento_fatura'] }, '$valor', 0] } },
      },
    },
  ],
});

function paraComparar(a: Anotado, destino: Destino, palavras: ReadonlyMap<string, readonly string[]>): JaAnotado {
  const aqui = destino.conta ? a.conta_id === destino.conta._id || a.conta_destino_id === destino.conta._id : a.cartao_titular_id === destino.titular._id;
  // Transferência que chega nesta conta é uma entrada, mesmo anotada como saída da outra.
  const chegou = destino.conta !== null && a.conta_destino_id === destino.conta._id;
  return {
    id: a._id,
    descricao: a.descricao,
    data: a.data,
    valor: a.valor,
    // Na fatura do cartão, o pagamento aparece como crédito.
    sentido: chegou || (destino.titular && a.tipo === 'pagamento_fatura') ? 'entrada' : a.sentido,
    estabelecimento: a.tipo === 'pagamento_fatura' ? PAGAMENTO : a.estabelecimento,
    identificador: a.identificador_externo,
    parcela: a.parcela,
    apelidos: a.recorrencia_id === null ? [] : (palavras.get(a.recorrencia_id) ?? []).map(normalizarEstabelecimento),
    feitoAMao: a.origem !== 'importacao',
    automatico: a.origem === 'recorrencia',
    emOutroLugar: !aqui,
  };
}

type FaturaDoCartao = FaturaPossivel & { nome: string };

function faturasPossiveis(
  refs: Referencias,
  valores: readonly { _id: { cartao: string; ref: Mes }; total: number; pago: number }[],
  destino: Destino,
  meses: readonly Mes[],
): FaturaDoCartao[] {
  if (destino.conta === null) return [];
  const { instituicao } = destino.conta;
  const porChave = new Map(valores.map((v) => [`${v._id.cartao}|${v._id.ref}`, v]));
  return [...refs.cartoes.values()]
    .filter((k) => k.titular_id === null)
    .flatMap((k) =>
      meses.map((ref) => {
        const v = porChave.get(`${k._id}|${ref}`) ?? { total: 0, pago: 0 };
        const { vencimento } = datasDaFatura(ref, cicloDoCartao(k));
        return { cartaoId: k._id, nome: k.nome, ref, vencimento, falta: restanteDaFatura(v), total: v.total, citado: k.instituicao !== null && k.instituicao === instituicao };
      }),
    );
}

/** O nome do cartão na linha vale mais do que o banco da conta. */
function citadasPrimeiro(faturas: readonly FaturaDoCartao[], descricao: string): FaturaPossivel[] {
  const cartao = acharPeloNome(descricao, faturas, (f) => f.nome);
  return cartao ? faturas.map((f) => ({ ...f, citado: f.nome === cartao.nome })) : [...faturas];
}

// ---------------------------------------------------------------------------
// Importar
// ---------------------------------------------------------------------------

export async function importar(c: Contexto, pedido: CorpoRecebido<'importar'>): Promise<{ importacao: ReturnType<typeof importacaoParaApi>; repetida: boolean }> {
  const lugares = pedido.linhas.map((l) => normalizarEstabelecimento(l.original || l.descricao));
  const ids = [...new Set(pedido.linhas.flatMap((l) => l.contaFixa?.id ?? []))];
  const { refs, extras } = await carregarReferencias<{ feita: ImportacaoDoc; recorrencias: RecorrenciaDoc; resolvidas: { recorrencia_id: string; ocorrencia: string } }>(c.d, c.pessoa, {
    estabelecimentos: lugares,
    extras: {
      feita: { de: 'importacoes', etapas: [{ $match: { _id: pedido.id } }] },
      recorrencias: { de: 'recorrencias', etapas: [{ $match: { _id: { $in: ids }, apagada: false } }] },
      resolvidas: { de: 'lancamentos', etapas: [{ $match: { recorrencia_id: { $in: ids } } }, { $project: { _id: 0, recorrencia_id: 1, ocorrencia: 1 } }] },
    },
  });
  const [feita] = extras.feita;
  if (feita) return { importacao: importacaoParaApi(feita), repetida: true };

  const destino = acharDestino(refs, pedido.destino);
  const recorrencias = new Map(extras.recorrencias.map((r) => [r._id, r]));
  const resolvidas = new Set(extras.resolvidas.map((x) => chaveDaOcorrencia(x.recorrencia_id, x.ocorrencia)));
  const corrigidas = new Map<string, string>();
  const valorNovo = new Map<string, { data: Data; valor: number }>();

  const docs = pedido.linhas.map((l, i): SemDono<LancamentoDoc> => {
    const naLinha = <T>(fazer: () => T): T => {
      try {
        return fazer();
      } catch (erro) {
        throw invalido({ [`linhas.${i}`]: (erro as Error).message }, `Linha ${i + 1} (${l.descricao}): ${(erro as Error).message}`);
      }
    };
    const comum = {
      _id: idDerivado('importacao', c.d.usuarioId, pedido.id, i),
      descricao: l.descricao,
      estabelecimento: lugares[i] ?? '',
      valor: l.valor,
      data: l.data,
      origem: 'importacao' as const,
      importacao_id: pedido.id,
      identificador_externo: l.identificador || null,
      criado_em: c.agora,
    };
    if (l.tipo === 'pagamento_fatura') {
      return naLinha(() => {
        const cartao = destino.titular ?? (l.fatura ? refs.titular(refs.cartao(l.fatura.cartaoId, { arquivado: true })) : null);
        if (!cartao) throw new Error('escolha qual fatura foi paga.');
        if (l.data > c.hoje) throw new Error('um pagamento não pode ter data que ainda não chegou.');
        const ref = l.fatura?.ref ?? pedido.destino.faturaRef ?? faturaDaCompra(l.data, cicloDoCartao(cartao));
        return montarLancamento({ ...comum, estabelecimento: normalizarEstabelecimento(l.descricao), tipo: 'pagamento_fatura', sentido: 'saida', situacao: 'pago', conta_id: destino.conta?._id ?? null, cartao_titular_id: cartao._id, fatura_ref: ref });
      });
    }
    const { tipo } = l;
    if (tipo === 'receita' && destino.cartao) throw invalido({ [`linhas.${i}`]: 'No cartão só existe compra ou estorno.' });
    const sugerida = refs.sugerir(l.original || l.descricao, tipo)?.categoriaId ?? null;
    const categoriaId = l.categoriaId ? naLinha(() => refs.categoria(l.categoriaId ?? '', tipo)._id) : sugerida;
    let contaFixa: { id: string; chave: string } | null = null;
    if (l.contaFixa) {
      const rec = recorrencias.get(l.contaFixa.id);
      if (!rec) throw naoEncontrada('Uma das contas fixas');
      const chave = chaveDaOcorrencia(rec._id, l.contaFixa.ocorrencia);
      // Já paga por outro caminho, ou duas linhas para a mesma cobrança: entra como gasto comum.
      if (rec.tipo === tipo && !l.estorno && !resolvidas.has(chave) && ocorrenciaDaChave(recorrenciaParaCaixa(rec), l.contaFixa.ocorrencia)) {
        resolvidas.add(chave);
        contaFixa = { id: rec._id, chave: l.contaFixa.ocorrencia };
        const anterior = valorNovo.get(rec._id);
        if (rec.valor_variavel && (!anterior || anterior.data <= l.data)) valorNovo.set(rec._id, { data: l.data, valor: l.valor });
      }
    }
    if (l.categoriaId && categoriaId && categoriaId !== sugerida && !contaFixa && ensinaAlgo(comum.estabelecimento)) corrigidas.set(comum.estabelecimento, categoriaId);
    return montarLancamento({
      ...comum,
      tipo,
      sentido: tipo === 'receita' || l.estorno ? 'entrada' : 'saida',
      situacao: destino.cartao ? 'na_fatura' : l.data <= c.hoje ? 'pago' : 'pendente',
      conta_id: destino.conta?._id ?? null,
      cartao_id: destino.cartao?._id ?? null,
      cartao_titular_id: destino.titular?._id ?? null,
      fatura_ref: destino.titular ? (l.faturaRef ?? pedido.destino.faturaRef ?? faturaDaCompra(l.data, cicloDoCartao(destino.titular))) : null,
      categoria_id: categoriaId,
      recorrencia_id: contaFixa?.id ?? null,
      ocorrencia: contaFixa?.chave ?? null,
    });
  });

  const soma = (sentido: 'entrada' | 'saida') => docs.reduce((s, x) => s + (x.sentido === sentido ? x.valor : 0), 0);
  const importacao: SemDono<ImportacaoDoc> = {
    _id: pedido.id,
    nome_do_arquivo: pedido.nomeDoArquivo,
    formato: pedido.formato,
    conta_id: destino.conta?._id ?? null,
    cartao_id: destino.cartao?._id ?? null,
    quantidade: docs.length,
    entradas: soma('entrada'),
    saidas: soma('saida'),
    de: docs.reduce((m, x) => menorData(m, x.data), docs[0]?.data ?? c.hoje),
    ate: docs.reduce((m, x) => maiorData(m, x.data), docs[0]?.data ?? c.hoje),
    criado_em: c.agora,
    desfeita_em: null,
  };
  try {
    await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      await d.importacoes.inserir(importacao);
      await d.lancamentos.inserirVarios(docs);
      await d.recorrencias.atualizarCadaUm([...valorNovo].map(([id, { valor }]) => ({ id, mudanca: { $set: { valor } } })));
      for (const [estabelecimento, categoria_id] of [...corrigidas].slice(0, MAXIMO_DE_REGRAS)) {
        await d.regras_categoria.mudar({ estabelecimento }, { $set: { categoria_id, atualizado_em: c.agora } }, { criar: true, aoCriar: { _id: novoId(), criado_em: c.agora } });
      }
    });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const ja = await c.d.importacoes.porId(pedido.id);
    if (ja) return { importacao: importacaoParaApi(ja), repetida: true };
    throw conflito('Uma das contas fixas foi paga em outro aparelho agora mesmo. Confira o arquivo de novo.');
  }
  return { importacao: importacaoParaApi({ ...importacao, usuario_id: c.d.usuarioId }), repetida: false };
}

const MAXIMO_DE_REGRAS = 60;

export async function listarImportacoes(c: Contexto): Promise<RespostaEnviada<'listarImportacoes'>> {
  return { importacoes: (await c.d.importacoes.achar({}, { sort: { criado_em: -1 }, limit: 100 })).map(importacaoParaApi) };
}

/** Tira tudo o que entrou por aquele arquivo, mesmo o que a pessoa editou depois. */
export async function desfazerImportacao(c: Contexto, id: string): Promise<{ apagados: number }> {
  const apagados = await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const antes = await d.importacoes.porId(id);
    if (!antes) throw naoEncontrada('Essa importação');
    if (antes.desfeita_em) throw conflito('Essa importação já foi desfeita.');
    await d.importacoes.atualizarUm({ _id: id }, { $set: { desfeita_em: c.agora } });
    return d.lancamentos.apagarVarios({ importacao_id: id });
  });
  // Conta fixa automática que tinha sido paga pelo arquivo volta a ser anotada pelo app.
  await refazerAutomaticas(c);
  return { apagados };
}

