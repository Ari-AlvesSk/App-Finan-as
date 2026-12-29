import { Link } from 'react-router';
import { Icone } from '../ui/Icone.tsx';
import type { ItemDoMenu as Item } from './menu.ts';

/** Um item, igual na barra de baixo e no menu do lado. */
export const ItemDoMenu = ({ de, atual }: { de: Item; atual: boolean }) => (
  <Link to={de.para} className="menu-item" aria-current={atual ? 'page' : undefined}>
    <Icone de={de.icone} tamanho="medio" />
    <span>{de.nome}</span>
  </Link>
);
