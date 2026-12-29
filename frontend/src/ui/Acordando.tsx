import { useEffect, useState } from 'react';
import { consultas } from '../api/consultas.ts';
import { useServidor } from '../api/servidor.ts';
import { criarLoja, useLoja } from '../util/loja.ts';

/** Passou disto, já não é a espera de sempre. */
const NORMAL = 75;

/** Há quantos segundos o servidor está acordando. */
export function useEsperando(): number {
  const { fase, desde } = useServidor();
  const [passou, setPassou] = useState(() => Math.max(0, Math.round((Date.now() - desde) / 1000)));
  useEffect(() => {
    if (fase !== 'acordando') return;
    const contar = () => setPassou(Math.max(0, Math.round((Date.now() - desde) / 1000)));
    contar();
    const relogio = setInterval(contar, 1000);
    return () => clearInterval(relogio);
  }, [fase, desde]);
  return passou;
}

/** A marca do app, com as barras subindo e a moeda quicando devagar. Parada para quem pede menos animação. */
export const MarcaViva = ({ pequena = false }: { pequena?: boolean }) => (
  <span className={pequena ? 'marca-viva marca-viva-pequena' : 'marca-viva'} aria-hidden="true">
    <i />
    <i />
    <i />
    <i />
  </span>
);

/**
 * Quanto já andou. Ninguém sabe a hora exata em que o servidor responde: a barra corre no começo,
 * passa dos 85% perto de 1 minuto e nunca chega ao fim antes da hora.
 */
export function Andando({ passou }: { passou: number }) {
  return (
    <span className="andando" aria-hidden="true">
      <span style={{ width: `${Math.round((1 - Math.exp(-(passou + 1) / 30)) * 100)}%` }} />
    </span>
  );
}

export const fraseDaEspera = (passou: number): string => (passou < NORMAL ? 'Costuma levar cerca de 1 minuto.' : 'Hoje está demorando mais do que o normal. Continuo tentando sozinho.');

/** Quantos painéis estão na tela: com um deles à vista, a faixa de cima não repete o recado. */
const paineis = criarLoja(0);
export const useTemPainel = (): boolean => useLoja(paineis) > 0;
/** Quem usa está contando a espera por inteiro, no meio da tela. */
export function useSerPainel(): void {
  useEffect(() => {
    paineis.mudar((n) => n + 1);
    return () => paineis.mudar((n) => n - 1);
  }, []);
}

/** Para anotar bastam as categorias, as contas e os cartões, que ficam guardados no aparelho. */
const daParaAnotar = () => ['listarCategorias', 'listarContas', 'listarCartoes'].every((n) => consultas.getQueryData([n, null, null]) !== undefined);

/** No lugar da tela que ainda não tem o que mostrar, enquanto o servidor acorda. */
export function Acordando() {
  const passou = useEsperando();
  useSerPainel();
  return (
    <section className="acordando" role="status">
      <MarcaViva />
      <b>Acordando o servidor</b>
      <p>Ele descansa quando ninguém usa. {fraseDaEspera(passou)}</p>
      <Andando passou={passou} />
      <small className="numero" aria-hidden="true">
        {passou} s
      </small>
      {daParaAnotar() && <p className="acordando-dica">Enquanto isso, já dá para anotar. Eu guardo aqui e envio depois.</p>}
    </section>
  );
}
