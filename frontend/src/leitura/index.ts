import { type Data, type Mes, mesDe, somarMeses } from '../util/datas.ts';
import { buscarPeca } from '../util/peca.ts';
import { simplificar } from '../util/texto.ts';
import { bancoPeloNumero, bancoPeloTexto } from './banco.ts';
import { entenderPdf } from './extratoEmPdf.ts';
import { lerOfx, pareceOfx } from './ofx.ts';
import { ArquivoRecusado } from './recusas.ts';
import { aplicarColunas, entenderTabela } from './tabela.ts';
import { decodificar, separarCsv } from './texto.ts';
import type { Celula, Colunas, Leitura, LinhaLida, Tabela } from './tipos.ts';
import { anoPerto } from './valores.ts';

export * from './recusas.ts';
export type * from './tipos.ts';

export const EXTENSOES = '.ofx,.qfx,.csv,.tsv,.txt,.xlsx,.xlsm,.xls,.pdf';
const MAIOR_ARQUIVO = 25 * 1024 * 1024;

const comeca = (bytes: Uint8Array, ...sinais: number[]) => sinais.every((s, i) => bytes[i] === s);

/** Lê o arquivo aqui no navegador. O tipo é descoberto pelo conteúdo, não pelo nome. */
export async function lerArquivo(arquivo: File, { hoje, senha }: { hoje: Data; senha?: string | undefined }): Promise<Leitura> {
  if (arquivo.size > MAIOR_ARQUIVO) throw new ArquivoRecusado('Este arquivo passa de 25 MB. Baixe um período menor.');
  if (arquivo.size === 0) throw new ArquivoRecusado('Este arquivo está vazio.');
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const { name: nome } = arquivo;

  if (comeca(bytes, 0x25, 0x50, 0x44, 0x46)) {
    const { abrirPdf } = await buscarPeca(() => import('./pdfNoNavegador.ts'));
    return leituraDoPdf(await abrirPdf(bytes, senha), nome, hoje);
  }
  if (comeca(bytes, 0x50, 0x4b, 3, 4)) {
    const { lerPlanilha } = await buscarPeca(() => import('./planilha.ts'));
    return leituraDaTabela('xlsx', await lerPlanilha(arquivo, hoje), nome, hoje);
  }
  if (comeca(bytes, 0xd0, 0xcf, 0x11, 0xe0)) throw new ArquivoRecusado('Este é um Excel antigo (.xls) ou protegido por senha. Abra no Excel ou no Google Planilhas, salve como .xlsx ou .csv e tente de novo.');
  if (comeca(bytes, 0xff, 0xd8, 0xff) || comeca(bytes, 0x89, 0x50, 0x4e, 0x47) || comeca(bytes, 0x52, 0x49, 0x46, 0x46)) {
    throw new ArquivoRecusado('Isto é uma foto. Aqui eu leio o arquivo do banco: no app dele, procure Exportar extrato e escolha OFX, CSV ou PDF.');
  }
  return leituraDoTexto(decodificar(bytes), nome, hoje);
}

/** OFX, CSV ou a "planilha" que na verdade é uma página da internet. */
export function leituraDoTexto(texto: string, nome: string, hoje: Data): Leitura {
  const jeito = { ano: anoPerto(hoje) };
  if (pareceOfx(texto)) {
    const { linhas, puladas, cartao, codigoDoBanco, nomeDoBanco } = lerOfx(texto, jeito);
    const base = { formato: 'ofx' as const, linhas, puladas, cartao, totais: [], tabela: null };
    return conferir({ ...base, banco: bancoPeloNumero(codigoDoBanco) ?? bancoPeloTexto(`${nomeDoBanco} ${nome}`), fatura: cartao ? faturaPeloNome(nome) : null });
  }
  const celulas: Celula[][] = /<table[\s>]/i.test(texto) ? tabelaDaPagina(texto) : separarCsv(texto);
  if (celulas.length === 0 || texto.includes('\u0000')) throw new ArquivoRecusado('Não reconheci este arquivo. Servem extratos e faturas em OFX, CSV, Excel (.xlsx) e PDF.');
  return leituraDaTabela('csv', entenderTabela(celulas, jeito), nome, hoje);
}

export function leituraDaTabela(formato: 'csv' | 'xlsx', tabela: Tabela, nome: string, hoje: Data): Leitura {
  const antes = tabela.linhas
    .slice(0, Math.max(0, tabela.cabecalho) + 1)
    .flat()
    .filter((c) => typeof c === 'string')
    .join(' ');
  const assinatura = simplificar((tabela.linhas[tabela.cabecalho] ?? []).join('|'));
  const conhecido = ASSINATURAS.find((a) => a.colunas.test(assinatura) || a.nome?.test(nome));
  const cartao = conhecido?.cartao ?? (/fatura|cartao/i.test(simplificar(`${nome} ${antes}`)) ? true : /extrato|conta corrente|saldo/.test(simplificar(`${nome} ${antes}`)) ? false : null);
  const { linhas, puladas } = tabela.colunas ? aplicarColunas(tabela, tabela.colunas, { ano: anoPerto(hoje) }) : { linhas: [], puladas: [] };
  const leitura: Leitura = { formato, linhas, puladas, banco: conhecido?.banco ?? bancoPeloTexto(`${nome} ${antes}`), cartao, fatura: cartao ? faturaPeloNome(nome) : null, totais: [], tabela };
  // Sem saber as colunas, quem diz é a pessoa.
  return tabela.colunas && linhas.length > 0 ? leitura : { ...leitura, linhas: [] };
}

