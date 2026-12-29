import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { type Api, type Gente, abrirApi } from '../apoio/api.ts';

/**
 * Uma pessoa faz dezenas de coisas em ordem sorteada: anota, parcela, muda, apaga, desfaz, paga
 * fatura, confirma conta fixa, guarda, empresta, importa e desfaz o arquivo, deixa os dias passarem.
 * O teste mantém um livro próprio, escrito só com o que ela pediu, e refaz as contas na força bruta,
 * sem usar nada do domínio. Se uma tela discordar do livro, um dos dois está errado. Cada sorteio
 * começa numa virada diferente do calendário, em cada ponta do país.
 *
 * Para procurar erros com muito mais sorteios: SORTEIOS=200 npx vitest run --project api testes/api/usoSorteado.teste.ts
 */
const SORTEIOS = Number(process.env['SORTEIOS'] ?? 7);
const PRIMEIRO = Number(process.env['PRIMEIRO_SORTEIO'] ?? 1);
const PASSOS = 90;

/** Quando e onde a pessoa começa. `hoje` é o dia no relógio dela, que perto da meia-noite não é o do servidor. */
const COMECOS = [
  { hoje: '2026-12-28', agora: '2026-12-28T15:00:00Z', fuso: 'America/Sao_Paulo' },
  { hoje: '2026-12-31', agora: '2027-01-01T04:40:00Z', fuso: 'America/Rio_Branco' },
  { hoje: '2027-01-01', agora: '2027-01-01T02:20:00Z', fuso: 'America/Noronha' },
  { hoje: '2027-01-30', agora: '2027-01-31T02:50:00Z', fuso: 'America/Sao_Paulo' },
  { hoje: '2028-02-27', agora: '2028-02-28T03:30:00Z', fuso: 'America/Manaus' },
  { hoje: '2027-02-27', agora: '2027-02-27T03:10:00Z', fuso: 'America/Sao_Paulo' },
  { hoje: '2027-04-30', agora: '2027-05-01T01:30:00Z', fuso: 'America/Noronha' },
] as const;

// Datas refeitas aqui de propósito, sem importar as do app.
const somarDias = (d: string, n: number): string => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);
const somarMeses = (m: string, n: number): string => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1)).toISOString().slice(0, 7);
const ultimoDia = (m: string): string => somarDias(`${somarMeses(m, 1)}-01`, -1);
const noMes = (m: string, dia: number): string => `${m}-${String(Math.min(dia, Number(ultimoDia(m).slice(8)))).padStart(2, '0')}`;
const deslocar = (d: string, meses: number): string => noMes(somarMeses(d.slice(0, 7), meses), Number(d.slice(8)));
const maior = (a: string, b: string): string => (a > b ? a : b);
const soma = <T>(lista: readonly T[], quanto: (x: T) => number): number => lista.reduce((s, x) => s + quanto(x), 0);

interface Linha {
  id: string;
  tipo: 'despesa' | 'receita' | 'transferencia' | 'pagamento_fatura' | 'ajuste' | 'emprestimo';
  entra: boolean;
  valor: number;
  data: string;
  conta: string | null;
  destino: string | null;
  /** Em qual cartão foi (pode ser o adicional). */
  cartao: string | null;
  /** De quem é a fatura. */
  titular: string | null;
  ref: string | null;
  pago: boolean;
  compra: string | null;
  numero: number;
  fixa: string | null;
  mes: string | null;
  emprestimo: string | null;
  /** Por qual arquivo entrou, e em que linha dele. */
  arquivo: string | null;
  linha: string | null;
}
interface Conta { id: string; inicial: number; desde: string; noSaldo: boolean }
interface Cartao { id: string; titular: string; fecha: number; vence: number; inclui: boolean }
/** `meses`: de quantos em quantos. `dias`: 7 na semanal, 14 na quinzenal; nas outras, 0. */
interface Fixa { id: string; tipo: 'despesa' | 'receita'; valor: number; dia: number; meses: number; dias: number; inicio: string; conta: string | null; cartao: string | null; automatica: boolean; puladas: Set<string> }
interface Evento { data: string; valor: number }

class Livro {
  hoje: string;
  readonly porFatura: boolean;
  contas: Conta[] = [];
  cartoes: Cartao[] = [];
  fixas: Fixa[] = [];
  reservas: { id: string; conta: string | null; guardado: number }[] = [];
  emprestimos: { id: string; sentido: 'peguei' | 'emprestei'; total: number; previsao: string | null }[] = [];
  linhas: Linha[] = [];

  constructor(hoje: string, porFatura: boolean) {
    this.hoje = hoje;
    this.porFatura = porFatura;
  }

  titular(cartao: string): Cartao {
    const c = this.cartoes.find((x) => x.id === cartao);
    return this.cartoes.find((x) => x.id === c?.titular) as Cartao;
  }

  /** Anda mês a mês até a primeira fatura que fecha depois da compra. */
  faturaDe(data: string, cartao: string): string {
    const { fecha, vence, inclui } = this.titular(cartao);
    for (let n = -1; ; n += 1) {
      const ref = somarMeses(data.slice(0, 7), n);
      const fechamento = noMes(vence > fecha ? ref : somarMeses(ref, -1), fecha);
      if (data < fechamento || (inclui && data === fechamento)) return ref;
    }
  }

  anotar(campos: Partial<Linha> & Pick<Linha, 'id' | 'tipo' | 'valor' | 'data'>): Linha {
    const { cartao = null } = campos;
    const linha: Linha = {
      entra: campos.tipo === 'receita',
      conta: null,
      destino: null,
      cartao,
      titular: cartao === null ? null : this.titular(cartao).id,
      ref: cartao === null ? null : this.faturaDe(campos.data, cartao),
      pago: cartao === null && campos.data <= this.hoje,
      compra: null,
      numero: 0,
      fixa: null,
      mes: null,
      emprestimo: null,
      arquivo: null,
      linha: null,
      ...campos,
    };
    this.linhas.push(linha);
    return linha;
  }

