import { useEffect, useRef, useState } from 'react';
import { Navigate, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { useAcompanharPessoa } from '../api/pessoa.ts';
import { comoSaiu, useSessao } from '../api/sessao.ts';
import { useAnotar } from '../telas/anotar/abrir.ts';
import { avisarErro } from '../ui/Avisos.tsx';
import { buscarPeca } from '../util/peca.ts';
import { Atualizando, useEnviarFila } from './Atualizando.tsx';
import { BarraDeBaixo } from './BarraDeBaixo.tsx';
import { FaixaDoServidor } from './FaixaDoServidor.tsx';
import { MenuLateral } from './MenuLateral.tsx';
import './moldura.css';

const carregarAnotar = () => import('../telas/anotar/Anotar.tsx');

/** Área de quem entrou. Sem login, leva para a entrada e guarda para onde voltar. */
export function Moldura() {
  const sessao = useSessao();
  const { pathname, search } = useLocation();
  if (!sessao) {
    const volta = `${pathname}${search}`;
    return <Navigate to={comoSaiu() === 'saiu' || pathname === '/inicio' ? '/entrar' : `/entrar?volta=${encodeURIComponent(volta)}`} replace />;
  }
  return <Dentro key={sessao.pessoa.id} />;
}

function Dentro() {
  useAcompanharPessoa();
  useEnviarFila();
  const { pathname } = useLocation();
  const principal = useRef<HTMLElement>(null);
  const primeira = useRef(true);

  // Trocou de tela: o leitor de tela e o teclado começam pelo conteúdo novo.
  useEffect(() => {
    if (primeira.current) primeira.current = false;
    else principal.current?.focus({ preventScroll: true });
  }, [pathname]);

  // A janela de anotar precisa abrir na hora: carrega assim que a tela sossega.
  useEffect(() => {
    const relogio = setTimeout(() => void carregarAnotar().catch(() => undefined), 1_500);
    return () => clearTimeout(relogio);
  }, []);

  return (
    <div className="moldura">
      <Atualizando />
      <a
        href="#conteudo"
        className="pular"
        onClick={(e) => {
          e.preventDefault();
          principal.current?.focus();
        }}
      >
        Pular para o conteúdo
      </a>
      <MenuLateral />
      <div className="moldura-lado">
        <FaixaDoServidor />
        <main ref={principal} id="conteudo" tabIndex={-1}>
          <Outlet />
        </main>
      </div>
      <BarraDeBaixo />
      <JanelaDeAnotar />
      <ScrollRestoration getKey={(l) => l.key} />
    </div>
  );
}

/** Se a janela não veio (internet ruim), avisa e a tela continua inteira. Tocar de novo tenta outra vez. */
function JanelaDeAnotar() {
  const { vez } = useAnotar();
  const [peca, setPeca] = useState<Awaited<ReturnType<typeof carregarAnotar>> | null>(null);
  useEffect(() => {
    if (vez > 0 && !peca) buscarPeca(carregarAnotar).then(setPeca, avisarErro);
  }, [vez, peca]);
  return vez > 0 && peca ? <peca.default key={vez} /> : null;
}
