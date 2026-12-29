import { useEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { usePessoa } from '../api/pessoa.ts';
import { marca } from '../marca.ts';
import { Avatar } from './Avatar.tsx';
import { BotaoAnotar } from './BotaoAnotar.tsx';
import { ItemDoMenu } from './ItemDoMenu.tsx';
import { MENU, estaEm } from './menu.ts';

/** Menu do computador: tudo o que existe, sempre à vista. */
export function MenuLateral() {
  const pessoa = usePessoa();
  const { pathname } = useLocation();
  const lista = useRef<HTMLDivElement>(null);
  // Em tela baixa o menu rola: o item da tela aberta fica sempre à vista.
  useEffect(() => {
    lista.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  }, [pathname]);
  return (
    <nav className="menu-lateral vidro vidro-denso vidro-parado" aria-label="Menu">
      <p className="menu-marca">
        <img src="./icone.svg" alt="" width="36" height="36" />
        <b>{marca.nome}</b>
      </p>
      <BotaoAnotar comNome />
      <div className="menu-lista" ref={lista}>
        {MENU.map((grupo) => (
          <div key={grupo.titulo ?? ''} className="menu-grupo">
            {grupo.titulo && <h2>{grupo.titulo}</h2>}
            {grupo.itens.map((i) => (
              <ItemDoMenu key={i.para} de={i} atual={estaEm(pathname, i.para)} />
            ))}
          </div>
        ))}
      </div>
      <Avatar comNome={pessoa.nome} />
    </nav>
  );
}
