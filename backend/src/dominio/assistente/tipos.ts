import type { Data } from '../datas.ts';
import type { CategoriaDisponivel } from '../categorizacao.ts';
import type { Frequencia, RegraDoDia } from '../recorrencias.ts';
import type { CartaoConhecido, ContaConhecida } from './carteira.ts';
import type { Periodo } from './quando.ts';

/** O que o motor precisa saber da pessoa para entender a frase. */
export interface ContextoDoAssistente {
  hoje: Data;
  /** Só as ativas. */
  contas: readonly ContaConhecida[];
  cartoes: readonly CartaoConhecido[];
  categorias: readonly CategoriaDisponivel[];
  regras: ReadonlyMap<string, string>;
  reservas: readonly { id: string; nome: string }[];
  /** Só os que ainda não foram quitados. */
  emprestimos: readonly { id: string; pessoa: string; sentido: 'peguei' | 'emprestei' }[];
  contaPadraoId: string | null;
  /** O que a última resposta do assistente ficou esperando. */
  esperando: Esperando | null;
}

export interface OpcaoDeResposta {
  rotulo: string;
  contaId: string | null;
  cartaoId: string | null;
  reservaId: string | null;
}

export interface Pendencia {
  campo: 'forma' | 'conta' | 'cartao' | 'reserva';
  pergunta: string;
  opcoes: OpcaoDeResposta[];
}

export interface LancamentoProposto {
  tipo: 'lancamento';
  lancamento: {
    tipo: 'despesa' | 'receita';
    estorno: boolean;
    descricao: string;
    valor: number;
    data: Data;
    pago: boolean;
    contaId: string | null;
    cartaoId: string | null;
    categoriaId: string | null;
    parcelas: { quantidade: number; aPartirDa: number } | null;
  };
  /** A pessoa disse em qual conta ou cartão foi. Se não disse, o histórico pode sugerir outro. */
  formaInformada: boolean;
  /** O que a pessoa precisa escolher antes de confirmar. */
  pendencia: Pendencia | null;
}

export interface TransferenciaProposta {
  tipo: 'transferencia';
  transferencia: { deContaId: string | null; paraContaId: string | null; valor: number; data: Data };
  pendencia: Pendencia | null;
}

export interface RecorrenciaProposta {
  tipo: 'recorrencia';
  recorrencia: {
    tipo: 'despesa' | 'receita';
    descricao: string;
    valor: number;
    frequencia: Frequencia;
    intervaloMeses: number | null;
    regra: RegraDoDia | null;
    inicio: Data;
    assinatura: boolean;
    contaId: string | null;
    cartaoId: string | null;
    categoriaId: string | null;
  };
  pendencia: Pendencia | null;
}

export interface PagamentoDeFaturaProposto {
  tipo: 'pagamento_fatura';
  /** valor null: paga tudo o que falta. */
  pagamento: { cartaoId: string | null; contaId: string | null; valor: number | null; data: Data };
  /** A pessoa disse de qual conta saiu. Se não disse, vale a conta que costuma pagar o cartão. */
  formaInformada: boolean;
  pendencia: Pendencia | null;
}

export interface ReservaProposta {
  tipo: 'reserva';
  movimento: { reservaId: string | null; tipo: 'guardar' | 'retirar'; valor: number; data: Data };
  pendencia: Pendencia | null;
}

export interface EmprestimoProposto {
  tipo: 'emprestimo';
  emprestimo: { sentido: 'peguei' | 'emprestei'; pessoa: string; valor: number; data: Data; contaId: string | null };
  pendencia: Pendencia | null;
}

export interface PagamentoDeEmprestimoProposto {
  tipo: 'pagamento_emprestimo';
  pagamento: { emprestimoId: string; valor: number; data: Data; contaId: string | null };
  pendencia: Pendencia | null;
}

export type PropostaDoMotor =
  | LancamentoProposto
  | TransferenciaProposta
  | RecorrenciaProposta
  | PagamentoDeFaturaProposto
  | ReservaProposta
  | EmprestimoProposto
  | PagamentoDeEmprestimoProposto;

export type Consulta =
  | { assunto: 'gastos'; periodo: Periodo; categoriaId: string | null; termo: string | null; contaIds: string[]; cartaoIds: string[] }
  | { assunto: 'maiores_gastos'; periodo: Periodo }
  | { assunto: 'receitas'; periodo: Periodo }
  | { assunto: 'por_dia' }
  | { assunto: 'saldo'; contaId: string | null }
  | { assunto: 'fatura'; cartaoIds: string[] }
  | { assunto: 'a_pagar' }
  | { assunto: 'limites' }
  | { assunto: 'melhor_cartao'; valor: number | null }
  | { assunto: 'reservas'; reservaId: string | null }
  | { assunto: 'emprestimos'; emprestimoId: string | null }
  | { assunto: 'assinaturas' }
  | { assunto: 'fixas' };

export interface PedidoDeApagar {
  /** null: qualquer tipo. */
  tipo: 'despesa' | 'receita' | null;
  termo: string | null;
  valor: number | null;
  data: Data | null;
}

export interface PedidoDeCompra {
  descricao: string;
  valor: number;
  parcelas: number;
  /** Vazio: a pessoa não disse. Mais de um: o nome serve para mais de um. */
  cartaoIds: string[];
  contaIds: string[];
  meio: 'cartao' | 'conta' | 'dinheiro' | null;
  categoriaId: string | null;
}

export interface Esperando {
  campo: 'valor' | 'descricao' | 'forma' | 'conta' | 'cartao' | 'reserva';
  opcoes: OpcaoDeResposta[];
  /** Frase original, quando falta o valor: a resposta completa a frase. */
  frase: string | null;
}

export type Interpretacao =
  | { tipo: 'propostas'; propostas: PropostaDoMotor[] }
  | { tipo: 'pergunta'; pergunta: string; esperando: Esperando }
  | { tipo: 'escolha'; opcao: OpcaoDeResposta }
  | { tipo: 'nova_descricao'; descricao: string }
  | { tipo: 'consulta'; consulta: Consulta }
  | { tipo: 'simulacao'; compra: PedidoDeCompra }
  | { tipo: 'apagar'; alvo: PedidoDeApagar }
  | { tipo: 'confirmar' }
  | { tipo: 'descartar' }
  | { tipo: 'conversa'; assunto: 'saudacao' | 'agradecimento' | 'ajuda' }
  | { tipo: 'aviso'; mensagem: string }
  | { tipo: 'nao_entendi'; entendi: string | null };
