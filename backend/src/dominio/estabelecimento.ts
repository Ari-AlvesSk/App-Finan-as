import { semAcento } from './texto.ts';

/**
 * Deixa o nome do lugar sempre do mesmo jeito, para o app reconhecer o mesmo estabelecimento
 * mesmo quando o banco escreve diferente:
 *
 *   "PAG*PadariaDoZe 1234 SAO PAULO BR"  vira "PADARIADOZE"
 *   "IFD*Restaurante Bom Prato"          vira "RESTAURANTE BOM PRATO"
 */

/** Intermediários de pagamento que aparecem antes do nome, com asterisco. */
const INTERMEDIARIOS =
  /^(?:PAG|PAGSEGURO|PAGBANK|PG|MP|MERCADOPAGO|MERCADO PAGO|MERCPAGO|IFD|IFOOD|PICPAY|PIC PAY|PP|PAYPAL|EBN|EBANX|EBW|DL|DLOCAL|DM|HTM|HOTMART|SUMUP|SUM UP|STONE|TON|CIELO|GETNET|REDE|INFINITEPAY|INFINITE PAY|IP|ZP|ZOOP|ASAAS|ASA|VINDI|IUGU|PAGARME|PAGAR ME|SP|EC|JIM|JIM COM|CLOUDWALK|CW|APPMAX|YAPAY|WIX|SHOPIFY|STRIPE|ADYEN|GPAY|GOOGLE PAY|APPLE PAY|NUPAY|NU PAY|PAGALEVE|KOIN|LINK|SAFRAPAY|ABACATEPAY)\s*\*\s*/;

/** Frases que o banco coloca antes do nome de quem recebeu. */
const FRASES_DO_BANCO = [
  /^COMPRA (?:NO|COM|DE|EM) (?:CARTAO DE )?(?:DEBITO|CREDITO)(?: VIA NUPAY)?\b/,
  /^COMPRA (?:CARTAO|INTERNACIONAL|NACIONAL|ONLINE|APROVADA)(?: DEB(?:ITO)?| CRED(?:ITO)?)?(?: (?:MC|VS|VISA|MASTER|ELO))?\b/,
  /^TRANSFERENCIA (?:ENVIADA|RECEBIDA|EFETUADA)(?: PELO| VIA| POR)? ?(?:PIX)?\b/,
  /^(?:TRANSF|TED|DOC)(?: (?:ENVIADA|RECEBIDA|ENVIADO|RECEBIDO))?\b(?=\s*[-:])/,
  /^PIX (?:ENVIADO|RECEBIDO|ENVIADA|RECEBIDA|TRANSF|QRS|QR CODE|QRCODE|COPIA E COLA|AGENDADO)(?: (?:INTERNO|PARA|DE))?\b/,
  /^PAGAMENTO (?:DE )?(?:BOLETO|TITULO|CONTA|CONVENIO|EFETUADO|QR CODE)(?: EFETUADO)?\b/,
  /^PAGTO (?:DE )?(?:BOLETO|TITULO|CONTA|ELETRON)\b/,
  /^(?:DEB|DEBITO)(?: AUTOM(?:ATICO)?|\.? AUT\.?)\b/,
  /^(?:BOLETO|CONVENIO) (?:PAGO|EFETUADO)\b/,
  /^ESTORNO (?:DE |DA )?(?:COMPRA|PAGAMENTO)?\b/,
];

const PAIS = /\s+(?:BR|BRA|BRASIL|BRAZIL)$/;
const ESTADO =
  /\s+(?:AC|AL|AM|AP|BA|CE|DF|ES|GO|MA|MG|MS|MT|PA|PB|PE|PI|PR|RJ|RN|RO|RR|RS|SC|SE|SP|TO)$/;

/** Cidades com nome que não se confunde com nome de loja: saem sempre do fim. */
const CIDADES_CLARAS = [
  'SAO PAULO',
  'RIO DE JANEIRO',
  'BELO HORIZONTE',
  'PORTO ALEGRE',
  'SAO BERNARDO DO CAMPO',
  'SAO BERNARDO',
  'SAO CAETANO DO SUL',
  'SANTO ANDRE',
  'SAO JOSE DOS CAMPOS',
  'SAO JOSE DO RIO PRETO',
  'RIBEIRAO PRETO',
  'JUIZ DE FORA',
  'DUQUE DE CAXIAS',
  'NOVA IGUACU',
  'CAMPO GRANDE',
  'JOAO PESSOA',
  'PORTO VELHO',
  'RIO BRANCO',
  'BOA VISTA',
  'FEIRA DE SANTANA',
  'CAXIAS DO SUL',
  'FOZ DO IGUACU',
  'VILA VELHA',
  'MOGI DAS CRUZES',
  'SAO GONCALO',
  'SAO LUIS',
  'PRAIA GRANDE',
  'PONTA GROSSA',
];

