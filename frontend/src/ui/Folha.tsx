import { type ReactNode, useEffect, useEffectEvent, useId, useRef, useState } from 'react';
import { abrirJanela } from '../util/janelas.ts';
import { classes } from '../util/texto.ts';
import { BotaoDeFechar } from './Botao.tsx';

/** Tempo da saída. Igual ao do CSS. */
const SAIDA = 180;

/**
 * Para a janela que só existe enquanto está aberta: `fechar` faz a animação de saída e depois avisa
 * quem abriu.
 */
export function useSaida(aoFechar: () => void): [aberta: boolean, fechar: () => void] {
  const [aberta, setAberta] = useState(true);
  return [
    aberta,
    () => {
      setAberta(false);
      setTimeout(aoFechar, SAIDA + 20);
    },
  ];
}

export interface PropsDaFolha {
  aberta: boolean;
  aoFechar: () => void;
  titulo: ReactNode;
  children: ReactNode;
  /** Botões que ficam sempre à vista, embaixo. */
  rodape?: ReactNode;
  /** Ao lado do título, antes do X. */
  acoes?: ReactNode;
  largura?: 'pequena' | 'normal' | 'larga';
  /** Algo foi digitado: tocar fora não fecha. */
  segurar?: boolean;
  className?: string;
}

/**
 * Sobe de baixo no celular e vira janela no computador. Usa o <dialog> do navegador, que já prende o
 * foco, fecha com Esc e devolve o foco para onde estava. O voltar e a troca de tela também fecham, em
 * qualquer navegador: ver util/janelas.ts.
 */
export function Folha({ aberta, aoFechar, titulo, children, rodape, acoes, largura = 'normal', segurar = false, className }: PropsDaFolha) {
  const janela = useRef<HTMLDialogElement>(null);
  const [montada, setMontada] = useState(aberta);
  const [saindo, setSaindo] = useState(false);
  const id = useId();
  if (aberta && !montada) setMontada(true);
  if (aberta && saindo) setSaindo(false);

  useEffect(() => {
    if (!montada) return;
    const d = janela.current;
    if (aberta) {
      if (d && !d.open) d.showModal();
      return;
    }
    setSaindo(true);
    const fim = setTimeout(() => {
      d?.close();
      setMontada(false);
      setSaindo(false);
    }, SAIDA);
    return () => clearTimeout(fim);
  }, [aberta, montada]);

  const pedirParaFechar = useEffectEvent(() => aoFechar());
  useEffect(() => (aberta ? abrirJanela(() => pedirParaFechar()) : undefined), [aberta]);

  if (!montada) return null;
  return (
    <dialog
      ref={janela}
      className={classes('folha', `folha-${largura}`, saindo && 'folha-saindo', className)}
      aria-labelledby={id}
      onCancel={(e) => {
        // O evento também sobe de dentro (escolher arquivo, por exemplo): só vale o da própria janela.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        aoFechar();
      }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !segurar) aoFechar();
      }}
    >
      <div className="folha-caixa">
        <header className="folha-topo">
          <h2 id={id}>{titulo}</h2>
          {acoes}
          <BotaoDeFechar aoFechar={aoFechar} />
        </header>
        <div className="folha-miolo">{children}</div>
        {rodape && <footer className="folha-rodape">{rodape}</footer>}
      </div>
    </dialog>
  );
}
