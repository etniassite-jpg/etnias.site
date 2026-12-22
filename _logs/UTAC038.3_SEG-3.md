# UTAC 038.3 — SEG-3: testes e medição — 2026-12-21

## Testes: `tests/opy/utac0383-schema-relacional.mjs`

Cobrem: migração a partir de 0 e de 1, repetição, erro no meio e contagem errada (desfaz tudo), app vivo com migração
impossível, tabelas dessincronizadas, leitura dupla, ausência de dados privados, cada forma de escrita, código antigo
sobre o banco migrado, valores JSON estranhos e 300 escritas ao acaso comparadas uma a uma.

São 14 testes na versão final (10 antes do validador).

## Mutação: 53 mutantes na versão final, 52 mortos

O que sobrevive (`readCore` sem testar se o banco está aberto) é equivalente: o recuo para o JSON cobre o caso.

Percurso: na 1.ª volta, com 26 mutantes, sobreviveram 4: o gerador
aleatório do teste usava os bits baixos de um LCG e nunca sorteava certas combinações. Corrigido o teste, morreram
os 26. O validador encontrou depois outras mutações vivas (SEG-4), que entraram na lista.

## Medição com o volume da produção (Node 22.24, PC local, dados sintéticos, 1.ª versão)

A versão final foi medida de novo: migração 330 ms, reagir p50 0,24–0,43, post de 60 comentários p50 1,44–1,73.

9 011 contas, 7 863 posts, cerca de 9 000 comentários, 2 190 mensagens, 33 grupos; 200 escritas por operação; ms.

| operação | antigo p50 / p95 | novo p50 / p95 |
|---|---|---|
| reagir | 0,06 / 0,12 | 0,19 / 0,35 |
| reagir num post de 60 comentários | 0,15 / 0,24 | 1,33 / 5,56 |
| atualizar conta | 0,05 / 0,08 | 0,07 / 0,15 |
| enviar mensagem | 0,53 / 1,59 | 0,68 / 1,63 |
| publicar | 2,08 / 3,63 | 2,42 / 4,67 |

- Migração: **282 ms**. Arranque já migrado: 195 ms (antigo sobre o mesmo banco: 208 ms).
- Tamanho: 13,2 MB → 22,7 MB (inclui os posts criados pelo próprio teste).
- Código antigo **real** (`origin/main`) a escrever 1 000 vezes no banco migrado: tabelas e JSON iguais no fim.
- Não medido: tempos na VPS, que tem 2 CPUs e outro disco.

## Suíte completa (Windows, Node 24, 4 partes em paralelo, 1.ª versão)

`tests 487 · pass 472 · fail 6 · skipped 1 · todo 8`. As 6 falhas:

- 4 são `EPERM` ao apagar pastas temporárias no Windows e repetem-se em `origin/main`: payments-v2, fotogravos,
  multistore-full-e2e e shipping-multistore.
- `video-pipeline` (E2E): intermitente; falhou também em `origin/main`.
- `admin`: `database is locked` ao abrir o `payments.sqlite` da pasta partilhada `./data` com outros testes em paralelo.
  Código não tocado; isolado passou 7/7 em 6 corridas seguidas.

Repetida depois da ronda 1 do validador: `tests 490 · pass 475 · fail 6`. As mesmas 4 `EPERM` e duas por limite de tempo com a
máquina carregada (`chat-perf`, `transcode`), que isoladas passam 3 em 3 no ramo e na base. A versão final (ronda 2) não
repetiu a suíte completa em local.

O veredito que conta é o do CI (Linux, Node 22), no SEG-5.