/** Lê de novo a mesma tabela com as colunas que a pessoa escolheu. */
export function trocarColunas(leitura: Leitura, colunas: Colunas, hoje: Data): Leitura {
  if (!leitura.tabela) return leitura;
  return { ...leitura, ...aplicarColunas(leitura.tabela, colunas, { ano: anoPerto(hoje) }), tabela: { ...leitura.tabela, colunas } };
}

/** Arquivos que dá para reconhecer só pelo nome das colunas. */
const ASSINATURAS: readonly { banco: string; cartao: boolean; colunas: RegExp; nome?: RegExp }[] = [
  { banco: 'nubank', cartao: true, colunas: /^date\|(?:category\|)?title\|amount$/, nome: /^nubank[-_ ]\d{4}/i },
  { banco: 'nubank', cartao: false, colunas: /^data\|valor\|identificador\|descricao$/, nome: /^nu_\d+_/i },
  { banco: 'inter', cartao: true, colunas: /^data\|lancamento\|categoria\|tipo\|valor$/, nome: /^fatura-inter/i },
  { banco: 'inter', cartao: false, colunas: /^data lancamento\|(?:historico\|)?descricao\|valor\|saldo$/ },
  { banco: 'c6', cartao: true, colunas: /nome no cartao\|final do cartao/ },
  { banco: 'c6', cartao: false, colunas: /data contabil\|titulo\|descricao\|entrada/ },
  { banco: 'caixa', cartao: false, colunas: /^conta\|data_mov\|nr_doc/ },
  { banco: 'mercadopago', cartao: false, colunas: /^release_date\|transaction_type/ },
  { banco: 'bb', cartao: false, colunas: /dependencia origem|data do balancete/ },
];

/** "Nubank_2026-12-05.csv", "fatura-inter-2026-12.csv": o mês escrito no nome é o do vencimento. */
export function faturaPeloNome(nome: string): Mes | null {
  const m = /(20\d{2})([-_.]?)(0[1-9]|1[0-2])(?:\2(?:0[1-9]|[12]\d|3[01]))?(?!\d)/.exec(nome);
  return m ? `${m[1]}-${m[3]}` : null;
}

export function leituraDoPdf(paginas: Parameters<typeof entenderPdf>[0], nome: string, hoje: Data): Leitura {
  const topo = paginas[0]?.linhas.slice(0, 14).map((l) => l.map((p) => p.texto).join(' ')) ?? [];
  if (!paginas.some((p) => p.linhas.length > 0)) throw new ArquivoRecusado('Este PDF é uma foto: não tem texto para ler. No app do banco, baixe o extrato em OFX ou CSV, ou o PDF original em vez de uma cópia escaneada.');
  const { linhas, cartao, fatura, totais } = entenderPdf(paginas, hoje);
  if (linhas.length === 0) throw new ArquivoRecusado('Abri o PDF, mas não achei lançamentos com data e valor. Se o banco oferecer OFX ou CSV, tente por ele.');
  return conferir({ formato: 'pdf', linhas, puladas: [], banco: bancoPeloTexto(`${nome} ${topo.join(' ')}`), cartao, fatura: cartao ? (fatura ?? faturaPeloNome(nome)) : null, totais, tabela: null });
}

function conferir(l: Leitura): Leitura {
  if (l.linhas.length === 0) throw new ArquivoRecusado('Abri o arquivo, mas não achei nenhum lançamento nele.');
  return l;
}

function tabelaDaPagina(texto: string): string[][] {
  const pagina = new DOMParser().parseFromString(texto, 'text/html');
  return [...pagina.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim())).filter((l) => l.some(Boolean));
}

/**
 * Na fatura muitos bancos escrevem a compra com valor positivo. Como quase tudo numa fatura é compra,
 * o sinal da maioria é o das compras.
 */
export function comprasNegativas(linhas: readonly LinhaLida[]): LinhaLida[] {
  const positivas = linhas.filter((l) => l.valor > 0).length;
  return positivas * 2 > linhas.length ? inverter(linhas) : [...linhas];
}
export const inverter = (linhas: readonly LinhaLida[]): LinhaLida[] => linhas.map((l) => ({ ...l, valor: -l.valor }));

/** Faturas para escolher, da mais antiga para a mais nova, com a sugerida no meio. */
export const faturasPerto = (ref: Mes): Mes[] => [-2, -1, 0, 1].map((n) => somarMeses(ref, n));
export const mesMaisNovo = (linhas: readonly LinhaLida[]): Mes => mesDe(linhas.map((l) => l.data).sort().at(-1) ?? '1970-01-01');
