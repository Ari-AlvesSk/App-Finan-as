import { ListChecks, Target } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { useRota } from '../../api/consultas.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { RespostaDaRota } from '../../contrato/index.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { IconeDeCategoria, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Barra, Cartao, ComLado, Linha, Lista, Pilha, TrocaDeMes } from '../../ui/Pecas.tsx';
import { nomeDoMes } from '../../util/datas.ts';
import { FolhaDoLimite, MontarLimites } from './FolhaDoLimite.tsx';
import type { PropsDaParte } from './Planejamento.tsx';

export type DadosDoPlano = RespostaDaRota<'planejamento'>;
type Uso = NonNullable<DadosDoPlano['limiteGeral']>;

/** Quanto ainda dá para gastar no mês, no total e em cada categoria. */
export function Limites({ mes, atual, mudarMes }: PropsDaParte) {
  const consulta = useRota('planejamento', { busca: mes === atual ? {} : { mes } }, { manterAnterior: true });
  return (
    <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
      {(d) => <Conteudo de={d} troca={<TrocaDeMes mes={mes} atual={atual} aoMudar={mudarMes} />} />}
    </Espera>
  );
}

function Conteudo({ de: d, troca }: { de: DadosDoPlano; troca: ReactNode }) {
  const refs = useReferencias();
  const texto = useDinheiro();
  // undefined: fechada. null: o limite do mês inteiro.
  const [mudando, setMudando] = useState<string | null | undefined>(undefined);
  const [montando, setMontando] = useState(false);
  const geral = d.limiteGeral;
  const comLimite = new Set(d.limites.map((l) => l.categoriaId));
  const livres = d.gastoPorCategoria.filter((g) => g.categoriaId !== null && !comLimite.has(g.categoriaId) && (g.total > 0 || g.mediaTresMeses > 0));
  return (
    <ComLado
      lado={
        <>
          {troca}
          {geral ? (
            <>
              <Destaque rotulo={geral.resta >= 0 ? 'Ainda pode gastar no mês' : 'Passou do limite do mês'} valor={geral.resta} depois={`Limite de ${texto(geral.limite)}. Já foram ${texto(geral.gasto)}, contando o que falta pagar.`} />
              <Barra porcentagem={geral.porcentagem} alerta={geral.alerta} rotulo="Quanto do limite do mês já foi" />
              <Botao icone={Target} onClick={() => setMudando(null)}>
                Mudar limite do mês
              </Botao>
            </>
          ) : (
            <Vazio
              icone={Target}
              titulo="Quanto você quer gastar por mês?"
              acao={
                <Botao jeito="principal" onClick={() => setMudando(null)}>
                  Pôr um limite
                </Botao>
              }
            >
              O app avisa quando chegar perto. Em {nomeDoMes(d.mes)} já foram {texto(d.gastos.total)}.
            </Vazio>
          )}
        </>
      }
    >
      <Pilha folga={4}>
        <Cartao
          titulo="Por categoria"
          justo
          acao={
            <Botao jeito="discreto" pequeno icone={ListChecks} onClick={() => setMontando(true)}>
              Montar todos
            </Botao>
          }
        >
          {d.limites.length === 0 ? (
            <p className="texto-suave planejar-vazio">Nenhuma categoria com limite. Comece pelas que mais pesam, como mercado e comer fora.</p>
          ) : (
            <div className="limites">
              {d.limites.map((l) => {
                const c = refs.categoria(l.categoriaId);
                return (
                  <button key={l.categoriaId} type="button" className="limite" onClick={() => setMudando(l.categoriaId)}>
                    <IconeDeCategoria de={c} />
                    <span className="limite-meio">
                      <span className="limite-topo">
                        <b>{c?.nome ?? 'Categoria'}</b>
                        <span className="numero">{texto(l.gasto)}</span>
                      </span>
                      <Barra porcentagem={l.porcentagem} alerta={l.alerta} rotulo={`Quanto do limite de ${c?.nome ?? 'categoria'} já foi`} />
                      <span className="limite-topo texto-suave texto-pequeno">
                        <Resta de={l} />
                        <span>de {texto(l.limite)}</span>
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </Cartao>
        {livres.length > 0 && (
          <Cartao titulo="Sem limite" justo>
            <Lista>
              {livres.map((g) => (
                <Linha
                  key={g.categoriaId}
                  inicio={<IconeDeCategoria de={refs.categoria(g.categoriaId)} />}
                  titulo={refs.categoria(g.categoriaId)?.nome ?? 'Categoria'}
                  detalhe={g.mediaTresMeses > 0 ? `Média de ${texto(g.mediaTresMeses)}` : `${texto(g.total)} neste mês`}
                  acao={
                    <Botao pequeno aria-label={`Pôr limite em ${refs.categoria(g.categoriaId)?.nome ?? 'categoria'}`} onClick={() => setMudando(g.categoriaId)}>
                      Pôr limite
                    </Botao>
                  }
                />
              ))}
            </Lista>
          </Cartao>
        )}
      </Pilha>
      {mudando !== undefined && <FolhaDoLimite key={mudando ?? 'mes'} de={d} categoriaId={mudando} aoFechar={() => setMudando(undefined)} />}
      {montando && <MontarLimites de={d} aoFechar={() => setMontando(false)} />}
    </ComLado>
  );
}

function Resta({ de: l }: { de: Uso }) {
  const texto = useDinheiro();
  if (l.resta < 0) return <span className="numero-saida">Passou {texto(-l.resta)}</span>;
  return <span>{l.resta === 0 ? 'Chegou no limite' : `Restam ${texto(l.resta)}`}</span>;
}
