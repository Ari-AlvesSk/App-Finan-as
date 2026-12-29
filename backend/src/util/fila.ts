/**
 * Só `aoMesmoTempo` tarefas rodam juntas; as outras esperam a vez, na ordem em que chegaram.
 * É o que segura a memória: o plano grátis tem 512 MB, e o que passa disso derruba o servidor para todo mundo.
 */
export function criarFila(aoMesmoTempo: number): <T>(tarefa: () => Promise<T>) => Promise<T> {
  let rodando = 0;
  const fila: (() => void)[] = [];
  return async (tarefa) => {
    if (rodando >= aoMesmoTempo) await new Promise<void>((libera) => fila.push(libera));
    else rodando++;
    try {
      return await tarefa();
    } finally {
      // Passa a vaga direto para o próximo, sem abrir espaço para alguém furar a fila.
      const proximo = fila.shift();
      if (proximo) proximo();
      else rodando--;
    }
  };
}