  /** Olha dia por dia, do começo até `ate`. O nome de cada vez é o mês, ou o dia nas que são por semana. */
  ocorrencias(f: Fixa, ate: string): { mes: string; data: string }[] {
    const saida = [];
    for (let d = f.inicio, andados = 0, meses = 0; d <= ate; d = somarDias(d, 1), andados += 1) {
      if (f.dias > 0) {
        if (andados % f.dias === 0) saida.push({ mes: d, data: d });
      } else if (d === noMes(d.slice(0, 7), f.dia)) {
        if (meses % f.meses === 0) saida.push({ mes: d.slice(0, 7), data: d });
        meses += 1;
      }
    }
    return saida;
  }
  emAberto(ate: string): { fixa: Fixa; mes: string; data: string }[] {
    return this.fixas.flatMap((fixa) =>
      this.ocorrencias(fixa, ate)
        .filter((o) => !fixa.puladas.has(o.mes) && !this.linhas.some((l) => l.fixa === fixa.id && l.mes === o.mes))
        .map((o) => ({ fixa, ...o })),
    );
  }
  /** O que o app lança sem perguntar quando a data chega. */
  lancarSozinhas(): void {
    for (const { fixa, mes, data } of this.emAberto(this.hoje)) {
      if (fixa.automatica || fixa.cartao) this.anotar({ id: '', tipo: fixa.tipo, valor: fixa.valor, data, conta: fixa.conta, cartao: fixa.cartao, fixa: fixa.id, mes });
    }
  }

  saldoDe(conta: Conta, ate = this.hoje): number {
    const valem = this.linhas.filter((l) => l.pago && l.data >= conta.desde && l.data <= ate);
    return conta.inicial + soma(valem, (l) => (l.conta === conta.id ? (l.entra ? l.valor : -l.valor) : 0) + (l.destino === conta.id ? l.valor : 0));
  }
  get bruto(): number {
    return soma(this.contas.filter((c) => c.noSaldo), (c) => this.saldoDe(c));
  }
  contaNoSaldo(id: string | null): boolean {
    return id === null || this.contas.some((c) => c.id === id && c.noSaldo);
  }
  get guardado(): number {
    return soma(this.reservas.filter((r) => this.contaNoSaldo(r.conta)), (r) => r.guardado);
  }

  fatura(titular: string, ref: string): { total: number; pago: number; compras: number } {
    const daqui = this.linhas.filter((l) => l.titular === titular && l.ref === ref);
    const compras = daqui.filter((l) => l.tipo === 'despesa');
    return { total: soma(compras, gasto), pago: soma(daqui.filter((l) => l.tipo === 'pagamento_fatura'), (l) => l.valor), compras: compras.length };
  }
  refsDe(titular: string): string[] {
    return [...new Set(this.linhas.flatMap((l) => (l.titular === titular && l.ref ? [l.ref] : [])))].sort();
  }
  pagoDoEmprestimo(id: string): number {
    return soma(this.linhas.filter((l) => l.emprestimo === id && l.tipo === 'emprestimo' && l.numero === 1), (l) => l.valor);
  }

  mesDoGasto(l: { data: string; titular: string | null; ref: string | null }): string {
    return this.porFatura && l.titular && l.ref ? l.ref : l.data.slice(0, 7);
  }
  doMes(mes: string) {
    const previstas = this.emAberto(ultimoDia(mes)).filter(({ fixa, data }) => this.mesDoGasto({ data, titular: fixa.cartao && this.titular(fixa.cartao).id, ref: fixa.cartao && this.faturaDe(data, fixa.cartao) }) === mes);
    const gastos = this.linhas.filter((l) => l.tipo === 'despesa' && this.mesDoGasto(l) === mes);
    const entradas = this.linhas.filter((l) => l.tipo === 'receita' && l.data.startsWith(mes));
    const quitado = (l: Linha) => {
      if (!l.titular || !l.ref) return l.pago;
      const f = this.fatura(l.titular, l.ref);
      return f.total > 0 && f.pago >= f.total;
    };
    const total = soma(gastos, gasto);
    const pago = soma(gastos.filter(quitado), gasto);
    const previsto = soma(previstas.filter((p) => p.fixa.tipo === 'despesa'), (p) => p.fixa.valor);
    const recebido = soma(entradas.filter((l) => l.pago), (l) => l.valor);
    const aReceber = soma(entradas.filter((l) => !l.pago), (l) => l.valor) + soma(previstas.filter((p) => p.fixa.tipo === 'receita'), (p) => p.fixa.valor);
    // Quem conta pela fatura gasta no dia em que ela vence.
    const dia = (l: Linha) => (this.porFatura && l.titular ? noMes(mes, this.titular(l.titular).vence).slice(8) : l.data.slice(8));
    const ateODia = soma(gastos.filter((l) => dia(l) <= this.hoje.slice(8)), gasto);
    return { gastos: { total: total + previsto, pago, aPagar: total - pago + previsto, previsto }, entradas: { total: recebido + aReceber, recebido, aReceber }, ateODia };
  }

