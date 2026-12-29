import { Plus, Store } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros, consultas, useRota } from '../../api/consultas.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Categoria, RespostaDaRota } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDeIcone, BotaoDoTopo } from '../../ui/Botao.tsx';
import { IconeDeCategoria } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Abas, Cartao, Grade, Linha, Lista, Pagina, Pilha } from '../../ui/Pecas.tsx';
import { escolher } from '../../ui/Perguntas.tsx';
import { plural } from '../../util/texto.ts';
import { FolhaDaCategoria, NOMES_DOS_GRUPOS } from './FolhaDaCategoria.tsx';
import './categorias.css';

const VER = ['gastos', 'entradas', 'aprendidas'] as const;
type Ver = (typeof VER)[number];
const NOMES: Record<Ver, string> = { gastos: 'Gastos', entradas: 'Entradas', aprendidas: 'Aprendidas' };
type Janela = { de: Categoria } | { tipo: Categoria['tipo']; mae?: Categoria };

/** Categorias e o que o app aprendeu sobre cada lugar. */
export default function Categorias() {
  const consulta = useRota('listarCategorias');
  const [endereco] = useSearchParams();
  const ver = VER.find((v) => v === endereco.get('ver')) ?? 'gastos';
  const tipo = ver === 'entradas' ? 'receita' : 'despesa';
  const [janela, setJanela] = useState<Janela | null>(null);
  return (
    <Pagina titulo="Categorias" larga acoes={ver !== 'aprendidas' && <BotaoDoTopo icone={Plus} rotulo="Nova categoria" onClick={() => setJanela({ tipo })} />}>
      <Pilha folga={4}>
        <Abas rotulo="Mostrar" opcoes={VER.map((v) => ({ para: v === 'gastos' ? '/categorias' : `/categorias?ver=${v}`, rotulo: NOMES[v], atual: v === ver }))} />
        {ver === 'aprendidas' ? <Aprendidas /> : <Espera de={consulta} esqueleto={<Esqueleto linhas={8} />}>{(d) => <Arvore de={d.categorias.filter((c) => c.tipo === tipo)} abrir={setJanela} />}</Espera>}
      </Pilha>
      {janela && <FolhaDaCategoria key={'de' in janela ? janela.de.id : 'nova'} {...janela} aoFechar={() => setJanela(null)} />}
    </Pagina>
  );
}

function Arvore({ de: categorias, abrir }: { de: Categoria[]; abrir: (j: Janela) => void }) {
  const maes = categorias.filter((c) => c.maeId === null && !c.arquivada);
  const arquivadas = categorias.filter((c) => c.arquivada);
  const voltar = async (c: Categoria) => {
    try {
      await pedir('mudarCategoria', { parametros: { id: c.id }, corpo: { arquivada: false } });
      atualizarNumeros();
      avisar(`${c.nome} voltou para as categorias.`);
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <>
      <Grade minimo="19rem" folga={3}>
        {maes.map((m) => {
          const filhas = categorias.filter((c) => c.maeId === m.id && !c.arquivada);
          return (
            <Cartao key={m.id} className="ramo">
              <div className="ramo-topo">
                <button type="button" className="ramo-mae" onClick={() => abrir({ de: m })}>
                  <IconeDeCategoria de={m} />
                  <span>
                    <b>{m.nome}</b>
                    {m.grupo && <small>{NOMES_DOS_GRUPOS[m.grupo]}</small>}
                  </span>
                </button>
                <BotaoDeIcone icone={Plus} rotulo={`Nova categoria dentro de ${m.nome}`} tamanho="pequeno" onClick={() => abrir({ tipo: m.tipo, mae: m })} />
              </div>
              {filhas.length > 0 && (
                <div className="ramo-filhas">
                  {filhas.map((f) => (
                    <button key={f.id} type="button" className="ramo-filha" onClick={() => abrir({ de: f })}>
                      {f.nome}
                    </button>
                  ))}
                </div>
              )}
            </Cartao>
          );
        })}
      </Grade>
      {arquivadas.length > 0 && (
        <Cartao titulo="Fora de uso" justo>
          <Lista>
            {arquivadas.map((c) => (
              <Linha
                key={c.id}
                inicio={<IconeDeCategoria de={c} />}
                titulo={c.nome}
                acao={
                  <Botao pequeno onClick={() => void voltar(c)}>
                    Usar de novo
                  </Botao>
                }
              />
            ))}
          </Lista>
        </Cartao>
      )}
    </>
  );
}

type Regra = RespostaDaRota<'listarRegras'>['regras'][number];

/** Quando a pessoa corrige a categoria de um lugar, o app lembra na próxima. */
function Aprendidas() {
  const consulta = useRota('listarRegras');
  const refs = useReferencias();
  const mexer = async (r: Regra) => {
    const nome = refs.categoria(r.categoriaId)?.nome ?? 'essa categoria';
    const qual = await escolher({
      titulo: r.estabelecimento,
      opcoes: [
        { valor: 'aplicar', rotulo: `Pôr em ${nome} tudo o que já foi anotado`, detalhe: 'Muda também os gastos antigos deste lugar.' },
        { valor: 'esquecer', rotulo: 'Esquecer', detalhe: 'O app volta a sugerir pelo nome do lugar.', perigo: true },
      ],
    });
    if (!qual) return;
    try {
      if (qual === 'aplicar') {
        const { alterados } = await pedir('aplicarRegra', { corpo: { estabelecimento: r.estabelecimento, categoriaId: r.categoriaId } });
        atualizarNumeros();
        avisar(alterados > 0 ? `${plural(alterados, 'gasto mudou', 'gastos mudaram')} para ${nome}.` : 'Já estava tudo certo.');
      } else {
        await pedir('apagarRegra', { parametros: { id: r.id } });
        void consultas.invalidateQueries({ queryKey: ['listarRegras'] });
        avisar(`O app esqueceu ${r.estabelecimento}.`);
      }
    } catch (erro) {
      avisarErro(erro);
    }
  };
  return (
    <Espera de={consulta} esqueleto={<Esqueleto linhas={5} />}>
      {({ regras }) =>
        regras.length === 0 ? (
          <Vazio icone={Store} titulo="O app ainda não aprendeu nenhum lugar">
            Quando você muda a categoria de um gasto, o app guarda o nome do lugar e já acerta na próxima vez.
          </Vazio>
        ) : (
          <Cartao justo>
            <Lista>
              {regras.map((r) => (
                <Linha key={r.id} inicio={<IconeDeCategoria de={refs.categoria(r.categoriaId)} />} titulo={r.estabelecimento} detalhe={refs.categoria(r.categoriaId)?.nome} seta aoTocar={() => void mexer(r)} />
              ))}
            </Lista>
          </Cartao>
        )
      }
    </Espera>
  );
}
