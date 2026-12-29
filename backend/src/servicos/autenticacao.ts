import type { SessaoDoc, UsuarioDoc } from '../banco/documentos.ts';
import { dadosDaPessoa } from '../banco/escopo.ts';
import type { App, Contexto } from '../contexto.ts';
import type { Pessoa } from '../contrato/index.ts';
import { fusoValido, hojeNoFuso } from '../dominio/datas.ts';
import { ErroDaApi, conflito, ehRepetido, invalido, naoEncontrada } from '../util/erros.ts';
import { hashDoSegredo, limparCodigo, novoCodigoDeRecuperacao, novoId, novoSegredo } from '../util/ids.ts';
import { conferirSenha, gerarHash, hashFalso, senhaFraca } from '../util/senha.ts';
import { criarDadosIniciais } from './cadastro.ts';
import { emailDeRedefinicao } from './email.ts';

const HORA = 3_600_000;
const DIA = 24 * HORA;
const VALIDADE_DA_SESSAO = 30 * DIA;
/** Só grava "usada em" a cada 6 horas: senão todo pedido viraria uma gravação. */
const RENOVAR_A_CADA = 6 * HORA;
const VALIDADE_DO_LINK = 30 * 60_000;
export const FUSO_PADRAO = 'America/Sao_Paulo';
const MAXIMO_DE_SESSOES = 30;

const LIMITES = {
  entrarPorIp: { maximo: 40, janela: 900 },
  entrarPorContaEIp: { maximo: 10, janela: 900 },
  entrarPorConta: { maximo: 60, janela: 3600 },
  cadastrar: { maximo: 10, janela: 3600 },
  recuperarPorIp: { maximo: 15, janela: 3600 },
  // Maior que o limite por IP: senão uma pessoa só travaria a recuperação de outra.
  recuperarPorConta: { maximo: 40, janela: 3600 },
  emailPorConta: { maximo: 3, janela: 3600 },
  senhaDaPessoa: { maximo: 10, janela: 900 },
  chaveErrada: { maximo: 20, janela: 900 },
  chave: { maximo: 60, janela: 300 },
  pessoa: { maximo: 300, janela: 60 },
} as const;

/** O mesmo e-mail escrito de outro jeito é a mesma conta. */
export const normalizarEmail = (email: string): string => email.normalize('NFKC').trim().toLowerCase();

export function pessoaParaApi(p: UsuarioDoc, agora: Date): Pessoa {
  return {
    id: p._id,
    nome: p.nome,
    email: p.email,
    hoje: hojeNoFuso(agora, p.fuso),
    fuso: p.fuso,
    tema: p.tema,
    mesDoCartao: p.mes_do_cartao,
    esconderValores: p.esconder_valores,
    contaPadraoId: p.conta_padrao_id,
    primeirosPassosFeitos: p.primeiros_passos_feitos,
    criadaEm: p.criado_em.toISOString(),
  };
}

const naoEntrou = (): ErroDaApi => new ErroDaApi(401, 'nao_entrou', 'Sua sessão terminou. Entre de novo.');

export function montarContexto(app: App, pessoa: UsuarioDoc, sessaoId: string | null): Contexto {
  const agora = app.agora();
  return { app, pessoa, sessaoId, agora, hoje: hojeNoFuso(agora, pessoa.fuso), d: app.banco.dados(pessoa._id) };
}

export async function contextoDaSessao(app: App, token: string | null): Promise<Contexto> {
  if (!token) throw naoEntrou();
  const achada = await app.banco.acessos.sessaoPorToken(hashDoSegredo(token));
  const agora = app.agora();
  if (!achada || achada.sessao.expira_em <= agora) throw naoEntrou();
  const { sessao, pessoa } = achada;
  app.limitador.gastar(`pessoa:${pessoa._id}`, LIMITES.pessoa);
  if (agora.getTime() - sessao.usado_em.getTime() > RENOVAR_A_CADA) {
    await app.banco.acessos.renovarSessao(sessao._id, agora, new Date(agora.getTime() + VALIDADE_DA_SESSAO));
  }
  return montarContexto(app, pessoa, sessao._id);
}

