import type { Data, Mes } from '../dominio/datas.ts';
import type { Frequencia, RegraDoDia } from '../dominio/recorrencias.ts';
import type { Sentido, TipoDeLancamento } from '../dominio/saldo.ts';
import type { DadosDaProposta, Mensagem, Proposta, Simulacao } from '../contrato/index.ts';
import type { OpcaoDeResposta } from '../dominio/assistente/tipos.ts';

/** Documentos como ficam no banco. Dinheiro em centavos; dia em texto; instante em Date. */

export interface UsuarioDoc {
  _id: string;
  nome: string;
  email: string;
  email_normalizado: string;
  senha_hash: string;
  codigo_recuperacao_hash: string;
  fuso: string;
  tema: 'automatico' | 'claro' | 'escuro';
  mes_do_cartao: 'compra' | 'fatura';
  esconder_valores: boolean;
  conta_padrao_id: string | null;
  primeiros_passos_feitos: boolean;
  /** Último dia em que as contas fixas automáticas viraram lançamento. nulo: refazer na próxima leitura. */
  recorrencias_processadas_em: Data | null;
  /** Sobe a cada mudança nas contas fixas, para um processamento antigo não valer por cima. */
  recorrencias_versao: number;
  criado_em: Date;
  atualizado_em: Date;
}

export interface SessaoDoc {
  _id: string;
  usuario_id: string;
  token_hash: string;
  aparelho: string;
  criado_em: Date;
  usado_em: Date;
  expira_em: Date;
}

export interface TokenDoc {
  _id: string;
  usuario_id: string;
  tipo: 'redefinir_senha';
  token_hash: string;
  criado_em: Date;
  expira_em: Date;
}

/** Tudo o que é de uma pessoa tem `usuario_id`. */
export interface DocDaPessoa {
  _id: string;
  usuario_id: string;
}
interface ComDatas {
  criado_em: Date;
  atualizado_em: Date;
}

export interface ContaDoc extends DocDaPessoa, ComDatas {
  nome: string;
  tipo: 'corrente' | 'poupanca' | 'dinheiro' | 'vale' | 'investimento' | 'outra';
  instituicao: string | null;
  cor: string | null;
  saldo_inicial: number;
  saldo_inicial_data: Data;
  incluir_no_saldo: boolean;
  arquivada: boolean;
}

export interface CartaoDoc extends DocDaPessoa, ComDatas {
  nome: string;
  instituicao: string | null;
  cor: string | null;
  final: string | null;
  limite: number | null;
  dia_fechamento: number;
  dia_vencimento: number;
  compra_no_fechamento_entra: boolean;
  titular_id: string | null;
  conta_pagamento_id: string | null;
  arquivado: boolean;
}

export interface CategoriaDoc extends DocDaPessoa, ComDatas {
  nome: string;
  tipo: 'despesa' | 'receita';
  /** Chave da categoria padrão, para o dicionário achar mesmo se a pessoa mudar o nome. */
  chave: string | null;
  icone: string;
  cor: string;
  grupo: 'necessidade' | 'desejo' | 'poupanca' | null;
  mae_id: string | null;
  arquivada: boolean;
  ordem: number;
}

export interface RegraDeCategoriaDoc extends DocDaPessoa, ComDatas {
  estabelecimento: string;
  categoria_id: string;
}

export type SituacaoDoLancamento = 'pago' | 'pendente' | 'na_fatura';

export interface LancamentoDoc extends DocDaPessoa, ComDatas {
  tipo: TipoDeLancamento;
  sentido: Sentido;
  descricao: string;
  /** Nome normalizado, para agrupar e aprender. */
  estabelecimento: string;
  valor: number;
  data: Data;
  situacao: SituacaoDoLancamento;
  conta_id: string | null;
  conta_destino_id: string | null;
  /** Cartão em que a compra foi feita (pode ser adicional). */
  cartao_id: string | null;
  /** Cartão dono da fatura. Preenchido em compra no cartão e em pagamento de fatura. */
  cartao_titular_id: string | null;
  fatura_ref: Mes | null;
  categoria_id: string | null;
  observacao: string | null;
  origem: 'manual' | 'assistente' | 'recorrencia' | 'importacao' | 'captura' | 'sistema';
  parcela: { grupo_id: string; numero: number; total: number; data_da_compra: Data } | null;
  recorrencia_id: string | null;
  ocorrencia: string | null;
  emprestimo_id: string | null;
  /** inicial: o dinheiro mudando de mão. pagamento: a devolução. */
  emprestimo_papel: 'inicial' | 'pagamento' | null;
  importacao_id: string | null;
  /** Código do banco, para não importar a mesma linha duas vezes. */
  identificador_externo: string | null;
  revisar: boolean;
  motivo_revisar: string | null;
}

export interface VersaoDaRecorrencia {
  descricao: string;
  valor: number | null;
  valor_variavel: boolean;
  conta_id: string | null;
  cartao_id: string | null;
  categoria_id: string | null;
  frequencia: Frequencia;
  intervalo_meses: number | null;
  regra: RegraDoDia | null;
  inicio: Data;
}

