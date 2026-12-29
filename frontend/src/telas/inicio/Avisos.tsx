import { BadgeAlert, CalendarClock, CircleCheck, CreditCard, Gauge, HandCoins, type LucideIcon, SearchCheck, TriangleAlert, Wallet } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import type { Aviso, OcorrenciaPrevista } from '../../contrato/index.ts';
import { avisarErro } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Icone, Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Linha, Lista } from '../../ui/Pecas.tsx';
import { semQuebrar } from '../../util/texto.ts';
import { FolhaDaPrevista } from '../gastos/FolhaDaPrevista.tsx';

const DESENHOS: Record<Aviso['tipo'], LucideIcon> = {
  conta_atrasada: BadgeAlert,
  conta_vencendo: CalendarClock,
  conta_sem_valor: CalendarClock,
  fatura_atrasada: CreditCard,
  fatura_vencendo: CreditCard,
  renda_a_confirmar: Wallet,
  revisar: SearchCheck,
  limite_atencao: Gauge,
  limite_estourado: Gauge,
  emprestimo_vencendo: HandCoins,
  saldo_negativo: TriangleAlert,
};

const TONS = { info: 'neutro', atencao: 'atencao', urgente: 'ruim' } as const;

/** Para onde o aviso leva. null: só informa. */
function destino(a: Aviso): string | null {
  switch (a.origem.tipo) {
    case 'revisar':
      return '/gastos?revisar=sim&mes=todos';
    case 'lancamento':
      return a.data ? `/gastos?mes=${a.data.slice(0, 7)}&situacao=pendente` : '/gastos';
    case 'fatura':
      return a.origem.id ? `/cartoes/${a.origem.id}${a.origem.detalhe ? `/${a.origem.detalhe}` : ''}` : '/cartoes';
    case 'emprestimo':
      return a.origem.id ? `/emprestimos/${a.origem.id}` : '/emprestimos';
    case 'conta':
      return a.origem.id ? `/contas/${a.origem.id}` : '/contas';
    case 'limite':
      return '/planejamento';
    default:
      return null;
  }
}

/** O que merece atenção agora: contas chegando, atrasos, rendas a confirmar. */
export function FiqueDeOlho({ avisos }: { avisos: Aviso[] }) {
  const [todos, setTodos] = useState(false);
  const [prevista, setPrevista] = useState<{ de: OcorrenciaPrevista; passo: 'ver' | 'confirmar' } | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const ir = useNavigate();
  const mostrados = todos ? avisos : avisos.slice(0, 4);

  /** Conta fixa: busca como ela está agora e abre as opções. */
  const abrirConta = async (a: Aviso, passo: 'ver' | 'confirmar' = 'ver') => {
    if (!a.origem.id) return;
    setAbrindo(a.id);
    try {
      const { emAberto } = await pedir('verRecorrencia', { parametros: { id: a.origem.id } });
      const p = emAberto.find((x) => x.ocorrencia === a.origem.detalhe) ?? emAberto[0];
      if (p) setPrevista({ de: p, passo });
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setAbrindo(null);
    }
  };
  const tocar = (a: Aviso) => {
    if (a.origem.tipo === 'recorrencia') return () => void abrirConta(a);
    const para = destino(a);
    return para ? () => void ir(para) : undefined;
  };
  return (
    <Cartao titulo="Fique de olho" justo id="avisos">
      {avisos.length === 0 ? (
        <p className="tudo-certo">
          <Icone de={CircleCheck} />
          Nada vencendo nos próximos dias.
        </p>
      ) : (
        <Lista>
          {mostrados.map((a) => (
            <Linha
              key={a.id}
              className={abrindo === a.id ? 'linha-inteira linha-apagada' : 'linha-inteira'}
              inicio={<Ladrilho de={DESENHOS[a.tipo]} tom={TONS[a.nivel]} />}
              titulo={semQuebrar(a.titulo)}
              detalhe={semQuebrar(a.texto)}
              aoTocar={tocar(a)}
              seta={a.origem.tipo !== 'recorrencia' && destino(a) !== null}
              acao={
                a.origem.tipo === 'recorrencia' && (
                  <Botao pequeno onClick={() => void abrirConta(a, 'confirmar')} ocupado={abrindo === a.id}>
                    {a.tipo === 'renda_a_confirmar' ? 'Recebi' : a.tipo === 'conta_sem_valor' ? 'Pôr valor' : 'Paguei'}
                  </Botao>
                )
              }
            />
          ))}
        </Lista>
      )}
      {avisos.length > 4 && (
        <Botao jeito="discreto" pequeno largo onClick={() => setTodos(!todos)} aria-expanded={todos}>
          {todos ? 'Mostrar menos' : `Ver mais ${avisos.length - 4}`}
        </Botao>
      )}
      {prevista && <FolhaDaPrevista key={`${prevista.de.recorrenciaId}${prevista.de.ocorrencia}`} de={prevista.de} comecar={prevista.passo} aoFechar={() => setPrevista(null)} />}
    </Cartao>
  );
}
