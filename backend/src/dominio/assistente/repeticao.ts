import type { Folha } from './folha.ts';
import type { Frequencia, RegraDoDia } from '../recorrencias.ts';

const EXTENSO: Record<string, number> = {
  duas: 2, dois: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11,
  doze: 12, quinze: 15, dezoito: 18, vinte: 20, vintequatro: 24,
};
const N = '(\\d{1,3}|duas|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|quinze|dezoito|vinte)';
const numero = (t: string | undefined): number => (t === undefined ? 0 : (EXTENSO[t] ?? Number(t)));

export interface ParcelasLidas {
  quantidade: number;
  /** Primeira parcela a registrar, quando a compra já está em andamento. */
  aPartirDa: number;
  /** "3x de 100": o valor da frase é de cada parcela, não da compra. */
  valorEDeCadaParcela: boolean;
}

/** "em 3x", "3 vezes", "10x de 50", "parcela 3 de 10". */
export function tirarParcelas(folha: Folha): ParcelasLidas | null {
  const andamento =
    folha.tirar(/\b(?:n[ao]\s+)?parcela\s+(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})\b/) ??
    folha.tirar(/\b(\d{1,3})(?:ª|a)?\s+parcela\s+de\s+(\d{1,3})\b(?!\s*(?:reais|,\d))/);
  if (andamento) {
    const aPartirDa = Number(andamento[1]);
    const quantidade = Number(andamento[2]);
    if (quantidade >= 2 && quantidade <= 360 && aPartirDa >= 1 && aPartirDa <= quantidade) {
      // Quem fala "parcela 3 de 10, 150 reais" está dizendo o valor da parcela.
      return { quantidade, aPartirDa, valorEDeCadaParcela: true };
    }
  }
  const semJuros = '(?:\\s+(?:sem|com)\\s+juros)?(?:\\s+iguais)?';
  const m =
    folha.tirar(new RegExp(`\\b(?:(?:parcelad[oa]s?|parcelei|dividi(?:d[oa])?|divid[oa]|paguei|pagando)\\s+)?(?:em\\s+|por\\s+)?${N}\\s*(?:x|vezes|parcelas|prestacoes)${semJuros}(\\s+(?:de|a)(?=\\s+(?:r\\$\\s*)?\\d))?(?![a-z])`)) ??
    folha.tirar(new RegExp(`\\bparcelad[oa]s?\\s+em\\s+${N}\\b(\\s+de)?`));
  if (!m) return null;
  const quantidade = numero(m[1]);
  if (quantidade < 1 || quantidade > 360) return null;
  return { quantidade, aPartirDa: 1, valorEDeCadaParcela: m[2] !== undefined };
}

export interface RepeticaoLida {
  frequencia: Frequencia;
  intervaloMeses: number | null;
  /** Dia dito na frase. null quando a pessoa só falou "todo mês". */
  regra: RegraDoDia | null;
  /** 0 a 6, para "toda segunda". */
  diaDaSemana: number | null;
}

const SEMANA: Record<string, number> = {
  domingo: 0, segunda: 1, terca: 2, quarta: 3, quinta: 4, sexta: 5, sabado: 6,
};
const ORDINAIS: Record<string, number> = {
  primeiro: 1, segundo: 2, terceiro: 3, quarto: 4, quinto: 5, sexto: 6, setimo: 7, oitavo: 8, nono: 9,
  decimo: 10, ultimo: 22,
};

