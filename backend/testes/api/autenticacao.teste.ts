import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { conferirSenha, gerarHash } from '../../src/util/senha.ts';
import { AGORA, type Api, Cliente, SENHA, abrirApi } from '../apoio/api.ts';

let api: Api;
beforeAll(async () => {
  api = await abrirApi();
});
afterAll(() => api.fechar());

const outraSenha = 'cavalo azul na varanda';

describe('cadastro', () => {
  it('cria a conta, já entra e deixa tudo pronto para usar', async () => {
    const r = await api.visitante.certo('cadastrar', {
      corpo: { nome: '  Ana   Maria ', email: 'Ana.Maria@Exemplo.com ', senha: SENHA, fuso: 'America/Manaus', aparelho: 'Celular da Ana' },
    });
    expect(r.pessoa).toMatchObject({ nome: 'Ana Maria', email: 'Ana.Maria@Exemplo.com', fuso: 'America/Manaus', hoje: '2026-12-28', tema: 'escuro', primeirosPassosFeitos: false });
    expect(r.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(r.codigoRecuperacao.length).toBeGreaterThan(18);

    const ana = new Cliente(api.servidor, r.token);
    const { contas } = await ana.certo('listarContas');
    expect(contas).toHaveLength(1);
    expect(contas[0]).toMatchObject({ id: r.pessoa.contaPadraoId, padrao: true, saldo: 0 });
    const { categorias } = await ana.certo('listarCategorias');
    expect(categorias.filter((c) => c.tipo === 'despesa').length).toBeGreaterThan(15);
    expect(categorias.filter((c) => c.tipo === 'receita').length).toBeGreaterThan(4);
    const { sessoes } = await ana.certo('listarSessoes');
    expect(sessoes).toEqual([expect.objectContaining({ aparelho: 'Celular da Ana', atual: true })]);
  });

  it('não aceita o mesmo e-mail duas vezes, nem com maiúsculas, nem ao mesmo tempo', async () => {
    const email = `dupla-${randomUUID()}@exemplo.com`;
    const corpo = { nome: 'Dupla', email, senha: SENHA };
    const respostas = await Promise.all([1, 2, 3].map(() => api.visitante.pedir('cadastrar', { corpo })));
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    const erro = await api.visitante.erro('cadastrar', 409, 'email_em_uso', { corpo: { ...corpo, email: email.toUpperCase() } });
    expect(erro.campos).toHaveProperty('email');
    // Quem perdeu a corrida não deixou nada pela metade.
    const sobras = await api.app.banco.db.collection('contas').countDocuments({});
    const pessoas = await api.app.banco.db.collection('usuarios').countDocuments({});
    expect(sobras).toBe(pessoas);
  });

  it('explica em português o que falta', async () => {
    const vazio = await api.visitante.erro('cadastrar', 400, 'dados_invalidos', { corpo: {} });
    expect(vazio.campos).toMatchObject({ nome: 'Preencha este campo.', email: 'Preencha este campo.', senha: 'Preencha este campo.' });
    const torto = await api.visitante.erro('cadastrar', 400, 'dados_invalidos', { corpo: { nome: 'Ana', email: 'ana@', senha: '123' } });
    expect(torto.campos).toMatchObject({ email: expect.stringContaining('nome@site.com'), senha: expect.stringContaining('8') });
  });

  it('recusa senha fácil', async () => {
    for (const senha of ['12345678', 'password', 'senha123', 'aaaaaaaa', 'joaquina']) {
      const erro = await api.visitante.erro('cadastrar', 400, 'dados_invalidos', { corpo: { nome: 'Joaquina', email: `${randomUUID()}@exemplo.com`, senha } });
      expect(erro.campos?.senha, senha).toContain('fácil');
    }
  });

  it('com o cadastro fechado, quem já tem conta continua entrando', async () => {
    const ana = await api.gente();
    api.app.config.cadastroAberto = false;
    try {
      expect((await api.visitante.certo('configuracaoPublica')).cadastroAberto).toBe(false);
      await api.visitante.erro('cadastrar', 403, 'cadastro_fechado', { corpo: { nome: 'Nova', email: 'nova@exemplo.com', senha: SENHA } });
      await api.visitante.certo('entrar', { corpo: { email: ana.email, senha: SENHA } });
    } finally {
      api.app.config.cadastroAberto = true;
    }
  });
});

describe('entrar e sair', () => {
  it('a mesma mensagem para e-mail que não existe e senha errada', async () => {
    const ana = await api.gente();
    const errada = await api.visitante.erro('entrar', 401, 'login_invalido', { corpo: { email: ana.email, senha: 'errada-123' } });
    const semConta = await api.visitante.erro('entrar', 401, 'login_invalido', { corpo: { email: 'ninguem@exemplo.com', senha: 'errada-123' } });
    expect(errada).toEqual(semConta);
  });

  it('sair encerra só esta sessão', async () => {
    const ana = await api.gente();
    const { token } = await api.visitante.certo('entrar', { corpo: { email: ` ${ana.email.toUpperCase()}`, senha: SENHA } });
    const outra = new Cliente(api.servidor, token);
    await outra.certo('sair');
    await outra.erro('eu', 401, 'nao_entrou');
    await ana.certo('eu');
  });

  it('sem token, com token inventado ou torto: 401', async () => {
    await api.visitante.erro('inicio', 401, 'nao_entrou');
    for (const token of ['x'.repeat(43), 'curto', '{"$gt":""}']) await new Cliente(api.servidor, token).erro('inicio', 401, 'nao_entrou');
  });

  it('a sessão vale 30 dias sem uso, e usar renova', async () => {
    const ana = await api.gente();
    const DIA = 86_400_000;
    api.avancar(20 * DIA);
    await ana.certo('eu');
    api.avancar(20 * DIA);
    await ana.certo('eu');
    api.avancar(31 * DIA);
    await ana.erro('eu', 401, 'nao_entrou');
    api.em(AGORA);
  });

  it('o banco guarda só o hash do token, da senha e do código', async () => {
    const ana = await api.gente();
    const usuario = await api.app.banco.db.collection('usuarios').findOne({ email: ana.email });
    const sessao = await api.app.banco.db.collection('sessoes').findOne({ usuario_id: usuario?._id });
    const tudo = JSON.stringify([usuario, sessao]);
    for (const segredo of [ana.token, SENHA, ana.codigoRecuperacao, ana.codigoRecuperacao.replace(/-/g, '')]) expect(tudo).not.toContain(segredo);
    expect(usuario?.['senha_hash']).toMatch(/^scrypt\$/);
  });

  it('lista os aparelhos, encerra um e encerra os outros', async () => {
    const ana = await api.gente();
    const navegadores = [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0',
    ];
    const outros: Cliente[] = [];
    for (const n of navegadores) {
      const v = new Cliente(api.servidor);
      v.cabecalhos = { 'user-agent': n };
      v.token = (await v.certo('entrar', { corpo: { email: ana.email, senha: SENHA } })).token;
      outros.push(v);
    }
    const { sessoes } = await ana.certo('listarSessoes');
    expect(sessoes.map((s) => s.aparelho)).toEqual(expect.arrayContaining(['Safari em iPhone', 'Chrome em Android', 'Edge em Windows']));
    expect(sessoes.filter((s) => s.atual)).toHaveLength(1);

    const doIphone = sessoes.find((s) => s.aparelho === 'Safari em iPhone');
    await ana.certo('encerrarSessao', { parametros: { id: doIphone?.id ?? '' } });
    await outros[0]?.erro('eu', 401, 'nao_entrou');
    await ana.erro('encerrarSessao', 404, 'nao_encontrado', { parametros: { id: doIphone?.id ?? '' } });

    expect(await ana.certo('encerrarOutrasSessoes')).toEqual({ encerradas: 2 });
    await outros[1]?.erro('eu', 401, 'nao_entrou');
    await ana.certo('eu');
  });
});

describe('senha', () => {
  it('trocar pede a atual, encerra as outras sessões e mantém esta', async () => {
    const ana = await api.gente();
    const outra = new Cliente(api.servidor, (await api.visitante.certo('entrar', { corpo: { email: ana.email, senha: SENHA } })).token);
    const erro = await ana.erro('trocarSenha', 400, 'senha_errada', { corpo: { senhaAtual: 'errada-123', novaSenha: outraSenha } });
    expect(erro.campos).toHaveProperty('senhaAtual');
    await ana.certo('trocarSenha', { corpo: { senhaAtual: SENHA, novaSenha: outraSenha } });
    await outra.erro('eu', 401, 'nao_entrou');
    await ana.certo('eu');
    await api.visitante.erro('entrar', 401, 'login_invalido', { corpo: { email: ana.email, senha: SENHA } });
    await api.visitante.certo('entrar', { corpo: { email: ana.email, senha: outraSenha } });
  });

  it('o código de recuperação troca a senha, vale uma vez e encerra tudo', async () => {
    const ana = await api.gente();
    const corpo = { email: ana.email, codigo: ana.codigoRecuperacao.toLowerCase().replace(/-/g, ' '), novaSenha: outraSenha };
    await api.visitante.erro('recuperarComCodigo', 400, 'codigo_invalido', { corpo: { ...corpo, codigo: 'AAAAA-AAAAA-AAAAA-AAAAA' } });
    await api.visitante.erro('recuperarComCodigo', 400, 'codigo_invalido', { corpo: { ...corpo, email: 'outra@exemplo.com' } });
    const r = await api.visitante.certo('recuperarComCodigo', { corpo });
    expect(r.codigoRecuperacao).not.toBe(ana.codigoRecuperacao);
    await ana.erro('eu', 401, 'nao_entrou');
    await new Cliente(api.servidor, r.token).certo('eu');
    await api.visitante.erro('recuperarComCodigo', 400, 'codigo_invalido', { corpo });
    await api.visitante.certo('entrar', { corpo: { email: ana.email, senha: outraSenha } });
  });

  it('o mesmo código em dois pedidos juntos vale para um só, e o código novo mostrado é o que fica', async () => {
    const ana = await api.gente();
    const corpo = { email: ana.email, codigo: ana.codigoRecuperacao, novaSenha: outraSenha };
    const respostas = await Promise.all([1, 2, 3].map((n) => api.visitante.pedir('recuperarComCodigo', { corpo: { ...corpo, novaSenha: `${outraSenha}-${n}` } })));
    expect(respostas.map((r) => r.status).sort()).toEqual([200, 400, 400]);
    const certa = respostas.findIndex((r) => r.status === 200);
    const { codigoRecuperacao } = respostas[certa]?.corpo as { codigoRecuperacao: string };
    await api.visitante.certo('entrar', { corpo: { email: ana.email, senha: `${outraSenha}-${certa + 1}` } });
    await api.visitante.certo('recuperarComCodigo', { corpo: { ...corpo, codigo: codigoRecuperacao } });
  });

  it('gerar outro código aposenta o anterior', async () => {
    const ana = await api.gente();
    await ana.erro('gerarCodigoDeRecuperacao', 400, 'senha_errada', { corpo: { senha: 'errada-123' } });
    const { codigoRecuperacao } = await ana.certo('gerarCodigoDeRecuperacao', { corpo: { senha: SENHA } });
    await api.visitante.erro('recuperarComCodigo', 400, 'codigo_invalido', { corpo: { email: ana.email, codigo: ana.codigoRecuperacao, novaSenha: outraSenha } });
    await api.visitante.certo('recuperarComCodigo', { corpo: { email: ana.email, codigo: codigoRecuperacao, novaSenha: outraSenha } });
  });

  it('por e-mail: link de uso único que vale 30 minutos', async () => {
    const ana = await api.gente('Ana <b>');
    await api.visitante.certo('esqueciSenha', { corpo: { email: 'ninguem@exemplo.com' } });
    await api.visitante.certo('esqueciSenha', { corpo: { email: ana.email } });
    await expect.poll(() => api.emails.filter((e) => e.para === ana.email).length).toBe(1);
    expect(api.emails.some((e) => e.para === 'ninguem@exemplo.com')).toBe(false);
    const email = api.emails.find((e) => e.para === ana.email);
    expect(email?.html).not.toContain('<b>');
    const tirar = (t = '') => /https:\/\/exemplo\.github\.io\/app\/#\/redefinir-senha\?token=([\w-]+)/.exec(t)?.[1] ?? '';
    const token = tirar(email?.texto);
    expect(token).toHaveLength(43);

    // Senha fraca não gasta o link.
    await api.visitante.erro('redefinirSenha', 400, 'dados_invalidos', { corpo: { token, novaSenha: '12345678' } });
    const nova = await api.visitante.certo('redefinirSenha', { corpo: { token, novaSenha: outraSenha } });
    await new Cliente(api.servidor, nova.token).certo('eu');
    await ana.erro('eu', 401, 'nao_entrou');
    await api.visitante.erro('redefinirSenha', 400, 'codigo_invalido', { corpo: { token, novaSenha: outraSenha } });

    await api.visitante.certo('esqueciSenha', { corpo: { email: ana.email } });
    await expect.poll(() => api.emails.filter((e) => e.para === ana.email).length).toBe(2);
    api.avancar(31 * 60_000);
    await api.visitante.erro('redefinirSenha', 400, 'codigo_invalido', { corpo: { token: tirar(api.emails.at(-1)?.texto), novaSenha: outraSenha } });
    api.em(AGORA);
  });

  it('sem provedor de e-mail, manda usar o código', async () => {
    const enviar = api.app.enviarEmail;
    api.app.enviarEmail = null;
    try {
      expect((await api.visitante.certo('configuracaoPublica')).emailLigado).toBe(false);
      const erro = await api.visitante.erro('esqueciSenha', 404, 'recurso_desligado', { corpo: { email: 'ana@exemplo.com' } });
      expect(erro.mensagem).toContain('código de recuperação');
    } finally {
      api.app.enviarEmail = enviar;
    }
  });

  it('o hash usa o custo de verdade, com sal, e confere certo', async () => {
    const custo = { N: 2 ** 15, r: 8, p: 3 };
    const [a, b] = [await gerarHash(SENHA, custo), await gerarHash(SENHA, custo)];
    expect(a).not.toBe(b);
    expect(a).toMatch(/^scrypt\$/);
    expect(await conferirSenha(SENHA, a)).toBe(true);
    expect(await conferirSenha(`${SENHA} `, a)).toBe(false);
  });
});

describe('perfil', () => {
  it('muda nome, fuso, tema e as outras preferências', async () => {
    const ana = await api.gente();
    const { pessoa } = await ana.certo('mudarPerfil', { corpo: { nome: 'Ana Nova', fuso: 'America/Rio_Branco', tema: 'escuro', mesDoCartao: 'fatura', esconderValores: true } });
    expect(pessoa).toMatchObject({ nome: 'Ana Nova', fuso: 'America/Rio_Branco', tema: 'escuro', mesDoCartao: 'fatura', esconderValores: true });
    expect((await ana.certo('eu')).pessoa).toEqual(pessoa);
    const erro = await ana.erro('mudarPerfil', 400, 'dados_invalidos', { corpo: { fuso: 'Marte/Cratera' } });
    expect(erro.campos).toHaveProperty('fuso');
    await ana.erro('mudarPerfil', 400, 'dados_invalidos', { corpo: { senha_hash: 'x' } });
  });

  it('mudar o e-mail pede a senha e não aceita um que já existe', async () => {
    const [ana, beto] = [await api.gente(), await api.gente('Beto')];
    const novo = `nova-${randomUUID()}@exemplo.com`;
    await ana.erro('mudarEmail', 400, 'senha_errada', { corpo: { email: novo, senha: 'errada-123' } });
    await ana.erro('mudarEmail', 409, 'email_em_uso', { corpo: { email: beto.email.toUpperCase(), senha: SENHA } });
    expect((await ana.certo('mudarEmail', { corpo: { email: novo, senha: SENHA } })).pessoa.email).toBe(novo);
    await api.visitante.certo('entrar', { corpo: { email: novo, senha: SENHA } });
    await api.visitante.erro('entrar', 401, 'login_invalido', { corpo: { email: ana.email, senha: SENHA } });
  });

  it('excluir a conta apaga tudo dela e nada de mais ninguém', async () => {
    const [ana, beto] = [await api.gente(), await api.gente('Beto')];
    for (const p of [ana, beto]) {
      await p.certo('criarLancamento', { corpo: { tipo: 'despesa', descricao: 'Mercado', valor: 1000, data: '2026-12-28' } });
      await p.certo('criarReserva', { corpo: { nome: 'Viagem', guardado: 500 } });
      await p.certo('criarChave', { corpo: { nome: 'iPhone' } });
      await p.certo('criarPlanilha');
      await p.certo('enviarMensagem', { corpo: { texto: 'gastei 20 no mercado' } });
    }
    const idDaAna = (await ana.certo('eu')).pessoa.id;
    await ana.erro('excluirConta', 400, 'senha_errada', { corpo: { senha: 'errada-123' } });
    await ana.certo('excluirConta', { corpo: { senha: SENHA } });
    await ana.erro('eu', 401, 'nao_entrou');

    const { db } = api.app.banco;
    for (const { name } of await db.listCollections().toArray()) {
      const sobrou = await db.collection(name).countDocuments({ $or: [{ usuario_id: idDaAna }, { _id: idDaAna as never }] });
      expect(sobrou, name).toBe(0);
    }
    expect((await beto.certo('listarLancamentos')).itens).toHaveLength(1);
    expect((await beto.certo('listarReservas')).totalGuardado).toBe(500);
    // O e-mail fica livre para um cadastro novo.
    await api.visitante.certo('cadastrar', { corpo: { nome: 'Ana', email: ana.email, senha: SENHA } });
  });
});

describe('freio de tentativas', () => {
  let comFreio: Api;
  beforeAll(async () => {
    comFreio = await abrirApi({ comLimites: true });
  });
  afterAll(() => comFreio.fechar());

  it('muitas senhas erradas: 429 com tempo de espera, e depois volta', async () => {
    const ana = await comFreio.gente();
    const corpo = { email: ana.email, senha: 'errada-123' };
    let r = await comFreio.visitante.pedir('entrar', { corpo });
    let erradas = 0;
    while (r.status === 401 && erradas < 50) {
      erradas += 1;
      r = await comFreio.visitante.pedir('entrar', { corpo });
    }
    expect(erradas).toBeGreaterThanOrEqual(4);
    expect(erradas).toBeLessThanOrEqual(12);
    expect(r.status).toBe(429);
    expect(r.corpo.erro).toMatchObject({ codigo: 'muitas_tentativas', mensagem: expect.stringContaining('Espere') });
    expect(Number(r.cabecalhos['retry-after'])).toBeGreaterThan(0);
    // Nem a senha certa passa enquanto o freio está ligado.
    await comFreio.visitante.erro('entrar', 429, 'muitas_tentativas', { corpo: { ...corpo, senha: SENHA } });
    comFreio.avancar(16 * 60_000);
    await comFreio.visitante.certo('entrar', { corpo: { email: ana.email, senha: SENHA } });
  });

  it('mandar muitas senhas ao mesmo tempo não fura o limite, e entrar várias vezes certo não trava', async () => {
    comFreio.avancar(3_600_000);
    const ana = await comFreio.gente();
    const tentar = (senha: string) => comFreio.visitante.pedir('entrar', { corpo: { email: ana.email, senha } });
    for (let i = 0; i < 15; i++) expect((await tentar(SENHA)).status).toBe(200);
    const juntas = await Promise.all(Array.from({ length: 20 }, (_, i) => tentar(`errada-${i}-x`)));
    expect(juntas.filter((r) => r.status === 401)).toHaveLength(10);
    expect(juntas.filter((r) => r.status === 429)).toHaveLength(10);
  });

  it('código de recuperação chutado também para', async () => {
    comFreio.avancar(3_600_000);
    const ana = await comFreio.gente();
    const corpo = { email: ana.email, codigo: 'AAAAA-AAAAA-AAAAA-AAAAA', novaSenha: outraSenha };
    const status: number[] = [];
    for (let i = 0; i < 20; i++) status.push((await comFreio.visitante.pedir('recuperarComCodigo', { corpo })).status);
    expect(status[0]).toBe(400);
    expect(status.at(-1)).toBe(429);
  });
});