/** Cidades que também são nome de gente ou de loja: só saem quando o texto traz estado ou país. */
const CIDADES_COM_ESTADO = [
  'BRASILIA',
  'SALVADOR',
  'FORTALEZA',
  'CURITIBA',
  'RECIFE',
  'GOIANIA',
  'BELEM',
  'MANAUS',
  'VITORIA',
  'NATAL',
  'MACEIO',
  'ARACAJU',
  'CUIABA',
  'TERESINA',
  'FLORIANOPOLIS',
  'PALMAS',
  'MACAPA',
  'CAMPINAS',
  'GUARULHOS',
  'OSASCO',
  'BARUERI',
  'SANTOS',
  'SOROCABA',
  'UBERLANDIA',
  'CONTAGEM',
  'LONDRINA',
  'MARINGA',
  'JOINVILLE',
  'BLUMENAU',
  'NITEROI',
  'PIRACICABA',
  'BAURU',
  'JUNDIAI',
  'DIADEMA',
  'MAUA',
  'CARAPICUIBA',
  'BETIM',
  'SERRA',
  'CARIACICA',
  'OLINDA',
  'CASCAVEL',
  'PELOTAS',
  'CANOAS',
  'ANAPOLIS',
  'APARECIDA DE GOIANIA',
  'JABOATAO',
  'CAUCAIA',
  'FRANCA',
  'LIMEIRA',
  'TAUBATE',
  'SUZANO',
];

const EMPRESA = /\s+(?:LTDA|EIRELI|EPP|ME|MEI|S A|SA|CIA|COMERCIO|COM)$/;

/** Marcas em que o número faz parte do nome. */
const MARCAS_COM_NUMERO: readonly (readonly [RegExp, string])[] = [
  [/^99\s*(?:FOOD|COMIDA)\b/, '99 FOOD'],
  [/^99(?:\s*(?:APP|POP|TAXI|TAXIS|TECNOLOGIA|RIDE|RIDES|MOTO|PLUS|TOP))?(?=$|[\s*])/, '99'],
  [/^123\s*MILHAS\b/, '123 MILHAS'],
];

export function normalizarEstabelecimento(original: string): string {
  let t = semAcento(original).toUpperCase().replace(/[\u00a0\t\r\n]+/g, ' ').trim();
  for (const frase of FRASES_DO_BANCO) {
    if (!frase.test(t)) continue;
    const resto = t.replace(frase, '').replace(/^[\s:\-–|]+/, '');
    // "Transferência enviada pelo Pix - FULANO - •••.123 - BANCO": fica só o nome.
    if (resto !== '') t = resto.split(/\s+[-–|]\s+/)[0] ?? resto;
    break;
  }
  // Pode haver mais de um intermediário: "PAG*IFD*LOJA".
  for (let i = 0; i < 3 && INTERMEDIARIOS.test(t); i++) t = t.replace(INTERMEDIARIOS, '');
  for (const [marca, nome] of MARCAS_COM_NUMERO) if (marca.test(t)) return nome;

  t = t
    .replace(/\b24\s*(?:H|HS|HORAS)\b/g, ' ')
    .replace(/\b(?:PARCELA|PARC|PARCEL)\b\.?\s*\d*\s*(?:\/|DE)?\s*\d*/g, ' ')
    .replace(/\d+/g, ' ')
    .replace(/[^A-Z& ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  t = tirarLugar(t);
  for (let i = 0; i < 2 && EMPRESA.test(t); i++) t = t.replace(EMPRESA, '');
  t = t.trim();
  if (t === '') t = semAcento(original).toUpperCase().replace(/\s+/g, ' ').trim();
  return t.slice(0, 80).trim();
}

function tirarLugar(texto: string): string {
  let t = texto;
  const semPais = t.replace(PAIS, '');
  let temLugar = semPais !== t;
  t = semPais;
  const semEstado = t.replace(ESTADO, '');
  if (semEstado !== t && semEstado.includes(' ')) {
    temLugar = true;
    t = semEstado;
  }
  const cidades = temLugar ? [...CIDADES_CLARAS, ...CIDADES_COM_ESTADO] : CIDADES_CLARAS;
  for (const cidade of cidades) {
    if (t.endsWith(` ${cidade}`)) return t.slice(0, -cidade.length - 1).trim();
  }
  return t;
}
