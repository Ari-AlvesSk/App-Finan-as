import type { Document } from 'mongodb';
import type { LancamentoDoc } from '../../banco/documentos.ts';
import type { Pedaco } from '../../banco/escopo.ts';
import type { Contexto } from '../../contexto.ts';
import type { Consulta } from '../../dominio/assistente/tipos.ts';
import { prepararEventos } from '../../dominio/caixa.ts';
import { type Data, diasEntre, formatarData, formatarDiaMes, mesDe, nomeDoMes, somarDias, somarMeses, somarMesesNaData } from '../../dominio/datas.ts';
import { formatarReais } from '../../dominio/dinheiro.ts';
import { faltaDoEmprestimo } from '../../dominio/emprestimos.ts';
import { progressoDaReserva } from '../../dominio/reservas.ts';
import { comMaiuscula, plural } from '../../dominio/texto.ts';
import { escolherMelhorCartao, faturasDoCartao } from '../cartoes.ts';
import { filtroDaBusca, filtroDoMes } from '../lancamentos.ts';
import { carregarPanorama, compromissosAte, contasDoMes, gastoDaCategoria, gastoPorMae, titularDoCartao } from '../panorama.ts';
import { limiteGeral, montarPorDia, usoDosLimites } from '../planejamento.ts';
import { listarRecorrencias } from '../recorrencias.ts';

/**
 * Responde perguntas com os números da pessoa. A mesma resposta serve para o motor local e para a
 * inteligência artificial, então as duas nunca dizem valores diferentes dos da tela.
 */
export function responderConsulta(c: Contexto, q: Consulta): Promise<string> {
  switch (q.assunto) {
    case 'gastos':
      return gastos(c, q);
    case 'maiores_gastos':
      return maioresGastos(c, q);
    case 'receitas':
      return entradas(c, q);
    case 'por_dia':
      return porDia(c);
    case 'saldo':
      return saldo(c, q.contaId);
    case 'fatura':
      return faturas(c, q.cartaoIds);
    case 'a_pagar':
      return aPagar(c);
    case 'limites':
      return limites(c);
    case 'melhor_cartao':
      return melhorCartao(c, q.valor);
    case 'reservas':
      return reservas(c, q.reservaId);
    case 'emprestimos':
      return emprestimos(c, q.emprestimoId);
    case 'assinaturas':
      return fixas(c, true);
    case 'fixas':
      return fixas(c, false);
  }
}

const reais = formatarReais;
const lista = (linhas: readonly string[]): string => linhas.join('\n');
const quandoFoi = (data: Data, hoje: Data): string => (data === hoje ? 'hoje' : `em ${formatarDiaMes(data, hoje)}`);
const GASTO: Document = { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] };

type Periodo = Extract<Consulta, { assunto: 'gastos' }>['periodo'];
const filtroDoPeriodo = (c: Contexto, p: Periodo): Document => (p.mes ? filtroDoMes(c, p.mes) : { data: { $gte: p.de, $lte: p.ate } });

type Linha = Pick<LancamentoDoc, 'descricao' | 'valor' | 'data'>;
const maiores = (filtro: Document[], quantos: number): Pedaco => ({
  de: 'lancamentos',
  etapas: [{ $match: { $and: [...filtro, { sentido: 'saida' }] } }, { $sort: { valor: -1, data: -1 } }, { $limit: quantos }, { $project: { _id: 0, descricao: 1, valor: 1, data: 1 } }],
});
const porValor = (a: Linha, b: Linha) => b.valor - a.valor || (a.data < b.data ? 1 : -1);
const escreverLinha = (hoje: Data) => (l: Linha): string => `${formatarDiaMes(l.data, hoje)} ${l.descricao}: ${reais(l.valor)}`;

