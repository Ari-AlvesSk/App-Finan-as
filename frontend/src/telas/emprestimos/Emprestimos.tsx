import { HandCoins, Plus } from 'lucide-react';
import { useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import type { Emprestimo, RespostaDaRota } from '../../contrato/index.ts';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { Dinheiro, DinheiroGrande, MarcaDoBanco, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Cartao, Etiqueta, Grade, Linha, Lista, Numero, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { type Data, quando } from '../../util/datas.ts';
import { comMaiuscula } from '../../util/texto.ts';
import { FolhaDoEmprestimo } from './FolhaDoEmprestimo.tsx';

/** Quem deve para quem. */
export default function Emprestimos() {
  const consulta = useRota('listarEmprestimos');
  const [criando, setCriando] = useState(false);
  const novo = () => setCriando(true);
  return (
    <Pagina titulo="Empréstimos" larga acoes={<BotaoDoTopo icone={Plus} rotulo="Novo empréstimo" onClick={novo} />}>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={3} />}>
        {(d) =>
          d.emprestimos.length === 0 ? (
            <Vazio
              icone={HandCoins}
              titulo="Nenhum empréstimo anotado"
              acao={
                <Botao jeito="principal" icone={Plus} onClick={novo}>
                  Anotar um empréstimo
                </Botao>
              }
            >
              Anote o que você pegou ou emprestou. O app lembra de cobrar, de pagar e não conta como gasto.
            </Vazio>
          ) : (
            <Conteudo de={d} />
          )
        }
      </Espera>
      {criando && <FolhaDoEmprestimo aoFechar={() => setCriando(false)} />}
    </Pagina>
  );
}

function Conteudo({ de: d }: { de: RespostaDaRota<'listarEmprestimos'> }) {
  const abertos = d.emprestimos.filter((e) => !e.quitado);
  const partes = [
    { titulo: 'Eu devo', itens: abertos.filter((e) => e.sentido === 'peguei') },
    { titulo: 'Me devem', itens: abertos.filter((e) => e.sentido === 'emprestei') },
    { titulo: 'Quitados', itens: d.emprestimos.filter((e) => e.quitado) },
  ];
  return (
    <Pilha folga={5}>
      <Grade minimo="9rem" folga={3}>
        <Cartao>
          <Numero rotulo="Eu devo" grande>
            <DinheiroGrande valor={d.totais.euDevo} />
          </Numero>
        </Cartao>
        <Cartao>
          <Numero rotulo="Me devem" grande>
            <DinheiroGrande valor={d.totais.meDevem} />
          </Numero>
        </Cartao>
      </Grade>
      {partes.map(
        (p) =>
          p.itens.length > 0 && (
            <Cartao key={p.titulo} titulo={p.titulo} justo>
              <Lista>
                {p.itens.map((e) => (
                  <LinhaDoEmprestimo key={e.id} de={e} hoje={d.hoje} />
                ))}
              </Lista>
            </Cartao>
          ),
      )}
    </Pilha>
  );
}

function LinhaDoEmprestimo({ de: e, hoje }: { de: Emprestimo; hoje: Data }) {
  const texto = useDinheiro();
  const p = e.proxima;
  return (
    <Linha
      inicio={<MarcaDoBanco de={{ nome: e.pessoa, instituicao: null, cor: null }} />}
      titulo={e.pessoa}
      detalhe={e.quitado ? 'Tudo certo' : p?.data ? comMaiuscula(`${e.parcelas > 1 ? `${p.numero} de ${e.parcelas}, ` : ''}${e.atrasado ? 'venceu' : 'vence'} ${quando(p.data, hoje)}`) : 'Sem data combinada'}
      fim={<Dinheiro valor={e.quitado ? e.total : e.falta} />}
      fimDetalhe={e.atrasado ? <Etiqueta tom="ruim">Atrasado</Etiqueta> : !e.quitado && e.pago > 0 ? `de ${texto(e.total)}` : undefined}
      para={`/emprestimos/${e.id}`}
      apagada={e.quitado}
    />
  );
}
