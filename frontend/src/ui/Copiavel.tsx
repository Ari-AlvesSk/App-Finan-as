import { Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { copiar } from '../util/tela.ts';
import { avisar } from './Avisos.tsx';
import { Botao } from './Botao.tsx';
import { Recado } from './Pecas.tsx';

/** Um texto para levar para outro app: endereço, chave ou fórmula. */
export function Copiavel({ rotulo, valor }: { rotulo: string; valor: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="copiavel" role="group" aria-label={rotulo}>
      <span className="campo-rotulo">{rotulo}</span>
      <div className="copiavel-caixa">
        <code>{valor}</code>
        <Botao
          pequeno
          icone={copiado ? Check : Copy}
          onClick={async () => {
            const deu = await copiar(valor);
            setCopiado(deu);
            if (!deu) avisar('Não consegui copiar. Toque no texto, selecione tudo e copie.', { tipo: 'erro' });
          }}
        >
          {copiado ? 'Copiado' : 'Copiar'}
        </Botao>
      </div>
    </div>
  );
}

/** Com a API no próprio computador, nem o Google nem o celular chegam nela. Melhor avisar do que a pessoa procurar o erro. */
export const SoNesteComputador = ({ url, quem }: { url: string; quem: string }) =>
  /^https?:\/\/(?:localhost|127\.)/.test(url) && <Recado>{`O app está rodando só neste computador. ${quem} só consegue falar com ele depois que for publicado na internet.`}</Recado>;
