import * as z from 'zod';
import type {
  CartaoDoc, CategoriaDoc, ContaDoc, DocDaPessoa, EmprestimoDoc, ImportacaoDoc, LancamentoDoc, LimiteDoc, MovimentoDeReservaDoc,
  RecorrenciaDoc, RegraDeCategoriaDoc, ReservaDoc,
} from '../banco/documentos.ts';
import type { SemDono } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import { CORES, ICONES, dataTexto as dia, mesTexto as mes } from '../contrato/base.ts';
import type { RespostaEnviada } from '../contrato/index.ts';
import { fusoValido } from '../dominio/datas.ts';
import { ErroDaApi, conflito, ehRepetido } from '../util/erros.ts';
import { idDerivado } from '../util/ids.ts';
import { refazerAutomaticas } from './automaticas.ts';

/**
 * "Baixar meus dados" e "restaurar". A cópia leva tudo o que é da pessoa, sem senha, chave nem
 * sessão. Na volta, cada id vira outro: a cópia entra em qualquer conta sem esbarrar na antiga.
 */

const VERSAO = 1;

const semDono = <T extends DocDaPessoa>({ usuario_id: _, ...doc }: T): SemDono<T> => doc;

export async function baixarDados(c: Contexto): Promise<RespostaEnviada<'baixarDados'>> {
  const { d, pessoa } = c;
  const [contas, cartoes, categorias, regras, lancamentos, recorrencias] = await Promise.all([
    d.contas.achar(), d.cartoes.achar(), d.categorias.achar(), d.regras_categoria.achar(), d.lancamentos.achar({}, { sort: { data: 1 } }), d.recorrencias.achar(),
  ]);
  const [limites, reservas, movimentos, emprestimos, importacoes, mensagens, sessoes] = await Promise.all([
    d.limites.achar(), d.reservas.achar(), d.movimentos_reserva.achar(), d.emprestimos.achar(), d.importacoes.achar(),
    d.mensagens.achar({}, { projection: { autor: 1, texto: 1, criado_em: 1 } }), c.app.banco.acessos.sessoesDaPessoa(pessoa._id, c.agora),
  ]);
  return {
    formato: 'controle-de-gastos',
    versao: VERSAO,
    geradaEm: c.agora.toISOString(),
    pessoa: {
      nome: pessoa.nome,
      email: pessoa.email,
      fuso: pessoa.fuso,
      tema: pessoa.tema,
      mes_do_cartao: pessoa.mes_do_cartao,
      esconder_valores: pessoa.esconder_valores,
      conta_padrao_id: pessoa.conta_padrao_id,
      criado_em: pessoa.criado_em,
    },
    contas: contas.map(semDono),
    cartoes: cartoes.map(semDono),
    categorias: categorias.map(semDono),
    regras: regras.map(semDono),
    limites: limites.map(semDono),
    reservas: reservas.map(semDono),
    movimentos: movimentos.map(semDono),
    emprestimos: emprestimos.map(semDono),
    recorrencias: recorrencias.map(semDono),
    importacoes: importacoes.map(semDono),
    lancamentos: lancamentos.map(semDono),
    // Só para a pessoa ler. Não voltam na restauração.
    conversa: mensagens.map((m) => ({ autor: m.autor, texto: m.texto, em: m.criado_em })),
    aparelhos: sessoes.map((s) => ({ aparelho: s.aparelho, entrou_em: s.criado_em, usado_em: s.usado_em })),
  };
}

// ---------------------------------------------------------------------------
// Formato conferido na volta
// ---------------------------------------------------------------------------

const id = z.uuid();
const idOuNulo = id.nullable();
const quando = z.iso.datetime().transform((t) => new Date(t));
const linha = z.string().max(200);
const nota = z.string().max(1000).nullable();
const inteiro = z.int().min(-99_999_999_999).max(99_999_999_999);
const positivo = inteiro.min(1);
const datas = { criado_em: quando, atualizado_em: quando };

