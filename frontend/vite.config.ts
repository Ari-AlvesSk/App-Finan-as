import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { type Plugin, defineConfig } from 'vite';
import { arrumarEndereco } from './src/util/endereco.ts';

interface Marca {
  nome: string;
  nomeCurto: string;
  frase: string;
  /** Onde o site fica publicado, com barra no fim. Vai no cartão que aparece quando alguém manda o link. */
  endereco: string;
  corDoTema: { claro: string; escuro: string };
}

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url));
const lerJson = <T>(relativo: string): T => JSON.parse(readFileSync(caminho(relativo), 'utf8')) as T;
const marca = lerJson<Marca>('marca.json');
const pacote = lerJson<{ version: string }>('package.json');

/**
 * Endereço da API. No computador vale a API local. Na publicação vale o que está em
 * public/config.json. A variável API_URL, quando existe, passa na frente dos dois.
 */
function enderecoDaApi(publicando: boolean): string {
  const daVariavel = process.env['API_URL']?.trim();
  if (daVariavel) return arrumarEndereco(daVariavel);
  if (!publicando) return 'http://localhost:3333';
  try {
    return arrumarEndereco(lerJson<{ apiUrl?: unknown }>('public/config.json').apiUrl);
  } catch {
    throw new Error('O arquivo frontend/public/config.json não está certo. Ele tem que ficar assim, com o seu endereço: { "apiUrl": "https://controle-de-gastos-api.onrender.com" }');
  }
}

const escapar = (t: string) => t.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Põe nome, frase, cores e a regra de segurança (CSP) na página, e serve o config.json certo. */
function paginaBase(): Plugin {
  let publicando = false;
  return {
    name: 'pagina-base',
    configResolved(config) {
      publicando = config.command === 'build';
    },
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        const api = enderecoDaApi(publicando);
        const regra = [
          "default-src 'none'",
          "script-src 'self'",
          "style-src 'self'",
          "img-src 'self' data: blob:",
          "font-src 'self'",
          "manifest-src 'self'",
          "worker-src 'self' blob:",
          `connect-src 'self'${api ? ` ${new URL(api).origin}` : ''}`,
          "form-action 'none'",
          "base-uri 'none'",
        ].join('; ');
        return html
          .replaceAll('%NOME%', escapar(marca.nome))
          .replaceAll('%NOME_CURTO%', escapar(marca.nomeCurto))
          .replaceAll('%FRASE%', escapar(marca.frase))
          .replaceAll('%ENDERECO%', escapar(marca.endereco))
          .replace('%TEMA_CLARO%', marca.corDoTema.claro)
          .replace('%TEMA_ESCURO%', marca.corDoTema.escuro)
          // Com o servidor de desenvolvimento a regra atrapalha a troca de código ao vivo.
          .replace('<!-- csp -->', publicando ? `<meta http-equiv="Content-Security-Policy" content="${regra}" />` : '');
      },
    },
    configureServer(servidor) {
      servidor.middlewares.use((req, res, seguir) => {
        if (!/\/config\.json(?:\?|$)/.test(req.url ?? '')) return seguir();
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ apiUrl: enderecoDaApi(false) }));
      });
    },
    generateBundle() {
      if (process.env['API_URL']) this.emitFile({ type: 'asset', fileName: 'config.json', source: `${JSON.stringify({ apiUrl: enderecoDaApi(true) }, null, 2)}\n` });
    },
  };
}

/** O que o celular precisa para instalar o site como aplicativo. */
const manifesto = {
  name: marca.nome,
  short_name: marca.nomeCurto,
  description: marca.frase,
  lang: 'pt-BR',
  categories: ['finance'],
  start_url: './#/inicio',
  scope: './',
  display: 'standalone',
  background_color: marca.corDoTema.escuro,
  theme_color: marca.corDoTema.escuro,
  icons: [
    { src: './icones/icone-192.png', sizes: '192x192', type: 'image/png' },
    { src: './icones/icone-512.png', sizes: '512x512', type: 'image/png' },
    { src: './icones/mascara-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
  // Segurar o dedo no ícone do app.
  shortcuts: [
    { name: 'Anotar gasto', short_name: 'Anotar', url: './#/rapido', icons: [{ src: './icones/icone-192.png', sizes: '192x192', type: 'image/png' }] },
    { name: 'Gastos do mês', short_name: 'Gastos', url: './#/gastos', icons: [{ src: './icones/icone-192.png', sizes: '192x192', type: 'image/png' }] },
  ],
};

/** Peças grandes que só algumas telas usam: ficam guardadas na primeira vez que forem abertas. */
const PESADAS = /pdf|excel|single-thread|planilha-/i;

/** Aplicativo: o manifesto e o arquivo que faz o site abrir sem internet. */
function aplicativo(): Plugin {
  return {
    name: 'aplicativo',
    configureServer(servidor) {
      servidor.middlewares.use((req, res, seguir) => {
        if (!/\/manifest\.webmanifest(?:\?|$)/.test(req.url ?? '')) return seguir();
        res.setHeader('content-type', 'application/manifest+json');
        res.end(JSON.stringify(manifesto));
      });
    },
    generateBundle: {
      order: 'post',
      handler(_, pacote) {
        this.emitFile({ type: 'asset', fileName: 'manifest.webmanifest', source: JSON.stringify(manifesto) });
        const montados = Object.values(pacote).filter((p) => p.fileName.startsWith('assets/') && !p.fileName.endsWith('.map'));
        const deSempre = ['icone.svg', 'tema.js', 'manifest.webmanifest', ...readdirSync(caminho('public/icones')).map((n) => `icones/${n}`)];
        const lista = [...montados.map((p) => p.fileName).filter((n) => !PESADAS.test(n)).sort(), ...deSempre];
        // Mudou qualquer arquivo, muda a versão. O nome das peças montadas já traz o resumo do conteúdo,
        // e o endereço da API está na regra de segurança dentro da página.
        const resumo = createHash('sha256').update(JSON.stringify([lista, manifesto, enderecoDaApi(true)]));
        for (const n of ['../index.html', 'icone.svg', 'tema.js']) resumo.update(readFileSync(caminho(`public/${n}`)));
        const codigo = readFileSync(caminho('ferramentas/sw.js'), 'utf8')
          .replace("'__VERSAO__'", JSON.stringify(resumo.digest('hex').slice(0, 12)))
          .replace("['__ARQUIVOS__']", JSON.stringify(lista));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source: codigo });
      },
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), paginaBase(), aplicativo()],
  define: { __VERSAO__: JSON.stringify(pacote.version), __MONTAGEM__: JSON.stringify(Date.now().toString(36)) },
  server: { port: 5173, strictPort: true, host: '127.0.0.1' },
  preview: { port: 4173, strictPort: true, host: '127.0.0.1' },
  // Pesados e só usados em algumas telas: preparados antes, para a página não recarregar no meio do trabalho.
  optimizeDeps: { include: ['pdfjs-dist/legacy/build/pdf.mjs', 'read-excel-file/universal-single-thread', 'write-excel-file/universal-single-thread'] },
  build: {
    target: 'baseline-widely-available',
    // Nada de imagem ou fonte embutida no CSS: a regra de segurança fica mais simples.
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 700,
  },
});
