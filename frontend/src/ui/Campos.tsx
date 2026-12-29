import { ChevronDown, Eye, EyeOff, type LucideIcon } from 'lucide-react';
import { type InputHTMLAttributes, type ReactNode, type Ref, type SelectHTMLAttributes, type TextareaHTMLAttributes, createContext, useContext, useEffect, useId, useRef, useState } from 'react';
import { lerDinheiro, paraCampo, reais } from '../util/dinheiro.ts';
import { classes } from '../util/texto.ts';
import { BotaoDeIcone } from './Botao.tsx';
import { Icone } from './Icone.tsx';

/** Campos já corrigidos depois do último envio: o recado de erro deles some na hora, sem esperar outro envio. */
export const Corrigidos = createContext<ReadonlySet<string>>(new Set());
const useErro = (id: string, erro: string | undefined): string | undefined => (useContext(Corrigidos).has(id) ? undefined : erro);

interface Base {
  rotulo: ReactNode;
  /** O nome do campo só para o leitor de tela. */
  semRotulo?: boolean;
  dica?: ReactNode;
  erro?: string | undefined;
}

/** Rótulo em cima, campo, dica e erro embaixo, tudo ligado para o leitor de tela. */
export function Campo({ rotulo, semRotulo, dica, erro, para, children, className }: Base & { para: string; children: ReactNode; className?: string | undefined }) {
  return (
    <div className={classes('campo', erro && 'campo-com-erro', className)}>
      <label htmlFor={para} className={semRotulo ? 'so-leitor' : 'campo-rotulo'}>
        {rotulo}
      </label>
      {children}
      {erro ? (
        <p id={`${para}-erro`} className="campo-erro" role="alert">
          {erro}
        </p>
      ) : (
        dica && (
          <p id={`${para}-dica`} className="campo-dica">
            {dica}
          </p>
        )
      )}
    </div>
  );
}
const ligacoes = (id: string, erro: string | undefined, dica: ReactNode) => ({
  id,
  'aria-invalid': erro ? (true as const) : undefined,
  'aria-describedby': erro ? `${id}-erro` : dica ? `${id}-dica` : undefined,
});

type DoInput = Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'id'>;

export function CampoDeTexto({ rotulo, semRotulo, dica, erro: recebido, valor, aoMudar, icone, className, ref, ...resto }: Base & DoInput & { valor: string; aoMudar: (v: string) => void; icone?: LucideIcon; ref?: Ref<HTMLInputElement> }) {
  const id = useId();
  const erro = useErro(id, recebido);
  return (
    <Campo rotulo={rotulo} semRotulo={semRotulo ?? false} dica={dica} erro={erro} para={id} className={className}>
      <span className="caixa">
        {icone && <Icone de={icone} tamanho="pequeno" />}
        <input type="text" autoComplete="off" {...resto} {...ligacoes(id, erro, dica)} ref={ref} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </span>
    </Campo>
  );
}

export function CampoDeSenha({ rotulo, dica, erro: recebido, valor, aoMudar, nova = false, ...resto }: Base & DoInput & { valor: string; aoMudar: (v: string) => void; nova?: boolean }) {
  const id = useId();
  const erro = useErro(id, recebido);
  const [visivel, setVisivel] = useState(false);
  return (
    <Campo rotulo={rotulo} dica={dica} erro={erro} para={id}>
      <span className="caixa">
        <input
          autoCapitalize="none"
          spellCheck={false}
          autoComplete={nova ? 'new-password' : 'current-password'}
          {...resto}
          {...ligacoes(id, erro, dica)}
          type={visivel ? 'text' : 'password'}
          value={valor}
          onChange={(e) => aoMudar(e.target.value)}
        />
        <BotaoDeIcone icone={visivel ? EyeOff : Eye} rotulo={visivel ? 'Esconder senha' : 'Mostrar senha'} tamanho="pequeno" onClick={() => setVisivel(!visivel)} />
      </span>
    </Campo>
  );
}

export function CampoDeObservacao({ rotulo, dica, erro: recebido, valor, aoMudar, ...resto }: Base & Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange' | 'id'> & { valor: string; aoMudar: (v: string) => void }) {
  const id = useId();
  const erro = useErro(id, recebido);
  return (
    <Campo rotulo={rotulo} dica={dica} erro={erro} para={id}>
      <span className="caixa caixa-alta">
        <textarea rows={3} maxLength={500} {...resto} {...ligacoes(id, erro, dica)} value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </span>
    </Campo>
  );
}

/**
 * Campo de valor. A pessoa escreve do jeito dela ("50", "24,9", "1.234,56", "R$ 10") e vê embaixo o
 * que foi entendido. Por dentro o valor é sempre em centavos.
 */
