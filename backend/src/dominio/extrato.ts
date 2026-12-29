import { type Data, type Mes, diasEntre, numeroDoDia } from './datas.ts';
import { normalizarEstabelecimento } from './estabelecimento.ts';
import type { Sentido } from './saldo.ts';
import { comMaiuscula, semAcento, simplificar } from './texto.ts';

/** Regras para entender as linhas de um extrato de banco ou de uma fatura. */

const LIGACOES = new Set(['da', 'de', 'do', 'das', 'dos', 'e']);

/** "JOAO DA SILVA" vira "Joao da Silva". Sigla sem vogal fica como está: "CPFL". */
function capitalizar(texto: string): string {
  return texto
    .split(' ')
    .map((p, i) => {
      const minuscula = p.toLowerCase();
      if (i > 0 && LIGACOES.has(minuscula)) return minuscula;
      if (!/[aeiou]/i.test(semAcento(p))) return p;
      return comMaiuscula(minuscula);
    })
    .join(' ');
}

/**
 * Nome bom de ler a partir do que o banco escreveu.
 *
 *   "PAG*PadariaDoZe 1234 SAO PAULO BR"                     vira "Padariadoze"
 *   "Transferência enviada pelo Pix - MARIA SOUZA - BANCO"  vira "Pix para Maria Souza"
 */
export function nomeParaMostrar(original: string): string {
  const limpo = original.replace(/\s+/g, ' ').trim();
  const nome = capitalizar(normalizarEstabelecimento(limpo));
  const simples = simplificar(limpo);
  const pix = /^(?:transferencia (?:enviada|recebida)(?: pelo| via| por)? ?pix|pix (?:enviad|recebid)[oa])\b/.exec(simples);
  if (pix) return `Pix ${/recebid/.test(pix[0]) ? 'de' : 'para'} ${nome}`.slice(0, 80);
  // Texto que a pessoa ou o banco já escreveu direito fica como está.
  const direito = /[a-zà-ú]/.test(limpo) && !/[*]|\d{4,}|\s[-–|]\s/.test(limpo) && limpo.length <= 60;
  return (direito ? comMaiuscula(limpo) : nome).slice(0, 80);
}

const PAGAMENTO_DE_FATURA_NA_CONTA =
  /\b(?:pagamento|pagto|pgto|pag|debito aut(?:omatico)?|deb aut(?:om)?)\b.{0,12}\b(?:fatura|cartao(?: de)? credito|cartao cred|fat cartao)\b|^fatura (?:do |de )?cartao\b|^(?:pagamento|pagto|pgto) (?:de )?cartao\b/;
const PAGAMENTO_NA_FATURA = /^(?:pagamento|pagto|pgto)\b.{0,20}\b(?:recebid|efetuad|on ?line|fatura|deb|boleto|pix)|^pagamento$|^credito de pagamento\b|^obrigado pelo pagamento\b/;
const MOVIMENTO_INTERNO =
  /^(?:aplicacao|resgate|aplic|resg)\b.{0,24}\b(?:rdb|cdb|lci|lca|poupanca|automatic[ao]|aut mais|invest|fundo|fundos|cofrinho|caixinha|porquinho|contamax|maxi)\b|^(?:aplicacao|resgate) (?:rdb|cdb|automatic[ao])|^(?:dinheiro )?(?:guardado|retirado)\b.{0,20}\b(?:caixinha|cofrinho|porquinho)\b/;

export type TipoDaLinha = 'despesa' | 'receita' | 'pagamento_fatura' | 'interno';

/** O que é uma linha, pelo texto e pelo sinal. Negativo sai, positivo entra. */
export function classificarLinha(linha: { descricao: string; valor: number }, destino: 'conta' | 'cartao'): { tipo: TipoDaLinha; estorno: boolean } {
  const simples = simplificar(linha.descricao);
  if (destino === 'cartao') {
    if (linha.valor < 0) return { tipo: 'despesa', estorno: false };
    return PAGAMENTO_NA_FATURA.test(simples) ? { tipo: 'pagamento_fatura', estorno: false } : { tipo: 'despesa', estorno: true };
  }
  if (MOVIMENTO_INTERNO.test(simples)) return { tipo: 'interno', estorno: false };
  if (linha.valor < 0) return { tipo: PAGAMENTO_DE_FATURA_NA_CONTA.test(simples) ? 'pagamento_fatura' : 'despesa', estorno: false };
  return /^(?:estorno|devolucao|reembolso)\b/.test(simples) ? { tipo: 'despesa', estorno: true } : { tipo: 'receita', estorno: false };
}

