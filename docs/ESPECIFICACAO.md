# Especificação do app de controle de gastos

Documento de referência de toda a equipe. Se o código e este documento discordarem, ou o código está errado ou a mudança precisa ser anotada aqui com o motivo.

## 1. O que é

Web app brasileiro de finanças pessoais, instalável no celular (PWA) e bom também no computador. A pessoa anota gastos em segundos, vê para onde o dinheiro vai, o que falta pagar e **quanto pode gastar por dia sem ficar no vermelho**.

- **Repositório**: `https://github.com/Ari-AlvesSk/App-Finan-as` (público, vazio em 28/12/2026, escolhido pela pessoa). Vai tudo nele.
- **Front**: site estático, publicado no GitHub Pages em `https://ari-alvessk.github.io/App-Finan-as/`. Usar `base: './'` no Vite e caminhos relativos no manifesto, para não depender do nome do repositório.
- **Back**: API Node no Render (plano grátis).
- **Banco**: **MongoDB** (escolha da pessoa), no Atlas, plano grátis.
- Várias pessoas podem se cadastrar. Os dados de uma nunca aparecem para outra.
- Quem vai publicar é uma pessoa que não programa. Tudo tem que funcionar sem chave paga nenhuma; IA e e-mail são extras opcionais.

O app de referência que a pessoa mostrou serve só como lista de funções. **Não copiar** nome, mascote, logotipo, textos nem a identidade visual dele (roxo com amarelo e pinguim). Não usar logotipo de banco: usar inicial do nome sobre a cor do banco. Não citar o app de referência em nenhum arquivo.

Nome provisório: `Controle de Gastos`. O nome mora num lugar só (`frontend/marca.json`, ver 3) para poder trocar.

## 2. Fatos de hospedagem já conferidos (28/12/2026)

| Fato | O que isso obriga |
|---|---|
| Atlas grátis (M0): 0,5 GB somando índices, 500 conexões, **100 operações por segundo** (acima disso fica lento), MongoDB 8.0, conjunto de 3 réplicas (aceita transação), sem `$where` nem JavaScript no servidor, ordenação em memória até 32 MB | Poucas idas ao banco por tela (uma rota agregada por tela principal), índices certos, `maxPoolSize: 5` |
| Atlas grátis não expira, mas **pausa após 30 dias sem conexão** (dá para religar) e não tem backup garantido | Avisar no guia; "baixar meus dados" e "restaurar" bem visíveis |
| Atlas só aceita conexão de IP liberado; o Render mostra os IPs de saída em Connect > Outbound, compartilhados por região | O guia ensina a liberar essas faixas; `0.0.0.0/0` só como plano B, explicando o risco e exigindo senha forte |
| Render grátis **dorme após 15 min**, acorda em cerca de 1 min | Front mostra "acordando o servidor" com carinho e tenta de novo sozinho; anotação rápida entra numa fila local e sincroniza depois |
| Render grátis: 0,1 CPU e 512 MB | Partida rápida (empacotar com esbuild, importar o SDK de IA só se houver chave); arquivos são lidos no navegador, não no servidor; cópia, restauração, planilha e importação rodam uma por vez, porque juntas estouram a memória e derrubam a API para todo mundo |
| Render grátis bloqueia portas 25, 465 e 587 | E-mail só por API HTTP (Brevo ou Resend) e opcional |
| Disco do Render é apagado a cada reinício | Nada em arquivo local em produção. Sem `MONGODB_URI` em produção: parar com mensagem clara |
| O Render considera o serviço no ar quando a porta responde | Abrir a porta primeiro e conectar no banco em paralelo; a rota de saúde **não** toca no banco; banco fora do ar vira erro 503 com mensagem amigável, sem derrubar o processo |
| Se `NODE_ENV=production`, `npm ci` pula as devDependencies | Build no Render: `npm ci --include=dev && npm run build` |
| GitHub Pages grátis exige repositório público e não permite cabeçalhos HTTP nem rota de SPA | Rotas com `#`, CSP em `<meta>`, nenhum segredo no repositório |
| `github.io` e `onrender.com` são sites diferentes; o Safari bloqueia cookie de terceiro | Login por token no cabeçalho `Authorization`, não por cookie |
| Render: Node padrão 26.15.1; regiões `oregon, ohio, virginia, frankfurt, singapore`; campos `runtime`, `autoDeployTrigger` (os antigos `env` e `autoDeploy` estão obsoletos); `sync: false` só pergunta o valor na criação do Blueprint | Usar `virginia` no Render e AWS `us-east-1` (N. Virginia) no Atlas, para ficarem perto |

