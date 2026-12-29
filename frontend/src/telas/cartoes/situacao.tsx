import type { CartaoDaLista } from '../../api/referencias.ts';
import type { ResumoDaFatura } from '../../contrato/index.ts';
import { Etiqueta, type Tom } from '../../ui/Pecas.tsx';
import { type Data, dataCurta, diasEntre, quando } from '../../util/datas.ts';

const NOMES: Record<ResumoDaFatura['situacao'], { nome: string; tom: Tom }> = {
  aberta: { nome: 'Aberta', tom: 'info' },
  fechada: { nome: 'Fechada', tom: 'atencao' },
  parcial: { nome: 'Paga em parte', tom: 'atencao' },
  vencida: { nome: 'Vencida', tom: 'ruim' },
  paga: { nome: 'Paga', tom: 'bom' },
};

export function EtiquetaDaFatura({ de: f }: { de: ResumoDaFatura }) {
  const { nome, tom } = NOMES[f.situacao];
  return <Etiqueta tom={f.atrasada ? 'ruim' : tom}>{f.atrasada && f.situacao === 'parcial' ? 'Falta uma parte' : nome}</Etiqueta>;
}

/** "Fecha em 20/01 e vence em 27/01", "Venceu há 2 dias". */
export function datasDaFatura(f: ResumoDaFatura, hoje: Data): string {
  if (f.situacao === 'paga') return `Venceu em ${dataCurta(f.vencimento, hoje)}`;
  if (f.atrasada) return `Venceu ${quando(f.vencimento, hoje)}`;
  if (f.fechamento > hoje) return `Fecha ${quando(f.fechamento, hoje)} e vence ${diasEntre(hoje, f.vencimento) <= 6 ? quando(f.vencimento, hoje) : `em ${dataCurta(f.vencimento, hoje)}`}`;
  return `Vence ${quando(f.vencimento, hoje)}`;
}

/** A fatura que pede atenção: a que fechou e não foi paga ou, sem nenhuma, a que recebe compras hoje. */
export const faturaDeAgora = (c: CartaoDaLista): ResumoDaFatura | null => c.emAberto[0] ?? c.faturaAtual;
