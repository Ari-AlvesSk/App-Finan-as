import { type Data, type Mes, dataDoNumero, diaDaSemana, montarData, numeroDoDia, partesDaData, somarDias, ultimoDiaDoMes } from './datas.ts';

const SABADO = 6;
const DOMINGO = 0;

/** Domingo de Páscoa pelo algoritmo gregoriano de Meeus. */
export function pascoa(ano: number): Data {
  const a = ano % 19;
  const b = Math.floor(ano / 100);
  const c = ano % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mes = Math.floor((h + l - 7 * m + 114) / 31);
  const dia = ((h + l - 7 * m + 114) % 31) + 1;
  return montarData(ano, mes, dia);
}

const cacheDeFeriados = new Map<number, ReadonlySet<Data>>();

/** Feriados nacionais do Brasil. */
export function feriadosNacionais(ano: number): ReadonlySet<Data> {
  const guardado = cacheDeFeriados.get(ano);
  if (guardado) return guardado;
  const fixos: [number, number][] = [
    [1, 1],
    [4, 21],
    [5, 1],
    [9, 7],
    [10, 12],
    [11, 2],
    [11, 15],
    [11, 20],
    [12, 25],
  ];
  const feriados = new Set<Data>(fixos.map(([mes, dia]) => montarData(ano, mes, dia)));
  feriados.add(somarDias(pascoa(ano), -2));
  cacheDeFeriados.set(ano, feriados);
  return feriados;
}

export function ehFeriadoNacional(data: Data): boolean {
  return feriadosNacionais(partesDaData(data).ano).has(data);
}

/** Sábado só conta quando `contarSabado` está ligado (regra do salário na CLT). */
export function ehDiaUtil(data: Data, contarSabado: boolean): boolean {
  const semana = diaDaSemana(data);
  if (semana === DOMINGO) return false;
  if (semana === SABADO && !contarSabado) return false;
  return !ehFeriadoNacional(data);
}

/**
 * N-ésimo dia útil do mês. Se cair no sábado, antecipa para o dia útil anterior (quase sempre a
 * sexta). Se o mês não tiver tantos dias úteis, usa o último.
 */
export function enesimoDiaUtil(mes: Mes, ordem: number, contarSabado = true): Data {
  const inicio = numeroDoDia(`${mes}-01`);
  const total = ultimoDiaDoMes(mes);
  let contados = 0;
  let encontrado = inicio;
  for (let i = 0; i < total; i++) {
    const data = dataDoNumero(inicio + i);
    if (!ehDiaUtil(data, contarSabado)) continue;
    contados++;
    encontrado = inicio + i;
    if (contados === ordem) break;
  }
  let data = dataDoNumero(encontrado);
  if (diaDaSemana(data) === SABADO) {
    let anterior = encontrado - 1;
    while (anterior >= inicio && !ehDiaUtil(dataDoNumero(anterior), false)) anterior--;
    // No começo do mês pode não haver dia anterior útil: fica no próprio sábado.
    if (anterior >= inicio) data = dataDoNumero(anterior);
  }
  return data;
}