const conta: z.ZodType<SemDono<ContaDoc>> = z.strictObject({
  _id: id, nome: linha, tipo: z.enum(['corrente', 'poupanca', 'dinheiro', 'vale', 'investimento', 'outra']), instituicao: linha.nullable(), cor: linha.nullable(),
  saldo_inicial: inteiro, saldo_inicial_data: dia, incluir_no_saldo: z.boolean(), arquivada: z.boolean(), ...datas,
});
const cartao: z.ZodType<SemDono<CartaoDoc>> = z.strictObject({
  _id: id, nome: linha, instituicao: linha.nullable(), cor: linha.nullable(), final: linha.nullable(), limite: positivo.nullable(),
  dia_fechamento: z.int().min(1).max(31), dia_vencimento: z.int().min(1).max(31), compra_no_fechamento_entra: z.boolean(), titular_id: idOuNulo,
  conta_pagamento_id: idOuNulo, arquivado: z.boolean(), ...datas,
});
const categoria: z.ZodType<SemDono<CategoriaDoc>> = z.strictObject({
  _id: id, nome: linha, tipo: z.enum(['despesa', 'receita']), chave: linha.nullable(), icone: z.enum(ICONES), cor: z.enum(CORES),
  grupo: z.enum(['necessidade', 'desejo', 'poupanca']).nullable(), mae_id: idOuNulo, arquivada: z.boolean(), ordem: z.number(), ...datas,
});
const regra: z.ZodType<SemDono<RegraDeCategoriaDoc>> = z.strictObject({ _id: id, estabelecimento: linha, categoria_id: id, ...datas });
const limite: z.ZodType<SemDono<LimiteDoc>> = z.strictObject({ _id: id, categoria_id: idOuNulo, valor: positivo, ...datas });
const reserva: z.ZodType<SemDono<ReservaDoc>> = z.strictObject({
  _id: id, nome: linha, icone: z.enum(ICONES), cor: z.enum(CORES), meta: positivo.nullable(), data_da_meta: dia.nullable(), conta_id: idOuNulo,
  guardado: inteiro.min(0), arquivada: z.boolean(), ...datas,
});
const movimento: z.ZodType<SemDono<MovimentoDeReservaDoc>> = z.strictObject({
  _id: id, reserva_id: id, tipo: z.enum(['guardar', 'retirar']), valor: positivo, data: dia, observacao: nota, inicial: z.boolean(), criado_em: quando,
});
const emprestimo: z.ZodType<SemDono<EmprestimoDoc>> = z.strictObject({
  _id: id, sentido: z.enum(['peguei', 'emprestei']), pessoa: linha, valor: positivo, total: positivo, parcelas: z.int().min(1).max(360), data: dia,
  previsao: dia.nullable(), conta_id: idOuNulo, observacao: nota, ...datas,
});
const versao = {
  descricao: linha, valor: positivo.nullable(), valor_variavel: z.boolean(), conta_id: idOuNulo, cartao_id: idOuNulo, categoria_id: idOuNulo,
  frequencia: z.enum(['semanal', 'quinzenal', 'mensal', 'meses', 'anual']), intervalo_meses: z.int().min(1).max(60).nullable(),
  regra: z
    .union([
      z.strictObject({ tipo: z.literal('dia_do_mes'), dia: z.int().min(1).max(31) }),
      z.strictObject({ tipo: z.literal('dia_util'), ordem: z.int().min(1).max(23), contarSabado: z.boolean() }),
    ])
    .nullable(),
  inicio: dia,
};
const ocorrencia = z.union([mes, dia]);
const recorrencia: z.ZodType<SemDono<RecorrenciaDoc>> = z.strictObject({
  _id: id, ...versao, tipo: z.enum(['despesa', 'receita']), fim: dia.nullable(), assinatura: z.boolean(), automatica: z.boolean(), palavras: z.array(linha).max(50),
  observacao: nota, anteriores: z.array(z.strictObject({ ...versao, ate: dia })).max(200),
  excecoes: z.array(z.strictObject({ ocorrencia, pulada: z.boolean(), valor: positivo.nullable(), data: dia.nullable() })).max(2000), apagada: z.boolean(), ...datas,
});
const importacao: z.ZodType<SemDono<ImportacaoDoc>> = z.strictObject({
  _id: id, nome_do_arquivo: linha, formato: z.enum(['csv', 'ofx', 'xlsx', 'pdf']), conta_id: idOuNulo, cartao_id: idOuNulo, quantidade: z.int().min(0),
  entradas: z.int().min(0), saidas: z.int().min(0), de: dia, ate: dia, criado_em: quando, desfeita_em: quando.nullable(),
});
const lancamento: z.ZodType<SemDono<LancamentoDoc>> = z
  .strictObject({
    _id: id, tipo: z.enum(['despesa', 'receita', 'transferencia', 'pagamento_fatura', 'emprestimo', 'ajuste']), sentido: z.enum(['entrada', 'saida']), descricao: linha,
    estabelecimento: linha, valor: positivo, data: dia, situacao: z.enum(['pago', 'pendente', 'na_fatura']), conta_id: idOuNulo, conta_destino_id: idOuNulo,
    cartao_id: idOuNulo, cartao_titular_id: idOuNulo, fatura_ref: mes.nullable(), categoria_id: idOuNulo, observacao: nota,
    origem: z.enum(['manual', 'assistente', 'recorrencia', 'importacao', 'captura', 'sistema']),
    parcela: z.strictObject({ grupo_id: id, numero: z.int().min(1).max(360), total: z.int().min(1).max(360), data_da_compra: dia }).nullable(),
    recorrencia_id: idOuNulo, ocorrencia: ocorrencia.nullable(), emprestimo_id: idOuNulo, emprestimo_papel: z.enum(['inicial', 'pagamento']).nullable(),
    importacao_id: idOuNulo, identificador_externo: linha.nullable(), revisar: z.boolean(), motivo_revisar: linha.nullable(), ...datas,
  })
  .refine((l) => (l.situacao === 'na_fatura') === (l.cartao_id !== null) && (l.cartao_id === null || (l.cartao_titular_id !== null && l.fatura_ref !== null)), 'cartão')
  .refine((l) => l.tipo !== 'pagamento_fatura' || (l.cartao_titular_id !== null && l.fatura_ref !== null), 'fatura')
  .refine((l) => l.tipo !== 'transferencia' || (l.conta_id !== null && l.conta_destino_id !== null), 'transferência')
  .refine((l) => (l.recorrencia_id === null) === (l.ocorrencia === null) && (l.emprestimo_id === null) === (l.emprestimo_papel === null), 'ligação');

