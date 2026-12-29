import { ArrowRight, ChartColumn, Plus } from 'lucide-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { Analises as DadosDasAnalises } from '../../contrato/index.ts';
import { Colunas } from '../../graficos/Colunas.tsx';
import { Linhas } from '../../graficos/Linhas.tsx';
import { Ranking } from '../../graficos/Ranking.tsx';
import { Botao, BotaoLink } from '../../ui/Botao.tsx';
import { Segmentos } from '../../ui/Campos.tsx';
import { Destaque } from '../../ui/Destaque.tsx';
import { IconeDeCategoria, useDinheiro } from '../../ui/Dinheiro.tsx';
import { Espera, Esqueleto, Vazio } from '../../ui/Estados.tsx';
import { Cartao, ComLado, Linha, Lista, Pagina, TrocaDeMes } from '../../ui/Pecas.tsx';
import { DIAS, type Mes, mesCurto, mesDe, mesPorExtenso, nomeDoMes, somarMeses } from '../../util/datas.ts';
import { comMaiuscula, plural, semQuebrar } from '../../util/texto.ts';
import { abrirAnotar } from '../anotar/abrir.ts';
import './analises.css';

const MES = /^(?:19[7-9]\d|2[01]\d\d)-(?:0[1-9]|1[0-2])$/;
const PERIODOS = ['3', '6', '12'] as const;
type Periodo = (typeof PERIODOS)[number];

/** Para onde o dinheiro foi: por categoria, por mês, por lugar e por dia da semana. */
export default function Analises() {
  const [endereco, setEndereco] = useSearchParams();
  const atual = mesDe(useHoje());
  const pedido = endereco.get('mes');
  const mes = pedido && MES.test(pedido) ? pedido : atual;
  const periodo = PERIODOS.find((p) => p === endereco.get('meses')) ?? '6';
  const consulta = useRota('analises', { busca: { mes, meses: Number(periodo) } }, { manterAnterior: true });
  const mudar = (nome: string, valor: string, padrao: string) =>
    setEndereco(
      (antes) => {
        const novo = new URLSearchParams(antes);
        if (valor === padrao) novo.delete(nome);
        else novo.set(nome, valor);
        return novo;
      },
      { replace: true, preventScrollReset: true },
    );
  return (
    <Pagina titulo="Análises" larga>
      <Espera de={consulta} esqueleto={<Esqueleto alto linhas={5} />}>
        {(d) => (
          <Conteudo
            de={d}
            troca={<TrocaDeMes mes={mes} atual={atual} aoMudar={(m) => mudar('mes', m, atual)} />}
            periodo={<Segmentos rotulo="Período" opcoes={PERIODOS.map((p) => ({ valor: p, rotulo: `${p} meses` }))} valor={periodo} aoMudar={(p: Periodo) => mudar('meses', p, '6')} />}
            trocando={consulta.isPlaceholderData}
          />
        )}
      </Espera>
    </Pagina>
  );
}

const temAlgo = (m: DadosDasAnalises['evolucao'][number]) => m.gastos !== 0 || m.entradas !== 0;

function Conteudo({ de: d, troca, periodo, trocando }: { de: DadosDasAnalises; troca: ReactNode; periodo: ReactNode; trocando: boolean }) {
  // Meses de antes de a pessoa começar a usar o app só ocupariam espaço.
  const comeco = Math.max(0, d.evolucao.findIndex(temAlgo));
  const meses = d.evolucao.slice(comeco);
  const vazio = d.gastos.total === 0 && d.categorias.length === 0;
  return (
    <div className="analises" aria-busy={trocando || undefined}>
      <ComLado
        direita
        lado={
          <>
            {troca}
            <EmPalavras de={d} />
          </>
        }
        fim={
          <>
            {!vazio && <Acumulado de={d} />}
            {meses.some(temAlgo) && <Evolucao meses={meses} periodo={periodo} />}
            {!vazio && <DiaDaSemana de={d} />}
          </>
        }
      >
        {vazio ? (
          <Vazio
            icone={ChartColumn}
            titulo={`Nenhum gasto em ${nomeDoMes(d.mes)}`}
            acao={
              <Botao jeito="principal" icone={Plus} onClick={() => abrirAnotar()}>
                Anotar um gasto
              </Botao>
            }
          >
            Quando você anotar, aqui aparece para onde o dinheiro foi.
          </Vazio>
        ) : (
          <>
            <PorCategoria de={d} comeco={comeco} meses={meses.map((m) => m.mes)} />
            <Lugares de={d} />
          </>
        )}
      </ComLado>
    </div>
  );
}

