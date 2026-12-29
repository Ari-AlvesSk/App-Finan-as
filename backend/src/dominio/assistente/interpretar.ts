import { chavePeloDicionario, sugerirCategoria } from '../categorizacao.ts';
import { type Data, diaDaSemana, somarDias } from '../datas.ts';
import { simplificar } from '../texto.ts';
import { type Meio, type Mencao, acharPeloNome, apelidosDe, tirarMeio, tirarMencoes } from './carteira.ts';
import { interpretarPergunta, pareceSimulacao } from './perguntas.ts';
import { descricaoDoResto, nomeDePessoa } from './descricao.ts';
import { Folha } from './folha.ts';
import { type ValorAchado, acharValores } from './numeros.ts';
import { falaDoFuturo, tirarData } from './quando.ts';
import { tirarParcelas, tirarRepeticao } from './repeticao.ts';
import type {
  ContextoDoAssistente,
  Interpretacao,
  LancamentoProposto,
  OpcaoDeResposta,
  PedidoDeApagar,
  PedidoDeCompra,
  Pendencia,
  PropostaDoMotor,
} from './tipos.ts';

/**
 * Motor local: entende frases em português sem usar IA. Só lê e propõe; quem salva é a pessoa,
 * depois de confirmar. Quando falta alguma coisa, pergunta. Nunca inventa valor.
 */
export function interpretar(texto: string, ctx: ContextoDoAssistente): Interpretacao {
  // "Bom dia, gastei 20 no pão": o cumprimento não faz parte do gasto.
  const frase = texto
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(?:oi+|ol[áa]|opa|e a[íi]|bom dia|boa tarde|boa noite)[,!. ]+(?=\S+ \S)(?!tudo)/i, '');
  if (frase === '') return { tipo: 'nao_entendi', entendi: null };
  const simples = simplificar(frase);

  const espera = ctx.esperando ? responderEspera(frase, simples, ctx) : null;
  if (espera) return espera;

  if (/^(?:sim|s|ss|isso|isso mesmo|isso ai|pode|pode salvar|pode sim|salva|salvar|confirma|confirmar|confirmo|confirmado|ok|okay|certo|ta certo|esta certo|perfeito|beleza|blz|manda|manda ver|claro|com certeza|exato|positivo|sim,? por favor|sim,? pode salvar|sim,? salva)[\s.!]*$/.test(simples)) {
    return { tipo: 'confirmar' };
  }
  if (/^(?:nao|n|nn|cancela|cancelar|cancele|deixa|deixa pra la|deixa quieto|esquece|descarta|descartar|errado|ta errado|esta errado|nao salva|nao,? cancela|nao precisa|nada disso)[\s.!]*$/.test(simples)) {
    return { tipo: 'descartar' };
  }
  if (/^(?:oi+|ola|opa|e ai|eai|bom dia|boa tarde|boa noite|hey|hello|alo|fala|salve)(?:[\s,!.]+(?:tudo bem|tudo bom|assistente|beleza|blz))?[\s?!.,]*$/.test(simples)) {
    return { tipo: 'conversa', assunto: 'saudacao' };
  }
  if (/^(?:muito )?(?:obrigad[oa]|valeu|vlw|brigad[oa]|agradecid[oa]|show|top|massa|legal|otimo|boa)[\s!.]*(?:demais|mesmo|viu)?[\s!.]*$/.test(simples)) {
    return { tipo: 'conversa', assunto: 'agradecimento' };
  }
  if (/^(?:ajuda|help|socorro|me ajuda|como (?:funciona|usar|uso|usa|faco)|o que (?:voce|vc|tu) (?:faz|sabe|consegue)|exemplos?|comandos)\b/.test(simples)) {
    return { tipo: 'conversa', assunto: 'ajuda' };
  }

  if (/\b(?:me lembr[ae]|me avis[ae]|lembrete|lembrar de)\b/.test(simples)) {
    return {
      tipo: 'aviso',
      mensagem: 'Eu não mando lembrete, mas posso anotar a conta como "a pagar", e ela aparece nos avisos do Início. Me diga assim: vou pagar 300 de IPVA dia 10.',
    };
  }

  const apagar = pedidoDeApagar(frase, simples, ctx);
  if (apagar) return { tipo: 'apagar', alvo: apagar };

  if (pareceSimulacao(simples)) {
    const compra = pedidoDeCompra(frase, ctx);
    if (compra) return { tipo: 'simulacao', compra };
    if (/\b(?:comprar|compra|parcelar)\b/.test(simples)) {
      return {
        tipo: 'pergunta',
        pergunta: 'Qual é o valor da compra? Me diga assim: posso comprar uma TV de 2000 em 10x?',
        esperando: { campo: 'valor', opcoes: [], frase },
      };
    }
  }

  const pergunta = interpretarPergunta(frase, simples, ctx);
  if (pergunta) return { tipo: 'consulta', consulta: pergunta };

  return (
    pagamentoDeFatura(frase, simples, ctx) ??
    movimentoDeReserva(frase, simples, ctx) ??
    emprestimo(frase, simples, ctx) ??
    transferencia(frase, simples, ctx) ??
    recorrencia(frase, simples, ctx) ??
    gastosERendas(frase, ctx)
  );
}

// ---------------------------------------------------------------------------
// Respostas a uma pergunta do próprio assistente
// ---------------------------------------------------------------------------

