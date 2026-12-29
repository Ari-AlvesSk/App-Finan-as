/** Coisas do navegador que o app acompanha: teclado aberto no celular, copiar e baixar. */

/**
 * No iPhone o teclado cobre a página sem avisar o CSS. Estas duas medidas deixam as janelas de baixo
 * sempre acima dele.
 */
export function acompanharTeclado(): void {
  const v = window.visualViewport;
  if (!v) return;
  const medir = () => {
    const coberto = Math.max(0, window.innerHeight - v.height - v.offsetTop);
    const raiz = document.documentElement.style;
    // Com zoom de dedo a conta não é de teclado.
    const aberto = coberto > 80 && v.scale < 1.05;
    raiz.setProperty('--teclado', aberto ? `${Math.round(coberto)}px` : '0px');
    if (aberto) raiz.setProperty('--altura-visivel', `${Math.round(v.height)}px`);
    else raiz.removeProperty('--altura-visivel');
  };
  v.addEventListener('resize', medir);
  v.addEventListener('scroll', medir);
}

/** Copia um texto. Devolve false quando o navegador não deixa. */
export async function copiar(texto: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(texto);
    return true;
  } catch {
    // Navegador antigo ou página sem permissão: o jeito velho ainda funciona.
    const area = document.createElement('textarea');
    area.value = texto;
    area.setAttribute('readonly', '');
    area.className = 'so-leitor';
    (document.querySelector('dialog[open]') ?? document.body).append(area);
    area.select();
    const deu = document.execCommand('copy');
    area.remove();
    return deu;
  }
}

/** Salva um arquivo feito aqui no aparelho. */
export function baixarArquivo(nome: string, conteudo: Blob | string, tipo = 'text/plain;charset=utf-8'): void {
  const blob = typeof conteudo === 'string' ? new Blob([conteudo], { type: tipo }) : conteudo;
  const endereco = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = endereco;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(endereco), 30_000);
}

/** iPhone ou iPad. O iPad novo diz que é Mac, mas Mac não tem tela de toque. */
export const ehIphone = (): boolean => /iP(?:hone|ad|od)/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const ehAndroid = (): boolean => /Android/.test(navigator.userAgent);

/** Aberto como aplicativo instalado, sem a barra do navegador. */
export const instalado = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** "Chrome no Android": para a pessoa reconhecer o aparelho na lista de conectados. */
export function nomeDoAparelho(): string {
  const ua = navigator.userAgent;
  const onde = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'aparelho';
  const com = /Edg/.test(ua) ? 'Edge' : /SamsungBrowser/.test(ua) ? 'Samsung Internet' : /OPR/.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Navegador';
  return `${com} no ${onde}`;
}

export function fusoDoAparelho(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}
