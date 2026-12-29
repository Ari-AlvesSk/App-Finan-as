import type { Referencias } from '../../api/referencias.ts';
import type { DadosDaProposta } from '../../contrato/index.ts';
import { dataFalada, dataInteira, mesPorExtenso } from '../../util/datas.ts';
import { reais } from '../../util/dinheiro.ts';

/** "todo mês, dia 10": o mesmo jeito de falar das contas fixas. */
function repeticao(d: Extract<DadosDaProposta, { tipo: 'recorrencia' }>): string {
  const dia = d.regra === null ? '' : d.regra.tipo === 'dia_do_mes' ? `, dia ${d.regra.dia}` : `, no ${d.regra.ordem}º dia útil`;
  const vez = { semanal: 'Toda semana', quinzenal: 'A cada 2 semanas', mensal: 'Todo mês', meses: `A cada ${d.intervaloMeses ?? 2} meses`, anual: 'Todo ano' }[d.frequencia];
  return `${vez}${dia}`;
}

/** As linhas que explicam uma proposta, na ordem em que a pessoa confere. */
export function descreverProposta(d: DadosDaProposta, refs: Referencias, hoje: string): { rotulo: string; valor: string }[] {
  const conta = (id: string | null) => refs.conta(id)?.nome ?? 'a escolher';
  const onde = (x: { contaId: string | null; cartaoId: string | null }) => (x.cartaoId ? `${refs.cartao(x.cartaoId)?.nome ?? 'Cartão'} (cartão)` : x.contaId ? (refs.conta(x.contaId)?.nome ?? 'Conta') : 'a escolher');
  const dia = (data: string) => dataFalada(data, hoje);
  switch (d.tipo) {
    case 'lancamento':
      return [
        { rotulo: d.natureza === 'receita' ? 'Entrada' : d.estorno ? 'Estorno' : 'Gasto', valor: d.descricao },
        { rotulo: 'Valor', valor: d.parcelas ? `${reais(d.valor)} em ${d.parcelas.quantidade}x` : reais(d.valor) },
        { rotulo: d.natureza === 'receita' ? 'Onde entrou' : 'Como pagou', valor: onde(d) },
        ...(d.categoriaId ? [{ rotulo: 'Categoria', valor: refs.categoria(d.categoriaId)?.nome ?? 'Outros' }] : []),
        { rotulo: 'Quando', valor: `${dia(d.data)}${!d.cartaoId && !d.pago ? (d.natureza === 'receita' ? ' (a receber)' : ' (a pagar)') : ''}` },
        ...(d.contaFixa ? [{ rotulo: 'Conta fixa', valor: d.contaFixa.descricao }] : []),
      ];
    case 'transferencia':
      return [
        { rotulo: 'Transferência', valor: reais(d.valor) },
        { rotulo: 'Saiu de', valor: conta(d.deContaId) },
        { rotulo: 'Foi para', valor: conta(d.paraContaId) },
        { rotulo: 'Quando', valor: dia(d.data) },
      ];
    case 'recorrencia':
      return [
        { rotulo: d.natureza === 'receita' ? 'Renda' : d.assinatura ? 'Assinatura' : 'Conta fixa', valor: d.descricao },
        { rotulo: 'Valor', valor: `${reais(d.valor)}${d.valorVariavel ? ' (muda todo mês)' : ''}` },
        { rotulo: 'Repete', valor: repeticao(d) },
        { rotulo: d.natureza === 'receita' ? 'Onde entra' : 'Como paga', valor: onde(d) },
        ...(d.categoriaId ? [{ rotulo: 'Categoria', valor: refs.categoria(d.categoriaId)?.nome ?? 'Outros' }] : []),
      ];
    case 'pagamento_fatura':
      return [
        { rotulo: 'Pagar fatura', valor: refs.cartao(d.cartaoId)?.nome ?? 'a escolher' },
        ...(d.faturaRef ? [{ rotulo: 'Mês', valor: mesPorExtenso(d.faturaRef) }] : []),
        { rotulo: 'Valor', valor: d.valor === null ? 'Tudo o que falta' : reais(d.valor) },
        { rotulo: 'Sai de', valor: conta(d.contaId) },
        { rotulo: 'Quando', valor: dia(d.data) },
      ];
    case 'reserva':
      return [
        { rotulo: d.movimento === 'guardar' ? 'Guardar' : 'Retirar', valor: reais(d.valor) },
        { rotulo: 'Quando', valor: dia(d.data) },
      ];
    case 'emprestimo':
      return [
        { rotulo: d.sentido === 'peguei' ? 'Peguei emprestado de' : 'Emprestei para', valor: d.pessoa },
        { rotulo: 'Valor', valor: reais(d.valor) },
        { rotulo: d.sentido === 'peguei' ? 'Entrou em' : 'Saiu de', valor: conta(d.contaId) },
        { rotulo: 'Quando', valor: dia(d.data) },
      ];
    case 'pagamento_emprestimo':
      return [
        { rotulo: 'Pagamento de empréstimo', valor: reais(d.valor) },
        { rotulo: 'Conta', valor: conta(d.contaId) },
        { rotulo: 'Quando', valor: dia(d.data) },
      ];
    case 'apagar':
      return [
        { rotulo: 'Apagar', valor: d.descricao },
        { rotulo: 'Valor', valor: `${reais(d.valor)}${d.parcelas ? ` em ${d.parcelas}x` : ''}` },
        { rotulo: 'Data', valor: dataInteira(d.data) },
      ];
  }
}
