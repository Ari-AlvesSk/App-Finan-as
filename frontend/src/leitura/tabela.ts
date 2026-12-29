import { type Data, dataInteira } from '../util/datas.ts';
import { reais } from '../util/dinheiro.ts';
import { simplificar } from '../util/texto.ts';
import type { Celula, Colunas, LinhaLida, Tabela } from './tipos.ts';
import { type JeitoDaData, arrumar, lerData, lerValor } from './valores.ts';

/** Entende a tabela de um CSV ou de uma planilha: onde está a data, o texto e o valor de cada linha. */

/** Nomes que os bancos dão às colunas. O primeiro que servir ganha. */
const DATA = [
  /^(data|date|dia|dt)$/,
  /^data (d[aeo] )?(lancamento|compra|transacao|movimento|movimentacao|mov|operacao|hora)\b|^data e hora$/,
  /^(transaction|release|post(ed)?|purchase|created) (date|at)$/,
  /^data\b(?!.*\b(contabil|balancete|vencimento|fatura|pagamento|emissao)\b)/,
  /\b(data|date)\b/,
];
const VALOR = [/^(valor|amount|quantia|montante|value)$/, /^valor (em )?(r|rs|reais|brl)$/, /^(valor|amount) (da|do|de|liquido|total|bruto|lancamento|transacao|final)\b/, /\bamount\b/, /\bvalor\b(?!.*\b(us|usd|dolar|saldo|cotacao|iof|original)\b)/];
const ENTRADA = [/^(creditos?|entradas?|credits?|recebimentos?|receitas?)\b(?!.*\b(debito|saida)\b)/];
const SAIDA = [/^(debitos?|saidas?|debits?|gastos?|despesas?)\b(?!.*\b(credito|entrada)\b)/];
const PARCELA = [/^((n|numero) (d[ae] )?)?parcelas?$/];
const IDENTIFICADOR = [/^(identificador( unico)?|id|uuid|id d[aeo] (transacao|operacao|lancamento)|codigo d[ae] transacao|(transaction|reference) id|end to end( id)?|e2e( id)?)$/];
const TEXTO = /^(descricao|description|title|titulo|historico|lancamentos?|estabelecimento|detalhes?|memo|transaction type|nome|loja|local|favorecido|movimentacao|transacao|complemento|item|gasto com)\b(?!.*\b(cartao|categoria)\b)/;
const TALVEZ_SINAL = /^(d c|c d|dc|cd|deb cred|cred deb|debito credito|credito debito|natureza|sinal|operacao|tipo( (d[aeo] )?(lancamento|movimento|movimentacao|transacao|operacao))?|movimento)$/;

const SAI = /^(d|deb|debito|debit|saida|gasto|despesa|-)$/;
const ENTRA = /^(c|cred|credito|credit|entrada|receita|\+)$/;
const PARCELADA = /\b(\d{1,2})\s*(?:\/|de)\s*(\d{1,2})\b/;
/** "Saldo do dia", "S A L D O": o banco mistura com os lançamentos. */
export const EH_SALDO = /^(saldos?|s a l d o|sdo)\b/;

const texto = (c: Celula | undefined): string => (typeof c === 'string' ? arrumar(c) : typeof c === 'number' ? String(c) : '');
const nome = (c: Celula): string => (typeof c === 'string' ? simplificar(c).replace(/[^a-z0-9]+/g, ' ').trim() : '');

/** Descobre a linha dos nomes e o papel de cada coluna. */
export function entenderTabela(linhas: Celula[][], jeito: JeitoDaData): Tabela {
  for (const [i, linha] of linhas.slice(0, 40).entries()) {
    const nomes = linha.map(nome);
    const data = primeira(nomes, DATA, new Set());
    if (data === null || lerData(linha[data] ?? null, jeito)) continue;
    const colunas = pelosNomes(nomes, data, linhas.slice(i + 1), jeito);
    if (colunas) return { linhas, cabecalho: i, colunas };
  }
  return { linhas, cabecalho: -1, colunas: peloConteudo(linhas, jeito) };
}