async function gastos(c: Contexto, q: Extract<Consulta, { assunto: 'gastos' }>): Promise<string> {
  const { periodo } = q;
  const Quando = comMaiuscula(periodo.rotulo);
  const semFiltro = q.categoriaId === null && q.termo === null && q.contaIds.length === 0 && q.cartaoIds.length === 0;
  const categorias = q.categoriaId === null ? null : [q.categoriaId, ...(await c.d.categorias.achar({ mae_id: q.categoriaId }, { projection: { _id: 1 } })).map((x) => x._id)];
  const filtro: Document[] = [
    filtroDoPeriodo(c, periodo),
    { tipo: 'despesa' },
    ...(categorias ? [{ categoria_id: { $in: categorias } }] : []),
    ...(q.termo ? [filtroDaBusca(q.termo)] : []),
    ...(q.contaIds.length > 0 || q.cartaoIds.length > 0
      ? [{ $or: [{ conta_id: { $in: q.contaIds } }, { cartao_id: { $in: q.cartaoIds } }, { cartao_titular_id: { $in: q.cartaoIds } }] }]
      : []),
  ];
  const p = await carregarPanorama<{ soma: { total: number; quantidade: number }; maiores: Linha }>(c, {
    ...(periodo.mes ? { meses: { de: somarMeses(periodo.mes, -1), ate: periodo.mes } } : {}),
    extras: {
      soma: { de: 'lancamentos', etapas: [{ $match: { $and: filtro } }, { $group: { _id: null, total: { $sum: GASTO }, quantidade: { $sum: 1 } } }] },
      maiores: maiores(filtro, 3),
    },
  });
  const { total, quantidade } = p.extras.soma[0] ?? { total: 0, quantidade: 0 };

  if (semFiltro && periodo.mes) {
    const doMes = contasDoMes(p, c, periodo.mes);
    const { gastos: g } = doMes;
    if (g.total === 0 && quantidade === 0) return `Não há gasto anotado ${periodo.rotulo}.`;
    const partes = [`${Quando}, seus gastos somam ${reais(g.total)}: ${reais(g.pago)} já pagos e ${reais(g.aPagar)} a pagar.`];
    if (g.previsto > 0) partes.push(`Nesse "a pagar" entram ${reais(g.previsto)} de contas fixas que ainda não foram confirmadas.`);
    if (periodo.mes === mesDe(c.hoje)) {
      const antes = contasDoMes(p, c, somarMeses(periodo.mes, -1)).gastosAteODia;
      if (antes > 0) partes.push(`Até hoje você anotou ${reais(doMes.gastosAteODia)}. No mesmo ponto de ${nomeDoMes(somarMeses(periodo.mes, -1), false)}, eram ${reais(antes)}.`);
    }
    const limite = limiteGeral(p);
    if (limite !== null) partes.push(sobreOLimite('Seu limite do mês', limite, g.total));
    return partes.join(' ');
  }

  const categoria = q.categoriaId === null ? undefined : p.categorias.find((x) => x._id === q.categoriaId);
  const comQue = [
    ...(categoria ? [`em ${categoria.nome}`] : []),
    ...(q.termo ? [`com "${q.termo}"`] : []),
    ...q.cartaoIds.flatMap((id) => p.cartoes.find((k) => k._id === id)?.nome ?? []).map((nome) => `no cartão ${nome}`),
    ...q.contaIds.flatMap((id) => p.contas.find((x) => x._id === id)?.nome ?? []).map((nome) => `na conta ${nome}`),
  ];
  const sobre = comQue.length === 0 ? '' : ` ${comQue.join(' ou ')}`;
  const previsto = periodo.mes && categoria && comQue.length === 1 ? gastoDaCategoria(p.categorias, contasDoMes(p, c, periodo.mes).gastos, categoria._id) - total : 0;
  if (quantidade === 0 && previsto <= 0) return `Não achei gasto${sobre} ${periodo.rotulo}.`;

  const partes = [`${Quando}, você gastou ${reais(total)}${sobre}, em ${plural(quantidade, 'lançamento', 'lançamentos')}.`];
  if (previsto > 0) partes.push(`Ainda vêm ${reais(previsto)} de contas fixas.`);
  const limite = categoria && periodo.mes && comQue.length === 1 ? p.limites.find((l) => l.categoria_id === categoria._id)?.valor : undefined;
  if (limite !== undefined) partes.push(sobreOLimite('O limite dessa categoria', limite, total + previsto));
  const linhas = p.extras.maiores.sort(porValor);
  return linhas.length > 1 ? lista([partes.join(' '), 'Os maiores:', ...linhas.map(escreverLinha(c.hoje))]) : partes.join(' ');
}

