# UTAC 039.2 — SEG-3: testes e mutação — 2026-12-21

## 1. O teste novo (`tests/opy/amizade-teto-simetrico.mjs`, 4 testes)

| teste | o que exige |
|---|---|
| `capFriends: a amizade mais antiga sai dos dois lados…` | teto 200; sai a **mais antiga** (não a mais nova); a nova fica; a pessoa cortada deixa de ter o outro; sobra o resto da lista dela; log `teto de 200 atingido: 1` + `corte simétrico` |
| `capFriends: a 80% avisa uma vez por processo` | 160 de 200 → 1 linha `160 de 200 (80%)` em duas chamadas |
| `aceitar amizade com 200 amigos corta a mais antiga dos dois lados (produção: community.mjs)` | handler real: `ana` com 200 amigos, `bia` pede e `ana` aceita → `friends[ana]` = 200, contém `bia`, não contém `antiga`; `friends[antiga]` perdeu `ana` e manteve o resto; log do descarte e do corte bilateral |
| `community.mjs não corta friends nem pedidos em silêncio` | fonte sem `.slice(-200)` em friends nem em pedidos; usa `capFriends(state, [myKey, key])` e `capList([...outgoing, myKey], FRIEND_REQUESTS_MAX…)`; `FRIEND_REQUESTS_MAX === 200` |

O teste do handler usa o mesmo arranjo de `tests/opy/privacidade.mjs` (estado em memória via
`globalThis.opyIntegrationStore`, sem banco nem disco).

## 2. Falha antes, verde depois (bidirecional)

**Antes (sonda `tests/opy/_probe-assimetria.mjs`, só com o código original, apagada depois):**

```
ana tem 200 amigos; antiga na lista da ana? false
a antiga ainda tem a ana como amiga? true
AssertionError: SIMETRIA: a amizade cortada saiu também da lista da outra pessoa
```

**Depois (com o fix):**

```
node --test tests/opy/amizade-teto-simetrico.mjs
✔ capFriends: a amizade mais antiga sai dos dois lados e o corte fica no log
✔ capFriends: a 80% avisa uma vez por processo
✔ aceitar amizade com 200 amigos corta a mais antiga dos dois lados (produção: community.mjs)
✔ community.mjs não corta friends nem pedidos em silêncio
ℹ tests 4 · pass 4 · fail 0
```

## 3. Mutação (GATE 7) — três mutações, as três mortas

Cada mutação foi aplicada ao ficheiro, o teste correu, o ficheiro foi reposto a partir de cópia fora do
repo (nunca `git checkout --`) e confirmado com `cmp`.

| # | mutação | resultado |
|---|---|---|
| 1 | `community.mjs`: trocar `capFriends(state, [myKey, key])` por `state.friends[myKey].slice(-200); state.friends[key].slice(-200)` (volta o corte de um lado só) | **2 de 4 falham**: `a amizade antiga também saiu da lista da outra pessoa` (handler) e `usa o teto simétrico` (fonte) |
| 2 | `caps.mjs`: tirar a remoção do outro lado (`state.friends[cortada] = …`) | **2 de 4 falham**: `a velha deixou de ter id:a como amigo` (unitário) e `a amizade antiga também saiu da lista da outra pessoa` (handler) |
| 3 | `caps.mjs`: trocar `lista.splice(0, over)` por `lista.length = FRIENDS_MAX` (a lição do 038.1c) | **2 de 4 falham**: `saiu a mais antiga, não a mais nova` e `bia entrou na lista da ana` |

As três mutações morrem; a #3 prova que o teste distingue «tira a mais antiga» de «tira a mais nova».

## 4. Suíte completa (Windows, Node 24, `node --test tests/opy/*.mjs`)

```
ℹ tests 451 · pass 435 · fail 7 · skipped 1 · todo 8
```

A conta fecha: **451 = 435 pass + 7 fail + 1 skipped + 8 todo**. Os 8 `todo` são os testes marcados
`# TODO` (dívida herdada, contam no total do `node --test`); a linha original só copiava os quatro
primeiros contadores e por isso parecia faltar 8. (Correção do achado 7 do SEG-4.)

Os 7 falhanços **não vêm deste UTAC**. Corri os 7 ficheiros com o código **original** (caps.mjs e
community.mjs da `main`, repostos de `git show HEAD:` e depois restaurados):

```
fotogravos, multistore-full-e2e, payments-v2, shipping-multistore, stickers, utac1-1, video-pipeline
ℹ tests 39 · pass 32 · fail 7
```

Mesmos 7 falhanços, mesmo código de origem. Causas lidas no log: `EPERM` em pastas temporárias do Windows
(4), caminho com `%20` (espaço no nome da pasta) em `stickers`, `Cannot find module` de script fora do
repo em `utac1-1`, e `ffmpeg` ausente no `video-pipeline`. Nenhum toca em `friends`.
O CI (`testes.yml › unit`, Ubuntu) corre a mesma suíte; o `audit` já está vermelho na `main` desde o 036.3.

## 5. Sintaxe

`node --check` em `caps.mjs`, `community.mjs` e no teste: OK. `php scripts/export-opy-preview.php`: 33
páginas, com o aviso de `copy()` já conhecido (anterior a este UTAC).

## 6. Adenda de fecho — re-medição da suíte (21/12, sobre `aac70633`)

Repetida a suíte completa na árvore já integrada (mesmo código que está em produção, Node v24.14.1):

```
ℹ tests 472 · pass 457 · fail 6 · skipped 1 · todo 8      (472 = 457 + 6 + 1 + 8)
```

- O total subiu de 451 para 472 porque a `main` recebeu, entretanto, os testes do 038.2 e outros.
- Falhas: 6, **as mesmas famílias de ambiente** do parágrafo 4 — `fotogravos` e `payments-v2` (`EPERM`
  em pasta temporária), `multistore-full-e2e`, `shipping-multistore`, `stickers` e `utac1-1` (`%20` no
  caminho do worktree, `Cannot find module`). `video-pipeline` passou nesta corrida (a ausência de
  `ffmpeg` é intermitente). Nenhuma toca em `friends`.
- `node --test tests/opy/amizade-teto-simetrico.mjs`: **7/7 verdes** nesta árvore (eram 4 no SEG-3; as
  rondas 1–3 do validador acrescentaram 3 casos: os dois lados no teto, `over > 1` e o rótulo do UTAC).

