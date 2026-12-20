# UTAC 042 — SEG-2: medição consolidada (A–D)

Detalhe e file:line por frente em `_logs/UTAC042_FRENTE-A.md`, `-B.md`, `-C.md`, `-D.md`. Dados brutos em `C:/Users/Moltbot/utac042/out/` (máquina do Moltbot, fora do repo). Tudo medido em `main` 108d3f22; nenhum ficheiro do app alterado.

## Quadro 1 — peso por rota e métricas (Chrome headless, 412×915, Slow 4G + CPU 4×, local)

| rota | reqs | KB rede (zstd, prod) | FCP ms | LCP ms | CLS | TBT ms | INP ms |
|---|---|---|---|---|---|---|---|
| `/entrar/` | 14 (prod: 13) | 390 (prod real **302–317**) | 304 | 304 | 0 | 9 | n/d |
| `/` feed | 47 | **6 865** (prod real **~6 590**; vídeo 6 052) | 532 | 1 284 | 0 | 63 | n/d |
| `/perfil/` | 42 | 677 | 240 | 572 | 0 | 0 | 64 |
| `/chat/` | 39 | 654 | 252 | 632 | 0 | 0 | 16 |
| `/guardiao/` | 38 | 669 | 268 | 268 | 0 | 0 | 24 |
| `/admin/` | 55 | 777 | 196 | 580 | 0 | 0 | 24 |
| `/mercado/` | 37 | 651 | 256 | 456 | 0 | 0 | 16 |
| `/conexao/` | 36 | 628 | 208 | 444 | 0 | 0 | 16 |

Produção `/entrar/` (medido em `https://etnias.site/entrar/`, 13 pedidos, **302–317 KiB** em duas medições): TTFB 1 596 ms · **FCP = LCP 3 544 ms** · CLS 0 · TBT 274 ms · load 5 335 ms (Slow 4G + CPU 4×); sem throttle: TTFB 719 ms, FCP/LCP 1 324 ms. TTFB por `curl` (n=15): `/entrar/` p50 388 / p95 926 / máx 1 653 ms; `/api/health` p50 383 / p95 390 ms.

`/entrar/` = **preview.js 117,2 KiB + preview.css 108,5 KiB = 225,7 KiB (71–75%)**; icon-192 14,4 + apple-touch 13,3 (PNG); fontes 33,8; opy.css 10,5; logo **6,5 KiB em WebP** (não 40 KiB: o PNG só sai se não houver Aceitar: webp); HTML 6,1; i18n+theme 4,5; fetch 1,9. Os `.webp` existem na VPS mas **não no git** (deploy limpo regride para PNG). `preview.js` = 388 948 B / 4 021 linhas (UTAC 040: 2 278 linhas / 273 KB); `preview.css` = 529 000 B / 5 460 linhas (não minificado).

## Quadro 2 — polling (sessão headless de 5 min, aba ativa, **sem WebSocket**, `/`)

| endpoint | intervalo | chamadas /5 min | /min | /h | KB |
|---|---|---|---|---|---|
| `GET /api/community?view=calls` | 3 s | 100 | 20,0 | 1 200 | < 1 |
| `GET /api/community` (refresh) | 20 s | 15 | 3,0 | 180 | < 1 |
| total | — | **115** | 23,0 | **1 380** | — |

Mesmo cenário em produção só se o WebSocket falhar: em produção há Pusher/soketi (`OPY_REALTIME_PROVIDER=pusher`, chaves `PUSHER_*` no `.env`, containers `Up 2 weeks`), e o polling desliga com `isConnected()` (`preview.js:3776`, `chat.js:1498`, `calls.js:209`). Excepção: `panels.js:91` (15 s) e `:232` (5 s) não verificam `isConnected()`.

## Quadro 3 — servidor (local sintético 9 011/7 863/2 190; VPS pelo artifact 041.1)

