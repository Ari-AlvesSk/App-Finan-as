# Como colocar o app no ar

Este guia é para quem nunca programou. Faça na ordem, um passo por vez.

O app tem três partes. O site e o servidor já existem. **Falta o banco**: são as partes 1 e 2 deste guia.

| Parte | Para que serve | Onde fica | Endereço |
|---|---|---|---|
| Site | As telas que você usa | GitHub Pages | https://ari-alvessk.github.io/App-Finan-as/ |
| Servidor | Faz as contas e protege os dados | Render | https://controle-de-gastos-api-n0p0.onrender.com |
| Banco | Guarda tudo o que é anotado | MongoDB Atlas | É um segredo: só você e o servidor têm |

Os três têm plano grátis, e o app foi feito para caber neles.

**Antes de começar**, abra um bloco de notas no computador. Você vai guardar nele o **endereço do banco**.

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

## Parte 2: ligar o servidor ao banco (Render)

O servidor já está no ar, com o nome **controle-de-gastos-api**. Falta dizer a ele onde fica o banco.

1. Abra https://dashboard.render.com, entre com a sua conta do **GitHub** e clique em **controle-de-gastos-api**.
2. No menu da esquerda, clique em **Environment**. Na linha **MONGODB_URI** está um endereço de mentira, que só serviu para o servidor poder ligar. Clique em **Edit**, apague esse texto e cole o **endereço do banco**, com a senha no lugar certo.
3. Salve em **Save and deploy** e espere aparecer **Live**.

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

Abra https://controle-de-gastos-api-n0p0.onrender.com/api/saude

A primeira vez pode levar cerca de um minuto. Precisa aparecer `"banco":"conectado"`. Se aparecer outra coisa, o texto em `ajuda` diz o que conferir.

---

## Parte 3: a sua conta

1. Abra https://ari-alvessk.github.io/App-Finan-as/ e toque em **Criar conta grátis**. O app mostra um **código de recuperação**: guarde. É com ele que você entra se esquecer a senha.
2. Para instalar no celular:
   - **Android**: abra o site no Chrome, vá em **Mais** > **Configurações** e toque em **Instalar neste aparelho**.
   - **iPhone**: abra no Safari, toque em **Compartilhar** e em **Adicionar à Tela de Início**.
3. Vai usar sozinho? Depois de criar a sua conta, feche o cadastro: no Render, abra o serviço, vá em **Environment**, adicione `CADASTRO_ABERTO` com o valor `false` e salve. Quem já tem conta continua entrando.

---

## Se der errado

| O que aparece | O que fazer |
|---|---|
| O app diz que está acordando o servidor | É normal. No plano grátis o servidor dorme depois de 15 minutos sem uso e leva cerca de um minuto para acordar. Enquanto isso dá para anotar: o app guarda e envia depois |
| "O servidor não alcança o banco de dados" | É o normal enquanto o banco não está ligado: faça as partes 1 e 2. Se já fez, o texto do próprio aviso diz o que conferir |
| "Este site ainda não foi ligado ao servidor" | O endereço do servidor sumiu do `config.json`. Veja **Dizer ao site qual é o servidor**, no fim deste guia |
| "O servidor não está respondendo", e não passa | Abra https://controle-de-gastos-api-n0p0.onrender.com/api/saude. Se abrir, o endereço no `config.json` está diferente dele. Se não abrir, veja no Render se o serviço está **Live** |
| O Render mostra **Failed** | Abra **Logs**, no mesmo serviço: a última mensagem diz o que falta. O mais comum é ter esquecido de trocar `<db_password>` pela senha. Corrija em **Environment** > `MONGODB_URI` e salve |
| `/api/saude` fala de usuário ou senha | A senha dentro do endereço do banco está errada. Corrija no Render, em **Environment** > `MONGODB_URI`, e salve |
| `/api/saude` diz que o endereço não existe | No Render, `MONGODB_URI` ainda está com o endereço de mentira ou foi copiado pela metade. Copie de novo no Atlas (Parte 1, passo 5) |
| `/api/saude` diz que o banco não respondeu | Confira a lista de endereços no Atlas (Parte 2) e se o banco não está pausado |
| O Atlas avisou que pausou o banco | Acontece depois de 30 dias sem ninguém usar. No Atlas, abra **Clusters** e clique em **Resume**. Os dados continuam lá |
| Em **Actions**, a linha mais nova está com X vermelho | Clique nela para ver onde parou. Se foi em **configure-pages** ou em **Publicar**, veja **Ligar o site de novo**, no fim deste guia. Se foi em **Conferir os tipos e montar**, o mais comum é uma aspa ou chave que sumiu do `config.json`: compare com o modelo em **Dizer ao site qual é o servidor**. Se foi em outro lugar, copie a mensagem e peça ajuda ao Claude nesta pasta |
| Em **Actions** ficou verde, mas o site não abre | Clique na linha **Publicar o site**. Se **Publicar** estiver cinza, o site está desligado: veja **Ligar o site de novo**, no fim deste guia |
| **Pages** pede para pagar | No plano grátis do GitHub o repositório precisa ser público. Fica em **Settings** > **General**, no fim da página, em **Change repository visibility**. Não há segredo nenhum dentro dele |
| O servidor parou no fim do mês | O Render dá 750 horas grátis por mês, o suficiente para um servidor. Se você tem outros lá, eles dividem essas horas |

