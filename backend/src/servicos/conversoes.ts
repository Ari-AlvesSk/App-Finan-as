import type { CartaoDoc, CategoriaDoc, ContaDoc, EmprestimoDoc, ImportacaoDoc, LancamentoDoc, MovimentoDeReservaDoc, RecorrenciaDoc, ReservaDoc } from '../banco/documentos.ts';
import type { Cartao, Categoria, Conta, Cor, Emprestimo, Icone, Lancamento, Reserva } from '../contrato/index.ts';
import type { Data } from '../dominio/datas.ts';
import { cronogramaDoEmprestimo, faltaDoEmprestimo } from '../dominio/emprestimos.ts';
import { CHAVE_OUTRAS_RECEITAS, CHAVE_OUTROS } from '../dominio/categoriasPadrao.ts';
import type { CategoriaDisponivel } from '../dominio/categorizacao.ts';
import type { DadosDaRecorrencia, RecorrenciaParaCaixa } from '../dominio/compromissos.ts';
import type { CicloDoCartao } from '../dominio/fatura.ts';
import type { Versao } from '../dominio/recorrencias.ts';
import { progressoDaReserva } from '../dominio/reservas.ts';

/** Do jeito que está no banco para o jeito que a API mostra (e para o domínio). */

export function lancamentoParaApi(l: LancamentoDoc): Lancamento {
  return {
    id: l._id,
    tipo: l.tipo,
    sentido: l.sentido,
    descricao: l.descricao,
    valor: l.valor,
    data: l.data,
    situacao: l.situacao,
    contaId: l.conta_id,
    contaDestinoId: l.conta_destino_id,
    cartaoId: l.cartao_id,
    faturaRef: l.fatura_ref,
    categoriaId: l.categoria_id,
    observacao: l.observacao,
    origem: l.origem,
    parcela: l.parcela
      ? { grupoId: l.parcela.grupo_id, numero: l.parcela.numero, total: l.parcela.total, dataDaCompra: l.parcela.data_da_compra }
      : null,
    recorrencia: l.recorrencia_id && l.ocorrencia ? { id: l.recorrencia_id, ocorrencia: l.ocorrencia } : null,
    emprestimoId: l.emprestimo_id,
    importacaoId: l.importacao_id,
    revisar: l.revisar,
    motivoRevisar: l.motivo_revisar,
    criadoEm: l.criado_em.toISOString(),
  };
}

export function contaParaApi(c: ContaDoc, extra: { saldo: number; guardado: number; padrao: boolean }): Conta {
  return {
    id: c._id,
    nome: c.nome,
    tipo: c.tipo,
    instituicao: c.instituicao,
    cor: c.cor as Cor | null,
    saldo: extra.saldo,
    saldoInicial: c.saldo_inicial,
    saldoInicialData: c.saldo_inicial_data,
    incluirNoSaldo: c.incluir_no_saldo,
    guardado: extra.guardado,
    arquivada: c.arquivada,
    padrao: extra.padrao,
    criadaEm: c.criado_em.toISOString(),
  };
}

export function cartaoParaApi(c: CartaoDoc): Cartao {
  return {
    id: c._id,
    nome: c.nome,
    instituicao: c.instituicao,
    cor: c.cor as Cor | null,
    final: c.final,
    limite: c.limite,
    diaFechamento: c.dia_fechamento,
    diaVencimento: c.dia_vencimento,
    compraNoFechamentoEntra: c.compra_no_fechamento_entra,
    titularId: c.titular_id,
    contaPagamentoId: c.conta_pagamento_id,
    arquivado: c.arquivado,
    criadoEm: c.criado_em.toISOString(),
  };
}

export const categoriaFixa = (c: Pick<CategoriaDoc, 'chave'>): boolean => c.chave === CHAVE_OUTROS || c.chave === CHAVE_OUTRAS_RECEITAS;