const sobreOLimite = (nome: string, limite: number, gasto: number): string =>
  gasto > limite ? `${nome} é ${reais(limite)} e já passou em ${reais(gasto - limite)}.` : `${nome} é ${reais(limite)}: ainda cabem ${reais(limite - gasto)}.`;

async function maioresGastos(c: Contexto, { periodo }: { periodo: Periodo }): Promise<string> {
  const filtro = [filtroDoPeriodo(c, periodo), { tipo: 'despesa' }];
  const p = await carregarPanorama<{ somas: { _id: string | null; total: number }; maiores: Linha }>(c, {
    ...(periodo.mes ? { meses: { de: periodo.mes, ate: periodo.mes } } : {}),
    extras: {
      somas: { de: 'lancamentos', etapas: [{ $match: { $and: filtro } }, { $group: { _id: '$categoria_id', total: { $sum: GASTO } } }] },
      maiores: maiores(filtro, 1),
    },
  });
  let porCategoria: Map<string | null, number>;
  if (periodo.mes) porCategoria = gastoPorMae(p.categorias, contasDoMes(p, c, periodo.mes).gastos);
  else {
    const mae = new Map(p.categorias.map((x) => [x._id, x.mae_id ?? x._id]));
    porCategoria = new Map();
    for (const s of p.extras.somas) {
      const chave = s._id === null ? null : (mae.get(s._id) ?? null);
      porCategoria.set(chave, (porCategoria.get(chave) ?? 0) + s.total);
    }
  }
  const total = [...porCategoria.values()].reduce((s, v) => s + v, 0);
  const primeiras = [...porCategoria].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  if (primeiras.length === 0) return `Não há gasto anotado ${periodo.rotulo}.`;
  const nome = (id: string | null) => p.categorias.find((x) => x._id === id)?.nome ?? 'Sem categoria';
  const [maior] = p.extras.maiores;
  return lista([
    `${comMaiuscula(periodo.rotulo)}, para onde foi mais dinheiro:`,
    ...primeiras.map(([id, v], i) => `${i + 1}. ${nome(id)}: ${reais(v)} (${Math.round((v / total) * 100)}%)`),
    ...(maior ? [`O maior gasto foi ${maior.descricao}, de ${reais(maior.valor)}, ${quandoFoi(maior.data, c.hoje)}.`] : []),
  ]);
}

async function entradas(c: Contexto, { periodo }: { periodo: Periodo }): Promise<string> {
  const Quando = comMaiuscula(periodo.rotulo);
  if (periodo.mes) {
    const p = await carregarPanorama(c, { meses: { de: periodo.mes, ate: periodo.mes } });
    const { entradas: e } = contasDoMes(p, c, periodo.mes);
    if (e.total === 0) return `Não há entrada anotada ${periodo.rotulo}.`;
    return e.aReceber > 0
      ? `${Quando}, suas entradas somam ${reais(e.total)}: ${reais(e.recebido)} já recebidos e ${reais(e.aReceber)} a receber.`
      : `${Quando}, você recebeu ${reais(e.recebido)}.`;
  }
  const { soma } = await c.d.juntar<{ soma: { total: number; quantidade: number } }>({
    soma: { de: 'lancamentos', etapas: [{ $match: { tipo: 'receita', ...filtroDoPeriodo(c, periodo) } }, { $group: { _id: null, total: { $sum: '$valor' }, quantidade: { $sum: 1 } } }] },
  });
  const [s] = soma;
  return s ? `${Quando}, você recebeu ${reais(s.total)}, em ${plural(s.quantidade, 'entrada', 'entradas')}.` : `Não há entrada anotada ${periodo.rotulo}.`;
}

