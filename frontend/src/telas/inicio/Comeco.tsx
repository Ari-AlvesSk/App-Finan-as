import { MessageSquareText, Plus } from 'lucide-react';
import { Botao } from '../../ui/Botao.tsx';
import { Icone } from '../../ui/Icone.tsx';
import { abrirAnotar } from '../anotar/abrir.ts';

/** Conta sem nenhuma anotação: no lugar de uma tela cheia de zeros, a primeira coisa a fazer. */
export function Comeco({ forte }: { /** Não há outro bloco colorido na tela: este é o principal. */ forte: boolean }) {
  return (
    <section className={forte ? 'comeco comeco-forte' : 'comeco cartao'} aria-labelledby="comeco">
      <h2 id="comeco">Anote seu primeiro gasto</h2>
      <p>Comece pelo último lugar onde você gastou. Leva poucos segundos.</p>
      <Botao jeito={forte ? 'secundario' : 'principal'} icone={Plus} largo className="comeco-botao" onClick={() => abrirAnotar()}>
        Anotar o primeiro gasto
      </Botao>
      <button type="button" className="comeco-frase" onClick={() => abrirAnotar({}, true)}>
        <Icone de={MessageSquareText} tamanho="pequeno" />
        <span>
          Ou escreva: <b>almoço 32 no débito</b>
        </span>
      </button>
    </section>
  );
}
