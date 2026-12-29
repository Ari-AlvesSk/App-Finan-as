# Como trabalhar neste projeto

App de controle de gastos para uso real, feito para brasileiros que não entendem de finanças. A pessoa dona do projeto não programa: explique em português simples, sem jargão, e não peça para ela rodar comando.

- Regras do app: `docs/ESPECIFICACAO.md`. Em dúvida, ela manda. Mudou uma regra, mude lá também.
- `frontend/`: site em React, publicado no GitHub Pages. `backend/`: API no Render, com MongoDB Atlas. Como rodar: `README.md`. Como publicar: `COMO-PUBLICAR.md`.
- Código, textos do app e documentação em português do Brasil. Textos curtos, com acento, sem travessão e sem palavra técnica na tela.

## Regras que não podem quebrar

- **Dinheiro** é inteiro de centavos, do banco até a tela. Data é texto `AAAA-MM-DD`; mês é `AAAA-MM`.
- **"Hoje" vem do servidor** (`pessoa.hoje`), nunca do relógio do aparelho.
- **A conta é feita na API** e chega pronta. O site não recalcula saldo, fatura nem previsão.
- Pagar fatura não é gasto novo. Transferência não é gasto nem entrada. O previsto não conta como lançado. A fatura leva o nome do mês em que **vence**.
- Gravação nova manda um `id` criado no site (`novoId()`), para repetir o pedido sem duplicar.
- A pessoa só vê o que é dela: no banco, tudo passa por `backend/src/banco`, que exige o dono.
- Nenhum segredo no repositório, que é público. O site não carrega nada de fora: nem letra, nem script, nem imagem.
- O service worker (`frontend/ferramentas/sw.js`) nunca guarda resposta da API.

## Antes de dizer que terminou

Em `frontend/` e em `backend/`: `npm run tipos`, `npm test` e `npm run build`. Mexeu em tela: rode `npm run ponta` e olhe a tela em 360 e 1280 px, no escuro e no claro. Não rode `npm audit fix`.

Mudou `backend/src/contrato`: rode `npm run contrato` em `frontend/`. Um teste compara os dois lados.

## Mapa do site (`frontend/src`)

| Pasta | O que tem |
|---|---|
| `api/` | Falar com o servidor: pedido, sessão, fila sem internet, telas guardadas, servidor dormindo |
| `ui/` | Peças prontas: botão, campo, folha, cartão, lista, aviso, pergunta. Use estas antes de criar outra |
| `estilo/tokens.css` | Todas as cores e medidas. Fora dele não existe cor escrita à mão, e um teste confere |
| `ui/estilo/vidro.css` | O vidro. Só em controle (botão, menu, pílula, aviso), nunca em cartão nem vidro sobre vidro |
| `moldura/` | Menu, barra de baixo, faixa do servidor, instalar e atualizar o app |
| `telas/` | Uma pasta por tela. `rotas.tsx` liga endereço e tela |
| `leitura/` | Lê OFX, CSV, Excel e PDF no navegador |
| `graficos/` | Gráficos em SVG, com tabela para leitor de tela |
| `util/` | Dinheiro, datas, textos e o que é do navegador |

- Janela com formulário: monte o componente só enquanto está aberta e siga uma que já existe, como `telas/contas/FolhaDaConta.tsx`.
- Toda tela tem carregando, vazio, erro e sem internet. O componente `Espera` cuida disso.
- Há duas cores (vermelho e grafite), cada uma no escuro e no claro. Alerta e valor negativo nunca dependem só da cor: levam palavra, ícone ou sinal.
- Toque de pelo menos 44 px, texto com contraste de 4,5:1 e nada saindo para o lado em 320 px.

## Publicar

Enviar para a `main` já publica: o que muda em `frontend/` vai para o GitHub Pages; o que muda em `backend/`, para o Render. Por isso, só envie com os testes passando e quando a pessoa pedir.
