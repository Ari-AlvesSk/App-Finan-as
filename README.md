# Controle de Gastos

App brasileiro para anotar gastos, cuidar de contas, cartões e faturas, e saber quanto dá para gastar por dia. Funciona no navegador, instala no celular e no computador como aplicativo e abre mesmo sem internet.

- **Site**: https://ari-alvessk.github.io/App-Finan-as/
- **Quer colocar no ar?** Siga o [COMO-PUBLICAR.md](COMO-PUBLICAR.md). Não precisa saber programar.

## O que ele faz

- Anota gasto, entrada e transferência em segundos, preenchendo, escrevendo uma frase ("uber 24,90 ontem") ou falando.
- Contas, cartões, faturas e compras parceladas, cada uma no mês certo.
- Contas fixas, rendas e assinaturas que se repetem sozinhas.
- Quanto dá para gastar por dia, limites por categoria, previsão dos próximos meses e "posso comprar isso?".
- Reservas, empréstimos e análises.
- Assistente que responde perguntas sobre os seus números e anota por você.
- Importa extrato em OFX, CSV, Excel e PDF. Exporta para Excel, CSV e Google Planilhas.
- Registro automático pelo iPhone e pelo Android, a partir do aviso do banco.
- Cópia completa dos dados para baixar e restaurar quando quiser.

O app não se conecta ao banco de ninguém, não mostra anúncio e não vende dados.

## Como está dividido

| Pasta | O que tem | Onde roda |
|---|---|---|
| [`frontend/`](frontend) | O site: React, TypeScript e Vite | GitHub Pages |
| [`backend/`](backend) | A API: Node, Fastify e MongoDB ([detalhes](backend/README.md)) | Render, com o banco no MongoDB Atlas |
| [`docs/ESPECIFICACAO.md`](docs/ESPECIFICACAO.md) | As regras do app: o que cada tela faz e como cada conta é feita | |
| [`.github/workflows/`](.github/workflows) | Testa a cada mudança e publica o site | GitHub Actions |

O formato de cada rota (o contrato) mora em `backend/src/contrato`. O site usa uma cópia idêntica, em `frontend/src/contrato`.

## Rodar neste computador

Precisa do [Node](https://nodejs.org) 24 ou mais novo. O MongoDB é baixado sozinho na primeira vez.

```
cd backend
npm ci
npm run dev        # API em http://localhost:3333, com banco local
npm run semear     # conta de demonstração, com uns 4 meses de dados
```

Em outra janela:

```
cd frontend
npm ci
npm run dev        # site em http://localhost:5173
```

O e-mail e a senha da demonstração estão em `backend/src/dev/demonstracao.ts`. Ela só existe no banco local.

| Comando, em `frontend/` | O que faz |
|---|---|
| `npm test` | Testes rápidos: leitura de extratos, dinheiro, datas, fila sem internet |
| `npm run ponta` | Usa o app de verdade no Edge, contra a API e o banco locais |
| `npm run tipos` | Confere os tipos |
| `npm run build` | Monta o site em `dist/` |
| `npm run contrato` | Copia de novo o contrato da API |
| `npm run icones` | Refaz os ícones do aplicativo a partir de `public/icone.svg` e a imagem que aparece quando alguém manda o link (`public/previa.jpg`) |

## Mudar o nome, as cores e o contato

- Nome, frase, contato e endereço do site: `frontend/marca.json`. Depois de mudar o nome ou a frase, rode `npm run icones` para refazer a imagem do link.
- Cores, letra e cantos: `frontend/src/estilo/tokens.css`.
- Endereço da API: `frontend/public/config.json`.