function responderEspera(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  const espera = ctx.esperando;
  if (!espera) return null;

  if (espera.campo === 'valor') {
    const valores = acharValores(new Folha(frase).simples);
    const palavras = simples.replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean).length;
    if (valores.length === 1 && palavras <= 6 && espera.frase) {
      // Junta a resposta com a frase que ficou sem valor e lê de novo.
      return interpretar(`${espera.frase.replace(/[?.!]+\s*$/, '')} ${frase}`, { ...ctx, esperando: null });
    }
    return null;
  }

  if (espera.campo === 'descricao') {
    if (/^(?:sim|nao|ok|s|n|cancela|pode|salva|isso|confirma)\b/.test(simples)) return null;
    if (acharValores(new Folha(frase).simples).length > 0 || simples.split(' ').length > 6) return null;
    const descricao = descricaoDoResto(new Folha(frase));
    return descricao === '' ? null : { tipo: 'nova_descricao', descricao };
  }

  if (acharValores(new Folha(frase).simples).length > 0 && simples.split(' ').length > 3) return null;
  const ordinal = /^(?:n[ao] |[ao] )?(?:opcao )?(\d|primeir[oa]|segund[oa]|terceir[oa])[\s.!]*$/.exec(simples);
  if (ordinal) {
    const n = { primeir: 1, segund: 2, terceir: 3 }[(ordinal[1] ?? '').slice(0, -1)] ?? Number(ordinal[1]);
    const opcao = espera.opcoes[n - 1];
    if (opcao) return { tipo: 'escolha', opcao };
  }
  const porNome = opcaoPeloNome(simples, espera.opcoes);
  if (porNome) return { tipo: 'escolha', opcao: porNome };
  const cartoes = espera.opcoes.filter((o) => o.cartaoId !== null);
  const contas = espera.opcoes.filter((o) => o.contaId !== null);
  if (/\b(?:cartao|credito)\b/.test(simples) && !/\bdebito\b/.test(simples) && cartoes.length === 1 && cartoes[0]) {
    return { tipo: 'escolha', opcao: cartoes[0] };
  }
  if (/\b(?:conta|debito|pix|dinheiro)\b/.test(simples) && contas.length === 1 && contas[0]) {
    return { tipo: 'escolha', opcao: contas[0] };
  }
  return null;
}