export interface RecorrenciaDoc extends DocDaPessoa, ComDatas, VersaoDaRecorrencia {
  tipo: 'despesa' | 'receita';
  fim: Data | null;
  assinatura: boolean;
  automatica: boolean;
  palavras: string[];
  observacao: string | null;
  /** Como a conta era antes de um "mudar deste em diante". Da mais antiga para a mais nova. */
  anteriores: (VersaoDaRecorrencia & { ate: Data })[];
  excecoes: { ocorrencia: string; pulada: boolean; valor: number | null; data: Data | null }[];
  /** A pessoa apagou, mas há pagamentos antigos ligados a ela. Não aparece nem cobra mais. */
  apagada: boolean;
}

export interface LimiteDoc extends DocDaPessoa, ComDatas {
  /** nulo: limite geral do mês. */
  categoria_id: string | null;
  valor: number;
}

export interface ReservaDoc extends DocDaPessoa, ComDatas {
  nome: string;
  icone: string;
  cor: string;
  meta: number | null;
  data_da_meta: Data | null;
  conta_id: string | null;
  /** Soma dos movimentos, mantida na mesma transação que grava cada um. */
  guardado: number;
  arquivada: boolean;
}

export interface MovimentoDeReservaDoc extends DocDaPessoa {
  reserva_id: string;
  tipo: 'guardar' | 'retirar';
  valor: number;
  data: Data;
  observacao: string | null;
  /** O que já estava guardado quando a reserva foi criada: não conta como guardado no mês. */
  inicial: boolean;
  criado_em: Date;
}

export interface EmprestimoDoc extends DocDaPessoa, ComDatas {
  sentido: 'peguei' | 'emprestei';
  pessoa: string;
  valor: number;
  total: number;
  parcelas: number;
  data: Data;
  previsao: Data | null;
  conta_id: string | null;
  observacao: string | null;
}

export interface ImportacaoDoc extends DocDaPessoa {
  nome_do_arquivo: string;
  formato: 'csv' | 'ofx' | 'xlsx' | 'pdf';
  conta_id: string | null;
  cartao_id: string | null;
  quantidade: number;
  entradas: number;
  saidas: number;
  de: Data;
  ate: Data;
  criado_em: Date;
  desfeita_em: Date | null;
}

export type PropostaGuardada = Omit<Proposta, 'dados'> & { dados: DadosDaProposta };

export interface MensagemDoc extends DocDaPessoa {
  autor: 'pessoa' | 'assistente';
  texto: string;
  propostas: PropostaGuardada[];
  simulacao: Simulacao | null;
  exemplos: string[];
  anexo: string | null;
  fonte: Mensagem['fonte'];
  /** O que o motor local está esperando que a pessoa responda. */
  esperando: { campo: 'valor' | 'descricao' | 'forma' | 'conta' | 'cartao' | 'reserva'; opcoes: OpcaoDeResposta[]; frase: string | null } | null;
  /** Mensagem da pessoa que gerou esta resposta. */
  em_resposta_a: string | null;
  criado_em: Date;
}

export interface ChaveDeCapturaDoc extends DocDaPessoa {
  nome: string;
  chave_hash: string;
  final: string;
  criado_em: Date;
  usada_em: Date | null;
}

export interface CapturaRecenteDoc extends DocDaPessoa {
  lancamento_id: string;
  expira_em: Date;
}

export interface LinkDaPlanilhaDoc extends DocDaPessoa {
  token_hash: string;
  criado_em: Date;
  usado_em: Date | null;
}

/** O que foi apagado há pouco, para o "desfazer". */
export interface LixeiraDoc extends DocDaPessoa {
  lancamentos: LancamentoDoc[];
  /** Ocorrências marcadas como puladas porque o lançamento automático foi apagado. */
  puladas: { recorrencia_id: string; ocorrencia: string }[];
  criado_em: Date;
  expira_em: Date;
}

/** Uso da IA: um documento por pessoa e dia, e um do site inteiro por mês. */
export interface UsoDaIADoc {
  _id: string;
  usuario_id: string | null;
  pedidos: number;
  tokens_entrada: number;
  tokens_saida: number;
  tokens_cache: number;
  atualizado_em: Date;
  expira_em: Date;
}

export interface EsquemaDoc {
  _id: 'esquema';
  assinatura: string;
  versao: number;
  aplicado_em: Date;
}

/** Coleções com dados de uma pessoa: só se chega nelas pela camada com escopo. */
export interface ColecoesDaPessoa {
  contas: ContaDoc;
  cartoes: CartaoDoc;
  categorias: CategoriaDoc;
  regras_categoria: RegraDeCategoriaDoc;
  lancamentos: LancamentoDoc;
  recorrencias: RecorrenciaDoc;
  limites: LimiteDoc;
  reservas: ReservaDoc;
  movimentos_reserva: MovimentoDeReservaDoc;
  emprestimos: EmprestimoDoc;
  importacoes: ImportacaoDoc;
  mensagens: MensagemDoc;
  chaves_captura: ChaveDeCapturaDoc;
  capturas_recentes: CapturaRecenteDoc;
  links_planilha: LinkDaPlanilhaDoc;
  lixeira: LixeiraDoc;
}
export type NomeDaColecao = keyof ColecoesDaPessoa;

/** Coleções usadas antes de saber quem é a pessoa, ou do site inteiro. */
export interface ColecoesDoSite {
  usuarios: UsuarioDoc;
  sessoes: SessaoDoc;
  tokens: TokenDoc;
  uso_ia: UsoDaIADoc;
  esquema: EsquemaDoc;
}
