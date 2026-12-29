import { useEffect } from 'react';
import { useRota } from '../../api/consultas.ts';
import { marca } from '../../marca.ts';
import { Contato, MolduraPublica } from './MolduraPublica.tsx';

/** O que o app guarda e para onde vai. Mudou o app, muda este texto. */
export default function Privacidade() {
  const configuracao = useRota('configuracaoPublica', {}, { valePor: 10 * 60_000 }).data;
  useEffect(() => {
    document.title = `Privacidade | ${marca.nome}`;
  }, []);
  return (
    <MolduraPublica>
      <article className="leitura">
        <h1>Privacidade</h1>
        <p className="texto-suave">Atualizado em 29 de dezembro de 2026.</p>
        <p>
          O {marca.nome} guarda o que você anota para mostrar para você. Não vende, não troca e não usa seus dados para anúncio. O site não tem anúncio nem ferramenta que acompanha o que você faz.
        </p>

        <h2>O que fica guardado no servidor</h2>
        <ul>
          <li>Seu nome, seu e-mail e a sua senha embaralhada. Ninguém consegue ler a senha, nem quem cuida do site.</li>
          <li>O que você anota: contas, cartões, gastos, entradas, contas fixas, limites, reservas, empréstimos e categorias. Do cartão ficam só o nome, os dias, o limite e, se você quiser, os 4 últimos números.</li>
          <li>As conversas com o assistente, até você apagar.</li>
          <li>Os aparelhos em que você entrou (por exemplo, "Chrome no Android") e a data do último uso.</li>
        </ul>
        <p>O app nunca pede a senha do seu banco, o número inteiro do cartão nem o código de segurança. Se alguém pedir em nome do app, é golpe.</p>

        <h2>O que fica no seu aparelho</h2>
        <ul>
          <li>A sua entrada, para não pedir a senha toda vez. Ela vale 30 dias sem uso.</li>
          <li>As últimas telas que você viu, para o app abrir rápido e mostrar algo mesmo sem internet. Elas somem quando você sai da conta.</li>
          <li>Os gastos anotados sem internet, até serem enviados.</li>
          <li>Escolhas como o tema e esconder valores.</li>
        </ul>
        <p>Em aparelho dos outros, saia da conta quando terminar.</p>

        <h2>Arquivos do banco</h2>
        <p>O extrato ou a fatura que você importa é lido dentro do seu aparelho. O arquivo e a senha dele não são enviados. Vão para o servidor só a data, o texto, o valor e o código de cada linha, mais o nome do arquivo.</p>

        <h2>Voz</h2>
        <p>Quando você fala em vez de escrever, quem transforma a voz em texto é o seu navegador. Em alguns, como o Chrome, o áudio passa pela empresa que faz o navegador. O app recebe só o texto.</p>

        {configuracao?.iaLigada !== false && (
          <>
            <h2>Assistente</h2>
            <p>
              O assistente entende a maior parte das frases sozinho, dentro do nosso servidor. {configuracao?.iaLigada ? 'Quando' : 'Se a inteligência artificial estiver ligada neste site e'} ele não entende, a pergunta e os dados necessários para responder vão para a inteligência artificial da Anthropic, uma empresa dos Estados Unidos. Ela não usa isso para treinar e apaga em até 30 dias. O que for
              marcado por quebrar as regras de uso dela pode ficar guardado por até 2 anos.
            </p>
          </>
        )}

        <h2>Quem mais participa</h2>
        <ul>
          <li>O site fica no GitHub, o servidor no Render e os dados no MongoDB Atlas, em computadores nos Estados Unidos. Como em qualquer site, essas empresas podem registrar os acessos, com o endereço de internet do seu aparelho.</li>
          {configuracao?.emailLigado !== false && <li>Quando você pede para trocar a senha por e-mail, um serviço de envio recebe o seu endereço e a mensagem.</li>}
          <li>Se você ligar a planilha viva, o Google lê os seus lançamentos pelo endereço secreto que você colou lá.</li>
        </ul>

        <h2>Quem consegue ver</h2>
        <p>Só você, com a sua senha. Quem cuida do site tem acesso ao banco de dados para fazer manutenção e não deve olhar os seus dados por outro motivo.</p>

        <h2>Seus direitos</h2>
        <p>Pela lei brasileira de proteção de dados (LGPD), você pode ver, corrigir, levar e apagar o que é seu. Está tudo em Configurações:</p>
        <ul>
          <li>Baixar uma cópia de tudo.</li>
          <li>Excluir a conta. Tudo é apagado do banco de dados na hora e não dá para recuperar.</li>
        </ul>
        {marca.contato && (
          <p>
            Dúvida ou pedido: <Contato />.
          </p>
        )}
      </article>
    </MolduraPublica>
  );
}
