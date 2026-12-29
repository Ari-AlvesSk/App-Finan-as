import * as z from 'zod';
import * as analises from './analises.ts';
import * as assistente from './assistente.ts';
import * as auth from './autenticacao.ts';
import { identificador, mesTexto, tudoCerto } from './base.ts';
import * as cartoes from './cartoes.ts';
import * as categorias from './categorias.ts';
import * as contas from './contas.ts';
import * as dados from './dados.ts';
import * as emprestimos from './emprestimos.ts';
import * as importacao from './importacao.ts';
import * as inicio from './inicio.ts';
import * as lancamentos from './lancamentos.ts';
import * as planejamento from './planejamento.ts';
import * as recorrencias from './recorrencias.ts';
import * as reservas from './reservas.ts';

/**
 * Todas as rotas da API, num lugar só. O servidor registra a partir daqui (e valida o que entra);
 * o front monta o cliente a partir daqui (e sabe o que volta).
 */
export interface DefinicaoDeRota {
  metodo: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  caminho: string;
  /** publico: não precisa de login. pessoa: precisa do token. chave: usa a chave de captura. */
  acesso: 'publico' | 'pessoa' | 'chave';
  parametros?: z.ZodType;
  busca?: z.ZodType;
  corpo?: z.ZodType;
  resposta: z.ZodType;
  /** Resposta que não é JSON (CSV). */
  arquivo?: true;
  /** Tamanho máximo do corpo, em bytes, quando passa do padrão de 256 KB. */
  corpoMaximo?: number;
}

const rota = <const R extends DefinicaoDeRota>(r: R): R => r;

const porId = z.strictObject({ id: identificador });
const daFatura = z.strictObject({ id: identificador, ref: mesTexto });
const daOcorrencia = z.strictObject({ id: identificador, ocorrencia: lancamentos.chaveDeOcorrencia });
const MB = 1024 * 1024;