/** O mês contado em frases. As frases vêm prontas do servidor. */
function EmPalavras({ de: d }: { de: DadosDasAnalises }) {
  const texto = useDinheiro();
  const escondido = texto(1).includes('•');
  return (
    <>
      <Destaque rotulo={`Gastos de ${nomeDoMes(d.mes)}`} valor={d.gastos.total} />
      {!escondido && d.resumo.length > 1 && (
        <ul className="em-palavras">
          {d.resumo.map((f) => (
            <li key={f}>{semQuebrar(f)}</li>
          ))}
        </ul>
      )}
    </>
  );
}

function PorCategoria({ de: d, comeco, meses }: { de: DadosDasAnalises; comeco: number; meses: Mes[] }) {
  const refs = useReferencias();
  const texto = useDinheiro();
  const antes = nomeDoMes(somarMeses(d.mes, -1));
  // No primeiro mês de uso não existe mês anterior: a frase se repetiria em toda categoria.
  const semAntes = !d.evolucao.find((m) => m.mes === somarMeses(d.mes, -1))?.gastos;
  const comparar = (total: number, anterior: number) => {
    if (semAntes) return undefined;
    if (anterior === 0) return `Nada em ${antes}`;
    const dif = total - anterior;
    return dif === 0 ? `Igual a ${antes}` : `${texto(Math.abs(dif))} ${dif > 0 ? 'a mais' : 'a menos'} que em ${antes}`;
  };
  return (
    <Cartao titulo="Por categoria" justo>
      <Ranking
        itens={d.categorias.map((c) => {
          const mae = refs.categoria(c.categoriaId);
          const nome = mae?.nome ?? 'Sem categoria';
          const linha = d.evolucaoPorCategoria.find((e) => e.categoriaId === c.categoriaId)?.totais.slice(comeco);
          const filhas = c.filhas.filter((f) => f.total !== 0);
          return {
            chave: c.categoriaId ?? 'sem',
            nome,
            valor: c.total,
            inicio: <IconeDeCategoria de={mae} />,
            parte: `${Math.round(c.porcentagem)}%`,
            detalhe: comparar(c.total, c.mesAnterior),
            dentro: () => (
              <>
                {filhas.length > 0 && !(filhas.length === 1 && filhas[0]?.categoriaId === c.categoriaId) && (
                  <Ranking
                    itens={filhas.map((f) => ({
                      chave: f.categoriaId ?? 'sem',
                      nome: f.categoriaId === c.categoriaId ? `${nome}, sem subcategoria` : (refs.categoria(f.categoriaId)?.nome ?? 'Sem categoria'),
                      valor: f.total,
                      parte: `${Math.round(f.porcentagem)}%`,
                    }))}
                  />
                )}
                {linha && linha.length > 1 && (
                  <Colunas resumo={`Gasto com ${nome} em cada mês.`} rotulos={meses.map((m) => mesCurto(m))} nomes={meses.map((m) => comMaiuscula(mesPorExtenso(m)))} series={[{ nome, cor: 'a', valores: linha }]} altura={150} />
                )}
                <BotaoLink to={`/gastos?mes=${d.mes}&categoriaId=${c.categoriaId ?? 'sem'}`} jeito="discreto" pequeno icone={ArrowRight}>
                  Ver os gastos
                </BotaoLink>
              </>
            ),
          };
        })}
      />
    </Cartao>
  );
}

