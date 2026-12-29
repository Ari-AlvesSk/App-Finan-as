import type { LancamentoDoc, MovimentoDeReservaDoc } from '../banco/documentos.ts';
import type { Pedaco } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, QuantoPossoGastar, RespostaEnviada, Simulacao } from '../contrato/index.ts';
import {
  type AvaliacaoDaCompra,
  type CenarioDaCompra,
  type CompraSimulada,
  type MovimentoDoCalendario,
  avaliarCompra,
  calcularPorDia,
  comGastoMedio,
  compararMeses,
  horizontePorDia,
  montarCalendario,
  prepararEventos,
  projetarMeses,
  saidasDaCompra,
  serieDeSaldos,
  tabelaPorMes,
} from '../dominio/caixa.ts';
import { mesDaCompetencia } from '../dominio/competencia.ts';
import { type Data, type Mes, formatarDiaMes, mesDe, primeiroDia, somarMeses, somarMesesNaData, ultimoDia } from '../dominio/datas.ts';
import { formatarReais } from '../dominio/dinheiro.ts';
import { datasDaFatura, limiteUsado } from '../dominio/fatura.ts';
import { avaliarLimite, regra503020 } from '../dominio/planejamento.ts';
import { valorPorMes } from '../dominio/recorrencias.ts';
import { efeitoNaConta } from '../dominio/saldo.ts';
import { conflito, invalido, naoEncontrada, naoEncontrado } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { cicloDoCartao } from './conversoes.ts';
import { escolherMelhorCartao } from './cartoes.ts';
import { type ContasDoMes, type Panorama, carregarPanorama, compromissosAte, contasDoMes, gastoDaCategoria, gastoPorMae, titularDoCartao } from './panorama.ts';

// ---------------------------------------------------------------------------
// Quanto posso gastar por dia
// ---------------------------------------------------------------------------

/** Rendas que se repetem e ainda valem, nas contas que somam no saldo ou numa conta só. */
function rendasFixas(p: Panorama, hoje: Data, contaId?: string) {
  const contas = new Set(contaId === undefined ? p.contas.filter((x) => x.incluir_no_saldo).map((x) => x._id) : [contaId]);
  return p.recorrencias.filter((r) => r.tipo === 'receita' && (r.fim === null || r.fim >= hoje) && r.conta_id !== null && contas.has(r.conta_id));
}

export function montarPorDia(p: Panorama, hoje: Data): QuantoPossoGastar {
  const ate = horizontePorDia(hoje);
  const compromissos = compromissosAte(p, hoje, ate);
  const { eventos, rendasAtrasadas } = prepararEventos(compromissos.lista, hoje, ate);
  const conta = calcularPorDia(p.saldo.total, eventos, hoje, ate);
  const motivos: QuantoPossoGastar['motivos'] = [];
  if (!compromissos.temRendaFutura && rendasFixas(p, hoje).length === 0) motivos.push('sem_renda_cadastrada');
  if (rendasAtrasadas.length > 0) motivos.push('renda_atrasada');
  if (compromissos.semValor.length > 0) motivos.push('conta_sem_valor');
  return {
    ...conta,
    saldo: p.saldo.total,
    eventos,
    provisorio: motivos.length > 0,
    motivos,
    rendasAtrasadas: rendasAtrasadas.map((r) => ({ descricao: r.descricao, valor: r.valor, data: r.data, origem: r.origem })),
    contasSemValor: compromissos.semValor,
    gastoMedio: p.gastoMedio,
  };
}

// ---------------------------------------------------------------------------
// Limites e regra 50/30/20
// ---------------------------------------------------------------------------

export const limiteGeral = (p: Pick<Panorama, 'limites'>): number | null => p.limites.find((l) => l.categoria_id === null)?.valor ?? null;

export function usoDosLimites(p: Panorama, doMes: ContasDoMes) {
  const geral = limiteGeral(p);
  // O limite de uma categoria arquivada fica guardado, mas não aparece enquanto ela não voltar.
  const ordem = new Map(p.categorias.filter((x) => !x.arquivada).map((x) => [x._id, x.ordem]));
  return {
    geral: geral === null ? null : avaliarLimite(geral, doMes.gastos.total),
    porCategoria: p.limites
      .flatMap((l) => (l.categoria_id === null || !ordem.has(l.categoria_id) ? [] : [{ categoriaId: l.categoria_id, ...avaliarLimite(l.valor, gastoDaCategoria(p.categorias, doMes.gastos, l.categoria_id)) }]))
      .sort((a, b) => (ordem.get(a.categoriaId) ?? 0) - (ordem.get(b.categoriaId) ?? 0)),
  };
}

