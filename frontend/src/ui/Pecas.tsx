import { ChevronDown, ChevronLeft, ChevronRight, type LucideIcon } from 'lucide-react';
import { type CSSProperties, type ReactNode, useEffect, useRef } from 'react';
import { Link, type To, useNavigate } from 'react-router';
import { marca } from '../marca.ts';
import { type Mes, mesPorExtenso, somarMeses } from '../util/datas.ts';
import { classes, comMaiuscula } from '../util/texto.ts';
import { BotaoDeIcone } from './Botao.tsx';
import { Icone } from './Icone.tsx';

// ----- Página -----

/** Título, ações e conteúdo de uma tela. O título também vai para a aba do navegador. */
export function Pagina({ titulo, antes, acoes, voltar, larga = false, children, className }: { titulo: string; /** Acima do título. */ antes?: ReactNode; acoes?: ReactNode; /** Para onde vai a seta de voltar. */ voltar?: To; larga?: boolean; children: ReactNode; className?: string }) {
  useEffect(() => {
    document.title = `${titulo} | ${marca.nome}`;
  }, [titulo]);
  const ir = useNavigate();
  return (
    <div className={classes('pagina', larga && 'pagina-larga', className)}>
      <header className="pagina-topo">
        {voltar !== undefined && <BotaoDeIcone icone={ChevronLeft} rotulo="Voltar" tamanho="grande" className="pagina-voltar" onClick={() => void ir(voltar)} />}
        <div className="pagina-titulo">
          {antes}
          <h1>{titulo}</h1>
        </div>
        {acoes && <div className="pagina-acoes">{acoes}</div>}
      </header>
      {children}
    </div>
  );
}

// ----- Arrumação -----

type Folga = 1 | 2 | 3 | 4 | 5 | 6 | 8;
const folga = (n: Folga) => ({ '--folga': `var(--e${n})` }) as CSSProperties;

/** Um embaixo do outro. */
export const Pilha = ({ folga: f = 4, children, className }: { folga?: Folga; children: ReactNode; className?: string }) => (
  <div className={classes('pilha', className)} style={folga(f)}>
    {children}
  </div>
);
/** Um ao lado do outro, quebrando a linha quando não cabe. */
export const Fila = ({ folga: f = 2, entre = false, children, className }: { folga?: Folga; /** Empurra para as pontas. */ entre?: boolean; children: ReactNode; className?: string }) => (
  <div className={classes('fila', entre && 'fila-entre', className)} style={folga(f)}>
    {children}
  </div>
);
/** Colunas iguais que se ajeitam à largura. `minimo` é a menor largura de cada uma. */
export const Grade = ({ minimo = '16rem', folga: f = 4, children, className }: { minimo?: string; folga?: Folga; children: ReactNode; className?: string }) => (
  <div className={classes('grade', className)} style={{ ...folga(f), '--minimo': minimo } as CSSProperties}>
    {children}
  </div>
);

/** Coluna estreita ao lado do conteúdo no computador. No celular ela fica em cima. */
export const ComLado = ({ lado, fim, children, direita = false }: { lado: ReactNode; /** Vai embaixo do lado no computador e para o fim da tela no celular. */ fim?: ReactNode; children: ReactNode; /** A coluna estreita fica à direita. */ direita?: boolean }) => (
  <div className={classes('com-lado', direita && 'com-lado-direita')}>
    <div className="com-lado-coluna">{lado}</div>
    <div className="com-lado-principal">{children}</div>
    {fim && <div className="com-lado-fim">{fim}</div>}
  </div>
);

/** Partes de uma mesma tela. Cada uma tem endereço, então o voltar do celular funciona. */
export function Abas({ rotulo, opcoes }: { rotulo: string; opcoes: readonly { para: To; rotulo: string; atual: boolean }[] }) {
  const trilho = useRef<HTMLElement>(null);
  const atual = opcoes.findIndex((o) => o.atual);
  // No celular a aba aberta pode estar fora da vista: rola até ela, sem mexer na página.
  useEffect(() => {
    const caixa = trilho.current;
    const alvo = caixa?.querySelector<HTMLElement>('[aria-current]');
    if (caixa && alvo) caixa.scrollLeft = alvo.offsetLeft - caixa.offsetLeft - (caixa.clientWidth - alvo.offsetWidth) / 2;
  }, [atual]);
  return (
    <nav ref={trilho} className="abas" aria-label={rotulo}>
      {opcoes.map((o) => (
        <Link key={o.rotulo} to={o.para} replace preventScrollReset aria-current={o.atual ? 'page' : undefined}>
          {o.rotulo}
        </Link>
      ))}
    </nav>
  );
}

