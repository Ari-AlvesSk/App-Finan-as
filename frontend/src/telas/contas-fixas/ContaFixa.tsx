import { Ellipsis, PencilLine, RotateCcw } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Lancamento, OcorrenciaPrevista, RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto } from '../../ui/Estados.tsx';
import { Cartao, ComLado, Etiqueta, Fila, Linha, Lista, Pagina, Pilha, Soma, Somas } from '../../ui/Pecas.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { type Data, dataCurta, dataInteira, mesPorExtenso, nomeDoMes, quando } from '../../util/datas.ts';
import { comMaiuscula } from '../../util/texto.ts';
import { FolhaDaPrevista } from '../gastos/FolhaDaPrevista.tsx';
import { FolhaDoLancamento } from '../gastos/FolhaDoLancamento.tsx';
import { FolhaDaRecorrencia } from './FolhaDaRecorrencia.tsx';

type Dados = RespostaDaRota<'verRecorrencia'>;

/** Uma conta fixa por dentro: próximas, puladas e pagas. */
export default function ContaFixa() {
  const { id = '' } = useParams();
  const consulta = useRota('verRecorrencia', { parametros: { id } });
  const r = consulta.data?.recorrencia;
  const ir = useNavigate();
  const opcoes = async () => {
    if (!r) return;
    const renda = r.tipo === 'receita';
    const modo = await escolher({
      titulo: r.descricao,
      opcoes: [
        ...(r.encerrada ? [] : [{ valor: 'encerrar' as const, rotulo: 'Encerrar', detalhe: `${renda ? 'Não é mais esperada' : 'Não vence mais'} de hoje em diante. O histórico fica.` }]),
        { valor: 'apagar' as const, rotulo: 'Apagar', detalhe: 'Some da lista e das previsões. O que já foi pago continua nos gastos.', perigo: true },
      ],
    });
    if (!modo) return;
    try {
      await pedir('apagarRecorrencia', { parametros: { id: r.id }, busca: { modo } });
      if (modo === 'apagar') void ir('/contas-fixas', { replace: true });
      atualizarNumeros();
      avisar(modo === 'encerrar' ? `${r.descricao} foi encerrada.` : `${r.descricao} foi apagada.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Pagina titulo={r?.descricao ?? 'Conta fixa'} voltar="/contas-fixas" larga acoes={r && <BotaoDoTopo icone={Ellipsis} rotulo="Encerrar ou apagar" onClick={() => void opcoes()} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
        {(d) => <Conteudo de={d} />}
      </Espera>
    </Pagina>
  );
}

/** "Dezembro" ou "Janeiro de 2027" nas mensais, "05/01" nas semanais. */
const nomeDaVez = (ocorrencia: string, hoje: Data) => (ocorrencia.length !== 7 ? dataCurta(ocorrencia, hoje) : comMaiuscula(ocorrencia.slice(0, 4) === hoje.slice(0, 4) ? nomeDoMes(ocorrencia) : mesPorExtenso(ocorrencia)));

function Conteudo({ de: d }: { de: Dados }) {
  const { recorrencia: r } = d;
  const hoje = useHoje();
  const refs = useReferencias();
  const ir = useNavigate();
  const [janela, setJanela] = useState<'editar' | 'repetir' | null>(null);
  const [prevista, setPrevista] = useState<{ de: OcorrenciaPrevista; passo: 'ver' | 'confirmar' } | null>(null);
  const [lancamento, setLancamento] = useState<Lancamento | null>(null);
  const [todas, setTodas] = useState(false);
  const renda = r.tipo === 'receita';
  const abertas = r.encerrada ? d.emAberto.filter((p) => p.atrasada) : d.emAberto;
  const mostradas = todas ? abertas : abertas.slice(0, Math.max(4, abertas.filter((p) => p.atrasada).length + 1));

  const voltar = async (p: OcorrenciaPrevista) => {
    try {
      await pedir('voltarOcorrencia', { parametros: { id: r.id, ocorrencia: p.ocorrencia } });
      atualizarNumeros();
      avisar(`${nomeDaVez(p.ocorrencia, hoje)} voltou para a lista.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <ComLado
      lado={
        <>
          <Destaque
            rotulo={comMaiuscula(r.resumo)}
            valor={r.valor ?? 0}
            depois={
              <Fila folga={1}>
                {r.encerrada && <Etiqueta>Encerrada</Etiqueta>}
                {r.valorVariavel && <Etiqueta tom="atencao">{r.valor === null ? 'Sem estimativa' : 'Estimativa: o valor muda'}</Etiqueta>}
                {r.assinatura && <Etiqueta tom="info">Assinatura</Etiqueta>}
                {(r.automatica || r.cartaoId) && <Etiqueta tom="bom">Confirma sozinha</Etiqueta>}
              </Fila>
            }
          />
          <Fila>
            {!r.encerrada && (
              <Botao icone={PencilLine} onClick={() => setJanela('editar')}>
                Mudar
              </Botao>
            )}
            {r.encerrada && (
              <Botao icone={RotateCcw} onClick={() => setJanela('repetir')}>
                Começar de novo
              </Botao>
            )}
          </Fila>
          <Cartao>
            <Somas>
              <Soma rotulo={renda ? 'Cai em' : 'Paga com'}>{refs.nomeDe(r) || 'Conta principal'}</Soma>
              <Soma rotulo="Categoria">{refs.categoria(r.categoriaId)?.nome ?? 'Sem categoria'}</Soma>
              {r.frequencia !== 'mensal' && (
                <Soma rotulo="Dá por mês">
                  <Dinheiro valor={r.porMes} />
                </Soma>
              )}
              <Soma rotulo="Dá por ano">
                <Dinheiro valor={r.porAno} />
              </Soma>
              {r.fim && <Soma rotulo={r.encerrada ? 'Terminou em' : 'Termina em'}>{dataInteira(r.fim)}</Soma>}
              {r.palavras.length > 0 && <Soma rotulo="No extrato aparece">{r.palavras.join(', ')}</Soma>}
              {r.observacao && <Soma rotulo="Observação">{r.observacao}</Soma>}
            </Somas>
          </Cartao>
        </>
      }
    >
      <Pilha folga={4}>
        {mostradas.length > 0 && (
          <Cartao titulo="Em aberto" justo>
            <Lista>
              {mostradas.map((p) => (
                <Linha
                  key={p.ocorrencia}
                  titulo={nomeDaVez(p.ocorrencia, hoje)}
                  detalhe={p.atrasada ? <span className="numero-saida">{`${renda ? 'Não chegou' : 'Venceu'} ${quando(p.data, hoje)}`}</span> : `${renda ? 'Cai' : 'Vence'} ${quando(p.data, hoje)}`}
                  fim={p.valor === null ? <span className="texto-suave">Sem valor</span> : <Dinheiro valor={p.valor} />}
                  aoTocar={() => setPrevista({ de: p, passo: 'ver' })}
                  acao={
                    p.atrasada && (
                      <Botao pequeno onClick={() => setPrevista({ de: p, passo: 'confirmar' })}>
                        {renda ? 'Recebi' : 'Paguei'}
                      </Botao>
                    )
                  }
                />
              ))}
            </Lista>
            {abertas.length > mostradas.length && (
              <Botao jeito="discreto" pequeno largo onClick={() => setTodas(true)}>
                Ver mais {abertas.length - mostradas.length}
              </Botao>
            )}
          </Cartao>
        )}
        {d.puladas.length > 0 && (
          <Cartao titulo="Puladas" justo>
            <Lista>
              {d.puladas.map((p) => (
                <Linha
                  key={p.ocorrencia}
                  titulo={nomeDaVez(p.ocorrencia, hoje)}
                  detalhe="Não entra nas contas"
                  acao={
                    <Botao pequeno onClick={() => void voltar(p)}>
                      Trazer de volta
                    </Botao>
                  }
                />
              ))}
            </Lista>
          </Cartao>
        )}
        {d.confirmadas.length > 0 && (
          <Cartao titulo={renda ? 'Já recebidas' : r.cartaoId ? 'Já lançadas' : 'Já pagas'} justo>
            <Lista>
              {d.confirmadas.map((l) => (
                <Linha
                  key={l.id}
                  titulo={nomeDaVez(l.recorrencia?.ocorrencia ?? l.data, hoje)}
                  detalhe={`${renda ? 'Caiu' : 'Pago'} em ${dataCurta(l.data, hoje)}${l.contaId === r.contaId && l.cartaoId === r.cartaoId ? '' : `, ${refs.nomeDe(l)}`}`}
                  fim={<Dinheiro valor={l.valor} />}
                  aoTocar={() => setLancamento(l)}
                />
              ))}
            </Lista>
          </Cartao>
        )}
      </Pilha>
      {janela === 'editar' && <FolhaDaRecorrencia de={r} emAberto={d.emAberto} aoFechar={() => setJanela(null)} />}
      {janela === 'repetir' && <FolhaDaRecorrencia comeco={r} aoFechar={() => setJanela(null)} aoSalvar={(nova) => void ir(`/contas-fixas/${nova.id}`)} />}
      {prevista && <FolhaDaPrevista key={`${prevista.de.ocorrencia}${prevista.passo}`} de={prevista.de} comecar={prevista.passo} aoFechar={() => setPrevista(null)} />}
      {lancamento && <FolhaDoLancamento key={lancamento.id} de={lancamento} aoFechar={() => setLancamento(null)} />}
    </ComLado>
  );
}