function Lugares({ de: d }: { de: DadosDasAnalises }) {
  const texto = useDinheiro();
  if (d.estabelecimentos.length === 0) return null;
  return (
    <Cartao titulo="Onde mais gastou" justo>
      <Lista>
        {d.estabelecimentos.map((l) => (
          <Linha key={l.chave} titulo={l.nome} detalhe={plural(l.quantidade, 'vez', 'vezes')} fim={texto(l.total)} para={`/gastos?mes=${d.mes}&busca=${encodeURIComponent(l.nome.slice(0, 80))}`} seta />
        ))}
      </Lista>
    </Cartao>
  );
}

function Acumulado({ de: d }: { de: DadosDasAnalises }) {
  const { atual, anterior } = d.acumulado;
  const antes = somarMeses(d.mes, -1);
  const dias = Math.max(atual.length, anterior.length);
  const ate = (lista: number[]) => Array.from({ length: dias }, (_, i) => lista[i] ?? null);
  const temAntes = anterior.some((v) => v !== 0);
  return (
    <Cartao titulo="Dia a dia, somando">
      <Linhas
        resumo={`Gasto somado dia a dia em ${nomeDoMes(d.mes)}${temAntes ? `, comparado com ${nomeDoMes(antes)}` : ''}.`}
        eixo="Dia"
        rotulos={Array.from({ length: dias }, (_, i) => String(i + 1))}
        nomes={Array.from({ length: dias }, (_, i) => `Até o dia ${i + 1}`)}
        series={[{ nome: comMaiuscula(nomeDoMes(d.mes)), cor: 'a', valores: ate(atual) }, ...(temAntes ? [{ nome: comMaiuscula(nomeDoMes(antes)), cor: 'fundo' as const, valores: ate(anterior) }] : [])]}
        inicial={Math.max(0, atual.length - 1)}
        rotulo={28}
      />
    </Cartao>
  );
}

function Evolucao({ meses, periodo }: { meses: DadosDasAnalises['evolucao']; periodo: ReactNode }) {
  // Uma coluna sozinha não compara nada.
  if (meses.length < 2) {
    return (
      <Cartao titulo="Mês a mês">
        <p className="texto-suave">Este é o seu primeiro mês por aqui. No próximo, os dois aparecem lado a lado.</p>
      </Cartao>
    );
  }
  return (
    <Cartao titulo="Mês a mês" className="analises-evolucao">
      {periodo}
      <Colunas
        resumo="Gastos e entradas de cada mês."
        rotulos={meses.map((m) => mesCurto(m.mes))}
        nomes={meses.map((m) => comMaiuscula(mesPorExtenso(m.mes)))}
        series={[
          { nome: 'Gastos', cor: 'a', valores: meses.map((m) => m.gastos) },
          { nome: 'Entradas', cor: 'b', valores: meses.map((m) => m.entradas) },
        ]}
        extras={[{ nome: 'Sobra', valores: meses.map((m) => m.sobra) }]}
      />
    </Cartao>
  );
}

function DiaDaSemana({ de: d }: { de: DadosDasAnalises }) {
  const maior = d.porDiaDaSemana.indexOf(Math.max(...d.porDiaDaSemana));
  return (
    <Cartao titulo="Em que dia da semana">
      <Colunas
        resumo={`Gasto de ${nomeDoMes(d.mes)} somado por dia da semana.`}
        eixo="Dia"
        rotulos={['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']}
        nomes={DIAS.map(comMaiuscula)}
        series={[{ nome: 'Gastos', cor: 'a', valores: d.porDiaDaSemana }]}
        inicial={maior}
        altura={170}
      />
    </Cartao>
  );
}