const copia = z.object({
  pessoa: z.object({
    fuso: linha, tema: z.enum(['automatico', 'claro', 'escuro']), mes_do_cartao: z.enum(['compra', 'fatura']), esconder_valores: z.boolean(), conta_padrao_id: idOuNulo,
  }),
  contas: z.array(conta).min(1).max(500),
  cartoes: z.array(cartao).max(500),
  categorias: z.array(categoria).max(1000),
  regras: z.array(regra).max(20_000),
  limites: z.array(limite).max(1000),
  reservas: z.array(reserva).max(1000),
  movimentos: z.array(movimento).max(20_000),
  emprestimos: z.array(emprestimo).max(2000),
  recorrencias: z.array(recorrencia).max(2000),
  importacoes: z.array(importacao).max(5000),
  lancamentos: z.array(lancamento).max(40_000),
});

const estragada = () => new ErroDaApi(400, 'dados_invalidos', 'Este arquivo está incompleto ou foi alterado. Baixe a cópia de novo e tente outra vez.');

/** Troca os ids e confere que tudo o que é citado está mesmo no arquivo. */
function trocarIds(dados: z.output<typeof copia>, usuarioId: string): z.output<typeof copia> {
  const novo = (antigo: string) => idDerivado('restaurar', usuarioId, antigo);
  const mapa = (lista: readonly { _id: string }[]) => {
    const existe = new Set(lista.map((x) => x._id));
    if (existe.size !== lista.length) throw estragada();
    return (antigo: string): string => {
      if (!existe.has(antigo)) throw estragada();
      return novo(antigo);
    };
  };
  const nulo = (trocar: (antigo: string) => string) => (antigo: string | null) => (antigo === null ? null : trocar(antigo));
  // Cartão adicional só tem titular, e subcategoria só tem principal: nunca uma corrente nem um círculo.
  const umNivel = <T extends { _id: string }>(lista: readonly T[], acima: (x: T) => string | null) => {
    const deBaixo = new Set(lista.filter((x) => acima(x) !== null).map((x) => x._id));
    if (lista.some((x) => deBaixo.has(acima(x) ?? ''))) throw estragada();
  };
  umNivel(dados.cartoes, (x) => x.titular_id);
  umNivel(dados.categorias, (x) => x.mae_id);
  const daConta = mapa(dados.contas);
  const doCartao = mapa(dados.cartoes);
  const daCategoria = mapa(dados.categorias);
  const daReserva = mapa(dados.reservas);
  const doEmprestimo = mapa(dados.emprestimos);
  const daRecorrencia = mapa(dados.recorrencias);
  const daImportacao = mapa(dados.importacoes);
  const v = <T extends { conta_id: string | null; cartao_id: string | null; categoria_id: string | null }>(x: T): T => ({
    ...x, conta_id: nulo(daConta)(x.conta_id), cartao_id: nulo(doCartao)(x.cartao_id), categoria_id: nulo(daCategoria)(x.categoria_id),
  });
  const guardado = new Map<string, number>();
  for (const m of dados.movimentos) guardado.set(m.reserva_id, (guardado.get(m.reserva_id) ?? 0) + (m.tipo === 'guardar' ? m.valor : -m.valor));
  if ([...guardado.values()].some((g) => g < 0)) throw estragada();
  return {
    pessoa: { ...dados.pessoa, conta_padrao_id: nulo(daConta)(dados.pessoa.conta_padrao_id) },
    contas: dados.contas.map((x) => ({ ...x, _id: novo(x._id) })),
    cartoes: dados.cartoes.map((x) => ({ ...x, _id: novo(x._id), titular_id: nulo(doCartao)(x.titular_id), conta_pagamento_id: nulo(daConta)(x.conta_pagamento_id) })),
    categorias: dados.categorias.map((x) => ({ ...x, _id: novo(x._id), mae_id: nulo(daCategoria)(x.mae_id) })),
    regras: dados.regras.map((x) => ({ ...x, _id: novo(x._id), categoria_id: daCategoria(x.categoria_id) })),
    limites: dados.limites.map((x) => ({ ...x, _id: novo(x._id), categoria_id: nulo(daCategoria)(x.categoria_id) })),
    reservas: dados.reservas.map((x) => ({ ...x, _id: novo(x._id), conta_id: nulo(daConta)(x.conta_id), guardado: guardado.get(x._id) ?? 0 })),
    movimentos: dados.movimentos.map((x) => ({ ...x, _id: novo(x._id), reserva_id: daReserva(x.reserva_id) })),
    emprestimos: dados.emprestimos.map((x) => ({ ...x, _id: novo(x._id), conta_id: nulo(daConta)(x.conta_id) })),
    recorrencias: dados.recorrencias.map((x) => ({ ...v(x), _id: novo(x._id), anteriores: x.anteriores.map(v) })),
    importacoes: dados.importacoes.map((x) => ({ ...x, _id: novo(x._id), conta_id: nulo(daConta)(x.conta_id), cartao_id: nulo(doCartao)(x.cartao_id) })),
    lancamentos: dados.lancamentos.map((x) => ({
      ...v(x),
      _id: novo(x._id),
      conta_destino_id: nulo(daConta)(x.conta_destino_id),
      cartao_titular_id: nulo(doCartao)(x.cartao_titular_id),
      parcela: x.parcela && { ...x.parcela, grupo_id: novo(x.parcela.grupo_id) },
      recorrencia_id: nulo(daRecorrencia)(x.recorrencia_id),
      emprestimo_id: nulo(doEmprestimo)(x.emprestimo_id),
      importacao_id: nulo(daImportacao)(x.importacao_id),
    })),
  };
}

