# UTAC 042 — Frente C: servidor e processo

## C.1 Container na VPS (só leitura, do artifact da 041.1 — run 50398340140, 22:33:30Z)

| item | medido | fonte |
|---|---|---|
| `casa-opy-opy-1` | `Up About an hour (healthy)` — ou seja, **reiniciou por volta das 21:30Z** (não se mediu porquê; o deploy não correu — último deploy é 1f3b6fb8) | `docker ps` no artifact |
| `casa-opy-video-worker-1` | `Up 39 hours (healthy)` | idem |
| `casa-opy-soketi-1`, `casa-opy-redis-1` | `Up 2 weeks` | idem |
| engine | `OPY_STORAGE_ENGINE=sqlite`; `OPY_BEHIND_PROXY=1`; `NODE_ENV=production`; `PORT=8101` | idem |
| `OPY_STORE_FLUSH_MS` | **1500** no container — mas **não está no `.env`** (30 chaves, esta não) e **só é lido por `local-store.mjs:17` (modo json)** ⇒ **não tem efeito em produção (sqlite)** | artifact + grep |
| `community.sqlite` | 22,8 MB (22 887 872 B), `page_count=5835`, `page_size=4096`, `journal_mode=wal`, `quick_check=ok` | artifact |
| `community.sqlite-wal` | **5,9 MB** (6 184 152 B, 22:32Z) | artifact |
| `/data` | 3,6 GB (quase tudo mídia) | artifact |
| backups/legado | `community.json` 13,3 MB parado desde 04/12 19:01; `pre-sqlite-backup` 13,3 MB | artifact |

**Não medido nesta frente (exige comando novo no workflow, R18-b):** `docker stats --no-stream` (CPU/RAM), tempo de boot/restart (`docker inspect StartedAt` + logs), tamanho de `/data/map-tiles`, tamanho só de `/data` de mídia. A execução **50428449176** do `medir-vps.yml` (disparada à mão a 2026-12-19T01:56Z, commit 108d3f22) ficou **`waiting`** (aprovação do ambiente `production`) — mesmo com ela, o workflow atual não traz estes comandos.

## C.2 Boot e carga do estado (local, sintético — equivalente à produção)

Ensaio: `preview/server/sqlite-store.mjs` com estado sintético de 9.011 contas, 7.863 posts, 2.190 DMs, 5.000 followEvents, 77 comunidades, 33 chatGroups → **13 165 866 B de JSON** (produção: 13,3 MB). Dados em `C:/Users/Moltbot/utac042/synth`; script `tools/bench-store.mjs`; saída `out/bench-store.json`.

| medição | valor |
|---|---|
| 1.ª abertura (migração json → sqlite, 13,2 MB) | **571 ms** |
| Abertura a quente (banco já migrado: `loadStateFromDb` de ~14 MB) | **132 ms** |
| RSS do processo depois de carregar | **182 MB** (para 13,2 MB de estado; ~14× o tamanho do JSON — o grafo de objetos em V8) |
| `community.sqlite` gerado (9.011/7.863/2.190) | 18 464 768 B (18,5 MB) |
| WAL ao fim de ~420 transações, sem `flush()` | **18,6 MB** |
| `JSON.stringify(estado inteiro)` | **36,9 ms p50 / 38,9 ms p95** (13 165 868 chars; n=5) |

Notas:
- `flushState()` só é chamado no **SIGTERM/SIGINT** (`scripts/opy-preview-server.mjs:407`); `sqlite-store.flush()` faz `wal_checkpoint(PASSIVE)` (`preview/server/sqlite-store.mjs:601-605`). Não há checkpoint periódico no código. Em produção o WAL está em 5,9 MB (o container reiniciou há ~1 h) — **wal_autocheckpoint efetivo não medido**.
- 132 ms de boot a quente **não inclui** o custo do `snapshot()` por pedido (que percorre posts/contas). Ver C.4.

## C.3 transact() p50/p95 por ação (store, caminho de commit real)

Mutação representativa de cada ação pelo **mesmo caminho de commit** (`transact` → proxy → `commitChanges` → SQLite), n=60 depois de 5 de aquecimento, em processo único (como em produção). Valores em **ms**:

| ação (mutação) | p50 | p95 | max | média |
|---|---|---|---|---|
| `follow` (push em `followEvents` + `slice(-5000)` + push em `follows`) | 1,4 | 3,2 | 4,3 | 1,7 |
| `post` (unshift de post com likes/comments) | 1,8 | 3,1 | 24,6 | 2,3 |
| `dm` (push em `dms`) | 0,5 | 0,7 | 0,8 | 0,5 |
| `comment` (push em `post.comments`) | 0,1 | 0,2 | 8,2 | 0,2 |
| `chat_snapshot`/marca lida (`readAt` em 1 DM) | 0,0 | 0,0 | 0,1 | 0,0 |
| `guardiao_view` (escrita dum campo em `kv_root.guardiao` 130 KB) | 0,5 | 0,6 | 7,4 | 0,6 |
| `like` (push em `post.likes`) | 0,0 | 0,1 | 0,1 | 0,1 |
| `readState` (leitura com cache válido) | 0,0 | 0,0 | 0,0 | 0,0 |

**Conclusão C.3:** o `transact()` **não** é o gargalo: p95 ≤ 3,2 ms em todas as ações, com o estado do tamanho da produção (valores de `out/bench-store.json`, a corrida arquivada). A fila serializada (`pending.then`) está vazia neste cenário; cada escrita é 1 transação `BEGIN IMMEDIATE` sobre as linhas alteradas (`sqlite-store.mjs:95`, `:526-567`), não o estado inteiro. O max de 24,6 ms em `post` é um pico isolado (provavelmente checkpoint/autocheckpoint do WAL).

**Não medido:** `transact` ao nível HTTP (com auth, `snapshot()` e serialização) — o estado sintético não passou na validação do `snapshot()` (`Cannot read properties of undefined (reading 'map')`); a medição ficou ao nível do store, que é o que o spec pede.
