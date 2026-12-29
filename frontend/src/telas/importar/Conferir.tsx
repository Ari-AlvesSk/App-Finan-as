import { ArrowDownToLine, ArrowUpDown, CircleCheck, CreditCard, ListX, Undo2 } from 'lucide-react';
import { type Dispatch, memo, useCallback, useId, useMemo, useState } from 'react';
import { useHoje } from '../../api/pessoa.ts';
import { type Referencias, useReferencias } from '../../api/referencias.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeTexto, Chip, Interruptor, Marcador, Seletor } from '../../ui/Campos.tsx';
import { Dinheiro, DinheiroGrande, IconeDeCategoria, useDinheiro } from '../../ui/Dinheiro.tsx';
import { CampoDeCategoria } from '../../ui/Escolhas.tsx';
import { Vazio } from '../../ui/Estados.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { BarraSolta, Cartao, Etiqueta, Fila, Grade, Linha, Lista, Numero, Pilha, Recado, Soma, Somas } from '../../ui/Pecas.tsx';
import { type Data, dataCurta, dataInteira } from '../../util/datas.ts';
import { plural, semQuebrar } from '../../util/texto.ts';
import { EscolhaDaFatura } from '../anotar/pecas.tsx';
import { type Acao, type LinhaRevisada, iguais, somaDaFatura, somarMarcadas } from './revisao.ts';

type Filtro = 'todas' | 'marcadas' | 'fora' | 'sem_categoria';
const SERVE: Record<Filtro, (l: LinhaRevisada) => boolean> = {
  todas: () => true,
  marcadas: (l) => l.marcada,
  fora: (l) => !l.marcada,
  sem_categoria: (l) => l.marcada && l.tipo !== 'pagamento_fatura' && l.categoriaId === null,
};
const POR_VEZ = 100;

interface Props {
  linhas: LinhaRevisada[];
  mudar: Dispatch<Acao>;
  /** Fatura lida de PDF: os valores escritos fora das compras, para bater a soma. */
  totais: readonly number[];
  ehFatura: boolean;
  importando: boolean;
  analisando: boolean;
  aoTrocarSinais: () => void;
  aoImportar: () => void;
}

