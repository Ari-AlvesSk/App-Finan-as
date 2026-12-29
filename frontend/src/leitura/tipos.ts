import type { Data, Mes } from '../util/datas.ts';

/** Leitura de extrato e de fatura, toda no navegador: o arquivo e a senha dele não saem do aparelho. */

export type Formato = 'csv' | 'ofx' | 'xlsx' | 'pdf';
export type Celula = string | number | boolean | Date | null;

/** Uma linha como o banco escreveu. */
export interface LinhaLida {
  data: Data;
  descricao: string;
  /** Centavos. Negativo sai, positivo entra. */
  valor: number;
  /** Código do banco para a transação, quando ele é único. */
  identificador?: string;
}

/** Em qual coluna está cada coisa, contando do zero. */
export interface Colunas {
  data: number;
  /** Mais de uma vira um texto só: "Pix enviado - Maria". */
  descricao: number[];
  valor: number | null;
  /** Bancos que separam o que entrou e o que saiu em duas colunas. */
  entrada: number | null;
  saida: number | null;
  /** "D" ou "C", "Entrada" ou "Saída". */
  sinal: number | null;
  parcela: number | null;
  identificador: number | null;
}

export interface Tabela {
  linhas: Celula[][];
  /** Linha com os nomes das colunas. -1 quando o arquivo não tem. */
  cabecalho: number;
  /** null: o app não descobriu sozinho e a pessoa precisa dizer. */
  colunas: Colunas | null;
}

export interface Leitura {
  formato: Formato;
  linhas: LinhaLida[];
  /** O que parecia um lançamento e não deu para ler. A pessoa vê a lista. */
  puladas: string[];
  /** Chave do banco (`INSTITUICOES`), quando o arquivo diz. */
  banco: string | null;
  /** É fatura de cartão? null quando não dá para saber. */
  cartao: boolean | null;
  /** Mês da fatura, que é o do vencimento. */
  fatura: Mes | null;
  /** Valores escritos fora dos lançamentos. Se um deles é a soma das compras, a leitura está inteira. */
  totais: number[];
  /** CSV e planilha: para a pessoa acertar as colunas. */
  tabela: Tabela | null;
}
