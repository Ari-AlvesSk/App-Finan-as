import { criarLoja } from '../../util/loja.ts';

/**
 * Código de recuperação que acabou de ser criado e a pessoa ainda precisa guardar. Fica só na
 * memória: ele aparece uma vez e não pode ficar salvo no aparelho.
 */
export const codigoPendente = criarLoja<string | null>(null);