  /** Tudo o que ainda mexe no caixa. Atrasado para pagar conta hoje; renda atrasada não conta. */
  eventos(ate: string): Evento[] {
    const saida: Evento[] = [];
    const juntar = (data: string, valor: number) => {
      if (valor > 0 && data < this.hoje) return;
      const quando = maior(data, this.hoje);
      if (quando <= ate && valor !== 0) saida.push({ data: quando, valor });
    };
    for (const l of this.linhas) if (!l.titular && !l.pago && this.contaNoSaldo(l.conta)) juntar(l.data, l.entra ? l.valor : -l.valor);
    const abertas = this.emAberto(ate);
    for (const { fixa, data } of abertas) if (!fixa.cartao && this.contaNoSaldo(fixa.conta)) juntar(data, fixa.tipo === 'receita' ? fixa.valor : -fixa.valor);
    for (const c of this.cartoes.filter((x) => x.titular === x.id)) {
      const previstas = abertas.filter((a) => a.fixa.cartao && this.titular(a.fixa.cartao).id === c.id).map((a) => ({ ref: this.faturaDe(a.data, c.id), valor: a.fixa.valor }));
      for (const ref of new Set([...this.refsDe(c.id), ...previstas.map((p) => p.ref)])) {
        const { total, pago } = this.fatura(c.id, ref);
        juntar(noMes(ref, c.vence), -Math.max(0, total + soma(previstas.filter((p) => p.ref === ref), (p) => p.valor) - pago));
      }
    }
    for (const e of this.emprestimos) if (e.sentido === 'peguei' && e.previsao) juntar(e.previsao, -(e.total - this.pagoDoEmprestimo(e.id)));
    return saida;
  }
}
const gasto = (l: Linha) => (l.entra ? -l.valor : l.valor);

function sorteador(semente: number) {
  let s = semente >>> 0;
  const zeroAUm = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  const entre = (de: number, ate: number) => de + Math.floor(zeroAUm() * (ate - de + 1));
  return { entre, chance: (p: number) => zeroAUm() < p, um: <T>(lista: readonly T[]): T => lista[entre(0, lista.length - 1)] as T, valor: () => (zeroAUm() < 0.1 ? entre(1, 99) : entre(100, 60_000)) };
}

class Uso {
  readonly api: Api;
  readonly eu: Gente;
  readonly livro: Livro;
  readonly s: ReturnType<typeof sorteador>;
  readonly historia: string[] = [];
  lixeira: { id: string; linhas: Linha[]; puladas: { fixa: Fixa; mes: string }[]; quando: string }[] = [];
  arquivos: string[] = [];

  constructor(api: Api, eu: Gente, livro: Livro, semente: number) {
    this.api = api;
    this.eu = eu;
    this.livro = livro;
    this.s = sorteador(semente);
  }
  get hoje() {
    return this.livro.hoje;
  }
  contar(o: string, ...que: unknown[]) {
    this.historia.push(`${this.hoje} ${o} ${que.map((x) => JSON.stringify(x)).join(' ')}`);
  }
  algum(filtro: (l: Linha) => boolean): Linha | null {
    const servem = this.livro.linhas.filter((l) => l.id !== '' && filtro(l));
    return servem.length === 0 ? null : this.s.um(servem);
  }

  async preparar() {
    const { eu, livro, hoje, s } = this;
    const { contas } = await eu.certo('listarContas');
    livro.contas.push({ id: eu.contaId, inicial: 0, desde: contas[0]?.saldoInicialData ?? hoje, noSaldo: true });
    for (const [nome, inicial, dias, incluirNoSaldo] of [['Banco', 500_000, 45, true], ['Vale', 60_000, 45, false]] as const) {
      const corpo = { id: randomUUID(), nome, saldoInicial: inicial, saldoInicialData: somarDias(hoje, -dias), incluirNoSaldo };
      await eu.certo('criarConta', { corpo });
      livro.contas.push({ id: corpo.id, inicial, desde: corpo.saldoInicialData, noSaldo: incluirNoSaldo });
    }
    for (const [fecha, vence, inclui] of [[s.entre(1, 31), s.entre(1, 31), s.chance(0.5)], [28, 5, false]] as const) {
      const corpo = { id: randomUUID(), nome: `Cartão ${fecha}/${vence}`, limite: 900_000, diaFechamento: fecha, diaVencimento: vence === fecha ? (vence % 28) + 1 : vence, compraNoFechamentoEntra: inclui };
      await eu.certo('criarCartao', { corpo });
      livro.cartoes.push({ id: corpo.id, titular: corpo.id, fecha, vence: corpo.diaVencimento, inclui });
    }
    const [dono] = livro.cartoes as [Cartao];
    const adicional = { id: randomUUID(), nome: 'Adicional', titularId: dono.id };
    await eu.certo('criarCartao', { corpo: adicional });
    livro.cartoes.push({ ...dono, id: adicional.id });
    for (const conta of [null, livro.contas[2]?.id ?? null]) {
      const corpo = { id: randomUUID(), nome: conta ? 'Reserva do vale' : 'Reserva', contaId: conta };
      await eu.certo('criarReserva', { corpo });
      livro.reservas.push({ id: corpo.id, conta, guardado: 0 });
    }
    this.contar('cartões', livro.cartoes.map((c) => [c.fecha, c.vence, c.inclui]));
  }

