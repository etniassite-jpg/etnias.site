# UTAC 042.7.6 — SEG-4: validador adversarial

Cada ronda foi feita por um agente novo, com worktree e servidor próprios. Nada foi testado em produção. **A** = barra lateral (PR #46). **B** = lentidão (PR #47).

## Ronda 1 — A `030154fa`, B `e4187f7c`: APROVADOS COM RESSALVAS

- **A:** 14 larguras de desktop e 360/390/768. Barra lateral igual às outras rotas; 2 colunas sempre no desktop; scroll horizontal 0; outras rotas com 0 diferenças. Tema escuro, nomes longos, fotos, vista «Cartões» e separadores com 0, 1 e 2 cartões sem problemas.
- **B:** 8640 estados aleatórios válidos, 0 diferenças byte a byte entre a resposta antiga e a nova. Com 9011 contas, o 1.º pedido passou de 14,2 s para 111 ms.

| # | sev. | achado | destino |
|---|---|---|---|
| 1 | MAIOR, pré-existente | com o `live.js` tardio, o `render()` do `preview.js` rebenta (`liveUi is not defined`) e mostra «Falha ao desenhar a tela». Intermitente, também na base | 042.7.5b (já conhecido; a novidade é aparecer sem atraso forçado) |
| 2 | MENOR | o teste de A deixava passar regras por `:is(main)`, `:has()`, `.preview-page`, só ≥ 2000 px, `translate` e borda | **corrigido** (`0b427c34`): os 11 mutantes morrem |
| 3 | MENOR | a asserção «conta desativada» de B era vazia (a conta escolhida já recusava mensagens por privacidade) | **corrigido** (`904c9d0d`) |
| 4 | INFO | o corte nos 80 perfis e a ordem das chaves não estavam fixados | **corrigido** (`904c9d0d`): os 6 mutantes morrem |
| 5 | INFO | com ids de conta duplicados ou vazios (estado corrompido), o `canMessage` do cartão passa a refletir a própria conta | aceite; o envio não muda |
| 6 | INFO, pré-existente | nome sem espaços com 52 letras sai cortado no cartão (melhora com A) | aceite |
| 7 | INFO, pré-existente | entre 992 e 1199 px o rodapé do cartão ocupa 2 linhas | aceite |

O código de produto não mudou depois da ronda 1; só os testes.

## Ronda 2 — A `0b427c34`: APROVADO COM RESSALVAS; B `904c9d0d`: APROVADO

- **Merge real** dos dois branches sobre `221f0460`: 0 conflitos, gate verde, 44/44 nas 8 suites do Conexão, chat e LGPD.
- **Telemóvel** (390, 360, 768 e 844×390, com toque): 0 px e 0 caixas diferentes em 8 estados (deck, swipe, filtros, dock, separadores).
- **Desktop** (1366 e 1708, a 80, 100 e 125%): desvio de 0% face a `/`. Filtros fixos ao rolar, abrir perfil e «Conversar» iguais à base.
- **Corrida do 042.7.5:** continua corrigida com o `conexao.js` a chegar 0,6, 3 e 9 s mais tarde.

| 9011 contas, SQLite (o motor da produção), neste PC | base | A+B |
|---|---|---|
| 1.º pedido `view=conexao` | 8939 ms | 569 ms |
| depois de uma escrita (cache invalidada) | 9289 ms | 107 ms |
| clique → cartões | 10 256 ms | 497 ms |
| pior espera de outro visitante | 9810 ms | 106 ms |

| # | sev. | achado | destino |
|---|---|---|---|
| 8 | BAIXA | o teste de A proibia 7 regras legítimas (diálogos, avisos, título, rodapé) | **corrigido** |
| 9 | BAIXA | o teste de A não via um aperto da `.middlecol` só do `/conexao/` | **corrigido** |
| 10 | BAIXA | o teste de A não cobre a rota escrita com `^=`/`*=`, CSS aninhado, nem apertos dentro do miolo (`.cx-*`) | aceite: o teste vigia a moldura |
| 11 | INFO, pré-existente | o convite de medição tapa parte do fundo do `/conexao/` até ser respondido | 042.6.2 |

**Não testado nas rondas 1 e 2:** produção com sessão, Safari/Firefox, telemóvel físico, tempos na VPS.

## Ronda 3 (curta) — A `521a52af` + B `904c9d0d`: APROVADO

Só o teste de A tinha mudado. 0 conflitos, gate verde, 36/36 nas 6 suites do Conexão e dos avisos. Os 7 falsos positivos passam e os 5 apertos da `.middlecol` são apanhados.

| # | sev. | achado | destino |
|---|---|---|---|
| 12 | BAIXA | `:not(.cx-…)` ou `:is(…)` num seletor isentava a regra toda | **corrigido** no PR de fecho (só teste) |
| 13 | INFO | `.middlecol{flex:1}` e `{max-width:100%}`, inofensivos, são recusados | aceite |

A árvore da `main` depois dos dois merges é igual à que esta ronda testou (`git diff` vazio).