/** "LOJA X 02/10", "Loja X - Parcela 2 de 10": qual parcela é esta. */
export function lerParcela(descricao: string): { numero: number; total: number } | null {
  const simples = simplificar(descricao);
  const m = /\bparc(?:ela)?\.?\s*(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/.exec(simples) ?? /(?:^|\s|\()(\d{1,2})\/(\d{1,2})\)?$/.exec(simples);
  const numero = Number(m?.[1]);
  const total = Number(m?.[2]);
  return m && numero >= 1 && total >= 2 && numero <= total ? { numero, total } : null;
}

/** Dinheiro indo ou vindo de uma conta da própria pessoa: o nome dela aparece na linha. */
export function pareceDaPropriaPessoa(descricao: string, nomeDaPessoa: string): boolean {
  const nome = simplificar(nomeDaPessoa).split(/\s+/).filter((p) => p.length >= 3 && !LIGACOES.has(p));
  const [primeiro] = nome;
  const ultimo = nome.at(-1);
  if (nome.length < 2 || !primeiro || !ultimo) return false;
  const simples = simplificar(descricao);
  if (!/\b(?:pix|transferencia|transf|ted|doc)\b/.test(simples)) return false;
  const palavras = new Set(simples.split(/[^a-z0-9]+/));
  return palavras.has(primeiro) && palavras.has(ultimo);
}

// ---------------------------------------------------------------------------
// Linhas que parecem já anotadas
// ---------------------------------------------------------------------------

type Parcela = { numero: number; total: number } | null;

export interface LinhaParaComparar {
  data: Data;
  valor: number;
  sentido: Sentido;
  estabelecimento: string;
  identificador: string | null;
  parcela: Parcela;
}
export interface JaAnotado extends LinhaParaComparar {
  id: string;
  descricao: string;
  /** Outros nomes que o banco usa para esta conta fixa ("ENEL" para "Conta de luz"). */
  apelidos: readonly string[];
  /** Não veio de arquivo: o nome quase nunca é igual ao do banco. */
  feitoAMao: boolean;
  /** Conta fixa que o app anotou sozinho: o valor cobrado pode ter mudado. */
  automatico: boolean;
  /** Está anotado em outra conta ou cartão. */
  emOutroLugar: boolean;
}
export interface Repetida {
  id: string;
  descricao: string;
  data: Data;
  valor: number;
  certeza: boolean;
}

/** O banco pode lançar até três dias depois da compra. */
const DIAS_DE_DIFERENCA = 3;
const DIAS_DA_AUTOMATICA = 6;

/** Um nome normalizado dentro do outro: "UBER" e "UBER TRIP". */
export const mesmoNome = (a: string, b: string): boolean => a === b || (a.length >= 4 && b.length >= 4 && (` ${a} `.includes(` ${b} `) || ` ${b} `.includes(` ${a} `)));
const mesmoLugar = (linha: string, a: JaAnotado): boolean => mesmoNome(linha, a.estabelecimento) || a.apelidos.some((x) => mesmoNome(linha, x));
const mesmaParcela = (a: Parcela, b: Parcela): boolean => a !== null && b !== null && a.numero === b.numero && a.total === b.total;

/**
 * Para cada linha do arquivo, acha um lançamento que parece ser o mesmo. Cada lançamento só serve
 * para uma linha: duas passagens de ônibus iguais no arquivo e uma anotada dão uma repetida só.
 */
export function acharRepetidas(linhas: readonly LinhaParaComparar[], anotados: readonly JaAnotado[]): (Repetida | null)[] {
  const saida: (Repetida | null)[] = linhas.map(() => null);
  const usados = new Set<string>();
  const marcar = (i: number, a: JaAnotado, certeza: boolean) => {
    saida[i] = { id: a.id, descricao: a.descricao, data: a.data, valor: a.valor, certeza };
    usados.add(a.id);
  };

  const porCodigo = new Map(anotados.filter((a) => a.identificador !== null && !a.emOutroLugar).map((a) => [a.identificador, a]));
  linhas.forEach((l, i) => {
    const a = l.identificador === null ? undefined : porCodigo.get(l.identificador);
    if (a && !usados.has(a.id)) marcar(i, a, true);
  });

  // Arquivo grande contra anos de anotações são milhões de pares: o número do dia de cada um sai antes.
  const comDia = (sentido: Sentido) => anotados.filter((a) => a.sentido === sentido).map((a) => ({ a, dia: numeroDoDia(a.data) }));
  const porSentido = { entrada: comDia('entrada'), saida: comDia('saida') };
  const pares: { i: number; a: JaAnotado; dias: number; nota: number; certeza: boolean }[] = [];
  linhas.forEach((l, i) => {
    if (saida[i]) return;
    const diaDaLinha = numeroDoDia(l.data);
    for (const { a, dia } of porSentido[l.sentido]) {
      // Dois códigos do banco diferentes são duas transações diferentes.
      if (usados.has(a.id) || (l.identificador !== null && a.identificador !== null)) continue;
      const dias = Math.abs(dia - diaDaLinha);
      if (a.valor !== l.valor) {
        if (a.automatico && !a.emOutroLugar && dias <= DIAS_DA_AUTOMATICA && mesmoLugar(l.estabelecimento, a)) pares.push({ i, a, dias, nota: 0, certeza: false });
        continue;
      }
      const lugar = mesmoLugar(l.estabelecimento, a);
      // A fatura mostra a data da compra em toda parcela; aqui cada uma tem o seu mês.
      if (lugar && mesmaParcela(l.parcela, a.parcela)) pares.push({ i, a, dias, nota: 3, certeza: !a.emOutroLugar });
      else if (l.parcela && a.parcela) continue;
      else if (a.emOutroLugar) {
        if (lugar && a.feitoAMao && dias <= 1) pares.push({ i, a, dias, nota: 1, certeza: false });
      } else if (lugar ? dias <= DIAS_DE_DIFERENCA : a.feitoAMao && dias <= 1) pares.push({ i, a, dias, nota: lugar ? 2 : 1, certeza: lugar && dias <= 1 });
    }
  });
  pares.sort((x, y) => y.nota - x.nota || x.dias - y.dias || x.i - y.i);
  for (const { i, a, certeza } of pares) if (!saida[i] && !usados.has(a.id)) marcar(i, a, certeza);
  return saida;
}

// ---------------------------------------------------------------------------
// De qual fatura é este pagamento
// ---------------------------------------------------------------------------

export interface FaturaPossivel {
  cartaoId: string;
  ref: Mes;
  vencimento: Data;
  /** Quanto falta pagar. */
  falta: number;
  total: number;
  /** O nome do cartão aparece na linha, ou é do mesmo banco da conta. */
  citado: boolean;
}

/** A fatura que bate com o valor ganha; sem isso, a do cartão citado; sem isso, a que vence mais perto. */
export function escolherFatura(pagamento: { valor: number; data: Data }, faturas: readonly FaturaPossivel[]): { cartaoId: string; ref: Mes } | null {
  const nota = (f: FaturaPossivel) => (f.falta === pagamento.valor ? 4 : f.total === pagamento.valor ? 2 : 0) + (f.citado ? 1 : 0);
  const [melhor] = faturas
    .map((f) => ({ f, nota: nota(f), dias: Math.abs(diasEntre(f.vencimento, pagamento.data)) }))
    .filter((x) => x.dias <= 40)
    .sort((a, b) => b.nota - a.nota || a.dias - b.dias);
  return melhor ? { cartaoId: melhor.f.cartaoId, ref: melhor.f.ref } : null;
}