  async anotar() {
    const { eu, livro, hoje, s } = this;
    const receita = s.chance(0.2);
    const cartao = !receita && s.chance(0.5) ? s.um(livro.cartoes).id : null;
    const conta = cartao ? null : s.um(livro.contas).id;
    const data = somarDias(hoje, s.entre(-50, 25));
    const parcelas = !receita && s.chance(0.3) ? { quantidade: s.entre(2, 12), aPartirDa: 1 } : null;
    if (parcelas && s.chance(0.3)) parcelas.aPartirDa = s.entre(1, parcelas.quantidade);
    const estorno = !receita && !parcelas && s.chance(0.12);
    const pago = cartao || s.chance(0.6) ? undefined : data <= hoje && s.chance(0.5);
    const faturaRef = cartao && s.chance(0.15) ? somarMeses(livro.faturaDe(data, cartao), s.entre(-1, 2)) : null;
    const corpo = {
      id: randomUUID(), tipo: receita ? ('receita' as const) : ('despesa' as const), estorno, descricao: s.um(['Mercado', 'Padaria', 'Loja', 'Farmácia']), valor: s.valor() + 12, data, contaId: conta, cartaoId: cartao, parcelas, faturaRef,
      ...(pago === undefined ? {} : { pago }),
    };
    this.contar('anotar', corpo);
    const { lancamentos } = await eu.certo('criarLancamento', { corpo });
    if (s.chance(0.2)) expect(await eu.certo('criarLancamento', { corpo })).toMatchObject({ repetido: true, lancamentos: lancamentos.map((l) => ({ id: l.id })) });
    if (!parcelas) {
      livro.anotar({ id: corpo.id, tipo: corpo.tipo, entra: receita || estorno, valor: corpo.valor, data, conta, cartao, ...(faturaRef ? { ref: faturaRef } : {}), pago: !cartao && (pago ?? data <= hoje) });
      return;
    }
    const uma = Math.floor(corpo.valor / parcelas.quantidade);
    const primeira = cartao ? livro.faturaDe(data, cartao) : null;
    for (let n = parcelas.aPartirDa; n <= parcelas.quantidade; n += 1) {
      const quando = deslocar(data, n - 1);
      const ref = cartao && (faturaRef ? somarMeses(faturaRef, n - parcelas.aPartirDa) : somarMeses(primeira ?? '', n - 1));
      livro.anotar({
        id: lancamentos.find((l) => l.parcela?.numero === n)?.id ?? 'falta', tipo: 'despesa', valor: n === 1 ? corpo.valor - uma * (parcelas.quantidade - 1) : uma, data: quando, conta, cartao, ref,
        pago: !cartao && quando <= hoje && (pago ?? true), compra: corpo.id, numero: n,
      });
    }
  }

  async mudar() {
    const { eu, livro, hoje, s } = this;
    const alvo = this.algum((l) => l.tipo === 'despesa' || l.tipo === 'receita');
    if (!alvo) return;
    const escopo = alvo.compra ? s.um(['esta', 'proximas', 'todas'] as const) : 'esta';
    const alvos = alvo.compra && escopo !== 'esta' ? livro.linhas.filter((l) => l.compra === alvo.compra && (escopo === 'todas' || l.numero >= alvo.numero)) : [alvo];
    const que = s.um(['valor', 'data', 'conta', 'cartao', 'pago', 'fatura'] as const);
    const parametros = { id: alvo.id };
    const mandar = async (campos: object) => {
      this.contar('mudar', parametros.id, { ...campos, escopo });
      await eu.certo('mudarLancamento', { parametros, corpo: { ...campos, escopo } });
    };
    if (que === 'valor') {
      const valor = s.valor();
      await mandar({ valor });
      for (const l of alvos) l.valor = valor;
    } else if (que === 'data') {
      const data = somarDias(hoje, s.entre(-50, 25));
      await mandar({ data });
      for (const l of alvos) {
        l.data = deslocar(data, l.numero - alvo.numero);
        if (l.cartao) l.ref = somarMeses(livro.faturaDe(data, l.cartao), l.numero - alvo.numero);
        else if (l.data > hoje) l.pago = false;
      }
    } else if (que === 'conta') {
      const conta = s.um(livro.contas).id;
      await mandar({ contaId: conta });
      for (const l of alvos) {
        if (l.cartao) Object.assign(l, { cartao: null, titular: null, ref: null, pago: l.data <= hoje });
        l.conta = conta;
      }
    } else if (que === 'cartao' && alvo.tipo === 'despesa') {
      const cartao = s.um(livro.cartoes).id;
      await mandar({ cartaoId: cartao });
      for (const l of alvos) {
        if (l.cartao === cartao) continue;
        Object.assign(l, { conta: null, cartao, titular: livro.titular(cartao).id, pago: false, ref: somarMeses(livro.faturaDe(alvo.data, cartao), l.numero - alvo.numero) });
      }
    } else if (que === 'pago' && !alvo.cartao) {
      const pago = s.chance(0.7);
      await mandar({ pago });
      // A parcela que passou para o cartão espera a fatura, e das outras a que ainda não venceu continua a pagar.
      for (const l of alvos.filter((x) => !x.cartao)) {
        if (pago && !l.pago && (l === alvo || l.data <= hoje)) this.pagar(l);
        else if (!pago) l.pago = false;
      }
    } else if (que === 'fatura' && alvo.ref) {
      const faturaRef = somarMeses(alvo.ref, s.entre(-1, 2));
      await mandar({ faturaRef });
      for (const l of alvos) if (l.cartao) l.ref = somarMeses(faturaRef, l.numero - alvo.numero);
    }
  }

  async apagar() {
    const { eu, livro, s, hoje } = this;
    const alvo = this.algum((l) => !(l.tipo === 'emprestimo' && l.numero === 0));
    if (!alvo) return;
    const varios = s.chance(0.2);
    const escopo = alvo.compra ? s.um(['esta', 'proximas', 'todas'] as const) : 'esta';
    const outro = this.algum((l) => !(l.tipo === 'emprestimo' && l.numero === 0));
    const alvos = varios
      ? livro.linhas.filter((l) => l === alvo || l === outro)
      : livro.linhas.filter((l) => l === alvo || (escopo !== 'esta' && l.compra === alvo.compra && (escopo === 'todas' || l.numero > alvo.numero)));
    this.contar('apagar', alvos.map((l) => l.id), escopo);
    const r = varios
      ? await eu.certo('mudarVariosLancamentos', { corpo: { ids: alvos.map((l) => l.id), acao: { tipo: 'apagar' } } })
      : await eu.certo('apagarLancamento', { parametros: { id: alvo.id }, busca: { escopo } });
    expect('alterados' in r ? r.alterados : r.quantidade).toBe(alvos.length);
    livro.linhas = livro.linhas.filter((l) => !alvos.includes(l));
    // O que o app lança sozinho não pode voltar: a cobrança daquele mês fica pulada.
    const puladas = alvos.flatMap((l) => {
      const fixa = livro.fixas.find((f) => f.id === l.fixa);
      return fixa && l.mes && (fixa.automatica || fixa.cartao) ? [{ fixa, mes: l.mes }] : [];
    });
    for (const p of puladas) p.fixa.puladas.add(p.mes);
    this.lixeira.push({ id: r.desfazerId ?? '', linhas: alvos, puladas, quando: hoje });
  }

