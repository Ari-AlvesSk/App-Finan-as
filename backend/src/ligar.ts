import { criarApp } from './app.ts';
import { ErroDeConfiguracao, lerConfig } from './config.ts';
import { criarLog } from './util/log.ts';

/** Liga a API de verdade: lê as variáveis, abre a porta e conecta no banco. */
export async function ligar(env: Record<string, string | undefined>, aoFechar: () => Promise<void> = async () => {}): Promise<void> {
  const log = criarLog();

  /** Erro que ninguém tratou: registra sem a mensagem, que pode ter dado da pessoa, e reinicia. */
  const cair = (erro: unknown): never => {
    const e = erro as { name?: string; stack?: string } | null;
    const caminho = (e?.stack ?? '').split('\n').filter((l) => /^\s+at /.test(l)).slice(0, 8).map((l) => l.trim());
    log.error({ tipo: e?.name, caminho }, 'o servidor vai reiniciar');
    process.exit(1);
  };
  process.on('uncaughtException', cair);
  process.on('unhandledRejection', cair);

  const { config, servidor, app } = await montarOuSair(env, log);

  let fechando = false;
  const encerrar = async (): Promise<void> => {
    if (fechando) return;
    fechando = true;
    // Termina os pedidos em andamento, mas não espera para sempre.
    setTimeout(() => process.exit(0), 10_000).unref();
    await servidor.close();
    await app.banco.fechar();
    await aoFechar();
    process.exit(0);
  };
  for (const sinal of ['SIGTERM', 'SIGINT', 'SIGBREAK'] as const) process.on(sinal, () => void encerrar());

  // Abre a porta antes de falar com o banco: a tela já pode mostrar que o servidor acordou.
  await servidor.listen({ port: config.porta, host: config.host });
  log.info(
    { porta: config.porta, versao: config.versao, origens: config.origens, email: app.enviarEmail !== null, ia: app.ia !== null, ms: Math.round(performance.now()) },
    'servidor no ar',
  );
  for (const aviso of config.avisos) log.warn({}, aviso);
  void app.banco.conectar();
}

/** Variável faltando ou escrita errada: diz o que arrumar e para. */
async function montarOuSair(env: Record<string, string | undefined>, log: ReturnType<typeof criarLog>) {
  try {
    const config = lerConfig(env);
    return { config, ...(await criarApp(config, { log })) };
  } catch (erro) {
    if (!(erro instanceof ErroDeConfiguracao)) throw erro;
    process.stderr.write(`\nNão dá para ligar o servidor.\n${erro.message}\n\n`);
    process.exit(1);
  }
}