const GUARDADO_NO_MES = (mes: Mes): Pedaco => ({
  de: 'movimentos_reserva',
  etapas: [{ $match: { data: { $gte: primeiroDia(mes), $lte: ultimoDia(mes) }, inicial: false } }, { $group: { _id: '$tipo', total: { $sum: '$valor' } } }],
});

export async function planejamento(c: Contexto, mes: Mes = mesDe(c.hoje)): Promise<RespostaEnviada<'planejamento'>> {
  const p = await carregarPanorama<{ guardado: { _id: 'guardar' | 'retirar'; total: number } }>(c, {
    meses: { de: somarMeses(mes, -3), ate: mes },
    extras: { guardado: GUARDADO_NO_MES(mes) },
  });
  const doMes = contasDoMes(p, c, mes);
  const limites = usoDosLimites(p, doMes);

  const atual = gastoPorMae(p.categorias, doMes.gastos);
  const anteriores = [1, 2, 3].map((n) => contasDoMes(p, c, somarMeses(mes, -n)).gastos).filter((g) => g.porCategoria.size > 0);
  const porMes = anteriores.map((g) => gastoPorMae(p.categorias, g));
  const chaves = new Set([...atual.keys(), ...porMes.flatMap((m) => [...m.keys()])]);
  const gastoPorCategoria = [...chaves]
    .map((categoriaId) => ({
      categoriaId,
      total: atual.get(categoriaId) ?? 0,
      mediaTresMeses: porMes.length === 0 ? 0 : Math.round(porMes.reduce((s, m) => s + (m.get(categoriaId) ?? 0), 0) / porMes.length),
    }))
    .sort((a, b) => b.total - a.total || b.mediaTresMeses - a.mediaTresMeses);

  const grupos = { necessidade: 0, desejo: 0, poupanca: 0 };
  const grupoDe = new Map(p.categorias.map((x) => [x._id, x.grupo]));
  for (const [id, { lancado, previsto }] of doMes.gastos.porCategoria) grupos[(id === null ? null : grupoDe.get(id)) ?? 'desejo'] += lancado + previsto;
  const movido = (tipo: string) => p.extras.guardado.find((g) => g._id === tipo)?.total ?? 0;
  const guardadoNoMes = Math.max(0, movido('guardar') - movido('retirar'));
  grupos.poupanca += guardadoNoMes;

  const { porCategoria: _, ...gastos } = doMes.gastos;
  return {
    hoje: c.hoje,
    mes,
    gastos,
    entradas: doMes.entradas,
    limiteGeral: limites.geral,
    limites: limites.porCategoria,
    gastoPorCategoria,
    regra: { renda: doMes.entradas.total, guardadoNoMes, fatias: regra503020(doMes.entradas.total, grupos) },
    porDia: montarPorDia(p, c.hoje),
  };
}

export async function mudarLimites(c: Contexto, pedido: CorpoRecebido<'mudarLimites'>): Promise<void> {
  const ids = pedido.limites.flatMap((l) => l.categoriaId ?? []);
  const categorias = new Map((await c.d.categorias.achar({ _id: { $in: ids } })).map((x) => [x._id, x]));
  for (const id of ids) {
    const categoria = categorias.get(id);
    if (!categoria) throw naoEncontrada('Essa categoria');
    if (categoria.tipo !== 'despesa') throw invalido({ categoriaId: 'Limite só vale para categoria de gastos.' });
  }
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    for (const { categoriaId, valor } of pedido.limites) {
      if (valor === null) await d.limites.apagarUm({ categoria_id: categoriaId });
      else {
        await d.limites.mudar(
          { categoria_id: categoriaId },
          { $set: { valor, atualizado_em: c.agora } },
          { criar: true, aoCriar: { _id: novoId(), criado_em: c.agora } },
        );
      }
    }
  });
}

// ---------------------------------------------------------------------------
// Projeção e calendário
// ---------------------------------------------------------------------------

const MESES_DA_PROJECAO = 12;

