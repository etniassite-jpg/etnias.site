# UTAC 042.7.5 — SEG-4: validador adversarial (3 rondas)

Cada ronda foi feita por um agente novo, com worktree e servidor próprios e um proxy HTTP real à frente. «Antigo» = o mesmo servidor com o `conexao.js` da `main`. Nada foi testado em produção.

## Ronda 1 — sobre `00cb4714`: APROVADO COM RESSALVAS

| teste | antigo | PR |
|---|---|---|
| módulo +400 ms, CPU 1x | 3/3 presos no esqueleto | 3/3 com 80 cartões, ~0,7 s, 1 pedido |
| módulo +400 ms, CPU 4x | não perde a corrida | 3/3 |
| módulo +3000 ms, CPU 4x | 4/4 presos | 4/4, ~4,4 s |
| 12 combinações (3 ordens × desktop/390 px × raio 50/100, com renders repetidos) | — | nenhum pedido duplicado; com raio 100 são 2, de propósito |
| faixa de stories a 390 px, 3 ordens de chegada | — | completa em 6/6 |
| detetor: resposta aos 8,5 s e 12 s, 500, 401, offline, separador congelado, voltar atrás, erro a desenhar | — | nunca tapou conteúdo nem deixou o ecrã mudo |
| `/perfil/` e `/configuracoes/` | — | 0 pedidos, 0 erros, texto igual |

Mutantes do validador: 17, dos quais 13 mortos; 3 dos 4 vivos morrem com o patch.

| # | sev. | achado | destino |
|---|---|---|---|
| A1 | **MAIOR** | cada «Tentar novamente» deitava fora a resposta do pedido anterior. Com respostas de 8,5 s e 3 cliques imediatos, o conteúdo só aparecia aos 33,3 s, contra 9,3 s sem clicar | **corrigido** pelo validador (`db444c3f`): 9,15 s; teste novo que falha sem a correção |
| A2 | MENOR, pré-existente | a mesma corrida esconde os blocos do Conexão em `/configuracoes/` e `/perfil/` até recarregar | candidato ao 042.7.5b |
| A3 | INFO | com `/api/community` pendurado (não falhado), «Tentar novamente» espera pelo snapshot e não chega a pedir o Conexão; o aviso repete-se | candidato ao 042.7.5b |
| A4 | INFO | faltava teste unitário para «os dados chegam mas o desenho falha» | passado à ronda 2 |
| A5 | INFO | se o snapshot falhar e a pessoa repetir, a faixa do telemóvel fica só com «Seu story» | aceite |

## Ronda 2 — sobre `db444c3f`: APROVADO COM RESSALVAS

«Final» = com a correção desta ronda. CPU 1x.

| teste | antigo | `db444c3f` | final |
|---|---|---|---|
| módulo +600 ms, desktop | 3/3 presos | 3/3, 80 cartões, 1 pedido | 3/3, 80 cartões, 1 pedido |
| módulo +600 ms, 390 px (o baralho mostra 1 cartão) | 3/3 presos | 3/3, 1 pedido | 3/3, 1 pedido |
| service worker ativo, 1.ª visita pelo menu | 2/2 presos | — | 0,79 s / 0,78 s |
| service worker ativo, cache sem o módulo (como após um deploy) | 2/2 presos | — | 0,79 s / 0,70 s |
| respostas de 8,5 s, raio 100, a clicar em «Tentar novamente» | — | **nada em 45 s** (18,2 s sem clicar) | 18,0 s |
| com dados no ecrã, 3 mudanças rápidas de raio ou ordenação | ganha a última | — | ganha a última (4/4) |
| clique → conteúdo sem atraso, mediana de 10 (desktop / 390 px) | 669 / 603 ms | — | 680 / 613 ms |

Mutantes do validador: 12/12 mortos. `/perfil/`, `/configuracoes/`, `/chat/`, `/mercado/` e `/` sem erros na consola.

| # | sev. | achado | destino |
|---|---|---|---|
| B1 | **MAIOR** | com raio preferido diferente de 50 km, o patch da ronda 1 não chegava: quem clicasse a cada aviso nunca via o conteúdo | **corrigido** pelo validador (`c9fd4ebc`), com 2 testes |
| B2 | INFO | com raio diferente de 50 km, se a repetição falhar fica a lista de 50 km com um aviso de erro. Na `main` acaba igual | candidato ao 042.7.5b |
| B3 | INFO | lacunas de teste (dados chegam mas o desenho falha; um pedido falha com o outro à espera) | **fechadas** (`c9fd4ebc`, `aa1560d0`) |
