import { chavePeloDicionario } from '../categorizacao.ts';
import { INSTITUICOES } from '../../contrato/instituicoes.ts';
import { escaparRegex, simplificar } from '../texto.ts';
import type { Folha } from './folha.ts';

/** Acha, na frase, de que conta, cartão, reserva ou pessoa a pessoa está falando. */

export interface ContaConhecida {
  id: string;
  nome: string;
  tipo: string;
}
export interface CartaoConhecido {
  id: string;
  nome: string;
}

const GENERICAS = new Set([
  'conta', 'corrente', 'cartao', 'credito', 'debito', 'banco', 'bank', 'digital', 'visa', 'master', 'mastercard',
  'elo', 'gold', 'platinum', 'black', 'infinite', 'internacional', 'principal', 'minha', 'meu', 'do', 'da', 'de',
  'dos', 'das', 'o', 'a', 'e', 'pagamento', 'salario', 'pessoal', 'fisica', 'pf', 'pj', 'final', 'adicional',
  'titular', 'outra', 'outro', 'nova', 'novo', 'poupanca',
]);

interface Apelido {
  texto: string;
  /** Só vale depois de "no", "do", "conta", "cartão" ou no fim da frase. */
  precisaDePista: boolean;
}

/** Jeitos de chamar uma conta ou cartão: o nome todo, o banco, ou uma palavra só dela. */
export function apelidosDe(nome: string): Apelido[] {
  const simples = simplificar(nome);
  const saida = new Map<string, Apelido>();
  const guardar = (texto: string, precisaDePista: boolean) => {
    if (texto.length >= 2 && !saida.has(texto)) saida.set(texto, { texto, precisaDePista });
  };
  const significativas = simples.split(' ').filter((p) => p !== '' && !GENERICAS.has(p) && !/^\d+$/.test(p));
  const soUmaPalavraComum = (t: string) => !t.includes(' ') && chavePeloDicionario(t, 'despesa') !== null;
  // "Poupança" e "Conta corrente" também são nomes, mas só com "na", "para a"... antes.
  guardar(simples, significativas.length === 0 || soUmaPalavraComum(simples));
  if (significativas.length > 0) {
    const junto = significativas.join(' ');
    guardar(junto, soUmaPalavraComum(junto));
  }
  for (const inst of INSTITUICOES) {
    if (!inst.apelidos.some((a) => new RegExp(`(?:^|\\s)${escaparRegex(a)}(?:\\s|$)`).test(simples))) continue;
    for (const a of inst.apelidos) guardar(a, inst.ambigua === true || a === 'nu');
  }
  if (significativas.length > 1) {
    for (const p of significativas) if (p.length >= 4 && chavePeloDicionario(p, 'despesa') === null) guardar(p, true);
  }
  return [...saida.values()].sort((a, b) => b.texto.length - a.texto.length);
}

export type Lado = 'de' | 'para' | 'em' | null;
export type Meio = 'cartao' | 'conta' | 'dinheiro' | null;

export interface Mencao {
  inicio: number;
  fim: number;
  lado: Lado;
  /** "cartão", "crédito", "débito", "conta" ditos junto do nome. */
  meio: Meio;
  contas: string[];
  cartoes: string[];
  /** Nome de banco conhecido que a pessoa ainda não cadastrou. */
  desconhecida: string | null;
}

const PREPOSICAO = '(?:(d[oa]s?|de|para\\s+[oa]|pra|pro|para|ao?|n[oa]s?|em|com\\s+[oa]|com|pel[oa]|via|usando\\s+[oa]|usando)\\s+)?';
const PALAVRA_DO_MEIO =
  '(?:(cartao de credito|cartao de debito|cartao|credito|debito|conta corrente|conta poupanca|conta|banco|pix|fatura)\\s+(?:(?:d[oa]|de|n[oa]|pel[oa])\\s+)?)?';

const ehAmbigua = (apelido: string): boolean =>
  INSTITUICOES.some((i) => i.ambigua === true && i.apelidos.includes(apelido));

function ladoDa(preposicao: string | undefined): Lado {
  if (preposicao === undefined) return null;
  if (/^d/.test(preposicao)) return 'de';
  if (/^(?:para|pra|pro|ao?)/.test(preposicao)) return 'para';
  return 'em';
}

function meioDa(palavra: string | undefined): Meio {
  if (palavra === undefined) return null;
  if (/debito|^conta|^pix/.test(palavra)) return 'conta';
  if (/cartao|credito|fatura/.test(palavra)) return 'cartao';
  return null;
}