## 3. Estrutura e tecnologia

Um repositório só, dois projetos independentes (cada um com seu `package.json` e `package-lock.json`):

```
controle-de-gastos/
  README.md  COMO-PUBLICAR.md  CLAUDE.md  render.yaml  .gitignore
  .github/workflows/publicar-front.yml   (GitHub Pages)
  .github/workflows/testes.yml           (testes dos dois lados)
  docs/ESPECIFICACAO.md
  backend/   src/ testes/
  frontend/  src/ public/ testes/ marca.json
```

- **Backend**: TypeScript estrito, Fastify, Zod e o driver oficial `mongodb` (sem Mongoose). As contas de dinheiro ficam em funções puras, sem banco, fáceis de testar.
- **Banco local e de teste**: `mongodb-memory-server-core` (igual ao `mongodb-memory-server`, mas sem baixar o banco durante o `npm ci` do Render) com replica set de 1 nó (para ter transação) e MongoDB 8.0, igual ao Atlas. O executável vem do site oficial na primeira vez. O programa e os dados de desenvolvimento ficam fora do projeto e sobrevivem ao reinício; `PASTA_DO_BANCO_LOCAL` escolhe onde, com cache do WiredTiger limitado a 0,25 GB. Se `MONGODB_URI` existir, usa ela.
- **Frontend**: React + Vite + TypeScript estrito, TanStack Query, roteador com hash. CSS próprio com tokens (`tokens.css`) e um kit de componentes em `src/ui/`; **as telas só usam o kit e os tokens**, nunca cor solta, para o design poder mudar sem mexer nas telas. Ícones `lucide-react`. Gráficos em SVG próprio (`src/graficos/`).
- `frontend/marca.json`: nome, frase, cores do tema do navegador, contato opcional. Alimenta título, manifesto, telas e textos legais.
- `frontend/public/config.json`: `{ "apiUrl": "..." }`. Lido em tempo de execução; o Vite também o lê no build para montar o `connect-src` da CSP. Em desenvolvimento usar `http://localhost:3333`.
- Tipos da API: fonte única em `backend/src/contrato/`. Nenhum lado importa arquivo de fora da própria pasta; um script copia os tipos para o front e um teste falha se divergirem.
- Versões atuais no npm (muitas são mais novas do que a memória de vocês; conferir os tipos e a documentação dentro de `node_modules` em vez de supor): react 19.3, vite 8.4, typescript 7.1, fastify 5.12, zod 4.6, mongodb 8.0, mongodb-memory-server 12.1, react-query 5.109, react-router 8.5, vitest 5.1, playwright 1.66, pdfjs-dist 6.5, read-excel-file 9.3, write-excel-file 4.1, vite-plugin-pwa 2.0, @anthropic-ai/sdk 1.25. Não usar o pacote `xlsx` do npm (abandonado e com falhas conhecidas).
- Node local: 26.13. `engines`: `>=24 <27`.

Regras do MongoDB:
- `_id` é UUID em texto (o cliente pode mandar, ver 4.2). Datas de negócio são texto `'AAAA-MM-DD'` (comparam na ordem certa e não têm fuso); instantes (`criado_em`, `expira_em`) são `Date`.
- **Acesso sempre por uma camada com escopo**: `dados(usuarioId).lancamentos...` coloca `usuario_id` em todo filtro, inserção, atualização, agregação e `$lookup`. Ninguém usa a coleção crua fora dessa camada; um teste garante.
- O MongoDB não tem chave estrangeira: toda referência recebida (conta, cartão, categoria, reserva, recorrência, fatura) é conferida antes de gravar (existe e é da pessoa). Apagar algo em uso arquiva ou pergunta para onde mover; nunca deixa referência órfã.
- Gravações com vários documentos (parcelas, importação, desfazer, excluir conta) dentro de `withTransaction`.
- Índices criados na partida, sem erro se já existirem: únicos para e-mail normalizado, hash de token, `(usuario_id, recorrencia_id, ocorrencia)` (parcial) e `(usuario_id, estabelecimento)` das regras; TTL para sessões e tokens vencidos; e os das consultas mais usadas.
- Validação `$jsonSchema` nas coleções como rede de segurança (valor inteiro e positivo, data no formato certo). Um documento de versão do esquema permite mudanças futuras.
- Injeção de NoSQL: Zod estrito em corpo, query e parâmetros; nunca repassar objeto do cliente para um filtro; texto de busca escapado antes do `$regex`. Testar com `{"$gt": ""}` no lugar de e-mail e senha.

