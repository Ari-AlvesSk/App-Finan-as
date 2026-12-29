import {
  type Data,
  type Mes,
  dataDoNumero,
  diasEntre,
  maiorData,
  mesDe,
  numeroDoDia,
  primeiroDia,
  somarDias,
  somarMeses,
  somarMesesNaData,
  ultimoDia,
} from './datas.ts';
import { type CicloDoCartao, datasDaFatura, faturaDaCompra } from './fatura.ts';
import { dividirEmParcelas } from './dinheiro.ts';

/**
 * Caixa é o dinheiro que entra e sai de verdade, no dia em que isso acontece. A compra no cartão
 * só mexe no caixa no vencimento da fatura.
 */

export type TipoDeEvento = 'renda' | 'conta' | 'conta_fixa' | 'fatura' | 'emprestimo';

export interface CompromissoPrevisto {
  /** Data combinada. Pode já ter passado. */
  data: Data;
  /** Positivo entra, negativo sai. */
  valor: number;
  tipo: TipoDeEvento;
  descricao: string;
  /** O valor é uma estimativa (conta que varia). */
  estimado: boolean;
  /** O que a tela abre quando a pessoa toca no item. */
  origem: { tipo: 'lancamento' | 'recorrencia' | 'fatura' | 'emprestimo'; id: string; detalhe: string | null };
}

export interface EventoDeCaixa extends CompromissoPrevisto {
  /** Data combinada, antes de trazer o atrasado para hoje. */
  dataOriginal: Data;
  atrasado: boolean;
}

export interface EventosPreparados {
  /** Só o que cai entre hoje e `ate`, em ordem de data. */
  eventos: EventoDeCaixa[];
  /** Rendas que já deviam ter entrado e ninguém confirmou. Não contam no caixa. */
  rendasAtrasadas: CompromissoPrevisto[];
}

/**
 * Conta atrasada e não paga conta como hoje. Renda atrasada e não confirmada não entra na conta:
 * a tela avisa, porque talvez o dinheiro não tenha caído.
 */
export function prepararEventos(compromissos: readonly CompromissoPrevisto[], hoje: Data, ate: Data): EventosPreparados {
  const eventos: EventoDeCaixa[] = [];
  const rendasAtrasadas: CompromissoPrevisto[] = [];
  for (const c of compromissos) {
    const atrasado = c.data < hoje;
    if (atrasado && c.valor > 0) {
      rendasAtrasadas.push(c);
      continue;
    }
    if (c.data > ate || c.valor === 0) continue;
    eventos.push({ ...c, dataOriginal: c.data, data: atrasado ? hoje : c.data, atrasado });
  }
  eventos.sort((a, b) => (a.data === b.data ? a.valor - b.valor : a.data < b.data ? -1 : 1));
  rendasAtrasadas.sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : 0));
  return { eventos, rendasAtrasadas };
}

/** S(t): saldo no fim de cada dia, de hoje (posição 0) até `ate`. */
export function serieDeSaldos(
  saldo: number,
  eventos: readonly Pick<EventoDeCaixa, 'data' | 'valor'>[],
  hoje: Data,
  ate: Data,
): number[] {
  const dias = diasEntre(hoje, ate) + 1;
  const movimento = new Array<number>(Math.max(0, dias)).fill(0);
  const base = numeroDoDia(hoje);
  for (const e of eventos) {
    const i = Math.max(0, numeroDoDia(e.data) - base);
    if (i < movimento.length) movimento[i] = (movimento[i] ?? 0) + e.valor;
  }
  let acumulado = saldo;
  return movimento.map((m) => (acumulado += m));
}

/** Até quando olhar para dizer quanto dá para gastar por dia. */
export function horizontePorDia(hoje: Data): Data {
  return maiorData(somarDias(hoje, 29), ultimoDia(mesDe(hoje)));
}

