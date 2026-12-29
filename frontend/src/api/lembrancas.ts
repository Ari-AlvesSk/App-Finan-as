import { ler, guardar, apagar, chavesCom, lerJson } from '../util/guardar.ts';
import type { Onde } from './referencias.ts';
import { quandoTrocarDePessoa, sessaoAtual } from './sessao.ts';

/**
 * Pequenas lembranças deste aparelho para anotar mais rápido: a última forma de pagar e as
 * categorias mais recentes. São da pessoa que está dentro e somem quando ela sai.
 */
const PREFIXO = 'gastos.lembranca.';
const chave = (nome: string) => `${PREFIXO}${sessaoAtual()?.pessoa.id ?? ''}.${nome}`;

type Tipo = 'despesa' | 'receita';

export function ultimaForma(tipo: Tipo): Onde | null {
  const o = lerJson<Onde>(chave(`forma.${tipo}`));
  return o && (o.tipo === 'conta' || o.tipo === 'cartao') && typeof o.id === 'string' ? o : null;
}
export function categoriasRecentes(tipo: Tipo): string[] {
  const c = lerJson<unknown>(chave(`categorias.${tipo}`));
  return Array.isArray(c) ? c.filter((x) => typeof x === 'string') : [];
}
export function lembrar(tipo: Tipo, uso: { onde: Onde | null; categoriaId: string | null }): void {
  if (uso.onde) guardar(chave(`forma.${tipo}`), JSON.stringify(uso.onde));
  if (uso.categoriaId) guardar(chave(`categorias.${tipo}`), JSON.stringify([uso.categoriaId, ...categoriasRecentes(tipo).filter((c) => c !== uso.categoriaId)].slice(0, 6)));
}

/** Uma escolha qualquer de tela, guardada só neste aparelho. */
export const lembranca = (nome: string): string | null => ler(chave(nome));
export const guardarLembranca = (nome: string, valor: string): boolean => guardar(chave(nome), valor);

quandoTrocarDePessoa((nova, antiga) => {
  if (antiga && antiga.pessoa.id !== nova?.pessoa.id) for (const c of chavesCom(PREFIXO)) apagar(c);
});
