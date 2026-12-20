# UTAC 042 — Frente A: entrada e bundle

Método: ver `_logs/UTAC042_SEG-1.md` §3. Dados brutos: `C:/Users/Moltbot/utac042/out/frenteA.json`, `out/prod-assets.json`, `out/prod-entrar.json`, `out/entrar-prod-itens.json`.

**Revisão pós-validador (SEG-4):** a 1.ª versão desta frente superestimava as imagens (usava o build local, que não tem os `.webp` que a VPS serve) e chamava "KB crus" a offsets de cobertura V8 (~3× o ficheiro real). Corrigido abaixo; ver `_logs/UTAC042_SEG4_VALIDADOR.md`.

## A.1 Peso e métricas por rota

"KB rede" = soma, por asset que a rota pediu **no build local**, do tamanho que **produção** serve com `Accept-Encoding: zstd, gzip` (Caddy comprime; em produção o Node não comprime). **Limitação conhecida:** o build local não tem os `.webp` de `assets/opy` (existem na VPS, não no git) — por isso as imagens locais saem em PNG e pesam ~3× o que produção serve (feed: 361 KiB local vs 110–113 KiB real). Os totais de `/entrar/` e do feed foram medidos **em produção** à parte (A.2 e A.4).
Métricas: Chrome headless, 412×915, **Slow 4G + CPU 4×**, cache desligada, contexto isolado por rota, contra `http://127.0.0.1:8123` (mesmo código de `main` 108d3f22). TTFB local ≈ 6–13 ms (loopback: **não** representa rede). "load" = tempo até `networkidle0` (não `loadEventEnd`).

| rota | reqs | KB rede (zstd, prod) | KB local (dev) | FCP ms | LCP ms | CLS | TBT ms | INP ms | load ms |
|---|---|---|---|---|---|---|---|---|---|
| `/entrar/` | 14 | 390 (prod real: **302–317 KiB / 13 reqs**) | 748,7 | 304 | 304 | 0 | 9 | n/d | 1014 |
| `/` (feed) | 47 | 6 865 (prod real ~**6 590**; vídeo 6 052) | 1 187,7 | 532 | 1 284 | 0 | 63 | n/d | 2 629 |
| `/perfil/` | 42 | 677 | 1 065,2 | 240 | 572 | 0 | 0 | 64 | 1 458 |
| `/chat/` | 39 | 654 | 1 044,3 | 252 | 632 | 0 | 0 | 16 | 2 541 |
| `/guardiao/` | 38 | 669 | 1 006,8 | 268 | 268 | 0 | 0 | 24 | 1 067 |
| `/admin/` | 55 | 777 | 1 121,5 | 196 | 580 | 0 | 0 | 24 | 4 152 |
| `/mercado/` | 37 | 651 | 1 050,4 | 256 | 456 | 0 | 0 | 16 | 1 132 |
| `/conexao/` | 36 | 628 | 1 026,2 | 208 | 444 | 0 | 0 | 16 | 1 907 |

- **CLS = 0** em todas as rotas (local). **INP** só teve evento real em 5 de 8 rotas; em `/entrar/`, `/` e `/chat/` o clique não gerou entrada de `Event Timing` → **não medido**.
- `/admin/` com conta comum: o conteúdo é `DIV.adm-denied`; o que se mediu é o custo do bundle que a página carrega.
- LCP local em Slow 4G fica **abaixo de 2,5 s em todas as rotas** (máx. 1,28 s no feed) — em loopback; **em produção** `/entrar/` tem LCP 3 544 ms (A.2).

## A.2 `/entrar/` — o que pesa (alvo proposto: ≤ 120 KiB na 1.ª meta; 50 KiB só com página dedicada)

Produção medida duas vezes com Chrome (cache fria): 308 927 B = **301,7 KiB** e 324 255 B = **316,7 KiB** (reprodução: 324 280 B) (a 2.ª inclui `icon-192.png`); `out/entrar-prod-itens.json`:

| asset | KiB | bytes | tipo |
|---|---|---|---|
| `/assets/preview.js?v=…` | **117,2** | 119 889 | Script (zstd) |
| `/assets/preview.css?v=…` | **108,5** | 110 970 | Stylesheet (zstd; 529 000 B crus) |
| `/assets/opy/icon-192.png` | 14,4 | 14 776 | PNG (pedido às vezes) |
| `/assets/opy/apple-touch-icon.png` | 13,3 | 13 597 | PNG |
| fontes: `krub-600` 11,7 · `krub-400` 11,6 · `funnel-display-800` 10,5 | 33,8 | 34 575 | woff2 |
| `/assets/opy/opy.css` | 10,5 | 10 771 | Stylesheet (zstd) |
| `/assets/opy/etnias-logo.png` | **6,5** | 6 672 | **WebP** (negociado; PNG seria 41 321) |
| documento HTML | 6,1 | 6 225 | Document (zstd) |
| `/assets/i18n.js` 3,2 + `/assets/theme.js` 1,3 | 4,5 | 4 519 | Script (zstd) |
| `/api/community?view=auth_branding` | 1,9 | 1 980 | Fetch (zstd) |
| **total** | **316,7** | 324 255 | 13 pedidos |

