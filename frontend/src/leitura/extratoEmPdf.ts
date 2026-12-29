import { type Data, type Mes, dataInteira, mesDe } from '../util/datas.ts';
import { simplificar } from '../util/texto.ts';
import { juntar } from './tabela.ts';
import type { LinhaLida } from './tipos.ts';
import { type JeitoDaData, acharData, anoPerto, arrumar, lerValor } from './valores.ts';

/** Acha os lançamentos no texto de um PDF. Cada banco desenha de um jeito, então aqui é tudo pista. */

export interface Pedaco {
  texto: string;
  x: number;
  direita: number;
}
export interface PaginaDoPdf {
  largura: number;
  /** De cima para baixo; os pedaços, da esquerda para a direita. */
  linhas: Pedaco[][];
}
export interface ExtratoLido {
  linhas: LinhaLida[];
  cartao: boolean | null;
  fatura: Mes | null;
  /** Valores escritos fora dos lançamentos. Se um deles é a soma das compras, a leitura está inteira. */
  totais: number[];
}

const NUMERO = '(?:\\d{1,3}(?:\\.\\d{3})+|\\d+),\\d{2}';
const DINHEIRO_NO_FIM = new RegExp(`(?:^|\\s)(\\(?(?:[-+] ?)?(?:R\\$ ?)?(?:[-+] ?)?${NUMERO}\\)?(?: ?\\([-+]\\)| ?[-+]| ?[DC])?)$`);
const SO_DINHEIRO = new RegExp(`^(?:R\\$ ?)?${NUMERO}$`);
/** Linhas de resumo no meio dos lançamentos. */
const RESUMO = /^(saldos?|s a l d o|sdo|total|subtotal|limite|disponivel|resumo|periodo|vencimento|fechamento|emissao|pagamento minimo|proxim[ao]s?|rendimento liquido|valor (?:total|da fatura)|pagina|(?:a|ate) \d)\b/;
const FUTURO = /proximas? faturas?|lancamentos futuros|parcelas futuras|(?:saidas|entradas) futuras/;
const VOLTA = /^(lancamentos|compras|transacoes|pagamentos|despesas|movimentacoes)\b/;
const ENTRADA_PELO_TEXTO = /\b(recebid[oa]s?|creditos?|depositos?|salario|rendimentos?|estorno|resgate|devolucao|reembolso)\b/;