export async function restaurarDados(c: Contexto, arquivo: unknown): Promise<RespostaEnviada<'restaurarDados'>> {
  const vazia = await Promise.all([
    c.d.lancamentos.existe({}), c.d.cartoes.existe({}), c.d.recorrencias.existe({}), c.d.reservas.existe({}), c.d.emprestimos.existe({}),
  ]);
  if (vazia.some(Boolean)) {
    throw conflito('Só dá para restaurar numa conta sem nada anotado, para não misturar. Crie uma conta nova com outro e-mail e restaure nela.');
  }
  const lida = copia.safeParse(arquivo);
  if (!lida.success) throw estragada();
  const dados = trocarIds(lida.data, c.pessoa._id);
  const { pessoa } = dados;
  const ativas = dados.contas.filter((x) => !x.arquivada);
  if (ativas.length === 0) throw estragada();
  const padrao = ativas.find((x) => x._id === pessoa.conta_padrao_id) ?? ativas[0];

  try {
    await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      // A conta e as categorias do cadastro dão lugar às da cópia.
      for (const colecao of [d.contas, d.categorias, d.regras_categoria, d.limites, d.importacoes, d.lixeira]) await colecao.apagarVarios({});
      await d.contas.inserirVarios(dados.contas);
      await d.cartoes.inserirVarios(dados.cartoes);
      await d.categorias.inserirVarios(dados.categorias);
      await d.regras_categoria.inserirVarios(dados.regras);
      await d.limites.inserirVarios(dados.limites);
      await d.reservas.inserirVarios(dados.reservas);
      await d.movimentos_reserva.inserirVarios(dados.movimentos);
      await d.emprestimos.inserirVarios(dados.emprestimos);
      await d.recorrencias.inserirVarios(dados.recorrencias);
      await d.importacoes.inserirVarios(dados.importacoes);
      await d.lancamentos.inserirVarios(dados.lancamentos);
      const nova = await t.acessos.mudarPessoa(c.pessoa._id, {
        $set: {
          fuso: fusoValido(pessoa.fuso) ? pessoa.fuso : c.pessoa.fuso,
          tema: pessoa.tema,
          mes_do_cartao: pessoa.mes_do_cartao,
          esconder_valores: pessoa.esconder_valores,
          conta_padrao_id: padrao?._id ?? null,
          primeiros_passos_feitos: true,
          atualizado_em: c.agora,
        },
      });
      if (nova) c.pessoa = nova;
    });
  } catch (erro) {
    if (ehRepetido(erro) || (erro as { code?: number }).code === 121) throw estragada();
    throw erro;
  }
  await refazerAutomaticas(c);
  return { lancamentos: dados.lancamentos.length, contas: dados.contas.length, cartoes: dados.cartoes.length, recorrencias: dados.recorrencias.length };
}
