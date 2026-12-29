import type { DadosDaProposta, Proposta } from '../contrato/index.ts';
import { pedir } from './cliente.ts';
import { ErroDaApi } from './erros.ts';

export type OpcaoDaPendencia = NonNullable<Proposta['pendencia']>['opcoes'][number];

/** Põe nos dados a opção que a pessoa escolheu. Mesma regra do servidor. */
export function aplicarOpcao(dados: DadosDaProposta, opcao: OpcaoDaPendencia): DadosDaProposta {
  switch (dados.tipo) {
    case 'lancamento':
    case 'recorrencia':
      return { ...dados, contaId: opcao.contaId, cartaoId: opcao.cartaoId };
    case 'transferencia':
      return dados.deContaId === null ? { ...dados, deContaId: opcao.contaId } : { ...dados, paraContaId: opcao.contaId };
    case 'pagamento_fatura':
      return opcao.cartaoId ? { ...dados, cartaoId: opcao.cartaoId } : { ...dados, contaId: opcao.contaId };
    case 'reserva':
      return { ...dados, reservaId: opcao.reservaId };
    case 'emprestimo':
    case 'pagamento_emprestimo':
      return { ...dados, contaId: opcao.contaId };
    case 'apagar':
      return dados;
  }
}

/**
 * Grava uma proposta da frase pelas rotas normais. O id da proposta vira o id do que é criado:
 * tentar de novo não duplica.
 */
export async function gravarProposta(id: string, d: DadosDaProposta): Promise<void> {
  switch (d.tipo) {
    case 'lancamento': {
      const { tipo: _, natureza, contaFixa, pago, contaId, cartaoId, categoriaId, parcelas, ...resto } = d;
      await pedir('criarLancamento', {
        corpo: {
          id,
          tipo: natureza,
          ...resto,
          ...(cartaoId ? { cartaoId } : { ...(contaId ? { contaId } : {}), pago }),
          ...(categoriaId ? { categoriaId } : {}),
          ...(parcelas ? { parcelas } : {}),
          ...(contaFixa ? { recorrencia: { id: contaFixa.id, ocorrencia: contaFixa.ocorrencia } } : {}),
        },
      });
      return;
    }
    case 'transferencia':
      if (!d.deContaId || !d.paraContaId) throw new ErroDaApi(400, 'dados_invalidos', 'Escolha de qual conta para qual conta.');
      await pedir('transferir', { corpo: { id, deContaId: d.deContaId, paraContaId: d.paraContaId, valor: d.valor, data: d.data } });
      return;
    case 'recorrencia': {
      const { tipo: _, natureza, ...resto } = d;
      await pedir('criarRecorrencia', { corpo: { id, tipo: natureza, ...resto } });
      return;
    }
    case 'pagamento_fatura': {
      if (!d.cartaoId) throw new ErroDaApi(400, 'dados_invalidos', 'Escolha o cartão da fatura.');
      const { cartoes } = await pedir('listarCartoes', {});
      const cartao = cartoes.find((c) => c.id === d.cartaoId);
      // O adicional paga a fatura do titular.
      const dono = cartoes.find((c) => c.id === cartao?.titularId) ?? cartao;
      const ref = d.faturaRef ?? dono?.emAberto[0]?.ref ?? (dono?.faturaAtual && dono.faturaAtual.falta > 0 ? dono.faturaAtual.ref : undefined);
      if (!dono || !ref) throw new ErroDaApi(409, 'conflito', 'Não há fatura em aberto nesse cartão.');
      await pedir('pagarFatura', { parametros: { id: dono.id, ref }, corpo: { id, contaId: d.contaId ?? dono.contaPagamentoId, data: d.data, ...(d.valor === null ? {} : { valor: d.valor }) } });
      return;
    }
    case 'reserva':
      if (!d.reservaId) throw new ErroDaApi(400, 'dados_invalidos', 'Escolha a reserva.');
      await pedir('moverReserva', { parametros: { id: d.reservaId }, corpo: { id, tipo: d.movimento, valor: d.valor, data: d.data } });
      return;
    case 'emprestimo': {
      const { tipo: _, ...resto } = d;
      await pedir('criarEmprestimo', { corpo: { id, ...resto } });
      return;
    }
    case 'pagamento_emprestimo':
      await pedir('pagarEmprestimo', { parametros: { id: d.emprestimoId }, corpo: { id, valor: d.valor, data: d.data, contaId: d.contaId } });
      return;
    case 'apagar':
      await pedir('apagarLancamento', { parametros: { id: d.lancamentoId }, busca: { escopo: d.escopo } });
      return;
  }
}