export function entenderPdf(paginas: readonly PaginaDoPdf[], hoje: Data): ExtratoLido {
  const inteiro = arrumar(paginas.flatMap((p) => p.linhas.map((l) => l.map((x) => x.texto).join(' '))).join(' '));
  const cartao = ehCartao(simplificar(inteiro));
  const vencimento = cartao === false ? null : acharVencimento(inteiro, hoje);
  const jeito: JeitoDaData = { ano: anoPerto(vencimento ?? ultimaData(inteiro, hoje) ?? hoje) };

  const achados: { data: Data; descricao: string; valor: number; semSinal: boolean }[] = [];
  const totais: number[] = [];
  let dia: Data | null = null;
  // "Total de saídas": o que vem embaixo saiu, mesmo sem sinal.
  let sentido: 1 | -1 | null = null;
  let futuro = false;
  let colunas: { entrada: Pedaco; saida: Pedaco } | null = null;
  let saldo: number | null = null;
  // Descrição numa linha e valor na de baixo.
  let solta: string | null = null;

  for (const linha of paginas.flatMap(emColunas).flat()) {
    const pecas = separar(linha);
    const texto = arrumar(pecas.flatMap((p) => (p.valor === null ? [p.texto] : [])).join(' '));
    const valores = pecas.flatMap((p) => (p.valor === null ? [] : [{ ...p, valor: p.valor }]));
    const simples = simplificar(texto);
    const achada = acharData(texto, jeito);

    if (!achada && FUTURO.test(simples)) futuro = true;
    else if (futuro && valores.length === 0 && VOLTA.test(simples)) futuro = false;
    if (futuro) continue;
    const titulos = tituloDasColunas(linha);
    if (titulos && valores.length === 0) {
      colunas = titulos;
      continue;
    }

    let resto = texto;
    if (achada) {
      dia = achada.data;
      resto = depoisDaData(texto.slice(achada.tamanho));
      // Data do lançamento e data contábil, lado a lado.
      const outra = acharData(resto, jeito);
      if (outra) resto = depoisDaData(resto.slice(outra.tamanho));
    }
    const oQue = simplificar(resto);
    if (/^total de (?:entradas|creditos)\b/.test(oQue)) sentido = 1;
    if (/^total de (?:saidas|debitos)\b/.test(oQue)) sentido = -1;
    if (RESUMO.test(oQue)) {
      totais.push(...valores.map((v) => Math.abs(v.valor)));
      if (/^s/.test(oQue) && valores.length === 1) saldo = valores[0]?.valor ?? null;
      solta = null;
      continue;
    }
    if (valores.length === 0) {
      solta = achada && resto !== '' ? resto : null;
      continue;
    }
    const daDeCima = achada ? null : solta;
    solta = null;
    const descricao = limpar(juntar([daDeCima ?? '', resto]));
    const temData = achada !== null || daDeCima !== null;
    if (dia === null || !/\p{L}.*\p{L}/u.test(descricao) || (cartao !== false && !temData)) {
      totais.push(...valores.map((v) => Math.abs(v.valor)));
      continue;
    }
    // No extrato o segundo número é o saldo. Na fatura o primeiro pode ser em dólar.
    const v = cartao ? valores.at(-1) : valores[0];
    if (!v || v.valor === 0) continue;
    let { valor } = v;
    let semSinal = !/[-+()DC]/.test(v.texto);
    const novoSaldo = valores.length > 1 && cartao === false ? (valores.at(-1)?.valor ?? null) : null;
    if (semSinal) {
      if (colunas) {
        valor *= distancia(v, colunas.saida) < distancia(v, colunas.entrada) ? -1 : 1;
        semSinal = false;
      } else if (sentido !== null) {
        valor *= sentido;
        semSinal = false;
      } else if (novoSaldo !== null && saldo !== null && (saldo - valor === novoSaldo || saldo + valor === novoSaldo)) {
        valor = novoSaldo - saldo;
        semSinal = false;
      }
    }
    if (novoSaldo !== null) saldo = novoSaldo;
    achados.push({ data: dia, descricao, valor, semSinal });
  }

  // Se o banco escreve o menos nas saídas, o que veio sem sinal entrou. Se não escreve em nenhuma, o texto ajuda.
  const escreveMenos = achados.some((a) => !a.semSinal && a.valor < 0);
  const linhas = achados.map(({ semSinal, ...a }) => (semSinal && cartao === false && !escreveMenos && !ENTRADA_PELO_TEXTO.test(simplificar(a.descricao)) ? { ...a, valor: -a.valor } : a));
  return { linhas, cartao, fatura: vencimento && mesDe(vencimento), totais };
}

function ehCartao(t: string): boolean | null {
  const pistas = (lista: readonly RegExp[]) => lista.filter((r) => r.test(t)).length;
  const deCartao = pistas([/\bfatura\b/, /pagamento minimo/, /\bvencimento\b/, /limite (?:total|de credito|utilizado|disponivel)/, /melhor (?:dia|data)/, /rotativo/]);
  const deConta = pistas([/saldo (?:anterior|do dia|inicial|final|em conta)/, /\bagencia\b/, /conta corrente|conta de pagamento/, /\bextrato\b/, /total de (?:entradas|saidas)/, /\bpix\b/]);
  return deCartao === deConta ? null : deCartao > deConta;
}

const SEM_ANO: JeitoDaData = { ano: () => 0 };
/** Primeira data completa depois da palavra "vencimento". */
function acharVencimento(texto: string, hoje: Data): Data | null {
  const simples = simplificar(texto);
  const jeito: JeitoDaData = { ano: anoPerto(hoje, 62) };
  for (const m of simples.matchAll(/(?:vencimento|\bvence em|\bfatura)\b[^0-9]{0,80}/g)) {
    const data = acharData(simples.slice(m.index + m[0].length, m.index + m[0].length + 30), jeito)?.data;
    if (data) return data;
  }
  return null;
}
/** A data completa mais nova do arquivo, para saber de que ano são as que vêm só com dia e mês. */
function ultimaData(texto: string, hoje: Data): Data | null {
  const limite = `${Number(hoje.slice(0, 4)) + 1}${hoje.slice(4)}`;
  const datas = [...simplificar(texto).matchAll(/\b\d{1,2}(?:[-/.]\d{1,2}[-/.]\d{2,4}| (?:de )?[a-z]{3,9}\.? (?:de )?\d{4})\b/g)].flatMap((m) => acharData(m[0], SEM_ANO)?.data ?? []);
  return datas.filter((d) => d <= limite).sort().at(-1) ?? null;
}

