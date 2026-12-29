import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { Dinheiro, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto } from '../../ui/Estados.tsx';
import { Cartao, ComLado, Etiqueta, Linha, Lista, Soma, Somas, TrocaDeMes } from '../../ui/Pecas.tsx';
import { type Data, dataFalada, diaDaSemana, diaDe, mesDe } from '../../util/datas.ts';
import { classes } from '../../util/texto.ts';
import type { PropsDaParte } from './Planejamento.tsx';

type Dia = RespostaDaRota<'calendario'>['dias'][number];
type Movimento = Dia['movimentos'][number];
const SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

/** O dinheiro em cada dia: o que entrou, o que saiu e o que ainda vem. */
export function Calendario({ mes, atual, mudarMes }: PropsDaParte) {
  const consulta = useRota('calendario', { busca: { mes } }, { manterAnterior: true });
  return (
    <Espera de={consulta} esqueleto={<Esqueleto alto linhas={4} />}>
      {(d) => <Conteudo key={d.mes} de={d} troca={<TrocaDeMes mes={mes} atual={atual} aoMudar={mudarMes} />} />}
    </Espera>
  );
}

function Conteudo({ de: d, troca }: { de: RespostaDaRota<'calendario'>; troca: ReactNode }) {
  const texto = useDinheiro();
  const primeiro = d.dias.find((x) => x.data >= d.hoje && x.movimentos.length > 0) ?? d.dias.find((x) => x.movimentos.length > 0) ?? d.dias[0];
  const [data, setData] = useState<Data>(mesDe(d.hoje) === d.mes ? d.hoje : (primeiro?.data ?? d.hoje));
  const dia = d.dias.find((x) => x.data === data) ?? primeiro;
  if (!dia || !d.dias[0]) return null;
  const antes = diaDaSemana(d.dias[0].data);
  return (
    <ComLado direita lado={troca} fim={<DiaAberto de={dia} hoje={d.hoje} />}>
      <Cartao className="calendario">
        <div className="calendario-semana" aria-hidden="true">
          {SEMANA.map((s) => (
            <span key={s}>{s}</span>
          ))}
        </div>
        <div className="calendario-dias">
          {d.dias.map((x, i) => (
            <button
              key={x.data}
              type="button"
              className={classes('dia', x.data === d.hoje && 'dia-hoje', x.previsto && 'dia-previsto', x.saldo < 0 && 'dia-negativo')}
              style={i === 0 ? { gridColumnStart: antes + 1 } : undefined}
              aria-pressed={x.data === dia.data}
              aria-label={`${dataFalada(x.data, d.hoje)}. ${x.entra > 0 ? `Entra ${texto(x.entra)}. ` : ''}${x.sai > 0 ? `Sai ${texto(x.sai)}. ` : ''}Saldo ${texto(x.saldo)}.`}
              onClick={() => setData(x.data)}
            >
              <span className="dia-numero">{diaDe(x.data)}</span>
              <span className="dia-marcas">
                {x.entra > 0 && <i className="dia-entra" />}
                {x.sai > 0 && <i className="dia-sai" />}
              </span>
              <span className="dia-valores" aria-hidden="true">
                {x.entra > 0 && <Dinheiro valor={x.entra} sinal tom="entrada" curto />}
                {x.sai > 0 && <Dinheiro valor={-x.sai} curto />}
              </span>
            </button>
          ))}
        </div>
        <p className="calendario-legenda" aria-hidden="true">
          <span>
            <i className="dia-entra" /> Entra
          </span>
          <span>
            <i className="dia-sai" /> Sai
          </span>
          {d.dias.some((x) => x.saldo < 0) && (
            <span>
              <i className="dia-falta" /> Saldo abaixo de zero
            </span>
          )}
        </p>
      </Cartao>
    </ComLado>
  );
}

/** Para onde cada movimento leva. */
function endereco(m: Movimento, data: Data): string | undefined {
  if (!m.origem) return undefined;
  switch (m.origem.tipo) {
    case 'recorrencia':
      return `/contas-fixas/${m.origem.id}`;
    case 'fatura':
      return `/cartoes/${m.origem.id}${m.origem.detalhe ? `/${m.origem.detalhe}` : ''}`;
    case 'emprestimo':
      return `/emprestimos/${m.origem.id}`;
    case 'lancamento':
      return `/gastos?mes=${mesDe(data)}&busca=${encodeURIComponent(m.descricao)}`;
  }
}

function DiaAberto({ de: d, hoje }: { de: Dia; hoje: Data }) {
  return (
    <section aria-live="polite" className="dia-aberto">
      <h2>{dataFalada(d.data, hoje)}</h2>
      <Cartao justo>
        {d.movimentos.length === 0 ? (
          <p className="texto-suave planejar-vazio">Nada neste dia.</p>
        ) : (
          <Lista>
            {d.movimentos.map((m, i) => {
              const para = endereco(m, d.data);
              return (
                <Linha
                  key={i}
                  titulo={m.descricao}
                  detalhe={m.atrasado ? <Etiqueta tom="ruim">Atrasado</Etiqueta> : m.realizado ? undefined : 'Previsto'}
                  fim={<Dinheiro valor={m.valor} sinal tom={m.valor > 0 ? 'entrada' : undefined} />}
                  {...(para ? { para, seta: true } : {})}
                />
              );
            })}
          </Lista>
        )}
      </Cartao>
      <Cartao>
        <Somas>
          <Soma rotulo={d.previsto ? 'Saldo previsto no fim do dia' : 'Saldo no fim do dia'} forte>
            <Dinheiro valor={d.saldo} tom={d.saldo < 0 ? 'saida' : undefined} />
          </Soma>
        </Somas>
      </Cartao>
      {d.previsto && d.data > hoje && <p className="texto-suave texto-pequeno">A previsão conta rendas, contas fixas, faturas e parcelas. <Link to="/planejamento?ver=previsao">Ver os próximos meses</Link></p>}
    </section>
  );
}