/** O que fica guardado atrás de um toque: opções a mais, a tabela de um gráfico. */
export const Abrir = ({ rotulo, children }: { rotulo: ReactNode; children: ReactNode }) => (
  <details className="abrir">
    <summary>
      <span>{rotulo}</span>
      <Icone de={ChevronDown} tamanho="pequeno" />
    </summary>
    {children}
  </details>
);

// ----- Cartão -----

/** Cartão inteiro que leva a outra tela. */
export const CartaoToque = ({ para, children, className, rotulo }: { para: To; children: ReactNode; className?: string; /** O que o leitor de tela fala, quando o conteúdo não basta. */ rotulo?: string }) => (
  <Link to={para} className={classes('cartao', 'cartao-toque', className)} aria-label={rotulo}>
    {children}
  </Link>
);

export function Cartao({ titulo, acao, children, className, justo = false, id }: { titulo?: ReactNode; /** No canto do título: "Ver todos". */ acao?: ReactNode; children?: ReactNode; className?: string; /** Sem folga em cima e embaixo, para listas. */ justo?: boolean; id?: string }) {
  return (
    <section className={classes('cartao', justo && 'cartao-justo', className)} id={id}>
      {(titulo || acao) && (
        <header className="cartao-topo">
          <h2>{titulo}</h2>
          {acao}
        </header>
      )}
      {children}
    </section>
  );
}

/** Rótulo pequeno em cima e um número grande embaixo. */
export function Numero({ rotulo, children, depois, grande = false }: { rotulo: ReactNode; children: ReactNode; depois?: ReactNode; grande?: boolean }) {
  return (
    <div className={classes('dado', grande && 'dado-grande')}>
      <span className="dado-rotulo">{rotulo}</span>
      <span className="dado-valor">{children}</span>
      {depois && <span className="dado-depois">{depois}</span>}
    </div>
  );
}

// ----- Listas -----

export const Lista = ({ children, className, rotulo }: { children: ReactNode; className?: string; rotulo?: string }) => (
  <ul className={classes('lista', className)} aria-label={rotulo}>
    {children}
  </ul>
);

interface PropsDaLinha {
  /** Fora do toque da linha, na frente: a caixinha de marcar. */
  antes?: ReactNode;
  /** Ícone ou marca, à esquerda. */
  inicio?: ReactNode;
  titulo: ReactNode;
  detalhe?: ReactNode;
  /** Valor, à direita. */
  fim?: ReactNode;
  /** Embaixo do valor. */
  fimDetalhe?: ReactNode;
  aoTocar?: () => void;
  para?: To;
  /** Fica fora do toque da linha: botão, menu. */
  acao?: ReactNode;
  seta?: boolean;
  apagada?: boolean;
  className?: string;
}
/** Linha de lista. Com `aoTocar` ou `para`, a linha inteira é o botão. */
export function Linha({ antes, inicio, titulo, detalhe, fim, fimDetalhe, aoTocar, para, acao, seta, apagada, className }: PropsDaLinha) {
  const miolo = (
    <>
      {inicio}
      <span className="linha-meio">
        <span className="linha-titulo">{titulo}</span>
        {detalhe && <span className="linha-detalhe">{detalhe}</span>}
      </span>
      {(fim !== undefined || fimDetalhe) && (
        <span className="linha-fim">
          {fim}
          {fimDetalhe && <span className="linha-detalhe">{fimDetalhe}</span>}
        </span>
      )}
      {seta && <Icone de={ChevronRight} tamanho="pequeno" />}
    </>
  );
  return (
    <li className={classes('linha', apagada && 'linha-apagada', className)}>
      {antes}
      {para !== undefined ? (
        <Link to={para} className="linha-toque">
          {miolo}
        </Link>
      ) : aoTocar ? (
        <button type="button" onClick={aoTocar} className="linha-toque">
          {miolo}
        </button>
      ) : (
        <div className="linha-toque">{miolo}</div>
      )}
      {acao}
    </li>
  );
}

/** Dois ou três números lado a lado. No celular o primeiro, que é o principal, ocupa a linha inteira. */
export const Numeros = ({ children, className }: { children: ReactNode; className?: string }) => <div className={classes('numeros', className)}>{children}</div>;

