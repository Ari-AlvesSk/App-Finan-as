import type { CompromissoPrevisto } from './caixa.ts';
import { chaveDaFatura } from './competencia.ts';
import { type Data, type Mes, formatarDiaMes, somarMesesNaData } from './datas.ts';
import { cronogramaDoEmprestimo } from './emprestimos.ts';
import { type CicloDoCartao, datasDaFatura, faturaDaCompra } from './fatura.ts';
import { type Ocorrencia, type RecorrenciaParaGerar, gerarOcorrencias } from './recorrencias.ts';
import type { Sentido } from './saldo.ts';

/**
 * Junta tudo o que ainda vai mexer no caixa: lançamentos pendentes, contas fixas e rendas que se
 * repetem, faturas em aberto e empréstimos que a pessoa deve. O que devem para ela não entra.
 */

/** Conta fixa esquecida há mais de um ano deixa de ser cobrada na tela. */
export const MESES_DE_ATRASO = 12;

export interface DadosDaRecorrencia {
  descricao: string;
  /** null quando a pessoa não sabe o valor. */
  valor: number | null;
  valorVariavel: boolean;
  contaId: string | null;
  cartaoId: string | null;
  categoriaId: string | null;
}

export interface RecorrenciaParaCaixa extends RecorrenciaParaGerar<DadosDaRecorrencia> {
  id: string;
  tipo: 'despesa' | 'receita';
}

export interface CartaoParaCaixa extends CicloDoCartao {
  id: string;
  nome: string;
  /** Cartão adicional aponta para o titular e usa a fatura dele. */
  titularId: string | null;
  contaPagamentoId: string | null;
}

export interface FaturaParaCaixa {
  cartaoId: string;
  ref: Mes;
  total: number;
  pago: number;
}

export interface PendenteParaCaixa {
  id: string;
  descricao: string;
  valor: number;
  sentido: Sentido;
  data: Data;
  contaId: string | null;
}

export interface EmprestimoParaCaixa {
  id: string;
  pessoa: string;
  sentido: 'peguei' | 'emprestei';
  total: number;
  parcelas: number;
  previsao: Data | null;
  pago: number;
}

export const chaveDaOcorrencia = (recorrenciaId: string, chave: string): string => `${recorrenciaId}|${chave}`;

export interface OcorrenciaDeRecorrencia extends Ocorrencia<DadosDaRecorrencia> {
  recorrenciaId: string;
  tipo: 'despesa' | 'receita';
  /** Valor desta ocorrência. null quando a conta varia e ninguém informou. */
  valor: number | null;
}

