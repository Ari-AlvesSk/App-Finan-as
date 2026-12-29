import { type Data, type Mes, dataNoMes, mesDe, somarDias, somarMeses } from './datas.ts';

/** O que define o ciclo de um cartão. As mesmas regras do servidor, para a tela explicar antes de salvar. */
export interface Ciclo {
  diaFechamento: number;
  diaVencimento: number;
  compraNoFechamentoEntra: boolean;
}

const mesesAteVencer = (c: Ciclo): 0 | 1 => (c.diaVencimento > c.diaFechamento ? 0 : 1);

/** Em qual fatura a compra cai. A fatura leva o nome do mês em que vence. */
export function faturaDaCompra(data: Data, c: Ciclo): Mes {
  const mes = mesDe(data);
  const fechamento = dataNoMes(mes, c.diaFechamento);
  const entra = c.compraNoFechamentoEntra ? data <= fechamento : data < fechamento;
  return somarMeses(entra ? mes : somarMeses(mes, 1), mesesAteVencer(c));
}

export interface DatasDaFatura {
  inicio: Data;
  fim: Data;
  fechamento: Data;
  vencimento: Data;
}

export function datasDaFatura(ref: Mes, c: Ciclo): DatasDaFatura {
  const mesDoFechamento = somarMeses(ref, -mesesAteVencer(c));
  const fechamento = dataNoMes(mesDoFechamento, c.diaFechamento);
  const anterior = dataNoMes(somarMeses(mesDoFechamento, -1), c.diaFechamento);
  return {
    inicio: c.compraNoFechamentoEntra ? somarDias(anterior, 1) : anterior,
    fim: c.compraNoFechamentoEntra ? fechamento : somarDias(fechamento, -1),
    fechamento,
    vencimento: dataNoMes(ref, c.diaVencimento),
  };
}