/** Terceiro passo: a pessoa vê cada linha antes de entrar no app. */
export function Conferir({ linhas, mudar, totais, ehFatura, importando, analisando, aoTrocarSinais, aoImportar }: Props) {
  const refs = useReferencias();
  const hoje = useHoje();
  const texto = useDinheiro();
  const [filtro, setFiltro] = useState<Filtro>('todas');
  const [limite, setLimite] = useState(POR_VEZ);
  const [aberta, setAberta] = useState<number | null>(null);
  const soma = useMemo(() => somarMarcadas(linhas), [linhas]);
  const quantas = useMemo(() => ({ fora: linhas.length - soma.quantas, sem_categoria: linhas.filter(SERVE.sem_categoria).length }), [linhas, soma]);
  const mostradas = linhas.filter(SERVE[filtro]);
  const doArquivo = ehFatura ? somaDaFatura(linhas) : null;
  const marcar = useCallback((indice: number, marcada: boolean) => mudar({ fazer: 'marcar', indices: new Set([indice]), marcada }), [mudar]);
  const linhaAberta = aberta === null ? undefined : linhas.find((l) => l.indice === aberta);
  const todasMarcadas = mostradas.length > 0 && mostradas.every((l) => l.marcada);

  const pilula = (qual: Filtro, nome: string, n: number) =>
    (n > 0 || qual === filtro) && (
      <Chip
        ligado={filtro === qual}
        onClick={() => {
          setFiltro(qual);
          setLimite(POR_VEZ);
        }}
      >
        {`${nome} (${n.toLocaleString('pt-BR')})`}
      </Chip>
    );
  return (
    <Pilha folga={4} className="conferir">
      <Grade minimo="9rem" folga={3}>
        <Cartao>
          <Numero rotulo="Gastos">
            <DinheiroGrande valor={soma.saidas} />
          </Numero>
        </Cartao>
        <Cartao>
          <Numero rotulo="Entradas">
            <DinheiroGrande valor={soma.entradas} sinal />
          </Numero>
        </Cartao>
      </Grade>
      {doArquivo !== null &&
        (totais.includes(doArquivo) ? (
          <Recado tom="bom" icone={CircleCheck}>
            {semQuebrar(`As compras somam ${texto(doArquivo)}, igual ao total escrito na fatura.`)}
          </Recado>
        ) : (
          <Recado>{semQuebrar(`As compras deste arquivo somam ${texto(doArquivo)}. Compare com o total da sua fatura.`)}</Recado>
        ))}
      <div className="chips" role="group" aria-label="Mostrar">
        {pilula('todas', 'Todas', linhas.length)}
        {pilula('marcadas', 'Vão entrar', soma.quantas)}
        {pilula('fora', 'Ficam de fora', quantas.fora)}
        {pilula('sem_categoria', 'Sem categoria', quantas.sem_categoria)}
      </div>
      <Fila entre>
        <Botao pequeno jeito="discreto" disabled={mostradas.length === 0} onClick={() => mudar({ fazer: 'marcar', indices: new Set(mostradas.map((l) => l.indice)), marcada: !todasMarcadas })}>
          {todasMarcadas ? 'Desmarcar todas' : 'Marcar todas'}
        </Botao>
        <Botao pequeno jeito="discreto" icone={ArrowUpDown} title="Gastos viram entradas e entradas viram gastos" ocupado={analisando} onClick={aoTrocarSinais}>
          Trocar sinais
        </Botao>
      </Fila>
      {mostradas.length === 0 ? (
        <Vazio icone={ListX} titulo="Nenhuma linha aqui" />
      ) : (
        <Cartao justo>
          <Lista rotulo="Linhas do arquivo">
            {mostradas.slice(0, limite).map((l) => (
              <LinhaDoArquivo key={l.indice} de={l} hoje={hoje} refs={refs} aoMarcar={marcar} aoAbrir={setAberta} />
            ))}
          </Lista>
        </Cartao>
      )}
      {mostradas.length > limite && (
        <Botao largo onClick={() => setLimite(limite + POR_VEZ)}>
          {`Mostrar mais (faltam ${(mostradas.length - limite).toLocaleString('pt-BR')})`}
        </Botao>
      )}
      <BarraSolta rotulo="Importar">
        <Botao jeito="principal" largo icone={ArrowDownToLine} disabled={soma.quantas === 0} ocupado={importando} onClick={aoImportar}>
          {soma.quantas === 0 ? 'Marque o que quer importar' : `Importar ${plural(soma.quantas, 'linha', 'linhas')}`}
        </Botao>
      </BarraSolta>
      {linhaAberta && <FolhaDaLinha key={linhaAberta.indice} de={linhaAberta} linhas={linhas} mudar={mudar} aoFechar={() => setAberta(null)} />}
    </Pilha>
  );
}

const LinhaDoArquivo = memo(function LinhaDoArquivo({ de: l, hoje, refs, aoMarcar, aoAbrir }: { de: LinhaRevisada; hoje: Data; refs: Referencias; aoMarcar: (indice: number, marcada: boolean) => void; aoAbrir: (indice: number) => void }) {
  const categoria = refs.categoria(l.categoriaId);
  const oQue = !l.marcada && l.aviso ? l.aviso : l.tipo === 'pagamento_fatura' ? (refs.cartao(l.fatura?.cartaoId)?.nome ?? 'Escolha o cartão') : (categoria?.nome ?? 'Sem categoria');
  return (
    <Linha
      className="linha-inteira"
      apagada={!l.marcada}
      antes={<Marcador rotulo={`Importar ${l.descricao}`} semRotulo ligado={l.marcada} aoMudar={(m) => aoMarcar(l.indice, m)} />}
      inicio={l.tipo === 'pagamento_fatura' ? <Ladrilho de={CreditCard} /> : l.estorno ? <Ladrilho de={Undo2} /> : <IconeDeCategoria de={categoria} />}
      titulo={l.descricao}
      detalhe={semQuebrar(`${dataCurta(l.data, hoje)} · ${oQue}`)}
      fim={<Dinheiro valor={l.entrou ? l.valor : -l.valor} sinal />}
      fimDetalhe={
        l.repetida ? (
          <Etiqueta>{l.repetida.certeza ? 'Já anotado' : 'Parece repetida'}</Etiqueta>
        ) : l.contaFixa ? (
          <Etiqueta>Conta fixa</Etiqueta>
        ) : l.tipo === 'pagamento_fatura' ? (
          <Etiqueta>Fatura</Etiqueta>
        ) : l.estorno ? (
          <Etiqueta>Estorno</Etiqueta>
        ) : undefined
      }
      aoTocar={() => aoAbrir(l.indice)}
    />
  );
});