export interface PorDia {
  /** Quanto dá para gastar todo dia sem a conta ficar negativa. Nunca negativo. */
  porDia: number;
  /** Quanto falta para fechar o pior dia. Zero quando está tudo coberto. */
  falta: number;
  diaMaisApertado: {
    data: Data;
    /** Saldo previsto no fim desse dia, sem os gastos do dia a dia. */
    saldo: number;
    /** Quantos dias de hoje até lá, contando os dois. */
    dias: number;
  };
  ate: Data;
}

/**
 * porDia = piso(menor valor de S(t) / t), com t = 1 para hoje.
 *
 * Se algum dia fica negativo, mostra zero e quanto falta: aí o dia mais apertado é o de menor saldo.
 */
export function calcularPorDia(
  saldo: number,
  eventos: readonly Pick<EventoDeCaixa, 'data' | 'valor'>[],
  hoje: Data,
  ate: Data = horizontePorDia(hoje),
): PorDia {
  const serie = serieDeSaldos(saldo, eventos, hoje, ate);
  let melhorRazao = Number.POSITIVE_INFINITY;
  let iRazao = 0;
  let menorSaldo = Number.POSITIVE_INFINITY;
  let iSaldo = 0;
  serie.forEach((s, i) => {
    const razao = s / (i + 1);
    if (razao < melhorRazao) {
      melhorRazao = razao;
      iRazao = i;
    }
    if (s < menorSaldo) {
      menorSaldo = s;
      iSaldo = i;
    }
  });
  const negativo = menorSaldo < 0;
  const i = negativo ? iSaldo : iRazao;
  return {
    porDia: negativo ? 0 : Math.floor(melhorRazao),
    falta: negativo ? -menorSaldo : 0,
    diaMaisApertado: { data: somarDias(hoje, i), saldo: serie[i] ?? saldo, dias: i + 1 },
    ate,
  };
}

/** Dias de histórico para a média do gasto do dia a dia deixar de ser provisória. */
export const DIAS_MINIMOS_DE_HISTORICO = 14;
export const DIAS_DA_MEDIA = 90;

export interface GastoMedio {
  /** Gasto variável médio por dia, em centavos inteiros. */
  porDia: number;
  /** Dias de histórico usados. */
  dias: number;
  provisorio: boolean;
}

/**
 * Média do gasto do dia a dia nos últimos 90 dias (sem conta fixa e sem parcela).
 *
 * Com pouco histórico, divide por pelo menos 14 dias: senão a primeira compra do mês, anotada no
 * primeiro dia de uso, viraria "você gasta isso todo dia".
 */
export function calcularGastoMedio(total: number, primeiroLancamento: Data | null, hoje: Data): GastoMedio {
  if (primeiroLancamento === null) return { porDia: 0, dias: 0, provisorio: true };
  const dias = Math.min(DIAS_DA_MEDIA, Math.max(1, diasEntre(primeiroLancamento, hoje) + 1));
  return {
    porDia: Math.max(0, Math.round(total / Math.max(dias, DIAS_MINIMOS_DE_HISTORICO))),
    dias,
    provisorio: dias < DIAS_MINIMOS_DE_HISTORICO,
  };
}

/** Tira o gasto médio de cada dia de uma série de saldos. */
export function comGastoMedio(serie: readonly number[], gastoPorDia: number): number[] {
  return serie.map((s, i) => s - gastoPorDia * (i + 1));
}

/**
 * Quanto cabe na próxima fatura: o menor saldo previsto entre o vencimento e 30 dias depois, sem
 * passar do limite disponível.
 */
export function cabeNaFatura(
  serieComGastoMedio: readonly number[],
  hoje: Data,
  vencimento: Data,
  limiteDisponivel: number | null,
): number {
  const de = Math.max(0, diasEntre(hoje, vencimento));
  const trecho = serieComGastoMedio.slice(de, de + 31);
  if (trecho.length === 0) return 0;
  const cabe = Math.max(0, Math.min(...trecho));
  return limiteDisponivel === null ? cabe : Math.min(cabe, Math.max(0, limiteDisponivel));
}