  async desfazer() {
    const { eu, livro, s, hoje } = this;
    this.lixeira = this.lixeira.filter((x) => x.quando === hoje);
    if (this.lixeira.length === 0) return;
    const de = s.um(this.lixeira);
    // A mesma cobrança pode ter sido confirmada de novo enquanto esta estava na lixeira.
    const ocupada = de.linhas.some((l) => l.fixa && livro.linhas.some((x) => x.fixa === l.fixa && x.mes === l.mes));
    this.contar('desfazer', de.linhas.map((l) => l.id));
    if (ocupada) {
      await eu.erro('desfazerLancamentos', 409, 'conflito', { corpo: { desfazerId: de.id } });
      return;
    }
    await eu.certo('desfazerLancamentos', { corpo: { desfazerId: de.id } });
    livro.linhas.push(...de.linhas);
    for (const p of de.puladas) p.fixa.puladas.delete(p.mes);
    this.lixeira = this.lixeira.filter((x) => x !== de);
  }

  async pagarFatura() {
    const { eu, livro, s, hoje } = this;
    const abertas = livro.cartoes.filter((c) => c.titular === c.id).flatMap((c) => livro.refsDe(c.id).map((ref) => ({ c, ref, ...livro.fatura(c.id, ref) }))).filter((f) => f.total > f.pago);
    if (abertas.length === 0) return;
    const f = s.um(abertas);
    const falta = f.total - f.pago;
    const valor = s.chance(0.6) ? undefined : s.entre(1, falta + 500);
    const conta = s.chance(0.85) ? s.um(livro.contas).id : null;
    const data = somarDias(hoje, -s.entre(0, 6));
    const corpo = { id: randomUUID(), contaId: conta, data, ...(valor === undefined ? {} : { valor }) };
    this.contar('pagar fatura', f.ref, corpo);
    const r = await eu.certo('pagarFatura', { parametros: { id: f.c.id, ref: f.ref }, corpo });
    expect(r.fatura).toMatchObject({ total: f.total, pago: f.pago + (valor ?? falta) });
    livro.anotar({ id: corpo.id, tipo: 'pagamento_fatura', valor: valor ?? falta, data, conta, titular: f.c.id, ref: f.ref, pago: true });
  }

  async outrosMovimentos() {
    const { eu, livro, s, hoje } = this;
    const data = somarDias(hoje, -s.entre(0, 10));
    const id = randomUUID();
    const que = s.um(['transferir', 'ajustar', 'reserva', 'emprestar', 'devolver'] as const);
    if (que === 'transferir') {
      const de = s.um(livro.contas);
      const para = s.um(livro.contas.filter((c) => c !== de));
      const valor = s.valor();
      this.contar('transferir', { valor, data });
      await eu.certo('transferir', { corpo: { id, deContaId: de.id, paraContaId: para.id, valor, data } });
      livro.anotar({ id, tipo: 'transferencia', valor, data, conta: de.id, destino: para.id });
    } else if (que === 'ajustar') {
      const conta = s.um(livro.contas);
      const saldo = s.entre(-20_000, 900_000);
      const diferenca = saldo - livro.saldoDe(conta);
      this.contar('ajustar', { saldo });
      const r = await eu.certo('ajustarSaldo', { parametros: { id: conta.id }, corpo: { id, saldo } });
      expect([r.diferenca, r.conta.saldo]).toEqual([diferenca, saldo]);
      if (diferenca !== 0) livro.anotar({ id, tipo: 'ajuste', entra: diferenca > 0, valor: Math.abs(diferenca), data: hoje, conta: conta.id });
    } else if (que === 'reserva') {
      const r = s.um(livro.reservas);
      const tipo = s.chance(0.6) ? ('guardar' as const) : ('retirar' as const);
      const valor = s.entre(100, 30_000);
      const entrada = { parametros: { id: r.id }, corpo: { id, tipo, valor, data } };
      this.contar(tipo, valor);
      if (tipo === 'retirar' && valor > r.guardado) {
        expect((await eu.pedir('moverReserva', entrada)).status).toBeGreaterThanOrEqual(400);
        return;
      }
      await eu.certo('moverReserva', entrada);
      r.guardado += tipo === 'guardar' ? valor : -valor;
    } else if (que === 'emprestar') {
      const sentido = s.um(['peguei', 'emprestei'] as const);
      const valor = s.valor();
      const conta = s.chance(0.8) ? s.um(livro.contas).id : null;
      const previsao = s.chance(0.7) ? somarDias(data, s.entre(0, 50)) : null;
      this.contar(sentido, { valor, data, previsao, conta });
      await eu.certo('criarEmprestimo', { corpo: { id, sentido, pessoa: 'Bia', valor, data, previsao, contaId: conta } });
      livro.emprestimos.push({ id, sentido, total: valor, previsao });
      // O id deste movimento é dado pelo app, e ele só sai junto com o empréstimo.
      if (conta) livro.anotar({ id: `inicial-${id}`, tipo: 'emprestimo', entra: sentido === 'peguei', valor, data, conta, emprestimo: id, pago: true });
    } else {
      const abertos = livro.emprestimos.filter((e) => e.total > livro.pagoDoEmprestimo(e.id));
      if (abertos.length === 0) return;
      const e = s.um(abertos);
      const valor = s.entre(1, e.total - livro.pagoDoEmprestimo(e.id));
      const conta = s.chance(0.8) ? s.um(livro.contas).id : null;
      this.contar('devolver', { valor, data });
      await eu.certo('pagarEmprestimo', { parametros: { id: e.id }, corpo: { id, valor, data, contaId: conta } });
      livro.anotar({ id, tipo: 'emprestimo', entra: e.sentido === 'emprestei', valor, data, conta, emprestimo: e.id, numero: 1, pago: true });
    }
  }

