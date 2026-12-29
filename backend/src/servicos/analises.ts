import type { Pedaco } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { Analises } from '../contrato/index.ts';
import { type Data, type Mes, diaDaSemana, formatarDiaMes, listaDeMeses, mesDe, nomeDoMes, primeiroDia, somarDias, somarMeses, ultimoDia } from '../dominio/datas.ts';
import { formatarReais, porcentagem } from '../dominio/dinheiro.ts';
import { datasDaFatura } from '../dominio/fatura.ts';
import { comMaiuscula, plural } from '../dominio/texto.ts';
import { cicloDoCartao } from './conversoes.ts';
import { type ContasDoMes, type Panorama, carregarPanorama, contasDoMes, gastoPorMae } from './panorama.ts';

interface GastoDoDia {
  _id: { data: Data; titular: string | null; ref: Mes | null };
  total: number;
}
interface Lugar {
  _id: string;
  nome: string;
  total: number;
  quantidade: number;
}

const GASTO = { $cond: [{ $eq: ['$sentido', 'entrada'] }, { $multiply: ['$valor', -1] }, '$valor'] };

function filtroDosGastos(c: Contexto, de: Mes, ate: Mes) {
  const datas = { $gte: primeiroDia(de), $lte: ultimoDia(ate) };
  return c.pessoa.mes_do_cartao === 'fatura'
    ? { tipo: 'despesa', $or: [{ cartao_titular_id: null, data: datas }, { cartao_titular_id: { $type: 'string' }, fatura_ref: { $gte: de, $lte: ate } }] }
    : { tipo: 'despesa', data: datas };
}

const POR_DIA = (c: Contexto, mes: Mes): Pedaco => ({
  de: 'lancamentos',
  etapas: [{ $match: filtroDosGastos(c, somarMeses(mes, -1), mes) }, { $group: { _id: { data: '$data', titular: '$cartao_titular_id', ref: '$fatura_ref' }, total: { $sum: GASTO } } }],
});
const LUGARES = (c: Contexto, mes: Mes): Pedaco => ({
  de: 'lancamentos',
  etapas: [
    { $match: { ...filtroDosGastos(c, mes, mes), origem: { $ne: 'sistema' } } },
    { $sort: { data: 1 } },
    { $group: { _id: '$estabelecimento', nome: { $last: '$descricao' }, total: { $sum: GASTO }, quantidade: { $sum: 1 } } },
    { $sort: { total: -1 } },
    { $limit: 10 },
  ],
});

const MAIORES_NA_EVOLUCAO = 5;