/** Ocorrências ainda não confirmadas nem puladas, com data entre `de` e `ate`. */
export function ocorrenciasEmAberto(
  recorrencias: readonly RecorrenciaParaCaixa[],
  resolvidas: ReadonlySet<string>,
  de: Data,
  ate: Data,
): OcorrenciaDeRecorrencia[] {
  const saida: OcorrenciaDeRecorrencia[] = [];
  for (const r of recorrencias) {
    for (const o of gerarOcorrencias(r, de, ate)) {
      if (o.pulada || resolvidas.has(chaveDaOcorrencia(r.id, o.chave))) continue;
      saida.push({ ...o, recorrenciaId: r.id, tipo: r.tipo, valor: o.valorDaExcecao ?? o.dados.valor });
    }
  }
  return saida.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

export interface EntradaDeCompromissos {
  hoje: Data;
  ate: Data;
  /** Contas que entram no saldo da tela inicial. Compromisso de conta de fora não conta. */
  contasNoSaldo: ReadonlySet<string>;
  pendentes: readonly PendenteParaCaixa[];
  recorrencias: readonly RecorrenciaParaCaixa[];
  /** Chaves `recorrencia|ocorrencia` que já viraram lançamento. */
  resolvidas: ReadonlySet<string>;
  cartoes: readonly CartaoParaCaixa[];
  faturas: readonly FaturaParaCaixa[];
  emprestimos: readonly EmprestimoParaCaixa[];
}

export interface Compromissos {
  lista: CompromissoPrevisto[];
  /** Contas fixas do período que variam e ainda não têm valor. */
  semValor: { recorrenciaId: string; descricao: string; data: Data }[];
  /** Assinaturas e fixas no cartão que ainda vão cair em cada fatura. */
  previstoNasFaturas: Map<string, number>;
  temRendaFutura: boolean;
}

export function juntarCompromissos(e: EntradaDeCompromissos): Compromissos {
  const lista: CompromissoPrevisto[] = [];
  const semValor: Compromissos['semValor'] = [];
  const previstoNasFaturas = new Map<string, number>();
  const contaNoSaldo = (id: string | null) => id === null || e.contasNoSaldo.has(id);
  let temRendaFutura = false;

  for (const p of e.pendentes) {
    if (!contaNoSaldo(p.contaId)) continue;
    const entra = p.sentido === 'entrada';
    if (entra && p.data >= e.hoje) temRendaFutura = true;
    lista.push({
      data: p.data,
      valor: entra ? p.valor : -p.valor,
      tipo: entra ? 'renda' : 'conta',
      descricao: p.descricao,
      estimado: false,
      origem: { tipo: 'lancamento', id: p.id, detalhe: null },
    });
  }

  const cartoes = new Map(e.cartoes.map((c) => [c.id, c]));
  const titularDe = (id: string) => {
    const c = cartoes.get(id);
    return c?.titularId ? cartoes.get(c.titularId) : c;
  };

  const desde = somarMesesNaData(e.hoje, -MESES_DE_ATRASO);
  const vistasSemValor = new Set<string>();
  for (const o of ocorrenciasEmAberto(e.recorrencias, e.resolvidas, desde, e.ate)) {
    const { cartaoId, contaId } = o.dados;
    if (cartaoId === null && !contaNoSaldo(contaId)) continue;
    if (o.valor === null) {
      if (!vistasSemValor.has(o.recorrenciaId)) {
        vistasSemValor.add(o.recorrenciaId);
        semValor.push({ recorrenciaId: o.recorrenciaId, descricao: o.dados.descricao, data: o.data });
      }
      continue;
    }
    if (cartaoId !== null) {
      const titular = titularDe(cartaoId);
      if (!titular) continue;
      const chave = chaveDaFatura(titular.id, faturaDaCompra(o.data, titular));
      previstoNasFaturas.set(chave, (previstoNasFaturas.get(chave) ?? 0) + o.valor);
      continue;
    }
    const entra = o.tipo === 'receita';
    if (entra && o.data >= e.hoje) temRendaFutura = true;
    lista.push({
      data: o.data,
      valor: entra ? o.valor : -o.valor,
      tipo: entra ? 'renda' : 'conta_fixa',
      descricao: o.dados.descricao,
      estimado: o.dados.valorVariavel,
      origem: { tipo: 'recorrencia', id: o.recorrenciaId, detalhe: o.chave },
    });
  }

  const lancadas = new Map(e.faturas.map((f) => [chaveDaFatura(f.cartaoId, f.ref), f]));
  for (const chave of new Set([...lancadas.keys(), ...previstoNasFaturas.keys()])) {
    const [cartaoId = '', ref = ''] = chave.split('|');
    const cartao = cartoes.get(cartaoId);
    if (!cartao || !contaNoSaldo(cartao.contaPagamentoId)) continue;
    const f = lancadas.get(chave);
    const previsto = previstoNasFaturas.get(chave) ?? 0;
    const falta = Math.max(0, (f?.total ?? 0) + previsto - (f?.pago ?? 0));
    if (falta === 0) continue;
    lista.push({
      data: datasDaFatura(ref, cartao).vencimento,
      valor: -falta,
      tipo: 'fatura',
      descricao: `Fatura ${cartao.nome}`,
      estimado: previsto > 0,
      origem: { tipo: 'fatura', id: cartaoId, detalhe: ref },
    });
  }

  for (const emp of e.emprestimos) {
    if (emp.sentido !== 'peguei') continue;
    for (const p of cronogramaDoEmprestimo(emp)) {
      if (p.data === null || p.falta === 0) continue;
      lista.push({
        data: p.data,
        valor: -p.falta,
        tipo: 'emprestimo',
        descricao: emp.parcelas > 1 ? `Empréstimo de ${emp.pessoa} (${p.numero}/${emp.parcelas})` : `Empréstimo de ${emp.pessoa}`,
        estimado: false,
        origem: { tipo: 'emprestimo', id: emp.id, detalhe: String(p.numero) },
      });
    }
  }

  return { lista: lista.filter((c) => c.data <= e.ate), semValor, previstoNasFaturas, temRendaFutura };
}

// ---------------------------------------------------------------------------
// Casar um gasto importado ou capturado com uma conta fixa em aberto
// ---------------------------------------------------------------------------

export interface GastoParaCasar {
  /** Texto original, como veio do banco. */
  descricao: string;
  valor: number;
  data: Data;
  tipo: 'despesa' | 'receita';
}

/** Quantos dias antes ou depois do vencimento o pagamento ainda pode ser desta conta. */
const JANELA_DE_DIAS = 12;

export interface ContaCasada {
  recorrenciaId: string;
  chave: string;
  descricao: string;
  data: Data;
  valorEsperado: number | null;
  mesmoValor: boolean;
}

/**
 * Acha a conta fixa em aberto que combina com o gasto, pelo nome ou pelas palavras associadas.
 * O valor pode ser diferente (conta de luz muda todo mês). Em caso de empate, a data mais próxima.
 */
export function casarComRecorrencia(
  gasto: GastoParaCasar,
  emAberto: readonly OcorrenciaDeRecorrencia[],
  palavrasPorRecorrencia: ReadonlyMap<string, readonly string[]>,
  normalizar: (texto: string) => string,
  distanciaEmDias: (a: Data, b: Data) => number,
): ContaCasada | null {
  const texto = ` ${normalizar(gasto.descricao)} `;
  if (texto.trim() === '') return null;
  let melhor: { conta: ContaCasada; distancia: number } | null = null;
  for (const o of emAberto) {
    if (o.tipo !== gasto.tipo) continue;
    const distancia = Math.abs(distanciaEmDias(o.data, gasto.data));
    if (distancia > JANELA_DE_DIAS) continue;
    const pistas = [o.dados.descricao, ...(palavrasPorRecorrencia.get(o.recorrenciaId) ?? [])]
      .map(normalizar)
      .filter((p) => p.length >= 3);
    if (!pistas.some((p) => texto.includes(` ${p} `))) continue;
    if (melhor === null || distancia < melhor.distancia) {
      melhor = {
        distancia,
        conta: {
          recorrenciaId: o.recorrenciaId,
          chave: o.chave,
          descricao: `${o.dados.descricao} de ${formatarDiaMes(o.data)}`,
          data: o.data,
          valorEsperado: o.valor,
          mesmoValor: o.valor === gasto.valor,
        },
      };
    }
  }
  return melhor?.conta ?? null;
}