  async contaFixa() {
    const { eu, livro, s, hoje } = this;
    if (livro.fixas.length < 5 && s.chance(0.4)) {
      const tipo = s.chance(0.3) ? ('receita' as const) : ('despesa' as const);
      const cartao = tipo === 'despesa' && s.chance(0.4) ? s.um(livro.cartoes).id : null;
      const [frequencia, meses, dias] = s.um([['mensal', 1, 0], ['mensal', 1, 0], ['mensal', 1, 0], ['semanal', 1, 7], ['quinzenal', 1, 14], ['meses', s.entre(2, 6), 0], ['anual', 12, 0]] as const);
      const fixa: Fixa = { id: randomUUID(), tipo, valor: s.entre(1_000, 90_000), dia: s.entre(1, 31), meses, dias, inicio: somarDias(hoje, s.entre(-40, 10)), conta: cartao ? null : s.um(livro.contas).id, cartao, automatica: !cartao && s.chance(0.3), puladas: new Set() };
      this.contar('nova fixa', { ...fixa, puladas: undefined });
      await eu.certo('criarRecorrencia', {
        corpo: { id: fixa.id, tipo, descricao: 'Conta fixa', valor: fixa.valor, frequencia, ...(frequencia === 'meses' ? { intervaloMeses: meses } : {}), ...(dias > 0 ? {} : { regra: { tipo: 'dia_do_mes', dia: fixa.dia } }), inicio: fixa.inicio, contaId: fixa.conta, cartaoId: cartao, automatica: fixa.automatica },
      });
      livro.fixas.push(fixa);
      return;
    }
    const abertas = livro.emAberto(somarDias(hoje, 20));
    const puladas = livro.fixas.flatMap((fixa) => [...fixa.puladas].map((mes) => ({ fixa, mes })));
    if (puladas.length > 0 && s.chance(0.2)) {
      const { fixa, mes } = s.um(puladas);
      this.contar('voltar', fixa.id, mes);
      await eu.certo('voltarOcorrencia', { parametros: { id: fixa.id, ocorrencia: mes } });
      fixa.puladas.delete(mes);
      return;
    }
    if (abertas.length === 0) return;
    const { fixa, mes, data } = s.um(abertas);
    const parametros = { id: fixa.id, ocorrencia: mes };
    if (s.chance(0.2)) {
      this.contar('pular', fixa.id, mes);
      await eu.certo('pularOcorrencia', { parametros });
      fixa.puladas.add(mes);
      return;
    }
    const valor = s.chance(0.3) ? s.valor() : undefined;
    const outroCartao = fixa.tipo === 'despesa' && s.chance(0.15) ? s.um(livro.cartoes).id : undefined;
    const outraConta = outroCartao === undefined && s.chance(0.2) ? s.um(livro.contas).id : undefined;
    const cartao = outroCartao ?? (outraConta ? null : fixa.cartao);
    const corpo = { ...(valor === undefined ? {} : { valor }), ...(outroCartao ? { cartaoId: outroCartao } : {}), ...(outraConta ? { contaId: outraConta } : {}) };
    this.contar('confirmar', fixa.id, mes, corpo);
    // Dois toques juntos valem um.
    const [a, b] = await Promise.all([eu.certo('confirmarOcorrencia', { parametros, corpo }), eu.certo('confirmarOcorrencia', { parametros, corpo })]);
    expect(a.lancamento.id).toBe(b.lancamento.id);
    livro.anotar({ id: a.lancamento.id, tipo: fixa.tipo, valor: valor ?? fixa.valor, data: cartao ? data : data < hoje ? data : hoje, conta: cartao ? null : (outraConta ?? fixa.conta), cartao, fixa: fixa.id, mes });
  }