async function porDia(c: Contexto): Promise<string> {
  const p = await carregarPanorama(c);
  const q = montarPorDia(p, c.hoje);
  const partes =
    q.falta > 0
      ? [`Hoje não sobra para o dia a dia: faltam ${reais(q.falta)} para fechar as contas até ${formatarDiaMes(q.diaMaisApertado.data)}.`]
      : [`Você pode gastar até ${reais(q.porDia)} por dia. O dia mais apertado é ${quandoFoi(q.diaMaisApertado.data, c.hoje).replace(/^em /, '')}, já contando o que tem para pagar.`];
  if (q.gastoMedio.porDia > 0) partes.push(`Nos últimos ${plural(q.gastoMedio.dias, 'dia', 'dias')}, seu dia a dia ficou em ${reais(q.gastoMedio.porDia)} por dia, em média.`);
  if (q.motivos.includes('sem_renda_cadastrada')) partes.push('É uma conta provisória: cadastre sua renda em Contas fixas para ela ficar certa.');
  else if (q.motivos.includes('renda_atrasada')) partes.push('Há uma entrada atrasada que não entrou nessa conta. Confirme quando cair.');
  else if (q.motivos.includes('conta_sem_valor')) partes.push('Há conta fixa sem valor, então pode sobrar menos.');
  return partes.join(' ');
}

async function saldo(c: Contexto, contaId: string | null): Promise<string> {
  const p = await carregarPanorama(c);
  const guardadoEm = (id: string) => p.reservas.filter((r) => !r.arquivada && r.conta_id === id).reduce((s, r) => s + r.guardado, 0);
  const uma = contaId === null ? undefined : p.contas.find((x) => x._id === contaId);
  if (uma) {
    const guardado = guardadoEm(uma._id);
    return `Na conta ${uma.nome} há ${reais(p.saldos.get(uma._id) ?? 0)}.${guardado > 0 ? ` Desse valor, ${reais(guardado)} estão guardados em reservas.` : ''}`;
  }
  const ativas = p.contas.filter((x) => !x.arquivada);
  if (ativas.length === 0) return 'Você ainda não tem conta ativa. Crie uma em Contas.';
  const partes = [`Seu saldo livre é ${reais(p.saldo.total)}.`];
  if (p.saldo.guardado > 0) partes.push(`Fora isso, ${reais(p.saldo.guardado)} estão guardados em reservas.`);
  return ativas.length === 1 && p.saldo.guardado === 0
    ? partes.join(' ')
    : lista([partes.join(' '), ...ativas.map((x) => `${x.nome}: ${reais(p.saldos.get(x._id) ?? 0)}${x.incluir_no_saldo ? '' : ' (fora do total)'}`)]);
}

async function faturas(c: Contexto, cartaoIds: readonly string[]): Promise<string> {
  const p = await carregarPanorama(c);
  const pedidos = new Set(cartaoIds.flatMap((id) => titularDoCartao(p.cartoes, id)?._id ?? []));
  const cartoes = p.cartoes.filter((k) => k.titular_id === null && (pedidos.size > 0 ? pedidos.has(k._id) : !k.arquivado));
  if (cartoes.length === 0) return 'Você ainda não tem cartão cadastrado. Crie em Cartões.';
  const previsto = compromissosAte(p, c.hoje, somarMesesNaData(c.hoje, 2)).previstoNasFaturas;
  return lista(
    cartoes.slice(0, 8).map((k) => {
      const f = faturasDoCartao(p, k, previsto, c.hoje);
      const { atual } = f;
      const partes = [`${k.nome}: a fatura de ${nomeDoMes(atual.ref, false)} está em ${reais(atual.total)}, fecha ${formatarDiaMes(atual.fechamento)} e vence ${formatarDiaMes(atual.vencimento)}.`];
      if (atual.pago > 0) partes.push(`Já foram pagos ${reais(atual.pago)}.`);
      if (atual.previsto > 0) partes.push(`Ainda entram ${reais(atual.previsto)} de contas fixas.`);
      for (const a of f.emAberto) {
        partes.push(
          a.atrasada
            ? `A de ${nomeDoMes(a.ref, false)} venceu em ${formatarDiaMes(a.vencimento)} e faltam ${reais(a.falta)}.`
            : `A de ${nomeDoMes(a.ref, false)} já fechou: faltam ${reais(a.falta)}, vence ${formatarDiaMes(a.vencimento)}.`,
        );
      }
      if (f.disponivel !== null) partes.push(f.disponivel >= 0 ? `Limite livre: ${reais(f.disponivel)}.` : `O limite passou em ${reais(-f.disponivel)}.`);
      return partes.join(' ');
    }),
  );
}

