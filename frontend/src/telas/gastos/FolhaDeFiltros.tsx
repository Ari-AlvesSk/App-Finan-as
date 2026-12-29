import { useState } from 'react';
import { useReferencias } from '../../api/referencias.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Chips, Seletor } from '../../ui/Campos.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Pilha } from '../../ui/Pecas.tsx';
import type { Filtros } from './filtros.ts';

const TIPOS = [
  { valor: '', rotulo: 'Todos' },
  { valor: 'despesa', rotulo: 'Gastos' },
  { valor: 'receita', rotulo: 'Entradas' },
  { valor: 'transferencia', rotulo: 'Transferências' },
  { valor: 'pagamento_fatura', rotulo: 'Pagamentos de fatura' },
  { valor: 'emprestimo', rotulo: 'Empréstimos' },
  { valor: 'ajuste', rotulo: 'Ajustes de saldo' },
];
const SITUACOES = [
  { valor: '', rotulo: 'Todas' },
  { valor: 'pago', rotulo: 'Pago ou recebido' },
  { valor: 'pendente', rotulo: 'Falta pagar ou receber' },
  { valor: 'atrasado', rotulo: 'Atrasado' },
  { valor: 'na_fatura', rotulo: 'Na fatura do cartão' },
];

/** Todos os filtros de uma vez. Só valem quando a pessoa toca em "Ver". */
export function FolhaDeFiltros({ aberta, aoFechar, filtros, aplicar }: { aberta: boolean; aoFechar: () => void; filtros: Filtros; aplicar: (f: Filtros) => void }) {
  const refs = useReferencias();
  const [f, setF] = useState<Filtros>(filtros);
  // Reabriu: parte do que está valendo agora.
  const [estava, setEstava] = useState(aberta);
  if (aberta !== estava) {
    setEstava(aberta);
    if (aberta) setF(filtros);
  }
  const mudar = (m: Filtros) => setF((antes) => ({ ...antes, ...m }));
  const categorias = (tipo: 'despesa' | 'receita') => refs.arvore(tipo).flatMap(({ mae, filhas }) => [{ valor: mae.id, rotulo: mae.nome }, ...filhas.map((x) => ({ valor: x.id, rotulo: `${mae.nome}: ${x.nome}` }))]);
  return (
    <Folha
      aberta={aberta}
      aoFechar={aoFechar}
      titulo="Filtros"
      rodape={
        <>
          <Botao onClick={() => setF({ mes: filtros.mes, busca: filtros.busca })}>Limpar</Botao>
          <Botao
            jeito="principal"
            onClick={() => {
              aplicar({ tipo: f.tipo, situacao: f.situacao, categoriaId: f.categoriaId, contaId: f.contaId, cartaoId: f.cartaoId, revisar: f.revisar });
              aoFechar();
            }}
          >
            Ver
          </Botao>
        </>
      }
    >
      <Pilha folga={5}>
        <Chips rotulo="Tipo" opcoes={TIPOS} valor={f.tipo ?? ''} aoMudar={(tipo) => mudar({ tipo })} />
        <Chips rotulo="Situação" opcoes={SITUACOES} valor={f.situacao ?? ''} aoMudar={(situacao) => mudar({ situacao })} />
        <Seletor
          rotulo="Categoria"
          valor={f.categoriaId ?? ''}
          vazio="Todas"
          opcoes={[{ valor: 'sem', rotulo: 'Sem categoria' }]}
          grupos={[
            { nome: 'Gastos', opcoes: categorias('despesa') },
            { nome: 'Entradas', opcoes: categorias('receita') },
          ]}
          aoMudar={(categoriaId) => mudar({ categoriaId })}
        />
        <Seletor
          rotulo="Conta ou cartão"
          valor={f.cartaoId ? `cartao:${f.cartaoId}` : f.contaId ? `conta:${f.contaId}` : ''}
          vazio="Todos"
          grupos={[
            { nome: 'Contas', opcoes: refs.contas.map((c) => ({ valor: `conta:${c.id}`, rotulo: c.nome })) },
            { nome: 'Cartões', opcoes: refs.cartoes.map((c) => ({ valor: `cartao:${c.id}`, rotulo: c.nome })) },
          ]}
          aoMudar={(v) => {
            const [tipo, id] = (v as string).split(':');
            mudar({ contaId: tipo === 'conta' ? id : undefined, cartaoId: tipo === 'cartao' ? id : undefined });
          }}
        />
      </Pilha>
    </Folha>
  );
}