/** Acha e risca todas as menções a contas e cartões, da esquerda para a direita. */
export function tirarMencoes(
  folha: Folha,
  contas: readonly ContaConhecida[],
  cartoes: readonly CartaoConhecido[],
): Mencao[] {
  const porApelido = new Map<string, { precisaDePista: boolean; contas: Set<string>; cartoes: Set<string> }>();
  const registrar = (a: Apelido, onde: 'contas' | 'cartoes', id: string) => {
    let r = porApelido.get(a.texto);
    if (!r) {
      r = { precisaDePista: a.precisaDePista, contas: new Set(), cartoes: new Set() };
      porApelido.set(a.texto, r);
    }
    r.precisaDePista &&= a.precisaDePista;
    r[onde].add(id);
  };
  for (const c of contas) for (const a of apelidosDe(c.nome)) registrar(a, 'contas', c.id);
  for (const c of cartoes) for (const a of apelidosDe(c.nome)) registrar(a, 'cartoes', c.id);
  for (const inst of INSTITUICOES) {
    for (const a of inst.apelidos) {
      if (!porApelido.has(a) && a !== 'nu') porApelido.set(a, { precisaDePista: true, contas: new Set(), cartoes: new Set() });
    }
  }

  const achadas: Mencao[] = [];
  const apelidos = [...porApelido.keys()].sort((a, b) => b.length - a.length);
  for (const apelido of apelidos) {
    const dono = porApelido.get(apelido);
    if (!dono) continue;
    const regex = new RegExp(
      `(?:^|(?<=[^a-z0-9]))${PREPOSICAO}(?:(?:o|a|meu|minha)\\s+)?${PALAVRA_DO_MEIO}${escaparRegex(apelido)}(?![a-z0-9])(?:\\s+(?:n[oa]\\s+)?(credito|debito|cartao)(?![a-z]))?`,
    );
    for (;;) {
      const m = regex.exec(folha.resto);
      if (!m) break;
      const inicio = m.index;
      const fim = inicio + m[0].length;
      const temPista = m[1] !== undefined || m[2] !== undefined;
      const noFim = /^[\s.,!?]*$/.test(folha.resto.slice(fim)) && folha.resto.slice(0, inicio).trim() !== '';
      if (dono.precisaDePista && !temPista && !noFim) break;
      const semDono = dono.contas.size === 0 && dono.cartoes.size === 0;
      // Banco que a pessoa não tem: só vale com "no", "do cartão"... senão é parte da descrição.
      // Se o nome também é palavra comum ("no caixa", "pro bb"), precisa dizer conta, cartão ou banco.
      if (semDono && (!temPista || (m[2] === undefined && ehAmbigua(apelido)))) break;
      folha.riscar(inicio, fim);
      achadas.push({
        inicio,
        fim,
        lado: ladoDa(m[1]),
        meio: meioDa(m[2]) ?? meioDa(m[3]),
        contas: [...dono.contas],
        cartoes: [...dono.cartoes],
        desconhecida: semDono ? (INSTITUICOES.find((i) => i.apelidos.includes(apelido))?.nome ?? apelido) : null,
      });
    }
  }
  return achadas.sort((a, b) => a.inicio - b.inicio);
}

/** "no crédito", "no pix", "em dinheiro", sem dizer o nome. */
export function tirarMeio(folha: Folha): Meio {
  if (folha.tirar(/\b(?:n[oa]|em|com|pel[oa]|via)\s+(?:o\s+)?(?:meu\s+)?(?:cartao\s+(?:de\s+)?debito|debito(?:\s+automatico)?|pix|ted|transferencia|conta(?:\s+corrente)?)\b(?!\s+de\s+(?:luz|agua|gas|energia|internet|telefone|celular))/)) {
    return 'conta';
  }
  if (folha.tirar(/\b(?:(?:n[oa]|em|com|pel[oa]|via)\s+(?:o\s+)?(?:meu\s+)?(?:cartao(?:\s+de\s+credito)?|credito)|cartao\s+de\s+credito)\b/)) {
    return 'cartao';
  }
  if (folha.tirar(/\b(?:n[oa]|em|com|pel[oa])\s+(?:o\s+)?(?:dinheiro(?:\s+vivo)?|especie|grana viva)\b/)) return 'dinheiro';
  if (folha.tirar(/(?<=\d\s*(?:reais\s*)?)\b(?:pix|debito)\b|\b(?:pix|debito)\s*[.!]?\s*$/)) return 'conta';
  if (folha.tirar(/(?<=\d\s*(?:reais\s*)?)\bcredito\b|\bcredito\s*[.!]?\s*$/)) return 'cartao';
  return null;
}

/** Acha pelo nome uma reserva, um empréstimo ou qualquer lista curta com nome. Mais longo ganha. */
export function acharPeloNome<T>(texto: string, itens: readonly T[], nome: (item: T) => string): T | null {
  const alvo = ` ${simplificar(texto).replace(/[^a-z0-9 ]+/g, ' ')} `;
  let melhor: { item: T; tamanho: number } | null = null;
  for (const item of itens) {
    const simples = simplificar(nome(item)).replace(/[^a-z0-9 ]+/g, ' ').trim();
    if (simples === '') continue;
    const palavras = simples.split(' ').filter((p) => p.length >= 3 && !/^(?:reserva|meta|para|dos|das|minha|meu|fundo|caixinha|cofrinho)$/.test(p));
    const combina =
      alvo.includes(` ${simples} `) || (palavras.length > 0 && palavras.every((p) => alvo.includes(` ${p} `)));
    if (combina && (melhor === null || simples.length > melhor.tamanho)) melhor = { item, tamanho: simples.length };
  }
  return melhor?.item ?? null;
}