const DIAS_A_PAGAR = 30;
const MAXIMO_DE_LINHAS = 10;

async function aPagar(c: Contexto): Promise<string> {
  const p = await carregarPanorama(c);
  const ate = somarDias(c.hoje, DIAS_A_PAGAR);
  const compromissos = compromissosAte(p, c.hoje, ate, 'todas');
  const saidas = prepararEventos(compromissos.lista, c.hoje, ate).eventos.filter((e) => e.valor < 0);
  const semValor = compromissos.semValor.map((s) => s.descricao);
  const avisoSemValor = semValor.length > 0 ? [`Sem valor definido: ${semValor.slice(0, 5).join(', ')}.`] : [];
  if (saidas.length === 0) return lista([`Nada para pagar até ${formatarDiaMes(ate)}.`, ...avisoSemValor]);
  const total = saidas.reduce((s, e) => s - e.valor, 0);
  const atrasados = saidas.filter((e) => e.atrasado).reduce((s, e) => s - e.valor, 0);
  const resto = saidas.slice(MAXIMO_DE_LINHAS);
  return lista([
    `Até ${formatarDiaMes(ate)} você tem ${reais(total)} para pagar${atrasados > 0 ? `, e ${reais(atrasados)} disso está atrasado` : ''}:`,
    ...saidas.slice(0, MAXIMO_DE_LINHAS).map((e) => `${formatarDiaMes(e.dataOriginal)} ${e.descricao}: ${reais(-e.valor)}${e.atrasado ? ' (atrasada)' : e.estimado ? ' (estimado)' : ''}`),
    ...(resto.length > 0 ? [`E mais ${resto.length}, que somam ${reais(resto.reduce((s, e) => s - e.valor, 0))}.`] : []),
    ...avisoSemValor,
  ]);
}

async function limites(c: Contexto): Promise<string> {
  const mes = mesDe(c.hoje);
  const p = await carregarPanorama(c, { meses: { de: mes, ate: mes } });
  const uso = usoDosLimites(p, contasDoMes(p, c, mes));
  if (!uso.geral && uso.porCategoria.length === 0) return 'Você ainda não definiu limites. Dá para criar em Planejamento.';
  const nome = (id: string) => p.categorias.find((x) => x._id === id)?.nome ?? 'Categoria';
  const linha = (rotulo: string, u: NonNullable<typeof uso.geral>) =>
    `${rotulo}: ${reais(u.gasto)} de ${reais(u.limite)}${u.resta >= 0 ? `, restam ${reais(u.resta)}` : `, passou ${reais(-u.resta)}`}.`;
  return lista([
    ...(uso.geral ? [linha('Limite do mês', uso.geral)] : []),
    // Quem está mais perto de estourar aparece primeiro.
    ...[...uso.porCategoria].sort((a, b) => b.porcentagem - a.porcentagem).slice(0, 12).map((u) => linha(nome(u.categoriaId), u)),
  ]);
}

async function melhorCartao(c: Contexto, valor: number | null): Promise<string> {
  const p = await carregarPanorama(c);
  const titulares = p.cartoes.filter((k) => !k.arquivado && k.titular_id === null);
  if (titulares.length === 0) return 'Você ainda não tem cartão cadastrado. Crie em Cartões.';
  const previsto = compromissosAte(p, c.hoje, somarMesesNaData(c.hoje, 2)).previstoNasFaturas;
  const melhor = escolherMelhorCartao(p, previsto, c.hoje, valor ?? 0);
  if (!melhor) return valor === null ? 'Nenhum cartão está com limite livre hoje.' : `Nenhum cartão tem limite livre para ${reais(valor)} hoje.`;
  const cartao = p.cartoes.find((k) => k._id === melhor.cartaoId);
  return `Comprando hoje${valor === null ? '' : ` ${reais(valor)}`}, o melhor é o cartão ${cartao?.nome ?? ''}: a compra só é paga em ${formatarDiaMes(melhor.vencimento)}, daqui a ${plural(melhor.diasAtePagar, 'dia', 'dias')}.`;
}

