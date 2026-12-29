import * as auth from '../servicos/autenticacao.ts';
import { verAnalises } from '../servicos/analises.ts';
import * as conversa from '../servicos/assistente/conversa.ts';
import * as captura from '../servicos/captura.ts';
import * as cartoes from '../servicos/cartoes.ts';
import * as categorias from '../servicos/categorias.ts';
import * as contas from '../servicos/contas.ts';
import { cartaoParaApi, categoriaParaApi, lancamentoParaApi, movimentoParaApi, reservaParaApi } from '../servicos/conversoes.ts';
import { baixarDados, restaurarDados } from '../servicos/copia.ts';
import * as emprestimos from '../servicos/emprestimos.ts';
import * as exportar from '../servicos/exportar.ts';
import * as importacao from '../servicos/importacao.ts';
import * as inicio from '../servicos/inicio.ts';
import * as lancamentos from '../servicos/lancamentos.ts';
import * as planejamento from '../servicos/planejamento.ts';
import * as recorrencias from '../servicos/recorrencias.ts';
import * as reservas from '../servicos/reservas.ts';
import type { Tratadores } from './registrar.ts';

const CERTO = { ok: true } as const;
const CSV = 'text/csv; charset=utf-8';

const deOnde = (p: { ip: string; navegador: string; corpo: { aparelho?: string | undefined } }) => ({ ip: p.ip, navegador: p.navegador, aparelho: p.corpo.aparelho });
const gravados = (r: lancamentos.ResultadoDaGravacao) => ({ lancamentos: r.docs.map(lancamentoParaApi), repetido: r.repetido, aprendizado: r.aprendizado });