/** "todo dia 10", "todo mês", "no quinto dia útil", "toda semana", "a cada 3 meses", "por ano". */
export function tirarRepeticao(folha: Folha): RepeticaoLida | null {
  const util = folha.tirar(
    /\b(?:(?:n[oa]|todo|em todo|cada|ate o)\s+)?(\d{1,2}|primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono|decimo|ultimo)\s?(?:º|o|°)?\s+dia\s+util(?:\s+d[eo]\s+(?:cada\s+)?mes)?\b/,
  );
  if (util) {
    const t = util[1] ?? '';
    const ordem = ORDINAIS[t] ?? Number(t);
    folha.tirar(/\b(?:todo|cada|por|ao)\s+mes\b|\btodos os meses\b|\bmensal(?:mente)?\b/);
    return {
      frequencia: 'mensal',
      intervaloMeses: null,
      regra: { tipo: 'dia_util', ordem: Math.min(22, Math.max(1, ordem)), contarSabado: true },
      diaDaSemana: null,
    };
  }

  const intervalo = folha.tirar(new RegExp(`\\ba cada\\s+${N}\\s+meses\\b`));
  if (intervalo) return comDia(folha, { frequencia: 'meses', intervaloMeses: numero(intervalo[1]) });
  if (folha.tirar(/\btrimestral(?:mente)?\b/)) return comDia(folha, { frequencia: 'meses', intervaloMeses: 3 });
  if (folha.tirar(/\bsemestral(?:mente)?\b/)) return comDia(folha, { frequencia: 'meses', intervaloMeses: 6 });
  if (folha.tirar(/\bbimestral(?:mente)?\b/)) return comDia(folha, { frequencia: 'meses', intervaloMeses: 2 });

  const dia = folha.tirar(/\b(?:em\s+)?todo\s+(?:o\s+)?dia\s+(\d{1,2}|primeiro)(?:º|o)?(?:\s+d[eo]\s+(?:cada\s+)?mes)?\b/);
  if (dia) {
    const n = dia[1] === 'primeiro' ? 1 : Number(dia[1]);
    if (n >= 1 && n <= 31) {
      return { frequencia: 'mensal', intervaloMeses: null, regra: { tipo: 'dia_do_mes', dia: n }, diaDaSemana: null };
    }
  }

  const semana = folha.tirar(/\btod[oa]s?\s+(?:as\s+|os\s+)?(domingo|segunda|terca|quarta|quinta|sexta|sabado)s?(?:[- ]feiras?)?\b/);
  if (semana) {
    return { frequencia: 'semanal', intervaloMeses: null, regra: null, diaDaSemana: SEMANA[semana[1] ?? ''] ?? null };
  }
  if (folha.tirar(/\b(?:a cada\s+(?:15|quinze|14|duas|2)\s+(?:dias|semanas)|quinzenal(?:mente)?|de 15 em 15 dias|toda quinzena|por quinzena)\b/)) {
    return { frequencia: 'quinzenal', intervaloMeses: null, regra: null, diaDaSemana: null };
  }
  if (folha.tirar(/\b(?:toda semana|todas as semanas|semanal(?:mente)?|por semana|cada semana)\b/)) {
    return { frequencia: 'semanal', intervaloMeses: null, regra: null, diaDaSemana: null };
  }
  if (folha.tirar(/\b(?:todo ano|todos os anos|anual(?:mente)?|por ano|ao ano|cada ano)\b/)) {
    return comDia(folha, { frequencia: 'anual', intervaloMeses: null });
  }
  if (folha.tirar(/\b(?:todo (?:o )?(?:santo )?mes|todos os meses|mensal(?:mente)?|mensais|por mes|ao mes|cada mes)\b|\/\s*mes\b/)) {
    return comDia(folha, { frequencia: 'mensal', intervaloMeses: null });
  }
  return null;
}

function comDia(folha: Folha, base: Pick<RepeticaoLida, 'frequencia' | 'intervaloMeses'>): RepeticaoLida {
  const m = folha.tirar(/\b(?:(?:n?o|todo|em)\s+)?dia\s+(\d{1,2}|primeiro)(?:º|o)?\b/);
  const n = m ? (m[1] === 'primeiro' ? 1 : Number(m[1])) : 0;
  return {
    ...base,
    regra: n >= 1 && n <= 31 ? { tipo: 'dia_do_mes', dia: n } : null,
    diaDaSemana: null,
  };
}
