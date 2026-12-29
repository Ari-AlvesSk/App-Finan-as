import { comMaiuscula } from '../texto.ts';
import type { Folha } from './folha.ts';

/** Palavras que não dizem o que foi comprado. Saem das pontas, nunca do meio ("pão de queijo"). */
const LIGACAO =
  /^(?:a|o|as|os|um|uma|uns|umas|de|do|da|dos|das|d|no|na|nos|nas|em|com|por|para|pra|pro|pras|pros|e|que|ao|aos|pelo|pela|pelos|pelas|num|numa|la|ai|ja|so|mais|tambem|foi|fui|era|eu|nos|meu|minha|meus|minhas|reais|real|rs|r\$|valor|total|sem|juros|vista|me)$/;

const VERBO =
  /^(?:gastei|gastamos|gastou|dei|mandei|doei|perdi|depositei|transferi|paguei|pagamos|pagar|pago|comprei|compramos|comprar|custou|custa|custando|deu|saiu|ficou|torrei|usei|passei|fiz|lancei|anota|anotar|anote|registra|registrar|registre|lanca|lancar|lance|adiciona|adicionar|adicione|coloca|colocar|coloque|bota|poe|marca|marcar|recebi|recebemos|receber|recebo|ganhei|ganho|ganhamos|caiu|entrou|entraram|vendi|vendemos|depositaram|pagaram|pagou|me|vou|vai|preciso|tenho|acabei|gasto|gastos|despesa|compra|receita|renda|entrada|parcelado|parcelada|parcelei|dividido|assino|assinei|assinatura|vence|vencendo|vencimento|boleto|pix|e|foram|estorno|estornaram|devolucao|devolveram|reembolsaram|cobraram|cobrou|cobrado|aprovada|aprovado|deram|mandaram)$/;

/** Verbos na primeira pessoa: contam o que aconteceu, não o que foi comprado. Saem de qualquer lugar. */
const NUNCA_DESCREVE = /^(?:gastei|paguei|comprei|recebi|ganhei|torrei|gastamos|pagamos|compramos|recebemos)$/;

const ACENTOS: Record<string, string> = {
  acai: 'açaí', acougue: 'açougue', agua: 'água', almoco: 'almoço', cafe: 'café', cartorio: 'cartório',
  condominio: 'condomínio', consorcio: 'consórcio', credito: 'crédito', dizimo: 'dízimo', doacao: 'doação',
  emprestimo: 'empréstimo', energia: 'energia', farmacia: 'farmácia', ferias: 'férias', gas: 'gás',
  hamburguer: 'hambúrguer', ingles: 'inglês', iptu: 'IPTU', ipva: 'IPVA', irmao: 'irmão', joao: 'João',
  jose: 'José', mae: 'mãe', manutencao: 'manutenção', maquina: 'máquina', medico: 'médico', metro: 'metrô',
  moveis: 'móveis', musica: 'música', onibus: 'ônibus', oculos: 'óculos', oleo: 'óleo', pao: 'pão',
  pedagio: 'pedágio', pensao: 'pensão', presente: 'presente', racao: 'ração', remedio: 'remédio',
  remedios: 'remédios', salao: 'salão', salario: 'salário', sao: 'são', sapato: 'sapato', tenis: 'tênis',
  tv: 'TV', veterinario: 'veterinário', agencia: 'agência', academia: 'academia', computacao: 'computação',
};

/** Nome próprio de marca que a pessoa costuma digitar em minúsculas. */
const MARCAS: Record<string, string> = {
  ifood: 'iFood', netflix: 'Netflix', spotify: 'Spotify', uber: 'Uber', shopee: 'Shopee', amazon: 'Amazon',
  youtube: 'YouTube', hbo: 'HBO', disney: 'Disney', globoplay: 'Globoplay', magalu: 'Magalu', shein: 'Shein',
};

interface PalavraDaFrase {
  simples: string;
  original: string;
}

function palavrasDoResto(folha: Folha): PalavraDaFrase[] {
  return [...folha.resto.matchAll(/\S+/g)]
    .map((m) => {
      const inicio = m.index;
      const original = folha.original.slice(inicio, inicio + m[0].length);
      const simples = folha.simples.slice(inicio, inicio + m[0].length);
      const antes = /^[^\p{L}\p{N}]*/u.exec(original)?.[0].length ?? 0;
      const depois = /[^\p{L}\p{N}%]*$/u.exec(original)?.[0].length ?? 0;
      return {
        simples: simples.slice(antes, simples.length - depois),
        original: original.slice(antes, original.length - depois),
      };
    })
    .filter((p) => p.simples !== '');
}

/** O que sobrou da frase vira a descrição: "Mercado", "Pão de queijo", "Conta de luz". */
export function descricaoDoResto(folha: Folha): string {
  const palavras = palavrasDoResto(folha).filter((p) => !NUNCA_DESCREVE.test(p.simples));
  let inicio = 0;
  let fim = palavras.length;
  const sai = (p: PalavraDaFrase | undefined) => p !== undefined && (LIGACAO.test(p.simples) || VERBO.test(p.simples));
  while (inicio < fim && sai(palavras[inicio])) inicio++;
  while (fim > inicio && LIGACAO.test(palavras[fim - 1]?.simples ?? '')) fim--;
  const descricao = arrumarDescricao(palavras.slice(inicio, fim).map((p) => p.original).join(' '));
  if (descricao !== '') return descricao;
  // "Paguei boleto 189": a única pista é a forma de pagar.
  return /\bboleto\b/.test(folha.simples) ? 'Boleto' : /\bpix\b/.test(folha.simples) ? 'Pix' : '';
}

/** Primeira letra maiúscula, sem GRITO, com os acentos que faltaram nas palavras mais comuns. */
export function arrumarDescricao(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim();
  if (limpo === '') return '';
  const gritado = limpo.length > 3 && limpo === limpo.toUpperCase() && /\p{L}/u.test(limpo);
  const palavras = (gritado ? limpo.toLowerCase() : limpo).split(' ').map((p) => MARCAS[p] ?? ACENTOS[p] ?? p);
  const junto = palavras.join(' ');
  // Marca que começa com minúscula de propósito (iFood) fica como é.
  return (Object.values(MARCAS).includes(palavras[0] ?? '') ? junto : comMaiuscula(junto)).slice(0, 80);
}

/** Nome de pessoa depois de "pro", "para a", "com o"...: "João", "Maria Clara". */
export function nomeDePessoa(texto: string): string {
  return arrumarDescricao(texto)
    .split(' ')
    .filter((p, i) => i > 0 || !LIGACAO.test(p.toLowerCase()))
    .slice(0, 4)
    .map((p) => (/^(?:da|de|do|das|dos|e)$/i.test(p) ? p.toLowerCase() : comMaiuscula(p)))
    .join(' ');
}