  /** O arquivo do banco ou do cartão, com compra, estorno, renda, pagamento de fatura e conta fixa. */
  async importar() {
    const { eu, livro, hoje, s } = this;
    if (this.arquivos.length > 0 && s.chance(0.4)) {
      const arquivo = s.um(this.arquivos);
      this.arquivos = this.arquivos.filter((a) => a !== arquivo);
      this.contar('desfazer arquivo', arquivo);
      // Sai o que veio dele e ainda existe, mesmo o que foi mudado depois. O que está na lixeira continua lá.
      const saem = livro.linhas.filter((l) => l.arquivo === arquivo);
      expect(await eu.certo('desfazerImportacao', { parametros: { id: arquivo } })).toMatchObject({ apagados: saem.length });
      livro.linhas = livro.linhas.filter((l) => l.arquivo !== arquivo);
      return;
    }
    const id = randomUUID();
    const cartao = s.chance(0.5) ? s.um(livro.cartoes).id : null;
    const conta = cartao ? null : s.um(livro.contas).id;
    const doArquivo = cartao && s.chance(0.4) ? somarMeses(hoje.slice(0, 7), s.entre(-1, 1)) : null;
    const pagas = new Set<string>();
    const novas: Linha[] = [];
    const linhas = Array.from({ length: s.entre(1, 8) }, (_, i) => {
      const data = somarDias(hoje, s.entre(-50, 2));
      const valor = s.valor();
      const linha = { data, descricao: `Linha ${i}`, valor };
      const comum = { id: '', valor, data, arquivo: id, linha: linha.descricao };
      if (data <= hoje && s.chance(0.15)) {
        const dono = cartao ? livro.titular(cartao) : s.um(livro.cartoes.filter((c) => c.titular === c.id));
        const ref = somarMeses(hoje.slice(0, 7), s.entre(-1, 1));
        novas.push(livro.anotar({ ...comum, tipo: 'pagamento_fatura', conta, titular: dono.id, ref, pago: true }));
        return { ...linha, tipo: 'pagamento_fatura' as const, fatura: { cartaoId: dono.id, ref } };
      }
      const tipo = !cartao && s.chance(0.3) ? ('receita' as const) : ('despesa' as const);
      const estorno = tipo === 'despesa' && s.chance(0.15);
      const faturaRef = cartao && s.chance(0.2) ? somarMeses(livro.faturaDe(data, cartao), s.entre(-1, 1)) : null;
      const fixa = estorno ? undefined : livro.emAberto(somarDias(hoje, 20)).find((a) => a.fixa.tipo === tipo && !pagas.has(a.fixa.id + a.mes) && s.chance(0.5));
      if (fixa) pagas.add(fixa.fixa.id + fixa.mes);
      const ref = cartao && (faturaRef ?? doArquivo);
      novas.push(livro.anotar({ ...comum, tipo, entra: tipo === 'receita' || estorno, conta, cartao, ...(ref ? { ref } : {}), fixa: fixa?.fixa.id ?? null, mes: fixa?.mes ?? null }));
      return { ...linha, tipo, estorno, faturaRef, contaFixa: fixa ? { id: fixa.fixa.id, ocorrencia: fixa.mes } : null };
    });
    const corpo = { id, nomeDoArquivo: 'extrato.csv', formato: 'csv' as const, destino: { ...(cartao ? { cartaoId: cartao } : { contaId: conta ?? '' }), ...(doArquivo ? { faturaRef: doArquivo } : {}) }, linhas };
    this.contar('importar', corpo);
    // Dois toques juntos, ou o envio que se perdeu e foi de novo: entra uma vez só.
    const [a, b] = await Promise.all([eu.certo('importar', { corpo }), eu.certo('importar', { corpo })]);
    expect([a.importacao.quantidade, b.importacao.quantidade, a.repetida !== b.repetida]).toEqual([linhas.length, linhas.length, true]);
    const gravados = (await eu.certo('baixarDados'))['lancamentos'] as Record<string, unknown>[];
    for (const l of novas) l.id = String(gravados.find((g) => g['importacao_id'] === id && g['descricao'] === l.linha)?.['_id'] ?? 'falta');
    this.arquivos.push(id);
  }

  async pagarVarias() {
    const pendentes = this.livro.linhas.filter((l) => l.id !== '' && !l.cartao && !l.pago && (l.tipo === 'despesa' || l.tipo === 'receita')).slice(0, this.s.entre(1, 3));
    if (pendentes.length === 0) return;
    this.contar('pagar várias', pendentes.map((l) => l.id));
    await this.eu.certo('mudarVariosLancamentos', { corpo: { ids: pendentes.map((l) => l.id), acao: { tipo: 'pagar' } } });
    for (const l of pendentes) this.pagar(l);
  }

  /** Vale o dia anotado, ou hoje se ele não chegou ou é de antes do saldo informado da conta. */
  pagar(l: Linha) {
    if (l.data > this.hoje || l.data < (this.livro.contas.find((c) => c.id === l.conta)?.desde ?? '')) l.data = this.hoje;
    l.pago = true;
  }

  passarOsDias() {
    const dias = this.s.entre(1, 6);
    this.api.avancar(dias * 86_400_000);
    this.livro.hoje = somarDias(this.hoje, dias);
    this.contar('passaram', dias);
  }

  async passo() {
    const { s } = this;
    const n = s.entre(1, 100);
    if (n <= 24) await this.anotar();
    else if (n <= 30) await this.importar();
    else if (n <= 50) await this.mudar();
    else if (n <= 58) await this.apagar();
    else if (n <= 64) await this.desfazer();
    else if (n <= 71) await this.pagarFatura();
    else if (n <= 82) await this.outrosMovimentos();
    else if (n <= 92) await this.contaFixa();
    else if (n <= 95) await this.pagarVarias();
    else this.passarOsDias();
    this.livro.lancarSozinhas();
  }

