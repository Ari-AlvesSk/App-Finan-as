import { LoaderCircle, type LucideIcon, X } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import { Link, type LinkProps } from 'react-router';
import { classes } from '../util/texto.ts';
import { Icone, type TamanhoDoIcone } from './Icone.tsx';

type Jeito = 'principal' | 'secundario' | 'discreto' | 'perigo';
interface Aparencia {
  jeito?: Jeito;
  /** Mais baixo, para dentro de cartões e listas. */
  pequeno?: boolean;
  /** Ocupa a largura toda. */
  largo?: boolean;
  icone?: LucideIcon;
}

/** De que vidro é feito cada jeito de botão (vidro.css). Os outros são só texto ou cor. */
const VIDRO: Partial<Record<Jeito, string>> = { principal: 'vidro-cor', secundario: 'vidro' };

const classe = ({ jeito = 'secundario', pequeno, largo }: Aparencia, extra?: string) =>
  classes('botao', `botao-${jeito}`, VIDRO[jeito], pequeno && 'botao-pequeno', largo && 'botao-largo', extra);

export interface PropsDoBotao extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'>, Aparencia {
  children: ReactNode;
  /** Está trabalhando: gira e não aceita outro toque. */
  ocupado?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Botao({ jeito, pequeno, largo, icone, ocupado = false, children, className, type = 'button', disabled, onClick, ...resto }: PropsDoBotao) {
  return (
    <button
      {...resto}
      type={type}
      className={classe({ jeito, pequeno, largo } as Aparencia, className)}
      disabled={disabled}
      aria-busy={ocupado || undefined}
      // Continua recebendo o foco enquanto trabalha: quem usa leitor de tela não se perde.
      onClick={ocupado ? (e) => e.preventDefault() : onClick}
    >
      {ocupado ? <Girando /> : icone && <Icone de={icone} tamanho={pequeno ? 'pequeno' : 'normal'} />}
      <span className="botao-texto">{children}</span>
    </button>
  );
}

/** Link com cara de botão: para o que leva a outra tela. */
export function BotaoLink({ jeito, pequeno, largo, icone, children, className, ...resto }: Omit<LinkProps, 'children' | 'className'> & Aparencia & { children: ReactNode; className?: string }) {
  return (
    <Link {...resto} className={classe({ jeito, pequeno, largo } as Aparencia, className)}>
      {icone && <Icone de={icone} tamanho={pequeno ? 'pequeno' : 'normal'} />}
      <span className="botao-texto">{children}</span>
    </Link>
  );
}

export interface PropsDoBotaoDeIcone extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> {
  icone: LucideIcon;
  /** O que o botão faz. Aparece ao passar o mouse e é o que o leitor de tela fala. */
  rotulo: string;
  tamanho?: TamanhoDoIcone;
  /** Número em cima do ícone. */
  quantos?: number;
  ref?: Ref<HTMLButtonElement>;
}

export function BotaoDeIcone({ icone, rotulo, tamanho = 'normal', quantos, className, type = 'button', ...resto }: PropsDoBotaoDeIcone) {
  return (
    <button {...resto} type={type} title={rotulo} aria-label={quantos ? `${rotulo} (${quantos})` : rotulo} className={classes('botao-icone', className)}>
      <Icone de={icone} tamanho={tamanho} />
      {quantos ? (
        <span className="botao-icone-numero" aria-hidden="true">
          {quantos > 9 ? '9+' : quantos}
        </span>
      ) : null}
    </button>
  );
}

/** Botão redondo de vidro, solto no topo da tela. */
export const BotaoDoTopo = ({ className, ...resto }: PropsDoBotaoDeIcone) => <BotaoDeIcone {...resto} className={classes('botao-topo vidro', className)} />;

/** O X que fecha uma janela. */
export const BotaoDeFechar = ({ aoFechar }: { aoFechar: () => void }) => <BotaoDeIcone icone={X} rotulo="Fechar" tamanho="medio" className="botao-fechar vidro" onClick={aoFechar} />;

export function Girando() {
  return <LoaderCircle aria-hidden="true" focusable="false" className="girando" />;
}
