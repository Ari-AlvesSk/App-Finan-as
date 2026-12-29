import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, chaveDa, consultas } from '../../api/consultas.ts';
import { mensagemDoErro } from '../../api/erros.ts';
import { quandoTrocarDePessoa, sessaoAtual } from '../../api/sessao.ts';
import type { CorpoDaRota, DadosDaProposta, Mensagem, RespostaDaRota } from '../../contrato/index.ts';
import { novoId } from '../../util/ids.ts';
import { criarLoja } from '../../util/loja.ts';

/** O que acontece na conversa com o assistente. As mensagens moram na mesma memória das outras leituras. */

export type Conversa = RespostaDaRota<'conversa'>;
export type Anexo = NonNullable<CorpoDaRota<'enviarMensagem'>['anexo']>;

/** Mensagem que ainda não chegou. O id vai junto: tentar de novo não manda duas vezes. */
export interface Saindo {
  id: string;
  texto: string;
  anexo: Anexo | null;
  erro: string | null;
}
export const saindo = criarLoja<readonly Saindo[]>([]);
/** Por que a inteligência artificial não respondeu da última vez. */
export const avisoDaIA = criarLoja<string | null>(null);

quandoTrocarDePessoa(() => {
  saindo.mudar([]);
  avisoDaIA.mudar(null);
});

/** Troca as que mudaram no lugar delas e põe as novas no fim, sem repetir. */
export function juntar(c: Conversa, novas: readonly Mensagem[], mudadas: readonly Mensagem[] = [], ia: Conversa['ia'] = c.ia): Conversa {
  const recebidas = new Map([...mudadas, ...novas].map((m) => [m.id, m]));
  const antes = new Set(c.mensagens.map((m) => m.id));
  return { ...c, ia, mensagens: [...c.mensagens.map((m) => recebidas.get(m.id) ?? m), ...novas.filter((m) => !antes.has(m.id))] };
}

const mudarConversa = (fazer: (c: Conversa) => Conversa): void => {
  consultas.setQueryData<Conversa>(chaveDa('conversa'), (c) => c && fazer(c));
};

async function mandar(s: Saindo): Promise<void> {
  const quem = sessaoAtual()?.pessoa.id;
  saindo.mudar((lista) => [...lista.filter((x) => x.id !== s.id), { ...s, erro: null }]);
  try {
    const r = await pedir('enviarMensagem', { corpo: { id: s.id, texto: s.texto, ...(s.anexo ? { anexo: s.anexo } : {}) } }, { limite: 150_000 });
    if (sessaoAtual()?.pessoa.id !== quem) return;
    mudarConversa((c) => juntar(c, r.mensagens, r.atualizadas, r.ia));
    avisoDaIA.mudar(r.avisoDaIA);
    saindo.mudar((lista) => lista.filter((x) => x.id !== s.id));
    // Um "sim" escrito salva os cartões abertos.
    if (r.atualizadas.length > 0) atualizarNumeros();
  } catch (erro) {
    saindo.mudar((lista) => lista.map((x) => (x.id === s.id ? { ...x, erro: mensagemDoErro(erro) } : x)));
  }
}

/** Manda uma mensagem. Uma de cada vez: a resposta depende da ordem. */
export function enviar(texto: string, anexo: Anexo | null = null): boolean {
  const limpo = texto.trim();
  if ((limpo === '' && !anexo) || saindo.ler().some((s) => s.erro === null)) return false;
  void mandar({ id: novoId(), texto: limpo, anexo, erro: null });
  return true;
}
export const tentarDeNovo = (s: Saindo): void => void mandar(s);
export const desistir = (s: Saindo): void => saindo.mudar((lista) => lista.filter((x) => x.id !== s.id));

/** Diz sim (com a mudança que a pessoa fez) ou não a uma proposta. */
export async function resolver(id: string, resposta: 'confirmar' | 'descartar', dados?: DadosDaProposta): Promise<void> {
  const r = resposta === 'confirmar' ? await pedir('confirmarProposta', { parametros: { id }, corpo: dados ? { dados } : {} }) : await pedir('descartarProposta', { parametros: { id } });
  mudarConversa((c) => juntar(c, [], [r.mensagem]));
  if (resposta === 'confirmar') atualizarNumeros();
}

export async function verAntigas(primeira: string): Promise<void> {
  const r = await pedir('conversa', { busca: { antesDe: primeira } });
  mudarConversa((c) => {
    const ja = new Set(c.mensagens.map((m) => m.id));
    return { ...c, temMais: r.temMais, mensagens: [...r.mensagens.filter((m) => !ja.has(m.id)), ...c.mensagens] };
  });
}

export async function apagarTudo(): Promise<void> {
  await pedir('apagarConversa', {});
  saindo.mudar([]);
  avisoDaIA.mudar(null);
  mudarConversa((c) => ({ ...c, mensagens: [], temMais: false }));
}
