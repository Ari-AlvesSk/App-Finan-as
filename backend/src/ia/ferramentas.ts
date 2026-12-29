import type Anthropic from '@anthropic-ai/sdk';
import * as z from 'zod';
import type { LancamentoDoc, PropostaGuardada } from '../banco/documentos.ts';
import type { Contexto } from '../contexto.ts';
import type { DadosDaProposta, Simulacao } from '../contrato/index.ts';
import { resolverForma } from '../dominio/assistente/interpretar.ts';
import type { Consulta, Pendencia } from '../dominio/assistente/tipos.ts';
import { sugerirCategoria } from '../dominio/categorizacao.ts';
import { type Data, dataValida, formatarDiaMes, mesDe, nomeDoDiaDaSemana, nomeDoMes, primeiroDia, ultimoDia } from '../dominio/datas.ts';
import { formatarReais, reaisParaCentavos } from '../dominio/dinheiro.ts';
import { regexDeBusca } from '../dominio/texto.ts';
import { responderConsulta } from '../servicos/assistente/consultas.ts';
import { falarDaSimulacao } from '../servicos/assistente/fala.ts';
import type { Mesa } from '../servicos/assistente/mesa.ts';
import { type Rascunho, prepararPropostas, propostaDeApagar } from '../servicos/assistente/propostas.ts';
import { simularCompra } from '../servicos/planejamento.ts';
import { ErroDaApi } from '../util/erros.ts';

/**
 * O que a IA pode fazer: consultar e propor. Nenhuma ferramenta grava. Ela nunca vê nem escolhe de
 * quem são os dados: tudo sai da sessão, e contas, cartões e categorias aparecem com códigos que só
 * valem para este pedido.
 */

const MAXIMO_DE_ITENS = 40;
const LINHAS_DA_LISTA = 30;

type Especie = 'conta' | 'cartao' | 'categoria' | 'reserva' | 'emprestimo' | 'lancamento';
const LETRA: Record<Especie, string> = { conta: 'c', cartao: 'k', categoria: 'g', reserva: 'r', emprestimo: 'e', lancamento: 'l' };

/** Erro que volta para a IA corrigir a chamada. */
class Recusa extends Error {}

export class Oficina {
  readonly c: Contexto;
  readonly mesa: Mesa;
  propostas: PropostaGuardada[] = [];
  simulacao: Simulacao | null = null;
  readonly #codigos = new Map<string, string>();
  readonly #quantos = new Map<Especie, number>();
  readonly #lancamentos = new Map<string, LancamentoDoc>();

  constructor(c: Contexto, mesa: Mesa) {
    this.c = c;
    this.mesa = mesa;
  }