| item | valor |
|---|---|
| transact `follow` / `post` / `dm` / `comment` / `like` / `guardiao_view` (p50 · p95, ms; `out/bench-store.json`) | 1,4·3,2 / 1,8·3,1 / 0,5·0,7 / 0,1·0,2 / 0,0·0,1 / 0,5·0,6 |
| `readState` (cache válido) | 0,0 ms |
| boot a quente (carregar 13,2 MB do SQLite) | **132 ms** |
| 1.ª abertura (migração json→sqlite) | 571 ms |
| `JSON.stringify` do estado inteiro (13,2 MB) | **36,9 ms p50 / 38,9 p95** |
| RSS após carregar | 182 MB |
| VPS: sqlite / WAL / `/data` | 22,8 MB / **5,9 MB** / 3,6 GB |
| VPS: engine / `OPY_STORE_FLUSH_MS` | sqlite / 1500 no container, **ausente do `.env`**, **sem efeito em sqlite** (`local-store.mjs:17` só no modo json) |
| VPS: container | `casa-opy-opy-1` Up About an hour (healthy) às 22:33Z; boot/restart **não medido**; `docker stats` **não medido** |

## Quadro 4 — banco e mídia (artifact 041.1, read-only)

| coleção | linhas | MB |
|---|---|---|
| posts | 7 863 | 6,60 |
| accounts | 9 011 | 4,10 |
| dms | 2 190 | 0,91 |
| followEvents | 5 000 | 0,54 |
| chatGroups | 33 | 0,37 |
| communities | 77 | 0,26 |
| **total `list_items`** | **24 174** | **12,78** |

`kv_root` 83 chaves (guardião 130 KB, adminLog 110 KB, guardiaoNotices 109 KB…). `page_count` 5 835 × 4 096. Anexos em base64: **não medido** (sem marcador no estado; artifact não lista `/data` de mídia). Cache de mídia: 96 MB em RAM (`local-store.mjs:114`), **sem contador de hits** → hit rate não medido. DAU: não existe métrica.

## O que foi refutado (suspeitos antigos que a medição não sustenta)

1. **"o transact é gargalo"** → não: p95 ≤ 3,2 ms com o estado do tamanho da produção; fila serializada vazia neste cenário.
2. **"estado grande em processo único trava"** → não neste tamanho: 132 ms de boot, 182 MB de RSS.
3. **"sem WebSockets"** → caído pelos indícios em produção (Pusher/soketi; inferência, ver FRENTE-B §B.3); o fallback é que gera o polling.
4. **"~1.200 pedidos/h/aba em todas as páginas"** → só em fallback sem WS (e a origem é `calls`, não o feed: o feed é 180/h).

## O que ficou pior que o documentado

- **`/entrar/`**: 302 KB / 13 pedidos hoje (documentado ~198 KB). `preview.js` 273 → 389 KB; `preview.css` (que não estava no diagnóstico) 529 KB crus / 108 KB zstd.
- **`/` (feed)**: ~6,59 MB na 1.ª visita por causa do vídeo `opening-etnias.mp4` (6 052 KiB = 92%) — não estava em nenhum diagnóstico anterior.
- **Ícones do menu**: 110–113 KiB em produção (WebP); 361 KiB só no build local sem `.webp`. Os `.webp` não estão no git.

## Lacunas declaradas (não medidas, não estimadas)

DAU/simultâneos · RUM (web-vitals reais) · `docker stats` (CPU/RAM) · tempo de boot/restart do container · contagem de anexos em base64 · hit rate e custo de leitura de mídia · INP em `/entrar/`, `/` e `/chat/` · cobertura de CSS · TTFB lado-servidor (só se vê de fora, com RTT ~380 ms desta máquina) · `transact` ao nível HTTP com estado grande.

## Reprovação / validade

- Todos os números saem de scripts em `C:/Users/Moltbot/utac042/tools/` (`measure-routes.mjs`, `measure-prod.mjs`, `measure-polling.mjs`, `bench-store.mjs`) e ficam em `out/*.json`.
- Execução pendente: workflow `medir-vps` run **50428449176** em `waiting` (aprovação do ambiente `production`) — os números de VPS deste UTAC vêm do artifact da 041.1, não desta execução.
