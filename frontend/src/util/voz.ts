import { useEffect, useRef, useState } from 'react';

/** Reconhecimento de fala do navegador. Os tipos ainda não vêm no TypeScript. */
interface Reconhecimento {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
}
type Fabrica = new () => Reconhecimento;

function fabrica(): Fabrica | null {
  const w = globalThis as unknown as { SpeechRecognition?: Fabrica; webkitSpeechRecognition?: Fabrica };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}
export const temVoz = (): boolean => fabrica() !== null;

const ERROS: Record<string, string> = {
  'not-allowed': 'O microfone está bloqueado. Libere nas permissões do navegador para este site.',
  'service-not-allowed': 'Este navegador não deixa usar a voz aqui. Escreva a frase.',
  'no-speech': 'Não ouvi nada. Toque no microfone e fale de novo.',
  'audio-capture': 'Não achei um microfone neste aparelho.',
  network: 'A voz precisa de internet. Escreva a frase.',
};

/** Liga o microfone e devolve o que foi falado. Só transforma fala em texto: nada é salvo sozinho. */
export function useVoz(aoOuvir: (texto: string, final: boolean) => void): { ouvindo: boolean; erro: string | null; alternar: () => void } {
  const [ouvindo, setOuvindo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const atual = useRef<Reconhecimento | null>(null);
  const ouvir = useRef(aoOuvir);
  useEffect(() => {
    ouvir.current = aoOuvir;
  });
  useEffect(() => () => atual.current?.abort(), []);

  const alternar = () => {
    if (atual.current) {
      atual.current.stop();
      return;
    }
    const Fala = fabrica();
    if (!Fala) return;
    const r = new Fala();
    r.lang = 'pt-BR';
    r.interimResults = true;
    r.continuous = false;
    r.onresult = (e) => {
      const trechos = Array.from(e.results);
      const texto = trechos.map((t) => t[0]?.transcript ?? '').join(' ').replace(/\s+/g, ' ').trim();
      ouvir.current(texto, trechos.every((t) => t.isFinal));
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') setErro(ERROS[e.error] ?? 'A voz não funcionou desta vez. Escreva a frase.');
    };
    r.onend = () => {
      atual.current = null;
      setOuvindo(false);
    };
    setErro(null);
    try {
      r.start();
      atual.current = r;
      setOuvindo(true);
    } catch {
      setErro('A voz não funcionou desta vez. Escreva a frase.');
    }
  };
  return { ouvindo, erro, alternar };
}
