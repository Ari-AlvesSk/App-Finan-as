import { CircleCheck } from 'lucide-react';
import { Navigate, useNavigate } from 'react-router';
import { useSessao } from '../../api/sessao.ts';
import { Icone } from '../../ui/Icone.tsx';
import { useLoja } from '../../util/loja.ts';
import { CodigoDeRecuperacao } from './CodigoDeRecuperacao.tsx';
import { MolduraDeEntrada } from './MolduraDeEntrada.tsx';
import { codigoPendente } from './codigoPendente.ts';

/** Logo depois de criar a conta (ou de trocar a senha com o código): guardar o código novo. */
export default function GuardarCodigo() {
  const sessao = useSessao();
  const codigo = useLoja(codigoPendente);
  const ir = useNavigate();
  if (!sessao) return <Navigate to="/entrar" replace />;
  // Conta nova ainda não respondeu às perguntas do começo.
  const depois = sessao.pessoa.primeirosPassosFeitos ? '/inicio' : '/primeiros-passos';
  if (!codigo) return <Navigate to={depois} replace />;
  return (
    <MolduraDeEntrada
      titulo="Guarde este código"
      texto="Se você esquecer a senha, é com ele que você volta. Ele aparece só agora."
      antes={
        <>
          <Icone de={CircleCheck} tamanho="pequeno" />
          {sessao.pessoa.primeirosPassosFeitos ? 'Senha trocada' : 'Conta criada'}
        </>
      }
    >
      <CodigoDeRecuperacao
        codigo={codigo}
        email={sessao.pessoa.email}
        aoSeguir={() => {
          codigoPendente.mudar(null);
          void ir(depois, { replace: true });
        }}
      />
    </MolduraDeEntrada>
  );
}
