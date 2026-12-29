import type { Pessoa } from '../contrato/index.ts';
import { hojeNoFuso } from '../util/datas.ts';
import { apagar, guardar, ler } from '../util/guardar.ts';
import { criarLoja, useLoja } from '../util/loja.ts';

/**
 * Quem entrou neste aparelho. Fica guardado para o app abrir já com a pessoa dentro, e é igual em
 * todas as abas: sair numa delas sai de todas.
 */
export interface Sessao {
  token: string;
  pessoa: Pessoa;
}

const CHAVE = 'gastos.sessao';

/**
 * O dia certo é o que o servidor diz. Mas, com o app abrindo sem conexão, o guardado pode ser de
 * ontem: vale o do aparelho, se for mais novo, até o servidor responder.
 */
function diaProvavel(p: Pessoa): string {
  try {
    const daqui = hojeNoFuso(new Date(), p.fuso);
    return daqui > p.hoje ? daqui : p.hoje;
  } catch {
    return p.hoje;
  }
}

function lerGuardada(): Sessao | null {
  const texto = ler(CHAVE);
  if (!texto) return null;
  try {
    const s = JSON.parse(texto) as Sessao;
    return typeof s.token === 'string' && typeof s.pessoa?.id === 'string' ? { ...s, pessoa: { ...s.pessoa, hoje: diaProvavel(s.pessoa) } } : null;
  } catch {
    return null;
  }
}

const loja = criarLoja<Sessao | null>(lerGuardada());
type AoTrocar = (nova: Sessao | null, antiga: Sessao | null) => void;
const aoTrocarDePessoa = new Set<AoTrocar>();

/** Chamado quando a pessoa entra, sai ou troca. É aqui que os dados guardados são apagados. */
export function quandoTrocarDePessoa(fazer: AoTrocar): () => void {
  aoTrocarDePessoa.add(fazer);
  return () => void aoTrocarDePessoa.delete(fazer);
}

function trocar(nova: Sessao | null): void {
  const antiga = loja.ler();
  if (antiga?.pessoa.id !== nova?.pessoa.id) for (const f of aoTrocarDePessoa) f(nova, antiga);
  loja.mudar(nova);
}

export const sessaoAtual = (): Sessao | null => loja.ler();
export const useSessao = (): Sessao | null => useLoja(loja);

export function abrirSessao(nova: Sessao): void {
  saida = null;
  guardar(CHAVE, JSON.stringify({ token: nova.token, pessoa: nova.pessoa }));
  trocar({ token: nova.token, pessoa: nova.pessoa });
}

/** Por que não há ninguém dentro: a pessoa saiu, ou a sessão acabou sozinha. */
let saida: 'saiu' | 'acabou' | null = null;
export const comoSaiu = (): typeof saida => saida;

export function fecharSessao(motivo: 'saiu' | 'acabou' = 'acabou'): void {
  saida = motivo;
  apagar(CHAVE);
  trocar(null);
}

/** Atualiza os dados da pessoa (nome, tema, que dia é hoje) sem mexer no login. */
export function atualizarPessoa(pessoa: Pessoa): void {
  const atual = loja.ler();
  if (!atual || atual.pessoa.id !== pessoa.id || JSON.stringify(atual.pessoa) === JSON.stringify(pessoa)) return;
  const nova = { ...atual, pessoa };
  guardar(CHAVE, JSON.stringify(nova));
  loja.mudar(nova);
}

/** Virou o dia com o app aberto: vale o do aparelho até o servidor responder, como na abertura. */
export function virarODia(): void {
  const p = loja.ler()?.pessoa;
  if (p) atualizarPessoa({ ...p, hoje: diaProvavel(p) });
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === CHAVE || e.key === null) trocar(lerGuardada());
  });
}
