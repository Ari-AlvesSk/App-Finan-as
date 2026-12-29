import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { Botao } from '../ui/Botao.tsx';
import { useDinheiro } from '../ui/Dinheiro.tsx';
import { Icone } from '../ui/Icone.tsx';
import './graficos.css';

export interface ItemDoRanking {
  chave: string;
  nome: string;
  valor: number;
  inicio?: ReactNode;
  /** Ao lado do valor: a parte do total. */
  parte?: string;
  detalhe?: ReactNode;
  /** O que aparece ao tocar. Sem isto, a linha não abre. */
  dentro?: () => ReactNode;
}

/** Barras deitadas, da maior para a menor. O número está escrito: a barra só ajuda a comparar. */
export function Ranking({ itens, mostrar = 8 }: { itens: readonly ItemDoRanking[]; /** Quantos aparecem antes do "ver todas". */ mostrar?: number }) {
  const [todos, setTodos] = useState(false);
  const maior = Math.max(1, ...itens.map((i) => i.valor));
  // Esconder um só não ajuda ninguém.
  const corta = !todos && itens.length > mostrar + 1;
  return (
    <>
      <ol className="ranking">
        {(corta ? itens.slice(0, mostrar) : itens).map((i) => (
          <Item key={i.chave} de={i} largura={Math.max(0, (i.valor / maior) * 100)} />
        ))}
      </ol>
      {itens.length > mostrar + 1 && (
        <Botao jeito="discreto" pequeno largo aria-expanded={todos} onClick={() => setTodos(!todos)}>
          {todos ? 'Mostrar menos' : `Ver mais ${itens.length - mostrar}`}
        </Botao>
      )}
    </>
  );
}

function Item({ de: i, largura }: { de: ItemDoRanking; largura: number }) {
  const dinheiro = useDinheiro();
  const [aberto, setAberto] = useState(false);
  const id = useId();
  const linha = (
    <>
      {i.inicio}
      <span className="ranking-meio">
        <span className="ranking-topo">
          <span className="ranking-nome">{i.nome}</span>
          {i.parte && <span className="ranking-parte">{i.parte}</span>}
          <b className="numero">{dinheiro(i.valor)}</b>
        </span>
        <span className="ranking-trilho" aria-hidden="true">
          <span style={{ width: `${largura}%` }} />
        </span>
        {i.detalhe && <small>{i.detalhe}</small>}
      </span>
      {i.dentro && <Icone de={ChevronDown} tamanho="pequeno" />}
    </>
  );
  return (
    <li>
      {i.dentro ? (
        <button type="button" className="ranking-linha" aria-expanded={aberto} aria-controls={id} onClick={() => setAberto(!aberto)}>
          {linha}
        </button>
      ) : (
        <div className="ranking-linha">{linha}</div>
      )}
      {i.dentro && (
        <div id={id} className="ranking-dentro" hidden={!aberto}>
          {aberto && i.dentro()}
        </div>
      )}
    </li>
  );
}
