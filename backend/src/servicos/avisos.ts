import type { Contexto } from '../contexto.ts';
import type { Aviso } from '../contrato/index.ts';
import { type EventoDeCaixa, prepararEventos } from '../dominio/caixa.ts';
import { diasEntre, formatarDiaMes, mesDe, nomeDoMes, somarDias, somarMesesNaData } from '../dominio/datas.ts';
import { formatarReais } from '../dominio/dinheiro.ts';
import { cronogramaDoEmprestimo } from '../dominio/emprestimos.ts';
import { MESES_DE_ATRASO } from '../dominio/compromissos.ts';
import { plural } from '../dominio/texto.ts';
import { type Panorama, compromissosAte, contasDoMes } from './panorama.ts';
import { usoDosLimites } from './planejamento.ts';

/** Com quantos dias de antecedência avisar. */
const DIAS_PARA_CONTA = 3;
const DIAS_PARA_FATURA = 5;
const MAXIMO_DE_AVISOS = 40;

const PESO: Record<Aviso['nivel'], number> = { urgente: 0, atencao: 1, info: 2 };

/** Tudo o que merece atenção hoje, do mais urgente para o menos. Texto pronto para a tela. */
export function montarAvisos(p: Panorama, c: Contexto, paraRevisar: number): Aviso[] {
  const { hoje } = c;
  const avisos: Aviso[] = [];
  const novo = (a: Omit<Aviso, 'valor' | 'data'> & Partial<Pick<Aviso, 'valor' | 'data'>>) => avisos.push({ valor: null, data: null, ...a });

  if (p.saldo.total < 0) {
    novo({
      id: 'saldo_negativo',
      tipo: 'saldo_negativo',
      nivel: 'urgente',
      titulo: 'Seu saldo está negativo',
      texto: `Somando as contas, faltam ${formatarReais(-p.saldo.total)}. Se não for isso, ajuste o saldo em Contas.`,
      valor: p.saldo.total,
      origem: { tipo: 'conta', id: null, detalhe: null },
    });
  }

  const ate = somarDias(hoje, Math.max(DIAS_PARA_CONTA, DIAS_PARA_FATURA));
  const compromissos = compromissosAte(p, hoje, ate, 'todas');
  const { eventos, rendasAtrasadas } = prepararEventos(compromissos.lista, hoje, ate);
  const automaticas = new Set(p.recorrencias.filter((r) => r.automatica).map((r) => r._id));
  for (const e of eventos) avisarSobre(e, hoje, automaticas, novo);

  for (const r of rendasAtrasadas) {
    // Renda esquecida há muito tempo já não é novidade.
    if (r.data < somarDias(hoje, -60)) continue;
    novo({
      id: `renda_a_confirmar:${r.origem.id}:${r.origem.detalhe ?? ''}`,
      tipo: 'renda_a_confirmar',
      nivel: 'atencao',
      titulo: `${r.descricao} já caiu?`,
      texto: `Era para entrar ${formatarReais(r.valor)} em ${formatarDiaMes(r.data)}. Confirme para o saldo ficar certo.`,
      valor: r.valor,
      data: r.data,
      origem: r.origem,
    });
  }

  for (const s of compromissos.semValor) {
    novo({
      id: `conta_sem_valor:${s.recorrenciaId}`,
      tipo: 'conta_sem_valor',
      nivel: 'info',
      titulo: `Quanto veio ${s.descricao}?`,
      texto: `Vence em ${formatarDiaMes(s.data)} e ainda está sem valor.`,
      data: s.data,
      origem: { tipo: 'recorrencia', id: s.recorrenciaId, detalhe: null },
    });
  }

  if (paraRevisar > 0) {
    novo({
      id: 'revisar',
      tipo: 'revisar',
      nivel: 'info',
      titulo: `${plural(paraRevisar, 'gasto', 'gastos')} para conferir`,
      texto: 'Vieram do registro automático e algo ficou em dúvida.',
      origem: { tipo: 'revisar', id: null, detalhe: null },
    });
  }

  avisarSobreLimites(p, c, novo);

  for (const e of p.emprestimos) {
    if (e.sentido !== 'emprestei') continue;
    const atrasada = cronogramaDoEmprestimo({ total: e.total, parcelas: e.parcelas, previsao: e.previsao, pago: p.pagoDosEmprestimos.get(e._id) ?? 0 }).find(
      (x) => x.falta > 0 && x.data !== null && x.data < hoje && x.data >= somarMesesNaData(hoje, -MESES_DE_ATRASO),
    );
    if (!atrasada?.data) continue;
    novo({
      id: `emprestimo_vencendo:${e._id}:${atrasada.numero}`,
      tipo: 'emprestimo_vencendo',
      nivel: 'info',
      titulo: `${e.pessoa} ficou de te pagar`,
      texto: `Eram ${formatarReais(atrasada.falta)} em ${formatarDiaMes(atrasada.data, hoje)}. Já recebeu? Anote em Empréstimos.`,
      valor: atrasada.falta,
      data: atrasada.data,
      origem: { tipo: 'emprestimo', id: e._id, detalhe: String(atrasada.numero) },
    });
  }

  return avisos
    .sort((a, b) => PESO[a.nivel] - PESO[b.nivel] || ((a.data ?? '9999') < (b.data ?? '9999') ? -1 : (a.data ?? '9999') > (b.data ?? '9999') ? 1 : 0))
    .slice(0, MAXIMO_DE_AVISOS);
}

