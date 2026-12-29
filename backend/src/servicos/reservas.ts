import type { MovimentoDeReservaDoc, ReservaDoc } from '../banco/documentos.ts';
import type { DadosDaPessoa } from '../banco/escopo.ts';
import type { Contexto } from '../contexto.ts';
import type { CorpoRecebido, RespostaEnviada } from '../contrato/index.ts';
import { formatarReais } from '../dominio/dinheiro.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada, naoEncontrado } from '../util/erros.ts';
import { novoId } from '../util/ids.ts';
import { movimentoParaApi, reservaParaApi } from './conversoes.ts';
import { carregarReferencias } from './referencias.ts';

const MAXIMO_DE_RESERVAS = 200;

async function exigirReserva(d: DadosDaPessoa, id: string): Promise<ReservaDoc> {
  const r = await d.reservas.porId(id);
  if (!r) throw naoEncontrada('Essa reserva');
  return r;
}

export async function listarReservas(c: Contexto): Promise<RespostaEnviada<'listarReservas'>> {
  const reservas = await c.d.reservas.achar({}, { sort: { arquivada: 1, criado_em: 1 } });
  return {
    hoje: c.hoje,
    reservas: reservas.map((r) => reservaParaApi(r, c.hoje)),
    totalGuardado: reservas.reduce((s, r) => (r.arquivada ? s : s + r.guardado), 0),
  };
}

export async function criarReserva(c: Contexto, p: CorpoRecebido<'criarReserva'>): Promise<ReservaDoc> {
  if (p.id) {
    const ja = await c.d.reservas.porId(p.id);
    if (ja) return ja;
  }
  if (p.dataDaMeta && !p.meta) throw invalido({ meta: 'Diga quanto quer juntar até essa data.' });
  if (p.dataDaMeta && p.dataDaMeta < c.hoje) throw invalido({ dataDaMeta: 'Escolha uma data que ainda vai chegar.' });
  const { refs } = await carregarReferencias(c.d, c.pessoa);
  if (p.contaId) refs.conta(p.contaId);
  if ((await c.d.reservas.contar({}, MAXIMO_DE_RESERVAS)) >= MAXIMO_DE_RESERVAS) throw conflito(`São no máximo ${MAXIMO_DE_RESERVAS} reservas. Apague alguma que não usa mais.`);
  const id = p.id ?? novoId();
  const doc = {
    _id: id,
    nome: p.nome,
    icone: p.icone,
    cor: p.cor,
    meta: p.meta ?? null,
    data_da_meta: p.dataDaMeta ?? null,
    conta_id: p.contaId ?? null,
    guardado: p.guardado ?? 0,
    arquivada: false,
    criado_em: c.agora,
    atualizado_em: c.agora,
  };
  try {
    return await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      const gravada = await d.reservas.inserir(doc);
      if (p.guardado) {
        await d.movimentos_reserva.inserir({ _id: novoId(), reserva_id: id, tipo: 'guardar', valor: p.guardado, data: c.hoje, observacao: 'Já estava guardado', inicial: true, criado_em: c.agora });
      }
      return gravada;
    });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const ja = await c.d.reservas.porId(id);
    if (!ja) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return ja;
  }
}

export async function verReserva(c: Contexto, id: string): Promise<RespostaEnviada<'verReserva'>> {
  const [reserva, movimentos] = await Promise.all([
    exigirReserva(c.d, id),
    c.d.movimentos_reserva.achar({ reserva_id: id }, { sort: { data: -1, criado_em: -1 }, limit: 500 }),
  ]);
  return { reserva: reservaParaApi(reserva, c.hoje), movimentos: movimentos.map(movimentoParaApi) };
}

export async function mudarReserva(c: Contexto, id: string, m: CorpoRecebido<'mudarReserva'>): Promise<ReservaDoc> {
  const atual = await exigirReserva(c.d, id);
  if (m.contaId && m.contaId !== atual.conta_id) (await carregarReferencias(c.d, c.pessoa)).refs.conta(m.contaId);
  if (m.arquivada === true && atual.guardado > 0) {
    throw conflito(`Ainda há ${formatarReais(atual.guardado)} guardados aqui. Retire antes de arquivar.`);
  }
  const meta = m.meta === undefined ? atual.meta : m.meta;
  const dataDaMeta = m.dataDaMeta === undefined ? atual.data_da_meta : m.dataDaMeta;
  if (dataDaMeta && meta === null) throw invalido({ meta: 'Diga quanto quer juntar até essa data.' });
  const $set: Partial<ReservaDoc> = { atualizado_em: c.agora, meta, data_da_meta: dataDaMeta };
  if (m.nome !== undefined) $set.nome = m.nome;
  if (m.icone !== undefined) $set.icone = m.icone;
  if (m.cor !== undefined) $set.cor = m.cor;
  if (m.contaId !== undefined) $set.conta_id = m.contaId;
  if (m.arquivada !== undefined) $set.arquivada = m.arquivada;
  // Só arquiva vazia, mesmo que outro aparelho guarde dinheiro nela neste instante.
  const nova = await c.d.reservas.mudar({ _id: id, ...(m.arquivada === true ? { guardado: 0 } : {}) }, { $set });
  if (!nova) throw m.arquivada === true ? conflito('Entrou dinheiro nesta reserva agora mesmo. Abra de novo.') : naoEncontrada('Essa reserva');
  return nova;
}