const depoisDaData = (t: string): string => t.replace(/^[\s\-:,.|]+/, '').replace(/^\d{2}[:h]\d{2}(?::\d{2})?\s*/, '');

/** Tira o que não ajuda a reconhecer o lugar: final do cartão e número de documento. */
function limpar(descricao: string): string {
  const t = descricao
    .replace(/(?:^|\s)[•*xX.]{3,}\s?\d{4}(?=\s|$)/g, ' ')
    .replace(/\s\d{6,}$/, '')
    .replace(/^[\s\-•·|]+|[\s\-•·|]+$/g, '')
    .replace(/\s+/g, ' ');
  // "Pagamento em 05 DEZ" na fatura é a fatura passada sendo paga.
  return (/^pagamento em \d{1,2}\b/i.test(t) ? 'Pagamento recebido' : t).slice(0, 200);
}

interface Peca extends Pedaco {
  valor: number | null;
}
/** Separa o texto do dinheiro. "R$", "-" e "D" às vezes vêm soltos ao lado do número. */
function separar(linha: readonly Pedaco[]): Peca[] {
  const juntos: Pedaco[] = [];
  for (const [i, p] of linha.entries()) {
    const texto = arrumar(p.texto);
    const antes = juntos.at(-1);
    const depois = arrumar(linha[i + 1]?.texto ?? '');
    if (antes && /^(?:[-+] ?)?R\$(?: ?[-+])?$|^[-+]$/.test(antes.texto) && /^(?:R\$|\d)/.test(texto)) {
      antes.texto = `${antes.texto} ${texto}`;
      antes.direita = p.direita;
    } else if (antes && SO_DINHEIRO.test(antes.texto) && (/^(?:\([-+]\)|[DC])$/.test(texto) || (/^[-+]$/.test(texto) && !/^(?:R\$|\d)/.test(depois)))) antes.texto = `${antes.texto} ${texto}`;
    else if (texto) juntos.push({ ...p, texto });
  }
  return juntos.flatMap((p) => {
    const dinheiros: Peca[] = [];
    let { texto } = p;
    for (let m = DINHEIRO_NO_FIM.exec(texto); m?.[1] && dinheiros.length < 3; m = DINHEIRO_NO_FIM.exec(texto)) {
      dinheiros.unshift({ texto: m[1], x: p.x, direita: p.direita, valor: lerValor(m[1]) });
      texto = texto.slice(0, m.index).trim();
    }
    return texto ? [{ ...p, texto, valor: null }, ...dinheiros] : dinheiros;
  });
}

function tituloDasColunas(linha: readonly Pedaco[]): { entrada: Pedaco; saida: Pedaco } | null {
  const achar = (r: RegExp) => linha.find((p) => r.test(simplificar(p.texto)));
  const entrada = achar(/^(?:creditos?|entradas?)\b/);
  const saida = achar(/^(?:debitos?|saidas?)\b/);
  return entrada && saida ? { entrada, saida } : null;
}
const distancia = (a: Pedaco, b: Pedaco): number => Math.min(Math.abs(a.direita - b.direita), Math.abs((a.x + a.direita) / 2 - (b.x + b.direita) / 2));

/** Fatura com duas colunas de compras lado a lado: lê a da esquerda inteira e depois a da direita. */
function emColunas(pagina: PaginaDoPdf): Pedaco[][][] {
  const comecos = pagina.linhas
    .flat()
    .flatMap((p) => (acharData(arrumar(p.texto), { ano: () => 2024 }) ? [p.x] : []))
    .sort((a, b) => a - b);
  const salto = comecos.findIndex((x, i) => i > 0 && x - (comecos[i - 1] ?? x) > pagina.largura * 0.25);
  const corte = comecos[salto];
  if (salto < 3 || corte === undefined || comecos.length - salto < 3) return [pagina.linhas];
  const lado = (serve: (p: Pedaco) => boolean) => pagina.linhas.map((l) => l.filter(serve)).filter((l) => l.length > 0);
  return [lado((p) => p.x < corte - 4), lado((p) => p.x >= corte - 4)];
}

/** Para mostrar num aviso. */
export const periodo = (linhas: readonly LinhaLida[]): string => {
  const datas = linhas.map((l) => l.data).sort();
  const [de, ate] = [datas[0], datas.at(-1)];
  return de && ate ? (de === ate ? dataInteira(de) : `${dataInteira(de)} a ${dataInteira(ate)}`) : '';
};
