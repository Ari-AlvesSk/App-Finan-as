/**
 * O botão voltar, do celular ou do navegador, fecha a janela de cima em vez de sair da tela. Cada
 * janela aberta vale uma entrada a mais no histórico, no mesmo endereço: voltar gasta a entrada, e
 * fechar de outro jeito a tira. O roteador não fica sabendo delas. Trocar de tela fecha todas.
 */
interface Janela {
  fechar: () => void;
  /** Abriu enquanto outra tela carregava: é para ficar por cima dela. */
  indoPara: string | null;
}
/** O que o roteador faz e que interessa aqui. */
interface Roteador {
  navigate: (...pedido: never[]) => Promise<void>;
  readonly state: { location: { pathname: string; key: string }; navigation: { state: string; location?: { pathname: string } | undefined } };
  subscribe: (ouvir: () => void) => () => void;
}

/** Da mais antiga para a de cima. */
let abertas: Janela[] = [];
let roteador: Roteador | null = null;

const estado = (): { tela?: string; janelas?: number } => (history.state as { tela?: string; janelas?: number } | null) ?? {};
/** Quantas janelas a entrada atual do histórico vale. */
const entradas = (): number => estado().janelas ?? 0;
/** Marca da tela em que a pessoa está, se alguma janela já se abriu nela. */
let tela = '';
const chegar = (): void => void (tela = estado().tela ?? '');

/** Tirando entradas: até o navegador avisar que terminou, ninguém mexe no histórico. */
let tirando: Promise<void> | null = null;
let terminou: (() => void) | null = null;
async function tirarAte(ficam: number): Promise<void> {
  while (tirando) await tirando;
  const sobram = entradas() - ficam;
  if (sobram <= 0) return;
  tirando = new Promise((pronto) => {
    // Se o aviso se perder, a vida segue.
    const relogio = setTimeout(() => terminou?.(), 500);
    terminou = () => {
      clearTimeout(relogio);
      tirando = null;
      terminou = null;
      pronto();
    };
  });
  history.go(-sobram);
  await tirando;
}

let trocandoDeTela = 0;
let marcado = false;
/** Deixa o histórico com uma entrada para cada janela. Espera a tela sossegar: fechar uma e abrir outra não muda nada. */
function acertar(): void {
  if (marcado) return;
  marcado = true;
  setTimeout(() => {
    marcado = false;
    if (tirando || trocandoDeTela > 0 || (roteador && roteador.state.navigation.state !== 'idle')) return;
    if (entradas() > abertas.length) void tirarAte(abertas.length).then(acertar);
    if (entradas() < abertas.length && entradas() === 0) {
      tela = `${Date.now()}-${Math.random()}`;
      history.replaceState({ ...estado(), tela }, '');
    }
    for (let n = entradas() + 1; n <= abertas.length; n += 1) history.pushState({ ...estado(), janelas: n }, '');
  }, 0);
}

/** Avisa que uma janela abriu. Devolve o aviso de que ela fechou. */
export function abrirJanela(fechar: () => void): () => void {
  const janela: Janela = { fechar, indoPara: roteador?.state.navigation.location?.pathname ?? null };
  abertas.push(janela);
  acertar();
  return () => {
    abertas = abertas.filter((j) => j !== janela);
    acertar();
  };
}

/** Tira da lista antes de pedir para fechar: a animação de saída não conta como janela aberta. */
function fecharEstas(quais: readonly Janela[]): void {
  abertas = abertas.filter((j) => !quais.includes(j));
  for (const j of [...quais].reverse()) j.fechar();
}

/** Precisa vir antes de o roteador existir, para ouvir o voltar primeiro. */
if (typeof window !== 'undefined') {
  chegar();
  window.addEventListener(
    'popstate',
    (e) => {
      const mesmaTela = tela !== '' && estado().tela === tela;
      if (mesmaTela) e.stopImmediatePropagation();
      else chegar();
      if (terminou) terminou();
      else if (mesmaTela) fecharEstas(abertas.slice(entradas()));
      acertar();
    },
    true,
  );
  // A página recarregou com uma janela aberta: ela não volta, e a entrada dela também não deve ficar.
  acertar();
}

export function ligarJanelas(r: Roteador): void {
  roteador = r;
  const navegar = r.navigate.bind(r);
  r.navigate = async (...pedido) => {
    // Sem janela aberta é o caminho de sempre.
    if (entradas() === 0 && !tirando) return navegar(...pedido);
    trocandoDeTela += 1;
    try {
      await tirarAte(0);
      await navegar(...pedido);
    } finally {
      trocandoDeTela -= 1;
      acertar();
    }
  };
  let { pathname: caminho, key: chave } = r.state.location;
  r.subscribe(() => {
    const { pathname, key } = r.state.location;
    if (key !== chave) chegar();
    if (pathname !== caminho) {
      fecharEstas(abertas.filter((j) => j.indoPara !== pathname));
      for (const j of abertas) j.indoPara = null;
    }
    caminho = pathname;
    chave = key;
    if (r.state.navigation.state === 'idle') acertar();
  });
}
