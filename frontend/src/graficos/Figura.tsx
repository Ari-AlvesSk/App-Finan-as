import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { useEsconder } from '../api/pessoa.ts';
import { useDinheiro } from '../ui/Dinheiro.tsx';
import { Abrir } from '../ui/Pecas.tsx';
import { classes } from '../util/texto.ts';
import { curto } from './escala.ts';
import './graficos.css';

/** a: o assunto do gráfico. b: a outra série. fundo: contexto, para comparar. */
export type CorDeSerie = 'a' | 'b' | 'fundo';
export interface Serie {
  nome: string;
  cor: CorDeSerie;
  /** Um por posição. null: ainda não existe (dia que não chegou). */
  valores: readonly (number | null)[];
}
export interface PropsDoGrafico {
  /** O que o gráfico conta, em uma frase, para quem não vê o desenho. */
  resumo: string;
  /** Nome curto de cada posição, embaixo do desenho. */
  rotulos: readonly string[];
  /** Nome inteiro de cada posição, na leitura e na tabela. */
  nomes: readonly string[];
  series: readonly Serie[];
  /** Entram na leitura e na tabela, mas não no desenho. */
  extras?: readonly { nome: string; valores: readonly (number | null)[]; soNaTabela?: boolean }[];
  /** Posição mostrada quando ninguém escolheu outra. */
  inicial?: number;
  /** Título da primeira coluna da tabela. */
  eixo?: string;
  altura?: number;
}

export const MARGEM = { cima: 10, baixo: 22, esquerda: 48 } as const;

/**
 * Moldura de todo gráfico: em cima a leitura da posição escolhida, que também serve de legenda; no
 * meio o desenho; embaixo os mesmos números em tabela. Passe o dedo, o mouse ou use as setas.
 */
export function Figura({ de: g, x, colunas = false, children }: { de: PropsDoGrafico; /** A legenda imita o desenho: quadrado para coluna, traço para linha. */ colunas?: boolean; /** Posição do meio de cada item, dada a largura. */ x: (i: number, largura: number) => number; children: (largura: number, escolhido: number) => ReactNode }) {
  const dinheiro = useDinheiro();
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(0);
  const [escolhido, setEscolhido] = useState<number | null>(null);
  const quantos = g.rotulos.length;
  const atual = Math.min(quantos - 1, escolhido ?? g.inicial ?? quantos - 1);

  useEffect(() => {
    const alvo = caixa.current;
    if (!alvo) return;
    const medir = new ResizeObserver(([e]) => e && setLargura(Math.round(e.contentRect.width)));
    medir.observe(alvo);
    return () => medir.disconnect();
  }, []);

  const apontar = (e: PointerEvent) => {
    const r = caixa.current?.getBoundingClientRect();
    if (!r) return;
    const px = e.clientX - r.left;
    let melhor = 0;
    for (let i = 1; i < quantos; i += 1) if (Math.abs(x(i, largura) - px) < Math.abs(x(melhor, largura) - px)) melhor = i;
    setEscolhido(melhor);
  };
  const teclar = (e: KeyboardEvent) => {
    const para = { ArrowLeft: atual - 1, ArrowRight: atual + 1, Home: 0, End: quantos - 1 }[e.key];
    if (para === undefined) return;
    e.preventDefault();
    setEscolhido(Math.max(0, Math.min(quantos - 1, para)));
  };
  const texto = (v: number | null | undefined) => (v === null || v === undefined ? '' : dinheiro(v));
  const partes = [...g.series, ...(g.extras ?? [])];
  return (
    <figure className="figura">
      <figcaption className="figura-leitura" aria-live="polite">
        <span className="figura-onde">{g.nomes[atual]}</span>
        <span className="figura-valores">
          {partes.filter((s) => !('soNaTabela' in s && s.soNaTabela)).map((s) => {
            const v = s.valores[atual];
            return (
              <span key={s.nome} className="figura-valor">
                <span className="figura-nome">
                  {'cor' in s && g.series.length > 1 && <i className={classes('figura-cor', `figura-cor-${s.cor}`, colunas && 'figura-cor-coluna')} aria-hidden="true" />}
                  {s.nome}
                </span>
                <b className="numero">{texto(v) || 'Sem valor'}</b>
              </span>
            );
          })}
        </span>
      </figcaption>
      <div
        ref={caixa}
        className="figura-desenho"
        style={{ height: g.altura ?? 200 }}
        role="group"
        aria-label={`${g.resumo} Use as setas para ver cada ponto.`}
        tabIndex={0}
        onPointerMove={apontar}
        onPointerDown={apontar}
        onPointerLeave={(e) => e.pointerType === 'mouse' && setEscolhido(null)}
        onKeyDown={teclar}
      >
        {largura > 0 && children(largura, atual)}
      </div>
      <Abrir rotulo="Ver os números">
        <div className="figura-rola">
          <table>
            <thead>
              <tr>
                <th scope="col">{g.eixo ?? 'Mês'}</th>
                {partes.map((s) => (
                  <th key={s.nome} scope="col">
                    {s.nome}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {g.nomes.map((n, i) => (
                <tr key={n}>
                  <th scope="row">{n}</th>
                  {partes.map((s) => (
                    <td key={s.nome}>{texto(s.valores[i])}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Abrir>
    </figure>
  );
}

/** Linhas finas na horizontal, com o valor de cada uma. O zero fica mais forte. */
export function Eixo({ marcas, y, largura }: { marcas: readonly number[]; y: (v: number) => number; largura: number }) {
  const [escondido] = useEsconder();
  return (
    <g>
      {marcas.map((m) => (
        <g key={m}>
          <line x1={MARGEM.esquerda} x2={largura} y1={y(m)} y2={y(m)} className={classes('eixo-linha', m === 0 && 'eixo-zero')} />
          <text x={MARGEM.esquerda - 8} y={y(m)} dy="0.32em" textAnchor="end" className="eixo-texto">
            {escondido ? '•••' : curto(m)}
          </text>
        </g>
      ))}
    </g>
  );
}

/** Nomes embaixo do desenho. Pula alguns quando não cabem, mas nunca o escolhido. */
export function Rotulos({ textos, x, altura, passo, escolhido }: { textos: readonly string[]; x: (i: number) => number; altura: number; passo: number; escolhido: number }) {
  return (
    <g>
      {textos.map((t, i) => {
        const perto = Math.abs(i - escolhido) < passo && i !== escolhido;
        if (i !== escolhido && (i % passo !== 0 || perto)) return null;
        return (
          <text key={i} x={x(i)} y={altura - 6} textAnchor="middle" className={classes('eixo-texto', i === escolhido && 'eixo-escolhido')}>
            {t}
          </text>
        );
      })}
    </g>
  );
}
