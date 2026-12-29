import { Check, Copy, Download } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import { marca } from '../../marca.ts';
import { Botao } from '../../ui/Botao.tsx';
import { avisar } from '../../ui/Avisos.tsx';
import { Marcador } from '../../ui/Campos.tsx';
import { baixarArquivo, copiar } from '../../util/tela.ts';
import './entrada.css';

/** Mostra o código uma vez, com copiar e baixar, e só segue depois que a pessoa diz que guardou. */
export function CodigoDeRecuperacao({ codigo, email, aoSeguir, seguir = 'Continuar' }: { codigo: string; email: string; aoSeguir: () => void; seguir?: string }) {
  const [copiado, setCopiado] = useState(false);
  const [guardei, setGuardei] = useState(false);
  const texto = `${marca.nome}\n\nCódigo de recuperação: ${codigo}\nE-mail da conta: ${email}\n\nUse este código na tela "Esqueci a senha" para criar uma senha nova.\nGuarde num lugar seguro e não mostre para ninguém. Ele vale uma vez.\n`;
  return (
    <div className="codigo">
      <p className="codigo-texto" aria-label="Código de recuperação" style={{ '--letras': codigo.length } as CSSProperties}>
        <span>{codigo}</span>
      </p>
      <div className="codigo-levar">
        <Botao
          icone={copiado ? Check : Copy}
          onClick={async () => {
            const deu = await copiar(codigo);
            setCopiado(deu);
            avisar(deu ? 'Código copiado. Cole num lugar seguro.' : 'Não consegui copiar. Baixe o arquivo ou anote o código.', { tipo: deu ? 'certo' : 'erro' });
          }}
        >
          {copiado ? 'Copiado' : 'Copiar'}
        </Botao>
        <Botao icone={Download} onClick={() => baixarArquivo('codigo-de-recuperacao.txt', texto)}>
          Baixar
        </Botao>
      </div>
      <p className="texto-suave texto-pequeno">Um print da tela também serve. Só não mostre para ninguém.</p>
      <Marcador rotulo="Já guardei o código" ligado={guardei} aoMudar={setGuardei} />
      <Botao jeito="principal" largo disabled={!guardei} onClick={aoSeguir}>
        {seguir}
      </Botao>
    </div>
  );
}