function primeira(nomes: readonly string[], regras: readonly RegExp[], usadas: ReadonlySet<number>): number | null {
  for (const r of regras) {
    const i = nomes.findIndex((n, k) => n !== '' && !usadas.has(k) && r.test(n));
    if (i >= 0) return i;
  }
  return null;
}

function pelosNomes(nomes: readonly string[], data: number, dados: Celula[][], jeito: JeitoDaData): Colunas | null {
  const usadas = new Set([data]);
  const pegar = (regras: readonly RegExp[]) => {
    const i = primeira(nomes, regras, usadas);
    if (i !== null) usadas.add(i);
    return i;
  };
  const entrada = pegar(ENTRADA);
  const saida = pegar(SAIDA);
  const valor = entrada !== null && saida !== null ? null : pegar(VALOR);
  if (valor === null && entrada === null && saida === null) return null;
  const identificador = pegar(IDENTIFICADOR);
  let parcela = pegar(PARCELA);
  let sinal: number | null = null;
  for (const [i, n] of nomes.entries()) {
    if (usadas.has(i) || !TALVEZ_SINAL.test(n)) continue;
    const cheias = dados.map((l) => simplificar(texto(l[i]))).filter(Boolean);
    if (sinal === null && cheias.length > 0 && cheias.filter((c) => SAI.test(c) || ENTRA.test(c)).length >= cheias.length * 0.8) {
      sinal = i;
      usadas.add(i);
    } else if (parcela === null && cheias.some((c) => /^parcela \d/.test(c) && PARCELADA.test(c))) {
      parcela = i;
      usadas.add(i);
    }
  }
  let descricao = nomes.flatMap((n, i) => (!usadas.has(i) && TEXTO.test(n) ? [i] : [])).slice(0, 2);
  if (descricao.length === 0) descricao = maisTexto(dados, usadas, jeito);
  return { data, descricao, valor, entrada: valor === null ? entrada : null, saida: valor === null ? saida : null, sinal, parcela, identificador };
}

/** Sem nomes para se guiar: olha o que tem em cada coluna. */
function peloConteudo(linhas: Celula[][], jeito: JeitoDaData): Colunas | null {
  const amostra = linhas.slice(0, 200);
  const largura = Math.max(0, ...amostra.map((l) => l.length));
  const quantas = (serve: (c: Celula) => boolean) => Array.from({ length: largura }, (_, i) => amostra.filter((l) => serve(l[i] ?? null)).length);
  const datas = quantas((c) => lerData(c, jeito) !== null);
  const data = datas.indexOf(Math.max(...datas));
  const minimo = Math.max(1, (datas[data] ?? 0) * 0.6);
  if (largura === 0 || (datas[data] ?? 0) < Math.max(1, amostra.length * 0.4)) return null;
  // Com centavos ou sinal, senão um número de documento passaria por dinheiro. O saldo costuma vir depois do valor.
  const dinheiros = quantas((c) => (typeof c === 'number' ? true : typeof c === 'string' && /[.,]\d{1,2}\b|^\s*-/.test(c) && lerValor(c) !== null));
  const valor = dinheiros.findIndex((n, i) => i !== data && n >= minimo);
  if (valor < 0) return null;
  return { data, descricao: maisTexto(amostra, new Set([data, valor]), jeito), valor, entrada: null, saida: null, sinal: null, parcela: null, identificador: null };
}

function maisTexto(linhas: Celula[][], usadas: ReadonlySet<number>, jeito: JeitoDaData): number[] {
  const letras = new Map<number, number>();
  for (const l of linhas.slice(0, 200)) {
    for (const [i, c] of l.entries()) if (!usadas.has(i) && typeof c === 'string' && lerValor(c) === null && lerData(c, jeito) === null) letras.set(i, (letras.get(i) ?? 0) + c.length);
  }
  const [maior] = [...letras].sort((a, b) => b[1] - a[1]);
  return maior ? [maior[0]] : [];
}

