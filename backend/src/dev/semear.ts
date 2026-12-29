import { lerConfig } from '../config.ts';
import { DEMONSTRACAO, criarDemonstracao } from './demonstracao.ts';
import { bancoDeDesenvolvimento, ehLocal, lerEnvLocal } from './mongoLocal.ts';

/** "npm run semear": refaz a conta de demonstração. Funciona com o "npm run dev" ligado ou não. */
if (process.env['NODE_ENV'] === 'production') {
  process.stderr.write('A conta de demonstração tem senha conhecida: ela nunca é criada em produção.\n');
  process.exit(1);
}
lerEnvLocal();
const banco = await bancoDeDesenvolvimento();
try {
  // A senha está no código: num banco da internet, qualquer um entraria.
  if (!ehLocal(banco.uri)) throw new Error('MONGODB_URI aponta para um banco fora deste computador. A conta de demonstração só é criada em banco local.');
  const inicio = performance.now();
  const r = await criarDemonstracao(lerConfig({ ...process.env, MONGODB_URI: banco.uri }), new Date());
  process.stdout.write(
    [
      `Conta de demonstração pronta em ${((performance.now() - inicio) / 1000).toFixed(1)} s, em ${banco.origem}.`,
      `De ${r.de} até ${r.ate}: ${r.lancamentos} lançamentos, ${r.contasFixas} contas fixas, ${r.cartoes} cartões, ${r.reservas} reservas e ${r.emprestimos} empréstimos.`,
      `Entre com ${DEMONSTRACAO.email}. A senha está em src/dev/demonstracao.ts.`,
      '',
    ].join('\n'),
  );
} catch (erro) {
  process.stderr.write(`\nNão deu para criar a conta de demonstração: ${(erro as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await banco.fechar();
}
