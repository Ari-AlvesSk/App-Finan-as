# Como colocar o app no ar

Este guia é para quem nunca programou. Você vai criar duas contas grátis, copiar alguns textos de um lugar para outro e clicar em alguns botões. Faça na ordem, um passo por vez.

O app tem três partes:

| Parte | Para que serve | Onde fica |
|---|---|---|
| Banco | Guarda tudo o que é anotado | MongoDB Atlas |
| Servidor | Faz as contas e protege os dados | Render |
| Site | As telas que você usa | GitHub Pages |

Os três têm plano grátis, e o app foi feito para caber neles.

**Antes de começar**, abra um bloco de notas no computador. Você vai guardar dois textos nele: o **endereço do banco** e o **endereço do servidor**.

> Os botões estão com o nome que aparecia nos sites em dezembro de 2026. Se algum mudou, procure um parecido.

---

## Parte 1: o banco (MongoDB Atlas)

1. Abra https://www.mongodb.com/cloud/atlas/register e crie a conta. Dá para entrar com o Google.
2. Clique em **Create** para criar o banco e escolha:
   - o plano **Free** (também chamado de M0), que não cobra nada;
   - em **Provider**, **AWS**;
   - em **Region**, **N. Virginia (us-east-1)**. É a mais perto do servidor, então o app fica mais rápido.
3. Confirme no botão **Create**, embaixo.
4. O Atlas pede um usuário para o banco. Não é a sua conta do Atlas: é o usuário que o app vai usar.
   - Em **Username**, escreva `gastos`.
   - Em **Password**, clique em **Autogenerate Secure Password**, copie a senha e cole no bloco de notas.
   - Clique em **Create Database User**.
5. Clique em **Choose Your Connection Method** e depois em **Drivers**. Copie o texto que começa com `mongodb+srv://` e cole no bloco de notas. Ele é parecido com este:

   ```
   mongodb+srv://gastos:<db_password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority
   ```

6. No bloco de notas, apague `<db_password>`, com os sinais `<` e `>`, e coloque a senha no lugar. Pronto, este é o **endereço do banco**.

**Este endereço é um segredo.** Quem tem ele entra no banco. Não mande para ninguém e nunca coloque no GitHub.

<details>
<summary>A janela do usuário ou do endereço fechou</summary>

- Usuário: no menu da esquerda, **Database & Network Access** > **Database Users** > **Add New Database User**. Em **Built-in Role**, escolha **Read and write to any database**. Termine em **Add User**.
- Endereço: no menu da esquerda, **Clusters** > **Connect** > **Drivers**.

</details>

---

## Parte 2: o servidor (Render)

1. Abra https://dashboard.render.com e entre com a sua conta do **GitHub**.
2. Clique em **New** e depois em **Blueprint**.
3. Ache **App-Finan-as** na lista e clique em **Connect**. Se ele não aparecer, o próprio Render mostra o botão para liberar o acesso a esse repositório no GitHub.
4. Em **Blueprint Name**, escreva qualquer nome.
5. O Render lê a receita que já vem pronta no projeto e pede só um valor: **MONGODB_URI**. Cole ali o **endereço do banco**, com a senha no lugar certo.
6. Clique em **Deploy Blueprint** e espere. O servidor está pronto quando aparece **Live**.
7. Abra o serviço **controle-de-gastos-api**. No alto fica o endereço dele, parecido com `https://controle-de-gastos-api.onrender.com`. Copie para o bloco de notas: este é o **endereço do servidor**.

### Deixar o servidor entrar no banco

O banco só conversa com quem está na lista dele.

1. No Render, ainda no serviço, clique em **Connect**, no canto de cima, e na aba **Outbound**. Aparecem alguns endereços parecidos com `216.24.60.0/24`.
2. No Atlas, no menu da esquerda, abra **Database & Network Access** > **IP Access List** e clique em **Add IP Address**.
3. Cole o primeiro endereço, com a barra e o número do final, e clique em **Confirm**. Repita para cada um dos outros.

<details>
<summary>Plano B, só se não der certo de jeito nenhum</summary>

Em vez dos endereços do Render, adicione `0.0.0.0/0`. Isso deixa qualquer computador do mundo **tentar** entrar no banco, e aí só a senha protege. Use apenas com a senha criada pelo Atlas, longa e sem sentido, e troque pelos endereços certos assim que puder.

</details>

### Conferir

Abra o endereço do servidor com `/api/saude` no final. Por exemplo: `https://controle-de-gastos-api.onrender.com/api/saude`.

A primeira vez pode levar cerca de um minuto. Precisa aparecer `"banco":"conectado"`. Se aparecer outra coisa, o texto em `ajuda` diz o que conferir.

---

## Parte 3: o site (GitHub Pages)