## 4. Regras de negócio

### 4.1 Dinheiro e datas
- Dinheiro é sempre número **inteiro em centavos**, no banco e no código. Nunca fração de centavo.
- Datas de lançamento são só dia (`AAAA-MM-DD`), sem hora e sem fuso. "Hoje" é calculado no **fuso da pessoa** (`America/Sao_Paulo` por padrão), nunca no do servidor, que roda em UTC.
- Mês de referência: `AAAA-MM`. Dia que não existe no mês cai no último dia (31 vira 28, 29 ou 30).

### 4.2 Lançamentos
Campos principais: `tipo`, `sentido` (`entrada`/`saida`), `descricao`, `valor` (positivo), `data`, `status` (`pago`/`pendente`), conta ou cartão, categoria, observação, origem.

| tipo | mexe no saldo da conta | conta em receitas/despesas |
|---|---|---|
| `despesa` (saida) | sim, se paga e em conta | sim |
| `despesa` com `entrada` | estorno: devolve | diminui a despesa |
| `receita` | sim, se recebida | sim |
| `transferencia` | sai de uma, entra em outra | não |
| `pagamento_fatura` | sai da conta | **não** (as compras já contaram) |
| `emprestimo` | sim | não |
| `ajuste` | sim | não |

- Compra no cartão não mexe em conta; vai para a fatura.
- **Saldo da conta** = saldo inicial + movimentos pagos com `data >= data do saldo inicial`. Movimento mais antigo que o saldo inicial aparece nas análises, mas não altera o saldo (o saldo informado já o incluía); avisar isso na importação.
- **Saldo das contas** (tela inicial) = soma das contas marcadas "incluir no saldo" menos o que está guardado em reservas ligadas a essas contas ou sem conta.
- O cliente pode mandar o `id` (UUID) do lançamento: repetir o envio não duplica.

### 4.3 Cartão e fatura
Cartão tem dia de fechamento **F** e de vencimento **V**. A fatura é identificada pelo mês do **vencimento**.
- Se `V > F`, a fatura do mês R fecha em R. Se `V <= F`, fecha no mês anterior a R.
- Compra **antes** do fechamento entra nessa fatura; compra **no dia do fechamento** vai para a seguinte (opção por cartão para inverter).

| F | V | compra | fatura |
|---|---|---|---|
| 20 | 27 | 2026-12-19 | 2026-12 |
| 20 | 27 | 2026-12-20 | 2027-01 (com a opção invertida: 2026-12) |
| 28 | 5 | 2026-12-27 | 2027-01 (vence 05/01) |
| 28 | 5 | 2026-12-28 | 2027-02 (vence 05/02) |
| 31 | 10 | 2027-02-27 | 2027-03 |
| 31 | 10 | 2027-02-28 | 2027-04 |

- A referência fica gravada no lançamento; a pessoa pode mover uma compra de fatura. Mudar F ou V do cartão pergunta se recalcula as faturas em aberto.
- **Parcelas**: a soma tem que bater no centavo; a sobra vai na primeira (R$ 100,00 em 3x = 33,34 + 33,33 + 33,33). A parcela k vai para a fatura da primeira + (k-1) meses e tem data da compra + (k-1) meses, sempre calculada a partir da data original (31/01, 28/02, 31/03). Ao cadastrar uma compra já em andamento dá para começar da parcela X de N. Editar ou apagar pergunta: só esta, esta e as próximas, ou todas.
- Total da fatura = compras - estornos. Situação: aberta, fechada, vencida, parcial, paga. Pagar cria `pagamento_fatura` saindo de uma conta; pode ser parcial.
- Limite disponível = limite - tudo que ainda não foi pago (inclusive parcelas futuras).
- **Cartão adicional**: aponta para o titular, usa a fatura e o limite dele, e a compra mostra em qual cartão foi feita.
- **Melhor cartão para comprar hoje**: o que joga o vencimento mais para frente, com limite disponível.
- **Cabe na próxima fatura**: `max(0, min(S(d)))` para `d` do vencimento até 30 dias depois, onde `S(d)` é o caixa projetado de 4.6 com o gasto médio diário, limitado ao limite disponível.

