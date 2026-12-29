import {
  type Data,
  type Mes,
  dataValida,
  diaDaSemana,
  mesDe,
  montarData,
  nomeDoMes,
  partesDaData,
  primeiroDia,
  somarDias,
  somarMeses,
  ultimoDia,
  ultimoDiaDoMes,
} from '../datas.ts';
import type { Folha } from './folha.ts';

const MESES: Record<string, number> = {
  janeiro: 1, jan: 1, fevereiro: 2, fev: 2, marco: 3, mar: 3, abril: 4, abr: 4, maio: 5, mai: 5,
  junho: 6, jun: 6, julho: 7, jul: 7, agosto: 8, ago: 8, setembro: 9, set: 9, outubro: 10, out: 10,
  novembro: 11, nov: 11, dezembro: 12, dez: 12,
};
const NOME_DE_MES = 'janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro';
const MES_CURTO = 'jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez';

const DIAS_DA_SEMANA: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};
const DIA_DA_SEMANA = 'domingo|segunda|terca|quarta|quinta|sexta|sabado';

const EXTENSO_PEQUENO: Record<string, number> = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
};
const pequeno = (t: string): number => EXTENSO_PEQUENO[t] ?? Number(t);

const ARTIGO = '(?:(?:n[oa]|d[oa]|em|de|para|pra|pro|ate|desde|a|o)\\s+)?';

/** Dia do mês mais próximo que já passou (ou é hoje). */
function diaQuePassou(dia: number, hoje: Data): Data | null {
  if (dia < 1 || dia > 31) return null;
  let mes = mesDe(hoje);
  for (let i = 0; i < 12; i++) {
    if (dia <= ultimoDiaDoMes(mes)) {
      const { ano, mes: m } = partesDaData(primeiroDia(mes));
      const data = montarData(ano, m, dia);
      if (data <= hoje) return data;
    }
    mes = somarMeses(mes, -1);
  }
  return null;
}

/** Dia do mês mais próximo que ainda vem (ou é hoje). */
function diaQueVem(dia: number, hoje: Data): Data | null {
  if (dia < 1 || dia > 31) return null;
  let mes = mesDe(hoje);
  for (let i = 0; i < 12; i++) {
    if (dia <= ultimoDiaDoMes(mes)) {
      const { ano, mes: m } = partesDaData(primeiroDia(mes));
      const data = montarData(ano, m, dia);
      if (data >= hoje) return data;
    }
    mes = somarMeses(mes, 1);
  }
  return null;
}

function diaEMes(dia: number, mes: number, anoTexto: string | undefined, hoje: Data, futuro: boolean): Data | null {
  const { ano } = partesDaData(hoje);
  if (anoTexto) {
    const a = Number(anoTexto.length === 2 ? `20${anoTexto}` : anoTexto);
    const data = montarData(a, mes, dia);
    return dataValida(data) ? data : null;
  }
  const candidatos = [ano + 1, ano, ano - 1, ano - 2, ano - 3, ano - 4]
    .map((a) => montarData(a, mes, dia))
    .filter(dataValida);
  return futuro
    ? ([...candidatos].reverse().find((d) => d >= hoje) ?? null)
    : (candidatos.find((d) => d <= hoje) ?? null);
}

/** Verbo no futuro: "vou pagar dia 5", "vence dia 10". Aí a data é a próxima, não a que passou. */
export function falaDoFuturo(simples: string): boolean {
  return /\b(?:vou|vai|vamos|preciso|precisa|tenho que|tem que|falta|pagar|vence|vencendo|vencimento|agendar|agendado|agenda|a pagar|para pagar|pra pagar|proxim[oa]|que vem|amanha)\b/.test(simples);
}

export interface DataLida {
  data: Data;
  inicio: number;
  fim: number;
}

/**
 * Acha a data na frase, risca e devolve. Sem ano ou sem mês, vale a data passada mais próxima;
 * se a frase fala do futuro, a próxima.
 */
