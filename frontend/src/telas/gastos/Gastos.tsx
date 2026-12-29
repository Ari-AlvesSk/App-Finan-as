import { CheckCheck, ChevronDown, CircleCheck, ListChecks, Plus, ReceiptText, Search, SearchX, SlidersHorizontal, Tag, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { pedir } from '../../api/cliente.ts';
import { atualizarNumeros } from '../../api/consultas.ts';
import { useHoje } from '../../api/pessoa.ts';
import { useReferencias } from '../../api/referencias.ts';
import type { CorpoDaRota, Lancamento, OcorrenciaPrevista } from '../../contrato/index.ts';
import { avisar, avisarErro } from '../../ui/Avisos.tsx';
import { Botao, BotaoDoTopo } from '../../ui/Botao.tsx';
import { CampoDeTexto, Chip, Marcador } from '../../ui/Campos.tsx';
import { Dinheiro, DinheiroGrande } from '../../ui/Dinheiro.tsx';
import { FolhaDeCategorias } from '../../ui/Escolhas.tsx';
import { Espera, Vazio } from '../../ui/Estados.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { BarraSolta, Numero, Pagina, Trecho, TrocaDeMes } from '../../ui/Pecas.tsx';
import { type Data, dataFalada, mesDe, mesPorExtenso } from '../../util/datas.ts';
import { useDepoisDeDigitar } from '../../util/demora.ts';
import { plural } from '../../util/texto.ts';
import { Esperando } from '../anotar/Esperando.tsx';
import { abrirAnotar } from '../anotar/abrir.ts';
import { FolhaDaPrevista } from './FolhaDaPrevista.tsx';
import { FolhaDeFiltros } from './FolhaDeFiltros.tsx';
import { FolhaDoLancamento } from './FolhaDoLancamento.tsx';
import { LinhaDaPrevista, LinhaDeLancamento } from './LinhaDeLancamento.tsx';
import { avisarApagado } from './apagar.ts';
import { type Filtros, useFiltros } from './filtros.ts';
import { type Dia, useDias, useLista } from './usarLista.ts';
import './gastos.css';

export default function Gastos() {
  const hoje = useHoje();
  const refs = useReferencias();
  const { filtros, mes, quantos, mudar, limpar, busca } = useFiltros(hoje);
  const lista = useLista(busca);
  const dias = useDias(lista.data?.pages);
  const [filtrando, setFiltrando] = useState(false);
  const [aberto, setAberto] = useState<Lancamento | null>(null);
  const [prevista, setPrevista] = useState<OcorrenciaPrevista | null>(null);
  const [marcados, setMarcados] = useState<ReadonlySet<string> | null>(null);
  const resumo = lista.data?.pages[0]?.resumo;
  const temFiltro = quantos > 0 || !!filtros.busca;

  // Trocou o filtro ou o mês: o que estava marcado pode nem estar mais na tela.
  const chave = JSON.stringify(busca);
  const [vista, setVista] = useState(chave);
  if (vista !== chave) {
    setVista(chave);
    if (marcados) setMarcados(new Set());
  }

  // O que ainda vai acontecer fica recolhido em cima: a lista começa em hoje.
  const futuros = dias.filter((d) => d.data > hoje).reverse();
  const passados = dias.filter((d) => d.data <= hoje);
  const umDia = (d: Dia) => <DiaDaLista key={d.data} dia={d} hoje={hoje} marcados={marcados} aoMarcar={setMarcados} aoAbrir={setAberto} aoAbrirPrevista={setPrevista} />;

  /** Pílula que liga um filtro de uma vez. Tocar de novo desliga. */
  const rapido = (f: Pick<Filtros, 'tipo' | 'situacao'>) => {
    const ligado = filtros.tipo === f.tipo && filtros.situacao === f.situacao;
    return { ligado, onClick: () => mudar({ tipo: undefined, situacao: undefined, ...(ligado ? {} : f) }) };
  };
  return (
    <Pagina
      titulo="Gastos"
      larga
      acoes={
        <BotaoDoTopo
          icone={marcados ? X : ListChecks}
          rotulo={marcados ? 'Parar de marcar' : 'Marcar vários'}
          onClick={() => setMarcados(marcados ? null : new Set())}
        />
      }
    >
      <div className="gastos">
        <div className="gastos-controles">
        {mes ? <TrocaDeMes mes={mes} atual={mesDe(hoje)} aoMudar={(m) => mudar({ mes: m })} /> : null}
        <Busca valor={filtros.busca ?? ''} aoMudar={(t) => mudar({ busca: t })} />
        <div className="chips chips-soltas" role="group" aria-label="Filtros">
          <Chip icone={SlidersHorizontal} ligado={quantos > 0} onClick={() => setFiltrando(true)} aria-haspopup="dialog">
            {quantos > 0 ? `Filtros (${quantos})` : 'Filtros'}
          </Chip>
          <Chip {...rapido({ tipo: 'despesa', situacao: 'pendente' })}>Falta pagar</Chip>
          <Chip {...rapido({ situacao: 'na_fatura' })}>No cartão</Chip>
          <Chip {...rapido({ tipo: 'receita' })}>Entradas</Chip>
          <Chip ligado={mes === null} onClick={() => mudar({ mes: mes === null ? undefined : 'todos' })}>
            Todos os meses
          </Chip>
          {(temFiltro || mes === null) && (
            <Chip icone={X} onClick={limpar}>
              Limpar
            </Chip>
          )}
        </div>

        {resumo && resumo.quantidade > 0 && (
          <div className="gastos-resumo">
            <Numero rotulo="Saiu">
              <DinheiroGrande valor={resumo.saidas} />
            </Numero>
            <Numero rotulo="Entrou">
              <DinheiroGrande valor={resumo.entradas} />
            </Numero>
            <p className="texto-suave">{plural(resumo.quantidade, 'anotação', 'anotações')}</p>
          </div>
        )}
        </div>

        <Esperando />
        <Espera de={lista}>
          {() =>
            dias.length === 0 ? (
              temFiltro ? (
                <Vazio icone={SearchX} titulo="Nada com esses filtros" acao={<Botao onClick={limpar}>Limpar filtros</Botao>}>
                  {mes ? `Procurei só em ${mesPorExtenso(mes)}.` : 'Procurei em todos os meses.'}
                </Vazio>
              ) : (
                <Vazio
                  icone={ReceiptText}
                  titulo={mes ? `Nada anotado em ${mesPorExtenso(mes)}` : 'Nada anotado ainda'}
                  acao={
                    <Botao jeito="principal" icone={Plus} onClick={() => abrirAnotar()}>
                      Anotar o primeiro
                    </Botao>
                  }
                >
                  Leva poucos segundos: o valor e no que foi.
                </Vazio>
              )
            ) : (
              <div className={lista.isPlaceholderData ? 'gastos-dias gastos-trocando' : 'gastos-dias'}>
                {futuros.length > 0 && (
                  <details key={`${mes}${passados.length === 0 || temFiltro}`} className="gastos-futuros" open={passados.length === 0 || temFiltro || marcados !== null}>
                    <summary>
                      <span>
                        <b>Próximos dias</b>
                        <small>{plural(futuros.reduce((n, d) => n + d.itens.length + d.previstas.length, 0), 'item ainda vai acontecer', 'itens ainda vão acontecer')}</small>
                      </span>
                      <Icone de={ChevronDown} tamanho="pequeno" />
                    </summary>
                    <div className="gastos-dias">{futuros.map(umDia)}</div>
                  </details>
                )}
                {passados.map(umDia)}
                <MostrarMais tem={lista.hasNextPage} ocupado={lista.isFetchingNextPage} pedir={() => void lista.fetchNextPage()} />
              </div>
            )
          }
        </Espera>
      </div>

      {marcados && <BarraDeMarcados ids={marcados} itens={dias.flatMap((d) => d.itens)} aoMudar={setMarcados} aoTerminar={() => setMarcados(null)} />}
      <FolhaDeFiltros aberta={filtrando} aoFechar={() => setFiltrando(false)} filtros={filtros} aplicar={mudar} />
      {aberto && refs.prontas && <FolhaDoLancamento key={aberto.id} de={aberto} aoFechar={() => setAberto(null)} />}
      {prevista && refs.prontas && <FolhaDaPrevista key={`${prevista.recorrenciaId}${prevista.ocorrencia}`} de={prevista} aoFechar={() => setPrevista(null)} />}
    </Pagina>
  );
}

/** A lista só muda quando a pessoa para de digitar: a busca não trava. */
function Busca({ valor, aoMudar }: { valor: string; aoMudar: (t: string) => void }) {
  const [texto, setTexto] = useState(valor);
  const [ultimo, setUltimo] = useState(valor);
  // O filtro foi limpo por outro botão.
  if (valor !== ultimo) {
    setUltimo(valor);
    if (valor !== texto.trim()) setTexto(valor);
  }
  const parado = useDepoisDeDigitar(texto, 350);
  const mudar = useRef(aoMudar);
  useEffect(() => {
    mudar.current = aoMudar;
  });
  useEffect(() => {
    if (parado.trim() !== valor) mudar.current(parado.trim());
    // Só quando a digitação para: `valor` muda por consequência.
  }, [parado]);
  return <CampoDeTexto rotulo="Buscar" semRotulo type="search" enterKeyHint="search" icone={Search} placeholder="Buscar" maxLength={80} valor={texto} aoMudar={setTexto} />;
}

interface PropsDoDia {
  dia: Dia;
  hoje: Data;
  marcados: ReadonlySet<string> | null;
  aoMarcar: (m: ReadonlySet<string>) => void;
  aoAbrir: (l: Lancamento) => void;
  aoAbrirPrevista: (p: OcorrenciaPrevista) => void;
}
function DiaDaLista({ dia, hoje, marcados, aoMarcar, aoAbrir, aoAbrirPrevista }: PropsDoDia) {
  const trocar = (id: string) => {
    const novos = new Set(marcados);
    if (!novos.delete(id)) novos.add(id);
    aoMarcar(novos);
  };
  return (
    <Trecho nome={dataFalada(dia.data, hoje)} fim={dia.itens.length > 0 && dia.total !== 0 && <Dinheiro valor={dia.total} sinal />}>
      {!marcados && dia.previstas.map((p) => <LinhaDaPrevista key={`${p.recorrenciaId}${p.ocorrencia}`} de={p} hoje={hoje} aoTocar={() => aoAbrirPrevista(p)} />)}
      {dia.itens.map((l) => (
        <LinhaDeLancamento
          key={l.id}
          de={l}
          hoje={hoje}
          aoTocar={() => (marcados ? trocar(l.id) : aoAbrir(l))}
          inicio={marcados && <Marcador rotulo={`Marcar ${l.descricao}`} semRotulo ligado={marcados.has(l.id)} aoMudar={() => undefined} tabIndex={-1} />}
        />
      ))}
    </Trecho>
  );
}

/** Carrega mais sozinho quando o fim da lista aparece. O botão fica para quem usa teclado. */
function MostrarMais({ tem, ocupado, pedir: carregar }: { tem: boolean; ocupado: boolean; pedir: () => void }) {
  const alvo = useRef<HTMLDivElement>(null);
  const fazer = useRef(carregar);
  useEffect(() => {
    fazer.current = carregar;
  });
  useEffect(() => {
    if (!tem || !alvo.current) return;
    const olho = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && fazer.current(), { rootMargin: '600px' });
    olho.observe(alvo.current);
    return () => olho.disconnect();
  }, [tem]);
  if (!tem) return null;
  return (
    <div ref={alvo} className="texto-centro">
      <Botao onClick={carregar} ocupado={ocupado}>
        Mostrar mais
      </Botao>
    </div>
  );
}