export async function projecao(c: Contexto): Promise<RespostaEnviada<'projecao'>> {
  const p = await carregarPanorama(c);
  const ate = ultimoDia(somarMeses(mesDe(c.hoje), MESES_DA_PROJECAO - 1));
  const { eventos } = prepararEventos(compromissosAte(p, c.hoje, ate).lista, c.hoje, ate);
  return { hoje: c.hoje, saldoHoje: p.saldo.total, gastoMedio: p.gastoMedio, meses: projetarMeses(p.saldo.total, eventos, p.gastoMedio.porDia, c.hoje, MESES_DA_PROJECAO) };
}

const NOME_NO_CALENDARIO: Partial<Record<LancamentoDoc['tipo'], MovimentoDoCalendario['tipo']>> = {
  transferencia: 'transferencia',
  ajuste: 'ajuste',
  pagamento_fatura: 'fatura',
  emprestimo: 'emprestimo',
};

export async function calendario(c: Contexto, mes: Mes = mesDe(c.hoje)): Promise<RespostaEnviada<'calendario'>> {
  if (mes > somarMeses(mesDe(c.hoje), 24) || mes < somarMeses(mesDe(c.hoje), -36)) throw invalido({ mes: 'Escolha um mês mais perto de hoje.' });
  const desde = primeiroDia(mes);
  type Realizado = Pick<LancamentoDoc, '_id' | 'tipo' | 'sentido' | 'descricao' | 'valor' | 'data' | 'conta_id' | 'conta_destino_id'>;
  const p = await carregarPanorama<{ realizados: Realizado; reservas: MovimentoDeReservaDoc }>(c, {
    extras: {
      realizados: {
        de: 'lancamentos',
        etapas: [
          { $match: { situacao: 'pago', data: { $gte: desde } } },
          { $project: { tipo: 1, sentido: 1, descricao: 1, valor: 1, data: 1, conta_id: 1, conta_destino_id: 1 } },
        ],
      },
      reservas: { de: 'movimentos_reserva', etapas: [{ $match: { data: { $gte: desde }, inicial: false } }] },
    },
  });
  const contas = new Map(p.contas.filter((x) => x.incluir_no_saldo && !x.arquivada).map((x) => [x._id, x]));
  const realizados: MovimentoDoCalendario[] = [];
  for (const l of p.extras.realizados) {
    let efeito = 0;
    for (const id of [l.conta_id, l.conta_destino_id]) {
      const conta = id === null ? undefined : contas.get(id);
      if (!conta || l.data < conta.saldo_inicial_data) continue;
      efeito += efeitoNaConta({ sentido: l.sentido, valor: l.valor, pago: true, contaId: l.conta_id, contaDestinoId: l.conta_destino_id }, conta._id);
    }
    if (efeito === 0) continue;
    realizados.push({
      data: l.data,
      valor: efeito,
      descricao: l.descricao,
      realizado: true,
      tipo: NOME_NO_CALENDARIO[l.tipo] ?? 'movimento',
      atrasado: false,
      origem: { tipo: 'lancamento', id: l._id, detalhe: null },
    });
  }
  const nomes = new Map(p.reservas.map((r) => [r._id, r]));
  for (const m of p.extras.reservas) {
    const reserva = nomes.get(m.reserva_id);
    if (!reserva || (reserva.conta_id !== null && !contas.has(reserva.conta_id))) continue;
    realizados.push({
      data: m.data,
      valor: m.tipo === 'guardar' ? -m.valor : m.valor,
      descricao: m.tipo === 'guardar' ? `Guardado em ${reserva.nome}` : `Retirado de ${reserva.nome}`,
      realizado: true,
      tipo: 'reserva',
      atrasado: false,
      origem: null,
    });
  }
  const ate = ultimoDia(mes);
  const eventos = ate < c.hoje ? [] : prepararEventos(compromissosAte(p, c.hoje, ate).lista, c.hoje, ate).eventos;
  return { hoje: c.hoje, mes, dias: montarCalendario(mes, c.hoje, p.saldo.total, realizados, eventos) };
}

// ---------------------------------------------------------------------------
// Posso comprar isso?
// ---------------------------------------------------------------------------

const MESES_DA_SIMULACAO = 12;

const somarPorMes = (rendas: Panorama['recorrencias']): number =>
  rendas.reduce((s, r) => s + valorPorMes(r.valor ?? 0, { frequencia: r.frequencia, intervaloMeses: r.intervalo_meses }), 0);

