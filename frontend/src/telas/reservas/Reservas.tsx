import { PiggyBank, Plus } from 'lucide-react';
import { useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import type { Reserva } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Destaque, Ficha } from '../../ui/Destaque.tsx';
import { Dinheiro, IconeDeCategoria, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, Etiqueta, Fila, Grade, Linha, Lista, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { FolhaDaReserva } from './FolhaDaReserva.tsx';
import { comoVai } from './comoVai.ts';

/** Dinheiro separado para um objetivo. Continua na conta, mas sai do "pode gastar". */
export default function Reservas() {
  const consulta = useRota('listarReservas');
  const [criando, setCriando] = useState(false);
  const nova = (
    <Botao icone={Plus} jeito="principal" onClick={() => setCriando(true)}>
      Nova reserva
    </Botao>
  );
  return (
    <Pagina titulo="Reservas" larga>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={3} />}>
        {({ reservas, totalGuardado }) => {
          const ativas = reservas.filter((r) => !r.arquivada);
          const arquivadas = reservas.filter((r) => r.arquivada);
          return (
            <Pilha folga={5}>
              {ativas.length === 0 ? (
                <Vazio icone={PiggyBank} titulo="Nenhuma reserva ainda" acao={nova}>
                  Separe dinheiro para uma viagem, uma compra ou uma emergência. Ele continua na sua conta, mas o app para de contar como livre para gastar.
                </Vazio>
              ) : (
                <>
                  <Destaque rotulo="Guardado em reservas" valor={totalGuardado} depois="Fica de fora do quanto você pode gastar por dia." />
                  <Fila>{nova}</Fila>
                  <Grade minimo="17rem" folga={3}>
                    {ativas.map((r) => (
                      <CartaoDaReserva key={r.id} de={r} />
                    ))}
                  </Grade>
                </>
              )}
              {arquivadas.length > 0 && (
                <Cartao titulo="Arquivadas" justo>
                  <Lista>
                    {arquivadas.map((r) => (
                      <Linha key={r.id} inicio={<IconeDeCategoria de={r} />} titulo={r.nome} fim={<Dinheiro valor={r.guardado} />} para={`/reservas/${r.id}`} apagada />
                    ))}
                  </Lista>
                </Cartao>
              )}
            </Pilha>
          );
        }}
      </Espera>
      {criando && <FolhaDaReserva aoFechar={() => setCriando(false)} />}
    </Pagina>
  );
}

function CartaoDaReserva({ de: r }: { de: Reserva }) {
  const texto = useDinheiro();
  return (
    <Ficha
      para={`/reservas/${r.id}`}
      inicio={<IconeDeCategoria de={r} />}
      nome={r.nome}
      detalhe={r.meta === null ? 'Sem meta' : `Meta de ${texto(r.meta)}`}
      etiqueta={r.concluida ? <Etiqueta tom="bom">Completa</Etiqueta> : r.porcentagem !== null && <b className="numero">{Math.floor(r.porcentagem)}%</b>}
      valor={r.guardado}
    >
      {r.porcentagem !== null && <Barra porcentagem={r.porcentagem} rotulo={`Quanto da meta de ${r.nome} já foi guardado`} />}
      <small className="texto-suave texto-pequeno">{comoVai(r, texto)}</small>
    </Ficha>
  );
}