### 4.4 Mês do gasto
"Gastos do mês", limites e análises somam por **competência**. Compra no cartão conta no mês da compra (cada parcela no seu mês). Nas configurações dá para trocar para "mês em que a fatura vence".
- `total = pago + a pagar`. No cartão, "pago" é quando a fatura está quitada. Contas fixas previstas e ainda não confirmadas entram em "a pagar".
- Caixa (4.6), calendário e projeções usam sempre a data em que o dinheiro sai de verdade (vencimento da fatura).

### 4.5 Contas fixas e rendas (recorrências)
- Despesa ou receita; valor fixo ou variável; semanal, quinzenal, mensal, a cada N meses ou anual; por **dia do mês** ou **N-ésimo dia útil**; em conta ou no cartão; início e fim; marcada ou não como assinatura; confirmação manual ou automática na data.
- As ocorrências são **virtuais** (calculadas) e só viram lançamento quando confirmadas, com chave única `(recorrencia, ocorrencia)`: confirmar duas vezes não duplica. Dá para pular um mês, mudar só um mês ou mudar deste em diante.
- Recorrência no cartão vira compra sozinha quando a data chega. O disparo é feito nas leituras (o servidor dorme, então não existe agendador).
- **Dia útil**: feriados nacionais (01/01, Sexta-feira Santa, 21/04, 01/05, 07/09, 12/10, 02/11, 15/11, 20/11, 25/12). Por padrão o sábado conta como dia útil (regra do salário na CLT) e, se o resultado cair no sábado, antecipa para sexta. Dá para desligar o sábado.

| mês | 5º dia útil contando sábado | sem contar sábado |
|---|---|---|
| 2026-11 | sex 06/11 (caiu no sábado 07) | seg 09/11 |
| 2026-12 | sex 04/12 (caiu no sábado 05) | seg 07/12 |
| 2027-01 | qui 07/01 | sex 08/01 |
| 2027-05 | sex 07/05 | sex 07/05 |

- Palavras associadas (ex.: nome que aparece no Pix): um gasto importado ou capturado que combine com uma conta fixa em aberto é proposto como o pagamento dela, mesmo com valor diferente.

### 4.6 Quanto posso gastar por dia
O valor que a pessoa pode gastar **todo dia**, de hoje até o fim do horizonte, sem a conta ficar negativa em nenhum dia.
- Horizonte: até `max(hoje + 29 dias, último dia do mês)`.
- `S(t)` = saldo das contas (já sem reservas) + eventos até o dia t. Eventos: receitas futuras previstas (+), contas em aberto (-), faturas em aberto no vencimento (-), parcelas de empréstimo que devo (-). Conta atrasada e não paga conta como hoje. Receita atrasada e não confirmada **não** entra e gera aviso. O que me devem não entra.
- `porDia = piso(min sobre t de S(t) / t)`, com t = 1 para hoje. Se der negativo, mostra zero e quanto falta. Devolver também o dia mais apertado e a lista de eventos, para a tela explicar a conta.
- Mostrar "estimativa provisória" com os motivos quando faltar renda cadastrada, houver renda atrasada sem confirmar ou conta variável sem valor.

Exemplo obrigatório: hoje 2026-12-28, saldo R$ 1.000,00, aluguel R$ 800,00 em 2027-01-05, salário R$ 3.000,00 em 2027-01-08. Resultado: **R$ 18,18 por dia**, dia mais apertado 2027-01-07 (200,00 / 11 dias).