export const rendaPorMes = (p: Panorama, hoje: Data, doMes: ContasDoMes): number => somarPorMes(rendasFixas(p, hoje)) || doMes.entradas.total;

export async function simularCompra(c: Contexto, pedido: CorpoRecebido<'simularCompra'>): Promise<Simulacao> {
  const data = pedido.data ?? c.hoje;
  const ate = somarMesesNaData(c.hoje, MESES_DA_SIMULACAO);
  if (data < c.hoje) throw invalido({ data: 'Essa data já passou. Use hoje ou uma data que ainda vai chegar.' });
  if (data > somarMesesNaData(c.hoje, 6)) throw invalido({ data: 'Dá para simular até 6 meses para a frente.' });
  if (pedido.valor < pedido.parcelas) throw invalido({ valor: 'O valor é pequeno demais para tantas parcelas.' });

  const p = await carregarPanorama(c, { meses: { de: mesDe(c.hoje), ate: mesDe(ate) } });
  const conta = pedido.contaId ? p.contas.find((x) => x._id === pedido.contaId) : undefined;
  if (pedido.contaId && !conta) throw naoEncontrada('Essa conta');
  if (conta?.arquivada) throw conflito(`A conta ${conta.nome} está arquivada.`);
  const titular = pedido.cartaoId ? titularDoCartao(p.cartoes, pedido.cartaoId) : null;
  if (pedido.cartaoId && !titular) throw naoEncontrado('Esse cartão');
  const categoria = pedido.categoriaId ? p.categorias.find((x) => x._id === pedido.categoriaId) : undefined;
  if (pedido.categoriaId && !categoria) throw naoEncontrada('Essa categoria');

  const compromissos = compromissosAte(p, c.hoje, ate);
  const doSaldo = prepararEventos(compromissos.lista, c.hoje, ate).eventos;
  // O vale e outras contas fora do saldo têm dinheiro próprio: a compra ali não mexe no resto.
  const aParte = conta && !conta.incluir_no_saldo ? conta : null;
  const saldo = aParte ? (p.saldos.get(aParte._id) ?? 0) : p.saldo.total;
  const eventos = aParte ? prepararEventos(compromissosAte(p, c.hoje, ate, { conta: aParte._id }).lista, c.hoje, ate).eventos : doSaldo;
  const gastoMedio = aParte ? { ...p.gastoMedio, porDia: 0, provisorio: false } : p.gastoMedio;
  const meses = new Map<Mes, ContasDoMes>();
  const doMes = (mes: Mes) => {
    let m = meses.get(mes);
    if (!m) meses.set(mes, (m = contasDoMes(p, c, mes)));
    return m;
  };
  // Vale o limite da própria categoria; se não tiver, o da principal.
  const comLimite = categoria && [categoria._id, categoria.mae_id].find((id) => p.limites.some((l) => l.categoria_id !== null && l.categoria_id === id));
  const cenario: CenarioDaCompra = {
    hoje: c.hoje,
    ate,
    serieBase: comGastoMedio(serieDeSaldos(saldo, eventos, c.hoje, ate), gastoMedio.porDia),
    rendaMensal: aParte ? somarPorMes(rendasFixas(p, c.hoje, aParte._id)) : rendaPorMes(p, c.hoje, doMes(mesDe(c.hoje))),
    cartao: titular ? { ...cicloDoCartao(titular), limiteDisponivelEm: (dia) => limiteEm(p, titular._id, titular.limite, cicloDoCartao(titular), dia, c.hoje) } : null,
    limiteMensal: limiteGeral(p),
    limiteDaCategoria: comLimite ? (p.limites.find((l) => l.categoria_id === comLimite)?.valor ?? null) : null,
    gastoDoMes: (mes) => ({ geral: doMes(mes).gastos.total, categoria: comLimite ? gastoDaCategoria(p.categorias, doMes(mes).gastos, comLimite) : 0 }),
    competencia: (parcela) => mesDaCompetencia(parcela, c.pessoa.mes_do_cartao),
  };
  const compra: CompraSimulada = { valor: pedido.valor, parcelas: pedido.parcelas, data };
  const avaliacao = avaliarCompra(cenario, compra);
  const saidas = saidasDaCompra(compra, cenario.cartao);
  const [primeira] = saidas;
  const horizonte = horizontePorDia(c.hoje);
  const comCompra = aParte ? doSaldo : [...doSaldo, ...saidas.map((s) => ({ data: s.data, valor: -s.valor }))];
  const comparacao = compararMeses(cenario, compra);
  return {
    hoje: c.hoje,
    compra: { descricao: pedido.descricao ?? null, valor: pedido.valor, parcelas: pedido.parcelas, data, contaId: pedido.contaId ?? null, cartaoId: pedido.cartaoId ?? null },
    veredito: avaliacao.veredito,
    motivos: avaliacao.motivos,
    explicacao: [
      explicar(avaliacao, comparacao.primeiraQueCabe ?? comparacao.primeiraQueCabeApertado, c.hoje),
      ...(aParte ? [`Olhei só o dinheiro da conta ${aParte.nome}, que fica fora do seu saldo.`] : []),
    ].join(' '),
    primeiraParcela: { valor: primeira?.valor ?? pedido.valor, data: primeira?.data ?? data },
    piorDia: avaliacao.piorDia,
    acabaEm: avaliacao.acabaEm,
    porDia: {
      antes: calcularPorDia(p.saldo.total, doSaldo, c.hoje, horizonte).porDia,
      depois: calcularPorDia(p.saldo.total, comCompra, c.hoje, horizonte).porDia,
    },
    meses: tabelaPorMes(cenario, compra),
    comparacao,
    melhorCartao: escolherMelhorCartao(p, compromissos.previstoNasFaturas, c.hoje, pedido.valor),
    gastoMedio,
    provisorio: gastoMedio.provisorio || (!aParte && !compromissos.temRendaFutura && rendasFixas(p, c.hoje).length === 0),
  };
}

