# UTAC 039.2 — SEG-5: deploy e fecho — 2026-12-21

**Estado: FECHADO.** O código está em produção em `aac70633` (merge do PR #60 em 2026-12-21T20:41:34Z,
17:41 em -03; run do `deploy.yml`
[50894393018](https://github.com/etniassite-jpg/etnias.site/actions/runs/50894393018) `success`).
Validado em 3 rondas de validador adversarial; este UTAC não mexe em código — só documenta.

## 1. Checklist cumprido

| segmento | o que exigia | prova |
|---|---|---|
| SEG-1 | inventário dos cortes cegos de `friends` | `UTAC039.2_SEG-1_INVENTARIO.md`: `community.mjs` com `.slice(-200)` só de um lado; `caps.mjs` com `capList` mas sem teto simétrico |
| SEG-2 | correção simétrica, sem PII no log | `caps.mjs › capFriends(state, keys, { log })`, `FRIENDS_MAX = FRIEND_REQUESTS_MAX = 200`; handler passa `[myKey, key]`; pedido passa `capList(..., { name: 'friendRequests' })` |
| SEG-3 | teste novo + mutação (GATE 7/8) | 3 mutações no fix, as 3 mortas; falha antes / verde depois provado de ponta a ponta |
| SEG-4 | validador adversarial (GATE 9) | agente separado (Claude Code CLI, `claude -p --model opus`), 3 rondas, veredito **APROVADO**; 7 achados, os 2 de código fechados com teste, o resto é anterior ou nota |
| PR | separado, nomeado | #60 `utac039.2/simetria-friends` → `aac70633` (só `caps.mjs`, `community.mjs`, `amizade-teto-simetrico.mjs`, 240 inserções / 7 remoções) |
| deploy | production no ar | health `{"ok":true,"commit":"aac70633"}`; run 50894393018 `success` |
| vigia | `scripts/vigia-producao.sh` **ALINHADO** | ver §2 |
| fecho | logs do 039.2 versionados (SEG-1..5) | este PR, só logs, `[skip actions]` |

## 2. Vigia da produção

`bash scripts/vigia-producao.sh` (só leitura pública + API do GitHub):

```
HEALTH={"ok":true,"commit":"aac70633"}
COMMIT_NO_AR=aac70633 (em relação a main: identical)
SERVIDO=/assets/entrar.js?v=cfe8a18926  32648 B  sha256=1221be9b…c7d5963e   == preview/entrar.js em aac70633
SERVIDO=/assets/preview.js              397056 B sha256=79b2bb71…ea9440     == preview/preview.js em aac70633
SERVIDO=/assets/entrar.css?v=7348ee4bb3 53788 B  sha256=38df80a5…6f7ad699  == preview/entrar.css em aac70633
SERVIDO=/assets/preview.css             527871 B sha256=2eaf3ac1…fcd43ba   == preview/preview.css em aac70633
VEREDITO=ALINHADO
```

**Armadilha encontrada (ambiente, não é do utac):** no git-bash deste Windows a primeira tentativa deu
`HEALTH=<sem resposta>`, `/entrar/ não respondeu` e `VEREDITO=DIVERGENTE` **falso** — o `scripts/vigia-producao.sh`
usa `mktemp -d` (devolve `/tmp/…`), e o `curl` mingw8 (`/mingw64/bin/curl 8.18.0`) não escreve em
caminhos POSIX `/tmp/…` (`curl: (23) client returned ERROR on write`). Com
`TMPDIR="C:/Users/Moltbot/AppData/Local/Temp"` a vigia corre limpa e dá ALINHADO. Sem alteração do script.

## 3. `/entrar/` e feed sem sessão (HTTP) — sem regressão

| pedido (sem sessão) | resultado |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"commit":"aac70633"}` |
| `GET /entrar/` | 200, 17 071 B, HTML referencia `/assets/entrar.js?v=cfe8a18926` (o bundle do split, o mesmo hash do SEG-5 §2) |
| `GET /` | 200, 17 071 B (serve a mesma tela de entrada) |
| `GET /feed/` | 307 → `/entrar/?next=%2Ffeed%2F` (guarda de sessão intacta, não 500) |
| `GET /feed` | 307 → `/entrar/?next=%2Ffeed` |
| `GET /conexao/`, `/grupos/` | 307 → `/entrar/` |
| `GET /api/community` | 401, 36 B (o módulo onde vive `friends` continua fechado sem sessão) |

O que este UTAC tocou é servidor (`preview/server/*.mjs`); o `preview.js`, o `entrar.js` e os CSS
servidos são byte a byte os de `aac70633` (§2), ou seja as telas de entrada e do feed não mudaram.
**Não medido:** `/feed/` com sessão (nenhum validador tem session cookie; ficou no lado do Ruan).

## 4. Números

| item | valor |
|---|---|
| ficheiros de código no PR #60 | 2 módulos + 1 teste |
| testes no `amizade-teto-simetrico.mjs` | 7 (4 do SEG-3 + 3 acrescentados nas rondas do validador) |
| mutações mortas | 3 (SEG-3) + 11 da tabela final do SEG-4 |
| suíte completa, árvore de produção (Node 24) | `tests 472 · pass 457 · fail 6 · skipped 1 · todo 8` (472 = 457 + 6 + 1 + 8) |
| falhas da suíte | 6, todas de ambiente (`EPERM` em temp, `%20` no caminho do worktree, `ffmpeg` intermitente) e nenhuma em `friends` |
| teto de `friends` | 200, cortado dos **dois** lados, a mais antiga primeiro, `splice(0, over)` |
| log | 1 linha por descarte + 1 por corte bilateral, aviso a 80% uma vez por processo, sem PII |

**CI no commit em produção** (`testes`, run 50894393082, `aac70633`): `unit`, `build` e `lint`
**success**; `audit` **failure** — o mesmo `audit` que já falha em `main` desde o 036.3 e que falhou
também nas corridas dos commits do ramo (50889668151, 50892764222, 50893757837), com `unit` verde em
todas. Não é regressão deste UTAC. O `deploy` (50894393018) foi `success`.

## 5. Pendências declaradas (dívida, não bloqueiam o fecho)

1. **Amizades já partidas pelo corte antigo não são reparadas.** O corte de um lado só (`.slice(-200)`)
   já criou em produção pares assimétricos: `A` tem `B`, `B` não tem `A`. Além disso, aceitar pedido de
   quem já consta como amigo **desfaz dos dois lados** (`community.mjs`: o teste é `myFriends.includes(key)`
   antes de `incoming.includes(key)`), ou seja o aceite de um pedido repetido apaga a amizade existente.
   *A fazer:* contar os pares assimétricos em produção (leitura) e reparar num UTAC próprio; decidir
   também se o aceite passa a ser idempotente. Origem: achados 3 e 6 do validador (ronda 1).
2. **`scripts/opy-import-legacy.mjs` sem teto em `friends`.** O import escreve `friends` bilateral, mas
   não chama `capFriends`: pode deixar listas acima de 200. *A fazer:* chamar `capFriends` no fim do
   import (UTAC próprio, com teste de mutação).
3. **`CODIGO/etnias.site` (worktree local da `main`) está vazio com 16 776 remoções indexadas.** HEAD em
   `f80971aa`, 456 commits atrás de `origin/main`; `git status --porcelain` = 16 776 linhas `D `
   (2 876 863 linhas removidas no index), diretório de trabalho com 0 ficheiros. Nada disto foi
   empurrado (é index local). *A fazer:* decidir entre **reclonar** (mais simples e seguro) ou consertar
   (`git reset --hard` perde o index e nada mais, mas é preciso confirmar que não há trabalho local) —
   UTAC próprio, antes de qualquer outro uso dessa pasta.

Estas três **não** foram acrescentadas ao `_logs/DIVIDA.md` neste PR, para manter o PR só com os logs do
039.2; a passagem para o registo de dívida fica para o próximo PR de documentação.

## 6. Como se reproduz

```bash
# vigia (git-bash: TMPDIR em caminho nativo, ver §2)
TMPDIR="C:/Users/Moltbot/AppData/Local/Temp" bash scripts/vigia-producao.sh

# suíte completa (foreground, stdin fechado, Node 24)
node --test tests/opy/*.mjs < /dev/null

# só o teste deste utac
node --test tests/opy/amizade-teto-simetrico.mjs < /dev/null
```

## 7. Declaração de fecho

O **UTAC 039.2 está FECHADO**: o teto de `friends` é simétrico, logado e sem PII, em produção em
`aac70633`, com vigia `ALINHADO`, `/entrar/` e o feed sem regressão de HTTP, validador adversarial
alinhado em 3 rondas e as três pendências acima registadas como dívida (não bloqueiam).
