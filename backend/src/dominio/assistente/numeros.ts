import { lerDinheiro } from '../dinheiro.ts';

/** Leitura de valores em português: algarismos, por extenso e gíria. Sempre em centavos. */

const UNIDADES: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
};
const DE_DEZ_A_DEZENOVE: Record<string, number> = {
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezasseis: 16, dezessete: 17, dezoito: 18, dezenove: 19,
};
const DEZENAS: Record<string, number> = {
  vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90,
};
const CENTENAS: Record<string, number> = {
  cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300,
  quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500, seiscentos: 600,
  seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800,
  novecentos: 900, novecentas: 900,
};

export interface Palavra {
  texto: string;
  inicio: number;
  fim: number;
}

export function separarPalavras(texto: string): Palavra[] {
  return [...texto.matchAll(/r\$|\d+(?:[.,]\d+)*|[a-z]+|[^\sa-z\d]/g)].map((m) => ({
    texto: m[0],
    inicio: m.index,
    fim: m.index + m[0].length,
  }));
}

/** Lê um número por extenso até 999 a partir da posição `i`. Devolve o valor e onde parou. */
function lerCentenaPorExtenso(p: readonly Palavra[], i: number): { valor: number; proxima: number } | null {
  let valor = 0;
  let pos = i;
  /** Só aceita um pedaço menor que o anterior: "vinte e cinco" sim, "cinco e vinte" não. */
  let teto = 1000;
  let leu = false;
  for (;;) {
    const salto = leu && p[pos]?.texto === 'e' ? 1 : 0;
    const palavra = p[pos + salto]?.texto ?? '';
    const v = CENTENAS[palavra] ?? DEZENAS[palavra] ?? DE_DEZ_A_DEZENOVE[palavra] ?? UNIDADES[palavra];
    if (v === undefined) break;
    const ordem = v >= 100 ? 100 : v >= 20 ? 10 : v >= 10 ? 9 : 1;
    if (v >= teto || (leu && salto === 0)) break;
    valor += v;
    // Depois de centena cabe dezena; depois de dezena, só unidade; depois de 10 a 19, nada.
    teto = ordem === 100 ? 100 : ordem === 10 ? 10 : 0;
    // "cem" não continua ("cem e vinte" não existe; o certo é "cento e vinte").
    if (palavra === 'cem') teto = 0;
    pos += salto + 1;
    leu = true;
    if (teto === 0 || ordem === 1) break;
  }
  return leu ? { valor, proxima: pos } : null;
}

export interface NumeroLido {
  /** Em centavos. */
  centavos: number;
  proxima: number;
  /** Escrito com casas decimais ou ponto de milhar. */
  comCasas: boolean;
  /** Escrito com "mil", "k" ou "milhão". */
  comEscala: boolean;
  porExtenso: boolean;
}

/** Lê um número (algarismos ou extenso, com mil, k ou milhão) a partir da palavra `i`. */
export function lerNumero(p: readonly Palavra[], i: number): NumeroLido | null {
  const primeira = p[i];
  if (!primeira) return null;
  const ehAlgarismo = /^\d/.test(primeira.texto);

  let base: number;
  let pos: number;
  let comCasas = false;
  if (ehAlgarismo) {
    const lido = lerDinheiro(primeira.texto);
    if (lido === null) return null;
    base = lido;
    pos = i + 1;
    comCasas = /[.,]/.test(primeira.texto);
  } else if (primeira.texto === 'mil') {
    base = 100;
    pos = i;
  } else {
    const lido = lerCentenaPorExtenso(p, i);
    if (!lido) return null;
    base = lido.valor * 100;
    pos = lido.proxima;
  }

  const escala = p[pos]?.texto;
  if (escala === 'k' && ehAlgarismo) {
    return { centavos: base * 1000, proxima: pos + 1, comCasas, comEscala: true, porExtenso: false };
  }
  if (escala === 'mil') {
    const resto = lerResto(p, pos + 1);
    return {
      centavos: base * 1000 + resto.centavos,
      proxima: resto.proxima,
      comCasas,
      comEscala: true,
      porExtenso: !ehAlgarismo,
    };
  }
  if (escala === 'milhao' || escala === 'milhoes') {
    return { centavos: base * 1_000_000, proxima: pos + 1, comCasas, comEscala: true, porExtenso: !ehAlgarismo };
  }
  return { centavos: base, proxima: pos, comCasas, comEscala: false, porExtenso: !ehAlgarismo };
}

