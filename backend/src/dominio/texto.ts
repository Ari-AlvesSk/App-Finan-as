/** Tira acento e deixa em minúsculas. "Açúcar São João" vira "acucar sao joao". */
export function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

export function simplificar(texto: string): string {
  return semAcento(texto).toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Escapa o texto da pessoa antes de usar numa expressão regular do banco. */
export function escaparRegex(texto: string): string {
  return texto.replace(/[.*+?^${}()|[\]\\\-/]/g, '\\$&');
}

const VARIACOES: Record<string, string> = {
  a: '[aáàâãä]',
  e: '[eéèêë]',
  i: '[iíìîï]',
  o: '[oóòôõö]',
  u: '[uúùûü]',
  c: '[cç]',
  n: '[nñ]',
};

/** Expressão de busca que acha "acai" em "Açaí". O texto da pessoa vai sempre escapado. */
export function regexDeBusca(texto: string): string {
  return escaparRegex(simplificar(texto)).replace(/[aeioucn]/g, (letra) => VARIACOES[letra] ?? letra);
}

/** Primeira letra maiúscula, resto como veio. */
export function comMaiuscula(texto: string): string {
  return texto === '' ? texto : texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1);
}

/** Junta com vírgulas e "e": ["a","b","c"] vira "a, b e c". */
export function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens[0] ?? '';
  return `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`;
}

/** Palavra no singular ou no plural conforme a quantidade: plural(2, "conta", "contas") = "2 contas". */
export function plural(quantidade: number, um: string, varios: string): string {
  return `${quantidade} ${quantidade === 1 ? um : varios}`;
}
