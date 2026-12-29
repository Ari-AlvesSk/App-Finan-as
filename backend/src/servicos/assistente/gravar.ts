import type * as z from 'zod';
import type { MensagemDoc, PropostaGuardada } from '../../banco/documentos.ts';
import type { Contexto } from '../../contexto.ts';
import {
  type CorpoRecebido,
  type DadosDaProposta,
  novaRecorrencia,
  novaTransferencia,
  novoEmprestimo,
  novoLancamento,
  novoMovimentoDeReserva,
  novoPagamentoDeEmprestimo,
  pagamentoDeFatura,
} from '../../contrato/index.ts';
import { conflito, invalido, naoEncontrado } from '../../util/erros.ts';
import { idDerivado } from '../../util/ids.ts';
import { pagarFatura } from '../cartoes.ts';
import { transferir } from '../contas.ts';
import { criarEmprestimo, pagarEmprestimo } from '../emprestimos.ts';
import { apagarLancamentos, criarLancamento } from '../lancamentos.ts';
import { aprenderValor, criarRecorrencia } from '../recorrencias.ts';
import { moverReserva } from '../reservas.ts';
import { abrirMesa } from './mesa.ts';
import { contaQuePaga, faltaNasFaturas, faturaParaPagar, tituloDaProposta } from './propostas.ts';

/**
 * Grava o que a pessoa confirmou, pelos mesmos caminhos das telas: as mesmas regras, os mesmos
 * erros. O id do que é criado sai do id da proposta, então confirmar duas vezes não duplica.
 */
export async function gravarProposta(c: Contexto, mensagem: MensagemDoc, proposta: PropostaGuardada, editados: DadosDaProposta | null): Promise<{ proposta: PropostaGuardada; mensagem: MensagemDoc }> {
  const dados = editados ?? proposta.dados;
  if (dados.tipo !== proposta.dados.tipo) throw invalido({ dados: 'Esta sugestão mudou de tipo. Descarte e escreva de novo.' });
  // "Foi no cartão ou na conta?" ainda sem resposta.
  if (proposta.pendencia && !escolheu(dados)) throw invalido({ dados: proposta.pendencia.pergunta });

  const resultadoId = await gravar(c, idDerivado('proposta', c.d.usuarioId, proposta.id), dados, proposta.dados);
  const titulo = editados ? tituloDaProposta(dados, await abrirMesa(c, { semConversa: true })) : proposta.titulo;
  const pronta: PropostaGuardada = { ...proposta, estado: 'confirmada', dados, titulo, pendencia: null, resultadoId };
  const atualizada = await c.d.mensagens.mudar(
    { _id: mensagem._id, propostas: { $elemMatch: { id: proposta.id, estado: { $ne: 'confirmada' } } } },
    { $set: { 'propostas.$': pronta } },
  );
  if (atualizada) return { proposta: pronta, mensagem: atualizada };
  // Outro pedido confirmou primeiro, ou a conversa foi apagada: o que valeu já está gravado.
  const atual = await c.d.mensagens.porId(mensagem._id);
  const outra = atual?.propostas.find((p) => p.id === proposta.id);
  if (atual && outra) return { proposta: outra, mensagem: atual };
  return { proposta: pronta, mensagem: { ...mensagem, propostas: mensagem.propostas.map((p) => (p.id === proposta.id ? pronta : p)) } };
}

function escolheu(d: DadosDaProposta): boolean {
  switch (d.tipo) {
    case 'lancamento':
    case 'recorrencia':
      return d.contaId !== null || d.cartaoId !== null;
    case 'transferencia':
      return d.deContaId !== null && d.paraContaId !== null;
    case 'pagamento_fatura':
      return d.cartaoId !== null && d.contaId !== null;
    case 'reserva':
      return d.reservaId !== null;
    case 'emprestimo':
    case 'pagamento_emprestimo':
      return d.contaId !== null;
    case 'apagar':
      return true;
  }
}

/** Passa pelo mesmo esquema da rota: os dados podem ter sido editados pela pessoa. */
function conferir<T>(esquema: z.ZodType<T>, valor: Record<string, unknown>): T {
  const lido = esquema.safeParse(valor);
  if (lido.success) return lido.data;
  const campos: Record<string, string> = {};
  for (const p of lido.error.issues) campos[`dados.${p.path.join('.')}`] ??= p.message;
  throw invalido(campos);
}

