# UTAC 036.3 — SEG-3: testes, audit e CI (Frente C) — 2026-12-21

## 1. Antes × depois do `audit` (o bidirecional do GATE 8)

| momento | comando | resultado |
|---|---|---|
| antes (main `e808da7f`) | `npm audit --omit=dev --audit-level=high` em `preview/` | **5 vulnerabilidades (4 high, 1 critical)**, exit 1 |
| depois (branch `feat/utac036.3-deps`) | o mesmo | **`found 0 vulnerabilities`**, exit 0 |

O `npm audit --json` de antes está resumido no SEG-1 §2 (pacote, faixa, aviso). O de antes é a linha de
base real da `main`; o de depois é o mesmo comando com os `overrides`.

## 2. Suíte local (Windows, Node v24.14.1, `node --test tests/opy/*.mjs < /dev/null`)

```
ℹ tests 471 · pass 454 · fail 8 · skipped 1 · todo 8
```

Os 8 falhanços, um a um, e o que se mediu em cada:

| teste | ficheiro | causa medida nesta máquina | já era assim antes do 036.3? |
|---|---|---|---|
| Fotogravos | `fotogravos.mjs` | `EPERM` ao apagar temporário do Windows | sim (SEG-3 do 039.2, §4) |
| Pagamentos 2.0 | `payments-v2.mjs` | `EPERM` em temporário do Windows | sim |
| multistore e2e | `multistore-full-e2e.mjs` | temporário/`EPERM` (mesma família) | sim |
| shipping multistore | `shipping-multistore.mjs` | mesma família | sim |
| stickers | `stickers.mjs` | caminho com `%20` (espaço em "Projeto Etniais") | sim |
| script histórico | `utac1-1.mjs` | `Cannot find module` com `%20` no caminho do worktree | sim |
| video-pipeline | `video-pipeline.mjs` | `finalStatus.status === undefined !== 'ready'` no worker de compressão; falhou isolado em duas corridas minhas e o **validador viu-o passar 4/4** noutra corrida — intermitente | sim — o mesmo teste falhava em corridas anteriores com o código original (SEG-3 do 039.2, §4 e §6) |
| security | `security.mjs` | `ECONNRESET` no meio da corrida paralela; **isolado: 9/9 pass (15 s)** | intermitente por contenção (8 ficheiros em paralelo) |

Provas de que não é regressão:

1. `node --test tests/opy/security.mjs < /dev/null` → **tests 9 · pass 9 · fail 0**.
2. `video-pipeline.mjs` não importa `store.mjs` nem `@vercel/blob` (verificado por grep): só
   `video-worker`, `uploads`, `momentos-admin` — mas o `helpers-server.mjs` (linha 18) arranca o
   servidor da app, que carrega `store.mjs` e, com ele, a cadeia do blob (e o `cross-spawn`, que o
   validador viu carregar sem erro). O que este UTAC mudou entra nesse caminho **ao carregar**, não na
   lógica do worker; o teste do worker falha pelo `status` do job de compressão, não por import.
3. O total deu 471 nesta corrida e 472 na do fecho do 039.2 (mesma árvore, dependências antigas): a
   diferença de 1 é de contagem dos ficheiros que abortam por ambiente e não foi investigada aqui.

## 3. CI do PR #65 e da `main` depois do merge

| run | commit | resultado |
|---|---|---|
| `testes` 50940830279 / `gate-baseline` 50940830328 | `12aaacc8` (1.º commit do PR) | audit, unit, lint, build, gate-baseline: success |
| `testes` 50941743835 / `gate-baseline` 50941744142 | `5cff5df9` (merge de `origin/main` no PR, já com o 038.3) | audit, unit, lint, build, gate-baseline: **success** |
| `testes` 50942077062 | `169d5f94` (merge do #65 na `main`) | **success** (relido pelo validador) |

`unit` em `5cff5df9` (log do job): `tests 491 · pass 476 · fail 0 · skipped 7 · todo 8` (491 = 476+7+8).
O `unit` do CI é o medidor limpo: em Linux, sem os `EPERM`/`%20` do Windows local, a mesma suíte passou
com as dependências novas. `audit` verde em CI é o critério da Frente C.

## 4. Critério da Frente C

Cumprido: `npm audit --audit-level=high` exit 0 (local e CI); suíte sem regressão (CI `unit` verde;
local, as 8 falhas são as famílias de ambiente conhecidas e uma delas passa isolada).
