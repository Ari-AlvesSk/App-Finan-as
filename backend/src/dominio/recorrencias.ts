import { type Data, type Mes, dataNoMes, diasEntre, formatarDiaMes, mesDe, mesesEntre, nomeDoMes, primeiroDia, somarDias, somarMeses, somarMesesNaData } from './datas.ts';
import { enesimoDiaUtil } from './diasUteis.ts';

export type Frequencia = 'semanal' | 'quinzenal' | 'mensal' | 'meses' | 'anual';

export type RegraDoDia =
  | { tipo: 'dia_do_mes'; dia: number }
  | { tipo: 'dia_util'; ordem: number; contarSabado: boolean };

/**
 * Como a conta se repete. Semanal e quinzenal (a cada 14 dias) contam a partir de `inicio`.
 * As outras usam `regra` para achar o dia dentro do mês.
 */
export interface Agenda {
  frequencia: Frequencia;
  /** Só para a frequência "meses": a cada quantos meses. */
  intervaloMeses: number | null;
  regra: RegraDoDia | null;
  /** Primeira data em que a conta vale. */
  inicio: Data;
}

/** Mudança feita só em uma ocorrência. */
export interface Excecao {
  ocorrencia: string;
  pulada: boolean;
  valor: number | null;
  data: Data | null;
}

/**
 * Uma versão é o jeito que a conta era num período. "Mudar deste em diante" fecha a versão atual e
 * abre outra, sem perder o histórico.
 */
export interface Versao<T> extends Agenda {
  /** Primeira data que já NÃO é desta versão. null na versão atual. */
  ate: Data | null;
  dados: T;
}

export interface Ocorrencia<T> {
  /**
   * Identidade da ocorrência dentro da conta. Para as mensais é o mês ("2026-12"), assim mudar o
   * dia do vencimento não cria uma segunda cobrança no mesmo mês. Para semanal e quinzenal é a data.
   */
  chave: string;
  /** Data calculada pela agenda. */
  dataOriginal: Data;
  /** Data que vale, já com a mudança feita só nesta ocorrência. */
  data: Data;
  /** Valor combinado só para esta ocorrência, se houver. */
  valorDaExcecao: number | null;
  pulada: boolean;
  dados: T;
}

/** Uma exceção pode mudar a data em até 31 dias, por isso a busca olha um pouco além das pontas. */
const FOLGA_DE_DIAS = 31;

export function porSemana(frequencia: Frequencia): boolean {
  return frequencia === 'semanal' || frequencia === 'quinzenal';
}

export function mesesDoIntervalo(agenda: Pick<Agenda, 'frequencia' | 'intervaloMeses'>): number {
  if (agenda.frequencia === 'anual') return 12;
  if (agenda.frequencia === 'meses') return Math.max(1, agenda.intervaloMeses ?? 1);
  return 1;
}

export function dataDaRegra(mes: Mes, regra: RegraDoDia): Data {
  return regra.tipo === 'dia_do_mes'
    ? dataNoMes(mes, regra.dia)
    : enesimoDiaUtil(mes, regra.ordem, regra.contarSabado);
}

const regraDa = (agenda: Agenda): RegraDoDia => agenda.regra ?? { tipo: 'dia_do_mes', dia: Number(agenda.inicio.slice(8)) };

/** O ciclo começa no primeiro mês em que o dia cai no início ou depois dele. */
function primeiroMes(agenda: Agenda): Mes {
  const mes = mesDe(agenda.inicio);
  return dataDaRegra(mes, regraDa(agenda)) < agenda.inicio ? somarMeses(mes, 1) : mes;
}

/** Datas cruas de uma agenda entre `de` e `ate`, sem olhar exceções. */
function* datasDaAgenda(agenda: Agenda, de: Data, ate: Data): Generator<{ chave: string; data: Data }> {
  if (porSemana(agenda.frequencia)) {
    const passo = agenda.frequencia === 'semanal' ? 7 : 14;
    const pulos = Math.max(0, Math.ceil(diasEntre(agenda.inicio, de) / passo));
    for (let data = somarDias(agenda.inicio, pulos * passo); data <= ate; data = somarDias(data, passo)) {
      yield { chave: data, data };
    }
    return;
  }
  const regra = regraDa(agenda);
  const passo = mesesDoIntervalo(agenda);
  let mes = primeiroMes(agenda);
  const faltam = mesesEntre(mes, mesDe(de));
  if (faltam > 0) mes = somarMeses(mes, Math.ceil(faltam / passo) * passo);
  for (; mes <= mesDe(ate); mes = somarMeses(mes, passo)) {
    const data = dataDaRegra(mes, regra);
    if (data >= de && data <= ate) yield { chave: mes, data };
  }
}

/** Primeira data da agenda que cai em `desde` ou depois. */
export function primeiraDaAgenda(agenda: Agenda, desde: Data): Data {
  const de = desde > agenda.inicio ? desde : agenda.inicio;
  for (const { data } of datasDaAgenda(agenda, de, somarMesesNaData(de, mesesDoIntervalo(agenda) + 1))) return data;
  return de;
}

export const mesmoRitmo = (a: Pick<Agenda, 'frequencia' | 'intervaloMeses'>, b: Pick<Agenda, 'frequencia' | 'intervaloMeses'>): boolean =>
  a.frequencia === b.frequencia && (a.frequencia !== 'meses' || a.intervaloMeses === b.intervaloMeses);