/** Limite livre num dia futuro, contando que as faturas que vencem até lá serão pagas. */
function limiteEm(p: Panorama, cartaoId: string, limite: number | null, ciclo: Parameters<typeof datasDaFatura>[1], dia: Data, hoje: Data): number | null {
  if (limite === null) return null;
  const abertas = p.faturas.filter((f) => f.cartaoId === cartaoId && (dia === hoje || datasDaFatura(f.ref, ciclo).vencimento >= dia));
  return limite - limiteUsado(abertas);
}

function explicar(a: AvaliacaoDaCompra, quandoCabe: Data | null, hoje: Data): string {
  const { piorDia, acabaEm } = a;
  const em = (dia: Data) => (dia === hoje ? 'hoje' : `em ${formatarDiaMes(dia, hoje)}`);
  const partes: string[] = [];
  if (a.veredito === 'nao_cabe') {
    if (a.motivos.includes('sem_limite_no_cartao')) partes.push('Falta limite nesse cartão para esta compra.');
    if (acabaEm.semCompra !== null) {
      const antes = acabaEm.comCompra !== null && acabaEm.comCompra < acabaEm.semCompra ? ` Com ela, acabaria ${em(acabaEm.comCompra)}.` : '';
      partes.push(acabaEm.semCompra === hoje ? 'O dinheiro já está no fim hoje, mesmo sem esta compra.' : `No ritmo de agora, o dinheiro acabaria ${em(acabaEm.semCompra)}, mesmo sem esta compra.${antes}`);
    } else if (acabaEm.comCompra !== null) {
      const pior = piorDia.data === acabaEm.comCompra ? '' : ` No pior dia, ${formatarDiaMes(piorDia.data, hoje)}, faltariam ${formatarReais(-piorDia.comCompra)}.`;
      partes.push(pior ? `O dinheiro acabaria ${em(acabaEm.comCompra)}.${pior}` : `Faltariam ${formatarReais(-piorDia.comCompra)} ${em(piorDia.data)}.`);
    }
    if (quandoCabe !== null && quandoCabe > hoje) partes.push(`Se esperar até ${formatarDiaMes(quandoCabe)}, ela cabe.`);
    return partes.join(' ');
  }
  partes.push(`No dia mais apertado (${piorDia.data === hoje ? 'hoje' : formatarDiaMes(piorDia.data, hoje)}), ainda sobram ${formatarReais(piorDia.comCompra)}.`);
  if (a.motivos.includes('passa_do_limite_mensal')) partes.push('Mas passa do limite que você definiu para o mês.');
  else if (a.motivos.includes('passa_do_limite_da_categoria')) partes.push('Mas passa do limite que você definiu para esta categoria.');
  else if (a.veredito === 'apertado') partes.push('É pouca folga para um imprevisto.');
  return partes.join(' ');
}
