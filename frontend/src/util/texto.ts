/** Sem acento e em minúsculas, para comparar e buscar. */
export const simplificar = (texto: string): string =>
  texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

export const comMaiuscula = (texto: string): string => (texto === '' ? texto : texto.charAt(0).toLocaleUpperCase('pt-BR') + texto.slice(1));

/** plural(2, 'conta', 'contas') = "2 contas". */
export const plural = (quantidade: number, um: string, varios: string): string => `${quantidade.toLocaleString('pt-BR')} ${quantidade === 1 ? um : varios}`;

/** ["a","b","c"] vira "a, b e c". */
export const juntarComE = (itens: readonly string[]): string => (itens.length <= 1 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1) ?? ''}`);

/** Junta nomes de classe, pulando o que não vale. */
export const classes = (...nomes: (string | false | null | undefined)[]): string => nomes.filter(Boolean).join(' ');

/** Frase que já veio pronta do servidor: o "R$" não fica sozinho no fim da linha. */
export const semQuebrar = (frase: string): string => frase.replace(/R\$ (?=\d)/g, 'R$\u00a0');