// ---------------------------------------------------------------------------
// Posso comprar isso?
// ---------------------------------------------------------------------------

export type Veredito = 'cabe' | 'apertado' | 'nao_cabe';

export type MotivoDaSimulacao =
  | 'caixa_negativo'
  | 'ja_ficava_negativo'
  | 'sem_limite_no_cartao'
  | 'sobra_pouco'
  | 'passa_do_limite_mensal'
  | 'passa_do_limite_da_categoria';

export interface CompraSimulada {
  valor: number;
  parcelas: number;
  data: Data;
}

export interface CenarioDaCompra {
  hoje: Data;
  /** Fim da simulação. */
  ate: Data;
  /** Saldo no fim de cada dia, já sem o gasto médio do dia a dia. Posição 0 é hoje. */
  serieBase: readonly number[];
  rendaMensal: number;
  /** null quando a compra não é no cartão. */
  cartao: (CicloDoCartao & { limiteDisponivelEm: (data: Data) => number | null }) | null;
  limiteMensal: number | null;
  limiteDaCategoria: number | null;
  /** O que já está gasto ou comprometido em cada mês. */
  gastoDoMes: (mes: Mes) => { geral: number; categoria: number };
  /** Em qual mês cada parcela conta como gasto. */
  competencia: (parcela: { data: Data; faturaRef: Mes | null }) => Mes;
}

export interface SaidaDaCompra {
  numero: number;
  valor: number;
  /** Dia em que o dinheiro sai da conta. */
  data: Data;
  dataDaParcela: Data;
  faturaRef: Mes | null;
}

/** Quando cada parcela sai do caixa: no vencimento da fatura ou no dia da parcela. */
export function saidasDaCompra(compra: CompraSimulada, ciclo: CicloDoCartao | null): SaidaDaCompra[] {
  const primeira = ciclo === null ? null : faturaDaCompra(compra.data, ciclo);
  return dividirEmParcelas(compra.valor, compra.parcelas).map((valor, i) => {
    const dataDaParcela = somarMesesNaData(compra.data, i);
    const faturaRef = primeira === null ? null : somarMeses(primeira, i);
    return {
      numero: i + 1,
      valor,
      dataDaParcela,
      faturaRef,
      data: ciclo === null || faturaRef === null ? dataDaParcela : datasDaFatura(faturaRef, ciclo).vencimento,
    };
  });
}

export interface AvaliacaoDaCompra {
  veredito: Veredito;
  motivos: MotivoDaSimulacao[];
  piorDia: { data: Data; semCompra: number; comCompra: number };
  /** Primeiro dia em que o dinheiro acaba, sem e com a compra. null: não acaba. */
  acabaEm: { semCompra: Data | null; comCompra: Data | null };
}

/** Sobra mínima no pior dia para a compra não ser "apertada": 10% da renda, pelo menos R$ 100. */
export function folgaMinima(rendaMensal: number): number {
  return Math.max(10_000, Math.round(rendaMensal * 0.1));
}