### 4.7 Posso comprar isso?
Entrada: valor, à vista ou parcelado (2 a 360), conta ou cartão, data. Simula o caixa dia a dia por até 12 meses com e sem a compra, descontando o **gasto variável médio por dia** (últimos 90 dias, só gastos que não são conta fixa nem parcela e que saem do caixa: o que é pago com conta fora do saldo, como o vale, não entra; com menos de 14 dias de histórico, avisar que é provisório).
- **Não cabe**: o caixa fica negativo em algum dia com a compra, ou falta limite no cartão. Se já ficava negativo sem ela, dizer isso e quando o dinheiro acabaria.
- **Cabe apertado**: sobra menos de 10% da renda mensal (mínimo R$ 100) no pior dia, ou estoura o limite mensal ou da categoria.
- **Cabe**: o resto.
- Devolve primeira parcela (valor e data), tabela por mês com e sem a compra, efeito no valor por dia e "comparar meses" (a primeira data em que cabe, nos próximos 6 meses).

### 4.8 Planejamento
- Limite mensal geral e por categoria (subcategoria soma na mãe), com barra e aviso em 80% e 100%.
- Regra 50/30/20 sobre a renda do mês. Grupo da categoria: necessidade, desejo ou poupança; aportes em reservas contam como poupança.
- Projeção de 12 meses e calendário do dinheiro (o que entra e sai em cada dia, com saldo previsto).

### 4.9 Categorias que aprendem
Ordem: regra aprendida da pessoa, dicionário de palavras, "Outros". Quando ela corrige a categoria, grava a regra para aquele estabelecimento e oferece aplicar aos lançamentos antigos iguais. Normalizar o nome (maiúsculas, sem acento, sem `PAG*`, `MP *`, `IFD*`, números e cidade). Categorias padrão criadas no cadastro, com ícone, cor e grupo; a pessoa cria, edita, arquiva e aninha (um nível).

### 4.10 Reservas e empréstimos
- Reserva: meta opcional, data opcional, guardar e retirar, progresso e quanto guardar por mês. É dinheiro separado, não sai da conta.
- Empréstimo: peguei ou emprestei; pessoa, valor, data, previsão; pagamentos parciais; quanto falta. Não conta como receita nem despesa.

## 5. Funções e telas

Celular primeiro (barra embaixo: Início, Gastos, botão de anotar no centro, Análises, Mais). No computador, menu lateral com tudo e melhor uso da largura.

1. **Página inicial pública**: o que o app faz, entrar, criar conta. Sem depoimento, número ou prêmio inventado.
2. **Criar conta, entrar, sair, recuperar senha, privacidade, termos.**
3. **Primeiros passos** (pode pular): saldo de hoje, renda, contas fixas mais comuns, cartão, limite mensal.
4. **Início**: saldo das contas (com olho para esconder valores), gastos do mês (pago e a pagar), entradas, limite mensal, quanto posso gastar por dia (com "ver a conta"), posso comprar isso?, avisos (contas a vencer, faturas, rendas a confirmar, itens para revisar), últimos gastos. Troca de mês.
5. **Anotar** (abre em 1 toque, salva em segundos): valor com teclado numérico, descrição que sugere categoria e cartão pelo histórico, parcelas, data, pago ou não. Também por frase ("50 mercado nubank") e por voz (reconhecimento de fala do navegador). `#/rapido` abre direto, com `?valor=&descricao=`.
6. **Gastos**: lista por dia, busca, filtros (mês, categoria, conta, cartão, situação, tipo), editar, apagar com desfazer, marcar como pago, seleção múltipla.
7. **Contas**: saldos, transferir, ajustar saldo, extrato.
8. **Cartões e faturas**: limite, fatura atual e futuras, parcelas em andamento, pagar, melhor cartão hoje, cabe na próxima fatura.
9. **Contas fixas, rendas e assinaturas** (total por mês e por ano).
10. **Planejamento**: limites, 50/30/20, projeção, calendário, posso comprar isso?
11. **Reservas e metas. Empréstimos.**
12. **Análises**: por categoria (com subcategoria), evolução por mês, gasto acumulado contra o mês anterior, maiores estabelecimentos, resumo do mês em palavras.
13. **Assistente** (seção 6).
14. **Importar e exportar. Planilha viva. Registro automático** (seção 7).
15. **Categorias. Configurações**: nome, tema (claro, escuro, automático), mês do gasto no cartão, trocar senha, aparelhos conectados, código de recuperação, baixar meus dados, excluir conta.

