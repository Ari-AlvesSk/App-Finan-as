import { useEffect, useState } from 'react';
import { type RespostaDaRota, rotas } from '../contrato/index.ts';
import { arrumarEndereco } from '../util/endereco.ts';
import { criarLoja, useLoja } from '../util/loja.ts';

/**
 * Como está o servidor. No plano grátis ele dorme depois de um tempo parado e leva cerca de 1 minuto
 * para acordar. Aqui o app descobre isso, avisa com calma e tenta de novo sozinho.
 */
export type FaseDoServidor =
  /** Ainda perguntando, sem demora que mereça aviso. */
  | 'verificando'
  /** Está demorando: quase sempre é o servidor acordando. */
  | 'acordando'
  | 'no_ar'
  | 'sem_internet'
  /** O servidor responde, mas não fala com o banco. `ajuda` diz o que conferir. */
  | 'banco_fora'
  /** Vários minutos sem resposta nenhuma. */
  | 'fora_do_ar'
  /** Ninguém disse ainda onde fica a API (config.json vazio). */
  | 'sem_endereco';

export interface EstadoDoServidor {
  fase: FaseDoServidor;
  /** Quando esta espera começou. */
  desde: number;
  ajuda: string | null;
}

const ESPERA_ATE_AVISAR = 2_000;
const TEMPO_ATE_DESISTIR = 180_000;
/** Pedido mais longo: o servidor dormindo segura a resposta por cerca de 1 minuto. */
const LIMITE_DO_PEDIDO = 90_000;

const loja = criarLoja<EstadoDoServidor>({ fase: 'verificando', desde: Date.now(), ajuda: null });
export const estadoDoServidor = (): EstadoDoServidor => loja.ler();
export const useServidor = (): EstadoDoServidor => useLoja(loja);
export const ouvirServidor = loja.ouvir;

const mudarFase = (fase: FaseDoServidor, ajuda: string | null = null) =>
  loja.mudar((e) => (e.fase === fase && e.ajuda === ajuda ? e : { fase, ajuda, desde: e.fase === 'no_ar' || fase === 'no_ar' ? Date.now() : e.desde }));

// ----- Onde fica a API -----

let endereco: Promise<string> | null = null;

async function lerEndereco(): Promise<string> {
  const r = await fetch('./config.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('config');
  const { apiUrl } = (await r.json()) as { apiUrl?: unknown };
  return arrumarEndereco(apiUrl);
}

/** Endereço da API, sem barra no fim. Vazio: o site ainda não foi ligado a um servidor. */
export function enderecoDaApi(): Promise<string> {
  endereco ??= lerEndereco().catch((erro: unknown) => {
    endereco = null;
    throw erro;
  });
  return endereco;
}

/** O endereço para mostrar numa tela. null enquanto não se sabe. */
export function useEnderecoDaApi(): string | null {
  const [base, setBase] = useState<string | null>(null);
  useEffect(() => {
    enderecoDaApi().then(setBase, () => undefined);
  }, []);
  return base;
}

// ----- Acordar -----

let acordando: Promise<void> | null = null;

/** Pergunta se o servidor está no ar e continua perguntando até ele responder. */
export function acordar(): Promise<void> {
  acordando ??= insistir().finally(() => {
    acordando = null;
  });
  return acordando;
}

async function insistir(): Promise<void> {
  const comeco = Date.now();
  if (loja.ler().fase === 'no_ar') loja.mudar({ fase: 'verificando', desde: comeco, ajuda: null });
  const aviso = setTimeout(() => {
    if (loja.ler().fase === 'verificando') mudarFase(navigator.onLine ? 'acordando' : 'sem_internet');
  }, ESPERA_ATE_AVISAR);
  try {
    for (let vez = 0; ; vez++) {
      const r = await perguntar();
      if (r === 'sem_endereco') return mudarFase('sem_endereco');
      if (r && r.banco === 'conectado') return mudarFase('no_ar');
      if (r && r.banco === 'fora') mudarFase('banco_fora', r.ajuda);
      else if (!navigator.onLine) mudarFase('sem_internet');
      else if (Date.now() - comeco > TEMPO_ATE_DESISTIR) mudarFase('fora_do_ar');
      else if (Date.now() - comeco > ESPERA_ATE_AVISAR || loja.ler().fase !== 'verificando') mudarFase('acordando');
      // Banco conectando responde logo; servidor sem resposta merece mais calma.
      await esperarUmPouco(r?.banco === 'conectando' ? 700 : Math.min(1_500 + vez * 1_000, 15_000));
    }
  } finally {
    clearTimeout(aviso);
  }
}

async function perguntar(): Promise<RespostaDaRota<'saude'> | 'sem_endereco' | null> {
  try {
    const base = await enderecoDaApi();
    if (!base) return 'sem_endereco';
    const r = await fetch(`${base}${rotas.saude.caminho}`, { cache: 'no-store', signal: AbortSignal.timeout(LIMITE_DO_PEDIDO) });
    if (!r.ok) return null;
    const corpo = (await r.json()) as RespostaDaRota<'saude'>;
    return corpo.ok === true ? corpo : null;
  } catch {
    return null;
  }
}

/** Espera o tempo pedido, ou menos se a internet voltar ou a pessoa voltar para o app. */
function esperarUmPouco(ms: number): Promise<void> {
  return new Promise((pronto) => {
    if (typeof window === 'undefined') return void setTimeout(pronto, ms);
    const fim = () => {
      clearTimeout(relogio);
      window.removeEventListener('online', fim);
      document.removeEventListener('visibilitychange', aoVoltar);
      pronto();
    };
    const aoVoltar = () => document.visibilityState === 'visible' && fim();
    const relogio = setTimeout(fim, ms);
    window.addEventListener('online', fim);
    document.addEventListener('visibilitychange', aoVoltar);
  });
}

/** Resolve quando o servidor estiver no ar. */
export function esperarServidor(sinal?: AbortSignal): Promise<void> {
  if (loja.ler().fase === 'no_ar') return Promise.resolve();
  void acordar();
  return new Promise((pronto, falhou) => {
    const limpar = () => {
      parar();
      sinal?.removeEventListener('abort', cancelar);
    };
    const cancelar = () => {
      limpar();
      falhou(sinal?.reason ?? new DOMException('cancelado', 'AbortError'));
    };
    const parar = loja.ouvir(() => {
      if (loja.ler().fase !== 'no_ar') return;
      limpar();
      pronto();
    });
    if (sinal?.aborted) cancelar();
    else sinal?.addEventListener('abort', cancelar);
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('offline', () => mudarFase('sem_internet'));
  window.addEventListener('online', () => void acordar());
}
