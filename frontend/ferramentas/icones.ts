/**
 * Refaz os ícones do aplicativo a partir de public/icone.svg e a imagem que aparece quando alguém
 * manda o link do site (public/previa.jpg), com o Edge que já vem no Windows.
 * Uso: npm run icones. Só é preciso quando o desenho, o nome ou a frase do app mudar.
 */
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const caminho = (relativo: string) => fileURLToPath(new URL(relativo, import.meta.url));
const svg = readFileSync(caminho('../public/icone.svg'), 'utf8');
if (!svg.includes('<g id="desenho"')) throw new Error('icone.svg precisa ter o desenho dentro de <g id="desenho">, separado do fundo');
/** O celular corta o ícone do jeito dele: fundo até a borda e só o desenho menor, no meio. */
const inteiro = (escala: number) => svg.replace(/ rx="116"/, '').replace('<g id="desenho"', `<g id="desenho" transform="translate(256 256) scale(${escala}) translate(-256 -256)"`);

const ICONES = [
  { nome: 'icone-192.png', lado: 192, desenho: svg },
  { nome: 'icone-512.png', lado: 512, desenho: svg },
  { nome: 'mascara-512.png', lado: 512, desenho: inteiro(0.8) },
  { nome: 'apple-180.png', lado: 180, desenho: inteiro(0.9) },
];

/** A prévia do link usa as cores, a letra e a frase de verdade do app. */
function previa(): string {
  const marca = JSON.parse(readFileSync(caminho('../marca.json'), 'utf8')) as { nome: string; frase: string };
  const letra = readFileSync(caminho('../node_modules/@fontsource-variable/sora/files/sora-latin-wght-normal.woff2')).toString('base64');
  return `<!doctype html><html data-tema="escuro"><style>
@font-face { font-family: 'Sora Variable'; src: url(data:font/woff2;base64,${letra}) format('woff2'); font-weight: 100 800; }
${readFileSync(caminho('../src/estilo/tokens.css'), 'utf8')}
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; padding: 0 72px; display: grid; grid-template-columns: 1fr 440px; gap: 56px; align-items: center; background: var(--veu-do-fundo), var(--fundo-vivo); color: var(--tinta); font-family: var(--letra); }
svg { display: block; width: 128px; height: 128px; filter: drop-shadow(0 14px 30px rgb(0 0 0 / 0.35)); }
h1 { margin: 36px 0 20px; font-size: 76px; line-height: 1.02; font-weight: 600; letter-spacing: -0.045em; }
p { font-size: 32px; line-height: 1.35; color: var(--tinta-2); text-wrap: balance; }
.lado { display: grid; gap: 18px; }
.bloco { padding: 34px 36px; border-radius: 40px; color: var(--bloco-tinta); background: radial-gradient(circle at 96% -20%, var(--bloco-claro) 0 130px, transparent 131px), radial-gradient(circle at 62% 150%, var(--bloco-escuro) 0 140px, transparent 141px), var(--bloco); box-shadow: var(--cartao-beira); }
.bloco span { display: block; font-size: 25px; color: var(--bloco-tinta-2); }
.bloco b { display: block; font-size: 74px; line-height: 1.15; font-weight: 600; letter-spacing: -0.045em; }
.lista { padding: 8px 34px; border-radius: 40px; background: var(--cartao); box-shadow: var(--cartao-beira); }
.lista div { display: flex; justify-content: space-between; padding: 24px 0; font-size: 28px; font-weight: 500; }
.lista div + div { border-top: 1px solid var(--linha); }
.lista b { font-weight: 600; letter-spacing: -0.02em; }
</style><body>
<div>${svg}<h1>${marca.nome}</h1><p>${marca.frase}</p></div>
<div class="lado"><div class="bloco"><span>Pode gastar por dia</span><b>R$&nbsp;64,20</b><span>sem faltar no fim do mês</span></div>
<div class="lista"><div>Mercado<b>-R$&nbsp;187,45</b></div><div>Salário<b>+R$&nbsp;3.200,00</b></div></div></div>
</body></html>`;
}

mkdirSync(caminho('../public/icones'), { recursive: true });
const navegador = await chromium.launch({ channel: 'msedge' });
try {
  for (const { nome, lado, desenho } of ICONES) {
    const pagina = await navegador.newPage({ viewport: { width: lado, height: lado } });
    await pagina.setContent(`<style>*{margin:0}svg{display:block;width:${lado}px;height:${lado}px}</style>${desenho}`);
    await pagina.screenshot({ path: caminho(`../public/icones/${nome}`), omitBackground: true });
    await pagina.close();
  }
  const pagina = await navegador.newPage({ viewport: { width: 1200, height: 630 } });
  await pagina.setContent(previa());
  await pagina.evaluate(() => document.fonts.ready.then(() => undefined));
  await pagina.screenshot({ path: caminho('../public/previa.jpg'), type: 'jpeg', quality: 86 });
} finally {
  await navegador.close();
}
console.log(`${ICONES.length} ícones em public/icones e a prévia do link em public/previa.jpg`);