  /** Compara tudo o que as telas mostram com o livro. */
  async conferir() {
    const { eu, livro, hoje } = this;
    const mes = hoje.slice(0, 7);
    const inicio = await eu.certo('inicio');
    const [contas, cartoes, projecao, analises, dados] = await Promise.all([eu.certo('listarContas'), eu.certo('listarCartoes'), eu.certo('projecao'), eu.certo('analises'), eu.certo('baixarDados')]);

    // Lançamento por lançamento.
    const gravados = dados['lancamentos'] as Record<string, unknown>[];
    for (const l of livro.linhas) if (l.id === '') l.id = String(gravados.find((g) => g['recorrencia_id'] === l.fixa && g['ocorrencia'] === l.mes)?.['_id'] ?? '');
    const doLivro = livro.linhas.map((l) => [l.id.startsWith('inicial-') ? 'inicial' : l.id, l.tipo, l.entra, l.valor, l.data, l.conta, l.destino, l.cartao, l.titular, l.ref, l.pago]);
    const doApp = gravados.map((g) => [
      g['emprestimo_papel'] === 'inicial' ? 'inicial' : g['_id'], g['tipo'], g['sentido'] === 'entrada', g['valor'], g['data'], g['conta_id'], g['conta_destino_id'], g['cartao_id'], g['cartao_titular_id'], g['fatura_ref'], g['situacao'] === 'pago',
    ]);
    const emOrdem = (x: unknown[][]) => x.map((l) => l.join(' | ')).sort();
    expect(emOrdem(doApp)).toEqual(emOrdem(doLivro));

    // Saldos.
    for (const c of livro.contas) expect(contas.contas.find((x) => x.id === c.id)?.saldo, 'saldo da conta').toBe(livro.saldoDe(c));
    expect(inicio.saldo).toEqual({ total: livro.bruto - livro.guardado, bruto: livro.bruto, guardado: livro.guardado });
    expect(contas.saldo).toEqual(inicio.saldo);

    // O mês, em todas as telas que falam dele.
    const agora = livro.doMes(mes);
    const antes = livro.doMes(somarMeses(mes, -1));
    expect(inicio.gastos).toEqual({ ...agora.gastos, ateHoje: agora.ateODia, mesAnterior: antes.gastos.total, mesAnteriorAteHoje: antes.ateODia });
    expect(inicio.entradas).toEqual(agora.entradas);
    for (const m of analises.evolucao) {
      const { gastos, entradas } = livro.doMes(m.mes);
      expect(m, `evolução de ${m.mes}`).toEqual({ mes: m.mes, gastos: gastos.total, entradas: entradas.total, sobra: entradas.total - gastos.total });
    }
    expect(soma(analises.categorias, (f) => f.total)).toBe(agora.gastos.total);

    // Faturas e limite.
    for (const c of livro.cartoes.filter((x) => x.titular === x.id)) {
      let usado = 0;
      for (const ref of livro.refsDe(c.id)) {
        const { total, pago, compras } = livro.fatura(c.id, ref);
        usado += total < 0 ? total : Math.max(0, total - pago);
        const vista = await eu.certo('verFatura', { parametros: { id: c.id, ref } });
        expect([vista.fatura.total, vista.fatura.pago, vista.fatura.falta, vista.fatura.vencimento, vista.compras.length], `fatura ${ref}`).toEqual([total, pago, Math.max(0, total - pago), noMes(ref, c.vence), compras]);
      }
      expect(cartoes.cartoes.find((x) => x.id === c.id)?.limiteUsado, 'limite usado').toBe(Math.max(0, usado));
    }

    // Quanto posso gastar por dia: dia por dia, do jeito mais bobo.
    const fimDoMes = ultimoDia(mes);
    const ate = maior(somarDias(hoje, 29), fimDoMes);
    const eventos = livro.eventos(ate);
    let menor = Number.POSITIVE_INFINITY;
    for (let d = hoje, n = 1; d <= ate; d = somarDias(d, 1), n += 1) menor = Math.min(menor, Math.floor((livro.bruto - livro.guardado + soma(eventos.filter((e) => e.data <= d), (e) => e.valor)) / n));
    expect(inicio.porDia).toMatchObject({ ate, saldo: livro.bruto - livro.guardado, porDia: Math.max(0, menor) });
    expect(soma(inicio.porDia.eventos, (e) => e.valor)).toBe(soma(eventos, (e) => e.valor));

    // Doze meses para a frente.
    const futuro = livro.eventos(ultimoDia(somarMeses(mes, 11)));
    expect(projecao.meses.map((m) => [m.mes, m.saldoFinal])).toEqual(
      projecao.meses.map((_, i) => {
        const m = somarMeses(mes, i);
        return [m, livro.bruto - livro.guardado + soma(futuro.filter((e) => e.data <= ultimoDia(m)), (e) => e.valor)];
      }),
    );

    // Extrato de cada conta: o saldo do fim do mês passado e o de hoje.
    for (const c of livro.contas) {
      const [passado, atual] = await Promise.all([somarMeses(mes, -1), mes].map((m) => eu.certo('extratoDaConta', { parametros: { id: c.id }, busca: { mes: m } })));
      const noFim = (m: string) => livro.saldoDe(c, ultimoDia(m));
      if (ultimoDia(somarMeses(mes, -1)) >= c.desde) expect(passado?.saldoNoFim, 'extrato do mês passado').toBe(noFim(somarMeses(mes, -1)));
      expect(atual?.saldoNoFim, 'extrato deste mês').toBe(noFim(mes));
    }

    // A lista inteira, de página em página, sem pular nem repetir.
    const vistos: string[] = [];
    let cursor: string | null = null;
    do {
      const pagina: { itens: { id: string }[]; proximoCursor: string | null } = await eu.certo('listarLancamentos', { busca: { limite: 23, ...(cursor ? { cursor } : {}) } });
      vistos.push(...pagina.itens.map((l) => l.id));
      cursor = pagina.proximoCursor;
    } while (cursor);
    expect(vistos.length).toBe(gravados.length);
    expect(new Set(vistos).size).toBe(gravados.length);
  }
}

describe('uso sorteado', () => {
  it.each(Array.from({ length: SORTEIOS }, (_, i) => PRIMEIRO + i))('sorteio %i: as telas batem com o livro feito à parte', async (semente) => {
    const { agora, fuso, hoje } = COMECOS[(semente - 1) % COMECOS.length] ?? COMECOS[0];
    const api = await abrirApi({ agora });
    try {
      const eu = await api.gente('Ana', fuso);
      const porFatura = semente % 2 === 0;
      if (porFatura) await eu.certo('mudarPerfil', { corpo: { mesDoCartao: 'fatura' } });
      const uso = new Uso(api, eu, new Livro(hoje, porFatura), semente);
      try {
        await uso.preparar();
        for (let n = 1; n <= PASSOS; n += 1) {
          await uso.passo();
          if (n % 9 === 0) await uso.conferir();
        }
      } catch (erro) {
        (erro as Error).message += `\n\nO que a pessoa fez (sorteio ${semente}):\n${uso.historia.slice(-25).join('\n')}`;
        throw erro;
      }
      expect(api.log.filter((l) => l.nivel === 'error')).toEqual([]);
    } finally {
      await api.fechar();
    }
  }, 120_000);
});
