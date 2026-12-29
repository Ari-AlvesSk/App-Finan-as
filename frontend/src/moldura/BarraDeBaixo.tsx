import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router';
import { BotaoAnotar } from './BotaoAnotar.tsx';
import { ItemDoMenu } from './ItemDoMenu.tsx';
import { BARRA, estaEm } from './menu.ts';

/** Menu do celular: uma cápsula de vidro solta sobre o conteúdo e, ao lado, o botão de anotar. */
export function BarraDeBaixo() {
  const { pathname } = useLocation();
  // O que não está na barra mora dentro de Mais.
  const dela = BARRA.find((i) => estaEm(pathname, i.para))?.para ?? '/mais';
  const gota = useGota(dela);
  return (
    <nav className="barra-de-baixo" aria-label="Menu">
      <div className="barra-itens vidro vidro-denso">
        <span ref={gota} className="barra-gota" aria-hidden="true" />
        {BARRA.map((i) => (
          <ItemDoMenu key={i.para} de={i} atual={i.para === dela} />
        ))}
      </div>
      <BotaoAnotar />
    </nav>
  );
}

/** Leva a marca do escolhido até o item atual. No caminho ela estica, passa um pouco do ponto e assenta. */
function useGota(dela: string) {
  const ref = useRef<HTMLSpanElement>(null);
  const ultimo = useRef<number | null>(null);
  useLayoutEffect(() => {
    const gota = ref.current;
    const barra = gota?.parentElement;
    if (!gota || !barra) return;
    const pousar = (escorrer: boolean) => {
      const item = barra.querySelector<HTMLElement>('[aria-current]');
      if (!item) return;
      const x = item.offsetLeft;
      const de = ultimo.current ?? x;
      ultimo.current = x;
      gota.style.width = `${item.offsetWidth}px`;
      gota.style.transform = `translateX(${x}px)`;
      if (escorrer && de !== x && !matchMedia('(prefers-reduced-motion: reduce)').matches) gota.animate(caminho(de, x), { duration: 560, easing: 'cubic-bezier(0.35, 0.1, 0.3, 1)' });
    };
    pousar(true);
    // Girou o celular ou mudou o tamanho da janela: a gota só se ajeita.
    const olheiro = new ResizeObserver(() => pousar(false));
    olheiro.observe(barra);
    return () => olheiro.disconnect();
  }, [dela]);
  return ref;
}

function caminho(de: number, ate: number): Keyframe[] {
  const em = (parte: number, largo: number, alto: number) => `translateX(${de + (ate - de) * parte}px) scale(${largo}, ${alto})`;
  // Quanto mais longe vai, mais estica.
  const estica = Math.min(1.7, 1.2 + Math.abs(ate - de) / 420);
  return [
    { transform: em(0, 1, 1) },
    { transform: em(0.45, estica, 0.8), offset: 0.38 },
    { transform: em(1.03, 0.9, 1.1), offset: 0.7 },
    { transform: em(0.995, 1.04, 0.97), offset: 0.86 },
    { transform: em(1, 1, 1) },
  ];
}