export const rotas = {
  saude: rota({ metodo: 'GET', caminho: '/api/saude', acesso: 'publico', resposta: dados.saude }),
  configuracaoPublica: rota({ metodo: 'GET', caminho: '/api/config-publica', acesso: 'publico', resposta: auth.configuracaoPublica }),

  // Autenticação
  cadastrar: rota({ metodo: 'POST', caminho: '/api/auth/cadastrar', acesso: 'publico', corpo: auth.pedidoDeCadastro, resposta: auth.cadastroFeito }),
  entrar: rota({ metodo: 'POST', caminho: '/api/auth/entrar', acesso: 'publico', corpo: auth.pedidoDeEntrada, resposta: auth.sessaoAberta }),
  sair: rota({ metodo: 'POST', caminho: '/api/auth/sair', acesso: 'pessoa', resposta: tudoCerto }),
  eu: rota({ metodo: 'GET', caminho: '/api/auth/eu', acesso: 'pessoa', resposta: z.object({ pessoa: auth.pessoa }) }),
  listarSessoes: rota({ metodo: 'GET', caminho: '/api/auth/sessoes', acesso: 'pessoa', resposta: z.object({ sessoes: z.array(auth.sessaoDoAparelho) }) }),
  encerrarSessao: rota({ metodo: 'DELETE', caminho: '/api/auth/sessoes/:id', acesso: 'pessoa', parametros: porId, resposta: tudoCerto }),
  encerrarOutrasSessoes: rota({ metodo: 'POST', caminho: '/api/auth/encerrar-outras', acesso: 'pessoa', resposta: z.object({ encerradas: z.int() }) }),
  trocarSenha: rota({ metodo: 'POST', caminho: '/api/auth/trocar-senha', acesso: 'pessoa', corpo: auth.trocaDeSenha, resposta: tudoCerto }),
  gerarCodigoDeRecuperacao: rota({ metodo: 'POST', caminho: '/api/auth/codigo-recuperacao', acesso: 'pessoa', corpo: auth.pedidoComSenha, resposta: auth.codigoNovo }),
  recuperarComCodigo: rota({ metodo: 'POST', caminho: '/api/auth/recuperar-com-codigo', acesso: 'publico', corpo: auth.recuperacaoComCodigo, resposta: auth.cadastroFeito }),
  esqueciSenha: rota({ metodo: 'POST', caminho: '/api/auth/esqueci-senha', acesso: 'publico', corpo: auth.pedidoDeEmailDeSenha, resposta: tudoCerto }),
  redefinirSenha: rota({ metodo: 'POST', caminho: '/api/auth/redefinir-senha', acesso: 'publico', corpo: auth.redefinicaoDeSenha, resposta: auth.sessaoAberta }),

  // Perfil e dados da pessoa
  mudarPerfil: rota({ metodo: 'PATCH', caminho: '/api/perfil', acesso: 'pessoa', corpo: auth.mudancaDePerfil, resposta: z.object({ pessoa: auth.pessoa }) }),
  mudarEmail: rota({ metodo: 'POST', caminho: '/api/perfil/email', acesso: 'pessoa', corpo: auth.mudancaDeEmail, resposta: z.object({ pessoa: auth.pessoa }) }),
  excluirConta: rota({ metodo: 'POST', caminho: '/api/perfil/excluir', acesso: 'pessoa', corpo: dados.exclusaoDeConta, resposta: tudoCerto }),
  primeirosPassos: rota({ metodo: 'POST', caminho: '/api/primeiros-passos', acesso: 'pessoa', corpo: inicio.primeirosPassos, resposta: inicio.primeirosPassosFeitos }),
  baixarDados: rota({ metodo: 'GET', caminho: '/api/dados/baixar', acesso: 'pessoa', resposta: dados.copiaDosDados }),
  restaurarDados: rota({ metodo: 'POST', caminho: '/api/dados/restaurar', acesso: 'pessoa', corpo: dados.copiaDosDados, resposta: dados.dadosRestaurados, corpoMaximo: 12 * MB }),

  // Início
  inicio: rota({ metodo: 'GET', caminho: '/api/inicio', acesso: 'pessoa', busca: planejamento.buscaDoMes, resposta: inicio.inicio }),
  avisos: rota({ metodo: 'GET', caminho: '/api/avisos', acesso: 'pessoa', resposta: inicio.listaDeAvisos }),

  // Contas
  listarContas: rota({ metodo: 'GET', caminho: '/api/contas', acesso: 'pessoa', resposta: contas.listaDeContas }),
  criarConta: rota({ metodo: 'POST', caminho: '/api/contas', acesso: 'pessoa', corpo: contas.novaConta, resposta: z.object({ conta: contas.conta }) }),
  mudarConta: rota({ metodo: 'PATCH', caminho: '/api/contas/:id', acesso: 'pessoa', parametros: porId, corpo: contas.mudancaDeConta, resposta: z.object({ conta: contas.conta }) }),
  apagarConta: rota({ metodo: 'DELETE', caminho: '/api/contas/:id', acesso: 'pessoa', parametros: porId, busca: contas.buscaParaApagar, resposta: contas.apagadoOuArquivado }),
  ajustarSaldo: rota({ metodo: 'POST', caminho: '/api/contas/:id/ajustar', acesso: 'pessoa', parametros: porId, corpo: contas.ajusteDeSaldo, resposta: contas.saldoAjustado }),
  extratoDaConta: rota({ metodo: 'GET', caminho: '/api/contas/:id/extrato', acesso: 'pessoa', parametros: porId, busca: contas.buscaDoExtrato, resposta: contas.extrato }),
  transferir: rota({ metodo: 'POST', caminho: '/api/transferencias', acesso: 'pessoa', corpo: lancamentos.novaTransferencia, resposta: z.object({ lancamento: lancamentos.lancamento, repetido: z.boolean() }) }),

  // Cartões
  listarCartoes: rota({ metodo: 'GET', caminho: '/api/cartoes', acesso: 'pessoa', resposta: cartoes.listaDeCartoes }),
  criarCartao: rota({ metodo: 'POST', caminho: '/api/cartoes', acesso: 'pessoa', corpo: cartoes.novoCartao, resposta: z.object({ cartao: cartoes.cartao }) }),
  mudarCartao: rota({ metodo: 'PATCH', caminho: '/api/cartoes/:id', acesso: 'pessoa', parametros: porId, corpo: cartoes.mudancaDeCartao, resposta: cartoes.cartaoMudado }),
  apagarCartao: rota({ metodo: 'DELETE', caminho: '/api/cartoes/:id', acesso: 'pessoa', parametros: porId, busca: contas.buscaParaApagar, resposta: contas.apagadoOuArquivado }),
  verFatura: rota({ metodo: 'GET', caminho: '/api/cartoes/:id/faturas/:ref', acesso: 'pessoa', parametros: daFatura, resposta: cartoes.faturaDetalhada }),
  pagarFatura: rota({ metodo: 'POST', caminho: '/api/cartoes/:id/faturas/:ref/pagar', acesso: 'pessoa', parametros: daFatura, corpo: cartoes.pagamentoDeFatura, resposta: cartoes.faturaPaga }),

  // Lançamentos
  listarLancamentos: rota({ metodo: 'GET', caminho: '/api/lancamentos', acesso: 'pessoa', busca: lancamentos.filtroDeLancamentos, resposta: lancamentos.paginaDeLancamentos }),
  criarLancamento: rota({ metodo: 'POST', caminho: '/api/lancamentos', acesso: 'pessoa', corpo: lancamentos.novoLancamento, resposta: lancamentos.lancamentosGravados }),
  verLancamento: rota({ metodo: 'GET', caminho: '/api/lancamentos/:id', acesso: 'pessoa', parametros: porId, resposta: lancamentos.detalheDoLancamento }),
  mudarLancamento: rota({ metodo: 'PATCH', caminho: '/api/lancamentos/:id', acesso: 'pessoa', parametros: porId, corpo: lancamentos.mudancaDeLancamento, resposta: lancamentos.lancamentosGravados }),
  apagarLancamento: rota({ metodo: 'DELETE', caminho: '/api/lancamentos/:id', acesso: 'pessoa', parametros: porId, busca: lancamentos.buscaDeEscopo, resposta: lancamentos.apagados }),
  desfazerLancamentos: rota({ metodo: 'POST', caminho: '/api/lancamentos/desfazer', acesso: 'pessoa', corpo: lancamentos.pedidoDeDesfazer, resposta: z.object({ restaurados: z.int() }) }),
  mudarVariosLancamentos: rota({ metodo: 'POST', caminho: '/api/lancamentos/lote', acesso: 'pessoa', corpo: lancamentos.pedidoEmLote, resposta: lancamentos.loteFeito }),
  sugerirLancamento: rota({ metodo: 'GET', caminho: '/api/lancamentos/sugestao', acesso: 'pessoa', busca: lancamentos.buscaDeSugestao, resposta: lancamentos.sugestaoDeLancamento }),

  // Contas fixas, rendas e assinaturas
  listarRecorrencias: rota({ metodo: 'GET', caminho: '/api/recorrencias', acesso: 'pessoa', resposta: recorrencias.listaDeRecorrencias }),
  criarRecorrencia: rota({ metodo: 'POST', caminho: '/api/recorrencias', acesso: 'pessoa', corpo: recorrencias.novaRecorrencia, resposta: z.object({ recorrencia: recorrencias.recorrencia }) }),
  verRecorrencia: rota({ metodo: 'GET', caminho: '/api/recorrencias/:id', acesso: 'pessoa', parametros: porId, resposta: recorrencias.detalheDaRecorrencia }),
  mudarRecorrencia: rota({ metodo: 'PATCH', caminho: '/api/recorrencias/:id', acesso: 'pessoa', parametros: porId, corpo: recorrencias.mudancaDeRecorrencia, resposta: z.object({ recorrencia: recorrencias.recorrencia }) }),
  apagarRecorrencia: rota({ metodo: 'DELETE', caminho: '/api/recorrencias/:id', acesso: 'pessoa', parametros: porId, busca: recorrencias.buscaParaApagarRecorrencia, resposta: tudoCerto }),
  confirmarOcorrencia: rota({ metodo: 'POST', caminho: '/api/recorrencias/:id/ocorrencias/:ocorrencia/confirmar', acesso: 'pessoa', parametros: daOcorrencia, corpo: recorrencias.confirmacaoDeOcorrencia, resposta: recorrencias.ocorrenciaConfirmada }),
  mudarOcorrencia: rota({ metodo: 'PATCH', caminho: '/api/recorrencias/:id/ocorrencias/:ocorrencia', acesso: 'pessoa', parametros: daOcorrencia, corpo: recorrencias.mudancaDeOcorrencia, resposta: z.object({ recorrencia: recorrencias.recorrencia }) }),
  pularOcorrencia: rota({ metodo: 'POST', caminho: '/api/recorrencias/:id/ocorrencias/:ocorrencia/pular', acesso: 'pessoa', parametros: daOcorrencia, resposta: z.object({ recorrencia: recorrencias.recorrencia }) }),
  voltarOcorrencia: rota({ metodo: 'POST', caminho: '/api/recorrencias/:id/ocorrencias/:ocorrencia/voltar', acesso: 'pessoa', parametros: daOcorrencia, resposta: z.object({ recorrencia: recorrencias.recorrencia }) }),

  // Categorias
  listarCategorias: rota({ metodo: 'GET', caminho: '/api/categorias', acesso: 'pessoa', resposta: categorias.listaDeCategorias }),
  criarCategoria: rota({ metodo: 'POST', caminho: '/api/categorias', acesso: 'pessoa', corpo: categorias.novaCategoria, resposta: z.object({ categoria: categorias.categoria }) }),
  mudarCategoria: rota({ metodo: 'PATCH', caminho: '/api/categorias/:id', acesso: 'pessoa', parametros: porId, corpo: categorias.mudancaDeCategoria, resposta: z.object({ categoria: categorias.categoria }) }),
  apagarCategoria: rota({ metodo: 'DELETE', caminho: '/api/categorias/:id', acesso: 'pessoa', parametros: porId, busca: contas.buscaParaApagar, resposta: contas.apagadoOuArquivado }),
  listarRegras: rota({ metodo: 'GET', caminho: '/api/categorias/regras', acesso: 'pessoa', resposta: categorias.listaDeRegras }),
  apagarRegra: rota({ metodo: 'DELETE', caminho: '/api/categorias/regras/:id', acesso: 'pessoa', parametros: porId, resposta: tudoCerto }),
  aplicarRegra: rota({ metodo: 'POST', caminho: '/api/categorias/regras/aplicar', acesso: 'pessoa', corpo: categorias.aplicarRegra, resposta: categorias.quantidadeAlterada }),

  // Planejamento
  planejamento: rota({ metodo: 'GET', caminho: '/api/planejamento', acesso: 'pessoa', busca: planejamento.buscaDoMes, resposta: planejamento.planejamento }),
  mudarLimites: rota({ metodo: 'PUT', caminho: '/api/limites', acesso: 'pessoa', corpo: planejamento.mudancaDeLimites, resposta: tudoCerto }),
  projecao: rota({ metodo: 'GET', caminho: '/api/planejamento/projecao', acesso: 'pessoa', resposta: planejamento.projecao }),
  calendario: rota({ metodo: 'GET', caminho: '/api/planejamento/calendario', acesso: 'pessoa', busca: planejamento.buscaDoMes, resposta: planejamento.calendario }),
  simularCompra: rota({ metodo: 'POST', caminho: '/api/planejamento/simular', acesso: 'pessoa', corpo: planejamento.pedidoDeSimulacao, resposta: planejamento.simulacao }),

  // Reservas
  listarReservas: rota({ metodo: 'GET', caminho: '/api/reservas', acesso: 'pessoa', resposta: reservas.listaDeReservas }),
  criarReserva: rota({ metodo: 'POST', caminho: '/api/reservas', acesso: 'pessoa', corpo: reservas.novaReserva, resposta: z.object({ reserva: reservas.reserva }) }),
  verReserva: rota({ metodo: 'GET', caminho: '/api/reservas/:id', acesso: 'pessoa', parametros: porId, resposta: reservas.reservaComMovimentos }),
  mudarReserva: rota({ metodo: 'PATCH', caminho: '/api/reservas/:id', acesso: 'pessoa', parametros: porId, corpo: reservas.mudancaDeReserva, resposta: z.object({ reserva: reservas.reserva }) }),
  apagarReserva: rota({ metodo: 'DELETE', caminho: '/api/reservas/:id', acesso: 'pessoa', parametros: porId, resposta: tudoCerto }),
  moverReserva: rota({ metodo: 'POST', caminho: '/api/reservas/:id/movimentos', acesso: 'pessoa', parametros: porId, corpo: reservas.novoMovimentoDeReserva, resposta: reservas.movimentoFeito }),
  apagarMovimentoDeReserva: rota({ metodo: 'DELETE', caminho: '/api/reservas/:id/movimentos/:movimentoId', acesso: 'pessoa', parametros: z.strictObject({ id: identificador, movimentoId: identificador }), resposta: z.object({ reserva: reservas.reserva }) }),

  // Empréstimos
  listarEmprestimos: rota({ metodo: 'GET', caminho: '/api/emprestimos', acesso: 'pessoa', resposta: emprestimos.listaDeEmprestimos }),
  criarEmprestimo: rota({ metodo: 'POST', caminho: '/api/emprestimos', acesso: 'pessoa', corpo: emprestimos.novoEmprestimo, resposta: z.object({ emprestimo: emprestimos.emprestimo }) }),
  verEmprestimo: rota({ metodo: 'GET', caminho: '/api/emprestimos/:id', acesso: 'pessoa', parametros: porId, resposta: emprestimos.detalheDoEmprestimo }),
  mudarEmprestimo: rota({ metodo: 'PATCH', caminho: '/api/emprestimos/:id', acesso: 'pessoa', parametros: porId, corpo: emprestimos.mudancaDeEmprestimo, resposta: z.object({ emprestimo: emprestimos.emprestimo }) }),
  apagarEmprestimo: rota({ metodo: 'DELETE', caminho: '/api/emprestimos/:id', acesso: 'pessoa', parametros: porId, resposta: tudoCerto }),
  pagarEmprestimo: rota({ metodo: 'POST', caminho: '/api/emprestimos/:id/pagamentos', acesso: 'pessoa', parametros: porId, corpo: emprestimos.novoPagamentoDeEmprestimo, resposta: emprestimos.pagamentoDeEmprestimoFeito }),

  // Análises
  analises: rota({ metodo: 'GET', caminho: '/api/analises', acesso: 'pessoa', busca: analises.buscaDeAnalises, resposta: analises.analises }),

  // Assistente
  conversa: rota({ metodo: 'GET', caminho: '/api/assistente', acesso: 'pessoa', busca: assistente.buscaDeMensagens, resposta: assistente.conversa }),
  enviarMensagem: rota({ metodo: 'POST', caminho: '/api/assistente/mensagens', acesso: 'pessoa', corpo: assistente.novaMensagem, resposta: assistente.mensagensNovas, corpoMaximo: 7.5 * MB }),
  apagarConversa: rota({ metodo: 'DELETE', caminho: '/api/assistente/mensagens', acesso: 'pessoa', resposta: tudoCerto }),
  confirmarProposta: rota({ metodo: 'POST', caminho: '/api/assistente/propostas/:id/confirmar', acesso: 'pessoa', parametros: porId, corpo: assistente.confirmacaoDeProposta, resposta: assistente.propostaResolvida }),
  descartarProposta: rota({ metodo: 'POST', caminho: '/api/assistente/propostas/:id/descartar', acesso: 'pessoa', parametros: porId, resposta: assistente.propostaResolvida }),
  lerFrase: rota({ metodo: 'POST', caminho: '/api/assistente/ler', acesso: 'pessoa', corpo: assistente.fraseParaLer, resposta: assistente.fraseLida }),

  // Importar
  analisarArquivo: rota({ metodo: 'POST', caminho: '/api/importacoes/analisar', acesso: 'pessoa', corpo: importacao.pedidoDeAnalise, resposta: importacao.analiseDoArquivo, corpoMaximo: 2 * MB }),
  importar: rota({ metodo: 'POST', caminho: '/api/importacoes', acesso: 'pessoa', corpo: importacao.novaImportacao, resposta: importacao.importacaoFeita, corpoMaximo: 2 * MB }),
  listarImportacoes: rota({ metodo: 'GET', caminho: '/api/importacoes', acesso: 'pessoa', resposta: importacao.listaDeImportacoes }),
  desfazerImportacao: rota({ metodo: 'DELETE', caminho: '/api/importacoes/:id', acesso: 'pessoa', parametros: porId, resposta: importacao.importacaoDesfeita }),

  // Exportar e planilha viva
  exportar: rota({ metodo: 'GET', caminho: '/api/exportar', acesso: 'pessoa', busca: dados.buscaDeExportacao, resposta: z.union([z.string(), dados.linhasParaPlanilha]), arquivo: true }),
  estadoDaPlanilha: rota({ metodo: 'GET', caminho: '/api/planilha', acesso: 'pessoa', resposta: dados.estadoDaPlanilha }),
  criarPlanilha: rota({ metodo: 'POST', caminho: '/api/planilha', acesso: 'pessoa', resposta: dados.linkDaPlanilha }),
  apagarPlanilha: rota({ metodo: 'DELETE', caminho: '/api/planilha', acesso: 'pessoa', resposta: tudoCerto }),
  lerPlanilha: rota({ metodo: 'GET', caminho: '/api/planilha/:arquivo', acesso: 'publico', parametros: z.strictObject({ arquivo: z.string().regex(/^[A-Za-z0-9_-]{43}\.csv$/) }), resposta: z.string(), arquivo: true }),

  // Registro automático
  listarChaves: rota({ metodo: 'GET', caminho: '/api/captura/chaves', acesso: 'pessoa', resposta: dados.listaDeChaves }),
  criarChave: rota({ metodo: 'POST', caminho: '/api/captura/chaves', acesso: 'pessoa', corpo: dados.novaChaveDeCaptura, resposta: dados.chaveCriada }),
  apagarChave: rota({ metodo: 'DELETE', caminho: '/api/captura/chaves/:id', acesso: 'pessoa', parametros: porId, resposta: tudoCerto }),
  testarCaptura: rota({ metodo: 'POST', caminho: '/api/captura/testar', acesso: 'pessoa', corpo: dados.captura, resposta: dados.testeDeCaptura }),
  capturar: rota({ metodo: 'POST', caminho: '/api/captura', acesso: 'chave', corpo: dados.captura, resposta: dados.capturaFeita }),
} satisfies Record<string, DefinicaoDeRota>;

