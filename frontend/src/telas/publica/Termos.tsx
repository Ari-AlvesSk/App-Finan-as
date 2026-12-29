import { useEffect } from 'react';
import { Link } from 'react-router';
import { marca } from '../../marca.ts';
import { Contato, MolduraPublica } from './MolduraPublica.tsx';

export default function Termos() {
  useEffect(() => {
    document.title = `Termos de uso | ${marca.nome}`;
  }, []);
  return (
    <MolduraPublica>
      <article className="leitura">
        <h1>Termos de uso</h1>
        <p className="texto-suave">Atualizado em 29 de dezembro de 2026.</p>
        <p>Ao criar uma conta no {marca.nome}, você concorda com o que está aqui e com a <Link to="/privacidade">página de privacidade</Link>.</p>

        <h2>O que o app é</h2>
        <p>Uma ferramenta para você organizar o seu dinheiro. Não é banco, não guarda nem movimenta dinheiro, e marcar uma conta como paga aqui não paga a conta de verdade.</p>
        <p>Os números dependem do que você anota. Previsões, o valor que dá para gastar por dia e as respostas do assistente são estimativas: podem errar e não são conselho financeiro. Antes de uma decisão importante, confira no seu banco.</p>

        <h2>A sua conta</h2>
        <ul>
          <li>Use um e-mail seu e guarde a senha e o código de recuperação. Sem os dois, pode não haver como entrar de novo.</li>
          <li>Não divida a senha, a chave do registro automático nem o endereço da planilha viva.</li>
          <li>Menor de 18 anos precisa da autorização de um responsável.</li>
        </ul>

        <h2>O que não pode</h2>
        <p>Tentar entrar na conta de outra pessoa, sobrecarregar o site, procurar brechas sem autorização ou usar o app para algo contra a lei. Contas assim podem ser encerradas.</p>

        <h2>Se algo falhar</h2>
        <p>O app é grátis e oferecido como está. Ele pode demorar para abrir, ficar fora do ar, mudar ou acabar. Por isso, baixe uma cópia dos seus dados de vez em quando, em Configurações.</p>
        <p>Nada aqui tira os direitos que a lei brasileira garante a você.</p>

        <h2>Quando quiser sair</h2>
        <p>Exclua a conta em Configurações, a qualquer hora. Tudo o que é seu é apagado na hora.</p>
        {marca.contato && (
          <p>
            Dúvida: <Contato />.
          </p>
        )}
      </article>
    </MolduraPublica>
  );
}
