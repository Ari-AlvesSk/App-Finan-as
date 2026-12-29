import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { abrirSessao } from '../../api/sessao.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha } from '../../ui/Campos.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { nomeDoAparelho } from '../../util/tela.ts';
import { MolduraDeEntrada } from './MolduraDeEntrada.tsx';

/** Aonde leva o link do e-mail: #/redefinir-senha?token=... */
export default function RedefinirSenha() {
  const [busca] = useSearchParams();
  const token = busca.get('token');
  const [novaSenha, setNovaSenha] = useState('');
  const formulario = useFormulario();
  const ir = useNavigate();
  if (!token) return <Navigate to="/recuperar-senha" replace />;
  return (
    <MolduraDeEntrada titulo="Escolha uma senha nova">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          const r = await formulario.enviar('redefinirSenha', { corpo: { token, novaSenha, aparelho: nomeDoAparelho() } });
          if (!r) return;
          abrirSessao(r);
          avisar('Senha trocada. Os outros aparelhos saíram da conta.');
          void ir('/inicio', { replace: true });
        }}
      >
        <CampoDeSenha rotulo="Senha nova" nova dica="Pelo menos 8 letras ou números." valor={novaSenha} aoMudar={setNovaSenha} erro={formulario.erroDe('novaSenha', 'token')} autoFocus />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Trocar a senha
        </Botao>
      </Formulario>
    </MolduraDeEntrada>
  );
}
