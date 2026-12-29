import { ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { criarLoja, useLoja } from '../util/loja.ts';
import { classes } from '../util/texto.ts';
import { Botao } from './Botao.tsx';
import { Folha } from './Folha.tsx';
import { Icone } from './Icone.tsx';

/** Perguntar e esperar a resposta: `if (await confirmar({...}))`. Fechar a janela vale como "não". */

interface Pergunta {
  titulo: string;
  texto?: ReactNode;
  opcoes: { valor: string; rotulo: string; detalhe?: string; perigo?: boolean }[];
  /** Um botão para cada resposta, lado a lado, em vez de lista. */
  simOuNao: boolean;
  responder: (valor: string | null) => void;
}
const loja = criarLoja<{ atual: Pergunta | null; aberta: boolean }>({ atual: null, aberta: false });

function perguntar(p: Omit<Pergunta, 'responder'>): Promise<string | null> {
  // Uma pergunta nova no meio de outra: a antiga fica sem resposta.
  loja.ler().atual?.responder(null);
  return new Promise((pronto) => {
    const responder = (valor: string | null) => {
      loja.mudar((e) => (e.atual?.responder === responder ? { ...e, aberta: false } : e));
      pronto(valor);
    };
    loja.mudar({ atual: { ...p, responder }, aberta: true });
  });
}

export async function confirmar(p: { titulo: string; texto?: ReactNode; sim: string; nao?: string; perigo?: boolean }): Promise<boolean> {
  const r = await perguntar({
    titulo: p.titulo,
    texto: p.texto,
    simOuNao: true,
    opcoes: [
      { valor: 'nao', rotulo: p.nao ?? 'Cancelar' },
      { valor: 'sim', rotulo: p.sim, ...(p.perigo ? { perigo: true } : {}) },
    ],
  });
  return r === 'sim';
}

export function escolher<V extends string>(p: { titulo: string; texto?: ReactNode; opcoes: readonly { valor: V; rotulo: string; detalhe?: string; perigo?: boolean }[] }): Promise<V | null> {
  return perguntar({ titulo: p.titulo, texto: p.texto, opcoes: [...p.opcoes], simOuNao: false }) as Promise<V | null>;
}

/** Fica uma vez só, na raiz do app. */
export function Perguntas() {
  const { atual, aberta } = useLoja(loja);
  if (!atual) return null;
  return (
    <Folha
      aberta={aberta}
      aoFechar={() => atual.responder(null)}
      titulo={atual.titulo}
      largura="pequena"
      rodape={
        atual.simOuNao &&
        atual.opcoes.map((o) => (
          <Botao key={o.valor} jeito={o.valor === 'nao' ? 'secundario' : o.perigo ? 'perigo' : 'principal'} onClick={() => atual.responder(o.valor)} autoFocus={o.valor === 'nao'}>
            {o.rotulo}
          </Botao>
        ))
      }
    >
      {atual.texto && <div className="texto-suave">{atual.texto}</div>}
      {!atual.simOuNao && (
        <ul className="opcoes">
          {atual.opcoes.map((o) => (
            <li key={o.valor}>
              <button type="button" className={classes('opcao', o.perigo && 'opcao-perigo')} onClick={() => atual.responder(o.valor)}>
                <span className="opcao-texto">
                  <b>{o.rotulo}</b>
                  {o.detalhe && <small>{o.detalhe}</small>}
                </span>
                <Icone de={ChevronRight} tamanho="pequeno" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Folha>
  );
}
