import { ArrowDownToLine, ArrowUpFromLine, Ellipsis, PiggyBank, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, ComLado, Fila, Linha, Lista, Pagina, Soma, Somas } from '../../ui/Pecas.tsx';
import { confirmar, escolher } from '../../ui/Perguntas.tsx';
import { dataCurta, dataInteira } from '../../util/datas.ts';
import { reais } from '../../util/dinheiro.ts';
import { FolhaDaReserva } from './FolhaDaReserva.tsx';
import { MoverReserva } from './MoverReserva.tsx';
import { comoVai } from './comoVai.ts';

/** Uma reserva por dentro. */
export default function TelaDaReserva() {
  const { id = '' } = useParams();
  const consulta = useRota('verReserva', { parametros: { id } });
  const r = consulta.data?.reserva;
  const ir = useNavigate();
  const [editando, setEditando] = useState(false);
  const opcoes = async () => {
    if (!r) return;
    const qual = await escolher({
      titulo: r.nome,
      opcoes: [
        { valor: 'mudar', rotulo: 'Mudar meta, data e nome' },
        r.arquivada ? { valor: 'voltar', rotulo: 'Usar de novo' } : { valor: 'arquivar', rotulo: 'Arquivar', detalhe: 'Sai da lista. O histórico fica guardado.' },
        { valor: 'apagar', rotulo: 'Apagar', detalhe: 'O valor volta a contar como livre para gastar.', perigo: true },
      ],
    });
    if (qual === 'mudar') return setEditando(true);
    if (!qual) return;
    try {
      if (qual === 'apagar') {
        if (r.guardado > 0 && !(await confirmar({ titulo: `Apagar ${r.nome}?`, texto: `Ela tem ${reais(r.guardado)} guardados. O dinheiro não some da conta, só a separação e o histórico dela.`, sim: 'Apagar', perigo: true }))) return;
        await pedir('apagarReserva', { parametros: { id: r.id } });
        void ir('/reservas', { replace: true });
        avisar(`${r.nome} foi apagada.`);
      } else {
        await pedir('mudarReserva', { parametros: { id: r.id }, corpo: { arquivada: qual === 'arquivar' } });
        avisar(qual === 'arquivar' ? `${r.nome} foi arquivada.` : `${r.nome} voltou para a lista.`);
      }
      atualizarNumeros();
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Pagina titulo={r?.nome ?? 'Reserva'} voltar="/reservas" larga acoes={r && <BotaoDoTopo icone={Ellipsis} rotulo="Opções da reserva" onClick={() => void opcoes()} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={4} />}>
        {(d) => <Conteudo de={d} />}
      </Espera>
      {editando && r && <FolhaDaReserva de={r} aoFechar={() => setEditando(false)} />}
    </Pagina>
  );
}

function Conteudo({ de: { reserva: r, movimentos } }: { de: RespostaDaRota<'verReserva'> }) {
  const texto = useDinheiro();
  const hoje = useHoje();
  const refs = useReferencias();
  const [movendo, setMovendo] = useState<'guardar' | 'retirar' | null>(null);
  const apagar = async (movimentoId: string, frase: string) => {
    if (!(await confirmar({ titulo: 'Apagar este movimento?', texto: frase, sim: 'Apagar', perigo: true }))) return;
    try {
      await pedir('apagarMovimentoDeReserva', { parametros: { id: r.id, movimentoId } });
      atualizarNumeros();
      avisar('Movimento apagado.');
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <ComLado
      lado={
        <>
          <Destaque rotulo="Guardado" valor={r.guardado} depois={comoVai(r, texto)} />
          {r.porcentagem !== null && <Barra porcentagem={r.porcentagem} rotulo="Quanto da meta já foi guardado" />}
          {!r.arquivada && (
            <Fila>
              <Botao icone={ArrowDownToLine} jeito="principal" onClick={() => setMovendo('guardar')}>
                Guardar
              </Botao>
              {r.guardado > 0 && (
                <Botao icone={ArrowUpFromLine} onClick={() => setMovendo('retirar')}>
                  Tirar
                </Botao>
              )}
            </Fila>
          )}
          {(r.meta !== null || r.contaId) && (
            <Cartao>
              <Somas>
                {r.meta !== null && (
                  <Soma rotulo="Meta">
                    <Dinheiro valor={r.meta} />
                  </Soma>
                )}
                {r.dataDaMeta && <Soma rotulo="Até">{dataInteira(r.dataDaMeta)}</Soma>}
                {r.guardarPorMes !== null && !r.concluida && (
                  <Soma rotulo="Guardar por mês" forte>
                    <Dinheiro valor={r.guardarPorMes} />
                  </Soma>
                )}
                {r.contaId && <Soma rotulo="O dinheiro está em">{refs.conta(r.contaId)?.nome ?? 'Conta'}</Soma>}
              </Somas>
            </Cartao>
          )}
        </>
      }
    >
      {movimentos.length === 0 ? (
        <Vazio icone={PiggyBank} titulo="Nada guardado ainda">
          Guarde um pouco sempre que sobrar, ou logo que o salário cair.
        </Vazio>
      ) : (
        <Cartao titulo="Movimentos" justo>
          <Lista>
            {movimentos.map((m) => {
              const nome = m.tipo === 'guardar' ? 'Guardado' : 'Tirado';
              return (
                <Linha
                  key={m.id}
                  titulo={nome}
                  detalhe={[dataCurta(m.data, hoje), m.observacao].filter(Boolean).join(' · ')}
                  fim={<Dinheiro valor={m.tipo === 'guardar' ? m.valor : -m.valor} sinal tom={m.tipo === 'guardar' ? 'entrada' : undefined} />}
                  acao={<BotaoDeIcone icone={Trash2} rotulo={`Apagar: ${nome} em ${dataCurta(m.data, hoje)}`} tamanho="pequeno" onClick={() => void apagar(m.id, `${nome} em ${dataCurta(m.data, hoje)}, ${reais(m.valor)}.`)} />}
                />
              );
            })}
          </Lista>
        </Cartao>
      )}
      {movendo && <MoverReserva de={r} tipo={movendo} aoFechar={() => setMovendo(null)} />}
    </ComLado>
  );
}