export async function contextoDaChave(app: App, chave: string | null, ip: string): Promise<Contexto> {
  const errada = () => new ErroDaApi(401, 'nao_entrou', 'Chave inválida. Crie outra no app, em Registro automático.');
  app.limitador.conferir(`chave-errada:${ip}`, LIMITES.chaveErrada);
  if (chave) {
    const hash = hashDoSegredo(chave);
    app.limitador.gastar(`chave:${hash}`, LIMITES.chave);
    const pessoa = await app.banco.acessos.pessoaDaChave(hash, app.agora());
    if (pessoa) return montarContexto(app, pessoa, null);
  }
  app.limitador.gastar(`chave-errada:${ip}`, LIMITES.chaveErrada);
  throw errada();
}

function nomeDoAparelho(informado: string | undefined, navegador: string): string {
  if (informado) return informado;
  const sistema = /iPhone/.test(navegador)
    ? 'iPhone'
    : /iPad/.test(navegador)
      ? 'iPad'
      : /Android/.test(navegador)
        ? 'Android'
        : /Windows/.test(navegador)
          ? 'Windows'
          : /Mac OS X/.test(navegador)
            ? 'Mac'
            : /Linux/.test(navegador)
              ? 'Linux'
              : null;
  const programa = /Edg\//.test(navegador)
    ? 'Edge'
    : /OPR\//.test(navegador)
      ? 'Opera'
      : /SamsungBrowser/.test(navegador)
        ? 'Samsung Internet'
        : /Firefox|FxiOS/.test(navegador)
          ? 'Firefox'
          : /Chrome|CriOS/.test(navegador)
            ? 'Chrome'
            : /Safari/.test(navegador)
              ? 'Safari'
              : null;
  return [programa, sistema].filter(Boolean).join(' em ') || 'Aparelho desconhecido';
}

interface DeOnde {
  ip: string;
  navegador: string;
  aparelho?: string | undefined;
}

function novaSessao(usuarioId: string, deOnde: DeOnde, agora: Date): { token: string; doc: SessaoDoc } {
  const token = novoSegredo();
  return {
    token,
    doc: {
      _id: novoId(),
      usuario_id: usuarioId,
      token_hash: hashDoSegredo(token),
      aparelho: nomeDoAparelho(deOnde.aparelho, deOnde.navegador),
      criado_em: agora,
      usado_em: agora,
      expira_em: new Date(agora.getTime() + VALIDADE_DA_SESSAO),
    },
  };
}

function exigirSenhaBoa(campo: string, senha: string, pessoa: { nome?: string; email?: string }): void {
  if (senhaFraca(senha, pessoa)) {
    throw invalido({ [campo]: 'Essa senha é muito fácil de adivinhar. Tente juntar duas ou três palavras que só você ligaria.' });
  }
}

export async function cadastrar(
  app: App,
  dados: { nome: string; email: string; senha: string; fuso?: string | undefined },
  deOnde: DeOnde,
): Promise<{ token: string; expiraEm: string; pessoa: Pessoa; codigoRecuperacao: string }> {
  if (!app.config.cadastroAberto) {
    throw new ErroDaApi(403, 'cadastro_fechado', 'Este site não está aceitando contas novas agora.');
  }
  exigirSenhaBoa('senha', dados.senha, dados);
  app.limitador.gastar(`cadastrar:${deOnde.ip}`, LIMITES.cadastrar);
  const emailNormalizado = normalizarEmail(dados.email);
  const jaExiste = () => new ErroDaApi(409, 'email_em_uso', 'Já existe uma conta com este e-mail. Entre ou recupere a senha.', { campos: { email: 'Já existe uma conta com este e-mail.' } });
  // Confere antes para não gastar a conta pesada da senha. O índice único garante de verdade.
  if (await app.banco.acessos.pessoaPorEmail(emailNormalizado)) throw jaExiste();

  const codigo = novoCodigoDeRecuperacao();
  const senhaHash = await gerarHash(dados.senha, app.config.custoDaSenha);
  const agora = app.agora();
  const fuso = dados.fuso && fusoValido(dados.fuso) ? dados.fuso : FUSO_PADRAO;
  const id = novoId();
  const contaId = novoId();
  const pessoa: UsuarioDoc = {
    _id: id,
    nome: dados.nome,
    email: dados.email,
    email_normalizado: emailNormalizado,
    senha_hash: senhaHash,
    codigo_recuperacao_hash: hashDoSegredo(limparCodigo(codigo)),
    fuso,
    // A cara do app é escura. Claro e automático ficam nas configurações.
    tema: 'escuro',
    mes_do_cartao: 'compra',
    esconder_valores: false,
    conta_padrao_id: contaId,
    primeiros_passos_feitos: false,
    recorrencias_processadas_em: null,
    recorrencias_versao: 0,
    criado_em: agora,
    atualizado_em: agora,
  };
  const sessao = novaSessao(id, deOnde, agora);
  try {
    await app.banco.transacao(async (t) => {
      await t.acessos.criarPessoa(pessoa);
      await criarDadosIniciais(t.dados(id), { contaId, hoje: hojeNoFuso(agora, fuso), agora });
      await t.acessos.criarSessao(sessao.doc);
    });
  } catch (erro) {
    if (ehRepetido(erro)) throw jaExiste();
    throw erro;
  }
  return { token: sessao.token, expiraEm: sessao.doc.expira_em.toISOString(), pessoa: pessoaParaApi(pessoa, agora), codigoRecuperacao: codigo };
}

