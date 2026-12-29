import { useEffect, useMemo } from 'react';
import type { Pessoa } from '../contrato/index.ts';
import { hojeNoFuso } from '../util/datas.ts';
import { apagar, guardar, ler } from '../util/guardar.ts';
import { criarLoja, useLoja } from '../util/loja.ts';
import { pedir } from './cliente.ts';
import { atualizarNumeros, consultas, useRota } from './consultas.ts';
import { atualizarPessoa, sessaoAtual, useSessao, virarODia } from './sessao.ts';

/** A pessoa que entrou. Só usar em tela de dentro do app. */
export function usePessoa(): Pessoa {
  const sessao = useSessao();
  if (!sessao) throw new Error('esta tela precisa de login');
  return sessao.pessoa;
}

/** Que dia é hoje para a pessoa, segundo o servidor. O relógio do aparelho só vale enquanto ele não responde. */
export const useHoje = (): string => usePessoa().hoje;

/**
 * Mantém os dados da pessoa em dia, e percebe a virada do dia com o app aberto: à meia-noite no fuso
 * dela, tudo é buscado de novo. O celular deixa o app parado de um dia para o outro: na volta o dia muda
 * na hora, senão o café da manhã seria anotado no dia de ontem enquanto o servidor acorda.
 */
export function useAcompanharPessoa(): void {
  const { data, dataUpdatedAt } = useRota('eu', {}, { valePor: 5 * 60_000 });
  // Resposta igual à anterior também conta: ela desfaz o dia de um aparelho com o relógio adiantado.
  useEffect(() => {
    if (data) atualizarPessoa(data.pessoa);
  }, [data, dataUpdatedAt]);
  const fuso = useSessao()?.pessoa.fuso;
  useEffect(() => {
    if (!fuso) return;
    let dia = hojeNoFuso(new Date(), fuso);
    const conferir = () => {
      const agora = hojeNoFuso(new Date(), fuso);
      if (agora === dia) return;
      dia = agora;
      virarODia();
      void consultas.invalidateQueries({ queryKey: ['eu'] });
      atualizarNumeros();
    };
    const relogio = setInterval(conferir, 30_000);
    document.addEventListener('visibilitychange', conferir);
    return () => {
      clearInterval(relogio);
      document.removeEventListener('visibilitychange', conferir);
    };
  }, [fuso]);
}

type Mudanca = Partial<Pick<Pessoa, 'nome' | 'fuso' | 'tema' | 'mesDoCartao' | 'esconderValores' | 'primeirosPassosFeitos'>> & { contaPadraoId?: string };

/** Muda na tela na hora e grava em seguida. Se o servidor recusar, volta como era. */
export async function mudarPerfil(mudanca: Mudanca): Promise<Pessoa> {
  const antes = sessaoAtual()?.pessoa;
  if (antes) atualizarPessoa({ ...antes, ...mudanca });
  try {
    const { pessoa } = await pedir('mudarPerfil', { corpo: mudanca });
    atualizarPessoa(pessoa);
    consultas.setQueryData(['eu', null, null], { pessoa });
    return pessoa;
  } catch (erro) {
    if (antes) atualizarPessoa(antes);
    throw erro;
  }
}

// ----- Tema -----

export type Tema = Pessoa['tema'];
export const TEMAS: readonly { valor: Tema; rotulo: string }[] = [
  { valor: 'escuro', rotulo: 'Escuro' },
  { valor: 'claro', rotulo: 'Claro' },
  { valor: 'automatico', rotulo: 'Igual ao aparelho' },
];
const CHAVE_DO_TEMA = 'gastos.tema';
const PADRAO: Tema = 'escuro';
const lerTema = (): Tema => {
  const t = ler(CHAVE_DO_TEMA);
  return t === 'claro' || t === 'escuro' || t === 'automatico' ? t : PADRAO;
};
const lojaDoTema = criarLoja<Tema>(typeof window === 'undefined' ? PADRAO : lerTema());

export const useTema = (): Tema => useLoja(lojaDoTema);

/** Pinta a página com o tema escolhido. O arquivo tema.js faz o mesmo antes de o app carregar. */
export function aplicarTema(tema: Tema): void {
  guardar(CHAVE_DO_TEMA, tema);
  lojaDoTema.mudar(tema);
  const escuro = tema === 'escuro' || (tema === 'automatico' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset['tema'] = escuro ? 'escuro' : 'claro';
  // A cor da barra do navegador acompanha o alto do fundo do app.
  const fundo = getComputedStyle(document.documentElement).getPropertyValue('--fundo-topo').trim();
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')) m.content = fundo;
}

/** Tema guardado na conta: vale em todos os aparelhos da pessoa. */
export function useAplicarTema(): void {
  const daConta = useSessao()?.pessoa.tema;
  useEffect(() => {
    aplicarTema(daConta ?? lerTema());
    const sistema = matchMedia('(prefers-color-scheme: dark)');
    const mudou = () => aplicarTema(daConta ?? lerTema());
    sistema.addEventListener('change', mudou);
    return () => sistema.removeEventListener('change', mudou);
  }, [daConta]);
}
export const esquecerTema = (): void => apagar(CHAVE_DO_TEMA);

// ----- Esconder valores -----

/** O olho: esconde os valores da tela. Vale para todo o app. */
export function useEsconder(): [escondido: boolean, trocar: () => void] {
  const pessoa = useSessao()?.pessoa;
  const escondido = pessoa?.esconderValores ?? false;
  const trocar = useMemo(() => () => void mudarPerfil({ esconderValores: !escondido }).catch(() => undefined), [escondido]);
  return [escondido, trocar];
}