/** O que vem depois de "mil": "mil e duzentos", "2 mil e 500", "3 mil quinhentos". */
function lerResto(p: readonly Palavra[], i: number): { centavos: number; proxima: number } {
  const salto = p[i]?.texto === 'e' ? 1 : 0;
  const palavra = p[i + salto]?.texto ?? '';
  if (/^\d{1,3}$/.test(palavra)) {
    // "2 mil e 500 no mercado" é 2.500; "mil e 3 parcelas" não é.
    const seguinte = p[i + salto + 1]?.texto ?? '';
    if (salto === 1 && Number(palavra) >= 10 && !/^(?:x|vezes|parcelas|prestacoes|centavos)$/.test(seguinte)) {
      return { centavos: Number(palavra) * 100, proxima: i + salto + 1 };
    }
    return { centavos: 0, proxima: i };
  }
  const lido = lerCentenaPorExtenso(p, i + salto);
  if (!lido || (salto === 0 && lido.valor < 100)) return { centavos: 0, proxima: i };
  return { centavos: lido.valor * 100, proxima: lido.proxima };
}

const MOEDA = /^(?:reais|real|reau|reaus|conto|contos|pila|pilas|mango|mangos|pau|paus|prata|pratas|dinheiros|rs)$/;

/** Palavra antes do número que indica preço. */
const ANTES_DE_PRECO =
  /^(?:por|custou|custa|custando|deu|foi|foram|saiu|ficou|paguei|gastei|recebi|ganhei|caiu|entrou|torrei|valor|total|comprei|emprestei|guardei|transferi|mandei|tirei|retirei|vendi|poupei|separei|igual|salario|aluguel|pago|recebo|ganho|passei|depositei|coloquei|peguei|devolvi|saquei|quitei)$/;

/** Palavra depois do número que mostra que ele é um valor, e não uma quantidade. */
const DEPOIS_DE_VALOR =
  /^(?:no|na|nos|nas|de|do|da|dos|das|com|em|pro|pra|pros|pras|para|pelo|pela|ao|a|e|hoje|ontem|anteontem|pix|debito|credito|cartao|dinheiro|por|todo|toda|cada|mensal|mensais|que|reservado|emprestado|emprestados|em)$/;

/** Unidades: "2 kg", "500 ml", "10 minutos". Nunca são dinheiro. */
const UNIDADE_DE_MEDIDA =
  /^(?:kg|kgs|quilo|quilos|g|gramas|ml|l|litro|litros|km|kms|m|cm|metros|min|minutos|hora|horas|h|hs|dia|dias|semana|semanas|mes|meses|ano|anos|unidade|unidades|un|x|vezes|parcelas|parcela|prestacoes|pessoas|caixas|pacotes|garrafas|latas|duzias|duzia|gb|mb|polegadas)$/;

export interface ValorAchado {
  centavos: number;
  inicio: number;
  fim: number;
  /** 3: tem moeda ou "mil"; 2: tem centavos ou vem depois de "por", "gastei"...; 1: número solto; 0: parece quantidade. */
  forca: 0 | 1 | 2 | 3;
}