export function tirarData(folha: Folha, hoje: Data, futuro = falaDoFuturo(folha.simples)): DataLida | null {
  const tentar = (regex: RegExp, ler: (m: RegExpExecArray) => Data | null): DataLida | null => {
    const m = regex.exec(folha.resto);
    if (!m) return null;
    const data = ler(m);
    if (data === null) return null;
    folha.riscar(m.index, m.index + m[0].length);
    return { data, inicio: m.index, fim: m.index + m[0].length };
  };

  const relativa =
    tentar(new RegExp(`\\b(?:anteontem|antes de ontem)\\b`), () => somarDias(hoje, -2)) ??
    tentar(new RegExp(`\\bdepois de amanha\\b`), () => somarDias(hoje, 2)) ??
    tentar(new RegExp(`\\b${ARTIGO}ontem(?:\\s+(?:a noite|de manha|a tarde|de noite))?\\b`), () => somarDias(hoje, -1)) ??
    tentar(new RegExp(`\\b${ARTIGO}amanha\\b`), () => somarDias(hoje, 1)) ??
    tentar(/\b(?:hoje(?:\s+(?:cedo|de manha|a tarde|a noite))?|agora(?:\s+(?:ha pouco|mesmo|pouco))?)\b/, () => hoje) ??
    tentar(/\b(?:ha|faz|tem)\s+(\d{1,3}|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+dias?(?:\s+atras)?\b/, (m) =>
      somarDias(hoje, -pequeno(m[1] ?? '0')),
    ) ??
    tentar(/\b(\d{1,3}|um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez)\s+dias?\s+atras\b/, (m) =>
      somarDias(hoje, -pequeno(m[1] ?? '0')),
    ) ??
    tentar(new RegExp(`\\b${ARTIGO}semana passada\\b`), () => somarDias(hoje, -7));
  if (relativa) return relativa;

  const porMes =
    tentar(
      // O nome curto sem "de" não pode ser seguido de "de": "1 set de panelas" não é setembro.
      new RegExp(
        `\\b${ARTIGO}(?:dia\\s+)?(\\d{1,2}|primeiro)(?:º|o)?(?:\\s+(?:de\\s+)?(?=${NOME_DE_MES})|\\s*(?:de\\s+|/)(?=${MES_CURTO})|\\s+(?=(?:${MES_CURTO})\\b(?!\\s+de\\s+[a-z])))(${NOME_DE_MES}|${MES_CURTO})\\b(?:\\s*(?:de\\s+|/)?(\\d{4}))?`,
      ),
      (m) => diaEMes(m[1] === 'primeiro' ? 1 : Number(m[1]), MESES[m[2] ?? ''] ?? 0, m[3], hoje, futuro),
    ) ??
    tentar(new RegExp(`(?:\\b${ARTIGO}(?:dia\\s+)?|^)\\b(\\d{1,2})[/](\\d{1,2})(?:[/](\\d{4}|\\d{2}))?\\b`), (m) =>
      diaEMes(Number(m[1]), Number(m[2]), m[3], hoje, futuro),
    );
  if (porMes) return porMes;

  const dia = tentar(new RegExp(`\\b${ARTIGO}(?:ultimo\\s+)?dia\\s+(\\d{1,2}|primeiro)(?:º|o)?\\b`), (m) => {
    const n = m[1] === 'primeiro' ? 1 : Number(m[1]);
    return futuro ? diaQueVem(n, hoje) : diaQuePassou(n, hoje);
  });
  if (dia) return dia;

  return tentar(
    new RegExp(
      `\\b${ARTIGO}(?:(ultim[oa]|proxim[oa])\\s+)?(${DIA_DA_SEMANA})(?:[- ]feira)?(?:\\s+(passad[oa]|retrasad[oa]|que vem))?\\b(?!\\s+(?:parcela|via|vez))`,
    ),
    (m) => {
      const alvo = DIAS_DA_SEMANA[m[2] ?? ''] ?? 0;
      const vem = m[3] === 'que vem' || m[1]?.startsWith('proxim') === true;
      const distancia = (diaDaSemana(hoje) - alvo + 7) % 7;
      if (vem) return somarDias(hoje, 7 - distancia);
      // "Sexta passada" dita numa sexta é a da semana anterior; só "sexta" é hoje mesmo.
      const forcaPassado = m[3] !== undefined || m[1] !== undefined;
      const voltar = distancia === 0 && forcaPassado ? 7 : distancia;
      return somarDias(hoje, -voltar - (m[3]?.startsWith('retrasad') === true ? 7 : 0));
    },
  );
}

export interface Periodo {
  de: Data;
  ate: Data;
  /** Preenchido quando o período é um mês inteiro. */
  mes: Mes | null;
  /** Como falar do período: "em novembro", "hoje", "esta semana". */
  rotulo: string;
}

const periodoDoMes = (mes: Mes, hoje: Data): Periodo => ({
  de: primeiroDia(mes),
  ate: ultimoDia(mes),
  mes,
  rotulo: mes === mesDe(hoje) ? 'este mês' : `em ${nomeDoMes(mes, mes.slice(0, 4) !== hoje.slice(0, 4))}`,
});

/** Período de uma pergunta. Sem nada escrito, vale o mês atual. */
export function tirarPeriodo(folha: Folha, hoje: Data): Periodo {
  if (folha.tirar(/\b(?:(?:n[eo]sse|neste|este|esse|no|do|deste|desse)\s+)?mes passado\b|\b(?:no\s+)?ultimo mes\b/)) {
    return periodoDoMes(somarMeses(mesDe(hoje), -1), hoje);
  }
  const ultimos = folha.tirar(/\b(?:nos\s+)?ultimos\s+(\d{1,3}|dez|sete|quinze|trinta)\s+dias\b/);
  if (ultimos) {
    const n = Math.min(400, Math.max(1, { dez: 10, sete: 7, quinze: 15, trinta: 30 }[ultimos[1] ?? ''] ?? Number(ultimos[1])));
    return { de: somarDias(hoje, 1 - n), ate: hoje, mes: null, rotulo: `nos últimos ${n} dias` };
  }
  const nome =
    folha.tirar(new RegExp(`\\b(?:(?:em|no mes de|de|do mes de|mes de|n[oa])\\s+)?(${NOME_DE_MES})\\b(?:\\s+(?:de\\s+)?(\\d{4}))?`)) ??
    folha.tirar(new RegExp(`\\b(?:em|de|mes)\\s+(${MES_CURTO})\\b(?:\\s+(?:de\\s+)?(\\d{4}))?`));
  if (nome) {
    const numero = MESES[nome[1] ?? ''] ?? 1;
    const { ano } = partesDaData(hoje);
    const mm = String(numero).padStart(2, '0');
    let mes = nome[2] ? `${nome[2]}-${mm}` : `${ano}-${mm}`;
    // "Em novembro" dito em janeiro é o do ano passado.
    if (!nome[2] && mes > mesDe(hoje)) mes = `${ano - 1}-${mm}`;
    return periodoDoMes(mes, hoje);
  }
  if (folha.tirar(/\b(?:n?essa|n?esta|dessa|desta|na)\s+semana\b(?!\s+passada)/)) {
    const inicio = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7));
    return { de: inicio, ate: somarDias(inicio, 6), mes: null, rotulo: 'nesta semana' };
  }
  if (folha.tirar(/\b(?:na\s+)?(?:semana passada|ultima semana)\b/)) {
    const inicio = somarDias(hoje, -((diaDaSemana(hoje) + 6) % 7) - 7);
    return { de: inicio, ate: somarDias(inicio, 6), mes: null, rotulo: 'na semana passada' };
  }
  if (folha.tirar(/\b(?:n?esse|n?este|no|desse|deste)\s+ano\b(?!\s+passado)/)) {
    const ano = hoje.slice(0, 4);
    return { de: `${ano}-01-01`, ate: `${ano}-12-31`, mes: null, rotulo: 'neste ano' };
  }
  if (folha.tirar(/\b(?:no\s+)?ano passado\b/)) {
    const ano = Number(hoje.slice(0, 4)) - 1;
    return { de: `${ano}-01-01`, ate: `${ano}-12-31`, mes: null, rotulo: 'no ano passado' };
  }
  if (folha.tirar(/\b(?:(?:n?esse|n?este|no|do|deste|desse|o)\s+)?mes(?:\s+(?:atual|todo|inteiro))?\b/)) {
    return periodoDoMes(mesDe(hoje), hoje);
  }
  const comHoje = /\bhoje\b/.test(folha.resto);
  const comOntem = /\bontem\b/.test(folha.resto) && !/\b(?:anteontem|antes de ontem)\b/.test(folha.resto);
  const dia = tirarData(folha, hoje, false);
  if (dia) {
    const rotulo = comHoje ? 'hoje' : comOntem ? 'ontem' : `no dia ${dia.data.slice(8)}/${dia.data.slice(5, 7)}`;
    return { de: dia.data, ate: dia.data, mes: null, rotulo };
  }
  return periodoDoMes(mesDe(hoje), hoje);
}