export async function entrar(
  app: App,
  dados: { email: string; senha: string },
  deOnde: DeOnde,
): Promise<{ token: string; expiraEm: string; pessoa: Pessoa }> {
  const email = normalizarEmail(dados.email);
  const chaves = { ip: `entrar-ip:${deOnde.ip}`, juntos: `entrar:${email}:${deOnde.ip}`, conta: `entrar-conta:${email}` };
  // Conta antes de conferir a senha: muitas tentativas mandadas juntas também param no limite.
  app.limitador.gastar(chaves.ip, LIMITES.entrarPorIp);
  app.limitador.gastar(chaves.juntos, LIMITES.entrarPorContaEIp);
  app.limitador.gastar(chaves.conta, LIMITES.entrarPorConta);

  const pessoa = await app.banco.acessos.pessoaPorEmail(email);
  // E-mail que não existe gasta o mesmo tempo e recebe a mesma resposta.
  const certa = await conferirSenha(dados.senha, pessoa?.senha_hash ?? (await hashFalso(app.config.custoDaSenha)));
  if (!pessoa || !certa) throw new ErroDaApi(401, 'login_invalido', 'E-mail ou senha não conferem. Confira e tente de novo.');
  app.limitador.limpar(chaves.juntos);
  app.limitador.devolver(chaves.conta, LIMITES.entrarPorConta);
  return abrirSessao(app, pessoa, deOnde);
}

async function abrirSessao(app: App, pessoa: UsuarioDoc, deOnde: DeOnde): Promise<{ token: string; expiraEm: string; pessoa: Pessoa }> {
  const agora = app.agora();
  const { token, doc } = novaSessao(pessoa._id, deOnde, agora);
  await app.banco.acessos.criarSessao(doc);
  const antigas = (await app.banco.acessos.sessoesDaPessoa(pessoa._id, agora)).slice(MAXIMO_DE_SESSOES);
  for (const s of antigas) await app.banco.acessos.apagarSessao(pessoa._id, s._id);
  return { token, expiraEm: doc.expira_em.toISOString(), pessoa: pessoaParaApi(pessoa, agora) };
}

/** Pede a senha de novo antes de uma mudança séria. */
export async function exigirSenha(c: Contexto, senha: string, campo = 'senha'): Promise<void> {
  const chave = `senha:${c.pessoa._id}`;
  c.app.limitador.gastar(chave, LIMITES.senhaDaPessoa);
  if (await conferirSenha(senha, c.pessoa.senha_hash)) {
    c.app.limitador.limpar(chave);
    return;
  }
  throw new ErroDaApi(400, 'senha_errada', 'A senha atual não confere.', { campos: { [campo]: 'A senha atual não confere.' } });
}

export async function trocarSenha(c: Contexto, senhaAtual: string, novaSenha: string): Promise<void> {
  exigirSenhaBoa('novaSenha', novaSenha, c.pessoa);
  await exigirSenha(c, senhaAtual, 'senhaAtual');
  const hash = await gerarHash(novaSenha, c.app.config.custoDaSenha);
  await c.app.banco.transacao(async (t) => {
    await t.acessos.mudarPessoa(c.pessoa._id, { $set: { senha_hash: hash, atualizado_em: c.agora } });
    await t.acessos.apagarOutrasSessoes(c.pessoa._id, c.sessaoId);
    await t.acessos.apagarTokens(c.pessoa._id);
  });
}

