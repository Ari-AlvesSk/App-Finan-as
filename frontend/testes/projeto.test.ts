import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const raiz = fileURLToPath(new URL('../../', import.meta.url));
const listar = (pasta: string, fim: RegExp): string[] =>
  readdirSync(raiz + pasta, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && fim.test(e.name))
    .map((e) => `${e.parentPath}/${e.name}`.replaceAll('\\', '/').slice(raiz.length))
    .sort();
const ler = (arquivo: string) => readFileSync(raiz + arquivo, 'utf8').replaceAll('\r\n', '\n');

it('o contrato do site é igual ao da API (senão: npm run contrato)', () => {
  const nomes = (pasta: string) => listar(pasta, /\.ts$/).map((a) => a.slice(pasta.length));
  const [api, site] = ['backend/src/contrato/', 'frontend/src/contrato/'] as const;
  expect(nomes(site)).toEqual(nomes(api));
  for (const n of nomes(api)) expect(ler(site + n), n).toBe(ler(api + n));
});

describe('regras do visual e do texto', () => {
  const codigo = listar('frontend/src/', /\.(?:tsx?|css)$/).filter((a) => !a.startsWith('frontend/src/contrato/'));

  // vidro.css tem só o brilho branco e a sombra preta da peça, iguais em qualquer cor.
  it('cor só existe em tokens.css', () => {
    const soltas = codigo.filter((a) => !/\/(?:tokens|vidro)\.css$/.test(a)).flatMap((a) => (ler(a).match(/#[0-9a-f]{3,8}\b(?=[^\w-])|\b(?:rgba?|hsla?|oklch)\([^v]/gi) ?? []).map((c) => `${a}: ${c}`));
    expect(soltas).toEqual([]);
  });

  it('nenhum travessão e nada carregado de fora', () => {
    const errados = [...codigo, 'frontend/index.html', 'README.md', 'COMO-PUBLICAR.md', 'CLAUDE.md'].filter((a) => /[\u2013\u2014]/.test(ler(a)));
    expect(errados).toEqual([]);
    expect(ler('frontend/index.html')).not.toMatch(/(?:src|href)="(?:https?:)?\/\//);
  });
});
