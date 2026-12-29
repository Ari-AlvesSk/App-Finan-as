import { simplificar } from '../texto.ts';
import { acharPeloNome, tirarMencoes } from './carteira.ts';
import { descricaoDoResto } from './descricao.ts';
import { Folha } from './folha.ts';
import { acharValores } from './numeros.ts';
import { tirarPeriodo } from './quando.ts';
import type { Consulta, ContextoDoAssistente } from './tipos.ts';

/** "Posso comprar...?", "dá para gastar 200?", "cabe uma TV de 2000 em 10x?" */
export function pareceSimulacao(simples: string): boolean {
  if (/^quanto\b/.test(simples)) return false;
  return (
    /\b(?:posso|da para|da pra|consigo|devo|vale a pena|tenho como|rola|seria bom|e se eu)\s+(?:eu\s+)?(?:comprar|gastar|pagar|parcelar|fazer uma compra|levar|pegar)\b/.test(simples) ||
    /\bcabe\b.*\d/.test(simples)
  );
}

/** Palavras genéricas que a pessoa usa para falar de uma categoria inteira. */
const SINONIMOS: Record<string, string> = {
  comida: 'comer_fora', alimentacao: 'comer_fora', restaurante: 'restaurante', lanche: 'lanche', cafe: 'lanche',
  gasolina: 'combustivel', combustivel: 'combustivel', remedio: 'farmacia', farmacia: 'farmacia', roupa: 'roupas',
  transporte: 'transporte', carro: 'transporte', conducao: 'transporte', onibus: 'onibus', viagem: 'viagem', viagen: 'viagem',
  aluguel: 'aluguel', luz: 'luz', energia: 'luz', agua: 'agua', gas: 'gas', internet: 'internet', celular: 'internet',
  assinatura: 'assinaturas', streaming: 'assinaturas', mercado: 'mercado', supermercado: 'mercado', feira: 'feira',
  padaria: 'padaria', acougue: 'acougue', saude: 'saude', medico: 'medico', academia: 'academia', educacao: 'educacao',
  escola: 'escola', faculdade: 'escola', curso: 'cursos', livro: 'cursos', pet: 'pets', cachorro: 'pets', gato: 'pets',
  filho: 'filhos', lazer: 'lazer', diversao: 'lazer', casa: 'casa', moradia: 'casa', presente: 'presentes',
  imposto: 'impostos', tarifa: 'tarifas', juro: 'tarifas', beleza: 'beleza', delivery: 'delivery', bar: 'bar', bare: 'bar',
  compra: 'compras', eletronico: 'eletronicos', jogo: 'jogos', cinema: 'cinema', outro: 'outros', seguro: 'seguros',
  divida: 'dividas', investimento: 'investimentos', condominio: 'condominio', estacionamento: 'estacionamento',
};
const singular = (p: string): string => p.replace(/s$/, '');

/** Categoria de que a pessoa está falando, pelo nome dela ou por um sinônimo comum. */
export function categoriaDaPergunta(termo: string, ctx: Pick<ContextoDoAssistente, 'categorias'>): string | null {
  const alvo = simplificar(termo);
  if (alvo === '') return null;
  const ativas = ctx.categorias.filter((c) => !c.arquivada && c.tipo === 'despesa');
  const igual = ativas.find((c) => simplificar(c.nome) === alvo || singular(simplificar(c.nome)) === singular(alvo));
  if (igual) return igual.id;
  const chave = SINONIMOS[singular(alvo)] ?? SINONIMOS[alvo];
  if (chave !== undefined) return ativas.find((c) => c.chave === chave)?.id ?? null;
  return acharPeloNome(alvo, ativas.filter((c) => c.chave === null), (c) => c.nome)?.id ?? null;
}

const COMECO_DE_PERGUNTA =
  /^(?:e\s+)?(?:quanto|quanta|quantos|quantas|qual|quais|o que|oque|que|quem|quando|como|cade|onde|no que|em que|com o que|me mostra|me mostre|mostra|mostrar|mostre|me diz|me diga|me fala|ver|resumo|lista|listar|liste|tem|tenho|falta|meu saldo|saldo|gastos?|minhas?|meus?|contas a pagar|contas para pagar|proximas contas|fatura|limites?|assinaturas|reservas)\b/;