/** Arquivo americano escreve o mês antes do dia. Só dá para saber quando algum dia passa de 12. */
function mesVemPrimeiro(celulas: Celula[]): boolean {
  let americano = false;
  for (const c of celulas) {
    const m = typeof c === 'string' ? /^(\d{1,2})[-/](\d{1,2})[-/]\d{2,4}/.exec(c.trim()) : null;
    if (!m) continue;
    if (Number(m[1]) > 12) return false;
    if (Number(m[2]) > 12) americano = true;
  }
  return americano;
}

/** Transforma as linhas da tabela em lançamentos. O que não deu para ler volta em `puladas`. */
export function aplicarColunas(tabela: Pick<Tabela, 'linhas' | 'cabecalho'>, c: Colunas, jeito: JeitoDaData): { linhas: LinhaLida[]; puladas: string[] } {
  const dados = tabela.linhas.slice(tabela.cabecalho + 1);
  const leitura = { ...jeito, mesPrimeiro: mesVemPrimeiro(dados.map((l) => l[c.data] ?? null)) };
  const linhas: LinhaLida[] = [];
  const puladas: string[] = [];
  const codigos = new Map<string, number>();
  for (const l of dados) {
    const em = (i: number | null): Celula => (i === null ? null : (l[i] ?? null));
    const data = lerData(em(c.data), leitura);
    const valor = valorDaLinha(em, c);
    const descricao = juntar(c.descricao.map((i) => texto(l[i])));
    if (EH_SALDO.test(simplificar(descricao)) || valor === 0) continue;
    if (data === null || valor === null) {
      // Só conta o que tinha cara de lançamento: nome de conta, período e rodapé não.
      if (data !== null || (valor !== null && descricao !== '')) puladas.push(resumir(data, descricao, valor));
      continue;
    }
    const parcela = PARCELADA.exec(texto(em(c.parcela)));
    const codigo = texto(em(c.identificador)).slice(0, 120);
    if (codigo) codigos.set(codigo, (codigos.get(codigo) ?? 0) + 1);
    linhas.push({
      data,
      descricao: `${descricao || 'Sem descrição'}${parcela && Number(parcela[2]) > 1 ? ` - Parcela ${parcela[1]} de ${parcela[2]}` : ''}`.slice(0, 200),
      valor,
      ...(codigo ? { identificador: codigo } : {}),
    });
  }
  return { linhas: semCodigoRepetido(linhas, codigos), puladas };
}

function valorDaLinha(em: (i: number | null) => Celula, c: Colunas): number | null {
  if (c.valor !== null) {
    const valor = lerValor(em(c.valor));
    const letra = simplificar(texto(em(c.sinal)));
    if (valor === null || letra === '') return valor;
    return SAI.test(letra) ? -Math.abs(valor) : ENTRA.test(letra) ? Math.abs(valor) : valor;
  }
  const entrou = lerValor(em(c.entrada));
  const saiu = lerValor(em(c.saida));
  return entrou === null && saiu === null ? null : Math.abs(entrou ?? 0) - Math.abs(saiu ?? 0);
}

/** "Pix enviado" e "Maria" viram "Pix enviado - Maria". Se um já diz o outro, fica o maior. */
export function juntar(partes: readonly string[]): string {
  return partes
    .filter(Boolean)
    .reduce((antes, p) => {
      if (antes === '') return p;
      if (simplificar(antes).includes(simplificar(p))) return antes;
      return simplificar(p).includes(simplificar(antes)) ? p : `${antes} - ${p}`;
    }, '');
}

/** Tem banco que repete o mesmo código em várias linhas: aí ele não serve para reconhecer a transação. */
export function semCodigoRepetido(linhas: LinhaLida[], vezes: ReadonlyMap<string, number>): LinhaLida[] {
  return linhas.map(({ identificador, ...l }) => (identificador !== undefined && vezes.get(identificador) === 1 ? { ...l, identificador } : l));
}

export const resumir = (data: Data | null, descricao: string, valor: number | null): string => [data && dataInteira(data), descricao, valor !== null && reais(valor)].filter(Boolean).join(' · ');