export function avaliarCompra(cenario: CenarioDaCompra, compra: CompraSimulada): AvaliacaoDaCompra {
  const saidas = saidasDaCompra(compra, cenario.cartao);
  const base = numeroDoDia(cenario.hoje);
  const total = cenario.serieBase.length;
  const inicio = Math.min(Math.max(0, numeroDoDia(compra.data) - base), Math.max(0, total - 1));

  const descontos = new Array<number>(total).fill(0);
  for (const s of saidas) {
    const i = Math.max(0, numeroDoDia(s.data) - base);
    if (i < total) descontos[i] = (descontos[i] ?? 0) + s.valor;
  }

  let acumulado = 0;
  let pior = Number.POSITIVE_INFINITY;
  let iPior = inicio;
  let acabaSem: number | null = null;
  let acabaCom: number | null = null;
  for (let i = 0; i < total; i++) {
    acumulado += descontos[i] ?? 0;
    if (i < inicio) continue;
    const semCompra = cenario.serieBase[i] ?? 0;
    if (semCompra < 0) acabaSem ??= i;
    if (semCompra - acumulado < 0) acabaCom ??= i;
    if (semCompra - acumulado < pior) {
      pior = semCompra - acumulado;
      iPior = i;
    }
  }

  const motivos: MotivoDaSimulacao[] = [];
  let veredito: Veredito = 'cabe';
  if (pior < 0) {
    veredito = 'nao_cabe';
    motivos.push(acabaSem === null ? 'caixa_negativo' : 'ja_ficava_negativo');
  }
  const limiteDoCartao = cenario.cartao?.limiteDisponivelEm(compra.data) ?? null;
  if (limiteDoCartao !== null && compra.valor > limiteDoCartao) {
    veredito = 'nao_cabe';
    motivos.push('sem_limite_no_cartao');
  }

  const apertos: MotivoDaSimulacao[] = [];
  if (pior >= 0 && pior < folgaMinima(cenario.rendaMensal)) apertos.push('sobra_pouco');
  if (saidas.some((s) => passaDoLimite(cenario, s, 'geral'))) apertos.push('passa_do_limite_mensal');
  if (saidas.some((s) => passaDoLimite(cenario, s, 'categoria'))) apertos.push('passa_do_limite_da_categoria');
  if (apertos.length > 0) {
    if (veredito === 'cabe') veredito = 'apertado';
    motivos.push(...apertos);
  }

  return {
    veredito,
    motivos,
    piorDia: { data: dataDoNumero(base + iPior), semCompra: cenario.serieBase[iPior] ?? 0, comCompra: pior },
    acabaEm: { semCompra: acabaSem === null ? null : dataDoNumero(base + acabaSem), comCompra: acabaCom === null ? null : dataDoNumero(base + acabaCom) },
  };
}

function passaDoLimite(cenario: CenarioDaCompra, saida: SaidaDaCompra, qual: 'geral' | 'categoria'): boolean {
  const limite = qual === 'geral' ? cenario.limiteMensal : cenario.limiteDaCategoria;
  if (limite === null) return false;
  const mes = cenario.competencia({ data: saida.dataDaParcela, faturaRef: saida.faturaRef });
  if (mes > mesDe(cenario.ate)) return false;
  return cenario.gastoDoMes(mes)[qual] + saida.valor > limite;
}

export interface MesDaSimulacao {
  mes: Mes;
  saidaDaCompra: number;
  semCompra: { saldoFinal: number; menorSaldo: number };
  comCompra: { saldoFinal: number; menorSaldo: number };
}

/** Tabela por mês, com e sem a compra. */
export function tabelaPorMes(cenario: CenarioDaCompra, compra: CompraSimulada): MesDaSimulacao[] {
  const base = numeroDoDia(cenario.hoje);
  const total = cenario.serieBase.length;
  const porDia = new Array<number>(total).fill(0);
  for (const s of saidasDaCompra(compra, cenario.cartao)) {
    const i = Math.max(0, numeroDoDia(s.data) - base);
    if (i < total) porDia[i] = (porDia[i] ?? 0) + s.valor;
  }
  const linhas: MesDaSimulacao[] = [];
  let acumulado = 0;
  for (let i = 0; i < total; i++) {
    const mes = mesDe(dataDoNumero(base + i));
    acumulado += porDia[i] ?? 0;
    const sem = cenario.serieBase[i] ?? 0;
    const com = sem - acumulado;
    let linha = linhas.at(-1);
    if (!linha || linha.mes !== mes) {
      linha = {
        mes,
        saidaDaCompra: 0,
        semCompra: { saldoFinal: sem, menorSaldo: sem },
        comCompra: { saldoFinal: com, menorSaldo: com },
      };
      linhas.push(linha);
    }
    linha.saidaDaCompra += porDia[i] ?? 0;
    linha.semCompra = { saldoFinal: sem, menorSaldo: Math.min(linha.semCompra.menorSaldo, sem) };
    linha.comCompra = { saldoFinal: com, menorSaldo: Math.min(linha.comCompra.menorSaldo, com) };
  }
  return linhas;
}

