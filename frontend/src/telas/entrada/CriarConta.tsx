import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { abrirSessao, useSessao } from '../../api/sessao.ts';
import { Botao, BotaoLink } from '../../ui/Botao.tsx';
import { CampoDeSenha, CampoDeTexto } from '../../ui/Campos.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { fusoDoAparelho, nomeDoAparelho } from '../../util/tela.ts';
import { MolduraDeEntrada } from './MolduraDeEntrada.tsx';
import { codigoPendente } from './codigoPendente.ts';

export default function CriarConta() {
  const sessao = useSessao();
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const formulario = useFormulario();
  const configuracao = useRota('configuracaoPublica', {}, { valePor: 10 * 60_000 }).data;

  if (sessao) return <Navigate to={codigoPendente.ler() ? '/guardar-codigo' : '/inicio'} replace />;

  if (configuracao?.cadastroAberto === false) {
    return (
      <MolduraDeEntrada titulo="Cadastro fechado" texto="No momento este site não aceita contas novas. Quem já tem conta continua entrando.">
        <BotaoLink to="/entrar" jeito="principal" largo>
          Entrar na minha conta
        </BotaoLink>
      </MolduraDeEntrada>
    );
  }

  const criar = async () => {
    const r = await formulario.enviar('cadastrar', { corpo: { nome, email, senha, fuso: fusoDoAparelho(), aparelho: nomeDoAparelho() } });
    if (!r) return;
    codigoPendente.mudar(r.codigoRecuperacao);
    abrirSessao(r);
  };
  return (
    <MolduraDeEntrada
      titulo="Criar conta"
      texto="É grátis e leva menos de 1 minuto."
      depois={
        <>
          <span>Já tem conta?</span>
          <Link to="/entrar" className="entrada-link">
            Entrar
          </Link>
        </>
      }
    >
      <Formulario de={formulario} aoEnviar={criar}>
        <CampoDeTexto rotulo="Como quer ser chamado" name="nome" autoComplete="given-name" maxLength={60} valor={nome} aoMudar={setNome} erro={formulario.erroDe('nome')} autoFocus />
        <CampoDeTexto rotulo="E-mail" type="email" inputMode="email" name="email" autoComplete="username" autoCapitalize="none" spellCheck={false} valor={email} aoMudar={setEmail} erro={formulario.erroDe('email')} />
        <CampoDeSenha rotulo="Senha" name="senha" nova dica="Pelo menos 8 letras ou números. Uma frase curta é fácil de lembrar e difícil de adivinhar." valor={senha} aoMudar={setSenha} erro={formulario.erroDe('senha')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Criar minha conta
        </Botao>
        <p className="texto-suave texto-pequeno">
          Ao criar a conta, você concorda com os <Link to="/termos">termos de uso</Link> e com a <Link to="/privacidade">privacidade</Link>.
        </p>
      </Formulario>
    </MolduraDeEntrada>
  );
}
