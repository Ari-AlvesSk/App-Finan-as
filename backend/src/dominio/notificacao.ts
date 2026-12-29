import { type Data, dataValida, diasEntre, montarData, partesDaData } from './datas.ts';
import { lerDinheiro } from './dinheiro.ts';
import { simplificar } from './texto.ts';

/** Lê o texto da notificação que o banco manda quando a pessoa compra, paga ou recebe. */

export interface MovimentoLido {
  tipo: 'gasto' | 'entrada' | 'estorno';
  valor: number;
  /** Como o banco escreveu. nulo quando a notificação não diz o lugar. */
  lugar: string | null;
  final: string | null;
  forma: 'cartao' | 'conta' | null;
  parcelas: number | null;
  data: Data | null;
}
export type Notificacao = { tipo: 'ignorar'; motivo: string } | MovimentoLido;

const VALOR = /R\$\s*(\d[\d.,]*\d|\d)|(?<![\d.,/:])(\d{1,3}(?:\.\d{3})*,\d{2})(?!\d)/gi;
/** Valores que não são o da compra. */
const NAO_E_A_COMPRA = /(?:limite|saldo|disponivel|total da fatura|fatura (?:de|no valor de)|parcelas? de|\d\s*x (?:de )?)\s*:?\s*(?:de |e |atual |e de )?$/;

const FIM_DO_LUGAR =
  /\s*(?:[,;|\n]|\.(?:\s|$)|\s[-–•]\s|\s(?:para o|no|na|com o|com|pelo|usando o?)\s+(?:seu |sua )?(?:cart[aã]o|conta|final|cr[eé]dito|d[eé]bito|pix)\b|\s(?:[àa]s|dia|em)\s+\d|\s(?:foi|est[aá]|aprovad[ao]|realizad[ao]|efetuad[ao]|autorizad[ao])\b|\sfinal\s+\d|\s?R\$).*$/is;