/** O que fazer com tudo o que está marcado. */
function BarraDeMarcados({ ids, itens, aoMudar, aoTerminar }: { ids: ReadonlySet<string>; itens: Lancamento[]; aoMudar: (m: ReadonlySet<string>) => void; aoTerminar: () => void }) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [categorias, setCategorias] = useState(false);
  const escolhidos = itens.filter((l) => ids.has(l.id));
  const pendentes = escolhidos.filter((l) => l.situacao === 'pendente');
  const aConferir = escolhidos.filter((l) => l.revisar);
  const gastos = escolhidos.filter((l) => l.tipo === 'despesa');
  const entradas = escolhidos.filter((l) => l.tipo === 'receita');
  // Categoria de gasto e de entrada são listas diferentes: só dá para trocar um tipo por vez.
  const tipo = gastos.length > 0 && entradas.length === 0 ? 'despesa' : entradas.length > 0 && gastos.length === 0 ? 'receita' : null;
  const fazer = async (nome: string, alvo: Lancamento[], acao: CorpoDaRota<'mudarVariosLancamentos'>['acao'], texto: (n: number) => string) => {
    setOcupado(nome);
    try {
      let alterados = 0;
      let desfazerId: string | null = null;
      // A API aceita até 200 por vez.
      for (let i = 0; i < alvo.length; i += 200) {
        const r = await pedir('mudarVariosLancamentos', { corpo: { ids: alvo.slice(i, i + 200).map((l) => l.id), acao } });
        alterados += r.alterados;
        desfazerId = alvo.length <= 200 ? r.desfazerId : null;
      }
      atualizarNumeros();
      aoTerminar();
      if (acao.tipo === 'apagar') avisarApagado({ quantidade: alterados, desfazerId });
      else avisar(texto(alterados));
    } catch (erro) {
      avisarErro(erro);
    } finally {
      setOcupado(null);
    }
  };
  const todos = itens.length > 0 && ids.size === itens.length;
  return (
    <BarraSolta rotulo="Ações para os marcados">
      <p>
        <b aria-live="polite">{ids.size === 0 ? 'Toque para marcar' : plural(ids.size, 'marcado', 'marcados')}</b>
        <button type="button" onClick={() => aoMudar(todos ? new Set() : new Set(itens.map((l) => l.id)))}>
          {todos ? 'Desmarcar todos' : 'Marcar todos'}
        </button>
      </p>
      <div className="barra-solta-acoes">
        {pendentes.length > 0 && (
          <Botao pequeno icone={CircleCheck} ocupado={ocupado === 'pagar'} onClick={() => fazer('pagar', pendentes, { tipo: 'pagar' }, (n) => `${plural(n, 'marcado como pago', 'marcados como pagos')}.`)}>
            Já paguei
          </Botao>
        )}
        {aConferir.length > 0 && (
          <Botao pequeno icone={CheckCheck} ocupado={ocupado === 'conferir'} onClick={() => fazer('conferir', aConferir, { tipo: 'conferir' }, (n) => `${plural(n, 'conferido', 'conferidos')}.`)}>
            Está certo
          </Botao>
        )}
        <Botao pequeno icone={Tag} disabled={tipo === null} ocupado={ocupado === 'categorizar'} onClick={() => setCategorias(true)}>
          Categoria
        </Botao>
        <Botao pequeno jeito="perigo" icone={Trash2} disabled={escolhidos.length === 0} ocupado={ocupado === 'apagar'} onClick={() => fazer('apagar', escolhidos, { tipo: 'apagar' }, () => '')}>
          Apagar
        </Botao>
      </div>
      {tipo && (
        <FolhaDeCategorias
          aberta={categorias}
          aoFechar={() => setCategorias(false)}
          tipo={tipo}
          valor={null}
          titulo={`Categoria para ${plural(tipo === 'despesa' ? gastos.length : entradas.length, 'item', 'itens')}`}
          aoEscolher={(categoriaId) => void fazer('categorizar', tipo === 'despesa' ? gastos : entradas, { tipo: 'categorizar', categoriaId }, (n) => `Categoria trocada em ${plural(n, 'item', 'itens')}.`)}
        />
      )}
    </BarraSolta>
  );
}