- **preview.js + preview.css = 225,7 KiB = 71–75%** do total (75% quando `icon-192` não é pedido).
- `preview.css` não está minificado (5 460 linhas); gzip 97 224 B, zstd 108,5 KiB.
- **WebP:** a negociação em `scripts/opy-preview-server.mjs:329-340` serve `.webp` quando existe irmão; na VPS existe (logo 6 568 B). **Os `.webp` não estão no git** (`git ls-files | grep webp` só tem `preview/avatars/*` e `guardiao-*`): num deploy limpo regridem a PNG. O mesmo vale para os ícones do menu.
- **50 KiB não se atinge com o shell atual:** sem `preview.js/css` sobram ~75–91 KiB (fontes 33,8 + apple-touch 13,3 + icon-192 14,4 + opy.css 10,5 + logo 6,5 + HTML 6,1 + i18n/theme 4,5 + fetch 1,9). Exige página de entrada dedicada.

Métricas locais de `/entrar/`: FCP = LCP = 304 ms, TBT 9 ms (loopback). **Em produção**:

| métrica | `/entrar/` (Slow 4G + CPU 4×) | `/entrar/` (sem throttle) |
|---|---|---|
| TTFB | **1 596 ms** | 719 ms |
| FCP | **3 544 ms** | 1 324 ms |
| LCP | **3 544 ms** | 1 324 ms |
| CLS | 0 | 0 |
| TBT | 274 ms | 0 |
| load (networkidle2) | 5 335 ms | 1 883 ms |

TTFB de produção por `curl` (n=15): `/entrar/` **p50 388 ms / p95 926 ms / máx 1 653 ms**; `/api/health` p50 383 / p95 390 ms. O p50 mostra que o RTT desta máquina ao servidor é ~380 ms; o p95 é **ruidoso** (2.ª amostra, do validador: `/entrar/` p50 385 / p95 538; health p50 388). A cauda de ~+0,5 s no HTML não foi explicada — declarável como suspeita, não como facto.

## A.3 Bundle por rota — scripts realmente pedidos

- `preview.js` **388 948 B (380 KiB) / 4 021 linhas / 117 KiB zstd** é pedido e analisado em **todas** as 8 rotas.
- Soma dos `.js` efetivamente pedidos por rota (bytes reais em disco, `out/frenteA.json`):

| rota | scripts | KiB (ficheiros reais) | maiores fora do `preview.js` |
|---|---|---|---|
| `/entrar/` | 3 | 388,5 | i18n 7, theme 1 |
| `/` | 16 | 712,4 | pages 59, live 40, creator 33 |
| `/perfil/` | 20 | 921,2 | conexao 77, pages 59, events 51 |
| `/chat/` | 17 | 797,7 | chat 85, pages 59, live 40 |
| `/guardiao/` | 19 | 921,6 | guardiao-map 88, guardiao 78, pages 59 |
| `/admin/` | 31 | **1 291,1** | admin 111, guardiao-map 88, admin-communities 67 |
| `/mercado/` | 17 | 844,9 | market 133, pages 59, live 40 |
| `/conexao/` | 17 | 789,8 | conexao 77, pages 59, live 40 |

- Cobertura V8 por rota (`Profiler.takePreciseCoverage`, agregado de todo o JS da rota; **rácio**, e os "KB analisados" são offsets somados de intervalos de função — ~2,9× o ficheiro real, **não usar como tamanho**): `/entrar/` 71% · `/` 75% · `/perfil/` 72% · `/chat/` 74% · `/guardiao/` 73% · `/admin/` 71% · `/mercado/` 73% · `/conexao/` 73%.
- `/admin/` carrega **31 scripts** (11 ficheiros `admin-*.js`), incluindo `guardiao-map.js` (88 KiB crus) mesmo sem abrir o separador.
- Nenhuma rota faz *code-splitting*.

## A.4 Imagens e o vídeo de abertura

- `/assets/opy/opening-etnias.mp4` = **6 197 179 B (6 051,9 KiB)**, pedido na 1.ª visita do feed (`preview.js:3941-3957`, `preload='auto'`, opt-out em `localStorage['opy-opening']`); variante `opening-etnias-mulher.mp4`. É **92%** dos ~6 614 KiB reais da rota `/`. Sem o vídeo o feed fica em **~538 KiB**.
- Ícones do menu: 20 pedidos `Image` = **110–110–113 KiB em produção** (WebP; medido: 112 978 B; `maraca-notif` 3 610 B, `feed-explorar` 4 608, `nav-recursos` 7 288, `feed-arquivos` 4 678…); no build local, sem `.webp`, os mesmos 20 = 361 KiB em PNG (número de dev).
- Fontes: 3 `woff2` = 33,8 KiB em todas as rotas.

## A.5 Evidência file:line

- `preview/preview.js` 388 948 B; `preview/preview.css` 529 000 B; `preview.js:3941-3957` (vídeo de abertura); `public_html/assets/opy/etnias-logo.png` 41 321 B (o `.webp` irmão só existe na VPS).
- `scripts/opy-preview-server.mjs:23` (`STATIC_CACHE_MAX_FILE_BYTES = 512 * 1024 = 524 288`) e `:351` (acima disso → `sendFile` → `files.mjs:18` faz `pipe`, e o `compressText` de `:77-93` nunca vê o corpo ⇒ sem gzip acima de 512 KiB fora do proxy); `:320-322` (cache imutável com `?v=`); `:329-340` (negociação WebP).
- Contagem de scripts por rota: `preview/dist/public/admin/index.html` (31 `<script src>`), `.../index.html` (16).