export async function gerarOutroCodigo(c: Contexto, senha: string): Promise<string> {
  await exigirSenha(c, senha);
  const codigo = novoCodigoDeRecuperacao();
  await c.app.banco.acessos.mudarPessoa(c.pessoa._id, { $set: { codigo_recuperacao_hash: hashDoSegredo(limparCodigo(codigo)), atualizado_em: c.agora } });
  return codigo;
}

const codigoInvalido = () => new ErroDaApi(400, 'codigo_invalido', 'E-mail ou código de recuperação não conferem.', { campos: { codigo: 'Confira o código e o e-mail.' } });

/** Senha nova, código novo e todas as outras sessões encerradas. */
async function redefinir(app: App, pessoa: UsuarioDoc, novaSenha: string, deOnde: DeOnde, peloCodigo: boolean) {
  const hash = await gerarHash(novaSenha, app.config.custoDaSenha);
  const codigo = peloCodigo ? novoCodigoDeRecuperacao() : null;
  const agora = app.agora();
  await app.banco.transacao(async (t) => {
    const mudou = await t.acessos.mudarPessoa(
      pessoa._id,
      { $set: { senha_hash: hash, atualizado_em: agora, ...(codigo ? { codigo_recuperacao_hash: hashDoSegredo(limparCodigo(codigo)) } : {}) } },
      // O mesmo código em dois pedidos juntos: só o primeiro vale.
      codigo ? { codigo_recuperacao_hash: pessoa.codigo_recuperacao_hash } : null,
    );
    if (!mudou) throw codigoInvalido();
    await t.acessos.apagarOutrasSessoes(pessoa._id, null);
    await t.acessos.apagarTokens(pessoa._id);
  });
  return { ...(await abrirSessao(app, pessoa, deOnde)), codigo };
}

export async function recuperarComCodigo(app: App, dados: { email: string; codigo: string; novaSenha: string }, deOnde: DeOnde) {
  const email = normalizarEmail(dados.email);
  app.limitador.gastar(`recuperar-ip:${deOnde.ip}`, LIMITES.recuperarPorIp);
  app.limitador.gastar(`recuperar:${email}`, LIMITES.recuperarPorConta);
  const pessoa = await app.banco.acessos.pessoaPorEmail(email);
  // Comparar hashes de um código com quase 100 bits não entrega nada pelo tempo.
  if (!pessoa || pessoa.codigo_recuperacao_hash !== hashDoSegredo(limparCodigo(dados.codigo))) {
    throw codigoInvalido();
  }
  exigirSenhaBoa('novaSenha', dados.novaSenha, pessoa);
  const { codigo, ...sessao } = await redefinir(app, pessoa, dados.novaSenha, deOnde, true);
  return { ...sessao, codigoRecuperacao: codigo ?? '' };
}

/** A resposta é a mesma exista ou não a conta. O envio acontece depois, sem segurar o pedido. */
export function pedirEmailDeSenha(app: App, emailPedido: string, deOnde: DeOnde): void {
  const enviar = app.enviarEmail;
  const urlDoApp = app.config.urlDoApp;
  if (!enviar || !urlDoApp) {
    throw new ErroDaApi(404, 'recurso_desligado', 'Este site não envia e-mail. Use o código de recuperação que apareceu quando você criou a conta.');
  }
  const email = normalizarEmail(emailPedido);
  app.limitador.gastar(`recuperar-ip:${deOnde.ip}`, LIMITES.recuperarPorIp);
  app.limitador.gastar(`email:${email}`, LIMITES.emailPorConta);
  void (async () => {
    const pessoa = await app.banco.acessos.pessoaPorEmail(email);
    if (!pessoa) return;
    const token = novoSegredo();
    const agora = app.agora();
    await app.banco.acessos.criarToken({
      _id: novoId(),
      usuario_id: pessoa._id,
      tipo: 'redefinir_senha',
      token_hash: hashDoSegredo(token),
      criado_em: agora,
      expira_em: new Date(agora.getTime() + VALIDADE_DO_LINK),
    });
    await enviar(emailDeRedefinicao({ para: pessoa.email, nome: pessoa.nome, link: `${urlDoApp}/#/redefinir-senha?token=${token}`, app: app.config.email?.nome ?? 'Controle de Gastos' }));
  })().catch((erro: unknown) => app.log.error({ motivo: (erro as Error).name }, 'não consegui enviar o e-mail de senha'));
}

