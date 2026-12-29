import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { abrirSessao, comoSaiu, useSessao } from '../../api/sessao.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha, CampoDeTexto } from '../../ui/Campos.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Recado } from '../../ui/Pecas.tsx';
import { nomeDoAparelho } from '../../util/tela.ts';
import { MolduraDeEntrada } from './MolduraDeEntrada.tsx';

/** Só aceita endereço de dentro do app: "/gastos?mes=2026-12". */
const voltaSegura = (volta: string | null) => (volta && /^\/(?!\/)/.test(volta) ? volta : '/inicio');

export default function Entrar() {
  const sessao = useSessao();
  const [busca] = useSearchParams();
  const volta = busca.get('volta');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const formulario = useFormulario();
  const configuracao = useRota('configuracaoPublica', {}, { valePor: 10 * 60_000 }).data;

  if (sessao) return <Navigate to={voltaSegura(volta)} replace />;

  const entrar = async () => {
    const r = await formulario.enviar('entrar', { corpo: { email, senha, aparelho: nomeDoAparelho() } });
    if (r) abrirSessao(r);
  };
  return (
    <MolduraDeEntrada
      titulo="Entrar"
      depois={
        configuracao?.cadastroAberto !== false && (
          <>
            <span>Ainda não tem conta?</span>
            <Link to="/criar-conta" className="entrada-link">
              Criar conta
            </Link>
          </>
        )
      }
    >
      {volta && comoSaiu() === 'acabou' && <Recado tom="info">Sua sessão acabou. Entre de novo e você volta para onde estava.</Recado>}
      <Formulario de={formulario} aoEnviar={entrar}>
        <CampoDeTexto rotulo="E-mail" type="email" inputMode="email" name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} valor={email} aoMudar={setEmail} erro={formulario.erroDe('email')} autoFocus />
        <CampoDeSenha rotulo="Senha" name="senha" valor={senha} aoMudar={setSenha} erro={formulario.erroDe('senha')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Entrar
        </Botao>
      </Formulario>
      <Link to="/recuperar-senha" className="entrada-link">
        Esqueci a senha
      </Link>
    </MolduraDeEntrada>
  );
}
