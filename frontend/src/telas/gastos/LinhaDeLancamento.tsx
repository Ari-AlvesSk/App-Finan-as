import { ArrowLeftRight, CalendarClock, CreditCard, HandCoins, type LucideIcon, Scale, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { type Referencias, useReferencias } from '../../api/referencias.ts';
import type { Lancamento, OcorrenciaPrevista } from '../../contrato/index.ts';
import { Dinheiro, IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Ladrilho, type TamanhoDoIcone } from '../../ui/Icone.tsx';
import { Etiqueta, Linha } from '../../ui/Pecas.tsx';
import { type Data, dataCurta, diasEntre, quando } from '../../util/datas.ts';
import { comMaiuscula } from '../../util/texto.ts';

const DO_TIPO: Partial<Record<Lancamento['tipo'], LucideIcon>> = { transferencia: ArrowLeftRight, pagamento_fatura: CreditCard, emprestimo: HandCoins, ajuste: Scale };

/** Desenho do lançamento: o da categoria, ou o do tipo quando não é gasto nem entrada. */
export function IconeDoLancamento({ de, tamanho }: { de: Lancamento; tamanho?: TamanhoDoIcone }) {
  const refs = useReferencias();
  const Desenho = DO_TIPO[de.tipo] ?? (de.tipo === 'despesa' && de.sentido === 'entrada' ? Undo2 : undefined);
  if (!Desenho) return <IconeDeCategoria de={refs.categoria(de.categoriaId)} tamanho={tamanho} />;
  return <Ladrilho de={Desenho} />;
}

/** Conta, cartão ou caminho da transferência. */
export function lugarDoLancamento(l: Lancamento, refs: Referencias): string {
  if (l.tipo === 'transferencia') return `${refs.conta(l.contaId)?.nome ?? 'Conta'} para ${refs.conta(l.contaDestinoId)?.nome ?? 'conta'}`;
  return refs.nomeDe(l);
}

/** Entrou: cor de entrada, com "+". Saiu: cor normal. Transferência não é ganho nem gasto. */
export const ValorDoLancamento = ({ de }: { de: Lancamento }) =>
  de.tipo === 'transferencia' ? <Dinheiro valor={de.valor} /> : <Dinheiro valor={de.sentido === 'entrada' ? de.valor : -de.valor} sinal tom={de.sentido === 'entrada' ? 'entrada' : undefined} />;

export function LinhaDeLancamento({ de: l, hoje, comData = false, semLugar = false, aoTocar, inicio, acao }: { de: Lancamento; hoje: Data; /** Mostra o dia (fora da lista por dia). Na fatura, o da compra e não o da parcela. */ comData?: boolean | 'compra'; /** A tela já é de uma conta ou de um cartão só. */ semLugar?: boolean; aoTocar?: () => void; /** Antes do ícone: a caixinha de marcar. */ inicio?: ReactNode; acao?: ReactNode }) {
  const refs = useReferencias();
  const pendente = l.situacao === 'pendente';
  const atrasado = pendente && l.data < hoje;
  const dia = comData === 'compra' && l.parcela ? l.parcela.dataDaCompra : l.data;
  const detalhe = [comData ? (Math.abs(diasEntre(hoje, dia)) <= 1 ? comMaiuscula(quando(dia, hoje)) : dataCurta(dia, hoje)) : null, !semLugar && lugarDoLancamento(l, refs), l.parcela ? `${l.parcela.numero} de ${l.parcela.total}` : null].filter(Boolean).join(' · ');
  return (
    <Linha
      inicio={
        <>
          {inicio}
          <IconeDoLancamento de={l} />
        </>
      }
      titulo={l.descricao}
      detalhe={detalhe}
      fim={<ValorDoLancamento de={l} />}
      fimDetalhe={
        l.revisar ? (
          <Etiqueta tom="atencao">Conferir</Etiqueta>
        ) : atrasado ? (
          <Etiqueta tom="ruim">{l.sentido === 'entrada' ? 'Não chegou' : 'Atrasado'}</Etiqueta>
        ) : pendente ? (
          <Etiqueta>{l.sentido === 'entrada' ? 'A receber' : 'A pagar'}</Etiqueta>
        ) : undefined
      }
      aoTocar={aoTocar}
      acao={acao}
    />
  );
}

/** Conta fixa ou renda que ainda não foi confirmada. */
export function LinhaDaPrevista({ de: p, hoje, comData = false, semLugar = false, aoTocar, inicio }: { de: OcorrenciaPrevista; hoje: Data; comData?: boolean; semLugar?: boolean; aoTocar?: () => void; inicio?: ReactNode }) {
  const refs = useReferencias();
  const lugar = !semLugar && refs.nomeDe(p);
  const vence = p.tipo === 'receita' ? 'Cai' : 'Vence';
  return (
    <Linha
      inicio={
        <>
          {inicio}
          <IconeDeCategoria de={refs.categoria(p.categoriaId)} />
        </>
      }
      titulo={p.descricao}
      detalhe={[comData ? `${vence} ${quando(p.data, hoje)}` : p.assinatura ? 'Assinatura' : p.tipo === 'receita' ? 'Renda' : 'Conta fixa', lugar].filter(Boolean).join(' · ')}
      fim={p.valor === null ? <span className="texto-suave">Sem valor</span> : <Dinheiro valor={p.tipo === 'receita' ? p.valor : -p.valor} sinal tom={p.tipo === 'receita' ? 'entrada' : undefined} />}
      fimDetalhe={p.atrasada ? <Etiqueta tom="ruim">{p.tipo === 'receita' ? 'Não chegou' : 'Atrasada'}</Etiqueta> : <Etiqueta icone={CalendarClock}>Prevista</Etiqueta>}
      aoTocar={aoTocar}
    />
  );
}