1. No GitHub, abra o repositório **App-Finan-as** e clique em **Settings** (Configurações).
2. No menu da esquerda, clique em **Pages**. Em **Build and deployment**, no campo **Source**, escolha **GitHub Actions**.
3. Volte para a aba **Code** e abra as pastas `frontend` e `public`. Clique no arquivo `config.json`.
4. Clique no **lápis** para editar e coloque o **endereço do servidor** entre as aspas. Tem que ficar assim, com o seu endereço:

   ```json
   {
     "apiUrl": "https://controle-de-gastos-api.onrender.com"
   }
   ```

5. Clique em **Commit changes** e confirme em **Commit changes** de novo.
6. Abra a aba **Actions**. **Publicar o site** aparece com uma bolinha amarela, que quer dizer "trabalhando". Quando ficar verde, está no ar.
7. Abra https://ari-alvessk.github.io/App-Finan-as/

---

## Parte 4: a sua conta

1. No site, toque em **Criar conta grátis**. O app mostra um **código de recuperação**: guarde. É com ele que você entra se esquecer a senha.
2. Para instalar no celular:
   - **Android**: abra o site no Chrome, vá em **Mais** > **Configurações** e toque em **Instalar neste aparelho**.
   - **iPhone**: abra no Safari, toque em **Compartilhar** e em **Adicionar à Tela de Início**.
3. Vai usar sozinho? Depois de criar a sua conta, feche o cadastro: no Render, abra o serviço, vá em **Environment**, adicione `CADASTRO_ABERTO` com o valor `false` e salve. Quem já tem conta continua entrando.

---

## Se der errado

| O que aparece | O que fazer |
|---|---|
| O app diz que está acordando o servidor | É normal. No plano grátis o servidor dorme depois de 15 minutos sem uso e leva cerca de um minuto para acordar. Enquanto isso dá para anotar: o app guarda e envia depois |
| "Este site ainda não foi ligado ao servidor" | Faltou a Parte 3, passos 3 a 5: o endereço no `config.json` |
| "O servidor não está respondendo", e não passa | Abra o endereço do servidor com `/api/saude`. Se abrir, o endereço no `config.json` está diferente dele. Se não abrir, veja no Render se o serviço está **Live** |
| O Render mostra **Failed** | Abra **Logs**, no mesmo serviço: a última mensagem diz o que falta. O mais comum é ter esquecido de trocar `<db_password>` pela senha. Corrija em **Environment** > `MONGODB_URI` e salve |
| `/api/saude` fala de usuário ou senha | A senha dentro do endereço do banco está errada. Corrija no Render, em **Environment** > `MONGODB_URI`, e salve |
| `/api/saude` diz que o banco não respondeu | Confira a lista de endereços no Atlas (Parte 2) e se o banco não está pausado |
| O Atlas avisou que pausou o banco | Acontece depois de 30 dias sem ninguém usar. No Atlas, abra **Clusters** e clique em **Resume**. Os dados continuam lá |
| Em **Actions**, a linha mais nova está com X vermelho | Clique nela para ver onde parou. Se foi em **configure-pages** ou em **Publicar**, confira a Parte 3, passo 2, e clique em **Re-run all jobs**. Se foi em **Conferir os tipos e montar**, o mais comum é uma aspa ou chave que sumiu do `config.json`: compare com o passo 4 da Parte 3. Se foi em outro lugar, copie a mensagem e peça ajuda ao Claude nesta pasta |
| Em **Actions** ficou verde, mas o site não abre | Clique na linha **Publicar o site**. Se **Publicar** estiver cinza, faltou a Parte 3, passo 2. Faça esse passo e clique em **Re-run all jobs** |
| **Pages** pede para pagar | No plano grátis do GitHub o repositório precisa ser público. Fica em **Settings** > **General**, no fim da página, em **Change repository visibility**. Não há segredo nenhum dentro dele |
| O servidor parou no fim do mês | O Render dá 750 horas grátis por mês, o suficiente para um servidor. Se você tem outros lá, eles dividem essas horas |

Não achou? Copie a mensagem que apareceu, peça ajuda ao Claude nesta pasta e **não** mande junto o endereço do banco.

---

## Depois de pronto

- **Cópia dos dados**: o plano grátis do banco não garante cópia de segurança. De vez em quando, no app, abra **Configurações** > **Baixar uma cópia de tudo** e guarde o arquivo.
- **Mudar o app**: o que for enviado para a `main` do GitHub vai para o ar sozinho. O app avisa quando tem versão nova.
- **Nome e contato**: ficam em `frontend/marca.json`. O contato aparece nas páginas de Privacidade e Termos. Se o endereço do site mudar, troque também o `endereco` nesse arquivo: é ele que faz a imagem aparecer quando alguém manda o link no WhatsApp.
- **Extras, só se quiser**: mandar e-mail para quem esqueceu a senha e deixar o assistente mais esperto com inteligência artificial (paga por uso). As duas coisas se ligam no Render, em **Environment**. O nome e a explicação de cada uma estão em `backend/.env.exemplo`. Sem elas, o app funciona completo.