export function interpretarPergunta(frase: string, simples: string, ctx: ContextoDoAssistente): Consulta | null {
  const comInterrogacao = /\?\s*$/.test(simples);
  const afirmacaoDeGasto = /^(?:gastei|paguei|comprei|recebi|ganhei|guardei|emprestei|transferi|peguei|tirei|mandei)\b/.test(simples);
  if (!comInterrogacao && (afirmacaoDeGasto || !COMECO_DE_PERGUNTA.test(simples))) return null;
  // "Meu salário é 3500 no quinto dia útil" e "fatura do nubank paguei" não são perguntas.
  if (!comInterrogacao && acharValores(simples).length > 0 && !/^(?:e\s+)?(?:quanto|qual|quais|o que|onde)\b/.test(simples)) return null;
  if (!comInterrogacao && /\b(?:paguei|quitei)\b/.test(simples)) return null;

  if (/\bquanto\b.*\b(?:posso|da para|da pra|consigo|ainda posso|poderia|devo)\s+(?:ainda\s+)?gastar\b|\bposso gastar quanto\b|\bgasto por dia\b|\bpor dia\b.*\bposso\b/.test(simples)) {
    return { assunto: 'por_dia' };
  }
  if (/\b(?:melhor cartao|qual cartao (?:eu )?(?:uso|usar|devo|e melhor|compensa)|qual (?:o )?cartao (?:mais )?(?:melhor|vantajoso))\b/.test(simples)) {
    const valor = acharValores(simples)[0]?.centavos ?? null;
    return { assunto: 'melhor_cartao', valor };
  }
  if (/\bfaturas?\b/.test(simples)) {
    const folha = new Folha(frase);
    const mencao = tirarMencoes(folha, [], ctx.cartoes).find((m) => m.cartoes.length > 0);
    return { assunto: 'fatura', cartaoIds: mencao?.cartoes ?? [] };
  }
  if (/\b(?:reservas?|cofrinho|caixinha|guardado|guardei|metas?)\b/.test(simples)) {
    return { assunto: 'reservas', reservaId: acharPeloNome(simples, ctx.reservas, (r) => r.nome)?.id ?? null };
  }
  if (/\b(?:me devem|me deve|devo|emprestimos?|emprestado|emprestei|estou devendo|to devendo|tou devendo)\b/.test(simples) && !/\bdevo\s+(?:gastar|comprar|usar|pagar)\b/.test(simples)) {
    return { assunto: 'emprestimos', emprestimoId: acharPeloNome(simples, ctx.emprestimos, (e) => e.pessoa)?.id ?? null };
  }
  if (/\bassinaturas?\b/.test(simples)) return { assunto: 'assinaturas' };
  if (/\bcontas? fixas?\b|\bgastos? fixos?\b|\bdespesas? fixas?\b/.test(simples)) return { assunto: 'fixas' };
  if (
    /\b(?:a|para|pra|que|por)\s+pagar\b|\bfalta(?:m)?\s+pagar\b|\bcontas?\s+(?:vencendo|vencem|vencidas?|atrasadas?|em aberto|do mes)\b|\b(?:vence|vencem|vencendo|venceu)\b|\bproximas contas\b|\bboletos?\b|\bestou devendo\b|\bcontas abertas\b/.test(simples)
  ) {
    return { assunto: 'a_pagar' };
  }
  if (/\blimites?\b|\borcamentos?\b/.test(simples)) {
    const folha = new Folha(frase);
    const doCartao = tirarMencoes(folha, [], ctx.cartoes).find((m) => m.cartoes.length > 0);
    if (doCartao || /\bcartao\b/.test(simples)) return { assunto: 'fatura', cartaoIds: doCartao?.cartoes ?? [] };
    return { assunto: 'limites' };
  }
  if (/\b(?:recebi|ganhei|entrou|entraram|faturei|recebemos|ganhamos|receitas?|minha renda|vou receber|tenho (?:a|para|pra) receber)\b/.test(simples) && !/\bgast/.test(simples)) {
    return { assunto: 'receitas', periodo: tirarPeriodo(new Folha(frase), ctx.hoje) };
  }

  const falaDeGasto = /\b(?:gastei|gasto|gastos|gastando|gastamos|gastou|despesas?|foi|paguei|torrei)\b/.test(simples);
  if (/\b(?:mais gast|gastei mais|gasto mais|gastando mais|gastos? maior|maior(?:es)? gastos?|onde (?:eu )?(?:gast|vai|foi)|para onde|pra onde|no que (?:eu )?gast|com o que (?:eu )?gast|em que (?:eu )?gast|resumo)\b/.test(simples)) {
    return { assunto: 'maiores_gastos', periodo: tirarPeriodo(new Folha(frase), ctx.hoje) };
  }
  const continuacao = comInterrogacao && /^(?:e\s+)?(?:com|em|no|na|nos|nas|de|do|da|ontem|hoje|mes|semana)\b/.test(simples);
  if (falaDeGasto || continuacao) {
    const folha = new Folha(frase);
    const periodo = tirarPeriodo(folha, ctx.hoje);
    const mencao = tirarMencoes(folha, ctx.contas, ctx.cartoes).find((m) => m.desconhecida === null);
    while (folha.tirar(/\b(?:muito|pouco|demais|bastante|tanto|tudo|mais|menos|quanto|quanta|qual|quais|eu|ja|ate|agora|foi|foram|o|total|gasto|gastos|gastei|gastamos|gastando|gastou|estou|to|tenho|meus|meu|minhas|minha|despesas?|ao todo|no total|mostra|mostrar|me|ver|lista|listar|paguei|torrei|que|e)\b/)) {
      // sobra só o assunto da pergunta
    }
    const termo = descricaoDoResto(folha);
    const categoriaId = categoriaDaPergunta(termo, ctx);
    return {
      assunto: 'gastos',
      periodo,
      categoriaId,
      termo: categoriaId === null && termo !== '' ? termo : null,
      contaIds: mencao?.contas ?? [],
      cartaoIds: mencao?.cartoes ?? [],
    };
  }
  if (/\b(?:saldo|dinheiro|sobrou|sobra|resta|tenho)\b/.test(simples)) {
    const mencao = tirarMencoes(new Folha(frase), ctx.contas, []).find((m) => m.contas.length > 0);
    return { assunto: 'saldo', contaId: mencao?.contas[0] ?? null };
  }
  return null;
}
