import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Copia o contrato da API (backend/src/contrato) para o front. Rodar depois de mudar o contrato:
 * npm run contrato. O teste "contrato" falha se os dois lados ficarem diferentes.
 */
const de = fileURLToPath(new URL('../../backend/src/contrato/', import.meta.url));
const para = fileURLToPath(new URL('../src/contrato/', import.meta.url));

rmSync(para, { recursive: true, force: true });
mkdirSync(para, { recursive: true });
const arquivos = readdirSync(de).filter((n) => n.endsWith('.ts'));
for (const nome of arquivos) writeFileSync(`${para}${nome}`, readFileSync(`${de}${nome}`));
process.stdout.write(`${arquivos.length} arquivos copiados para src/contrato.\n`);
