import { RefreshCw, Smartphone } from 'lucide-react';
import { useState } from 'react';
import { atualizarApp, useInstalar, useVersaoNova } from '../../moldura/aplicativo.ts';
import { Botao } from '../../ui/Botao.tsx';
import { Folha } from '../../ui/Folha.tsx';
import { Ladrilho } from '../../ui/Icone.tsx';
import { Cartao, Linha, Lista, Passos, Pilha } from '../../ui/Pecas.tsx';

/** Instalar no aparelho e pegar a versão nova. Some quando não há nada para fazer. */
export function Instalar() {
  const como = useInstalar();
  const nova = useVersaoNova();
  const [ensinando, setEnsinando] = useState(false);
  if (!como && !nova) return null;
  return (
    <Cartao titulo="O aplicativo" justo>
      <Lista>
        {nova && <Linha inicio={<Ladrilho de={RefreshCw} />} titulo="Atualizar o app" detalhe="Saiu uma versão nova" seta aoTocar={atualizarApp} />}
        {como && <Linha inicio={<Ladrilho de={Smartphone} />} titulo="Instalar neste aparelho" detalhe="Fica com ícone, como os outros apps" seta aoTocar={() => (como.jeito === 'botao' ? como.instalar() : setEnsinando(true))} />}
      </Lista>
      <Folha
        aberta={ensinando}
        aoFechar={() => setEnsinando(false)}
        titulo="Instalar no iPhone"
        largura="pequena"
        rodape={
          <Botao jeito="principal" largo onClick={() => setEnsinando(false)}>
            Entendi
          </Botao>
        }
      >
        <Pilha folga={4}>
          <Passos>
            <li>
              Abra este site no <b>Safari</b>.
            </li>
            <li>
              Toque em <b>Compartilhar</b>, o quadrado com uma seta para cima.
            </li>
            <li>
              Escolha <b>Adicionar à Tela de Início</b> e confirme.
            </li>
          </Passos>
          <p className="texto-suave texto-pequeno">Na primeira vez que abrir pelo ícone, o iPhone pode pedir para você entrar de novo.</p>
        </Pilha>
      </Folha>
    </Cartao>
  );
}