function limparLugar(texto: string): string | null {
  const nome = texto
    .replace(FIM_DO_LUGAR, '')
    .replace(/^[\s"'“”:.*-]+|[\s"'“”:.,;-]+$/g, '')
    .trim();
  return /\p{L}/u.test(nome) && nome.length >= 2 ? nome.slice(0, 80) : null;
}

/** Procura "em LOJA", "para FULANO", "de FULANO" depois das palavras-chave. */
function acharLugar(texto: string, tipo: MovimentoLido['tipo'], pix: boolean): string | null {
  const depoisDe = (padrao: RegExp): string | null => {
    for (const m of texto.matchAll(padrao)) {
      const resto = texto.slice(m.index + m[0].length);
      if (/^\s*(?:\d|R\$|seu\b|sua\b|sucesso|anexo|uma?\s)/i.test(resto)) continue;
      const nome = limparLugar(resto);
      if (nome) return nome;
    }
    return null;
  };
  if (pix || tipo === 'entrada') {
    const nome = tipo === 'entrada' ? depoisDe(/\bde\s+/gi) : depoisDe(/\b(?:para|pra|a)\s+/gi);
    if (nome) return nome;
  }
  return depoisDe(/\b(?:estabelecimento|loja|local)\s*:\s*/gi) ?? depoisDe(/\bem\s+/gi) ?? depoisDe(/\b(?:no|na)\s+(?=\p{Lu}{2})/gu);
}

export function lerNotificacao(original: string, hoje: Data): Notificacao {
  const texto = original.replace(/[\u00a0\u202f]/g, ' ').trim();
  const simples = simplificar(texto);
  const estorno = /\b(?:estorn|reembols|devolvid|devolucao)/.test(simples);
  if (!estorno && /\b(?:negad|recusad|nao (?:foi )?(?:autorizad|aprovad)|cancelad|tentativa|suspeit)/.test(simples)) {
    return { tipo: 'ignorar', motivo: 'Essa compra não foi aprovada, então não anotei.' };
  }
  const entrada = /\b(?:voce recebeu|recebeu (?:um|uma|r\$)|(?:pix|transferencia|ted|deposito|valor|pagamento|salario) recebid[oa]|caiu na (?:sua )?conta|entrou na (?:sua )?conta)\b/.test(simples);
  const compra = /\b(?:compra|gasto|pagou|pago|debito|voce (?:enviou|transferiu|fez)|pix (?:enviado|realizado|efetuado|feito)|transferencia (?:enviada|realizada|efetuada)|pagamento (?:de|no|realizado|efetuado|aprovado|com)|saque)\b/.test(simples);
  const daFatura = /\bfatura\b.{0,40}\b(?:fech|venc|dispon|chegou|abert|valor|parcel)|\b(?:pagamento|recebemos)\b.{0,30}\bfatura\b|recebemos (?:o )?seu pagamento/.test(simples);
  if (daFatura && !/\bcompra\b/.test(simples)) return { tipo: 'ignorar', motivo: 'Isso é sobre a fatura. As compras dela já contam sozinhas.' };

  const valores = [...texto.matchAll(VALOR)]
    .map((m) => ({ centavos: lerDinheiro(m[1] ?? m[2] ?? ''), antes: simplificar(texto.slice(Math.max(0, m.index - 30), m.index)), em: m.index }))
    .filter((v): v is { centavos: number; antes: string; em: number } => v.centavos !== null && v.centavos > 0 && !NAO_E_A_COMPRA.test(v.antes));
  const [valor] = valores;
  if (!valor) return { tipo: 'ignorar', motivo: 'Não achei um valor nesse texto.' };
  const daCarteira = /\bcom\b.{0,40}(?:•|\*|final|cartao|visa|master)/.test(simples) || /•{2,}\s*\d{4}/.test(texto);
  if (!compra && !entrada && !estorno && !daCarteira) return { tipo: 'ignorar', motivo: 'Esse texto não parece uma compra.' };

  const tipo: MovimentoLido['tipo'] = estorno ? 'estorno' : entrada ? 'entrada' : 'gasto';
  const pix = /\b(?:pix|transferencia|ted)\b/.test(simples);
  let lugar = acharLugar(texto, tipo, pix);
  // Carteira do Google: "PADARIA DO ZE R$ 12,00 com Visa •••• 1234".
  if (lugar === null && !compra && !entrada) lugar = limparLugar(texto.slice(0, valor.em));
  const final = /(?:final|terminad[oa] em|•{2,}|\*{2,}|x{4})\s*:?\s*(\d{4})\b/.exec(simples)?.[1] ?? null;
  const vezes = /\b(?:em |parcelad[ao] em )?(\d{1,2})\s*(?:x\b|vezes|parcelas)/.exec(simples)?.[1];
  const parcelas = vezes ? Number(vezes) : null;
  return {
    tipo,
    valor: valor.centavos,
    lugar,
    final,
    forma: pix || /\b(?:debito|saque|boleto|conta corrente)\b/.test(simples) ? 'conta' : /\b(?:cartao|credito)\b/.test(simples) || final !== null ? 'cartao' : null,
    parcelas: parcelas !== null && parcelas >= 2 ? parcelas : null,
    data: acharData(simples, hoje),
  };
}

/** Só aceita data de poucos dias atrás: qualquer outra é de outra coisa. */
function acharData(simples: string, hoje: Data): Data | null {
  for (const m of simples.matchAll(/(?<!\d)(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?(?!\d)/g)) {
    const { ano } = partesDaData(hoje);
    for (const a of m[3] ? [m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])] : [ano, ano - 1]) {
      const data = montarData(a, Number(m[2]), Number(m[1]));
      if (dataValida(data) && data <= hoje && diasEntre(data, hoje) <= 10) return data;
    }
  }
  return null;
}

/** Lê a data que o celular manda: "2026-12-28T10:15:00-03:00", "28/12/2026" ou "28/12/2026 10:15". */
export function lerDataDaCaptura(texto: string | undefined, hoje: Data): Data | null {
  if (!texto) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(texto.trim());
  if (iso) {
    const data = `${iso[1]}-${iso[2]}-${iso[3]}`;
    return dataValida(data) && data <= hoje && diasEntre(data, hoje) <= 60 ? data : null;
  }
  return acharData(simplificar(texto), hoje);
}
