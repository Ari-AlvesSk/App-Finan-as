/**
 * A parte do vidro que o CSS sozinho não faz: a lente que abre quando o mouse ou o dedo chega e fecha
 * quando ele sai. O resto do vidro mora em ui/estilo/vidro.css.
 *
 * Uma mola leva --forca de 0 a 1. Com esse número o CSS abre o desfoque, cresce a peça e acende a luz.
 * Aqui ele também aumenta o desvio de um filtro SVG, que entorta a imagem na beira da peça. Só o
 * Chromium (Chrome, Edge, Android) aceita filtro SVG em `backdrop-filter`: nos outros navegadores, e
 * em aparelho com pouca memória, a peça se mexe do mesmo jeito, só que sem entortar.
 */

const NS = 'http://www.w3.org/2000/svg';
const PECAS = '.vidro, .vidro-cor, .chip, .abas a';
/** Até onde a mola vai com o mouse em cima e com a peça apertada. */
const MOUSE = 0.6;
const APERTO = 1;
/** Um toque rápido também mostra a lente: ela fica aberta pelo menos este tanto, em milissegundos. */
const MINIMO = 170;

/** Um passo da mola: passa um pouco do ponto, volta e assenta. `dt` em segundos. */
export function mola({ forca, veloc }: { forca: number; veloc: number }, alvo: number, dt: number): { forca: number; veloc: number } {
  for (let resta = Math.min(dt, 0.05); resta > 0; resta -= 0.004) {
    const h = Math.min(resta, 0.004);
    veloc += ((alvo - forca) * 300 - veloc * 19) * h;
    forca += veloc * h;
  }
  return { forca, veloc };
}

/**
 * Mapa de desvio de um retângulo de cantos redondos, em RGBA. Vermelho desvia na horizontal, verde na
 * vertical, e 128 não desvia. O miolo fica parado; a faixa da beira puxa a imagem para dentro, com
 * força que cresce como a curva de uma lente.
 */
export function mapaDaLente(largura: number, altura: number, raio: number, faixa: number): Uint8ClampedArray<ArrayBuffer> {
  const mapa = new Uint8ClampedArray(largura * altura * 4);
  for (let y = 0, i = 0; y < altura; y += 1) {
    for (let x = 0; x < largura; x += 1, i += 4) {
      const px = x + 0.5 - largura / 2;
      const py = y + 0.5 - altura / 2;
      const qx = Math.abs(px) - (largura / 2 - raio);
      const qy = Math.abs(py) - (altura / 2 - raio);
      const canto = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
      const atePonta = raio - canto - Math.min(Math.max(qx, qy), 0);
      // Para que lado fica a beira mais próxima.
      let nx = 0;
      let ny = 0;
      if (qx > 0 && qy > 0) {
        nx = (qx / canto) * Math.sign(px);
        ny = (qy / canto) * Math.sign(py);
      } else if (qx > qy) nx = Math.sign(px);
      else ny = Math.sign(py);
      const perto = Math.min(1, Math.max(0, 1 - atePonta / faixa));
      const forca = 1 - Math.sqrt(1 - perto * perto);
      mapa[i] = 128 - nx * forca * 127;
      mapa[i + 1] = 128 - ny * forca * 127;
      mapa[i + 2] = 128;
      mapa[i + 3] = 255;
    }
  }
  return mapa;
}

interface Lente {
  filtro: SVGElement;
  desvio: SVGElement;
  /** Desvio máximo, em pixels, e o que está valendo agora. */
  maximo: number;
  agora: number;
  /** O mapa já carregou. Antes disso o desvio fica em zero, que não mexe em nada. */
  pronta: boolean;
}

function aceitaLente(): boolean {
  const { userAgentData, deviceMemory = 8 } = navigator as { userAgentData?: { brands?: readonly { brand: string }[] }; deviceMemory?: number };
  return deviceMemory >= 4 && Boolean(userAgentData?.brands?.some((b) => b.brand === 'Chromium'));
}

/** O desenho do mapa de cada medida, para não refazer a cada toque. */
const mapas = new Map<string, string>();

function desenhoDoMapa(largura: number, altura: number, raio: number): string | null {
  const medida = `${largura}x${altura}x${raio}`;
  const guardado = mapas.get(medida);
  if (guardado) return guardado;
  const tela = document.createElement('canvas');
  tela.width = largura;
  tela.height = altura;
  const pincel = tela.getContext('2d');
  if (!pincel) return null;
  pincel.putImageData(new ImageData(mapaDaLente(largura, altura, raio, Math.min(raio, Math.max(9, altura * 0.42))), largura, altura), 0, 0);
  if (mapas.size > 60) mapas.clear();
  const desenho = tela.toDataURL();
  mapas.set(medida, desenho);
  return desenho;
}

function novo(nome: string, dados: Record<string, string | number>): SVGElement {
  const el = document.createElementNS(NS, nome);
  for (const [chave, valor] of Object.entries(dados)) el.setAttribute(chave, String(valor));
  return el;
}

let filtros: SVGElement | undefined;
let feitos = 0;

