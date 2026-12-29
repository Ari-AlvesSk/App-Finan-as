import { ligar } from '../ligar.ts';
import { bancoDeDesenvolvimento, lerEnvLocal } from './mongoLocal.ts';

/** "npm run dev": banco e API neste computador. Ctrl+C fecha os dois. */
if (process.env['NODE_ENV'] === 'production') {
  process.stderr.write('Este comando é só para o seu computador. Em produção use "npm start".\n');
  process.exit(1);
}
try {
  lerEnvLocal();
  const banco = await bancoDeDesenvolvimento();
  process.stdout.write(`Usando ${banco.origem}.\n`);
  await ligar({ ...process.env, MONGODB_URI: banco.uri }, banco.fechar);
} catch (erro) {
  process.stderr.write(`\nNão deu para abrir: ${(erro as Error).message}\n`);
  process.exit(1);
}
