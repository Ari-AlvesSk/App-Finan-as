import { Check, Ellipsis } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Lancamento, RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { Dinheiro, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto } from '../../ui/Estados.tsx';
import { Barra, Cartao, ComLado, Etiqueta, Linha, Lista, Pagina, Pilha, Soma, Somas } from '../../ui/Pecas.tsx';
import { confirmar, escolher } from '../../ui/Perguntas.tsx';
import { dataInteira, quando } from '../../util/datas.ts';
import { comMaiuscula } from '../../util/texto.ts';
import { FolhaDoLancamento } from '../gastos/FolhaDoLancamento.tsx';
import { LinhaDeLancamento } from '../gastos/LinhaDeLancamento.tsx';
import { FolhaDoEmprestimo } from './FolhaDoEmprestimo.tsx';
import { PagarEmprestimo } from './PagarEmprestimo.tsx';

/** Um empréstimo por dentro: parcelas e pagamentos. */
export default function TelaDoEmprestimo() {
  const { id = '' } = useParams();
  const consulta = useRota('verEmprestimo', { parametros: { id } });
  const e = consulta.data?.emprestimo;
  const ir = useNavigate();
  const [editando, setEditando] = useState(false);
  const opcoes = async () => {
    if (!e) return;
    const qual = await escolher({
      titulo: e.pessoa,
      opcoes: [
        { valor: 'mudar', rotulo: 'Mudar parcelas, datas e nome' },
        { valor: 'apagar', rotulo: 'Apagar', perigo: true },
      ],
    });
    if (qual === 'mudar') setEditando(true);
    if (qual !== 'apagar') return;
    const sim = await confirmar({ titulo: 'Apagar este empréstimo?', texto: 'O que ele movimentou nas suas contas também é apagado, e os saldos voltam a ser como eram antes dele.', sim: 'Apagar', perigo: true });
    if (!sim) return;
    try {
      await pedir('apagarEmprestimo', { parametros: { id: e.id } });
      void ir('/emprestimos', { replace: true });
      atualizarNumeros();
      avisar('Empréstimo apagado.');
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Pagina titulo={e?.pessoa ?? 'Empréstimo'} voltar="/emprestimos" larga acoes={e && <BotaoDoTopo icone={Ellipsis} rotulo="Opções do empréstimo" onClick={() => void opcoes()} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={4} />}>
        {(d) => <Conteudo de={d} />}
      </Espera>
      {editando && e && <FolhaDoEmprestimo de={e} aoFechar={() => setEditando(false)} />}
    </Pagina>
  );
}

function Conteudo({ de: { emprestimo: e, cronograma, pagamentos } }: { de: RespostaDaRota<'verEmprestimo'> }) {
  const texto = useDinheiro();
  const hoje = useHoje();
  const refs = useReferencias();
  const [pagando, setPagando] = useState(false);
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  const peguei = e.sentido === 'peguei';
  return (
    <ComLado
      lado={
        <>
          <Destaque
            rotulo={e.quitado ? 'Quitado' : peguei ? 'Falta pagar' : 'Falta receber'}
            valor={e.quitado ? e.total : e.falta}
            depois={e.quitado ? 'Tudo certo entre vocês.' : e.pago > 0 ? `Já ${peguei ? 'pagou' : 'recebeu'} ${texto(e.pago)} de ${texto(e.total)}.` : `Nada ${peguei ? 'pago' : 'recebido'} ainda.`}
          />
          <Barra porcentagem={(e.pago / e.total) * 100} rotulo="Quanto já foi pago" />
          {!e.quitado && (
            <Botao icone={Check} jeito="principal" onClick={() => setPagando(true)}>
              {peguei ? 'Anotar pagamento' : 'Anotar recebimento'}
            </Botao>
          )}
          <Cartao>
            <Somas>
              <Soma rotulo={peguei ? 'Você pegou' : 'Você emprestou'}>
                <Dinheiro valor={e.valor} />
              </Soma>
              {e.total !== e.valor && (
                <Soma rotulo="Com juros">
                  <Dinheiro valor={e.total} />
                </Soma>
              )}
              <Soma rotulo="Em">{dataInteira(e.data)}</Soma>
              {refs.conta(e.contaId) && <Soma rotulo={peguei ? 'Entrou em' : 'Saiu de'}>{refs.conta(e.contaId)?.nome}</Soma>}
              {e.observacao && <Soma rotulo="Observação">{e.observacao}</Soma>}
            </Somas>
          </Cartao>
        </>
      }
    >
      <Pilha folga={4}>
        <Cartao titulo={e.parcelas > 1 ? 'Parcelas' : 'Combinado'} justo>
          <Lista>
            {cronograma.map((p) => {
              const paga = p.falta === 0;
              const atrasada = !paga && p.data !== null && p.data < hoje;
              return (
                <Linha
                  key={p.numero}
                  titulo={e.parcelas > 1 ? `${p.numero} de ${e.parcelas}` : 'De uma vez'}
                  detalhe={p.data ? (paga ? dataInteira(p.data) : comMaiuscula(`${atrasada ? 'venceu' : 'vence'} ${quando(p.data, hoje)}`)) : 'Sem data combinada'}
                  fim={<Dinheiro valor={p.valor} />}
                  fimDetalhe={paga ? <Etiqueta tom="bom">Paga</Etiqueta> : atrasada ? <Etiqueta tom="ruim">Atrasada</Etiqueta> : p.falta < p.valor ? `falta ${texto(p.falta)}` : undefined}
                  apagada={paga}
                />
              );
            })}
          </Lista>
        </Cartao>
        {pagamentos.length > 0 && (
          <Cartao titulo={peguei ? 'Pagamentos feitos' : 'Recebimentos'} justo>
            <Lista>
              {pagamentos.map((l) => (
                <LinhaDeLancamento key={l.id} de={l} hoje={hoje} comData aoTocar={() => setAberto(l)} />
              ))}
            </Lista>
          </Cartao>
        )}
      </Pilha>
      {pagando && <PagarEmprestimo de={e} aoFechar={() => setPagando(false)} />}
      {aberto && <FolhaDoLancamento key={aberto.id} de={aberto} aoFechar={() => setAberto(null)} />}
    </ComLado>
  );
}
