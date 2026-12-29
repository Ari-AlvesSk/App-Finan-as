import { type ReactNode, useEffect } from 'react';
import { FaixaDoServidor } from '../../moldura/FaixaDoServidor.tsx';
import { marca } from '../../marca.ts';
import './entrada.css';

/** Página de quem ainda não entrou: marca em cima, formulário no meio. */
export function MolduraDeEntrada({ titulo, antes, texto, children, depois }: { titulo: string; /** Acima do título: o que acabou de dar certo. */ antes?: ReactNode; texto?: ReactNode; children: ReactNode; /** Embaixo do cartão: "Ainda não tem conta?" */ depois?: ReactNode }) {
  useEffect(() => {
    document.title = `${titulo} | ${marca.nome}`;
  }, [titulo]);
  return (
    <div className="entrada">
      <FaixaDoServidor />
      <main className="entrada-meio">
        <div className="entrada-marca">
          <img src="./icone.svg" alt="" width="56" height="56" />
          <p>
            <b>{marca.nome}</b>
            <span>{marca.frase}</span>
          </p>
        </div>
        <section className="entrada-cartao">
          <header>
            {antes && <p className="entrada-antes">{antes}</p>}
            <h1>{titulo}</h1>
            {texto && <p className="texto-suave">{texto}</p>}
          </header>
          {children}
        </section>
        {depois && <div className="entrada-depois">{depois}</div>}
      </main>
    </div>
  );
}
