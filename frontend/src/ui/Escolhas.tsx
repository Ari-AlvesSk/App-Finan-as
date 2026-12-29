import { ChevronDown, Search } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { type Onde, useReferencias } from '../api/referencias.ts';
import type { Categoria } from '../contrato/index.ts';
import { classes, simplificar } from '../util/texto.ts';
import { Campo, CampoDeTexto, Chip, Chips } from './Campos.tsx';
import { IconeDeCategoria, MarcaDoBanco } from './Dinheiro.tsx';
import { Vazio } from './Estados.tsx';
import { Folha } from './Folha.tsx';
import { DESENHOS, Icone } from './Icone.tsx';

/** Todas as categorias numa folha, com busca. Cada principal e, dentro dela, as subcategorias. */
export function FolhaDeCategorias({ aberta, aoFechar, tipo, valor, aoEscolher, titulo = 'Escolha a categoria', soPrincipais = false, fora }: { aberta: boolean; aoFechar: () => void; tipo: 'despesa' | 'receita'; valor: string | null; aoEscolher: (id: string) => void; titulo?: string; soPrincipais?: boolean; /** Ids que não aparecem. */ fora?: ReadonlySet<string> }) {
  const refs = useReferencias();
  const [busca, setBusca] = useState('');
  const grupos = useMemo(() => {
    const termo = simplificar(busca);
    const serve = (c: Categoria) => !fora?.has(c.id) && (termo === '' || simplificar(c.nome).includes(termo));
    return refs
      .arvore(tipo)
      .map(({ mae, filhas }) => ({ mae, mostrarMae: serve(mae), filhas: soPrincipais ? [] : filhas.filter((f) => serve(f) || (termo !== '' && !fora?.has(f.id) && simplificar(mae.nome).includes(termo))) }))
      .filter((g) => g.mostrarMae || g.filhas.length > 0);
  }, [refs, tipo, busca, fora, soPrincipais]);
  const escolher = (id: string) => {
    aoEscolher(id);
    aoFechar();
    setBusca('');
  };
  const item = (c: Categoria, filha: boolean) => (
    <button key={c.id} type="button" className={classes('categoria', filha && 'categoria-filha')} aria-pressed={c.id === valor} onClick={() => escolher(c.id)}>
      <IconeDeCategoria de={c} tamanho={filha ? 'pequeno' : 'normal'} />
      <span>{c.nome}</span>
    </button>
  );
  return (
    <Folha aberta={aberta} aoFechar={aoFechar} titulo={titulo}>
      <CampoDeTexto rotulo="Buscar categoria" semRotulo icone={Search} type="search" placeholder="Buscar" valor={busca} aoMudar={setBusca} />
      <div className="categorias">
        {grupos.map((g) => (
          <div key={g.mae.id} className="categoria-grupo">
            {item(g.mae, false)}
            {g.filhas.length > 0 && <div className="categoria-filhas">{g.filhas.map((f) => item(f, true))}</div>}
          </div>
        ))}
        {grupos.length === 0 && <Vazio titulo="Nenhuma categoria com esse nome" />}
      </div>
    </Folha>
  );
}

/** Campo que abre a folha de categorias. */
export function CampoDeCategoria({ rotulo = 'Categoria', tipo, valor, aoMudar, erro, dica, vazio = 'Escolher', soPrincipais, fora }: { rotulo?: string; tipo: 'despesa' | 'receita'; valor: string | null; aoMudar: (id: string) => void; erro?: string | undefined; dica?: string; vazio?: string; soPrincipais?: boolean; fora?: ReadonlySet<string> }) {
  const refs = useReferencias();
  const [aberta, setAberta] = useState(false);
  const id = useId();
  const atual = refs.categoria(valor);
  return (
    <Campo rotulo={rotulo} para={id} erro={erro} dica={dica}>
      <button id={id} type="button" className="caixa caixa-botao" onClick={() => setAberta(true)} aria-haspopup="dialog">
        {atual && <IconeDeCategoria de={atual} tamanho="pequeno" />}
        <span className={atual ? undefined : 'texto-suave'}>{atual?.nome ?? vazio}</span>
        <Icone de={ChevronDown} tamanho="pequeno" />
      </button>
      <FolhaDeCategorias aberta={aberta} aoFechar={() => setAberta(false)} tipo={tipo} valor={valor} aoEscolher={aoMudar} {...(soPrincipais ? { soPrincipais } : {})} {...(fora ? { fora } : {})} />
    </Campo>
  );
}

