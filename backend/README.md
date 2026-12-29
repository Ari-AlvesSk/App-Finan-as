# API do Controle de Gastos

Node, TypeScript, Fastify e MongoDB. As regras completas estão em [`../docs/ESPECIFICACAO.md`](../docs/ESPECIFICACAO.md).

## Rodar neste computador

Precisa do Node 24 ou mais novo. Não precisa instalar o MongoDB: na primeira vez ele é baixado sozinho.

```
npm ci
npm run dev        # abre o banco local e a API em http://localhost:3333
npm run semear     # refaz a conta de demonstração, com uns 4 meses de dados
```

O e-mail e a senha da demonstração estão em `src/dev/demonstracao.ts`. Ela só é criada em banco local, nunca em produção.

| Comando | O que faz |
|---|---|
| `npm test` | Todos os testes. Os de API usam um MongoDB de verdade |
| `npm run test:puros` | Só as contas, sem banco (3 segundos) |
| `npm run tipos` | Confere os tipos |
| `npm run build` | Junta tudo em `dist/servidor.mjs` |
| `npm start` | Liga o arquivo do `dist` (precisa de `MONGODB_URI`) |

Para mudar alguma variável, copie `.env.exemplo` com o nome `.env`. Cada uma está explicada lá.

## Onde está cada coisa

| Pasta | Conteúdo |
|---|---|
| `src/contrato` | Rotas, formatos e mensagens de erro. É a pasta que o site copia |
| `src/dominio` | As contas de dinheiro, sem banco e sem relógio: tudo entra por parâmetro |
| `src/banco` | Único lugar que fala com as coleções, sempre com o `usuario_id` da pessoa |
| `src/servicos` | O que cada rota faz |
| `src/rotas` | Liga cada rota do contrato ao serviço: confere entrada, sessão e limites |
| `src/ia` | Assistente com IA. Só carrega quando há chave |
| `src/dev` | Banco local e conta de demonstração |

## Regras que não podem quebrar

- Dinheiro é número inteiro de centavos. Data é texto `AAAA-MM-DD`, no fuso da pessoa.
- Pagar fatura não é gasto novo. O previsto não é gravado como lançado. Transferência não muda o total.
- Ninguém usa uma coleção fora de `src/banco`. Toda referência recebida é conferida antes de gravar.
- Dentro de uma transação, uma operação por vez: a função pode ser repetida pelo MongoDB.
- Campo novo num documento entra também em `src/banco/esquema.ts` e em `src/servicos/copia.ts`.
- Rota nova precisa de receita em `testes/api/isolamento.teste.ts`, senão o teste falha.

## Quando não conecta no banco

Abra `/api/saude`. Com `"banco": "conectado"`, está tudo certo. Senão, o campo `ajuda` diz o que conferir.