Em toda tela: carregando, vazio (com o próximo passo), erro (com tentar de novo) e sem internet.

## 6. Assistente

Conversa em português que **propõe e só salva depois do sim**: cada proposta vira um cartão com editar, confirmar e descartar. Histórico guardado e apagável.

**Motor local (sempre disponível, sem custo)**, no backend, com testes. Precisa entender, no mínimo:

| frase | resultado |
|---|---|
| gastei 50 no mercado no nubank | despesa 50,00, Mercado, Nubank (se houver conta e cartão com esse nome, perguntar qual) |
| uber 24,90 | despesa 24,90, transporte |
| paguei 1.200,00 de aluguel ontem | 1.200,00, data de ontem |
| comprei um tênis de 300 reais em 3x no cartão inter | 300,00 em 3 parcelas |
| recebi 3 mil de salário | receita 3.000,00 |
| gastei 50 no mercado e 20 de uber | duas despesas |
| gastei vinte e cinco reais na padaria | 25,00 |
| 30 conto de lanche / 2k / 1,5 mil / R$ 1.234,56 / 10 reais e 50 centavos | valores certos |
| almoço 32,50 dia 15 / sexta passada / anteontem / 12/11 / 3 de dezembro | data passada mais próxima |
| transferi 200 do inter para o nubank | transferência |
| aluguel 1200 todo dia 10 / netflix 44,90 todo mês no cartão nubank | conta fixa / assinatura |
| meu salário é 3500 no quinto dia útil | renda recorrente |
| guardei 100 na reserva viagem / emprestei 50 pro joão / paguei a fatura do nubank | aporte / empréstimo / pagamento do que falta |
| quanto gastei esse mês? / com mercado em novembro? / quanto posso gastar hoje? / qual a fatura do nubank? / o que tenho para pagar? | resposta com números reais |
| posso comprar uma tv de 2000 em 10x? | simulação |
| apaga o último gasto | propõe apagar |

Se não entender, diz o que entendeu, pergunta o que falta e dá exemplos. Nunca inventa valor.

**Modo IA (opcional)**: liga sozinho se `ANTHROPIC_API_KEY` existir. API Messages com o SDK oficial, modelo de `ANTHROPIC_MODEL` (padrão `claude-opus-5-6`). Ferramentas de consulta (dados só da pessoa logada, vindos da sessão, nunca de parâmetro do modelo) e ferramentas de **proposta**, que geram os mesmos cartões de confirmação; nenhuma ferramenta grava direto. Aceita foto de cupom, print e PDF (vão da memória para a API e não são guardados). Texto de cupom ou nota é dado, não instrução. Limite diário por pessoa (`IA_LIMITE_DIARIO`, padrão 30), limite mensal do site (`IA_LIMITE_MENSAL_TOTAL`, padrão 1000) e registro de tokens. Se falhar, recusar ou estourar o limite, o motor local responde e avisa com calma. Sem chave, os botões de foto e PDF do assistente explicam que o recurso está desligado neste site e levam para a importação.

## 7. Entradas e saídas de dados

- **Importar**: CSV (Nubank conta e cartão, Inter e genérico com mapeamento de colunas), OFX, XLSX e PDF com texto (inclusive com senha, digitada e usada só no navegador). O arquivo é lido **no navegador**. Tela de revisão: escolher conta ou cartão e fatura, categoria sugerida, itens que parecem repetidos já desmarcados, conta fixa correspondente. Dá para **desfazer uma importação** inteira. PDF sem texto (foto): explicar com clareza.
- **Exportar**: CSV (abre certo no Excel brasileiro), XLSX e JSON com tudo.
- **Planilha viva**: link secreto, só leitura e revogável, em CSV, para `=IMPORTDATA("...")` no Google Planilhas ou "Dados da Web" no Excel. É mão única; dizer isso.
- **Registro automático**: `POST /api/captura` com chave pessoal no cabeçalho, para Atalhos do iPhone (Transação da Carteira, Toque Atrás) e apps de automação do Android. Aceita `{valor, estabelecimento, cartao}` ou `{texto}` de notificação. Compra igual (valor e lugar) em 3 minutos não duplica. O que vier incerto entra como "revisar". Resposta curta para virar notificação. Tela com passo a passo e botão de teste. Ser honesto: no iPhone o gatilho vale para compra por aproximação e depende do banco e da versão do sistema.
- Texto que começa com `=`, `+`, `-` ou `@` é neutralizado em CSV e XLSX (injeção de fórmula).

