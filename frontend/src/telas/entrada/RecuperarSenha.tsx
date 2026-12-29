import { MailCheck } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate } from 'react-router';
import { useRota } from '../../api/consultas.ts';
import { abrirSessao, useSessao } from '../../api/sessao.ts';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha, CampoDeTexto, Segmentos } from '../../ui/Campos.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { Recado } from '../../ui/Pecas.tsx';
import { nomeDoAparelho } from '../../util/tela.ts';
import { MolduraDeEntrada } from './MolduraDeEntrada.tsx';
import { codigoPendente } from './codigoPendente.ts';

export default function RecuperarSenha() {
  const sessao = useSessao();
  const comEmail = useRota('configuracaoPublica', {}, { valePor: 10 * 60_000 }).data?.emailLigado === true;
  const [jeito, setJeito] = useState<'codigo' | 'email'>('codigo');
  const [email, setEmail] = useState('');
  if (sessao) return <Navigate to={codigoPendente.ler() ? '/guardar-codigo' : '/inicio'} replace />;
  return (
    <MolduraDeEntrada
      titulo="Criar uma senha nova"
      depois={
        <Link to="/entrar" className="entrada-link">
          Voltar para entrar
        </Link>
      }
    >
      {comEmail && (
        <Segmentos
          rotulo="Como quer recuperar"
          valor={jeito}
          aoMudar={setJeito}
          opcoes={[
            { valor: 'codigo', rotulo: 'Tenho o código' },
            { valor: 'email', rotulo: 'Receber por e-mail' },
          ]}
        />
      )}
      {comEmail && jeito === 'email' ? <PorEmail email={email} aoMudar={setEmail} /> : <PorCodigo email={email} aoMudar={setEmail} comEmail={comEmail} />}
    </MolduraDeEntrada>
  );
}

const CampoDoEmail = ({ email, aoMudar, erro }: { email: string; aoMudar: (e: string) => void; erro: string | undefined }) => (
  <CampoDeTexto rotulo="E-mail da conta" type="email" inputMode="email" autoComplete="username" autoCapitalize="none" spellCheck={false} valor={email} aoMudar={aoMudar} erro={erro} />
);

function PorCodigo({ email, aoMudar, comEmail }: { email: string; aoMudar: (e: string) => void; comEmail: boolean }) {
  const [codigo, setCodigo] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const formulario = useFormulario();
  const trocar = async () => {
    const r = await formulario.enviar('recuperarComCodigo', { corpo: { email, codigo, novaSenha, aparelho: nomeDoAparelho() } });
    if (!r) return;
    codigoPendente.mudar(r.codigoRecuperacao);
    abrirSessao(r);
  };
  return (
    <Formulario de={formulario} aoEnviar={trocar}>
      <p className="texto-suave">Use o código de recuperação que você guardou quando criou a conta. Ele vale uma vez: depois você recebe outro.</p>
      <CampoDoEmail email={email} aoMudar={aoMudar} erro={formulario.erroDe('email')} />
      <CampoDeTexto rotulo="Código de recuperação" autoCapitalize="characters" spellCheck={false} valor={codigo} aoMudar={setCodigo} erro={formulario.erroDe('codigo')} />
      <CampoDeSenha rotulo="Senha nova" nova dica="Pelo menos 8 letras ou números." valor={novaSenha} aoMudar={setNovaSenha} erro={formulario.erroDe('novaSenha')} />
      <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
        Trocar a senha e entrar
      </Botao>
      {!comEmail && <p className="texto-suave texto-pequeno">Perdeu o código? Este site não manda e-mail, então sem o código e sem a senha não há como abrir a conta. É assim que ninguém mais entra nela.</p>}
    </Formulario>
  );
}

function PorEmail({ email, aoMudar }: { email: string; aoMudar: (e: string) => void }) {
  const [mandado, setMandado] = useState(false);
  const formulario = useFormulario();
  if (mandado) {
    return (
      <Recado tom="bom" icone={MailCheck} titulo="Confira o seu e-mail">
        Se existir uma conta com {email.trim()}, o link chega em alguns minutos e vale por 30. Olhe também a caixa de spam.
      </Recado>
    );
  }
  return (
    <Formulario
      de={formulario}
      aoEnviar={async () => {
        if (await formulario.enviar('esqueciSenha', { corpo: { email } })) setMandado(true);
      }}
    >
      <CampoDoEmail email={email} aoMudar={aoMudar} erro={formulario.erroDe('email')} />
      <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
        Mandar o link
      </Botao>
    </Formulario>
  );
}
