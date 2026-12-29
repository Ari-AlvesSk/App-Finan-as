import lerXlsx from 'read-excel-file/universal-single-thread';
import type { Data } from '../util/datas.ts';
import { ArquivoRecusado } from './recusas.ts';
import { entenderTabela } from './tabela.ts';
import type { Celula, Tabela } from './tipos.ts';
import { anoPerto } from './valores.ts';

/** Planilha .xlsx. Com várias abas, fica a primeira em que dá para achar data e valor. */
export async function lerPlanilha(arquivo: Blob, hoje: Data): Promise<Tabela> {
  let abas: { data: unknown[][] }[];
  try {
    abas = await lerXlsx(await arquivo.arrayBuffer());
  } catch {
    throw new ArquivoRecusado('Não consegui abrir esta planilha. Se for um arquivo compactado (.zip), abra e escolha o arquivo que está dentro.');
  }
  const jeito = { ano: anoPerto(hoje) };
  const tabelas = abas.map((a) => entenderTabela(a.data.map((l) => l.map(celula)).filter((l) => l.some((c) => c !== null && c !== '')), jeito));
  const maior = tabelas.toSorted((a, b) => b.linhas.length - a.linhas.length)[0];
  const melhor = tabelas.find((t) => t.colunas !== null) ?? maior;
  if (!melhor || melhor.linhas.length === 0) throw new ArquivoRecusado('Esta planilha está vazia.');
  return melhor;
}

const celula = (c: unknown): Celula => (typeof c === 'string' || typeof c === 'number' || typeof c === 'boolean' || c instanceof Date ? c : null);