export function CampoDeDinheiro({
  rotulo,
  semRotulo,
  dica,
  erro: recebido,
  valor,
  aoMudar,
  grande = false,
  negativo = false,
  ref,
  ...resto
}: Base & DoInput & { valor: number | null; aoMudar: (centavos: number | null) => void; grande?: boolean; /** Aceita valor negativo (saldo devedor). */ negativo?: boolean; ref?: Ref<HTMLInputElement> }) {
  const id = useId();
  const erro = useErro(id, recebido);
  const [texto, setTexto] = useState(() => paraCampo(valor));
  const enviado = useRef(valor);
  // O valor mudou por fora (sugestão, limpar o formulário): o texto acompanha.
  if (enviado.current !== valor) {
    enviado.current = valor;
    setTexto(paraCampo(valor));
  }
  const entendido = lerDinheiro(texto);
  const vazio = texto.trim() === '';
  const recusado = !vazio && (entendido === null || (entendido < 0 && !negativo));
  const pronto = entendido !== null && texto === paraCampo(entendido);
  const ajuda = recusado ? 'Não entendi este valor. Escreva assim: 24,90' : !vazio && !pronto && entendido !== null ? `Entendi ${reais(entendido)}` : dica;

  const mudar = (novo: string) => {
    setTexto(novo);
    const lido = lerDinheiro(novo);
    const vale = lido !== null && (lido >= 0 || negativo) ? lido : null;
    enviado.current = vale;
    aoMudar(vale);
  };
  return (
    <Campo rotulo={rotulo} semRotulo={semRotulo ?? false} dica={ajuda ?? (grande ? '\u00a0' : undefined)} erro={erro} para={id} className={grande ? 'campo-valorzao' : undefined}>
      <span className={classes('caixa', grande && 'valorzao')}>
        <span className="caixa-prefixo" aria-hidden="true">
          R$
        </span>
        <input
          type="text"
          inputMode={negativo ? 'text' : 'decimal'}
          autoComplete="off"
          placeholder="0,00"
          enterKeyHint="next"
          {...resto}
          {...ligacoes(id, erro ?? (recusado ? ajuda : undefined) ? (erro ?? undefined) : undefined, ajuda)}
          ref={ref}
          className="numero"
          size={grande ? Math.max(4, texto.length) : undefined}
          value={texto}
          onChange={(e) => mudar(e.target.value)}
          onBlur={(e) => {
            if (entendido !== null && !recusado) setTexto(paraCampo(entendido));
            resto.onBlur?.(e);
          }}
        />
      </span>
    </Campo>
  );
}

export function CampoDeData({ rotulo, semRotulo, dica, erro: recebido, valor, aoMudar, ...resto }: Base & DoInput & { valor: string; aoMudar: (data: string) => void }) {
  const id = useId();
  const erro = useErro(id, recebido);
  return (
    <Campo rotulo={rotulo} semRotulo={semRotulo ?? false} dica={dica} erro={erro} para={id}>
      <span className="caixa">
        <input min="1970-01-01" max="2200-12-31" {...resto} {...ligacoes(id, erro, dica)} type="date" value={valor} onChange={(e) => aoMudar(e.target.value)} />
      </span>
    </Campo>
  );
}

export interface Opcao<V extends string = string> {
  valor: V;
  rotulo: string;
}
export function Seletor<V extends string>({
  rotulo,
  semRotulo,
  dica,
  erro: recebido,
  valor,
  aoMudar,
  opcoes,
  grupos,
  vazio,
  ...resto
}: Base &
  Omit<SelectHTMLAttributes<HTMLSelectElement>, 'value' | 'onChange' | 'id'> & {
    valor: V | '';
    aoMudar: (v: V) => void;
    opcoes?: readonly Opcao<V>[];
    grupos?: readonly { nome: string; opcoes: readonly Opcao<V>[] }[];
    /** Texto da opção vazia. */
    vazio?: string;
  }) {
  const id = useId();
  const erro = useErro(id, recebido);
  const linha = (o: Opcao<V>) => (
    <option key={o.valor} value={o.valor}>
      {o.rotulo}
    </option>
  );
  return (
    <Campo rotulo={rotulo} semRotulo={semRotulo ?? false} dica={dica} erro={erro} para={id}>
      <span className="caixa caixa-seletor">
        <select {...resto} {...ligacoes(id, erro, dica)} value={valor} onChange={(e) => aoMudar(e.target.value as V)}>
          {vazio !== undefined && <option value="">{vazio}</option>}
          {opcoes?.map(linha)}
          {grupos
            ?.filter((g) => g.opcoes.length > 0)
            .map((g) => (
              <optgroup key={g.nome} label={g.nome}>
                {g.opcoes.map(linha)}
              </optgroup>
            ))}
        </select>
        <Icone de={ChevronDown} tamanho="pequeno" />
      </span>
    </Campo>
  );
}