/** Uma parte da lista com nome em cima: um dia, um mês. */
export const Trecho = ({ nome, fim, children }: { nome: string; /** À direita do nome: o total. */ fim?: ReactNode; children: ReactNode }) => (
  <section aria-label={nome}>
    <h2 className="trecho">
      <span>{nome}</span>
      {fim && <span className="trecho-fim">{fim}</span>}
    </h2>
    <Cartao justo>
      <Lista>{children}</Lista>
    </Cartao>
  </section>
);

/** "Saldo de hoje ........ R$ 100,00". Para explicar uma conta. */
export const Soma = ({ rotulo, children, forte = false }: { rotulo: ReactNode; children: ReactNode; forte?: boolean }) => (
  <div className={classes('soma', forte && 'soma-forte')}>
    <dt>{rotulo}</dt>
    <dd>{children}</dd>
  </div>
);
export const Somas = ({ children }: { children: ReactNode }) => <dl className="somas">{children}</dl>;

/** Barra solta embaixo da tela, por cima do menu: o que fazer com o que está marcado. */
export const BarraSolta = ({ rotulo, children }: { rotulo: string; children: ReactNode }) => (
  <div className="barra-solta" role="region" aria-label={rotulo}>
    <div className="barra-solta-placa vidro vidro-denso vidro-parado">{children}</div>
  </div>
);

// ----- Miudezas -----

export type Tom = 'neutro' | 'marca' | 'bom' | 'atencao' | 'ruim' | 'info';
export const Etiqueta = ({ tom = 'neutro', icone, children }: { tom?: Tom; icone?: LucideIcon; children: ReactNode }) => (
  <span className={classes('etiqueta', `etiqueta-${tom}`)}>
    {icone && <Icone de={icone} tamanho="mini" />}
    {children}
  </span>
);

/** Recado dentro da tela: explicação, atenção, erro. */
export function Recado({ tom = 'info', icone, titulo, children, acao }: { tom?: Tom; icone?: LucideIcon; titulo?: ReactNode; children?: ReactNode; acao?: ReactNode }) {
  return (
    <div className={classes('recado', `recado-${tom}`)}>
      {icone && <Icone de={icone} />}
      <div className="recado-texto">
        {titulo && <b>{titulo}</b>}
        {children && <div>{children}</div>}
        {acao && <div className="recado-acao">{acao}</div>}
      </div>
    </div>
  );
}

/** Passo a passo numerado. */
export const Passos = ({ children }: { children: ReactNode }) => <ol className="passos-simples">{children}</ol>;

/** Quanto de um total já foi. `alerta` muda a cor quando está perto ou passou. */
export function Barra({ porcentagem, rotulo, alerta = 'tranquilo', marca: ideal }: { porcentagem: number; rotulo: string; alerta?: 'tranquilo' | 'atencao' | 'estourou'; /** Risco no lugar ideal, de 0 a 100. */ marca?: number }) {
  const cheia = Math.max(0, Math.min(100, porcentagem));
  return (
    <div className={classes('barra', `barra-${alerta}`)} role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(cheia)} aria-valuetext={`${Math.round(porcentagem)}%`}>
      <span style={{ width: `${cheia}%` }} />
      {ideal !== undefined && <i style={{ left: `${ideal}%` }} />}
    </div>
  );
}

/** Setas para trocar o mês. Tocar no nome volta para o mês de hoje. */
export function TrocaDeMes({ mes, atual, aoMudar, maximo }: { mes: Mes; atual: Mes; aoMudar: (mes: Mes) => void; /** Último mês que dá para ver. */ maximo?: Mes }) {
  const longe = mes !== atual;
  return (
    <div className="troca-de-mes" role="group" aria-label="Mês">
      <BotaoDeIcone icone={ChevronLeft} rotulo="Mês anterior" onClick={() => aoMudar(somarMeses(mes, -1))} />
      <button type="button" className="troca-nome" disabled={!longe} onClick={() => aoMudar(atual)} title={longe ? 'Voltar para o mês de hoje' : undefined}>
        <span aria-live="polite">{comMaiuscula(mesPorExtenso(mes))}</span>
        {longe && <small>Voltar para hoje</small>}
      </button>
      <BotaoDeIcone icone={ChevronRight} rotulo="Próximo mês" disabled={maximo !== undefined && mes >= maximo} onClick={() => aoMudar(somarMeses(mes, 1))} />
    </div>
  );
}
