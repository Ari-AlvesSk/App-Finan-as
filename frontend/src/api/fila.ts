import type { CorpoDaRota, RespostaDaRota } from '../contrato/index.ts';
import { apagar, chavesCom, guardar, lerJson } from '../util/guardar.ts';
import { criarLoja, useLoja } from '../util/loja.ts';
import { pedir } from './cliente.ts';
import { atualizarNumeros } from './consultas.ts';
import { ErroDaApi, ehPassageiro } from './erros.ts';
import { comoSaiu, quandoTrocarDePessoa, sessaoAtual } from './sessao.ts';

/**
 * O que a pessoa anotou sem internet ou com o servidor dormindo. Fica no aparelho e vai sozinho
 * depois, com o mesmo id: mesmo que um envio se perca no meio do caminho, nada entra duas vezes.
 */
export type Pedido = { rota: 'criarLancamento'; corpo: CorpoDaRota<'criarLancamento'> } | { rota: 'transferir'; corpo: CorpoDaRota<'transferir'> };
export type NaFila = Pedido & {
  id: string;
  /** Motivo da API para não aceitar. A pessoa corrige ou apaga; aqui nada some sozinho. */
  recusa: string | null;
  /** O que foi mandado quando a resposta não voltou. Pode ter entrado assim. */
  tentada?: string | undefined;
};

const chaveDe = (pessoaId: string) => `gastos.fila.${pessoaId}`;
const guardada = (): NaFila[] => {
  const id = sessaoAtual()?.pessoa.id;
  const itens = id ? lerJson<NaFila[]>(chaveDe(id)) : null;
  return Array.isArray(itens) ? itens : [];
};
const loja = criarLoja<readonly NaFila[]>(guardada());

export const useFila = (): readonly NaFila[] => useLoja(loja);
export const filaAtual = (): readonly NaFila[] => loja.ler();

/** Devolve false quando o navegador não deixou guardar: vale só enquanto o app estiver aberto. */
function mudar(fazer: (itens: NaFila[]) => NaFila[]): boolean {
  const pessoaId = sessaoAtual()?.pessoa.id;
  if (!pessoaId) return false;
  // Relê antes de mexer: outra aba pode ter mudado a fila.
  const novos = fazer(guardada());
  if (novos.length === 0) apagar(chaveDe(pessoaId));
  loja.mudar(novos);
  const gravar = () => novos.length === 0 || guardar(chaveDe(pessoaId), JSON.stringify(novos));
  if (gravar()) return true;
  // Aparelho cheio: as telas guardadas o servidor devolve, a anotação não.
  for (const c of chavesCom('gastos.tela.')) apagar(c);
  return gravar();
}

/** Guarda para mandar depois. A mesma anotação corrigida entra no lugar da antiga. */
export function porNaFila(pedido: Pedido, jaTentou = false): boolean {
  const { id } = pedido.corpo;
  if (!id) return false;
  return mudar((itens) => {
    const antiga = itens.find((i) => i.id === id);
    const nova: NaFila = { ...pedido, id, recusa: null, tentada: antiga?.tentada ?? (jaTentou ? JSON.stringify(pedido.corpo) : undefined) };
    return antiga ? itens.map((i) => (i === antiga ? nova : i)) : [...itens, nova];
  });
}
export const tirarDaFila = (id: string): void => void mudar((itens) => itens.filter((i) => i.id !== id));

/**
 * Manda uma anotação e espera a resposta. Se ela foi corrigida depois de um envio que ficou sem
 * resposta, o servidor pode já ter a versão antiga: aí avisa, em vez de perder a correção calado.
 */
export async function entregar<P extends Pedido>(pedido: P, limite?: number): Promise<RespostaDaRota<P['rota']>> {
  const r = (await pedir(pedido.rota, { corpo: pedido.corpo } as never, limite ? { limite } : {})) as RespostaDaRota<Pedido['rota']>;
  const tentada = guardada().find((i) => i.id === pedido.corpo.id)?.tentada;
  if (r.repetido && tentada && tentada !== JSON.stringify(pedido.corpo)) {
    throw new ErroDaApi(409, 'conflito', 'A versão de antes desta anotação já tinha entrado. Abra em Gastos e corrija por lá.');
  }
  return r as RespostaDaRota<P['rota']>;
}

let enviando: Promise<{ enviados: number; recusados: number }> | null = null;

/** Manda o que está esperando, na ordem. Para na primeira falta de conexão e continua numa próxima vez. */
export function enviarFila(): Promise<{ enviados: number; recusados: number }> {
  enviando ??= mandarTudo().finally(() => {
    enviando = null;
  });
  return enviando;
}

async function mandarTudo(): Promise<{ enviados: number; recusados: number }> {
  const dona = sessaoAtual()?.pessoa.id;
  const feito = { enviados: 0, recusados: 0 };
  const vistos = new Set<string>();
  for (;;) {
    const item = loja.ler().find((i) => i.recusa === null && !vistos.has(i.id));
    if (!item || sessaoAtual()?.pessoa.id !== dona) break;
    vistos.add(item.id);
    try {
      await entregar(item);
      tirarDaFila(item.id);
      feito.enviados++;
    } catch (erro) {
      // Sem conexão, sessão vencida ou pedidos demais: o problema não é da anotação, ela espera.
      if (!(erro instanceof ErroDaApi) || ehPassageiro(erro) || erro.status === 401 || erro.status === 429) {
        if (item.tentada === undefined) mudar((itens) => itens.map((i) => (i.id === item.id ? { ...i, tentada: JSON.stringify(i.corpo) } : i)));
        break;
      }
      mudar((itens) => itens.map((i) => (i.id === item.id ? { ...i, recusa: erro.message } : i)));
      feito.recusados++;
    }
  }
  if (feito.enviados > 0) atualizarNumeros();
  return feito;
}

quandoTrocarDePessoa((_, antiga) => {
  // Saiu porque quis (e foi avisada): não fica nada no aparelho. Sessão vencida: espera ela voltar.
  if (antiga && comoSaiu() === 'saiu') apagar(chaveDe(antiga.pessoa.id));
  queueMicrotask(() => loja.mudar(guardada()));
});
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === null || e.key.startsWith('gastos.fila.')) loja.mudar(guardada());
  });
}