export type Rotas = typeof rotas;
export type NomeDaRota = keyof Rotas;

type Entrada<T> = T extends z.ZodType ? z.input<T> : undefined;
type Saida<T> = T extends z.ZodType ? z.output<T> : undefined;
type Campo<R, K extends string> = R extends Record<K, infer V> ? V : undefined;

/** O que o cliente manda em cada rota. */
export type CorpoDaRota<N extends NomeDaRota> = Entrada<Campo<Rotas[N], 'corpo'>>;
export type BuscaDaRota<N extends NomeDaRota> = Entrada<Campo<Rotas[N], 'busca'>>;
export type ParametrosDaRota<N extends NomeDaRota> = Entrada<Campo<Rotas[N], 'parametros'>>;
export type RespostaDaRota<N extends NomeDaRota> = z.output<Rotas[N]['resposta']>;

/** O que o servidor recebe, já conferido e com os valores padrão. */
export type CorpoRecebido<N extends NomeDaRota> = Saida<Campo<Rotas[N], 'corpo'>>;
export type BuscaRecebida<N extends NomeDaRota> = Saida<Campo<Rotas[N], 'busca'>>;
export type ParametrosRecebidos<N extends NomeDaRota> = Saida<Campo<Rotas[N], 'parametros'>>;
export type RespostaEnviada<N extends NomeDaRota> = z.input<Rotas[N]['resposta']>;