/** Liga cada rota do contrato ao serviço que faz o trabalho. Aqui não há regra nenhuma. */
export const tratadores: Tratadores = {
  // Não toca no banco: serve para o Render e para acordar o servidor.
  saude: async (_, { app }) => ({ ok: true, versao: app.config.versao, banco: app.banco.estado, ajuda: app.banco.ajuda }),
  configuracaoPublica: async (_, { app }) => ({
    cadastroAberto: app.config.cadastroAberto,
    emailLigado: app.enviarEmail !== null && app.config.urlDoApp !== null,
    iaLigada: app.ia !== null,
    versao: app.config.versao,
  }),

  // Autenticação
  cadastrar: (_, p) => auth.cadastrar(p.app, p.corpo, deOnde(p)),
  entrar: (_, p) => auth.entrar(p.app, p.corpo, deOnde(p)),
  sair: async (c) => {
    if (c.sessaoId) await c.app.banco.acessos.apagarSessao(c.pessoa._id, c.sessaoId);
    return CERTO;
  },
  eu: async (c) => ({ pessoa: auth.pessoaParaApi(c.pessoa, c.agora) }),
  listarSessoes: async (c) => ({ sessoes: await auth.listarSessoes(c) }),
  encerrarSessao: async (c, { parametros }) => {
    await auth.encerrarSessao(c, parametros.id);
    return CERTO;
  },
  encerrarOutrasSessoes: async (c) => ({ encerradas: await c.app.banco.acessos.apagarOutrasSessoes(c.pessoa._id, c.sessaoId) }),
  trocarSenha: async (c, { corpo }) => {
    await auth.trocarSenha(c, corpo.senhaAtual, corpo.novaSenha);
    return CERTO;
  },
  gerarCodigoDeRecuperacao: async (c, { corpo }) => ({ codigoRecuperacao: await auth.gerarOutroCodigo(c, corpo.senha) }),
  recuperarComCodigo: (_, p) => auth.recuperarComCodigo(p.app, p.corpo, deOnde(p)),
  esqueciSenha: async (_, p) => {
    auth.pedirEmailDeSenha(p.app, p.corpo.email, { ip: p.ip, navegador: p.navegador, aparelho: undefined });
    return CERTO;
  },
  redefinirSenha: (_, p) => auth.redefinirComLink(p.app, p.corpo, deOnde(p)),

  // Perfil e dados da pessoa
  mudarPerfil: async (c, { corpo }) => ({ pessoa: await auth.mudarPerfil(c, corpo) }),
  mudarEmail: async (c, { corpo }) => ({ pessoa: await auth.mudarEmail(c, corpo.email, corpo.senha) }),
  excluirConta: async (c, { corpo }) => {
    await auth.excluirConta(c, corpo.senha);
    return CERTO;
  },
  primeirosPassos: (c, { corpo }) => inicio.fazerPrimeirosPassos(c, corpo),
  baixarDados: (c) => baixarDados(c),
  restaurarDados: (c, { corpo }) => restaurarDados(c, corpo),

  // Início
  inicio: (c, { busca }) => inicio.verInicio(c, busca.mes),
  avisos: (c) => inicio.verAvisos(c),

  // Contas
  listarContas: (c) => contas.listarContas(c),
  criarConta: async (c, { corpo }) => ({ conta: await contas.criarConta(c, corpo) }),
  mudarConta: async (c, { parametros, corpo }) => ({ conta: await contas.mudarConta(c, parametros.id, corpo) }),
  apagarConta: async (c, { parametros, busca }) => ({ resultado: await contas.apagarConta(c, parametros.id, busca.moverPara) }),
  ajustarSaldo: (c, { parametros, corpo }) => contas.ajustarSaldo(c, parametros.id, corpo),
  extratoDaConta: (c, { parametros, busca }) => contas.extratoDaConta(c, parametros.id, busca.mes),
  transferir: async (c, { corpo }) => {
    const { doc, repetido } = await contas.transferir(c, corpo);
    return { lancamento: lancamentoParaApi(doc), repetido };
  },

  // Cartões
  listarCartoes: (c) => cartoes.listarCartoes(c),
  criarCartao: async (c, { corpo }) => ({ cartao: cartaoParaApi(await cartoes.criarCartao(c, corpo)) }),
  mudarCartao: async (c, { parametros, corpo }) => {
    const { cartao, movidas } = await cartoes.mudarCartao(c, parametros.id, corpo);
    return { cartao: cartaoParaApi(cartao), comprasMovidas: movidas };
  },
  apagarCartao: async (c, { parametros, busca }) => ({ resultado: await cartoes.apagarCartao(c, parametros.id, busca.moverPara) }),
  verFatura: (c, { parametros }) => cartoes.verFatura(c, parametros.id, parametros.ref),
  pagarFatura: async (c, { parametros, corpo }) => {
    const { doc, fatura, repetido } = await cartoes.pagarFatura(c, parametros.id, parametros.ref, corpo);
    return { pagamento: lancamentoParaApi(doc), fatura, repetido };
  },

  // Lançamentos
  listarLancamentos: (c, { busca }) => lancamentos.listarLancamentos(c, busca),
  criarLancamento: async (c, { corpo }) => gravados(await lancamentos.criarLancamento(c, corpo)),
  verLancamento: (c, { parametros }) => lancamentos.verLancamento(c, parametros.id),
  mudarLancamento: async (c, { parametros, corpo }) => gravados(await lancamentos.mudarLancamento(c, parametros.id, corpo)),
  apagarLancamento: (c, { parametros, busca }) => lancamentos.apagarLancamentos(c, [parametros.id], busca.escopo),
  desfazerLancamentos: async (c, { corpo }) => ({ restaurados: await lancamentos.desfazerApagar(c, corpo.desfazerId) }),
  mudarVariosLancamentos: (c, { corpo }) => lancamentos.mudarVarios(c, corpo),
  sugerirLancamento: (c, { busca }) => lancamentos.sugerir(c, busca),

  // Contas fixas, rendas e assinaturas
  listarRecorrencias: (c) => recorrencias.listarRecorrencias(c),
  criarRecorrencia: async (c, { corpo }) => ({ recorrencia: await recorrencias.criarRecorrencia(c, corpo) }),
  verRecorrencia: (c, { parametros }) => recorrencias.verRecorrencia(c, parametros.id),
  mudarRecorrencia: async (c, { parametros, corpo }) => ({ recorrencia: await recorrencias.mudarRecorrencia(c, parametros.id, corpo) }),
  apagarRecorrencia: async (c, { parametros, busca }) => {
    await recorrencias.apagarRecorrencia(c, parametros.id, busca.modo);
    return CERTO;
  },
  confirmarOcorrencia: async (c, { parametros, corpo }) => {
    const { doc, repetido } = await recorrencias.confirmarOcorrencia(c, parametros.id, parametros.ocorrencia, corpo);
    return { lancamento: lancamentoParaApi(doc), repetido };
  },
  mudarOcorrencia: async (c, { parametros, corpo }) => ({ recorrencia: await recorrencias.mudarOcorrencia(c, parametros.id, parametros.ocorrencia, corpo) }),
  pularOcorrencia: async (c, { parametros }) => ({ recorrencia: await recorrencias.pularOcorrencia(c, parametros.id, parametros.ocorrencia) }),
  voltarOcorrencia: async (c, { parametros }) => ({ recorrencia: await recorrencias.voltarOcorrencia(c, parametros.id, parametros.ocorrencia) }),

  // Categorias
  listarCategorias: (c) => categorias.listarCategorias(c),
  criarCategoria: async (c, { corpo }) => ({ categoria: categoriaParaApi(await categorias.criarCategoria(c, corpo)) }),
  mudarCategoria: async (c, { parametros, corpo }) => ({ categoria: categoriaParaApi(await categorias.mudarCategoria(c, parametros.id, corpo)) }),
  apagarCategoria: async (c, { parametros, busca }) => ({ resultado: await categorias.apagarCategoria(c, parametros.id, busca.moverPara) }),
  listarRegras: (c) => categorias.listarRegras(c),
  apagarRegra: async (c, { parametros }) => {
    await categorias.apagarRegra(c, parametros.id);
    return CERTO;
  },
  aplicarRegra: async (c, { corpo }) => ({ alterados: await categorias.aplicarRegra(c, corpo) }),

  // Planejamento
  planejamento: (c, { busca }) => planejamento.planejamento(c, busca.mes),
  mudarLimites: async (c, { corpo }) => {
    await planejamento.mudarLimites(c, corpo);
    return CERTO;
  },
  projecao: (c) => planejamento.projecao(c),
  calendario: (c, { busca }) => planejamento.calendario(c, busca.mes),
  simularCompra: (c, { corpo }) => planejamento.simularCompra(c, corpo),

  // Reservas
  listarReservas: (c) => reservas.listarReservas(c),
  criarReserva: async (c, { corpo }) => ({ reserva: reservaParaApi(await reservas.criarReserva(c, corpo), c.hoje) }),
  verReserva: (c, { parametros }) => reservas.verReserva(c, parametros.id),
  mudarReserva: async (c, { parametros, corpo }) => ({ reserva: reservaParaApi(await reservas.mudarReserva(c, parametros.id, corpo), c.hoje) }),
  apagarReserva: async (c, { parametros }) => {
    await reservas.apagarReserva(c, parametros.id);
    return CERTO;
  },
  moverReserva: async (c, { parametros, corpo }) => {
    const { reserva, movimento, repetido } = await reservas.moverReserva(c, parametros.id, corpo);
    return { reserva: reservaParaApi(reserva, c.hoje), movimento: movimentoParaApi(movimento), repetido };
  },
  apagarMovimentoDeReserva: async (c, { parametros }) => ({ reserva: reservaParaApi(await reservas.apagarMovimento(c, parametros.id, parametros.movimentoId), c.hoje) }),

  // Empréstimos
  listarEmprestimos: (c) => emprestimos.listarEmprestimos(c),
  criarEmprestimo: async (c, { corpo }) => ({ emprestimo: await emprestimos.criarEmprestimo(c, corpo) }),
  verEmprestimo: (c, { parametros }) => emprestimos.verEmprestimo(c, parametros.id),
  mudarEmprestimo: async (c, { parametros, corpo }) => ({ emprestimo: await emprestimos.mudarEmprestimo(c, parametros.id, corpo) }),
  apagarEmprestimo: async (c, { parametros }) => {
    await emprestimos.apagarEmprestimo(c, parametros.id);
    return CERTO;
  },
  pagarEmprestimo: async (c, { parametros, corpo }) => {
    const { emprestimo, pagamento, repetido } = await emprestimos.pagarEmprestimo(c, parametros.id, corpo);
    return { emprestimo, pagamento: lancamentoParaApi(pagamento), repetido };
  },

  // Análises
  analises: (c, { busca }) => verAnalises(c, busca.mes, busca.meses),

  // Assistente
  conversa: (c, { busca }) => conversa.verConversa(c, busca.antesDe),
  enviarMensagem: (c, { corpo }) => conversa.enviarMensagem(c, corpo),
  apagarConversa: async (c) => {
    await conversa.apagarConversa(c);
    return CERTO;
  },
  confirmarProposta: (c, { parametros, corpo }) => conversa.confirmarProposta(c, parametros.id, corpo.dados ?? null),
  descartarProposta: (c, { parametros }) => conversa.descartarProposta(c, parametros.id),
  lerFrase: (c, { corpo }) => conversa.lerFrase(c, corpo.texto),

  // Importar
  analisarArquivo: (c, { corpo }) => importacao.analisarArquivo(c, corpo),
  importar: (c, { corpo }) => importacao.importar(c, corpo),
  listarImportacoes: (c) => importacao.listarImportacoes(c),
  desfazerImportacao: (c, { parametros }) => importacao.desfazerImportacao(c, parametros.id),

  // Exportar e planilha viva
  exportar: async (c, { busca, resposta }) => {
    const { nome, csv, linhas } = await exportar.exportar(c, busca);
    if (csv !== null) {
      resposta.cabecalho('content-type', CSV);
      resposta.cabecalho('content-disposition', `attachment; filename="${nome}"`);
    }
    return linhas;
  },
  estadoDaPlanilha: (c) => exportar.estadoDaPlanilha(c),
  criarPlanilha: (c, { urlDaApi }) => exportar.criarPlanilha(c, urlDaApi),
  apagarPlanilha: async (c) => {
    await exportar.apagarPlanilha(c);
    return CERTO;
  },
  lerPlanilha: async (_, { app, parametros, ip, resposta }) => {
    const csv = await exportar.lerPlanilha(app, parametros.arquivo, ip);
    resposta.cabecalho('content-type', CSV);
    return csv;
  },

  // Registro automático
  listarChaves: (c) => captura.listarChaves(c),
  criarChave: (c, { corpo, urlDaApi }) => captura.criarChave(c, corpo.nome, urlDaApi),
  apagarChave: async (c, { parametros }) => {
    await captura.apagarChave(c, parametros.id);
    return CERTO;
  },
  testarCaptura: (c, { corpo }) => captura.testarCaptura(c, corpo),
  capturar: (c, { corpo }) => captura.capturar(c, corpo),
};
