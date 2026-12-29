/**
 * Datas de negócio são texto "AAAA-MM-DD": comparam na ordem certa e não têm fuso.
 * O mês de referência é "AAAA-MM".
 */

export type Data = string;
export type Mes = string;

const UM_DIA_MS = 86_400_000;
const RE_DATA = /^(\d{4})-(\d{2})-(\d{2})$/;
const RE_MES = /^(\d{4})-(\d{2})$/;

const NOMES_DOS_MESES = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
] as const;

const NOMES_DOS_DIAS = [
  'domingo',
  'segunda-feira',
  'terça-feira',
  'quarta-feira',
  'quinta-feira',
  'sexta-feira',
  'sábado',
] as const;

const dois = (n: number): string => String(n).padStart(2, '0');

export function montarData(ano: number, mes: number, dia: number): Data {
  return `${String(ano).padStart(4, '0')}-${dois(mes)}-${dois(dia)}`;
}

export function partesDaData(data: Data): { ano: number; mes: number; dia: number } {
  const m = RE_DATA.exec(data);
  if (!m) throw new RangeError(`data inválida: ${data}`);
  return { ano: Number(m[1]), mes: Number(m[2]), dia: Number(m[3]) };
}

export function partesDoMes(mes: Mes): { ano: number; mes: number } {
  const m = RE_MES.exec(mes);
  if (!m) throw new RangeError(`mês inválido: ${mes}`);
  return { ano: Number(m[1]), mes: Number(m[2]) };
}

function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Existe no calendário e está entre 2000 e 2100. 30/02 é inválida. */
export function dataValida(texto: string): boolean {
  const m = RE_DATA.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  const dia = Number(m[3]);
  return ano >= 2000 && ano <= 2100 && mes >= 1 && mes <= 12 && dia >= 1 && dia <= diasNoMes(ano, mes);
}

export function mesValido(texto: string): boolean {
  const m = RE_MES.exec(texto);
  if (!m) return false;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  return ano >= 2000 && ano <= 2100 && mes >= 1 && mes <= 12;
}

/** Número de dias desde 1970-01-01. Serve para somar e comparar sem fuso. */
export function numeroDoDia(data: Data): number {
  const { ano, mes, dia } = partesDaData(data);
  return Math.floor(Date.UTC(ano, mes - 1, dia) / UM_DIA_MS);
}

export function dataDoNumero(numero: number): Data {
  const d = new Date(numero * UM_DIA_MS);
  return montarData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function somarDias(data: Data, dias: number): Data {
  return dataDoNumero(numeroDoDia(data) + dias);
}

/** Quantos dias de `de` até `ate`. Negativo se `ate` vem antes. */
export function diasEntre(de: Data, ate: Data): number {
  return numeroDoDia(ate) - numeroDoDia(de);
}

/** 0 = domingo ... 6 = sábado. */
export function diaDaSemana(data: Data): number {
  return (((numeroDoDia(data) + 4) % 7) + 7) % 7;
}

export function mesDe(data: Data): Mes {
  return data.slice(0, 7);
}

export function diaDe(data: Data): number {
  return partesDaData(data).dia;
}

export function ultimoDiaDoMes(mes: Mes): number {
  const p = partesDoMes(mes);
  return diasNoMes(p.ano, p.mes);
}

/** Dia que não existe no mês cai no último dia: 31 vira 28, 29 ou 30. */
export function dataNoMes(mes: Mes, dia: number): Data {
  const limite = ultimoDiaDoMes(mes);
  return `${mes}-${dois(Math.min(Math.max(1, dia), limite))}`;
}

export function primeiroDia(mes: Mes): Data {
  return `${mes}-01`;
}

export function ultimoDia(mes: Mes): Data {
  return `${mes}-${dois(ultimoDiaDoMes(mes))}`;
}

export function somarMeses(mes: Mes, quantidade: number): Mes {
  const p = partesDoMes(mes);
  const total = p.ano * 12 + (p.mes - 1) + quantidade;
  const ano = Math.floor(total / 12);
  return `${String(ano).padStart(4, '0')}-${dois(total - ano * 12 + 1)}`;
}

export function mesesEntre(de: Mes, ate: Mes): number {
  const a = partesDoMes(de);
  const b = partesDoMes(ate);
  return b.ano * 12 + b.mes - (a.ano * 12 + a.mes);
}

/** Soma meses a partir da data original: 31/01 + 1 = 28/02 e 31/01 + 2 = 31/03. */
export function somarMesesNaData(original: Data, meses: number): Data {
  return dataNoMes(somarMeses(mesDe(original), meses), diaDe(original));
}

/** Lista de meses, incluindo as duas pontas. */
export function listaDeMeses(de: Mes, ate: Mes): Mes[] {
  const total = mesesEntre(de, ate);
  return total < 0 ? [] : Array.from({ length: total + 1 }, (_, i) => somarMeses(de, i));
}

export function maiorData(a: Data, b: Data): Data {
  return a >= b ? a : b;
}

export function menorData(a: Data, b: Data): Data {
  return a <= b ? a : b;
}

const formatadores = new Map<string, Intl.DateTimeFormat>();

function formatadorDoFuso(fuso: string): Intl.DateTimeFormat {
  let f = formatadores.get(fuso);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: fuso,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    formatadores.set(fuso, f);
  }
  return f;
}

/** O dia que é "hoje" para a pessoa, no fuso dela. O servidor roda em UTC. */
export function hojeNoFuso(instante: Date, fuso: string): Data {
  let ano = '';
  let mes = '';
  let dia = '';
  for (const parte of formatadorDoFuso(fuso).formatToParts(instante)) {
    if (parte.type === 'year') ano = parte.value;
    else if (parte.type === 'month') mes = parte.value;
    else if (parte.type === 'day') dia = parte.value;
  }
  return `${ano.padStart(4, '0')}-${mes}-${dia}`;
}

export function fusoValido(fuso: string): boolean {
  if (fuso.length > 64 || !/^[A-Za-z]+(?:[/_+\-][A-Za-z0-9_+\-]+)*$/.test(fuso)) return false;
  try {
    formatadorDoFuso(fuso);
    return true;
  } catch {
    return false;
  }
}

/** 2026-12-28 vira "28/12/2026". */
export function formatarData(data: Data): string {
  const { ano, mes, dia } = partesDaData(data);
  return `${dois(dia)}/${dois(mes)}/${ano}`;
}

/**
 * 2026-12-28 vira "28/12". Dizendo que dia é hoje, uma data a mais de 6 meses daqui ganha o ano:
 * sem ele, "05/12" lido em 28/12 parece o mês que está acabando.
 */
export function formatarDiaMes(data: Data, hoje?: Data): string {
  const { mes, dia } = partesDaData(data);
  if (hoje !== undefined && Math.abs(diasEntre(hoje, data)) > 183) return formatarData(data);
  return `${dois(dia)}/${dois(mes)}`;
}

/** 2026-12 vira "dezembro de 2026" ou, sem o ano, "dezembro". */
export function nomeDoMes(mes: Mes, comAno = true): string {
  const p = partesDoMes(mes);
  const nome = NOMES_DOS_MESES[p.mes - 1] ?? '';
  return comAno ? `${nome} de ${p.ano}` : nome;
}

export function nomeDoDiaDaSemana(data: Data): string {
  return NOMES_DOS_DIAS[diaDaSemana(data)] ?? '';
}