export interface OpcaoDeMes {
  mes: Mes;
  /** Melhor dia para comprar nesse mês: o primeiro com o melhor resultado. */
  data: Data;
  veredito: Veredito;
  /** Quanto sobra no pior dia depois da compra. */
  sobraNoPiorDia: number;
}

export interface ComparacaoDeMeses {
  opcoes: OpcaoDeMes[];
  /** Primeiro dia em que a compra cabe com folga, nos próximos 6 meses. */
  primeiraQueCabe: Data | null;
  /** Primeiro dia em que cabe, mesmo apertado. */
  primeiraQueCabeApertado: Data | null;
}

const ORDEM: Record<Veredito, number> = { cabe: 0, apertado: 1, nao_cabe: 2 };

/** Testa a mesma compra em cada dia dos próximos 6 meses. */
export function compararMeses(cenario: CenarioDaCompra, compra: CompraSimulada, meses = 6): ComparacaoDeMeses {
  const fim = somarMesesNaData(cenario.hoje, meses);
  const opcoes: OpcaoDeMes[] = [];
  let primeiraQueCabe: Data | null = null;
  let primeiraQueCabeApertado: Data | null = null;
  const base = numeroDoDia(cenario.hoje);
  const total = diasEntre(cenario.hoje, fim);
  for (let i = 0; i <= total; i++) {
    const data = dataDoNumero(base + i);
    const a = avaliarCompra(cenario, { ...compra, data });
    if (a.veredito === 'cabe') primeiraQueCabe ??= data;
    if (a.veredito !== 'nao_cabe') primeiraQueCabeApertado ??= data;
    const mes = mesDe(data);
    const atual = opcoes.at(-1);
    const opcao = { mes, data, veredito: a.veredito, sobraNoPiorDia: a.piorDia.comCompra };
    if (!atual || atual.mes !== mes) opcoes.push(opcao);
    else if (ORDEM[a.veredito] < ORDEM[atual.veredito]) opcoes[opcoes.length - 1] = opcao;
  }
  return { opcoes, primeiraQueCabe, primeiraQueCabeApertado };
}

// ---------------------------------------------------------------------------
// Projeção de 12 meses e calendário do dinheiro
// ---------------------------------------------------------------------------

export interface MesProjetado {
  mes: Mes;
  saldoInicial: number;
  entradas: number;
  /** Tudo o que sai, positivo. */
  saidas: number;
  porTipo: { contas: number; faturas: number; emprestimos: number };
  saldoFinal: number;
  menorSaldo: { valor: number; data: Data };
  /** Saldo final descontando também o gasto médio do dia a dia, acumulado desde hoje. */
  saldoFinalComGastoMedio: number;
}

