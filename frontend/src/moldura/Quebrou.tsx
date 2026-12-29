import { Compass, RotateCw, TriangleAlert } from 'lucide-react';
import { useEffect } from 'react';
import { isRouteErrorResponse, useRouteError } from 'react-router';
import { Botao, BotaoLink } from '../ui/Botao.tsx';
import { Vazio } from '../ui/Estados.tsx';
import { Pagina } from '../ui/Pecas.tsx';

/** Uma tela deu erro. Os dados estão no servidor, então recarregar resolve quase sempre. */
export function Quebrou() {
  const erro = useRouteError();
  useEffect(() => {
    console.error(erro);
  }, [erro]);
  if (isRouteErrorResponse(erro) && erro.status === 404) return <NaoAchei />;
  return (
    <Pagina titulo="Algo deu errado">
      <Vazio
        icone={TriangleAlert}
        titulo="Esta tela não abriu"
        acao={
          <>
            <Botao jeito="principal" icone={RotateCw} onClick={() => location.reload()}>
              Recarregar
            </Botao>
            <BotaoLink to="/inicio">Ir para o início</BotaoLink>
          </>
        }
      >
        O que você já salvou continua guardado.
      </Vazio>
    </Pagina>
  );
}

export function NaoAchei() {
  return (
    <Pagina titulo="Página não encontrada">
      <Vazio icone={Compass} titulo="Este endereço não existe" acao={<BotaoLink to="/inicio" jeito="principal">Ir para o início</BotaoLink>}>
        O link pode estar errado ou ter mudado.
      </Vazio>
    </Pagina>
  );
}
