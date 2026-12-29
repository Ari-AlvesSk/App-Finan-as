import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

/**
 * "npm run build": junta a API e as bibliotecas em dist/servidor.mjs. Com um arquivo só, a partida
 * lê pouco do disco, e no plano grátis o servidor parte do zero várias vezes por dia.
 */
const SAIDA = 'dist/servidor.mjs';

/** Complementos do MongoDB que não usamos. O driver procura cada um e segue sem eles. */
const OPCIONAIS = ['@aws-sdk/credential-providers', '@mongodb-js/zstd', 'gcp-metadata', 'kerberos', 'mongodb-client-encryption', 'snappy', 'socks'];

/** Parte das bibliotecas ainda é do formato antigo e espera encontrar isto pronto. */
const COMECO = [
  "import { createRequire as __criarRequire } from 'node:module';",
  "import { fileURLToPath as __caminhoDe } from 'node:url';",
  'const require = __criarRequire(import.meta.url);',
  'const __filename = __caminhoDe(import.meta.url);',
  "const __dirname = __caminhoDe(new URL('.', import.meta.url));",
].join('\n');

const raiz = import.meta.dirname;
await rm(new URL('dist/', import.meta.url), { recursive: true, force: true });
const { metafile, warnings } = await build({
  absWorkingDir: raiz,
  entryPoints: ['src/servidor.ts'],
  outfile: SAIDA,
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  external: OPCIONAIS,
  banner: { js: COMECO },
  legalComments: 'none',
  metafile: true,
  logLevel: 'warning',
});
// Um aviso aqui costuma ser biblioteca que não vai ser achada quando o servidor ligar.
if (warnings.length > 0) process.exit(1);
const tamanho = metafile.outputs[SAIDA]?.bytes ?? 0;
process.stdout.write(`${SAIDA}: ${(tamanho / 1_048_576).toFixed(1)} MB\n`);
