import { useId } from 'react';
import { Eixo, Figura, MARGEM, type PropsDoGrafico, Rotulos } from './Figura.tsx';
import { degraus, pular } from './escala.ts';

/** Uma ou duas linhas ao longo do tempo. A primeira é o assunto e ganha a área. Abaixo de zero muda para a cor de alerta. */
export function Linhas(g: PropsDoGrafico & { /** Espaço que cada rótulo de baixo ocupa. */ rotulo?: number; /** Um ponto da primeira linha que merece nome escrito ao lado: o mais baixo, por exemplo. */ marcar?: { posicao: number; texto: string } }) {
  const id = useId();
  const altura = g.altura ?? 200;
  const todos = g.series.flatMap((s) => s.valores.filter((v): v is number => v !== null));
  const marcas = degraus(Math.min(0, ...todos), Math.max(0, ...todos));
  const [de, ate] = [marcas[0] ?? 0, marcas.at(-1) ?? 1];
  const chao = altura - MARGEM.baixo;
  const y = (v: number) => MARGEM.cima + ((ate - v) / (ate - de)) * (chao - MARGEM.cima);
  const passo = (largura: number) => (largura - MARGEM.esquerda - 20) / Math.max(1, g.rotulos.length - 1);
  const x = (i: number, largura: number) => MARGEM.esquerda + 10 + passo(largura) * i;
  const zero = y(0);
  return (
    <Figura de={g} x={x}>
      {(largura, escolhido) => (
        <svg width={largura} height={altura} aria-hidden="true" focusable="false">
          <clipPath id={`${id}c`}>
            <rect x={0} y={0} width={largura} height={zero} />
          </clipPath>
          <clipPath id={`${id}b`}>
            <rect x={0} y={zero} width={largura} height={altura} />
          </clipPath>
          <Eixo marcas={marcas} y={y} largura={largura} />
          <line x1={x(escolhido, largura)} x2={x(escolhido, largura)} y1={MARGEM.cima} y2={chao} className="grafico-mira" />
          {[...g.series].reverse().map((s) => {
            const pontos = s.valores.flatMap((v, i) => (v === null ? [] : [[x(i, largura), y(v)] as const]));
            const [primeiro, ultimo] = [pontos[0], pontos.at(-1)];
            if (!primeiro || !ultimo) return null;
            const caminho = `M${pontos.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join('L')}`;
            const area = `${caminho}L${ultimo[0]},${zero}L${primeiro[0]},${zero}Z`;
            const v = s.valores[escolhido];
            return (
              <g key={s.nome}>
                {s === g.series[0] && (
                  <>
                    <path d={area} clipPath={`url(#${id}c)`} className={`grafico-area cor-${s.cor}`} />
                    <path d={area} clipPath={`url(#${id}b)`} className="grafico-area cor-ruim" />
                  </>
                )}
                <path d={caminho} clipPath={`url(#${id}c)`} className={`grafico-linha linha-${s.cor}`} />
                <path d={caminho} clipPath={`url(#${id}b)`} className={`grafico-linha linha-${s.cor === 'fundo' ? 'fundo' : 'ruim'}`} />
                {v !== null && v !== undefined && <circle cx={x(escolhido, largura)} cy={y(v)} r={5} className={`grafico-ponto cor-${v < 0 && s.cor !== 'fundo' ? 'ruim' : s.cor}`} />}
              </g>
            );
          })}
          {g.marcar && g.marcar.posicao !== escolhido && <Marcado de={g.marcar} x={x(g.marcar.posicao, largura)} y={y(g.series[0]?.valores[g.marcar.posicao] ?? 0)} chao={chao} largura={largura} />}
          <Rotulos textos={g.rotulos} x={(i) => x(i, largura)} altura={altura} passo={pular(g.rotulos.length, passo(largura), g.rotulo ?? 34)} escolhido={escolhido} />
        </svg>
      )}
    </Figura>
  );
}

/** O nome fica embaixo do ponto. Sem espaço até o chão fica só o ponto, para não escrever em cima da linha. */
function Marcado({ de, x, y, chao, largura }: { de: { texto: string }; x: number; y: number; chao: number; largura: number }) {
  const beira = 72;
  return (
    <g>
      <circle cx={x} cy={y} r={4} className="grafico-marcado" />
      {chao - y >= 23 && (
        <text x={x} y={y + 19} textAnchor={x < MARGEM.esquerda + beira ? 'start' : x > largura - beira ? 'end' : 'middle'} className="eixo-texto eixo-escolhido">
          {de.texto}
        </text>
      )}
    </g>
  );
}
