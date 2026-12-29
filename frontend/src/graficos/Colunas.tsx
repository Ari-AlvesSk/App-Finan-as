import { Eixo, Figura, MARGEM, type PropsDoGrafico, Rotulos } from './Figura.tsx';
import { degraus, pular } from './escala.ts';

const VAO = 2;
const GROSSA = 24;

/** Canto redondo só na ponta do valor. A base fica reta no zero. */
function coluna(x: number, largura: number, base: number, ponta: number): string {
  const alto = Math.abs(base - ponta);
  const r = Math.min(4, largura / 2, alto);
  const s = ponta < base ? 1 : -1;
  return `M${x},${base}V${ponta + s * r}Q${x},${ponta} ${x + r},${ponta}H${x + largura - r}Q${x + largura},${ponta} ${x + largura},${ponta + s * r}V${base}Z`;
}

/** Uma ou mais colunas por mês (ou por dia da semana). */
export function Colunas(g: PropsDoGrafico) {
  const altura = g.altura ?? 200;
  const todos = g.series.flatMap((s) => s.valores.map((v) => v ?? 0));
  const marcas = degraus(Math.min(...todos), Math.max(...todos));
  const [de, ate] = [marcas[0] ?? 0, marcas.at(-1) ?? 1];
  const y = (v: number) => MARGEM.cima + ((ate - v) / (ate - de)) * (altura - MARGEM.cima - MARGEM.baixo);
  const faixa = (largura: number) => (largura - MARGEM.esquerda) / g.rotulos.length;
  const x = (i: number, largura: number) => MARGEM.esquerda + faixa(largura) * (i + 0.5);
  return (
    <Figura de={g} x={x} colunas>
      {(largura, escolhido) => {
        const f = faixa(largura);
        const n = g.series.length;
        const grossa = Math.max(2, Math.min(GROSSA, (f * 0.72 - VAO * (n - 1)) / n));
        const grupo = grossa * n + VAO * (n - 1);
        return (
          <svg width={largura} height={altura} aria-hidden="true" focusable="false">
            <rect x={x(escolhido, largura) - f / 2} y={0} width={f} height={altura} rx={8} className="grafico-faixa" />
            <Eixo marcas={marcas} y={y} largura={largura} />
            {g.series.map((s, k) =>
              s.valores.map((v, i) => (v ? <path key={`${s.nome}${i}`} d={coluna(x(i, largura) - grupo / 2 + k * (grossa + VAO), grossa, y(0), y(v))} className={`cor-${v < 0 ? 'ruim' : s.cor}`} /> : null)),
            )}
            <Rotulos textos={g.rotulos} x={(i) => x(i, largura)} altura={altura} passo={pular(g.rotulos.length, f, 34)} escolhido={escolhido} />
          </svg>
        );
      }}
    </Figura>
  );
}