/**
 * Começo da versão nova de uma conta que segue no mesmo ritmo: a primeira cobrança dela é a que a
 * antiga faria a partir de `de`, no dia novo. O IPVA de janeiro mudado em dezembro continua em
 * janeiro, e a de toda segunda mudada numa quarta continua na segunda.
 * `limite`: até onde vai a versão anterior, para as duas não cobrarem o mesmo período.
 */
export function inicioNoCompasso(antiga: Agenda, regra: RegraDoDia | null, de: Data, limite: Data | null): Data {
  const primeira = primeiraDaAgenda(antiga, de);
  if (regra === null) return primeira;
  const mes = mesDe(primeira);
  return primeiroDia(limite !== null && dataDaRegra(mes, regra) < limite ? somarMeses(mes, mesesDoIntervalo(antiga)) : mes);
}

export interface RecorrenciaParaGerar<T> {
  /** Da mais antiga para a atual. */
  versoes: readonly Versao<T>[];
  /** Último dia em que a conta vale, se tiver fim. */
  fim: Data | null;
  excecoes: readonly Excecao[];
}

/**
 * Ocorrências com data entre `de` e `ate` (já considerando a data mudada de uma só ocorrência).
 * As puladas também vêm, marcadas, para a tela poder mostrar e desfazer.
 */
export function gerarOcorrencias<T>(rec: RecorrenciaParaGerar<T>, de: Data, ate: Data): Ocorrencia<T>[] {
  const excecoes = new Map(rec.excecoes.map((e) => [e.ocorrencia, e]));
  const saida: Ocorrencia<T>[] = [];
  const buscaDe = somarDias(de, -FOLGA_DE_DIAS);
  const buscaAte = somarDias(ate, FOLGA_DE_DIAS);
  // Quem troca de mensal para semanal e volta no mesmo mês não deve aquele mês duas vezes.
  const vistas = new Set<string>();
  for (const versao of rec.versoes) {
    for (const { chave, data } of datasDaAgenda(versao, buscaDe, buscaAte)) {
      if (data < versao.inicio) continue;
      if (versao.ate !== null && data >= versao.ate) break;
      if (rec.fim !== null && data > rec.fim) break;
      if (vistas.has(chave)) continue;
      vistas.add(chave);
      const excecao = excecoes.get(chave);
      const dataFinal = excecao?.data ?? data;
      if (dataFinal < de || dataFinal > ate) continue;
      saida.push({
        chave,
        dataOriginal: data,
        data: dataFinal,
        valorDaExcecao: excecao?.valor ?? null,
        pulada: excecao?.pulada ?? false,
        dados: versao.dados,
      });
    }
  }
  return saida.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
}

/** Acha uma ocorrência pela chave. Devolve null se a conta não tem essa ocorrência. */
export function ocorrenciaDaChave<T>(rec: RecorrenciaParaGerar<T>, chave: string): Ocorrencia<T> | null {
  const mensal = /^\d{4}-\d{2}$/.test(chave);
  const de = mensal ? `${chave}-01` : chave;
  const ate = mensal ? dataNoMes(chave, 31) : chave;
  const semExcecaoDeData = {
    ...rec,
    excecoes: rec.excecoes.map((e) => ({ ...e, data: null })),
  };
  const achada = gerarOcorrencias(semExcecaoDeData, de, ate).find((o) => o.chave === chave);
  if (!achada) return null;
  const excecao = rec.excecoes.find((e) => e.ocorrencia === chave);
  return { ...achada, data: excecao?.data ?? achada.data };
}

/** Quanto a conta pesa por ano, para comparar assinaturas de frequências diferentes. */
export function valorPorAno(valor: number, agenda: Pick<Agenda, 'frequencia' | 'intervaloMeses'>): number {
  switch (agenda.frequencia) {
    case 'semanal':
      return valor * 52;
    case 'quinzenal':
      return valor * 26;
    default:
      return Math.round((valor * 12) / mesesDoIntervalo(agenda));
  }
}

export function valorPorMes(valor: number, agenda: Pick<Agenda, 'frequencia' | 'intervaloMeses'>): number {
  if (agenda.frequencia === 'mensal') return valor;
  return Math.round(valorPorAno(valor, agenda) / 12);
}

/** Texto curto da repetição: "todo dia 10", "todo mês, no 5º dia útil", "toda semana, na segunda-feira". */
export function descreverAgenda(agenda: Agenda, nomeDoDia: (data: Data) => string): string {
  if (agenda.frequencia === 'semanal') return `toda semana, ${noDia(nomeDoDia(agenda.inicio))}`;
  if (agenda.frequencia === 'quinzenal') return `a cada 2 semanas, ${noDia(nomeDoDia(agenda.inicio))}`;
  const regra = regraDa(agenda);
  const dia = regra.tipo === 'dia_do_mes' ? `dia ${regra.dia}` : `${regra.ordem}º dia útil`;
  const passo = mesesDoIntervalo(agenda);
  if (passo === 1) return regra.tipo === 'dia_do_mes' ? `todo ${dia}` : `todo mês, no ${dia}`;
  if (passo === 12) {
    const mes = primeiroMes(agenda);
    return regra.tipo === 'dia_do_mes' ? `todo ano, em ${formatarDiaMes(dataDaRegra(mes, regra))}` : `todo ano, no ${dia} de ${nomeDoMes(mes, false)}`;
  }
  return `a cada ${passo} meses, no ${dia}`;
}

function noDia(nome: string): string {
  return nome === 'sábado' || nome === 'domingo' ? `no ${nome}` : `na ${nome}`;
}
