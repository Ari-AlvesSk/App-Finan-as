import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ajudaPara, motivoSemSegredo } from '../../src/banco/conexao.ts';
import { ErroDeConfiguracao, arrumarEndereco, lerConfig } from '../../src/config.ts';
import * as contrato from '../../src/contrato/index.ts';
import { INSTITUICOES } from '../../src/contrato/instituicoes.ts';
import { ehLocal } from '../../src/dev/mongoLocal.ts';
import { DESPESAS_PADRAO, RECEITAS_PADRAO } from '../../src/dominio/categoriasPadrao.ts';
import { MAIOR_VALOR } from '../../src/dominio/dinheiro.ts';
import { FERRAMENTAS } from '../../src/ia/ferramentas.ts';

/** Regras do projeto que ninguém lembra de conferir à mão. */

const RAIZ = join(import.meta.dirname, '..', '..', 'src');
const arquivos = readdirSync(RAIZ, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && f.name.endsWith('.ts'))
  .map((f) => {
    const caminho = join(f.parentPath, f.name);
    return { nome: relative(RAIZ, caminho).split(sep).join('/'), texto: readFileSync(caminho, 'utf8') };
  });

describe('código', () => {
  it('só a camada do banco fala com as coleções', () => {
    const fora = arquivos.filter((f) => !f.nome.startsWith('banco/') && !f.nome.startsWith('dev/') && /\.collection\s*[<(]/.test(f.texto));
    expect(fora.map((f) => f.nome)).toEqual([]);
  });

  it('o contrato só depende do zod e dele mesmo: dá para copiar a pasta para o front', () => {
    const pasta = arquivos.filter((f) => f.nome.startsWith('contrato/'));
    expect(pasta.length).toBeGreaterThan(10);
    for (const f of pasta) {
      const importados = [...f.texto.matchAll(/from '([^']+)'/g)].map((m) => m[1] ?? '');
      expect(importados.filter((i) => i !== 'zod' && !/^\.\/[\w]+\.ts$/.test(i)), f.nome).toEqual([]);
      expect(f.texto, f.nome).not.toMatch(/\b(?:process|Buffer|require)\b/);
    }
  });

  it('o domínio não olha o relógio nem o banco', () => {
    for (const f of arquivos.filter((x) => x.nome.startsWith('dominio/'))) {
      expect(f.texto, f.nome).not.toMatch(/Date\.now\(|new Date\(\)|from 'mongodb'|process\.env/);
    }
  });

  it('não ficou nada pela metade, e os textos não têm travessão', () => {
    for (const f of arquivos) {
      expect(f.texto, f.nome).not.toMatch(/\b(?:TODO|FIXME|XXX)\b(?! ?[a-zà-ú])/);
      const semRegex = f.texto.replace(/\/(?:\\.|\[[^\]]*\]|[^/\n\\])+\/[a-z]*/g, '');
      expect(semRegex, f.nome).not.toMatch(/[—–]/);
    }
  });
});

describe('contrato e domínio combinam', () => {
  it('o maior valor é o mesmo nos dois', () => {
    expect(contrato.valorPositivo.safeParse(MAIOR_VALOR).success).toBe(true);
    expect(contrato.valorPositivo.safeParse(MAIOR_VALOR + 1).success).toBe(false);
  });

  it('as categorias que já vêm prontas usam ícones e cores que existem, e nenhuma chave se repete', () => {
    const maes = [...DESPESAS_PADRAO, ...RECEITAS_PADRAO];
    for (const c of maes) expect(contrato.CORES, c.nome).toContain(c.cor);
    const todas = maes.flatMap((c) => [c, ...(c.filhas ?? [])]);
    for (const c of todas) expect(contrato.ICONES, c.nome).toContain(c.icone);
    expect(new Set(todas.map((c) => c.chave)).size).toBe(todas.length);
    expect(todas.length).toBeGreaterThan(50);
  });

  it('texto branco dá para ler em cima da cor de cada banco', () => {
    const canal = (hex: string) => {
      const v = Number.parseInt(hex, 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    for (const i of INSTITUICOES) {
      const [, r = '', g = '', b = ''] = /^#(..)(..)(..)$/.exec(i.cor) ?? [];
      const luz = 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b);
      expect(1.05 / (luz + 0.05), i.nome).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('ferramentas da IA', () => {
  type Esquema = { type?: string; properties?: Record<string, Esquema>; required?: string[]; additionalProperties?: unknown; items?: Esquema; description?: string };
  const olhar = (e: Esquema, onde: string): void => {
    expect(typeof e.type, onde).toBe('string');
    for (const proibido of ['anyOf', 'oneOf', 'allOf', 'minimum', 'maximum', 'minLength', 'maxLength', 'maxItems', 'pattern', 'default']) expect(e, onde).not.toHaveProperty(proibido);
    if (e.type === 'object') {
      expect(e.additionalProperties, onde).toBe(false);
      expect([...(e.required ?? [])].sort(), onde).toEqual(Object.keys(e.properties ?? {}).sort());
      for (const [k, v] of Object.entries(e.properties ?? {})) olhar(v, `${onde}.${k}`);
    }
    if (e.items) olhar(e.items, `${onde}.*`);
  };
  it('são estritas e cabem nos limites do modelo de reserva', () => {
    expect(FERRAMENTAS.length).toBeLessThanOrEqual(20);
    for (const { definicao } of FERRAMENTAS) {
      expect(definicao.strict).toBe(true);
      olhar(definicao.input_schema as Esquema, definicao.name);
    }
  });
});

describe('configuração', () => {
  const uri = 'mongodb+srv://ana:senha@grupo.exemplo.mongodb.net/';
  const motivo = (env: Record<string, string>) => {
    try {
      lerConfig(env);
      return 'aceitou';
    } catch (erro) {
      expect(erro).toBeInstanceOf(ErroDeConfiguracao);
      return (erro as Error).message;
    }
  };

  it('em produção, diz o que falta e onde arrumar, sem mostrar segredo', () => {
    expect(motivo({ NODE_ENV: 'production' })).toMatch(/Falta a variável MONGODB_URI.*Environment/);
    expect(motivo({ MONGODB_URI: 'http://x' })).toContain('mongodb+srv://');
    expect(motivo({ MONGODB_URI: 'mongodb+srv://ana:<db_password>@g.mongodb.net' })).toContain('<db_password>');
    const torta = motivo({ MONGODB_URI: 'ana:segredo@g.mongodb.net' });
    expect(torta).not.toContain('segredo');
    expect(motivo({ MONGODB_URI: uri, PORT: 'abc' })).toContain('PORT');
    expect(motivo({ MONGODB_URI: uri, CORS_ORIGENS: 'https://ok.com, ::::' })).toContain('CORS_ORIGENS');
  });

  it('entende os endereços do front do jeito que a pessoa colar', () => {
    const c = lerConfig({ NODE_ENV: 'production', MONGODB_URI: uri, CORS_ORIGENS: 'https://fulana.github.io/App/ , fulana.com', URL_DO_APP: 'https://fulana.github.io/App/' });
    expect(c.origens).toEqual(['https://fulana.github.io', 'https://fulana.com']);
    expect(c).toMatchObject({ urlDoApp: 'https://fulana.github.io/App', host: '0.0.0.0', conferirRespostas: false, email: null, ia: null, cadastroAberto: true });
    // Fora de produção, o front local já vem liberado.
    expect(lerConfig({ MONGODB_URI: uri }).origens).toContain('http://localhost:5173');
  });

  it('o relógio fixo nunca vale em produção, e os recursos opcionais ligam só com a chave', () => {
    const base = { MONGODB_URI: uri, RELOGIO_FIXO: '2026-12-28T15:00:00Z', ANTHROPIC_API_KEY: 'k', BREVO_API_KEY: 'k', EMAIL_REMETENTE: 'a@b.co', URL_DO_APP: 'https://x.com', CADASTRO_ABERTO: 'não' };
    expect(lerConfig({ ...base, NODE_ENV: 'production' }).relogioFixo).toBeNull();
    expect(lerConfig(base)).toMatchObject({ relogioFixo: new Date('2026-12-28T15:00:00Z'), ia: { modelo: 'claude-opus-5-6', limiteDiario: 30 }, email: { provedor: 'brevo' }, cadastroAberto: false });
    expect(lerConfig({ ...base, ANTHROPIC_MODEL: 'outro' }).ia?.modelo).toBe('outro');
  });

  it('arruma a senha com sinais que quebrariam o endereço, e só ela', () => {
    const com = (senha: string) => arrumarEndereco(`mongodb+srv://ana:${senha}@g.mongodb.net/?appName=App`);
    const certo = (senha: string) => `mongodb+srv://ana:${senha}@g.mongodb.net/?appName=App`;
    expect(com('se@nha')).toBe(certo('se%40nha'));
    expect(com('a/b#c?d:e')).toBe(certo('a%2Fb%23c%3Fd%3Ae'));
    expect(com('100%certa')).toBe(certo('100%25certa'));
    // O que já está certo não muda.
    for (const boa of ['Senha-boa_1', 'se%40nha']) expect(com(boa)).toBe(certo(boa));
    expect(arrumarEndereco(' "mongodb://127.0.0.1:37017/?replicaSet=local" ')).toBe('mongodb://127.0.0.1:37017/?replicaSet=local');
    expect(motivo({ MONGODB_URI: 'mongodb+srv://ana:<minha senha>@g.mongodb.net' })).toContain('sem os sinais');
  });

  it('avisa o que ficou pela metade', () => {
    const producao = { NODE_ENV: 'production', MONGODB_URI: uri };
    expect(lerConfig(producao).avisos).toEqual([expect.stringContaining('URL_DO_APP')]);
    const site = { ...producao, URL_DO_APP: 'https://x.github.io/App/' };
    expect(lerConfig(site).avisos).toEqual([]);
    expect(lerConfig({ ...site, BREVO_API_KEY: 'k' }).avisos).toEqual([expect.stringContaining('EMAIL_REMETENTE')]);
  });

  it('quando o banco não conecta, diz o que conferir, sem mostrar o endereço', () => {
    expect(ajudaPara(new Error('bad auth : authentication failed'))).toContain('recusou o usuário ou a senha');
    expect(ajudaPara(new Error('querySrv ENOTFOUND _mongodb._tcp.x.mongodb.net'))).toContain('não existe');
    expect(ajudaPara(new Error('Server selection timed out after 6000 ms'))).toContain('Network Access');
    expect(motivoSemSegredo(new Error('falhou em mongodb+srv://ana:segredo@g.mongodb.net/ agora'))).toBe('Error: falhou em mongodb://... agora');
  });

  it('a conta de demonstração só nasce em banco deste computador', () => {
    for (const local of ['mongodb://127.0.0.1:37017/?replicaSet=local', 'mongodb://localhost', 'mongodb://u:s@localhost:27017/x']) expect(ehLocal(local), local).toBe(true);
    for (const fora of [uri, 'mongodb://127.0.0.1.exemplo.com/', 'mongodb://localhost:27017,outro.com:27017/', 'mongodb://u:s@localhost@outro.com/']) expect(ehLocal(fora), fora).toBe(false);
  });
});

describe('publicação', () => {
  const ler = (caminho: string) => readFileSync(join(RAIZ, '..', caminho), 'utf8');

  it('toda variável lida pelo código está explicada no .env.exemplo', () => {
    const lidas = new Set([...arquivos.filter((f) => f.nome === 'config.ts' || f.nome.startsWith('dev/')).flatMap((f) => [...f.texto.matchAll(/env\['([A-Z_]+)'\]/g)].map((m) => m[1] as string)), 'PORT', 'IA_LIMITE_DIARIO', 'IA_LIMITE_MENSAL_TOTAL']);
    // Estas quem define é o Render, o Node ou o próprio MongoDB de teste.
    for (const deFora of ['NODE_ENV', 'RENDER', 'RENDER_EXTERNAL_URL', 'HOST', 'MONGOMS_DOWNLOAD_DIR']) lidas.delete(deFora);
    const explicadas = new Set([...ler('.env.exemplo').matchAll(/^#?([A-Z_]+)=/gm)].map((m) => m[1]));
    expect([...lidas].sort()).toEqual([...explicadas].sort());
  });

  it('o render.yaml combina com o projeto e não tem segredo', () => {
    const receita = ler('../render.yaml');
    expect(receita).toContain(`healthCheckPath: ${contrato.rotas.saude.caminho}`);
    expect(receita).toContain('rootDir: backend');
    expect(receita).toContain('startCommand: node dist/servidor.mjs');
    expect(ler('empacotar.ts')).toContain("'dist/servidor.mjs'");
    expect(receita).toMatch(/- key: MONGODB_URI\s+sync: false/);
    expect(receita).not.toMatch(/mongodb(?:\+srv)?:\/\/|sk-ant-|xkeysib-|re_[A-Za-z0-9]{8}/);
  });
});
