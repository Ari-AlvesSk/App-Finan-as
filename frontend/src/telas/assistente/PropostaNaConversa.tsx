import { Check, Undo2, X } from 'lucide-react';
import { useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { mensagemDoErro } from '../../api/erros.ts';
import type { DadosDaProposta, Proposta } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoLink } from '../../ui/Botao.tsx';
import { Etiqueta, Fila, Recado } from '../../ui/Pecas.tsx';
import { mesDe } from '../../util/datas.ts';
import { CartaoDaProposta } from '../anotar/CartaoDaProposta.tsx';
import { EditarProposta } from './EditarProposta.tsx';
import { resolver } from './conversa.ts';

/** Onde ver o que foi salvo. */
function ondeFicou(d: DadosDaProposta, id: string | null): string {
  switch (d.tipo) {
    case 'lancamento':
      return `/gastos?mes=${mesDe(d.data)}`;
    case 'transferencia':
      return d.deContaId ? `/contas/${d.deContaId}` : '/contas';
    case 'recorrencia':
      return id ? `/contas-fixas/${id}` : '/contas-fixas';
    case 'pagamento_fatura':
      return d.cartaoId ? `/cartoes/${d.cartaoId}` : '/cartoes';
    case 'reserva':
      return d.reservaId ? `/reservas/${d.reservaId}` : '/reservas';
    case 'emprestimo':
      return id ? `/emprestimos/${id}` : '/emprestimos';
    case 'pagamento_emprestimo':
      return `/emprestimos/${d.emprestimoId}`;
    case 'apagar':
      return '/gastos';
  }
}

/** Cartão com o que o assistente quer salvar. Só vai para o banco depois do sim. */
export function PropostaNaConversa({ proposta, jaPerguntou }: { proposta: Proposta; jaPerguntou: boolean }) {
  const [dados, setDados] = useState(proposta.dados);
  const [respondida, setRespondida] = useState(false);
  const [ocupado, setOcupado] = useState<'confirmar' | 'descartar' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const pendente = proposta.pendencia !== null && !respondida;
  const apagar = proposta.dados.tipo === 'apagar';

  const responder = async (resposta: 'confirmar' | 'descartar') => {
    if (ocupado) return;
    setOcupado(resposta);
    setErro(null);
    try {
      await resolver(proposta.id, resposta, dados === proposta.dados ? undefined : dados);
    } catch (e) {
      setErro(mensagemDoErro(e));
    } finally {
      setOcupado(null);
    }
  };
  const desfazer = (desfazerId: string) => {
    pedir('desfazerLancamentos', { corpo: { desfazerId } })
      .then(() => {
        atualizarNumeros();
        avisar('Pronto, voltou.');
      })
      .catch(avisarErro);
  };

  if (proposta.estado === 'descartada') {
    return (
      <p className="proposta-fim texto-suave">
        <Etiqueta icone={X}>Descartado</Etiqueta> {proposta.titulo}
      </p>
    );
  }
  if (proposta.estado === 'confirmada') {
    const { resultadoId } = proposta;
    return (
      <CartaoDaProposta proposta={{ ...proposta, parecido: null }} dados={proposta.dados} pendente={false} aoEscolher={() => undefined}>
        <Fila entre>
          <Etiqueta tom="bom" icone={Check}>
            {apagar ? 'Apagado' : 'Salvo'}
          </Etiqueta>
          {!apagar ? (
            <BotaoLink to={ondeFicou(proposta.dados, resultadoId)} jeito="discreto" pequeno>
              Ver onde ficou
            </BotaoLink>
          ) : (
            resultadoId && (
              <Botao jeito="discreto" pequeno icone={Undo2} onClick={() => desfazer(resultadoId)}>
                Desfazer
              </Botao>
            )
          )}
        </Fila>
      </CartaoDaProposta>
    );
  }
  return (
    <>
      <CartaoDaProposta
        proposta={proposta}
        dados={dados}
        pendente={pendente}
        jaPerguntou={jaPerguntou}
        aoEscolher={(d) => {
          setDados(d);
          setRespondida(true);
        }}
      >
        {erro && (
          <div role="alert">
            <Recado tom="ruim">{erro}</Recado>
          </div>
        )}
        <Fila>
          {!pendente && (
            <Botao jeito={apagar ? 'perigo' : 'principal'} pequeno icone={Check} ocupado={ocupado === 'confirmar'} onClick={() => void responder('confirmar')}>
              {apagar ? 'Apagar' : 'Salvar'}
            </Botao>
          )}
          {(dados.tipo !== 'apagar' || dados.parcelas) && (
            <Botao pequeno onClick={() => setEditando(true)}>
              Corrigir
            </Botao>
          )}
          <Botao jeito="discreto" pequeno ocupado={ocupado === 'descartar'} onClick={() => void responder('descartar')}>
            {apagar ? 'Não apagar' : 'Descartar'}
          </Botao>
        </Fila>
      </CartaoDaProposta>
      {editando && <EditarProposta de={dados} aoFechar={() => setEditando(false)} aoSalvar={(d) => resolver(proposta.id, 'confirmar', d)} />}
    </>
  );
}
