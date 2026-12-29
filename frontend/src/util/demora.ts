import { useEffect, useState } from 'react';

/** O valor depois que a pessoa para de digitar. */
export function useDepoisDeDigitar<T>(valor: T, espera = 300): T {
  const [parado, setParado] = useState(valor);
  useEffect(() => {
    const relogio = setTimeout(() => setParado(valor), espera);
    return () => clearTimeout(relogio);
  }, [valor, espera]);
  return parado;
}
