import { useEffect } from 'react';
import { enviarFila, filaAtual, useFila } from '../api/fila.ts';
import { useServidor } from '../api/servidor.ts';
import { useGuardadas } from '../api/telasGuardadas.ts';
import { avisar } from '../ui/Avisos.tsx';
import { plural } from '../util/texto.ts';

/** Risco fino no alto: os números na tela são os guardados, e os novos estão chegando. */
export function Atualizando() {
  const guardadas = useGuardadas();
  const { fase } = useServidor();
  if (!guardadas || fase === 'sem_internet') return null;
  return (
    <div className="atualizando" role="status">
      <span className="so-leitor">Atualizando os números</span>
    </div>
  );
}

/** Manda o que ficou esperando assim que o servidor responde, e insiste de tempos em tempos. */
export function useEnviarFila(): void {
  const { fase } = useServidor();
  const esperando = useFila().filter((i) => i.recusa === null).length;
  useEffect(() => {
    if (fase !== 'no_ar' || esperando === 0) return;
    const mandar = () =>
      void enviarFila().then(({ enviados, recusados }) => {
        if (recusados > 0) avisar(`${plural(recusados, 'anotação guardada não foi aceita', 'anotações guardadas não foram aceitas')}. Veja no Início.`, { tipo: 'erro' });
        else if (enviados > 0 && filaAtual().length === 0) avisar(enviados === 1 ? 'A anotação guardada foi enviada.' : `${enviados} anotações guardadas foram enviadas.`);
      });
    mandar();
    const relogio = setInterval(mandar, 30_000);
    return () => clearInterval(relogio);
  }, [fase, esperando]);
}