/** Acertar uma linha antes de importar. */
function FolhaDaLinha({ de: l, linhas, mudar, aoFechar }: { de: LinhaRevisada; linhas: readonly LinhaRevisada[]; mudar: Dispatch<Acao>; aoFechar: () => void }) {
  const [aberta, fechar] = useSaida(aoFechar);
  const refs = useReferencias();
  const id = useId();
  const [descricao, setDescricao] = useState(l.descricao);
  const [categoriaId, setCategoriaId] = useState(l.categoriaId);
  const [fixa, setFixa] = useState(l.contaFixa !== null);
  const [fatura, setFatura] = useState(l.fatura);
  const [marcada, setMarcada] = useState(l.marcada);
  const pagamento = l.tipo === 'pagamento_fatura';
  const titular = refs.cartao(fatura?.cartaoId);
  const salvar = () => {
    const juntas = categoriaId === l.categoriaId ? 0 : iguais(linhas, l).length;
    mudar({ fazer: 'mudar', indice: l.indice, mudanca: { marcada, descricao: descricao.trim() || l.descricao, categoriaId, contaFixa: fixa ? l.contaFixa : null, fatura } });
    if (juntas > 0) avisar(`A categoria também mudou em ${plural(juntas, 'outra linha', 'outras linhas')} de ${l.descricao}.`);
    fechar();
  };
  return (
    <Folha
      aberta={aberta}
      aoFechar={fechar}
      titulo={l.descricao}
      rodape={
        <Botao type="submit" form={id} jeito="principal" largo>
          Pronto
        </Botao>
      }
    >
      <form
        id={id}
        className="formulario"
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
      >
        <Somas>
          <Soma rotulo={l.entrou ? 'Entrou' : 'Saiu'}>
            <Dinheiro valor={l.valor} />
          </Soma>
          <Soma rotulo="Data">{dataInteira(l.data)}</Soma>
          <Soma rotulo="Como está no banco">
            <span className="original">{l.original}</span>
          </Soma>
        </Somas>
        {l.aviso && <Recado tom="atencao">{semQuebrar(l.aviso)}</Recado>}
        {!pagamento && (
          <>
            <CampoDeTexto rotulo="Nome" valor={descricao} aoMudar={setDescricao} maxLength={80} />
            <CampoDeCategoria tipo={l.tipo === 'receita' ? 'receita' : 'despesa'} valor={categoriaId} aoMudar={setCategoriaId} />
          </>
        )}
        {l.contaFixa && <Interruptor rotulo={`É a conta fixa ${l.contaFixa.descricao}`} dica="Ligado, ela fica marcada como paga neste mês." ligado={fixa} aoMudar={setFixa} />}
        {pagamento && fatura && (
          <Seletor
            rotulo="Cartão"
            valor={fatura.cartaoId}
            opcoes={refs.cartoes.filter((c) => c.titularId === null).map((c) => ({ valor: c.id, rotulo: c.nome }))}
            aoMudar={(cartaoId) => setFatura({ ...fatura, cartaoId })}
          />
        )}
        {pagamento && fatura && titular && <EscolhaDaFatura ciclo={titular} certa={fatura.ref} valor={fatura.ref} comAutomatica={false} aoMudar={(ref) => ref && setFatura({ ...fatura, ref })} />}
        <Interruptor rotulo="Importar esta linha" ligado={marcada} aoMudar={setMarcada} />
      </form>
    </Folha>
  );
}