/** "No nubank" responde "Cartão Nubank". Se o nome servir para duas opções, não escolhe nenhuma. */
function opcaoPeloNome(simples: string, opcoes: readonly OpcaoDeResposta[]): OpcaoDeResposta | null {
  const inteiro = acharPeloNome(simples, opcoes, (o) => o.rotulo);
  if (inteiro) return inteiro;
  const alvo = ` ${simples.replace(/[^a-z0-9 ]+/g, ' ')} `;
  const semTipo = (o: OpcaoDeResposta) => o.rotulo.replace(/^(?:cart[aã]o|conta) /i, '');
  const jeitos: ((o: OpcaoDeResposta) => boolean)[] = [
    (o) => acharPeloNome(simples, [o], semTipo) !== null,
    (o) => apelidosDe(semTipo(o)).some((a) => alvo.includes(` ${a.texto} `)),
    // Qualquer palavra que só uma das opções tenha: "no gold", "no black".
    (o) => simplificar(semTipo(o)).split(' ').some((p) => p.length >= 3 && alvo.includes(` ${p} `)),
  ];
  for (const serve of jeitos) {
    const [primeira, ...outras] = opcoes.filter(serve);
    if (primeira) return outras.length === 0 ? primeira : null;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Conta ou cartão
// ---------------------------------------------------------------------------

const opcaoDeConta = (ctx: ContextoDoAssistente, id: string): OpcaoDeResposta => ({
  rotulo: `Conta ${ctx.contas.find((c) => c.id === id)?.nome ?? ''}`.replace(/^Conta (?=conta\b)/i, ''),
  contaId: id,
  cartaoId: null,
  reservaId: null,
});
const opcaoDeCartao = (ctx: ContextoDoAssistente, id: string): OpcaoDeResposta => ({
  rotulo: `Cartão ${ctx.cartoes.find((c) => c.id === id)?.nome ?? ''}`.replace(/^Cartão (?=cart[aã]o\b)/i, ''),
  contaId: null,
  cartaoId: id,
  reservaId: null,
});

export interface Forma {
  contaId: string | null;
  cartaoId: string | null;
  informada: boolean;
  pendencia: Pendencia | null;
}

/** Decide a conta ou o cartão. Nome que serve para os dois vira pergunta. */
export function resolverForma(
  mencao: Mencao | null,
  meio: Meio,
  parcelado: boolean,
  ehReceita: boolean,
  ctx: ContextoDoAssistente,
): Forma {
  const quer: Meio = mencao?.meio ?? meio ?? (parcelado ? 'cartao' : null);
  const padrao: Forma = { contaId: ctx.contaPadraoId, cartaoId: null, informada: false, pendencia: null };

  if (mencao && mencao.desconhecida === null) {
    let contas = mencao.contas;
    let cartoes = mencao.cartoes;
    if (ehReceita && contas.length > 0) cartoes = [];
    if (quer === 'cartao' && cartoes.length > 0) contas = [];
    if ((quer === 'conta' || quer === 'dinheiro') && contas.length > 0) cartoes = [];
    const total = contas.length + cartoes.length;
    if (total === 1) {
      return { contaId: contas[0] ?? null, cartaoId: cartoes[0] ?? null, informada: true, pendencia: null };
    }
    const opcoes = [...cartoes.map((id) => opcaoDeCartao(ctx, id)), ...contas.map((id) => opcaoDeConta(ctx, id))];
    const nome = (cartoes[0] ? ctx.cartoes.find((c) => c.id === cartoes[0])?.nome : ctx.contas.find((c) => c.id === contas[0])?.nome) ?? '';
    const pergunta =
      cartoes.length === 1 && contas.length === 1
        ? `Foi no cartão ou na conta ${nome}?`
        : `Tenho mais de uma opção com esse nome. Qual foi?`;
    return {
      contaId: null,
      cartaoId: null,
      informada: true,
      pendencia: { campo: 'forma', pergunta, opcoes },
    };
  }

  if (mencao?.desconhecida) {
    const opcoes = [...ctx.contas.map((c) => opcaoDeConta(ctx, c.id)), ...(ehReceita ? [] : ctx.cartoes.map((c) => opcaoDeCartao(ctx, c.id)))];
    if (opcoes.length <= 1) return padrao;
    return {
      contaId: null,
      cartaoId: null,
      informada: true,
      pendencia: {
        campo: 'forma',
        pergunta: `Não achei ${mencao.desconhecida} nas suas contas e cartões. Onde foi?`,
        opcoes,
      },
    };
  }

  if (quer === 'cartao' && !ehReceita && ctx.cartoes.length > 0) {
    if (ctx.cartoes.length === 1) {
      return { contaId: null, cartaoId: ctx.cartoes[0]?.id ?? null, informada: meio !== null, pendencia: null };
    }
    return {
      contaId: null,
      cartaoId: null,
      informada: meio !== null,
      pendencia: { campo: 'cartao', pergunta: 'Em qual cartão foi?', opcoes: ctx.cartoes.map((c) => opcaoDeCartao(ctx, c.id)) },
    };
  }
  if (quer === 'dinheiro') {
    const carteira = ctx.contas.find((c) => c.tipo === 'dinheiro');
    if (carteira) return { contaId: carteira.id, cartaoId: null, informada: true, pendencia: null };
  }
  return { ...padrao, informada: quer === 'conta' };
}

/** Conta de onde sai ou para onde vai o dinheiro, quando só vale conta. */
function resolverConta(mencao: Mencao | null, meio: Meio, ctx: ContextoDoAssistente): Forma {
  const forma = resolverForma(mencao ? { ...mencao, cartoes: [], meio: null } : null, meio === 'cartao' ? null : meio, false, true, ctx);
  if (mencao && mencao.desconhecida === null && mencao.contas.length === 0) {
    return { contaId: ctx.contaPadraoId, cartaoId: null, informada: false, pendencia: null };
  }
  return forma;
}

// ---------------------------------------------------------------------------
// Gastos e rendas (uma frase pode ter vários)
// ---------------------------------------------------------------------------

const VERBO_DE_RENDA =
  /\b(?:recebi|recebemos|receber|ganhei|ganhamos|caiu|entrou|entraram|me pagaram|me pagou|me deu|me deram|me mandou|me mandaram|me transferiu|me transferiram|depositaram|vendi|vendemos|faturei|faturamos|rendeu|meu salario|salario caiu|pagamento caiu)\b/;
const VERBO_DE_GASTO =
  /\b(?:gastei|gastamos|paguei|pagamos|comprei|compramos|torrei|custou|cobraram|perdi|dei|mandei|fiz um pix|usei)\b/;
const PALAVRA_DE_ESTORNO = /\b(?:estorno|estornaram|estornou|estornado|devolucao da compra|devolveram a compra|cancelaram a compra|reembolsaram a compra)\b/;

/** Número que faz parte do nome e não é dinheiro: 99 (aplicativo), 123 Milhas, 13º salário. */
function protegerMarcas(folha: Folha): void {
  const cobrir = (regex: RegExp) => {
    for (;;) {
      const m = regex.exec(folha.resto);
      if (!m) return;
      const digitos = /\d+/.exec(m[0]);
      if (!digitos) return;
      const i = m.index + digitos.index;
      folha.resto = folha.resto.slice(0, i) + 'q'.repeat(digitos[0].length) + folha.resto.slice(i + digitos[0].length);
    }
  };
  cobrir(/\b99\s?(?:pop|app|taxi|food|moto|pay)\b/);
  cobrir(/\b99(?=\s+(?:r\$\s*)?\d)/);
  if ([...folha.resto.matchAll(/\d+(?:[.,]\d+)*/g)].length > 1) cobrir(/\b(?:no|de|do|com|pelo|o)\s+99\b(?!\s*(?:reais|real|conto|pila|mil|k\b)|[.,]\d)/);
  cobrir(/\b123\s?milhas\b/);
  cobrir(/\b13\s?(?:º|o)?(?=\s+(?:salario|de\s+\d))/);
}

interface Pedaco {
  folha: Folha;
  valor: ValorAchado;
}

/** Separa "gastei 50 no mercado e 20 de uber" em dois pedaços, cada um com o seu valor. */
function separarGastos(folha: Folha, valores: readonly ValorAchado[]): Pedaco[] {
  const cortes: number[] = [];
  for (let i = 0; i + 1 < valores.length; i++) {
    const a = valores[i];
    const b = valores[i + 1];
    if (!a || !b) continue;
    const meio = folha.simples.slice(a.fim, b.inicio);
    const separadores = [...meio.matchAll(/\s*[,;+\n]\s*(?:e\s+(?:mais\s+)?)?|\s+e\s+(?:mais\s+)?|\s+mais\s+|\.\s+/g)].map((m) => ({
      inicio: a.fim + m.index,
      fim: a.fim + m.index + m[0].length,
    }));
    const primeiro = separadores[0];
    const ultimo = separadores.at(-1);
    if (!primeiro || !ultimo) {
      // Sem separador: "50 mercado 20 uber" corta antes do número; "mercado 50 uber 20", depois.
      const comecaComTexto = valores[0] !== undefined && /[a-z]{3,}/.test(folha.simples.slice(0, valores[0].inicio).replace(VERBO_DE_GASTO, ''));
      cortes.push(comecaComTexto ? a.fim : b.inicio);
      continue;
    }
    // Valor no fim ("almoço 30, café 8"): corta logo depois do valor. Senão, antes do próximo.
    const valorNoFim = folha.simples.slice(a.fim, primeiro.inicio).trim() === '';
    cortes.push(valorNoFim ? primeiro.fim : ultimo.fim);
  }
  const pontas = [0, ...cortes, folha.simples.length];
  return valores.map((valor, i) => {
    const inicio = pontas[i] ?? 0;
    const fim = pontas[i + 1] ?? folha.simples.length;
    return { folha: folha.recortar(inicio, fim), valor: { ...valor, inicio: valor.inicio - inicio, fim: valor.fim - inicio } };
  });
}

function gastosERendas(frase: string, ctx: ContextoDoAssistente): Interpretacao {
  const folha = new Folha(frase);
  const { simples } = folha;
  protegerMarcas(folha);

  // Rascunho para achar os valores sem confundir com data, parcela ou nome de conta.
  const rascunho = folha.recortar(0, simples.length);
  const parcelasDaFrase = tirarParcelas(rascunho);
  const futuro = falaDoFuturo(simples);
  const dataDaFrase = tirarData(rascunho, ctx.hoje, futuro);
  const outraData = tirarData(rascunho, ctx.hoje, futuro);
  const mencoes = tirarMencoes(rascunho, ctx.contas, ctx.cartoes);
  const meioDaFrase = tirarMeio(rascunho);
  const valores = acharValores(rascunho.resto);

  if (valores.length === 0) return semValor(frase, simples, rascunho, ctx);

  const propostas: LancamentoProposto[] = [];
  const descritos: boolean[] = [];
  let ehReceita = VERBO_DE_RENDA.test(simples) && !VERBO_DE_GASTO.test(simples);
  for (const pedaco of separarGastos(folha, valores)) {
    const f = pedaco.folha;
    if (VERBO_DE_RENDA.test(f.simples)) ehReceita = true;
    else if (VERBO_DE_GASTO.test(f.simples)) ehReceita = false;
    const estorno = PALAVRA_DE_ESTORNO.test(f.simples);
    // Antes de riscar o valor: "12x de 199,90" só é o valor da parcela porque o número vem logo depois.
    const parcelas = tirarParcelas(f) ?? (valores.length === 1 ? parcelasDaFrase : null);
    // "Blusa de 89,90 na Renner": o "de" pertence ao valor.
    const colado = /\b(?:(?:n[oa]\s+)?valor\s+(?:total\s+)?de|de|por|a|em|total\s+de|custou|deu)\s+$/.exec(f.resto.slice(0, pedaco.valor.inicio));
    f.riscar(pedaco.valor.inicio - (colado?.[0].length ?? 0), pedaco.valor.fim);

    const dataPropria = tirarData(f, ctx.hoje, futuro);
    const data = dataPropria?.data ?? (outraData ? null : dataDaFrase?.data) ?? ctx.hoje;
    const mencoesDoPedaco = tirarMencoes(f, ctx.contas, ctx.cartoes);
    const mencao = mencoesDoPedaco[0] ?? (mencoes.length === 1 ? (mencoes[0] ?? null) : null);
    const meio = tirarMeio(f) ?? meioDaFrase;
    tirarMoedaSolta(f);

    const parcelado = !ehReceita && parcelas !== null && parcelas.quantidade > 1;
    const encontrada = descricaoDoResto(f);
    // "13º salário 2500", sem verbo: o nome já diz que é dinheiro entrando.
    if (!ehReceita && !VERBO_DE_GASTO.test(simples) && encontrada !== '' && !parcelado) {
      ehReceita = chavePeloDicionario(encontrada, 'receita') !== null && chavePeloDicionario(encontrada, 'despesa') === null;
    }
    const forma = resolverForma(mencao, meio, parcelado, ehReceita, ctx);
    const tipo = ehReceita && !estorno ? 'receita' : 'despesa';
    descritos.push(encontrada !== '');
    const descricao = encontrada || (tipo === 'receita' ? 'Entrada' : 'Gasto');
    const sugestao = sugerirCategoria(encontrada || f.simples, tipo, ctx.categorias, ctx.regras);
    const quantidade = parcelado ? parcelas.quantidade : 1;
    propostas.push({
      tipo: 'lancamento',
      lancamento: {
        tipo,
        estorno,
        descricao,
        valor: parcelado && parcelas.valorEDeCadaParcela ? pedaco.valor.centavos * quantidade : pedaco.valor.centavos,
        data,
        pago: data <= ctx.hoje && !/\b(?:vou|preciso|tenho que|falta) pagar\b|\bvence\b|\ba pagar\b/.test(simples),
        contaId: forma.contaId,
        cartaoId: forma.cartaoId,
        categoriaId: sugestao?.categoriaId ?? null,
        parcelas: parcelado ? { quantidade, aPartirDa: parcelas.aPartirDa } : null,
      },
      formaInformada: forma.informada,
      pendencia: forma.pendencia,
    });
  }
  // "Gastei 100, 50 no mercado e 50 na farmácia": o primeiro é o total dos outros.
  const primeiro = propostas[0];
  const outros = propostas.slice(1);
  if (outros.length > 1 && descritos[0] === false && primeiro?.lancamento.valor === outros.reduce((s, o) => s + o.lancamento.valor, 0)) {
    return { tipo: 'propostas', propostas: outros };
  }
  return { tipo: 'propostas', propostas };
}

function tirarMoedaSolta(f: Folha): void {
  while (f.tirar(/(?:^|\s)(?:r\$|reais|real|conto|contos|pila|pilas)(?=\s|$|[.,!?])/)) {
    // risca todas
  }
}

function semValor(frase: string, simples: string, rascunho: Folha, ctx: ContextoDoAssistente): Interpretacao {
  // Pergunta que não reconhecemos não é um gasto sem valor.
  if (/^(?:quanto|quanta|qual|quais|quando|como|onde|quem|por que|porque|o que|sera|cade)\b/.test(simples)) {
    return { tipo: 'nao_entendi', entendi: null };
  }
  const temVerbo = VERBO_DE_GASTO.test(simples) || VERBO_DE_RENDA.test(simples);
  const descricao = descricaoDoResto(rascunho);
  // "Mercado" sozinho pede o valor; "o céu é azul" não vira compra de passagem.
  const conhecido =
    descricao !== '' &&
    simples.split(' ').length <= 6 &&
    !/(?:^|\s)(?:é|são|está|estão|era|foi|será)(?=\s|$)/i.test(frase) &&
    (chavePeloDicionario(descricao, 'despesa') !== null ||
      sugerirCategoria(descricao, 'despesa', ctx.categorias, ctx.regras)?.origem === 'regra');
  const rendaConhecida =
    simples.split(' ').length <= 4 &&
    chavePeloDicionario(descricao, 'receita') !== null &&
    chavePeloDicionario(descricao, 'despesa') === null;
  if (temVerbo || conhecido || rendaConhecida) {
    const renda = (VERBO_DE_RENDA.test(simples) || rendaConhecida) && !VERBO_DE_GASTO.test(simples);
    const assunto = descricao === '' ? '' : ` (${descricao})`;
    return {
      tipo: 'pergunta',
      pergunta: renda ? `Quanto você recebeu${assunto}?` : `Quanto foi${assunto}?`,
      esperando: { campo: 'valor', opcoes: [], frase },
    };
  }
  return { tipo: 'nao_entendi', entendi: descricao === '' ? null : descricao };
}

// ---------------------------------------------------------------------------
// Conta fixa, renda que se repete, assinatura
// ---------------------------------------------------------------------------

const FALA_DE_RENDA_FIXA =
  /\b(?:salario|recebo|ganho|me pagam|minha renda|aposentadoria|pensao que recebo|bolsa familia|bolsa|cai na conta|pro labore|prolabore|aluguel que recebo|mesada que recebo)\b/;

function recorrencia(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  const folha = new Folha(frase);
  protegerMarcas(folha);
  const parcelas = tirarParcelas(folha.recortar(0, folha.simples.length));
  const rep = tirarRepeticao(folha);
  const assina = /\b(?:assinei|assino|assinatura de|assinatura do|assinatura da)\b/.test(simples);
  if (!rep && !assina) return null;
  if (parcelas && !rep) return null;

  const mencao = tirarMencoes(folha, ctx.contas, ctx.cartoes)[0] ?? null;
  const meio = tirarMeio(folha);
  const dataDita = tirarData(folha, ctx.hoje, true);
  const valor = maisForte(acharValores(folha.resto));
  if (!valor) {
    // "Todo mês gasto muito" não é conta fixa.
    if (!assina && !VERBO_DE_GASTO.test(simples) && descricaoDoResto(folha) === '') return null;
    return {
      tipo: 'pergunta',
      pergunta: 'De quanto é essa conta por vez?',
      esperando: { campo: 'valor', opcoes: [], frase },
    };
  }
  folha.riscar(valor.inicio, valor.fim);
  tirarMoedaSolta(folha);

  const ehReceita = FALA_DE_RENDA_FIXA.test(simples) && !/\b(?:pago|paguei|gasto)\b/.test(simples);
  const tipo = ehReceita ? 'receita' : 'despesa';
  const forma = resolverForma(mencao, meio, false, ehReceita, ctx);
  const descricao = descricaoDoResto(folha) || (ehReceita ? (/\bsalario\b/.test(simples) ? 'Salário' : 'Renda') : 'Conta fixa');
  const categoria = sugerirCategoria(descricao, tipo, ctx.categorias, ctx.regras);
  const frequencia = rep?.frequencia ?? 'mensal';
  let inicio: Data = dataDita?.data ?? ctx.hoje;
  if (rep?.diaDaSemana !== null && rep?.diaDaSemana !== undefined) {
    inicio = somarDias(ctx.hoje, (rep.diaDaSemana - diaDaSemana(ctx.hoje) + 7) % 7);
  }
  const porSemana = frequencia === 'semanal' || frequencia === 'quinzenal';
  return {
    tipo: 'propostas',
    propostas: [
      {
        tipo: 'recorrencia',
        recorrencia: {
          tipo,
          descricao,
          valor: valor.centavos,
          frequencia,
          intervaloMeses: rep?.intervaloMeses ?? null,
          regra: porSemana ? null : (rep?.regra ?? { tipo: 'dia_do_mes', dia: Number(inicio.slice(8)) }),
          inicio,
          assinatura: !ehReceita && (assina || /\bassinatura\b/.test(simples) || chavePeloDicionario(descricao, 'despesa') === 'assinaturas'),
          contaId: forma.contaId,
          cartaoId: forma.cartaoId,
          categoriaId: categoria?.categoriaId ?? null,
        },
        pendencia: forma.pendencia,
      },
    ],
  };
}

const maisForte = (valores: readonly ValorAchado[]): ValorAchado | null =>
  valores.reduce<ValorAchado | null>((melhor, v) => (melhor === null || v.forca > melhor.forca ? v : melhor), null);

// ---------------------------------------------------------------------------
// Transferência entre contas
// ---------------------------------------------------------------------------

function transferencia(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  const saque = /\b(?:saquei|saque|sacar)\b/.test(simples);
  if (!saque && !/\b(?:transferi|transferir|transfere|transferencia|passei|mandei|movi|mudei|mover)\b/.test(simples)) return null;
  const folha = new Folha(frase);
  const parceladas = tirarParcelas(folha);
  if (parceladas) return null;
  const dataLida = tirarData(folha, ctx.hoje);
  const mencoes = tirarMencoes(folha, ctx.contas, []).filter((m) => m.contas.length > 0);
  const valor = maisForte(acharValores(folha.resto));
  if (!valor) return null;

  let de = mencoes.find((m) => m.lado === 'de') ?? null;
  let para = mencoes.find((m) => m.lado === 'para') ?? null;
  if (!saque) {
    const sobra = mencoes.filter((m) => m !== de && m !== para);
    if (!de && para && sobra[0]) de = sobra[0];
    else if (de && !para && sobra[0]) para = sobra[0];
  } else if (!de) de = mencoes[0] ?? null;

  const carteira = ctx.contas.find((c) => c.tipo === 'dinheiro');
  if (saque) {
    // Saque: o dinheiro sai do banco e vai para a carteira, se a pessoa tiver uma.
    if (!carteira) return null;
    const origem = de?.contas[0] ?? (ctx.contaPadraoId === carteira.id ? null : ctx.contaPadraoId);
    if (origem === carteira.id) return null;
    return proporTransferencia(origem, carteira.id, valor.centavos, dataLida?.data ?? ctx.hoje, ctx);
  }
  // "Mandei 50 pro João": não é entre contas da pessoa, é um gasto comum.
  if (!de && !para) return null;
  if (!/\btransfer/.test(simples) && (!de || !para)) return null;
  if (de && !para && /\b(?:para|pra|pro)\b/.test(folha.resto)) return null;

  const deId = de ? (de.contas[0] ?? null) : null;
  const paraId = para ? (para.contas[0] ?? null) : null;
  if (deId !== null && deId === paraId) {
    return { tipo: 'aviso', mensagem: 'A conta que manda e a que recebe são a mesma. Me diga de qual para qual.' };
  }
  const padrao = ctx.contaPadraoId !== paraId ? ctx.contaPadraoId : null;
  return proporTransferencia(deId ?? (paraId === null ? null : padrao), paraId, valor.centavos, dataLida?.data ?? ctx.hoje, ctx);
}

function proporTransferencia(
  deContaId: string | null,
  paraContaId: string | null,
  valor: number,
  data: Data,
  ctx: ContextoDoAssistente,
): Interpretacao {
  const falta = deContaId === null ? 'De qual conta saiu o dinheiro?' : paraContaId === null ? 'Para qual conta foi o dinheiro?' : null;
  const outras = ctx.contas.filter((c) => c.id !== deContaId && c.id !== paraContaId);
  if (falta !== null && outras.length === 0) {
    return { tipo: 'aviso', mensagem: 'Para transferir, você precisa ter duas contas cadastradas. Dá para criar outra em Contas.' };
  }
  return {
    tipo: 'propostas',
    propostas: [
      {
        tipo: 'transferencia',
        transferencia: { deContaId, paraContaId, valor, data },
        pendencia: falta === null ? null : { campo: 'conta', pergunta: falta, opcoes: outras.map((c) => opcaoDeConta(ctx, c.id)) },
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Fatura, reservas e empréstimos
// ---------------------------------------------------------------------------

function pagamentoDeFatura(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  if (!/\bfatura\b/.test(simples)) return null;
  if (!/\b(?:paguei|pagamos|pagar|quitei|paga|pague|quitar|pago|quita|quitada)\b/.test(simples)) return null;
  if (ctx.cartoes.length === 0) {
    return { tipo: 'aviso', mensagem: 'Você ainda não tem cartão cadastrado aqui. Cadastre em Cartões para eu cuidar da fatura.' };
  }
  const folha = new Folha(frase);
  const dataLida = tirarData(folha, ctx.hoje, false);
  // Primeiro o cartão ("fatura do nubank"), depois a conta de onde saiu ("com a conta do inter").
  const mencoes = tirarMencoes(folha, ctx.contas, ctx.cartoes);
  const doCartao = mencoes.find((m) => m.cartoes.length > 0 && m.lado !== 'em') ?? mencoes.find((m) => m.cartoes.length > 0) ?? null;
  const daConta = mencoes.find((m) => m !== doCartao && m.contas.length > 0) ?? null;
  const valor = maisForte(acharValores(folha.resto));
  const candidatos = doCartao?.cartoes ?? ctx.cartoes.map((c) => c.id);
  const unico = candidatos.length === 1 ? (candidatos[0] ?? null) : null;
  const conta = resolverConta(daConta, null, ctx);
  return {
    tipo: 'propostas',
    propostas: [
      {
        tipo: 'pagamento_fatura',
        pagamento: { cartaoId: unico, contaId: conta.contaId, valor: valor?.centavos ?? null, data: dataLida?.data ?? ctx.hoje },
        formaInformada: conta.informada,
        pendencia:
          unico === null
            ? { campo: 'cartao', pergunta: 'De qual cartão é a fatura?', opcoes: candidatos.map((id) => opcaoDeCartao(ctx, id)) }
            : conta.pendencia,
      },
    ],
  };
}

function movimentoDeReserva(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  const reservaDita = acharPeloNome(simples, ctx.reservas, (r) => r.nome);
  const falaDeReserva = /\b(?:reserva|cofrinho|caixinha|cofre|meta)\b/.test(simples);
  const guardar = /\b(?:guardei|guardar|guarda|poupei|separei|reservei|economizei|juntei|coloquei|depositei|botei|adicionei)\b/.test(simples);
  const retirar = /\b(?:tirei|retirei|saquei|peguei|resgatei|usei|retirar|resgatar)\b/.test(simples);
  const soGuardar = /\b(?:guardei|guardar|guarda|poupei|economizei|juntei)\b/.test(simples);
  if (!(guardar || retirar) || !(reservaDita || falaDeReserva || soGuardar)) return null;

  const folha = new Folha(frase);
  const dataLida = tirarData(folha, ctx.hoje, false);
  const valor = maisForte(acharValores(folha.resto));
  if (!valor) {
    return {
      tipo: 'pergunta',
      pergunta: guardar ? 'Quanto você guardou?' : 'Quanto você tirou da reserva?',
      esperando: { campo: 'valor', opcoes: [], frase },
    };
  }
  if (ctx.reservas.length === 0) {
    return { tipo: 'aviso', mensagem: 'Você ainda não tem nenhuma reserva. Crie uma em Reservas e me conte de novo quanto guardou.' };
  }
  // Disse um nome que não existe ("na reserva carro"): melhor perguntar do que guardar no lugar errado.
  const disseOutroNome = /\b(?:reserva|cofrinho|caixinha|meta)\s+(?:d[aeo]\s+|para\s+(?:a\s+|o\s+)?|pra\s+|pro\s+)?[a-z]{3,}/.test(folha.resto) && !reservaDita;
  const reservaId = reservaDita?.id ?? (ctx.reservas.length === 1 && !disseOutroNome ? (ctx.reservas[0]?.id ?? null) : null);
  return {
    tipo: 'propostas',
    propostas: [
      {
        tipo: 'reserva',
        movimento: { reservaId, tipo: guardar ? 'guardar' : 'retirar', valor: valor.centavos, data: dataLida?.data ?? ctx.hoje },
        pendencia:
          reservaId === null
            ? {
                campo: 'reserva',
                pergunta: disseOutroNome ? 'Não achei essa reserva. Qual delas é?' : 'Em qual reserva?',
                opcoes: ctx.reservas.map((r) => ({ rotulo: r.nome, contaId: null, cartaoId: null, reservaId: r.id })),
              }
            : null,
      },
    ],
  };
}

function emprestimo(frase: string, simples: string, ctx: ContextoDoAssistente): Interpretacao | null {
  const folha = new Folha(frase);
  const lerResto = () => {
    const dataLida = tirarData(folha, ctx.hoje, false);
    const mencao = tirarMencoes(folha, ctx.contas, [])[0] ?? null;
    const valor = maisForte(acharValores(folha.resto));
    if (valor) folha.riscar(valor.inicio, valor.fim);
    tirarMoedaSolta(folha);
    return { data: dataLida?.data ?? ctx.hoje, valor, conta: resolverConta(mencao, null, ctx) };
  };

  // Pagamento de um empréstimo que já existe: "o joão me pagou 50", "devolvi 100 pra maria".
  const mePagaram = /\b(?:recebi|me pagou|me devolveu|devolveu|me pagaram|me devolveram)\b/.test(simples);
  const euPaguei = /\b(?:paguei|devolvi|quitei|pagamos)\b/.test(simples);
  const novo = /\b(?:emprest(?:ei|ar|o|ou|aram|imos)|emprestad[oa]s?|emprestimo)\b/.test(simples);
  if ((mePagaram || euPaguei) && !/\b(?:emprestei|me emprest|emprestad)/.test(simples)) {
    const lado = mePagaram ? 'emprestei' : 'peguei';
    const existente = acharPeloNome(simples, ctx.emprestimos.filter((e) => e.sentido === lado), (e) => e.pessoa);
    const unico = novo && ctx.emprestimos.filter((e) => e.sentido === lado).length === 1 ? ctx.emprestimos.find((e) => e.sentido === lado) : null;
    const alvo = existente ?? unico;
    if (alvo) {
      const { data, valor, conta } = lerResto();
      if (valor) {
        return {
          tipo: 'propostas',
          propostas: [
            {
              tipo: 'pagamento_emprestimo',
              pagamento: { emprestimoId: alvo.id, valor: valor.centavos, data, contaId: conta.contaId },
              pendencia: conta.pendencia,
            },
          ],
        };
      }
    }
  }

  if (!novo || /\bparcela\b/.test(simples)) return null;
  const emprestei = /\b(?:emprestei|emprestar|empresto|emprestamos)\b/.test(simples);
  const peguei = /\b(?:me emprest(?:ou|aram)|peguei|pedi|tomei|fiz um emprestimo|consegui)\b/.test(simples);
  if (!emprestei && !peguei) return null;

  const { data, valor, conta } = lerResto();
  if (!valor) {
    return {
      tipo: 'pergunta',
      pergunta: emprestei ? 'Quanto você emprestou?' : 'Quanto você pegou emprestado?',
      esperando: { campo: 'valor', opcoes: [], frase },
    };
  }
  const sentido = emprestei ? 'emprestei' : 'peguei';
  const pessoa = pessoaDoEmprestimo(folha, sentido);
  return {
    tipo: 'propostas',
    propostas: [
      {
        tipo: 'emprestimo',
        emprestimo: { sentido, pessoa: pessoa || (sentido === 'peguei' ? 'Empréstimo' : 'Alguém'), valor: valor.centavos, data, contaId: conta.contaId },
        pendencia: conta.pendencia,
      },
    ],
  };
}

function pessoaDoEmprestimo(folha: Folha, sentido: 'peguei' | 'emprestei'): string {
  while (folha.tirar(/\b(?:emprestei|emprestar|empresto|emprestamos|emprestad[oa]s?|emprestimo|peguei|pedi|tomei|consegui|fiz)\b/)) {
    // risca as palavras do empréstimo
  }
  const sujeito = sentido === 'peguei' ? /^\s*(?:[oa]\s+)?([a-z][a-z ]*?)\s+me\s+empresto?u?(?:aram)?\b/.exec(folha.simples) : null;
  if (sujeito?.[1]) {
    const inicio = folha.simples.indexOf(sujeito[1]);
    return nomeDePessoa(folha.original.slice(inicio, inicio + sujeito[1].length));
  }
  const regex =
    sentido === 'emprestei'
      ? /\b(?:pro|pra|para\s+[oa]|para|ao|a)\s+(?:meu\s+|minha\s+)?([a-z][a-z ]*)/
      : /\b(?:com|d[oa]|de|n[oa])\s+(?:[oa]\s+)?(?:meu\s+|minha\s+)?([a-z][a-z ]*)/;
  const m = regex.exec(folha.resto);
  if (!m?.[1]) return '';
  const inicio = m.index + m[0].length - m[1].length;
  return nomeDePessoa(folha.original.slice(inicio, inicio + m[1].trimEnd().length));
}

// ---------------------------------------------------------------------------
// Apagar e simular
// ---------------------------------------------------------------------------

function pedidoDeApagar(frase: string, simples: string, ctx: ContextoDoAssistente): PedidoDeApagar | null {
  const verbo = /^(?:por favor,?\s+)?(?:(?:pode|quero|vou|preciso)\s+)?(?:apaga|apagar|apague|exclui|excluir|exclua|remove|remover|remova|deleta|deletar|delete|desfaz|desfazer|desfaca|tira|tirar)\b/.exec(simples);
  if (!verbo) return null;
  // "Tira 50 da reserva" é outra coisa.
  if (/^tirar?\b/.test(simples) && /\b(?:reserva|cofrinho|caixinha|conta)\b/.test(simples)) return null;
  const folha = new Folha(frase);
  folha.riscar(0, verbo[0].length);
  const data = /\bontem\b|\bhoje\b|\bdia\b|\d\/\d|passad[ao]/.test(simples) ? (tirarData(folha, ctx.hoje, false)?.data ?? null) : null;
  const valor = maisForte(acharValores(folha.resto));
  if (valor) folha.riscar(valor.inicio, valor.fim);
  const receita = /\b(?:receita|renda|entrada|recebimento|salario)\b/.test(simples);
  const despesa = /\b(?:gasto|despesa|compra)\b/.test(simples);
  while (
    folha.tirar(/\b(?:o|a|os|as|meu|minha|esse|essa|este|esta|ultim[oa]s?|gastos?|despesas?|compras?|lancamentos?|receitas?|rendas?|entradas?|registros?|anotacao|anotacoes|que|eu|fiz|anotei|lancei|registrei|de|do|da|no|na|por favor|ai|isso|la)\b/)
  ) {
    // sobra só o nome do que apagar
  }
  tirarMoedaSolta(folha);
  const termo = folha.resto.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
  return {
    tipo: receita && !despesa ? 'receita' : despesa ? 'despesa' : null,
    termo: termo === '' ? null : termo,
    valor: valor?.centavos ?? null,
    data,
  };
}

function pedidoDeCompra(frase: string, ctx: ContextoDoAssistente): PedidoDeCompra | null {
  const folha = new Folha(frase);
  const inicio = /^.*?\b(?:posso|da para|da pra|consigo|devo|vale a pena|cabe|tenho como|rola|seria bom|e se eu)\b(?:\s+(?:comprar|gastar|pagar|parcelar|fazer|levar|pegar|uma compra de|no orcamento|no meu orcamento))*/.exec(folha.simples);
  if (inicio) folha.riscar(0, inicio[0].length);
  const parcelas = tirarParcelas(folha);
  tirarData(folha, ctx.hoje, true);
  const mencao = tirarMencoes(folha, ctx.contas, ctx.cartoes)[0] ?? null;
  const meio = mencao?.meio ?? tirarMeio(folha);
  folha.tirar(/\ba vista\b/);
  const valor = maisForte(acharValores(folha.resto));
  if (!valor) return null;
  folha.riscar(valor.inicio, valor.fim);
  tirarMoedaSolta(folha);
  const descricao = descricaoDoResto(folha) || 'Compra';
  const quantidade = parcelas?.quantidade ?? 1;
  const sugestao = sugerirCategoria(descricao, 'despesa', ctx.categorias, ctx.regras);
  return {
    descricao,
    valor: parcelas?.valorEDeCadaParcela ? valor.centavos * quantidade : valor.centavos,
    parcelas: quantidade,
    cartaoIds: meio === 'conta' || meio === 'dinheiro' ? [] : (mencao?.cartoes ?? []),
    contaIds: meio === 'cartao' ? [] : (mencao?.contas ?? []),
    meio,
    categoriaId: sugestao && sugestao.origem !== 'outros' ? sugestao.categoriaId : null,
  };
}

export type { PropostaDoMotor };
