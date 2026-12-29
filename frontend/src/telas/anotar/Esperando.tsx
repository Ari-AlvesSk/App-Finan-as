import { ArrowLeftRight, PencilLine, Send, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { type NaFila, enviarFila, tirarDaFila, useFila } from '../../api/fila.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import { useServidor } from '../../api/servidor.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { Dinheiro, IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Etiqueta, Linha, Lista, Pilha, Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { confirmar } from '../../ui/Perguntas.tsx';
import { dataFalada } from '../../util/datas.ts';
import { plural } from '../../util/texto.ts';
import { abrirAnotar } from './abrir.ts';
import { rascunhoDaFila } from './mandar.ts';

const nomeDe = (i: NaFila) => i.corpo.descricao?.trim() || 'Transferência';
const comSinal = (i: NaFila) => (i.rota === 'criarLancamento' && (i.corpo.tipo === 'receita' || i.corpo.estorno) ? i.corpo.valor : -i.corpo.valor);

/** O que foi anotado sem conexão e ainda não chegou no servidor. Some sozinho quando vazio. */
export function Esperando() {
  const itens = useFila();
  const refs = useReferencias();
  const hoje = useHoje();
  const [aberto, setAberto] = useState<string | null>(null);
  const item = itens.find((i) => i.id === aberto);
  if (itens.length === 0) return null;
  const recusados = itens.filter((i) => i.recusa !== null).length;
  return (
    <Cartao titulo={recusados > 0 ? 'Precisa de você' : 'Esperando enviar'} justo>
      <p className="texto-suave texto-pequeno">{recusados > 0 ? `${plural(recusados, 'anotação não foi aceita', 'anotações não foram aceitas')}. Toque para ver o motivo.` : 'Está guardado no aparelho. Entra nas contas assim que for enviado.'}</p>
      <Lista>
        {itens.map((i) => (
          <Linha
            key={i.id}
            inicio={i.rota === 'transferir' ? <Ladrilho de={ArrowLeftRight} /> : <IconeDeCategoria de={refs.categoria(i.corpo.categoriaId)} />}
            titulo={nomeDe(i)}
            detalhe={dataFalada(i.corpo.data, hoje)}
            fim={<Dinheiro valor={comSinal(i)} sinal />}
            fimDetalhe={<Etiqueta tom={i.recusa ? 'ruim' : 'neutro'}>{i.recusa ? 'Não entrou' : 'Esperando'}</Etiqueta>}
            aoTocar={() => setAberto(i.id)}
          />
        ))}
      </Lista>
      {item && <FolhaDaEspera key={item.id} de={item} aoFechar={() => setAberto(null)} />}
    </Cartao>
  );
}

function FolhaDaEspera({ de: i, aoFechar }: { de: NaFila; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const refs = useReferencias();
  const hoje = useHoje();
  const noAr = useServidor().fase === 'no_ar';
  const apagar = async () => {
    if (!(await confirmar({ titulo: `Apagar ${nomeDe(i)}?`, texto: 'Ela ainda não foi enviada, então não dá para recuperar.', sim: 'Apagar', perigo: true }))) return;
    fechar();
    tirarDaFila(i.id);
    avisar('Anotação apagada.');
  };
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo={nomeDe(i)} largura="pequena">
      <Pilha folga={4}>
        {i.recusa && (
          <Recado tom="ruim" titulo="O app não aceitou">
            {i.recusa}
          </Recado>
        )}
        <Somas>
          <Soma rotulo="Valor">
            <Dinheiro valor={i.corpo.valor} />
          </Soma>
          <Soma rotulo="Data">{dataFalada(i.corpo.data, hoje)}</Soma>
          {i.rota === 'transferir' ? (
            <>
              <Soma rotulo="Saiu de">{refs.nomeDe({ contaId: i.corpo.deContaId })}</Soma>
              <Soma rotulo="Foi para">{refs.nomeDe({ contaId: i.corpo.paraContaId })}</Soma>
            </>
          ) : (
            <Soma rotulo={i.corpo.cartaoId ? 'Cartão' : 'Conta'}>{refs.nomeDe(i.corpo)}</Soma>
          )}
        </Somas>
        {noAr && !i.recusa && (
          <Botao jeito="principal" largo icone={Send} onClick={() => (fechar(), void enviarFila())}>
            Enviar agora
          </Botao>
        )}
        <Botao
          largo
          jeito={i.recusa ? 'principal' : 'secundario'}
          icone={PencilLine}
          onClick={() => {
            fechar();
            abrirAnotar(rascunhoDaFila(i));
          }}
        >
          Corrigir
        </Botao>
        <Botao largo jeito="discreto" icone={Trash2} onClick={() => void apagar()}>
          Apagar
        </Botao>
      </Pilha>
    </Folha>
  );
}
