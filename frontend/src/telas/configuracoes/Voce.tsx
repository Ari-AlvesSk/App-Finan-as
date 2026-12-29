import { useState } from 'react';
import { atualizarPessoa } from '../../api/sessao.ts';
import { mudarPerfil, usePessoa } from '../../api/pessoa.ts';
import { avisar } from '../../ui/Avisos.tsx';
import { Botao } from '../../ui/Botao.tsx';
import { CampoDeSenha, CampoDeTexto } from '../../ui/Campos.tsx';
import { Folha, useSaida } from '../../ui/Folha.tsx';
import { Formulario, useFormulario } from '../../ui/Formulario.tsx';
import { CodigoDeRecuperacao } from '../entrada/CodigoDeRecuperacao.tsx';

interface Props {
  aoFechar: () => void;
}

export function TrocarNome({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const pessoa = usePessoa();
  const [nome, setNome] = useState(pessoa.nome);
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Seu nome" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (nome.trim() === '') return formulario.recusar({ nome: 'Escreva seu nome.' });
          if (nome !== pessoa.nome && !(await formulario.executar(() => mudarPerfil({ nome })))) return;
          avisar('Nome salvo.');
          fechar();
        }}
      >
        <CampoDeTexto rotulo="Como quer ser chamado" valor={nome} aoMudar={setNome} maxLength={60} autoComplete="name" autoFocus erro={formulario.erroDe('nome')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Salvar nome
        </Botao>
      </Formulario>
    </Folha>
  );
}

export function TrocarEmail({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const pessoa = usePessoa();
  const [email, setEmail] = useState(pessoa.email);
  const [senha, setSenha] = useState('');
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Trocar e-mail" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          const r = await formulario.enviar('mudarEmail', { corpo: { email, senha } });
          if (!r) return;
          atualizarPessoa(r.pessoa);
          avisar(`Agora você entra com ${r.pessoa.email}.`);
          fechar();
        }}
      >
        <CampoDeTexto rotulo="E-mail novo" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" valor={email} aoMudar={setEmail} erro={formulario.erroDe('email')} />
        <CampoDeSenha rotulo="Sua senha" valor={senha} aoMudar={setSenha} dica="Para ter certeza de que é você." erro={formulario.erroDe('senha')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Trocar e-mail
        </Botao>
      </Formulario>
    </Folha>
  );
}

export function TrocarSenha({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const pessoa = usePessoa();
  const [atual, setAtual] = useState('');
  const [nova, setNova] = useState('');
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Trocar senha" largura="pequena">
      <Formulario
        de={formulario}
        aoEnviar={async () => {
          if (!(await formulario.enviar('trocarSenha', { corpo: { senhaAtual: atual, novaSenha: nova } }))) return;
          avisar('Senha trocada. Os outros aparelhos vão pedir a senha nova.');
          fechar();
        }}
      >
        <input type="email" name="email" autoComplete="username" value={pessoa.email} readOnly hidden />
        <CampoDeSenha rotulo="Senha de agora" valor={atual} aoMudar={setAtual} erro={formulario.erroDe('senhaAtual')} />
        <CampoDeSenha rotulo="Senha nova" nova valor={nova} aoMudar={setNova} dica="Pelo menos 8 caracteres. Uma frase curta funciona bem." erro={formulario.erroDe('novaSenha')} />
        <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
          Trocar senha
        </Botao>
      </Formulario>
    </Folha>
  );
}

export function NovoCodigo({ aoFechar }: Props) {
  const [aberta, fechar] = useSaida(aoFechar);
  const formulario = useFormulario();
  const pessoa = usePessoa();
  const [senha, setSenha] = useState('');
  const [codigo, setCodigo] = useState<string | null>(null);
  return (
    <Folha aberta={aberta} aoFechar={fechar} titulo="Código de recuperação" largura="pequena" segurar={codigo !== null}>
      {codigo ? (
        <>
          <p>Este é o seu código novo. O antigo não funciona mais. Guarde agora: ele não aparece de novo.</p>
          <CodigoDeRecuperacao codigo={codigo} email={pessoa.email} seguir="Pronto" aoSeguir={fechar} />
        </>
      ) : (
        <Formulario
          de={formulario}
          aoEnviar={async () => {
            const r = await formulario.enviar('gerarCodigoDeRecuperacao', { corpo: { senha } });
            if (r) setCodigo(r.codigoRecuperacao);
          }}
        >
          <p className="texto-suave">Se você esquecer a senha, é com este código que consegue entrar. Perdeu o seu? Gere outro. O antigo deixa de valer.</p>
          <CampoDeSenha rotulo="Sua senha" valor={senha} aoMudar={setSenha} erro={formulario.erroDe('senha')} />
          <Botao type="submit" jeito="principal" largo ocupado={formulario.ocupado}>
            Gerar código novo
          </Botao>
        </Formulario>
      )}
    </Folha>
  );
}