/** Acha todos os valores em dinheiro do texto simples. Trechos riscados (espaços) são ignorados. */
export function acharValores(texto: string): ValorAchado[] {
  const p = separarPalavras(texto);
  const achados: ValorAchado[] = [];
  let i = 0;
  while (i < p.length) {
    const atual = p[i];
    if (!atual) break;
    const temCifrao = atual.texto === 'r$';
    const iNumero = temCifrao ? i + 1 : i;
    const lido = lerNumero(p, iNumero);
    if (!lido) {
      i++;
      continue;
    }
    const antes = p[i - 1]?.texto ?? '';
    let depois = p[lido.proxima]?.texto ?? '';

    // Porcentagem, ordinal, hora e medida não são dinheiro. "Assaí: 230" é; "15:30" e "15h30" não.
    const fimDeHora = /^[:/h]$/.test(antes) && /^\d/.test(p[i - 2]?.texto ?? '') && p[i - 1]?.fim === atual.inicio;
    const comecoDeHora = /^[:/]$/.test(depois) && /^\d/.test(p[lido.proxima + 1]?.texto ?? '');
    if (!temCifrao && (/^[%ºª°]$/.test(depois) || fimDeHora || comecoDeHora || UNIDADE_DE_MEDIDA.test(depois))) {
      i = lido.proxima + 1;
      continue;
    }

    let centavos = lido.centavos;
    let proxima = lido.proxima;
    let forca: ValorAchado['forca'];

    if (/^centavos?$/.test(depois)) {
      centavos = Math.round(lido.centavos / 100);
      proxima++;
      forca = 3;
    } else {
      const temMoeda = MOEDA.test(depois);
      if (temMoeda) proxima++;
      const comCentavos = lerCentavos(p, proxima, !lido.comCasas && !lido.comEscala);
      if (comCentavos) {
        centavos += comCentavos.centavos;
        proxima = comCentavos.proxima;
      }
      depois = p[proxima]?.texto ?? '';
      if (temCifrao || temMoeda || comCentavos || lido.comEscala) forca = 3;
      else if (lido.comCasas) forca = 2;
      else if (lido.porExtenso && centavos <= 200) {
        // "um tênis", "duas pizzas": artigo ou quantidade, não valor.
        i = lido.proxima;
        continue;
      } else if (antes === 'comprei' && /^[a-z]/.test(depois) && !DEPOIS_DE_VALOR.test(depois)) forca = 0; // "comprei 3 camisetas"
      else if (ANTES_DE_PRECO.test(antes)) forca = 2;
      else if (depois === '' || /^[.,;!?+)]$/.test(depois) || DEPOIS_DE_VALOR.test(depois)) forca = 1;
      else forca = 0;
    }
    if (centavos > 0) {
      achados.push({ centavos, inicio: atual.inicio, fim: p[proxima - 1]?.fim ?? atual.fim, forca });
    }
    i = Math.max(proxima, i + 1);
  }
  return escolherValores(achados, texto);
}

/**
 * "10 reais e 50 centavos" e "cinquenta e cinco e noventa" (55,90). Sem a palavra "centavos", só vale
 * de 10 a 99 e sem nada entre os dois números: "50 no mercado e 20 de uber" continua sendo dois gastos.
 */
function lerCentavos(p: readonly Palavra[], i: number, inteiro: boolean): { centavos: number; proxima: number } | null {
  if (p[i]?.texto !== 'e') return null;
  const lido = lerNumero(p, i + 1);
  if (!lido || lido.comCasas || lido.comEscala || lido.centavos >= 10_000) return null;
  const depois = p[lido.proxima]?.texto ?? '';
  if (/^centavos?$/.test(depois)) return { centavos: Math.round(lido.centavos / 100), proxima: lido.proxima + 1 };
  if (inteiro && lido.centavos >= 1000 && (depois === '' || /^[.,;!?)]$/.test(depois) || /^(?:no|na|nos|nas|de|do|da|em|com|pro|pra|para|hoje|ontem|anteontem)$/.test(depois))) {
    return { centavos: Math.round(lido.centavos / 100), proxima: lido.proxima };
  }
  return null;
}

function escolherValores(achados: ValorAchado[], texto: string): ValorAchado[] {
  if (achados.length <= 1) return achados;
  const maior = Math.max(...achados.map((a) => a.forca));
  if (maior === 0) {
    // Lista sem preposição: "50 mercado 20 uber". Só vale se todos parecem preço.
    return achados.every((a) => a.centavos >= 500) ? achados : achados.slice(0, 1);
  }
  const temPrecoDepois = /\bpor\b|\bcustou\b|\bdeu\b|\bficou\b|\bsaiu\b/.test(texto);
  return achados.filter((a) => a.forca > 0 || (!temPrecoDepois && a.centavos >= 1000));
}