async function gravar(c: Contexto, id: string, d: DadosDaProposta, original: DadosDaProposta): Promise<string | null> {
  switch (d.tipo) {
    case 'lancamento': {
      const { tipo: _, natureza, contaFixa, ...resto } = d;
      const pedido = conferir<CorpoRecebido<'criarLancamento'>>(novoLancamento, {
        id,
        tipo: natureza,
        ...resto,
        recorrencia: contaFixa ? { id: contaFixa.id, ocorrencia: contaFixa.ocorrencia } : null,
      });
      // Só ensina quando foi a pessoa que trocou a categoria, não quando foi palpite do app.
      const corrigiu = original.tipo === 'lancamento' && original.categoriaId !== d.categoriaId;
      const { docs, repetido } = await criarLancamento(c, pedido, { origem: 'assistente', aprenderCategoria: corrigiu });
      if (contaFixa && !repetido) {
        const rec = await c.d.recorrencias.porId(contaFixa.id);
        if (rec) await aprenderValor(c, rec, d.valor);
      }
      return docs[0]?._id ?? null;
    }
    case 'transferencia': {
      if (d.deContaId === null) throw invalido({ 'dados.deContaId': 'Escolha de qual conta saiu.' });
      if (d.paraContaId === null) throw invalido({ 'dados.paraContaId': 'Escolha para qual conta foi.' });
      const pedido = conferir<CorpoRecebido<'transferir'>>(novaTransferencia, { id, deContaId: d.deContaId, paraContaId: d.paraContaId, valor: d.valor, data: d.data });
      return (await transferir(c, pedido, 'assistente')).doc._id;
    }
    case 'recorrencia': {
      const { tipo: _, natureza, ...resto } = d;
      return (await criarRecorrencia(c, conferir<CorpoRecebido<'criarRecorrencia'>>(novaRecorrencia, { id, tipo: natureza, ...resto }))).id;
    }
    case 'pagamento_fatura': {
      if (d.cartaoId === null) throw invalido({ 'dados.cartaoId': 'Escolha o cartão da fatura.' });
      const ja = await c.d.lancamentos.porId(id);
      if (ja) return ja._id;
      const mesa = await abrirMesa(c, { semConversa: true });
      const ref = d.faturaRef ?? faturaParaPagar(mesa, d.cartaoId, await faltaNasFaturas(c), c.hoje)?.ref;
      if (!ref) throw conflito('Não há fatura em aberto nesse cartão.');
      const contaId = d.contaId ?? contaQuePaga(mesa, d.cartaoId) ?? mesa.refs.contaPadrao()._id;
      const pedido = conferir<CorpoRecebido<'pagarFatura'>>(pagamentoDeFatura, { id, contaId, data: d.data, ...(d.valor === null ? {} : { valor: d.valor }) });
      return (await pagarFatura(c, d.cartaoId, ref, pedido, 'assistente')).doc._id;
    }
    case 'reserva': {
      if (d.reservaId === null) throw invalido({ 'dados.reservaId': 'Escolha a reserva.' });
      const pedido = conferir<CorpoRecebido<'moverReserva'>>(novoMovimentoDeReserva, { id, tipo: d.movimento, valor: d.valor, data: d.data });
      return (await moverReserva(c, d.reservaId, pedido)).movimento._id;
    }
    case 'emprestimo': {
      const { tipo: _, ...resto } = d;
      return (await criarEmprestimo(c, conferir<CorpoRecebido<'criarEmprestimo'>>(novoEmprestimo, { id, ...resto }), 'assistente')).id;
    }
    case 'pagamento_emprestimo': {
      const pedido = conferir<CorpoRecebido<'pagarEmprestimo'>>(novoPagamentoDeEmprestimo, { id, valor: d.valor, data: d.data, contaId: d.contaId });
      return (await pagarEmprestimo(c, d.emprestimoId, pedido, 'assistente')).pagamento._id;
    }
    case 'apagar': {
      const { quantidade, desfazerId } = await apagarLancamentos(c, [d.lancamentoId], d.escopo);
      if (quantidade === 0) throw naoEncontrado('Esse lançamento');
      return desfazerId;
    }
  }
}
