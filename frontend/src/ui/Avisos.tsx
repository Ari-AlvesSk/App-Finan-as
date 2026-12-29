import { X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { mensagemDoErro } from '../api/erros.ts';
import { criarLoja, useLoja } from '../util/loja.ts';
import { classes } from '../util/texto.ts';
import { BotaoDeIcone } from './Botao.tsx';

/** Recado curto que aparece embaixo e some sozinho, com até duas ações ("Desfazer", "Anotar outro"). */
interface Aviso {
  id: number;
  texto: string;
  tipo: 'certo' | 'erro';
  acoes: { rotulo: string; fazer: () => void }[];
  dura: number;
}

const loja = criarLoja<Aviso | null>(null);
let proximo = 0;

export function avisar(texto: string, opcoes: { tipo?: Aviso['tipo']; acoes?: Aviso['acoes']; dura?: number } = {}): void {
  const acoes = opcoes.acoes ?? [];
  loja.mudar({ id: ++proximo, texto, tipo: opcoes.tipo ?? 'certo', acoes, dura: opcoes.dura ?? (acoes.length > 0 ? 9_000 : opcoes.tipo === 'erro' ? 8_000 : 4_500) });
}
export const avisarErro = (erro: unknown): void => avisar(mensagemDoErro(erro), { tipo: 'erro' });
export const fecharAviso = (): void => loja.mudar(null);

/** Fica uma vez só, na raiz do app. */
export function Avisos() {
  const aviso = useLoja(loja);
  const caixa = useRef<HTMLDivElement>(null);
  const parado = useRef(false);

  useEffect(() => {
    const el = caixa.current;
    if (!el || !aviso) return;
    // Volta para cima de qualquer janela que tenha aberto depois.
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
    let resta = aviso.dura;
    const passo = setInterval(() => {
      // Com o mouse ou o foco em cima, o tempo não corre.
      if (!parado.current) resta -= 250;
      if (resta <= 0) loja.mudar((a) => (a?.id === aviso.id ? null : a));
    }, 250);
    return () => {
      clearInterval(passo);
      parado.current = false;
      if (el.matches(':popover-open')) el.hidePopover();
    };
  }, [aviso]);

  const parar = (sim: boolean) => () => {
    parado.current = sim;
  };
  return (
    <div ref={caixa} popover="manual" className="avisos" role={aviso?.tipo === 'erro' ? 'alert' : 'status'} onPointerEnter={parar(true)} onPointerLeave={parar(false)} onFocus={parar(true)} onBlur={parar(false)}>
      {aviso && (
        <div className={classes('aviso vidro vidro-denso vidro-parado', aviso.tipo === 'erro' && 'aviso-erro')} key={aviso.id}>
          <p>{aviso.texto}</p>
          <div className="aviso-acoes">
            {aviso.acoes.map((a) => (
              <button
                key={a.rotulo}
                type="button"
                className="aviso-acao"
                onClick={() => {
                  fecharAviso();
                  a.fazer();
                }}
              >
                {a.rotulo}
              </button>
            ))}
            <BotaoDeIcone icone={X} rotulo="Fechar aviso" tamanho="pequeno" className="aviso-fechar" onClick={fecharAviso} />
          </div>
        </div>
      )}
    </div>
  );
}
