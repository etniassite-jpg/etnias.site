# UTAC 042.7.5 — SEG-4: validador adversarial (2 rondas)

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