type Novo = (a: Omit<Aviso, 'valor' | 'data'> & Partial<Pick<Aviso, 'valor' | 'data'>>) => void;

function avisarSobre(e: EventoDeCaixa, hoje: string, automaticas: ReadonlySet<string>, novo: Novo): void {
  const dias = diasEntre(hoje, e.dataOriginal);
  const quando = dias === 0 ? 'hoje' : dias === 1 ? 'amanhã' : `em ${formatarDiaMes(e.dataOriginal, hoje)}`;
  const valor = Math.abs(e.valor);
  const chave = `${e.origem.id}:${e.origem.detalhe ?? ''}`;
  const base = { valor, data: e.dataOriginal, origem: e.origem };

  if (e.tipo === 'renda') {
    if (dias === 0) {
      novo({ ...base, id: `renda_a_confirmar:${chave}`, tipo: 'renda_a_confirmar', nivel: 'info', titulo: `${e.descricao} cai hoje`, texto: `São ${formatarReais(valor)}. Caiu? Confirme para somar no saldo.` });
    }
    return;
  }
  if (e.tipo === 'fatura') {
    if (e.atrasado) {
      novo({ ...base, id: `fatura_atrasada:${chave}`, tipo: 'fatura_atrasada', nivel: 'urgente', titulo: `${e.descricao} está atrasada`, texto: `Venceu em ${formatarDiaMes(e.dataOriginal, hoje)} e faltam ${formatarReais(valor)}.` });
    } else if (dias <= DIAS_PARA_FATURA) {
      novo({ ...base, id: `fatura_vencendo:${chave}`, tipo: 'fatura_vencendo', nivel: 'atencao', titulo: `${e.descricao} vence ${quando}`, texto: `Faltam ${formatarReais(valor)}.` });
    }
    return;
  }
  if (e.tipo === 'emprestimo') {
    if (e.atrasado) {
      novo({ ...base, id: `emprestimo_vencendo:${chave}`, tipo: 'emprestimo_vencendo', nivel: 'urgente', titulo: `${e.descricao} está atrasado`, texto: `Eram ${formatarReais(valor)} em ${formatarDiaMes(e.dataOriginal, hoje)}.` });
    } else if (dias <= DIAS_PARA_FATURA) {
      novo({ ...base, id: `emprestimo_vencendo:${chave}`, tipo: 'emprestimo_vencendo', nivel: 'atencao', titulo: `${e.descricao} vence ${quando}`, texto: `São ${formatarReais(valor)}.` });
    }
    return;
  }
  if (e.atrasado) {
    novo({ ...base, id: `conta_atrasada:${chave}`, tipo: 'conta_atrasada', nivel: 'urgente', titulo: `${e.descricao} está atrasada`, texto: `Venceu em ${formatarDiaMes(e.dataOriginal, hoje)}: ${formatarReais(valor)}. Já pagou? Confirme.` });
  } else if (dias <= DIAS_PARA_CONTA) {
    const sozinha = e.origem.tipo === 'recorrencia' && automaticas.has(e.origem.id);
    novo({
      ...base,
      id: `conta_vencendo:${chave}`,
      tipo: 'conta_vencendo',
      nivel: sozinha ? 'info' : 'atencao',
      titulo: `${e.descricao} vence ${quando}`,
      texto: `${e.estimado ? 'Cerca de ' : 'São '}${formatarReais(valor)}.${sozinha ? ' É automática: o app anota sozinho no dia.' : ''}`,
    });
  }
}

function avisarSobreLimites(p: Panorama, c: Contexto, novo: Novo): void {
  if (p.limites.length === 0) return;
  const mes = mesDe(c.hoje);
  const uso = usoDosLimites(p, contasDoMes(p, c, mes));
  const nomes = new Map(p.categorias.map((x) => [x._id, x.nome]));
  const avisar = (u: NonNullable<typeof uso.geral>, id: string | null) => {
    if (u.alerta === 'tranquilo') return;
    const oQue = id === null ? `de ${nomeDoMes(mes, false)}` : `de ${nomes.get(id) ?? 'uma categoria'}`;
    const passou = u.resta < 0;
    novo({
      id: `limite:${mes}:${id ?? 'geral'}:${u.alerta}`,
      tipo: u.alerta === 'estourou' ? 'limite_estourado' : 'limite_atencao',
      nivel: 'atencao',
      titulo: u.alerta === 'estourou' ? `O limite ${oQue} acabou` : `O limite ${oQue} está perto do fim`,
      texto: passou ? `Passou ${formatarReais(-u.resta)} do que você planejou.` : u.resta === 0 ? 'Você usou tudo o que planejou.' : `Restam ${formatarReais(u.resta)} de ${formatarReais(u.limite)}.`,
      valor: u.resta,
      origem: { tipo: 'limite', id, detalhe: mes },
    });
  };
  if (uso.geral) avisar(uso.geral, null);
  for (const { categoriaId, ...u } of uso.porCategoria) avisar(u, categoriaId);
}