export function projetarMeses(
  saldo: number,
  eventos: readonly EventoDeCaixa[],
  gastoPorDia: number,
  hoje: Data,
  quantidade = 12,
): MesProjetado[] {
  const meses: MesProjetado[] = [];
  let saldoInicial = saldo;
  for (let m = 0; m < quantidade; m++) {
    const mes = somarMeses(mesDe(hoje), m);
    const de = m === 0 ? hoje : primeiroDia(mes);
    const ate = ultimoDia(mes);
    const doMes = eventos.filter((e) => e.data >= de && e.data <= ate);
    const serie = serieDeSaldos(saldoInicial, doMes, de, ate);
    let iMenor = 0;
    serie.forEach((s, i) => {
      if (s < (serie[iMenor] ?? 0)) iMenor = i;
    });
    const porTipo = { contas: 0, faturas: 0, emprestimos: 0 };
    let entradas = 0;
    for (const e of doMes) {
      if (e.valor > 0) entradas += e.valor;
      else if (e.tipo === 'fatura') porTipo.faturas -= e.valor;
      else if (e.tipo === 'emprestimo') porTipo.emprestimos -= e.valor;
      else porTipo.contas -= e.valor;
    }
    const saldoFinal = serie.at(-1) ?? saldoInicial;
    meses.push({
      mes,
      saldoInicial,
      entradas,
      saidas: porTipo.contas + porTipo.faturas + porTipo.emprestimos,
      porTipo,
      saldoFinal,
      menorSaldo: { valor: serie[iMenor] ?? saldoInicial, data: somarDias(de, iMenor) },
      saldoFinalComGastoMedio: saldoFinal - gastoPorDia * (diasEntre(hoje, ate) + 1),
    });
    saldoInicial = saldoFinal;
  }
  return meses;
}

export interface MovimentoDoCalendario {
  data: Data;
  valor: number;
  descricao: string;
  /** Já aconteceu (true) ou é previsão (false). */
  realizado: boolean;
  tipo: TipoDeEvento | 'movimento' | 'transferencia' | 'ajuste' | 'reserva';
  atrasado: boolean;
  origem: CompromissoPrevisto['origem'] | null;
}

export interface DiaDoCalendario {
  data: Data;
  entra: number;
  sai: number;
  /** Saldo no fim do dia: real nos dias que passaram, previsto de hoje em diante. */
  saldo: number;
  previsto: boolean;
  movimentos: MovimentoDoCalendario[];
}

/**
 * Monta o mês dia a dia. `saldoHoje` é o saldo de agora; `realizados` são os movimentos que já
 * aconteceram e `eventos`, o que ainda vai acontecer.
 */
export function montarCalendario(
  mes: Mes,
  hoje: Data,
  saldoHoje: number,
  realizados: readonly MovimentoDoCalendario[],
  eventos: readonly EventoDeCaixa[],
): DiaDoCalendario[] {
  const movimentosPorDia = new Map<Data, MovimentoDoCalendario[]>();
  const guardar = (m: MovimentoDoCalendario) => {
    const lista = movimentosPorDia.get(m.data);
    if (lista) lista.push(m);
    else movimentosPorDia.set(m.data, [m]);
  };
  for (const r of realizados) guardar(r);
  for (const e of eventos) {
    guardar({
      data: e.data,
      valor: e.valor,
      descricao: e.descricao,
      realizado: false,
      tipo: e.tipo,
      atrasado: e.atrasado,
      origem: e.origem,
    });
  }

  const de = primeiroDia(mes);
  const ate = ultimoDia(mes);
  // Saldo no fim de um dia passado = saldo de hoje menos o que se mexeu depois dele.
  const mexeuDepois = (data: Data) =>
    realizados.reduce((soma, r) => (r.data > data ? soma + r.valor : soma), 0);
  const previstoAte = (data: Data) => eventos.reduce((soma, e) => (e.data <= data ? soma + e.valor : soma), 0);

  const dias: DiaDoCalendario[] = [];
  for (let data = de; data <= ate; data = somarDias(data, 1)) {
    const movimentos = movimentosPorDia.get(data) ?? [];
    let entra = 0;
    let sai = 0;
    for (const m of movimentos) {
      if (m.valor > 0) entra += m.valor;
      else sai -= m.valor;
    }
    const passado = data < hoje;
    dias.push({
      data,
      entra,
      sai,
      saldo: passado ? saldoHoje - mexeuDepois(data) : saldoHoje + previstoAte(data),
      previsto: !passado,
      movimentos,
    });
  }
  return dias;
}