/** Reserva é só uma separação: apagar devolve o que estava guardado para o saldo. */
export async function apagarReserva(c: Contexto, id: string): Promise<void> {
  await c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    if (!(await d.reservas.apagarUm({ _id: id }))) throw naoEncontrada('Essa reserva');
    await d.movimentos_reserva.apagarVarios({ reserva_id: id });
  });
}

/** O valor guardado e o movimento mudam juntos. Nunca dá para retirar mais do que tem. */
export async function moverReserva(
  c: Contexto,
  id: string,
  p: CorpoRecebido<'moverReserva'>,
): Promise<{ reserva: ReservaDoc; movimento: MovimentoDeReservaDoc; repetido: boolean }> {
  const data = p.data ?? c.hoje;
  if (data > c.hoje) throw invalido({ data: 'Use a data de hoje ou uma que já passou.' });
  const idDoMovimento = p.id ?? novoId();
  const mudanca = p.tipo === 'guardar' ? p.valor : -p.valor;
  try {
    return await c.app.banco.transacao(async (t) => {
      const d = t.dados(c.d.usuarioId);
      const ja = await d.movimentos_reserva.porId(idDoMovimento);
      if (ja) return { reserva: await exigirReserva(d, ja.reserva_id), movimento: ja, repetido: true };
      const reserva = await d.reservas.mudar(
        { _id: id, arquivada: false, ...(p.tipo === 'retirar' ? { guardado: { $gte: p.valor } } : {}) },
        { $inc: { guardado: mudanca }, $set: { atualizado_em: c.agora } },
      );
      if (!reserva) throw await porQueNaoDeu(d, id);
      const movimento = await d.movimentos_reserva.inserir({
        _id: idDoMovimento,
        reserva_id: id,
        tipo: p.tipo,
        valor: p.valor,
        data,
        observacao: p.observacao || null,
        inicial: false,
        criado_em: c.agora,
      });
      return { reserva, movimento, repetido: false };
    });
  } catch (erro) {
    if (!ehRepetido(erro)) throw erro;
    const ja = await c.d.movimentos_reserva.porId(idDoMovimento);
    if (!ja) throw conflito('Não consegui salvar. Feche, abra de novo e tente mais uma vez.');
    return { reserva: await exigirReserva(c.d, ja.reserva_id), movimento: ja, repetido: true };
  }
}

async function porQueNaoDeu(d: DadosDaPessoa, id: string): Promise<ErroDaApi> {
  const reserva = await d.reservas.porId(id);
  if (!reserva) return naoEncontrada('Essa reserva');
  if (reserva.arquivada) return conflito('Esta reserva está arquivada. Reative antes.');
  return new ErroDaApi(409, 'saldo_insuficiente', `Só há ${formatarReais(reserva.guardado)} guardados aqui.`, { campos: { valor: `O máximo é ${formatarReais(reserva.guardado)}.` } });
}

export async function apagarMovimento(c: Contexto, id: string, movimentoId: string): Promise<ReservaDoc> {
  return c.app.banco.transacao(async (t) => {
    const d = t.dados(c.d.usuarioId);
    const movimento = await d.movimentos_reserva.acharUm({ _id: movimentoId, reserva_id: id });
    if (!movimento) throw naoEncontrado('Esse movimento');
    const volta = movimento.tipo === 'guardar' ? -movimento.valor : movimento.valor;
    const reserva = await d.reservas.mudar(
      { _id: id, ...(volta < 0 ? { guardado: { $gte: -volta } } : {}) },
      { $inc: { guardado: volta }, $set: { atualizado_em: c.agora } },
    );
    if (!reserva) throw new ErroDaApi(409, 'saldo_insuficiente', 'Esse dinheiro já foi retirado depois. Apague a retirada primeiro.');
    await d.movimentos_reserva.apagarUm({ _id: movimentoId });
    return reserva;
  });
}