/** Categorias em pílulas que rolam de lado: a escolhida, as mais usadas e "Todas". */
export function ChipsDeCategoria({ tipo, valor, aoMudar, primeiras = [], erro, dica }: { tipo: 'despesa' | 'receita'; valor: string | null; aoMudar: (id: string) => void; /** Ids na ordem em que devem aparecer. */ primeiras?: readonly string[]; erro?: string | undefined; dica?: string }) {
  const refs = useReferencias();
  const [aberta, setAberta] = useState(false);
  const lista = useMemo(() => {
    const vistas = new Set<string>();
    const saida: Categoria[] = [];
    const por = (c: Categoria | undefined) => {
      if (!c || c.tipo !== tipo || c.arquivada || vistas.has(c.id)) return;
      vistas.add(c.id);
      saida.push(c);
    };
    for (const id of primeiras) por(refs.categoria(id));
    for (const { mae } of refs.arvore(tipo)) por(mae);
    const curta = saida.slice(0, 9);
    // A escolhida fora da lista curta entra na frente. As outras não trocam de lugar embaixo do dedo.
    const escolhida = refs.categoria(valor);
    return escolhida && escolhida.tipo === tipo && !curta.includes(escolhida) ? [escolhida, ...curta] : curta;
  }, [refs, tipo, valor, primeiras]);
  return (
    <>
      <Chips
        rotulo="Categoria"
        rolar
        erro={erro}
        dica={dica}
        valor={valor}
        aoMudar={aoMudar}
        opcoes={lista.map((c) => ({ valor: c.id, rotulo: c.nome, icone: <Icone de={DESENHOS[c.icone]} tamanho="pequeno" /> }))}
        depois={
          <Chip onClick={() => setAberta(true)} aria-haspopup="dialog">
            Ver todas
          </Chip>
        }
      />
      <FolhaDeCategorias aberta={aberta} aoFechar={() => setAberta(false)} tipo={tipo} valor={valor} aoEscolher={aoMudar} />
    </>
  );
}

const chaveDoOnde = (o: Onde) => `${o.tipo}:${o.id}`;
const lerOnde = (t: string): Onde => {
  const [tipo, id = ''] = t.split(':');
  return { tipo: tipo === 'cartao' ? 'cartao' : 'conta', id };
};

/** Conta ou cartão em pílulas, com a marca do banco. */
export function ChipsDeOnde({ rotulo, valor, aoMudar, soContas = false, erro, dica, fora }: { rotulo: string; valor: Onde | null; aoMudar: (o: Onde) => void; soContas?: boolean; erro?: string | undefined; dica?: string | undefined; /** Conta que não pode ser escolhida (a de onde o dinheiro já sai). */ fora?: string | null }) {
  const refs = useReferencias();
  const contas = refs.contas.filter((c) => (!c.arquivada && c.id !== fora) || (valor?.tipo === 'conta' && valor.id === c.id));
  const cartoes = soContas ? [] : refs.cartoes.filter((c) => !c.arquivado || (valor?.tipo === 'cartao' && valor.id === c.id));
  const nomes = [...contas, ...cartoes].map((x) => x.nome);
  // Conta e cartão do mesmo banco costumam ter o mesmo nome: aí é preciso dizer qual é qual.
  const repetido = (nome: string) => nomes.filter((n) => n === nome).length > 1;
  const opcoes = [
    ...cartoes.map((c) => ({ valor: chaveDoOnde({ tipo: 'cartao', id: c.id }), rotulo: repetido(c.nome) || !/cart/i.test(c.nome) ? `${c.nome} cartão` : c.nome, icone: <MarcaDoBanco de={c} tamanho="mini" /> })),
    ...contas.map((c) => ({ valor: chaveDoOnde({ tipo: 'conta', id: c.id }), rotulo: repetido(c.nome) ? `${c.nome} conta` : c.nome, icone: <MarcaDoBanco de={c} tamanho="mini" /> })),
  ];
  // A escolhida vem primeiro só ao abrir; depois a ordem não muda embaixo do dedo.
  const [primeira] = useState(valor ? chaveDoOnde(valor) : null);
  opcoes.sort((a, b) => Number(b.valor === primeira) - Number(a.valor === primeira));
  return <Chips rotulo={rotulo} rolar erro={erro} dica={dica} opcoes={opcoes} valor={valor ? chaveDoOnde(valor) : null} aoMudar={(v) => aoMudar(lerOnde(v))} />;
}