Não achou? Copie a mensagem que apareceu, peça ajuda ao Claude nesta pasta e **não** mande junto o endereço do banco.

---

## Depois de pronto

- **Cópia dos dados**: o plano grátis do banco não garante cópia de segurança. De vez em quando, no app, abra **Configurações** > **Baixar uma cópia de tudo** e guarde o arquivo.
- **Mudar o app**: o que for enviado para a `main` do GitHub vai para o ar sozinho. O app avisa quando tem versão nova.
- **Nome e contato**: ficam em `frontend/marca.json`. O contato aparece nas páginas de Privacidade e Termos. Se o endereço do site mudar, troque também o `endereco` nesse arquivo: é ele que faz a imagem aparecer quando alguém manda o link no WhatsApp.
- **Extras, só se quiser**: mandar e-mail para quem esqueceu a senha e deixar o assistente mais esperto com inteligência artificial (paga por uso). As duas coisas se ligam no Render, em **Environment**. O nome e a explicação de cada uma estão em `backend/.env.exemplo`. Sem elas, o app funciona completo.

---

## Só se precisar refazer

O servidor e o site já foram criados. Estes passos só servem se um deles for apagado.

<details>
<summary>Criar o servidor de novo (Render)</summary>

1. Abra https://dashboard.render.com e entre com a sua conta do **GitHub**.
2. Clique em **New** e depois em **Blueprint**.
3. Ache **App-Finan-as** na lista e clique em **Connect**. Se ele não aparecer, o próprio Render mostra o botão para liberar o acesso a esse repositório no GitHub.
4. Em **Blueprint Name**, escreva qualquer nome.
5. O Render lê a receita que já vem pronta no projeto e pede só um valor: **MONGODB_URI**. Cole ali o **endereço do banco**, com a senha no lugar certo.
6. Clique em **Deploy Blueprint** e espere aparecer **Live**.
7. Abra o serviço. No alto fica o endereço novo, que termina em `.onrender.com`. Copie e siga **Dizer ao site qual é o servidor**, logo abaixo.

</details>

<details>
<summary>Dizer ao site qual é o servidor (GitHub)</summary>

1. No GitHub, abra o repositório **App-Finan-as** e as pastas `frontend` e `public`. Clique no arquivo `config.json`.
2. Clique no **lápis** para editar e coloque o endereço do servidor entre as aspas. Tem que ficar assim:

   ```json
   {
     "apiUrl": "https://controle-de-gastos-api-n0p0.onrender.com"
   }
   ```

3. Clique em **Commit changes** e confirme em **Commit changes** de novo.
4. Abra a aba **Actions**. **Publicar o site** aparece com uma bolinha amarela, que quer dizer "trabalhando". Quando ficar verde, está no ar.

</details>

<details>
<summary>Ligar o site de novo (GitHub Pages)</summary>

1. No repositório **App-Finan-as**, clique em **Settings** e, no menu da esquerda, em **Pages**.
2. Em **Build and deployment**, no campo **Source**, escolha **GitHub Actions**.
3. Abra a aba **Actions**, clique em **Publicar o site**, na esquerda, e depois em **Run workflow**.

</details>
