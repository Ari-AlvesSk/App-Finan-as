import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useSessao } from '../../api/sessao.ts';
import { marca } from '../../marca.ts';
import { BotaoLink } from '../../ui/Botao.tsx';
import './publica.css';

/** Páginas que qualquer pessoa abre: marca em cima, entrar ao lado e os avisos legais embaixo. */
export function MolduraPublica({ children }: { children: ReactNode }) {
  const sessao = useSessao();
  return (
    <div className="publica">
      <header className="publica-topo">
        <Link to="/" className="publica-marca">
          <img src="./icone.svg" alt="" width="36" height="36" />
          <b>{marca.nome}</b>
        </Link>
        <BotaoLink to={sessao ? '/inicio' : '/entrar'} pequeno>
          {sessao ? 'Abrir o app' : 'Entrar'}
        </BotaoLink>
      </header>
      <main>{children}</main>
      <footer className="publica-fim">
        <Link to="/privacidade">Privacidade</Link>
        <Link to="/termos">Termos de uso</Link>
        <Contato />
      </footer>
    </div>
  );
}

/** Quem cuida do site, quando marca.json diz. */
export function Contato() {
  if (!marca.contato) return null;
  const endereco = marca.contato.includes('@') ? `mailto:${marca.contato}` : marca.contato;
  return <a href={endereco}>Fale com quem cuida do site</a>;
}
