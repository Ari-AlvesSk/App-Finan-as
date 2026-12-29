import { TriangleAlert } from 'lucide-react';
import { type FormEvent, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type * as z from 'zod';
import { type EntradaDaRota, pedir } from '../api/cliente.ts';
import { atualizarNumeros } from '../api/consultas.ts';
import { ErroDaApi, mensagemDoErro } from '../api/erros.ts';
import { useServidor } from '../api/servidor.ts';
import { type NomeDaRota, type RespostaDaRota, rotas } from '../contrato/index.ts';
import { classes } from '../util/texto.ts';
import { MarcaViva } from './Acordando.tsx';
import { Corrigidos } from './Campos.tsx';
import { Recado } from './Pecas.tsx';

/** Erro de cada campo, pelo caminho dele ("valor", "parcelas.quantidade"). */
type Erros = Record<string, string>;

export interface EstadoDoFormulario {
  caixa: RefObject<HTMLFormElement | null>;
  /** Os erros do último envio. Outro envio, outro objeto. */
  erros: Erros;
  ocupado: boolean;
  /** Mensagem do formulário inteiro. */
  geral: string | null;
  /** Erro de um campo. Aceita mais de um nome, para campo que junta dois. */
  erroDe: (...campos: string[]) => string | undefined;
  /** Mostra um erro que não veio da API. */
  recusar: (erros: Erros, geral?: string) => void;
  limpar: () => void;
  /** Confere pelo contrato, manda e devolve a resposta. Deu errado: mostra e devolve null. */
  enviar: <N extends NomeDaRota>(nome: N, entrada: EntradaDaRota<N>) => Promise<RespostaDaRota<N> | null>;
  /** Para gravação que não é uma rota só. */
  executar: <T>(fazer: () => Promise<T>) => Promise<T | null>;
}

export function conferir(esquema: z.ZodType, valor: unknown): Erros {
  const lido = esquema.safeParse(valor);
  const erros: Erros = {};
  if (!lido.success) for (const p of lido.error.issues) erros[p.path.length > 0 ? p.path.join('.') : 'geral'] ??= p.message;
  return erros;
}

/** Cuida do envio de um formulário: conferir, esperar, mostrar os erros no lugar certo. */
export function useFormulario(): EstadoDoFormulario {
  const [erros, setErros] = useState<Erros>({});
  const [geral, setGeral] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const caixa = useRef<HTMLFormElement>(null);
  const enviando = useRef(false);

  // O foco vai para o primeiro campo com problema, com o recado dele à vista.
  useEffect(() => {
    if (Object.keys(erros).length === 0) return;
    const campo = caixa.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    campo?.focus({ preventScroll: true });
    (campo ?? caixa.current?.querySelector('.campo-com-erro'))?.scrollIntoView({ block: 'center' });
  }, [erros]);

  const recusar = (novos: Erros, texto?: string) => {
    setErros(novos);
    setGeral(texto ?? novos['geral'] ?? (Object.keys(novos).length > 0 ? 'Confira os campos marcados.' : null));
  };
  const limpar = () => {
    setErros({});
    setGeral(null);
  };
  async function executar<T>(fazer: () => Promise<T>): Promise<T | null> {
    // Dois toques rápidos no botão não mandam duas vezes.
    if (enviando.current) return null;
    enviando.current = true;
    setOcupado(true);
    limpar();
    try {
      return await fazer();
    } catch (erro) {
      recusar(erro instanceof ErroDaApi ? erro.campos : {}, mensagemDoErro(erro));
      return null;
    } finally {
      enviando.current = false;
      setOcupado(false);
    }
  }
  return {
    caixa,
    erros,
    ocupado,
    geral,
    erroDe: (...campos) => campos.map((c) => erros[c]).find((e) => e !== undefined),
    recusar,
    limpar,
    executar,
    enviar: async (nome, entrada) => {
      const def = rotas[nome] as { corpo?: z.ZodType };
      const problemas = def.corpo ? conferir(def.corpo, (entrada as { corpo?: unknown }).corpo) : {};
      if (Object.keys(problemas).length > 0) {
        recusar(problemas);
        return null;
      }
      return executar(async () => {
        const resposta = await pedir(nome, entrada);
        atualizarNumeros();
        return resposta;
      });
    },
  };
}

const NENHUM: ReadonlySet<string> = new Set();

export function Formulario({ de, aoEnviar, children, id, className }: { de: EstadoDoFormulario; aoEnviar: () => unknown; children: ReactNode; id?: string; className?: string }) {
  const [corrigidos, setCorrigidos] = useState<{ de: Erros; quais: ReadonlySet<string> }>({ de: de.erros, quais: NENHUM });
  const quais = corrigidos.de === de.erros ? corrigidos.quais : NENHUM;
  const mexeu = (e: FormEvent) => {
    if (Object.keys(de.erros).length === 0) return;
    const { id: campo, name } = e.target as HTMLInputElement;
    setCorrigidos({ de: de.erros, quais: new Set([...quais, campo, name].filter(Boolean)) });
  };
  // Mexeu em tudo o que estava marcado: o recado do fim também já não vale.
  const marcados = Object.keys(de.erros).length;
  const { fase } = useServidor();
  return (
    <form
      ref={de.caixa}
      id={id}
      noValidate
      className={classes('formulario', className)}
      onInput={mexeu}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        // Um formulário dentro de uma janela aberta por outro não envia os dois.
        e.stopPropagation();
        void aoEnviar();
      }}
    >
      <Corrigidos value={quais}>{children}</Corrigidos>
      {(marcados === 0 || quais.size < marcados) && <ErroDoFormulario de={de} />}
      {de.ocupado && fase === 'acordando' && (
        <p className="formulario-espera" role="status">
          <MarcaViva pequena />
          <span>O servidor está acordando. Já recebi seu pedido e continuo sozinho: não precisa tocar de novo.</span>
        </p>
      )}
    </form>
  );
}

export function ErroDoFormulario({ de }: { de: EstadoDoFormulario }) {
  return (
    <div role="alert">
      {de.geral && (
        <Recado tom="ruim" icone={TriangleAlert}>
          {de.geral}
        </Recado>
      )}
    </div>
  );
}
