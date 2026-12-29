/** Data é texto "AAAA-MM-DD" e mês é "AAAA-MM": comparam na ordem certa e não têm fuso. */
export type Data = string;
export type Mes = string;

const UM_DIA = 86_400_000;
export const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'] as const;
export const DIAS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'] as const;

const dois = (n: number) => String(n).padStart(2, '0');
const partes = (data: string): [number, number, number] => {
  const [a = 0, m = 0, d = 1] = data.split('-').map(Number);
  return [a, m, d];
};
const numeroDoDia = (data: Data): number => {
  const [a, m, d] = partes(data);
  return Math.floor(Date.UTC(a, m - 1, d) / UM_DIA);
};

export const montarData = (ano: number, mes: number, dia: number): Data => `${String(ano).padStart(4, '0')}-${dois(mes)}-${dois(dia)}`;
export const mesDe = (data: Data): Mes => data.slice(0, 7);
export const diaDe = (data: Data): number => Number(data.slice(8, 10));
export const anoDe = (data: string): number => Number(data.slice(0, 4));

export function somarDias(data: Data, dias: number): Data {
  const d = new Date((numeroDoDia(data) + dias) * UM_DIA);
  return montarData(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}
/** Quantos dias de `de` até `ate`. Negativo se `ate` vem antes. */
export const diasEntre = (de: Data, ate: Data): number => numeroDoDia(ate) - numeroDoDia(de);
/** 0 = domingo ... 6 = sábado. */
export const diaDaSemana = (data: Data): number => (((numeroDoDia(data) + 4) % 7) + 7) % 7;

export function diasNoMes(mes: Mes): number {
  const [a, m] = partes(mes);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}
/** Dia que não existe no mês cai no último dia: 31 vira 28, 29 ou 30. */
export const dataNoMes = (mes: Mes, dia: number): Data => `${mes}-${dois(Math.min(Math.max(1, dia), diasNoMes(mes)))}`;
export const primeiroDia = (mes: Mes): Data => `${mes}-01`;
export const ultimoDia = (mes: Mes): Data => `${mes}-${dois(diasNoMes(mes))}`;

export function somarMeses(mes: Mes, quantidade: number): Mes {
  const [a, m] = partes(mes);
  const total = a * 12 + (m - 1) + quantidade;
  const ano = Math.floor(total / 12);
  return `${String(ano).padStart(4, '0')}-${dois(total - ano * 12 + 1)}`;
}
export function mesesEntre(de: Mes, ate: Mes): number {
  const [a1, m1] = partes(de);
  const [a2, m2] = partes(ate);
  return a2 * 12 + m2 - (a1 * 12 + m1);
}
export const somarMesesNaData = (original: Data, meses: number): Data => dataNoMes(somarMeses(mesDe(original), meses), diaDe(original));

export function dataValida(texto: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return false;
  const [a, m, d] = partes(texto);
  return a >= 1970 && a <= 2200 && m >= 1 && m <= 12 && d >= 1 && d <= diasNoMes(mesDe(texto));
}

/** O dia que é "hoje" num fuso. */
export function hojeNoFuso(instante: Date, fuso: string): Data {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(instante).map((x) => [x.type, x.value]),
  );
  return `${p['year'] ?? '1970'}-${p['month'] ?? '01'}-${p['day'] ?? '01'}`;
}

// ----- Escrever datas -----

/** "28/12/2026" */
export const dataInteira = (data: Data): string => `${data.slice(8, 10)}/${data.slice(5, 7)}/${data.slice(0, 4)}`;
/** "28/12", ou com o ano quando está a mais de 6 meses de hoje. */
export const dataCurta = (data: Data, hoje?: Data): string =>
  hoje !== undefined && Math.abs(diasEntre(hoje, data)) > 183 ? dataInteira(data) : `${data.slice(8, 10)}/${data.slice(5, 7)}`;
/** "dezembro" */
export const nomeDoMes = (mes: Mes): string => MESES[Number(mes.slice(5, 7)) - 1] ?? '';
/** "dezembro de 2026" */
export const mesPorExtenso = (mes: Mes): string => `${nomeDoMes(mes)} de ${mes.slice(0, 4)}`;
/** "dez" ou "dez/26" */
export const mesCurto = (mes: Mes, comAno = false): string => `${nomeDoMes(mes).slice(0, 3)}${comAno ? `/${mes.slice(2, 4)}` : ''}`;

/** "Hoje", "Ontem", "Amanhã" ou "Sexta, 26 de dezembro". */
export function dataFalada(data: Data, hoje: Data): string {
  const d = diasEntre(hoje, data);
  if (d === 0) return 'Hoje';
  if (d === -1) return 'Ontem';
  if (d === 1) return 'Amanhã';
  const semana = (DIAS[diaDaSemana(data)] ?? '').replace('-feira', '');
  const ano = anoDe(data) === anoDe(hoje) || Math.abs(d) <= 183 ? '' : ` de ${data.slice(0, 4)}`;
  return `${semana.charAt(0).toUpperCase()}${semana.slice(1)}, ${diaDe(data)} de ${nomeDoMes(mesDe(data))}${ano}`;
}
/** "hoje", "amanhã", "em 3 dias", "há 2 dias" ou "em 05/01". Para o meio de uma frase. */
export function quando(data: Data, hoje: Data): string {
  const d = diasEntre(hoje, data);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d === -1) return 'ontem';
  if (d > 1 && d <= 6) return `em ${d} dias`;
  if (d < -1 && d >= -6) return `há ${-d} dias`;
  return `em ${dataCurta(data, hoje)}`;
}
/** Instante do servidor em texto: "28/12 às 14:30". */
export function momento(iso: string): string {
  const d = new Date(iso);
  const mesmoAno = d.getFullYear() === new Date().getFullYear();
  const dia = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', ...(mesmoAno ? {} : { year: 'numeric' }) });
  return `${dia} às ${d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
}
