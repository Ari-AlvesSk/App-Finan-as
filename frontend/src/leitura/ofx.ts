import { semCodigoRepetido, EH_SALDO, juntar, resumir } from './tabela.ts';
import { simplificar } from '../util/texto.ts';
import type { LinhaLida } from './tipos.ts';
import { type JeitoDaData, acharData, arrumar, lerValor } from './valores.ts';

const LETRAS: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const semCodigo = (t: string): string => t.replace(/&(#\d+|[a-z]+);/gi, (tudo, c: string) => (c.startsWith('#') ? String.fromCodePoint(Number(c.slice(1))) : (LETRAS[c.toLowerCase()] ?? tudo)));

/** Valor de uma marca. No OFX antigo ela não fecha: vai até a próxima marca ou o fim da linha. */
const marca = (bloco: string, nome: string): string => arrumar(semCodigo(new RegExp(`<${nome}>([^<\\r\\n]*)`, 'i').exec(bloco)?.[1] ?? ''));

export const pareceOfx = (texto: string): boolean => /OFXHEADER|<OFX>/i.test(texto.slice(0, 3000));

/** Extrato no formato OFX (o "Money"), que quase todo banco oferece. */
export function lerOfx(texto: string, jeito: JeitoDaData): { linhas: LinhaLida[]; puladas: string[]; cartao: boolean; codigoDoBanco: string; nomeDoBanco: string } {
  const linhas: LinhaLida[] = [];
  const puladas: string[] = [];
  const codigos = new Map<string, number>();
  for (const bloco of texto.split(/<STMTTRN>/i).slice(1)) {
    const uma = bloco.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0] ?? '';
    const data = acharData(marca(uma, 'DTPOSTED').slice(0, 8), jeito)?.data ?? null;
    const valor = lerValor(marca(uma, 'TRNAMT'));
    const descricao = juntar([marca(uma, 'NAME'), marca(uma, 'MEMO')]);
    if (valor === 0 || EH_SALDO.test(simplificar(descricao))) continue;
    if (data === null || valor === null) {
      puladas.push(resumir(data, descricao, valor));
      continue;
    }
    const codigo = marca(uma, 'FITID').slice(0, 120);
    if (codigo) codigos.set(codigo, (codigos.get(codigo) ?? 0) + 1);
    linhas.push({ data, descricao: (descricao || 'Sem descrição').slice(0, 200), valor, ...(codigo ? { identificador: codigo } : {}) });
  }
  return { linhas: semCodigoRepetido(linhas, codigos), puladas, cartao: /<CCSTMTRS>/i.test(texto), codigoDoBanco: marca(texto, 'BANKID') || marca(texto, 'FID'), nomeDoBanco: marca(texto, 'ORG') };
}
