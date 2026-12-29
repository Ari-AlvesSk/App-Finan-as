/** Bancos e carteiras que as pessoas citam pelo nome. Só o nome: o app não usa logotipo de banco. */
export interface Instituicao {
  chave: string;
  nome: string;
  /** Cor de fundo da inicial. O texto por cima é branco (contraste conferido em teste). */
  cor: string;
  /** Jeitos de escrever, sem acento e em minúsculas. */
  apelidos: readonly string[];
  /** Palavra comum em português: só vale como banco quando vem depois de "no", "do", "conta"... */
  ambigua?: boolean;
}

export const INSTITUICOES: readonly Instituicao[] = [
  { chave: 'nubank', nome: 'Nubank', cor: '#820ad1', apelidos: ['nubank', 'nu bank', 'nu', 'roxinho'] },
  { chave: 'inter', nome: 'Inter', cor: '#bb5600', apelidos: ['banco inter', 'inter'] },
  { chave: 'itau', nome: 'Itaú', cor: '#bc5600', apelidos: ['itau', 'itaucard', 'iti'] },
  { chave: 'bradesco', nome: 'Bradesco', cor: '#cc092f', apelidos: ['bradesco', 'bradescard'] },
  { chave: 'santander', nome: 'Santander', cor: '#e80000', apelidos: ['santander'] },
  { chave: 'caixa', nome: 'Caixa', cor: '#005ca9', apelidos: ['caixa economica', 'caixa tem', 'caixa'], ambigua: true },
  { chave: 'bb', nome: 'Banco do Brasil', cor: '#0038a8', apelidos: ['banco do brasil', 'ourocard', 'bb'], ambigua: true },
  { chave: 'c6', nome: 'C6 Bank', cor: '#242424', apelidos: ['c6 bank', 'c6'] },
  { chave: 'picpay', nome: 'PicPay', cor: '#078547', apelidos: ['picpay', 'pic pay'] },
  { chave: 'mercadopago', nome: 'Mercado Pago', cor: '#007bb5', apelidos: ['mercado pago', 'mercadopago'] },
  { chave: 'pagbank', nome: 'PagBank', cor: '#09836f', apelidos: ['pagbank', 'pag bank', 'pagseguro'] },
  { chave: 'neon', nome: 'Neon', cor: '#007db0', apelidos: ['banco neon', 'neon'], ambigua: true },
  { chave: 'next', nome: 'Next', cor: '#00853e', apelidos: ['banco next', 'next'], ambigua: true },
  { chave: 'pan', nome: 'Pan', cor: '#0a4fd6', apelidos: ['banco pan', 'pan'], ambigua: true },
  { chave: 'original', nome: 'Original', cor: '#1d8439', apelidos: ['banco original', 'original'], ambigua: true },
  { chave: 'digio', nome: 'Digio', cor: '#0b2a6b', apelidos: ['digio'] },
  { chave: 'will', nome: 'Will Bank', cor: '#946d00', apelidos: ['will bank', 'will'], ambigua: true },
  { chave: 'sicoob', nome: 'Sicoob', cor: '#00594f', apelidos: ['sicoob'] },
  { chave: 'sicredi', nome: 'Sicredi', cor: '#33820d', apelidos: ['sicredi'] },
  { chave: 'banrisul', nome: 'Banrisul', cor: '#0b63b0', apelidos: ['banrisul'] },
  { chave: 'bnb', nome: 'Banco do Nordeste', cor: '#a6192e', apelidos: ['banco do nordeste', 'bnb'] },
  { chave: 'btg', nome: 'BTG Pactual', cor: '#0b2545', apelidos: ['btg pactual', 'btg'] },
  { chave: 'xp', nome: 'XP', cor: '#1a1a1a', apelidos: ['xp investimentos', 'xp'] },
  { chave: 'rico', nome: 'Rico', cor: '#d1440d', apelidos: ['rico'], ambigua: true },
  { chave: 'safra', nome: 'Safra', cor: '#1b2a52', apelidos: ['banco safra', 'safra'], ambigua: true },
  { chave: 'bmg', nome: 'BMG', cor: '#cb4600', apelidos: ['bmg'] },
  { chave: 'ame', nome: 'Ame', cor: '#d6005a', apelidos: ['ame digital'] },
  { chave: 'recargapay', nome: 'RecargaPay', cor: '#0057ff', apelidos: ['recargapay', 'recarga pay'] },
  { chave: '99pay', nome: '99Pay', cor: '#916f00', apelidos: ['99pay', '99 pay'] },
  { chave: 'riachuelo', nome: 'Midway Riachuelo', cor: '#2b2b2b', apelidos: ['midway'] },
  { chave: 'renner', nome: 'Realize Renner', cor: '#c8102e', apelidos: ['realize', 'cartao renner'] },
  { chave: 'carrefour', nome: 'Carrefour', cor: '#1e5aa8', apelidos: ['cartao carrefour'] },
  { chave: 'americanexpress', nome: 'American Express', cor: '#016fd0', apelidos: ['american express', 'amex'] },
  { chave: 'alelo', nome: 'Alelo', cor: '#00755a', apelidos: ['alelo'] },
  { chave: 'ticket', nome: 'Ticket', cor: '#d50032', apelidos: ['cartao ticket', 'ticket restaurante'] },
  { chave: 'pluxee', nome: 'Pluxee', cor: '#1d2a6d', apelidos: ['pluxee', 'sodexo'] },
  { chave: 'vr', nome: 'VR', cor: '#00863c', apelidos: ['vr', 'cartao vr'] },
  { chave: 'flash', nome: 'Flash', cor: '#d81f84', apelidos: ['cartao flash'] },
  { chave: 'swile', nome: 'Swile', cor: '#6f2dbd', apelidos: ['swile'] },
  { chave: 'caju', nome: 'Caju', cor: '#d43d2a', apelidos: ['cartao caju'] },
];