export function categoriaParaApi(c: CategoriaDoc): Categoria {
  return {
    id: c._id,
    nome: c.nome,
    tipo: c.tipo,
    icone: c.icone as Icone,
    cor: c.cor as Cor,
    grupo: c.grupo,
    maeId: c.mae_id,
    arquivada: c.arquivada,
    fixa: categoriaFixa(c),
  };
}

export function reservaParaApi(r: ReservaDoc, hoje: Data): Reserva {
  return {
    id: r._id,
    nome: r.nome,
    icone: r.icone as Icone,
    cor: r.cor as Cor,
    meta: r.meta,
    dataDaMeta: r.data_da_meta,
    contaId: r.conta_id,
    guardado: r.guardado,
    ...progressoDaReserva({ meta: r.meta, dataDaMeta: r.data_da_meta, guardado: r.guardado }, hoje),
    arquivada: r.arquivada,
    criadaEm: r.criado_em.toISOString(),
  };
}

export const movimentoParaApi = (m: MovimentoDeReservaDoc) => ({
  id: m._id,
  tipo: m.tipo,
  valor: m.valor,
  data: m.data,
  observacao: m.observacao,
  criadoEm: m.criado_em.toISOString(),
});

export function emprestimoParaApi(e: EmprestimoDoc, pago: number, hoje: Data): Emprestimo {
  const falta = faltaDoEmprestimo({ total: e.total, pago });
  const proxima = cronogramaDoEmprestimo({ total: e.total, parcelas: e.parcelas, previsao: e.previsao, pago }).find((p) => p.falta > 0) ?? null;
  return {
    id: e._id,
    sentido: e.sentido,
    pessoa: e.pessoa,
    valor: e.valor,
    total: e.total,
    parcelas: e.parcelas,
    data: e.data,
    previsao: e.previsao,
    contaId: e.conta_id,
    observacao: e.observacao,
    pago,
    falta,
    quitado: falta === 0,
    atrasado: proxima?.data != null && proxima.data < hoje,
    proxima: proxima ? { numero: proxima.numero, data: proxima.data, falta: proxima.falta } : null,
    criadoEm: e.criado_em.toISOString(),
  };
}

export const importacaoParaApi = (i: ImportacaoDoc) => ({
  id: i._id,
  nomeDoArquivo: i.nome_do_arquivo,
  formato: i.formato,
  contaId: i.conta_id,
  cartaoId: i.cartao_id,
  quantidade: i.quantidade,
  entradas: i.entradas,
  saidas: i.saidas,
  de: i.de,
  ate: i.ate,
  criadaEm: i.criado_em.toISOString(),
  desfeitaEm: i.desfeita_em?.toISOString() ?? null,
});

export const cicloDoCartao = (c: CartaoDoc): CicloDoCartao => ({
  diaFechamento: c.dia_fechamento,
  diaVencimento: c.dia_vencimento,
  compraNoFechamentoEntra: c.compra_no_fechamento_entra,
});

/** Versões da conta fixa, da mais antiga para a atual, do jeito que o domínio lê. */
export function recorrenciaParaCaixa(r: RecorrenciaDoc): RecorrenciaParaCaixa {
  const versao = (v: Omit<RecorrenciaDoc['anteriores'][number], 'ate'>, ate: Data | null): Versao<DadosDaRecorrencia> => ({
    frequencia: v.frequencia,
    intervaloMeses: v.intervalo_meses,
    regra: v.regra,
    inicio: v.inicio,
    ate,
    dados: {
      descricao: v.descricao,
      valor: v.valor,
      valorVariavel: v.valor_variavel,
      contaId: v.conta_id,
      cartaoId: v.cartao_id,
      categoriaId: v.categoria_id,
    },
  });
  return {
    id: r._id,
    tipo: r.tipo,
    fim: r.fim,
    excecoes: r.excecoes,
    versoes: [...r.anteriores.map((v) => versao(v, v.ate)), versao(r, null)],
  };
}

export const categoriasDisponiveis = (categorias: readonly CategoriaDoc[]): CategoriaDisponivel[] =>
  categorias.map((c) => ({ id: c._id, nome: c.nome, tipo: c.tipo, chave: c.chave, arquivada: c.arquivada }));