function porLente(el: HTMLElement): Lente | null {
  const largura = Math.round(el.offsetWidth);
  const altura = Math.round(el.offsetHeight);
  const raio = Math.round(Math.min(Number.parseFloat(getComputedStyle(el).borderTopLeftRadius) || 0, largura / 2, altura / 2));
  const desenho = largura < 8 || altura < 8 || raio < 4 ? null : desenhoDoMapa(largura, altura, raio);
  if (!desenho) return null;
  if (!filtros) {
    filtros = novo('svg', { 'aria-hidden': 'true', width: 0, height: 0 });
    filtros.style.position = 'absolute';
    document.body.append(filtros);
  }
  const area = { x: 0, y: 0, width: largura, height: altura };
  feitos += 1;
  const filtro = novo('filter', { id: `lente-${feitos}`, ...area, filterUnits: 'userSpaceOnUse', primitiveUnits: 'userSpaceOnUse', 'color-interpolation-filters': 'sRGB' });
  const mapa = novo('feImage', { href: desenho, ...area, preserveAspectRatio: 'none', result: 'mapa' });
  const desvio = novo('feDisplacementMap', { in: 'SourceGraphic', in2: 'mapa', scale: 0, xChannelSelector: 'R', yChannelSelector: 'G' });
  const lente: Lente = { filtro, desvio, maximo: Math.min(76, altura * 1.2), agora: 0, pronta: false };
  // O feImage não avisa quando carregou: uma imagem igual avisa por ele.
  const aviso = new Image();
  aviso.onload = () => requestAnimationFrame(() => (lente.pronta = true));
  aviso.src = desenho;
  filtro.append(mapa, desvio);
  filtros.append(filtro);
  el.style.setProperty('--lente', `url(#${filtro.id})`);
  el.toggleAttribute('data-lente', true);
  return lente;
}

interface Peca {
  forca: number;
  veloc: number;
  alvo: number;
  lente: Lente | null;
}
const acesas = new Map<HTMLElement, Peca>();
let quadro = 0;
let antes = 0;

function apagar(el: HTMLElement, peca: Peca): void {
  acesas.delete(el);
  peca.lente?.filtro.remove();
  el.toggleAttribute('data-lente', false);
  for (const nome of ['--forca', '--lente', '--x', '--y']) el.style.removeProperty(nome);
}

function andar(agora: number): void {
  const dt = antes ? (agora - antes) / 1000 : 0.016;
  antes = agora;
  let mexendo = false;
  for (const [el, peca] of acesas) {
    Object.assign(peca, mola(peca, peca.alvo, dt));
    const parou = Math.abs(peca.alvo - peca.forca) < 0.004 && Math.abs(peca.veloc) < 0.03;
    if (!el.isConnected || (parou && peca.alvo === 0)) {
      apagar(el, peca);
      continue;
    }
    if (parou) peca.forca = peca.alvo;
    el.style.setProperty('--forca', peca.forca.toFixed(3));
    const { lente } = peca;
    let alcancou = true;
    if (lente) {
      const alvo = lente.pronta ? lente.maximo * Math.max(0, peca.forca) : 0;
      lente.agora += (alvo - lente.agora) * Math.min(1, dt * 24);
      alcancou = lente.pronta && Math.abs(alvo - lente.agora) < 0.3;
      lente.desvio.setAttribute('scale', lente.agora.toFixed(1));
    }
    if (!parou || !alcancou) mexendo = true;
  }
  quadro = mexendo ? requestAnimationFrame(andar) : 0;
}

function levar(el: HTMLElement, alvo: number): void {
  let peca = acesas.get(el);
  if (!peca) {
    if (alvo === 0) return;
    // Dentro de outra peça ou de uma janela não há o que entortar: só cresce e acende.
    const solta = !el.parentElement?.closest('.vidro, .folha');
    peca = { forca: 0, veloc: 0, alvo, lente: solta && aceitaLente() ? porLente(el) : null };
    acesas.set(el, peca);
  }
  peca.alvo = alvo;
  if (quadro) return;
  antes = 0;
  quadro = requestAnimationFrame(andar);
}

/** Liga o vidro do app inteiro, uma vez só. Vale para toda peça, também as que aparecem depois. */
export function ligarVidro(): void {
  const menosAnimacao = matchMedia('(prefers-reduced-motion: reduce)');
  let comMouse: HTMLElement | null = null;
  let apertada: { el: HTMLElement; desde: number } | null = null;

  const achar = (e: Event): HTMLElement | null => {
    const el = e.target instanceof Element ? e.target.closest<HTMLElement>(PECAS) : null;
    return el && !el.matches('.vidro-parado, :disabled, [aria-disabled="true"]') ? el : null;
  };
  const apontar = (el: HTMLElement, e: PointerEvent) => {
    const { left, top } = el.getBoundingClientRect();
    el.style.setProperty('--x', `${Math.round(e.clientX - left)}px`);
    el.style.setProperty('--y', `${Math.round(e.clientY - top)}px`);
  };
  const ir = (el: HTMLElement, alvo: number) => {
    if (!menosAnimacao.matches) levar(el, alvo);
  };
  const soltar = () => {
    if (!apertada) return;
    const { el, desde } = apertada;
    apertada = null;
    setTimeout(() => apertada?.el !== el && ir(el, comMouse === el ? MOUSE : 0), Math.max(0, MINIMO - (performance.now() - desde)));
  };
  const passar = (el: HTMLElement | null) => {
    if (el === comMouse) return;
    if (comMouse && apertada?.el !== comMouse) ir(comMouse, 0);
    comMouse = el;
    if (el && apertada?.el !== el) ir(el, MOUSE);
  };

  const quieto = { passive: true };
  document.addEventListener(
    'pointerover',
    (e) => {
      if (e.pointerType === 'touch') return;
      const el = achar(e);
      if (el) apontar(el, e);
      passar(el);
    },
    quieto,
  );
  document.documentElement.addEventListener('pointerleave', () => passar(null), quieto);
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = achar(e);
      if (!el) return;
      apertada = { el, desde: performance.now() };
      apontar(el, e);
      ir(el, APERTO);
    },
    quieto,
  );
  document.addEventListener(
    'pointermove',
    (e) => {
      const el = apertada?.el ?? comMouse;
      if (el) apontar(el, e);
    },
    quieto,
  );
  document.addEventListener('pointerup', soltar, quieto);
  document.addEventListener('pointercancel', soltar, quieto);
}
