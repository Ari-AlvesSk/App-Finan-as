import { estadoDoServidor } from '../api/servidor.ts';
import { sessaoAtual } from '../api/sessao.ts';
import { avisar } from '../ui/Avisos.tsx';
import { criarLoja, useLoja } from '../util/loja.ts';
import { ehIphone, instalado } from '../util/tela.ts';

/** O site como aplicativo: abrir sem internet, oferecer a versão nova e instalar no aparelho. */

interface PedidoDeInstalar extends Event {
  prompt(): Promise<unknown>;
}
const pedidoDeInstalar = criarLoja<PedidoDeInstalar | null>(null);
/** A versão que já foi baixada e espera a pessoa aceitar. */
const versaoNova = criarLoja<ServiceWorker | null>(null);

const UMA_HORA = 3_600_000;
let pediu = false;

export function atualizarApp(): void {
  pediu = true;
  versaoNova.ler()?.postMessage('atualizar');
}
export const useVersaoNova = (): boolean => useLoja(versaoNova) !== null;

function oferecer(nova: ServiceWorker): void {
  versaoNova.mudar(nova);
  // Ninguém entrou e o servidor não responde: não há o que perder, e a versão nova pode ser justamente
  // a que conserta (o endereço da API faz parte da página).
  if (!sessaoAtual() && estadoDoServidor().fase !== 'no_ar') return atualizarApp();
  avisar('Saiu uma versão nova do app.', { acoes: [{ rotulo: 'Atualizar', fazer: atualizarApp }], dura: 20_000 });
}

async function acompanharVersoes(): Promise<void> {
  const { serviceWorker } = navigator;
  const registro = await serviceWorker.register('./sw.js');
  if (registro.waiting && serviceWorker.controller) oferecer(registro.waiting);
  registro.addEventListener('updatefound', () => {
    const nova = registro.installing;
    nova?.addEventListener('statechange', () => {
      // Sem ninguém no comando ainda, é a primeira instalação: não há o que atualizar.
      if (nova.state === 'installed' && serviceWorker.controller) oferecer(nova);
    });
  });
  // Só a aba que pediu recarrega: nas outras pode haver algo sendo escrito.
  serviceWorker.addEventListener('controllerchange', () => pediu && location.reload());
  let olhou = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - olhou < UMA_HORA) return;
    olhou = Date.now();
    registro.update().catch(() => undefined);
  });
}

export function ligarAplicativo(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    pedidoDeInstalar.mudar(e as PedidoDeInstalar);
  });
  window.addEventListener('appinstalled', () => pedidoDeInstalar.mudar(null));
  // No computador de quem desenvolve atrapalharia a troca de código ao vivo.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const ligar = () => void acompanharVersoes().catch(() => undefined);
  if (document.readyState === 'complete') ligar();
  else window.addEventListener('load', ligar, { once: true });
}

/** Como dá para instalar daqui. null: já está instalado ou este navegador não deixa. */
export function useInstalar(): { jeito: 'botao'; instalar: () => void } | { jeito: 'iphone' } | null {
  const pedido = useLoja(pedidoDeInstalar);
  if (instalado()) return null;
  if (pedido) {
    return {
      jeito: 'botao',
      instalar: () => {
        // O navegador só deixa usar cada pedido uma vez.
        pedidoDeInstalar.mudar(null);
        void pedido.prompt();
      },
    };
  }
  return ehIphone() ? { jeito: 'iphone' } : null;
}