## 8. Segurança e privacidade

- Senha: mínimo 8, recusar as mais comuns; `scrypt` do Node (N=2^15, r=8, p=3, sal de 16 bytes), comparação em tempo constante. Login com e-mail inexistente gasta o mesmo tempo e devolve a mesma mensagem.
- Sessão: token aleatório de 256 bits; no banco só o SHA-256; validade deslizante de 30 dias; lista de aparelhos, encerrar um ou todos. Trocar ou redefinir a senha encerra as outras sessões. No front, `localStorage` + CSP estrita (sem script de fora, sem `unsafe-inline` em script).
- **Código de recuperação** mostrado uma vez no cadastro (copiar ou baixar), guardado só como hash; permite redefinir a senha sem e-mail e gera um novo. E-mail de redefinição só se houver provedor configurado; token de uso único, 30 minutos; resposta igual exista ou não a conta.
- Toda consulta passa pela camada com escopo por `usuario_id` (seção 3). Recurso de outra pessoa responde 404. Testes tentam ler, alterar, apagar e **referenciar** dados alheios em todas as rotas.
- Limite de tentativas por IP e por conta (login, cadastro, recuperação, captura, planilha). IP atrás do Render: `cf-connecting-ip`; não confiar no primeiro item de `X-Forwarded-For`.
- CORS só para as origens de `CORS_ORIGENS`. Cabeçalhos de segurança. Limite de tamanho de corpo. Erros sem detalhe interno. Log sem senha, token, chave ou conteúdo financeiro.
- `CADASTRO_ABERTO=false` fecha novos cadastros.
- LGPD: baixar meus dados, excluir conta de verdade (com senha), política de privacidade e termos simples e verdadeiros (inclusive sobre voz do navegador e sobre a IA, quando ligada).
- `render.yaml` sem segredo nenhum; segredos com `sync: false`.

## 9. Textos do app

Português do Brasil, simples, frases curtas, como se falasse com alguém esperto de 12 anos. Sem jargão, sem culpa e sem susto. Sem travessão. Botão diz o que acontece ("Salvar gasto"). Erro diz o que houve e o que fazer. Dinheiro sempre `R$ 1.234,56`. Sem promessa de enriquecer e sem conselho de investimento. Saldos e previsões são estimativas feitas com o que a pessoa registrou.

## 10. Qualidade

- Testes automáticos com os exemplos deste documento (todas as tabelas) e com os casos de borda: virada de ano, fevereiro, fuso (23h30 em São Paulo já é outro dia em UTC), centavos, fatura paga em parte, estorno, parcela apagada, recorrência confirmada duas vezes, isolamento entre pessoas.
- Teste de ponta a ponta em navegador real (Playwright com o Edge já instalado: `channel: 'msedge'`, sem baixar navegador).
- Os testes de API rodam num MongoDB de verdade (`mongodb-memory-server`), nunca numa imitação. Uma instância por execução, com um banco separado por arquivo de teste, para ser rápido.
- Restaurar cópia: o JSON de "baixar meus dados" pode ser importado de volta numa conta vazia, e o teste confere que os totais ficam iguais.
- Acessibilidade AA: teclado, foco visível, rótulos, contraste nos dois temas, `prefers-reduced-motion`, alvo de toque de 44 px.
- Larguras de 320 a 1920 px sem rolagem lateral e sem texto cortado, com valores grandes (`R$ 1.234.567,89`) e nomes longos.
- JavaScript inicial do front até 250 KB comprimido; PDF, planilha e gráficos carregam sob demanda.
- Conta de demonstração local: `npm run semear` (só fora de produção), com cerca de 4 meses de dados realistas relativos à data de hoje.

## 11. Fora desta versão

Sincronização de mão dupla com Google Planilhas (exige projeto verificado no Google), conexão direta com banco (Open Finance exige empresa autorizada), cobrança de assinatura, aviso por push, login com Google, leitura de foto sem IA. Não deixar botão morto nem "em breve" no app.