  codigo(especie: Especie, id: string): string {
    const n = (this.#quantos.get(especie) ?? 0) + 1;
    this.#quantos.set(especie, n);
    const codigo = `${LETRA[especie]}${n}`;
    this.#codigos.set(codigo, id);
    return codigo;
  }

  /** O id por trás do código. "" quer dizer que a pessoa não disse. */
  ler(codigo: string, especie: Especie): string | null {
    const limpo = codigo.trim().toLowerCase();
    if (limpo === '') return null;
    const id = limpo.startsWith(LETRA[especie]) ? this.#codigos.get(limpo) : undefined;
    if (!id) throw new Recusa(`O código "${codigo.slice(0, 20)}" não está na lista. Use um código dos dados do app ou "".`);
    return id;
  }

  contaOuCartao(codigo: string): { contaId: string | null; cartaoId: string | null } | null {
    if (codigo.trim() === '') return null;
    return /^k/i.test(codigo.trim()) ? { contaId: null, cartaoId: this.ler(codigo, 'cartao') } : { contaId: this.ler(codigo, 'conta'), cartaoId: null };
  }

  anotarLancamento(doc: LancamentoDoc): string {
    const codigo = this.codigo('lancamento', doc._id);
    this.#lancamentos.set(doc._id, doc);
    return codigo;
  }
  lancamento(id: string): LancamentoDoc {
    const doc = this.#lancamentos.get(id);
    if (!doc) throw new Recusa('Use listar_lancamentos antes, para achar o lançamento certo.');
    return doc;
  }

  /** Prepara os cartões e conta para a IA como ficaram. */
  async propor(rascunhos: readonly Rascunho[]): Promise<string> {
    return this.juntar(await prepararPropostas(this.c, this.mesa, rascunhos));
  }
  juntar(novas: readonly PropostaGuardada[]): string {
    if (this.propostas.length + novas.length > MAXIMO_DE_ITENS) throw new Recusa(`São no máximo ${MAXIMO_DE_ITENS} cartões por resposta.`);
    this.propostas.push(...novas);
    return [
      'Cartões criados na tela. Nada foi salvo: a pessoa ainda vai conferir e confirmar.',
      ...novas.map((p) =>
        [
          `- ${p.titulo}`,
          ...(p.pendencia ? [`falta escolher: ${p.pendencia.pergunta}`] : []),
          ...(p.parecido ? [`atenção: já existe um igual em ${formatarDiaMes(p.parecido.data)}`] : []),
          ...(p.dados.tipo === 'lancamento' && p.dados.contaFixa ? [`é o pagamento da conta fixa ${p.dados.contaFixa.descricao}`] : []),
        ].join('; '),
      ),
    ].join('\n');
  }

  /** Data de hoje, cadastros e cartões recentes. Vai junto da mensagem, depois das instruções fixas. */
  contexto(): string {
    const { refs, ctx, reservas, emprestimos, ultimas } = this.mesa;
    const { hoje } = this.c;
    const contas = ctx.contas.map((x) => `${this.codigo('conta', x.id)} ${x.nome} (${x.tipo}${x.id === ctx.contaPadraoId ? ', principal' : ''})`);
    const cartoes = ctx.cartoes.map((k) => `${this.codigo('cartao', k.id)} ${k.nome}`);
    const categorias = (tipo: 'despesa' | 'receita') =>
      [...refs.categorias.values()]
        .filter((g) => g.tipo === tipo && !g.arquivada)
        .map((g) => `${this.codigo('categoria', g._id)} ${g.mae_id ? `${refs.categorias.get(g.mae_id)?.nome ?? ''} > ` : ''}${g.nome}`);
    const recentes = ultimas.flatMap((m) => m.propostas).slice(-10);
    const estado = { aberta: 'esperando confirmação', confirmada: 'salvo', descartada: 'descartado' };
    const linhas: [string, string[]][] = [
      ['Contas', contas],
      ['Cartões', cartoes],
      ['Categorias de gasto', categorias('despesa')],
      ['Categorias de entrada', categorias('receita')],
      ['Reservas', reservas.map((r) => `${this.codigo('reserva', r._id)} ${r.nome} (${formatarReais(r.guardado)})`)],
      ['Empréstimos em aberto', emprestimos.map((e) => `${this.codigo('emprestimo', e._id)} ${e.pessoa} (${e.sentido === 'emprestei' ? 'deve para mim' : 'eu devo'} ${formatarReais(e.falta)})`)],
      ['Cartões das últimas respostas', recentes.map((p) => `${p.titulo} (${estado[p.estado]})`)],
    ];
    return [
      '<dados_do_app>',
      `Hoje é ${nomeDoDiaDaSemana(hoje)}, ${hoje}.`,
      ...linhas.map(([nome, itens]) => `${nome}: ${itens.length > 0 ? itens.join('; ') : 'nenhum'}.`),
      '</dados_do_app>',
    ].join('\n');
  }
}

// ---------------------------------------------------------------------------
// Peças dos esquemas
// ---------------------------------------------------------------------------

type JsonSchema = Record<string, unknown>;
const TEXTO = (description: string): JsonSchema => ({ type: 'string', description });
const NUMERO = (description: string): JsonSchema => ({ type: 'number', description });
const INTEIRO = (description: string): JsonSchema => ({ type: 'integer', description });
const LOGICO = (description: string): JsonSchema => ({ type: 'boolean', description });
const DIA = (description: string): JsonSchema => ({ type: 'string', format: 'date', description });
const UM_DE = (opcoes: readonly string[], description: string): JsonSchema => ({ type: 'string', enum: [...opcoes], description });
/** Tudo é obrigatório e nada é nulo: "" ou 0 quer dizer "a pessoa não disse". */
const objeto = (properties: Record<string, JsonSchema>) => ({ type: 'object' as const, properties, required: Object.keys(properties), additionalProperties: false });

const dia = z.string().refine(dataValida);
const curto = z.string().trim().max(200);
const nome = z.string().trim().min(1).max(200).transform((t) => t.slice(0, 80).trim());
const ONDE = 'Código da conta (c1) ou do cartão (k1) em que foi. "" se a pessoa não disse.';

function centavosDe(valor: number): number {
  const c = reaisParaCentavos(valor);
  if (c === null || c <= 0) throw new Recusa('O valor precisa ser maior que zero, em reais. Se a pessoa não disse o valor, pergunte.');
  return c;
}

/** O que a pessoa já ensinou vale mais que o palpite da IA. */
function categoriaPara(o: Oficina, codigo: string, descricao: string, tipo: 'despesa' | 'receita'): string | null {
  const sugestao = sugerirCategoria(descricao, tipo, o.mesa.ctx.categorias, o.mesa.ctx.regras);
  if (sugestao?.origem === 'regra') return sugestao.categoriaId;
  const id = o.ler(codigo, 'categoria');
  return id !== null && o.mesa.refs.categorias.get(id)?.tipo === tipo ? id : (sugestao?.categoriaId ?? null);
}

/** Período inteiro de um mês é tratado como "o mês", com os mesmos números da tela. */
function periodo(de: Data, ate: Data): Extract<Consulta, { assunto: 'gastos' }>['periodo'] {
  if (ate < de) throw new Recusa('A data final vem antes da inicial.');
  const mes = mesDe(de);
  const inteiro = de === primeiroDia(mes) && ate === ultimoDia(mes);
  return {
    de,
    ate,
    mes: inteiro ? mes : null,
    rotulo: inteiro ? `em ${nomeDoMes(mes, true)}` : de === ate ? `em ${formatarDiaMes(de)}` : `de ${formatarDiaMes(de)} a ${formatarDiaMes(ate)}`,
  };
}

interface Ferramenta {
  definicao: Anthropic.Beta.Messages.BetaTool;
  rodar(o: Oficina, entrada: unknown): Promise<string>;
}
function ferramenta<E extends z.ZodObject>(name: string, description: string, properties: Record<string, JsonSchema>, entrada: E, rodar: (o: Oficina, e: z.infer<E>) => Promise<string>): Ferramenta {
  return {
    definicao: { name, description, strict: true, input_schema: objeto(properties) },
    rodar: (o, bruta) => {
      const lida = entrada.safeParse(bruta);
      if (!lida.success) throw new Recusa(`Campos com problema: ${lida.error.issues.slice(0, 5).map((i) => i.path.join('.') || 'geral').join(', ')}.`);
      return rodar(o, lida.data);
    },
  };
}

// ---------------------------------------------------------------------------
// Consultar
// ---------------------------------------------------------------------------

const ASSUNTOS = {
  maiores_gastos: 'maiores_gastos', entradas: 'receitas', saldo: 'saldo', quanto_posso_gastar: 'por_dia', faturas: 'fatura', contas_a_pagar: 'a_pagar', limites: 'limites',
  reservas: 'reservas', emprestimos: 'emprestimos', assinaturas: 'assinaturas', contas_fixas: 'fixas', melhor_cartao: 'melhor_cartao',
} as const;
type Assunto = keyof typeof ASSUNTOS;

function consultaDe(assunto: Assunto, de: Data, ate: Data): Consulta {
  switch (assunto) {
    case 'maiores_gastos':
      return { assunto: 'maiores_gastos', periodo: periodo(de, ate) };
    case 'entradas':
      return { assunto: 'receitas', periodo: periodo(de, ate) };
    case 'saldo':
      return { assunto: 'saldo', contaId: null };
    case 'faturas':
      return { assunto: 'fatura', cartaoIds: [] };
    case 'reservas':
      return { assunto: 'reservas', reservaId: null };
    case 'emprestimos':
      return { assunto: 'emprestimos', emprestimoId: null };
    case 'melhor_cartao':
      return { assunto: 'melhor_cartao', valor: null };
    default:
      return { assunto: ASSUNTOS[assunto] };
  }
}

const NOME_DO_TIPO: Record<LancamentoDoc['tipo'], string> = {
  despesa: 'gasto', receita: 'entrada', transferencia: 'transferência', pagamento_fatura: 'pagamento de fatura', emprestimo: 'empréstimo', ajuste: 'ajuste de saldo',
};

export const FERRAMENTAS: readonly Ferramenta[] = [
  ferramenta(
    'ver_gastos',
    'Quanto a pessoa gastou num período, com ou sem filtro. Para um mês inteiro, mande do primeiro ao último dia do mês. Devolve total, quantidade, maiores gastos e limite.',
    {
      de: DIA('Primeiro dia do período.'),
      ate: DIA('Último dia do período.'),
      categoria: TEXTO('Código da categoria de gasto (g1), ou "" para todas.'),
      texto: TEXTO('Nome de loja ou palavra para procurar na descrição, ou "".'),
      conta_ou_cartao: TEXTO('Código da conta ou do cartão, ou "" para todos.'),
    },
    z.object({ de: dia, ate: dia, categoria: curto, texto: curto, conta_ou_cartao: curto }),
    (o, e) => {
      const onde = o.contaOuCartao(e.conta_ou_cartao);
      return responderConsulta(o.c, {
        assunto: 'gastos',
        periodo: periodo(e.de, e.ate),
        categoriaId: o.ler(e.categoria, 'categoria'),
        termo: e.texto === '' ? null : e.texto.slice(0, 80),
        contaIds: onde?.contaId ? [onde.contaId] : [],
        cartaoIds: onde?.cartaoId ? [onde.cartaoId] : [],
      });
    },
  ),
  ferramenta(
    'ver_resumo',
    'Situação do dinheiro da pessoa por assunto. O período só vale para maiores_gastos e entradas; nos outros, mande a data de hoje nos dois campos.',
    {
      assunto: UM_DE(Object.keys(ASSUNTOS), 'O que consultar. quanto_posso_gastar diz o valor livre por dia; contas_a_pagar traz os próximos 30 dias e as atrasadas.'),
      de: DIA('Primeiro dia do período.'),
      ate: DIA('Último dia do período.'),
    },
    z.object({ assunto: z.enum(Object.keys(ASSUNTOS) as [Assunto, ...Assunto[]]), de: dia, ate: dia }),
    (o, e) => responderConsulta(o.c, consultaDe(e.assunto, e.de, e.ate)),
  ),
  ferramenta(
    'listar_lancamentos',
    `Lista lançamentos um por um, do mais novo para o mais antigo, no máximo ${LINHAS_DA_LISTA}. Use para achar um lançamento específico, comparar gastos ou antes de propor_apagar.`,
    {
      de: DIA('Primeiro dia.'),
      ate: DIA('Último dia.'),
      texto: TEXTO('Palavra da descrição, ou "" para todos.'),
      tipo: UM_DE(['todos', 'gastos', 'entradas'], 'Quais listar.'),
    },
    z.object({ de: dia, ate: dia, texto: curto, tipo: z.enum(['todos', 'gastos', 'entradas']) }),
    async (o, e) => {
      const { de, ate } = periodo(e.de, e.ate);
      const docs = await o.c.d.lancamentos.achar(
        {
          data: { $gte: de, $lte: ate },
          ...(e.tipo === 'todos' ? {} : { tipo: e.tipo === 'gastos' ? 'despesa' : 'receita' }),
          ...(e.texto === '' ? {} : { descricao: { $regex: regexDeBusca(e.texto.slice(0, 80)), $options: 'i' } }),
        },
        { sort: { data: -1, criado_em: -1 }, limit: LINHAS_DA_LISTA + 1 },
      );
      if (docs.length === 0) return 'Nenhum lançamento nesse período.';
      const { refs } = o.mesa;
      const linhas = docs.slice(0, LINHAS_DA_LISTA).map((x) => {
        const onde = x.cartao_id ? refs.cartoes.get(x.cartao_id)?.nome : x.conta_id ? refs.contas.get(x.conta_id)?.nome : undefined;
        const estorno = x.tipo === 'despesa' && x.sentido === 'entrada';
        return [
          o.anotarLancamento(x),
          x.data,
          estorno ? 'estorno' : NOME_DO_TIPO[x.tipo],
          `${x.descricao}${x.parcela ? ` (parcela ${x.parcela.numero} de ${x.parcela.total})` : ''}`,
          formatarReais(x.valor),
          x.categoria_id ? (refs.categorias.get(x.categoria_id)?.nome ?? '') : '',
          onde ?? '',
          x.situacao === 'pendente' ? 'a pagar' : '',
        ].filter((t) => t !== '').join(' | ');
      });
      return [...linhas, ...(docs.length > LINHAS_DA_LISTA ? ['Há mais lançamentos: diminua o período para ver o resto.'] : [])].join('\n');
    },
  ),
  ferramenta(
    'simular_compra',
    'Diz se uma compra cabe no dinheiro da pessoa, olhando contas, faturas e rendas dos próximos meses. O resultado também aparece desenhado na tela.',
    {
      descricao: TEXTO('O que é a compra.'),
      valor: NUMERO('Valor total em reais.'),
      parcelas: INTEIRO('Número de parcelas. 1 para à vista.'),
      conta_ou_cartao: TEXTO(ONDE),
    },
    z.object({ descricao: nome, valor: z.number(), parcelas: z.int().min(1).max(360), conta_ou_cartao: curto }),
    async (o, e) => {
      const onde = o.contaOuCartao(e.conta_ou_cartao);
      const s = await simularCompra(o.c, { descricao: e.descricao, valor: centavosDe(e.valor), parcelas: e.parcelas, contaId: onde?.contaId ?? null, cartaoId: onde?.cartaoId ?? null });
      o.simulacao = s;
      return [
        falarDaSimulacao(s),
        `Por dia, daria para gastar ${formatarReais(s.porDia.antes)} sem a compra e ${formatarReais(s.porDia.depois)} com ela.`,
        `Primeira parcela: ${formatarReais(s.primeiraParcela.valor)} em ${formatarDiaMes(s.primeiraParcela.data)}.`,
      ].join(' ');
    },
  ),

  // -------------------------------------------------------------------------
  // Propor
  // -------------------------------------------------------------------------
  ferramenta(
    'propor_lancamentos',
    'Cria cartões para a pessoa confirmar gastos, entradas e estornos. Um item para cada um. Não use para transferência entre contas da pessoa, pagamento de fatura, reserva ou empréstimo.',
    {
      itens: {
        type: 'array',
        minItems: 1,
        description: `De 1 a ${MAXIMO_DE_ITENS} itens.`,
        items: objeto({
          tipo: UM_DE(['gasto', 'entrada', 'estorno'], 'estorno é o dinheiro de uma compra que voltou.'),
          descricao: TEXTO('Nome curto do lugar ou do que foi, com inicial maiúscula. Ex.: Mercado Extra.'),
          valor: NUMERO('Valor total em reais, sempre positivo.'),
          data: DIA('Dia em que foi, ou em que vence se ainda não foi pago.'),
          ja_pago: LOGICO('false só quando a pessoa ainda vai pagar ou receber.'),
          conta_ou_cartao: TEXTO(ONDE),
          categoria: TEXTO('Código da categoria do mesmo tipo (gasto ou entrada), ou "" na dúvida.'),
          parcelas: INTEIRO('Número de parcelas. 1 se não for parcelado.'),
        }),
      },
    },
    z.object({
      itens: z
        .array(z.object({ tipo: z.enum(['gasto', 'entrada', 'estorno']), descricao: nome, valor: z.number(), data: dia, ja_pago: z.boolean(), conta_ou_cartao: curto, categoria: curto, parcelas: z.int().min(1).max(360) }))
        .min(1)
        .max(MAXIMO_DE_ITENS),
    }),
    (o, e) =>
      o.propor(
        e.itens.map((x): Rascunho => {
          const natureza = x.tipo === 'entrada' ? 'receita' : 'despesa';
          const parcelado = x.tipo === 'gasto' && x.parcelas > 1;
          const dita = o.contaOuCartao(x.conta_ou_cartao);
          // Entrada não cai em cartão: aí vale a conta principal.
          const usavel = dita && !(natureza === 'receita' && dita.cartaoId) ? dita : null;
          const forma = usavel ? { ...usavel, informada: true, pendencia: null } : resolverForma(null, null, parcelado, natureza === 'receita', o.mesa.ctx);
          return {
            dados: {
              tipo: 'lancamento',
              natureza,
              estorno: x.tipo === 'estorno',
              descricao: x.descricao,
              valor: centavosDe(x.valor),
              data: x.data,
              pago: x.ja_pago && x.data <= o.c.hoje,
              contaId: forma.contaId,
              cartaoId: forma.cartaoId,
              categoriaId: categoriaPara(o, x.categoria, x.descricao, natureza),
              parcelas: parcelado ? { quantidade: x.parcelas, aPartirDa: 1 } : null,
              contaFixa: null,
            },
            pendencia: forma.pendencia,
            formaInformada: forma.informada,
          };
        }),
      ),
  ),
  ferramenta(
    'propor_transferencia',
    'Cria um cartão de transferência entre duas contas da própria pessoa.',
    { de_conta: TEXTO('Código da conta de onde saiu.'), para_conta: TEXTO('Código da conta para onde foi.'), valor: NUMERO('Valor em reais.'), data: DIA('Dia da transferência.') },
    z.object({ de_conta: curto, para_conta: curto, valor: z.number(), data: dia }),
    (o, e) => {
      const deContaId = o.ler(e.de_conta, 'conta');
      const paraContaId = o.ler(e.para_conta, 'conta');
      if (!deContaId || !paraContaId || deContaId === paraContaId) throw new Recusa('São precisas duas contas diferentes. Pergunte qual falta.');
      return o.propor([{ dados: { tipo: 'transferencia', deContaId, paraContaId, valor: centavosDe(e.valor), data: e.data }, pendencia: null, formaInformada: true }]);
    },
  ),
  ferramenta(
    'propor_conta_fixa',
    'Cria um cartão de conta, assinatura ou renda que se repete.',
    {
      tipo: UM_DE(['gasto', 'renda'], 'renda é dinheiro que entra, como salário.'),
      descricao: TEXTO('Nome curto. Ex.: Aluguel.'),
      valor: NUMERO('Valor de cada vez, em reais.'),
      valor_muda: LOGICO('true para contas que variam, como luz e água.'),
      frequencia: UM_DE(['semanal', 'quinzenal', 'mensal', 'a_cada_n_meses', 'anual'], 'De quanto em quanto tempo.'),
      intervalo_em_meses: INTEIRO('Só para a_cada_n_meses, de 2 a 60. Nos outros casos, 0.'),
      dia_do_mes: INTEIRO('Dia em que vence ou cai, de 1 a 31. 0 se for por dia útil, semanal ou quinzenal.'),
      dia_util: INTEIRO('Para "quinto dia útil", 5. 0 nos outros casos.'),
      primeira_vez: DIA('Data da próxima vez que acontece.'),
      assinatura: LOGICO('true para serviços como streaming e academia.'),
      conta_ou_cartao: TEXTO(ONDE),
      categoria: TEXTO('Código da categoria do mesmo tipo, ou "" na dúvida.'),
    },
    z.object({
      tipo: z.enum(['gasto', 'renda']), descricao: nome, valor: z.number(), valor_muda: z.boolean(), frequencia: z.enum(['semanal', 'quinzenal', 'mensal', 'a_cada_n_meses', 'anual']),
      intervalo_em_meses: z.int(), dia_do_mes: z.int().min(0).max(31), dia_util: z.int().min(0).max(22), primeira_vez: dia, assinatura: z.boolean(), conta_ou_cartao: curto, categoria: curto,
    }),
    (o, e) => {
      const natureza = e.tipo === 'renda' ? 'receita' : 'despesa';
      const porSemana = e.frequencia === 'semanal' || e.frequencia === 'quinzenal';
      if (e.frequencia === 'a_cada_n_meses' && (e.intervalo_em_meses < 2 || e.intervalo_em_meses > 60)) throw new Recusa('intervalo_em_meses precisa ser de 2 a 60.');
      const dita = o.contaOuCartao(e.conta_ou_cartao);
      const usavel = dita && !(natureza === 'receita' && dita.cartaoId) ? dita : null;
      const forma = usavel ?? { contaId: o.mesa.ctx.contaPadraoId, cartaoId: null };
      const dados: DadosDaProposta = {
        tipo: 'recorrencia',
        natureza,
        descricao: e.descricao,
        valor: centavosDe(e.valor),
        valorVariavel: e.valor_muda,
        frequencia: e.frequencia === 'a_cada_n_meses' ? 'meses' : e.frequencia,
        intervaloMeses: e.frequencia === 'a_cada_n_meses' ? e.intervalo_em_meses : null,
        regra: porSemana ? null : e.dia_util > 0 ? { tipo: 'dia_util', ordem: e.dia_util, contarSabado: true } : { tipo: 'dia_do_mes', dia: e.dia_do_mes || Number(e.primeira_vez.slice(8)) },
        inicio: e.primeira_vez,
        assinatura: natureza === 'despesa' && e.assinatura,
        contaId: forma.contaId,
        cartaoId: forma.cartaoId,
        categoriaId: categoriaPara(o, e.categoria, e.descricao, natureza),
      };
      return o.propor([{ dados, pendencia: null, formaInformada: true }]);
    },
  ),
  ferramenta(
    'propor_pagamento_de_fatura',
    'Cria um cartão para registrar que a pessoa pagou a fatura de um cartão.',
    {
      cartao: TEXTO('Código do cartão (k1).'),
      conta: TEXTO('Código da conta de onde saiu o dinheiro, ou "" se ela não disse.'),
      valor: NUMERO('Valor pago em reais. 0 para tudo o que falta na fatura.'),
      data: DIA('Dia do pagamento.'),
    },
    z.object({ cartao: curto, conta: curto, valor: z.number().min(0), data: dia }),
    (o, e) => {
      const cartaoId = o.ler(e.cartao, 'cartao');
      if (!cartaoId) throw new Recusa('Pergunte de qual cartão é a fatura.');
      const contaId = o.ler(e.conta, 'conta');
      const dados: DadosDaProposta = { tipo: 'pagamento_fatura', cartaoId, faturaRef: null, contaId: contaId ?? o.mesa.ctx.contaPadraoId, valor: e.valor === 0 ? null : centavosDe(e.valor), data: e.data };
      return o.propor([{ dados, pendencia: null, formaInformada: contaId !== null }]);
    },
  ),
  ferramenta(
    'propor_movimento_de_reserva',
    'Cria um cartão para guardar dinheiro numa reserva que já existe ou retirar dela.',
    { reserva: TEXTO('Código da reserva (r1).'), movimento: UM_DE(['guardar', 'retirar'], 'O que fazer.'), valor: NUMERO('Valor em reais.'), data: DIA('Dia do movimento.') },
    z.object({ reserva: curto, movimento: z.enum(['guardar', 'retirar']), valor: z.number(), data: dia }),
    (o, e) => {
      const reservaId = o.ler(e.reserva, 'reserva');
      if (!reservaId) throw new Recusa('Pergunte qual é a reserva. Se ela ainda não existe, a pessoa cria em Reservas.');
      return o.propor([{ dados: { tipo: 'reserva', reservaId, movimento: e.movimento, valor: centavosDe(e.valor), data: e.data }, pendencia: null, formaInformada: true }]);
    },
  ),
  ferramenta(
    'propor_emprestimo',
    'Cria um cartão de empréstimo entre a pessoa e alguém, ou da devolução de um que está em aberto.',
    {
      acao: UM_DE(['emprestei', 'peguei_emprestado', 'devolucao'], 'devolucao vale para os dois lados e precisa do código do empréstimo.'),
      quem: TEXTO('Nome da outra pessoa.'),
      emprestimo: TEXTO('Código do empréstimo em aberto (e1), só para devolucao. "" nos outros casos.'),
      valor: NUMERO('Valor em reais.'),
      data: DIA('Dia em que o dinheiro mudou de mão.'),
      conta: TEXTO('Código da conta, ou "" se ela não disse.'),
    },
    z.object({ acao: z.enum(['emprestei', 'peguei_emprestado', 'devolucao']), quem: z.string().trim().max(200), emprestimo: curto, valor: z.number(), data: dia, conta: curto }),
    (o, e) => {
      const comum = { valor: centavosDe(e.valor), data: e.data, contaId: o.ler(e.conta, 'conta') ?? o.mesa.ctx.contaPadraoId };
      let dados: DadosDaProposta;
      if (e.acao === 'devolucao') {
        const emprestimoId = o.ler(e.emprestimo, 'emprestimo');
        if (!emprestimoId) throw new Recusa('Para devolução, mande o código do empréstimo em aberto. Se não houver, pergunte.');
        dados = { tipo: 'pagamento_emprestimo', emprestimoId, ...comum };
      } else {
        if (e.quem === '') throw new Recusa('Pergunte o nome da outra pessoa.');
        dados = { tipo: 'emprestimo', sentido: e.acao === 'emprestei' ? 'emprestei' : 'peguei', pessoa: e.quem.slice(0, 60).trim(), ...comum };
      }
      const pendencia: Pendencia | null = null;
      return o.propor([{ dados, pendencia, formaInformada: true }]);
    },
  ),
  ferramenta(
    'propor_apagar',
    'Cria um cartão para apagar um lançamento. Use listar_lancamentos antes para achar o código certo.',
    { lancamento: TEXTO('Código do lançamento (l1).'), compra_inteira: LOGICO('Em compra parcelada, true apaga todas as parcelas. Se não for parcelada, true.') },
    z.object({ lancamento: curto, compra_inteira: z.boolean() }),
    async (o, e) => {
      const id = o.ler(e.lancamento, 'lancamento');
      if (!id) throw new Recusa('Use listar_lancamentos antes, para achar o lançamento certo.');
      return o.juntar([await propostaDeApagar(o.c, o.lancamento(id), !e.compra_inteira)]);
    },
  ),
];

const PELO_NOME = new Map(FERRAMENTAS.map((f) => [f.definicao.name, f]));

/** Roda uma chamada. Erro de preenchimento volta para a IA; erro do sistema sobe. */
export async function rodarFerramenta(o: Oficina, nomeDela: string, entrada: unknown): Promise<{ texto: string; erro: boolean }> {
  const f = PELO_NOME.get(nomeDela);
  if (!f) return { texto: 'Essa ferramenta não existe.', erro: true };
  try {
    return { texto: await f.rodar(o, entrada), erro: false };
  } catch (erro) {
    if (erro instanceof Recusa) return { texto: erro.message, erro: true };
    if (erro instanceof ErroDaApi && erro.status < 500) return { texto: erro.message, erro: true };
    throw erro;
  }
}
