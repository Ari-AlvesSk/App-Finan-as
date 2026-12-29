import { pedir } from '../api/cliente.ts';
import { filaAtual } from '../api/fila.ts';
import { fecharSessao } from '../api/sessao.ts';
import { confirmar } from '../ui/Perguntas.tsx';
import { plural } from '../util/texto.ts';

/** Encerra a sessão no servidor e neste aparelho. Sem internet, sai daqui do mesmo jeito. */
export async function sair(): Promise<void> {
  const esperando = filaAtual().length;
  if (esperando > 0) {
    const sim = await confirmar({
      titulo: 'Sair sem enviar?',
      texto: `${plural(esperando, 'anotação ainda não foi enviada', 'anotações ainda não foram enviadas')}. Se sair agora, ${esperando === 1 ? 'ela é apagada' : 'elas são apagadas'} deste aparelho.`,
      sim: 'Sair e apagar',
      nao: 'Ficar',
      perigo: true,
    });
    if (!sim) return;
  }
  await pedir('sair', {}, { limite: 6_000 }).catch(() => undefined);
  fecharSessao('saiu');
}