export async function redefinirComLink(app: App, dados: { token: string; novaSenha: string }, deOnde: DeOnde) {
  app.limitador.gastar(`recuperar-ip:${deOnde.ip}`, LIMITES.recuperarPorIp);
  exigirSenhaBoa('novaSenha', dados.novaSenha, {});
  const token = await app.banco.acessos.gastarToken(hashDoSegredo(dados.token), 'redefinir_senha', app.agora());
  const pessoa = token ? await app.banco.acessos.pessoaPorId(token.usuario_id) : null;
  if (!pessoa) throw new ErroDaApi(400, 'codigo_invalido', 'Este link já foi usado ou passou dos 30 minutos. Peça outro.');
  const { codigo: _, ...sessao } = await redefinir(app, pessoa, dados.novaSenha, deOnde, false);
  return sessao;
}

export async function listarSessoes(c: Contexto) {
  const sessoes = await c.app.banco.acessos.sessoesDaPessoa(c.pessoa._id, c.agora);
  return sessoes.map((s) => ({
    id: s._id,
    aparelho: s.aparelho,
    criadaEm: s.criado_em.toISOString(),
    usadaEm: s.usado_em.toISOString(),
    atual: s._id === c.sessaoId,
  }));
}

export async function encerrarSessao(c: Contexto, id: string): Promise<void> {
  if (!(await c.app.banco.acessos.apagarSessao(c.pessoa._id, id))) throw naoEncontrada('Essa sessão');
}

export async function mudarEmail(c: Contexto, email: string, senha: string): Promise<Pessoa> {
  await exigirSenha(c, senha);
  const normalizado = normalizarEmail(email);
  try {
    const nova = await c.app.banco.acessos.mudarPessoa(c.pessoa._id, { $set: { email, email_normalizado: normalizado, atualizado_em: c.agora } });
    if (!nova) throw naoEntrou();
    await c.app.banco.acessos.apagarTokens(c.pessoa._id);
    return pessoaParaApi(nova, c.agora);
  } catch (erro) {
    if (ehRepetido(erro)) throw new ErroDaApi(409, 'email_em_uso', 'Já existe uma conta com este e-mail.', { campos: { email: 'Já existe uma conta com este e-mail.' } });
    throw erro;
  }
}

export async function mudarPerfil(
  c: Contexto,
  dados: {
    nome?: string | undefined;
    fuso?: string | undefined;
    tema?: UsuarioDoc['tema'] | undefined;
    mesDoCartao?: UsuarioDoc['mes_do_cartao'] | undefined;
    esconderValores?: boolean | undefined;
    contaPadraoId?: string | undefined;
    primeirosPassosFeitos?: boolean | undefined;
  },
): Promise<Pessoa> {
  if (dados.fuso !== undefined && !fusoValido(dados.fuso)) throw invalido({ fuso: 'Não conheço esse fuso horário.' });
  if (dados.contaPadraoId !== undefined) {
    const conta = await c.d.contas.porId(dados.contaPadraoId);
    if (!conta) throw naoEncontrada('Essa conta');
    if (conta.arquivada) throw conflito('Essa conta está arquivada. Reative antes de usar como principal.');
  }
  const mudanca: Partial<UsuarioDoc> = { atualizado_em: c.agora };
  if (dados.nome !== undefined) mudanca.nome = dados.nome;
  if (dados.fuso !== undefined) mudanca.fuso = dados.fuso;
  if (dados.tema !== undefined) mudanca.tema = dados.tema;
  if (dados.mesDoCartao !== undefined) mudanca.mes_do_cartao = dados.mesDoCartao;
  if (dados.esconderValores !== undefined) mudanca.esconder_valores = dados.esconderValores;
  if (dados.contaPadraoId !== undefined) mudanca.conta_padrao_id = dados.contaPadraoId;
  if (dados.primeirosPassosFeitos !== undefined) mudanca.primeiros_passos_feitos = dados.primeirosPassosFeitos;
  const nova = await c.app.banco.acessos.mudarPessoa(c.pessoa._id, { $set: mudanca });
  if (!nova) throw naoEntrou();
  return pessoaParaApi(nova, c.agora);
}

export async function excluirConta(c: Contexto, senha: string): Promise<void> {
  await exigirSenha(c, senha);
  await c.app.banco.transacao((t) => t.acessos.excluirPessoa(c.pessoa._id, t.sessao));
}

/** Para testes e para a conta de demonstração: abre os dados sem passar pelo login. */
export const dadosPara = dadosDaPessoa;
