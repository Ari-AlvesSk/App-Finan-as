import type { ReactNode } from 'react';
import type { To } from 'react-router';
import { DinheiroGrande } from './Dinheiro.tsx';
import { CartaoToque } from './Pecas.tsx';

/** O número principal da tela, direto no fundo. */
export function Destaque({ rotulo, valor, depois, acao }: { rotulo: ReactNode; valor: number; depois?: ReactNode; /** Ao lado do número. */ acao?: ReactNode }) {
  return (
    <div className="destaque">
      <span className="texto-suave">{rotulo}</span>
      <div className="destaque-linha">
        <b className={valor < 0 ? 'heroi heroi-ruim' : 'heroi'}>
          <DinheiroGrande valor={valor} />
        </b>
        {acao}
      </div>
      {depois && <div className="destaque-depois">{depois}</div>}
    </div>
  );
}

/** Cartão que resume uma conta ou uma reserva e leva para a tela dela. */
export const Ficha = ({ para, inicio, nome, detalhe, etiqueta, valor, children }: { para: To; inicio: ReactNode; nome: string; detalhe?: ReactNode; /** No canto de cima. */ etiqueta?: ReactNode; valor: number; /** Embaixo do valor. */ children?: ReactNode }) => (
  <CartaoToque para={para} className="ficha">
    <span className="ficha-topo">
      {inicio}
      <span className="ficha-nome">
        <b>{nome}</b>
        {detalhe && <small>{detalhe}</small>}
      </span>
      {etiqueta}
    </span>
    <span className={valor < 0 ? 'ficha-valor numero-saida' : 'ficha-valor'}>
      <DinheiroGrande valor={valor} />
    </span>
    {children}
  </CartaoToque>
);
