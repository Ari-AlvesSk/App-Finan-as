/**
 * Deixa o app abrir sem internet. Guarda só os arquivos do próprio site: tela, letra e desenho.
 * Resposta da API nunca passa por aqui, e os dados da pessoa ficam fora deste cofre.
 *
 * A montagem (vite.config.ts) troca as duas linhas abaixo pela versão e pela lista de arquivos.
 */
const VERSAO = '__VERSAO__';
const ARQUIVOS = ['__ARQUIVOS__'];

const PREFIXO = 'gastos-';
const COFRE = PREFIXO + VERSAO;
const PAGINA = new URL('./', self.registration.scope).href;
const CONFIG = new URL('./config.json', PAGINA).href;
const PASTA = new URL('./assets/', PAGINA).href;

self.addEventListener('install', (e) => {
  // "reload": pega do site, nunca uma cópia velha que o navegador tenha guardado.
  e.waitUntil(caches.open(COFRE).then((c) => c.addAll([PAGINA, CONFIG, ...ARQUIVOS].map((a) => new Request(new URL(a, PAGINA), { cache: 'reload' })))));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((nomes) => Promise.all(nomes.filter((n) => n.startsWith(PREFIXO) && n !== COFRE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

// A versão nova espera a pessoa aceitar: ninguém perde o que está escrevendo.
self.addEventListener('message', (e) => {
  if (e.data === 'atualizar') self.skipWaiting();
});

async function daRedePrimeiro(pedido) {
  const cofre = await caches.open(COFRE);
  try {
    const r = await fetch(pedido, { signal: AbortSignal.timeout(4000) });
    if (r.ok) await cofre.put(CONFIG, r.clone());
    return r;
  } catch (erro) {
    const guardado = await cofre.match(CONFIG);
    if (guardado) return guardado;
    throw erro;
  }
}

async function doCofrePrimeiro(pedido, chave) {
  const cofre = await caches.open(COFRE);
  const guardado = await cofre.match(chave);
  if (guardado) return guardado;
  const r = await fetch(pedido);
  // Peça pesada que não veio na instalação (leitor de PDF, Excel): fica para a próxima vez.
  if (r.ok && chave.startsWith(PASTA)) await cofre.put(chave, r.clone());
  return r;
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET') return;
  const endereco = request.url.split(/[?#]/)[0];
  if (request.mode === 'navigate') {
    if (endereco === PAGINA || endereco === PAGINA + 'index.html') e.respondWith(doCofrePrimeiro(request, PAGINA));
  } else if (endereco === CONFIG) {
    e.respondWith(daRedePrimeiro(request));
  } else if (endereco.startsWith(PASTA) || ARQUIVOS.some((a) => new URL(a, PAGINA).href === endereco)) {
    e.respondWith(doCofrePrimeiro(request, endereco));
  }
  // O resto (a API, por exemplo) segue direto para a internet.
});
