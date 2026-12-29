import type { Log } from '../contexto.ts';

/**
 * Log em JSON, uma linha por evento, do jeito que o Render mostra. Nunca passe para cá senha,
 * token, endereço de pedido com segredo ou qualquer coisa que a pessoa digitou.
 */
export function criarLog(escrever: (linha: string) => void = (linha) => process.stdout.write(`${linha}\n`)): Log {
  const registrar = (nivel: string) => (dados: object, mensagem: string) => {
    escrever(JSON.stringify({ hora: new Date().toISOString(), nivel, mensagem, ...dados }));
  };
  return { info: registrar('info'), warn: registrar('aviso'), error: registrar('erro') };
}

export const semLog: Log = { info: () => {}, warn: () => {}, error: () => {} };