/** Uma escolha entre poucas, em pílulas. Por baixo são botões de opção de verdade: as setas funcionam. */
export function Chips<V extends string>({
  rotulo,
  semRotulo,
  opcoes,
  valor,
  aoMudar,
  rolar = false,
  erro: recebido,
  dica,
  depois,
}: Base & {
  opcoes: readonly { valor: V; rotulo: ReactNode; icone?: ReactNode }[];
  valor: V | null;
  aoMudar: (v: V) => void;
  /** Uma linha só, que rola de lado. */
  rolar?: boolean;
  /** Botão a mais no fim da linha. */
  depois?: ReactNode;
}) {
  const nome = useId();
  const erro = useErro(nome, recebido);
  const trilho = useRef<HTMLDivElement>(null);
  // A escolha feita pelo app (sugestão) pode estar fora da vista: rola até ela.
  useEffect(() => {
    const caixa = trilho.current;
    const alvo = rolar ? caixa?.querySelector<HTMLElement>('.chip:has(input:checked)') : null;
    if (!caixa || !alvo) return;
    const antes = alvo.offsetLeft - caixa.offsetLeft - 24;
    const depois = antes + alvo.offsetWidth + 48;
    if (antes < caixa.scrollLeft) caixa.scrollTo({ left: antes, behavior: 'smooth' });
    else if (depois > caixa.scrollLeft + caixa.clientWidth) caixa.scrollTo({ left: depois - caixa.clientWidth, behavior: 'smooth' });
  }, [valor, rolar, opcoes.length]);
  return (
    <fieldset className={classes('campo', erro && 'campo-com-erro')} aria-describedby={erro ? `${nome}-erro` : undefined}>
      <legend className={semRotulo ? 'so-leitor' : 'campo-rotulo'}>{rotulo}</legend>
      <div ref={trilho} className={classes('chips', rolar && 'chips-rolam')}>
        {opcoes.map((o) => (
          <label key={o.valor} className="chip">
            <input type="radio" name={nome} value={o.valor} checked={o.valor === valor} onChange={() => aoMudar(o.valor)} />
            {o.icone}
            <span>{o.rotulo}</span>
          </label>
        ))}
        {depois}
      </div>
      {erro ? (
        <p id={`${nome}-erro`} className="campo-erro" role="alert">
          {erro}
        </p>
      ) : (
        dica && <p className="campo-dica">{dica}</p>
      )}
    </fieldset>
  );
}

/** Pílula que liga e desliga, ou que abre alguma coisa. */
export function Chip({ ligado, icone, children, ...resto }: { ligado?: boolean; icone?: LucideIcon; children: ReactNode } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children'>) {
  return (
    <button type="button" {...resto} className="chip" aria-pressed={ligado}>
      {icone && <Icone de={icone} tamanho="pequeno" />}
      <span>{children}</span>
    </button>
  );
}

/** Abas que trocam o tipo do que está na tela: Gasto, Entrada, Transferência. */
export function Segmentos<V extends string>({ rotulo, opcoes, valor, aoMudar }: { rotulo: string; opcoes: readonly { valor: V; rotulo: string }[]; valor: V; aoMudar: (v: V) => void }) {
  const nome = useId();
  return (
    <fieldset className="segmentos">
      <legend className="so-leitor">{rotulo}</legend>
      {opcoes.map((o) => (
        <label key={o.valor}>
          <input type="radio" name={nome} value={o.valor} checked={o.valor === valor} onChange={() => aoMudar(o.valor)} />
          <span>{o.rotulo}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Interruptor({ rotulo, dica, ligado, aoMudar, disabled }: { rotulo: ReactNode; dica?: ReactNode; ligado: boolean; aoMudar: (ligado: boolean) => void; disabled?: boolean }) {
  const id = useId();
  return (
    <label className="interruptor" htmlFor={id}>
      <span className="interruptor-texto">
        <span>{rotulo}</span>
        {dica && <small id={`${id}-dica`}>{dica}</small>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={ligado} disabled={disabled} aria-describedby={dica ? `${id}-dica` : undefined} onChange={(e) => aoMudar(e.target.checked)} />
      <span className="interruptor-trilho" aria-hidden="true" />
    </label>
  );
}

export function Marcador({ rotulo, semRotulo, ligado, aoMudar, ...resto }: { rotulo: ReactNode; semRotulo?: boolean; ligado: boolean; aoMudar: (ligado: boolean) => void } & DoInput) {
  return (
    <label className="marcador">
      <input {...resto} type="checkbox" checked={ligado} onChange={(e) => aoMudar(e.target.checked)} />
      <span className={semRotulo ? 'so-leitor' : undefined}>{rotulo}</span>
    </label>
  );
}