async function reservas(c: Contexto, id: string | null): Promise<string> {
  const todas = (await c.d.reservas.achar({ arquivada: false })).sort((a, b) => a.criado_em.getTime() - b.criado_em.getTime());
  if (todas.length === 0) return 'Você ainda não tem reserva. Dá para criar em Reservas.';
  const linha = (r: (typeof todas)[number]): string => {
    const { porcentagem, guardarPorMes, concluida } = progressoDaReserva({ guardado: r.guardado, meta: r.meta, dataDaMeta: r.data_da_meta }, c.hoje);
    if (r.meta === null) return `${r.nome}: ${reais(r.guardado)}.`;
    const ritmo = concluida ? ' Meta batida.' : guardarPorMes !== null && r.data_da_meta !== null ? ` Para chegar lá até ${formatarData(r.data_da_meta)}, seriam ${reais(guardarPorMes)} por mês.` : '';
    return `${r.nome}: ${reais(r.guardado)} de ${reais(r.meta)} (${Math.floor(porcentagem ?? 0)}%).${ritmo}`;
  };
  const uma = todas.find((r) => r._id === id);
  if (uma) return linha(uma);
  if (todas.length === 1 && todas[0]) return linha(todas[0]);
  return lista([`Você tem ${reais(todas.reduce((s, r) => s + r.guardado, 0))} guardados:`, ...todas.map(linha)]);
}

async function emprestimos(c: Contexto, id: string | null): Promise<string> {
  const p = await carregarPanorama(c);
  const abertos = p.emprestimos
    .map((e) => ({ ...e, falta: faltaDoEmprestimo({ total: e.total, pago: p.pagoDosEmprestimos.get(e._id) ?? 0 }) }))
    .filter((e) => e.falta > 0 && (id === null || e._id === id));
  if (abertos.length === 0) return id === null ? 'Não há empréstimo em aberto. Ninguém te deve e você não deve a ninguém.' : 'Esse empréstimo já está quitado.';
  const grupo = (sentido: 'peguei' | 'emprestei', titulo: (total: string) => string) => {
    const doGrupo = abertos.filter((e) => e.sentido === sentido).sort((a, b) => b.falta - a.falta);
    if (doGrupo.length === 0) return [];
    return [titulo(reais(doGrupo.reduce((s, e) => s + e.falta, 0))), ...doGrupo.slice(0, 10).map((e) => `${e.pessoa}: ${reais(e.falta)}${e.falta < e.total ? ` de ${reais(e.total)}` : ''}`)];
  };
  return lista([...grupo('emprestei', (t) => `Te devem ${t}:`), ...grupo('peguei', (t) => `Você deve ${t}:`)]);
}

async function fixas(c: Contexto, soAssinaturas: boolean): Promise<string> {
  const { recorrencias, totais } = await listarRecorrencias(c);
  const itens = recorrencias.filter((r) => !r.encerrada && r.tipo === 'despesa' && (!soAssinaturas || r.assinatura)).sort((a, b) => b.porMes - a.porMes);
  if (itens.length === 0) return soAssinaturas ? 'Não há assinatura cadastrada. Me diga assim: netflix 44,90 todo mês no cartão.' : 'Não há conta fixa cadastrada. Me diga assim: aluguel 1200 todo dia 10.';
  const total = soAssinaturas ? totais.assinaturas : totais.despesas;
  const proxima = (r: (typeof itens)[number]) => {
    if (!r.proxima) return '';
    const dias = diasEntre(c.hoje, r.proxima.data);
    return dias < 0 ? `, atrasada desde ${formatarDiaMes(r.proxima.data)}` : dias === 0 ? ', vence hoje' : `, próxima em ${formatarDiaMes(r.proxima.data, c.hoje)}`;
  };
  return lista([
    `Suas ${soAssinaturas ? 'assinaturas' : 'contas fixas'} somam ${reais(total.porMes)} por mês, ou ${reais(total.porAno)} por ano:`,
    ...itens.slice(0, 15).map((r) => `${r.descricao}: ${r.valor === null ? 'valor muda' : reais(r.valor)}${proxima(r)}`),
    ...(itens.length > 15 ? [`E mais ${itens.length - 15}.`] : []),
  ]);
}