export async function verAnalises(c: Contexto, mes: Mes = mesDe(c.hoje), quantos = 6): Promise<Analises> {
  const de = somarMeses(mes, 1 - quantos);
  const p = await carregarPanorama<{ porDia: GastoDoDia; lugares: Lugar }>(c, {
    meses: { de, ate: mes },
    extras: { porDia: POR_DIA(c, mes), lugares: LUGARES(c, mes) },
  });
  const meses = listaDeMeses(de, mes);
  const contas = meses.map((m) => contasDoMes(p, c, m));
  // São sempre pelo menos 3 meses: o atual é o último e o anterior vem logo antes.
  const [anterior, doMes] = contas.slice(-2) as [ContasDoMes, ContasDoMes];
  const { porCategoria: _, ...gastos } = doMes.gastos;

  const maes = contas.map((x) => gastoPorMae(p.categorias, x.gastos));
  const maiores = [...(maes.at(-1) ?? [])]
    .filter((x): x is [string, number] => x[0] !== null && x[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAIORES_NA_EVOLUCAO);
  const categorias = fatias(p, doMes, anterior);
  const lugares = p.extras.lugares.filter((l) => l.total > 0).sort((a, b) => b.total - a.total);

  const parcial = {
    hoje: c.hoje,
    mes,
    gastos,
    entradas: doMes.entradas,
    categorias,
    evolucao: contas.map((x, i) => ({ mes: meses[i] ?? mes, gastos: x.gastos.total, entradas: x.entradas.total, sobra: x.entradas.total - x.gastos.total })),
    evolucaoPorCategoria: maiores.map(([categoriaId]) => ({ categoriaId, totais: maes.map((m) => m.get(categoriaId) ?? 0) })),
    acumulado: { atual: acumular(p, c, mes, p.extras.porDia), anterior: acumular(p, c, somarMeses(mes, -1), p.extras.porDia) },
    estabelecimentos: lugares.map((l) => ({ nome: l.nome, chave: l._id, total: l.total, quantidade: l.quantidade })),
    porDiaDaSemana: porSemana(c, mes, p.extras.porDia),
  };
  return { ...parcial, resumo: emPalavras(parcial, p, c, anterior, doMes.gastosAteODia) };
}

function fatias(p: Panorama, doMes: ContasDoMes, anterior: ContasDoMes): Analises['categorias'] {
  const soma = (x: ContasDoMes, id: string | null) => {
    const g = x.gastos.porCategoria.get(id);
    return g ? g.lancado + g.previsto : 0;
  };
  const maeDe = new Map(p.categorias.map((x) => [x._id, x.mae_id]));
  const total = doMes.gastos.total;
  const atual = gastoPorMae(p.categorias, doMes.gastos);
  const antes = gastoPorMae(p.categorias, anterior.gastos);
  return [...atual]
    .filter(([, valor]) => valor !== 0)
    .map(([mae, valor]) => {
      const membros = [...new Set([...doMes.gastos.porCategoria.keys(), ...anterior.gastos.porCategoria.keys()])].filter((id) => id !== null && mae !== null && (id === mae || maeDe.get(id) === mae));
      const filhas = membros
        .map((id) => ({ categoriaId: id, total: soma(doMes, id), porcentagem: porcentagem(soma(doMes, id), valor), mesAnterior: soma(anterior, id) }))
        .filter((f) => f.total !== 0)
        .sort((a, b) => b.total - a.total);
      const soAMae = filhas.every((f) => f.categoriaId === mae);
      return { categoriaId: mae, total: valor, porcentagem: porcentagem(valor, total), mesAnterior: antes.get(mae) ?? 0, filhas: soAMae ? [] : filhas };
    })
    .sort((a, b) => b.total - a.total);
}

/** Dia em que o gasto pesa: o da compra ou, se a pessoa conta pela fatura, o do vencimento. */
function diaDoGasto(p: Panorama, c: Contexto, g: GastoDoDia): Data {
  if (c.pessoa.mes_do_cartao === 'compra' || g._id.titular === null || g._id.ref === null) return g._id.data;
  const cartao = p.cartoes.find((k) => k._id === g._id.titular);
  return cartao ? datasDaFatura(g._id.ref, cicloDoCartao(cartao)).vencimento : g._id.data;
}

function acumular(p: Panorama, c: Contexto, mes: Mes, gastos: readonly GastoDoDia[]): number[] {
  const porDia = new Map<Data, number>();
  for (const g of gastos) {
    const dia = diaDoGasto(p, c, g);
    porDia.set(dia, (porDia.get(dia) ?? 0) + g.total);
  }
  const fim = ultimoDia(mes) < c.hoje ? ultimoDia(mes) : c.hoje;
  const saida: number[] = [];
  let soma = 0;
  for (let dia = primeiroDia(mes); dia <= fim; dia = somarDias(dia, 1)) saida.push((soma += porDia.get(dia) ?? 0));
  return saida;
}

/** Domingo a sábado, só com o que já aconteceu. */
function porSemana(c: Contexto, mes: Mes, gastos: readonly GastoDoDia[]): number[] {
  const semana = [0, 0, 0, 0, 0, 0, 0];
  for (const g of gastos) {
    const competencia = c.pessoa.mes_do_cartao === 'fatura' && g._id.ref !== null ? g._id.ref : mesDe(g._id.data);
    if (competencia !== mes || g._id.data > c.hoje) continue;
    const dia = diaDaSemana(g._id.data);
    semana[dia] = (semana[dia] ?? 0) + g.total;
  }
  return semana;
}

/** O mês contado em frases curtas. Só diz o que os números mostram. */
function emPalavras(a: Omit<Analises, 'resumo'>, p: Panorama, c: Contexto, anterior: ContasDoMes, gastosAteHoje: number): string[] {
  const nome = nomeDoMes(a.mes, mesDe(c.hoje).slice(0, 4) !== a.mes.slice(0, 4));
  if (a.gastos.total === 0 && a.entradas.total === 0) return [`Ainda não há nada anotado em ${nome}.`];
  const nomes = new Map(p.categorias.map((x) => [x._id, x.nome]));
  const categoria = (id: string | null) => (id === null ? 'gastos sem categoria' : (nomes.get(id) ?? 'outra categoria'));
  const frases: string[] = [];

  const partes = a.gastos.aPagar > 0 && a.gastos.pago > 0 ? `: ${formatarReais(a.gastos.pago)} já pagos e ${formatarReais(a.gastos.aPagar)} a pagar` : '';
  frases.push(a.gastos.total > 0 ? `Em ${nome}, seus gastos somam ${formatarReais(a.gastos.total)}${partes}.` : `Em ${nome} não há gastos anotados.`);

  const mesPassado = nomeDoMes(somarMeses(a.mes, -1), false);
  const emAndamento = a.mes === mesDe(c.hoje);
  const base = emAndamento ? anterior.gastosAteODia : anterior.gastos.total;
  const comparar = emAndamento ? gastosAteHoje : a.gastos.total;
  if (base > 0 && comparar > 0) {
    const diferenca = comparar - base;
    const ate = emAndamento ? `Até ${formatarDiaMes(c.hoje)}, foram` : 'Foram';
    if (Math.abs(diferenca) < Math.max(100, base * 0.02)) frases.push(`${emAndamento ? 'Até aqui, está' : 'Ficou'} quase igual a ${mesPassado}.`);
    else frases.push(`${ate} ${formatarReais(Math.abs(diferenca))} a ${diferenca > 0 ? 'mais' : 'menos'} do que ${emAndamento ? `no mesmo período de ${mesPassado}` : `em ${mesPassado}`}.`);
  }

  const [maior] = a.categorias;
  if (maior && maior.total > 0) frases.push(`A maior parte foi com ${categoria(maior.categoriaId)}: ${formatarReais(maior.total)}, ${Math.round(maior.porcentagem)}% do total.`);

  const subiu = a.categorias
    .filter((x) => !emAndamento && x.mesAnterior > 0 && x.total - x.mesAnterior >= 5000 && x.total >= x.mesAnterior * 1.2)
    .sort((x, y) => y.total - y.mesAnterior - (x.total - x.mesAnterior))[0];
  if (subiu) frases.push(`${comMaiuscula(categoria(subiu.categoriaId))} subiu ${formatarReais(subiu.total - subiu.mesAnterior)} em relação a ${mesPassado}.`);

  const [lugar] = a.estabelecimentos;
  if (lugar && lugar.quantidade > 1) frases.push(`O lugar onde você mais gastou foi ${lugar.nome}: ${formatarReais(lugar.total)} em ${plural(lugar.quantidade, 'vez', 'vezes')}.`);

  if (a.entradas.total > 0) {
    const sobra = a.entradas.total - a.gastos.total;
    frases.push(
      sobra >= 0
        ? `Entraram ${formatarReais(a.entradas.total)}${a.entradas.aReceber > 0 ? ' (contando o que ainda vai cair)' : ''}. Sobram ${formatarReais(sobra)}.`
        : `Entraram ${formatarReais(a.entradas.total)}: saíram ${formatarReais(-sobra)} a mais do que entrou.`,
    );
  }
  return frases;
}
