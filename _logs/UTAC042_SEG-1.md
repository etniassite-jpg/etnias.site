# UTAC 042 — SEG-1 (baseline, desvios e método)

Tipo: **diagnóstico, só leitura**. Nenhum ficheiro de produção do app foi alterado; sem deploy, sem commit, sem PR.
Data: 2026-12-18 (hora local 23:0x) / 2026-12-19T02:0xZ.

## 1. Baseline confirmado

| Item | Esperado | Medido | Como |
|---|---|---|---|
| `origin/main` | `108d3f22` | **`108d3f229455d07832493c7bbce0ac448821e1bc`** | `git fetch origin -q && git rev-parse HEAD origin/main` |
| Working dir | `.../etnias-site-review-v2/etnias.site` | igual | `pwd` |
| `preview/dist/public` | (build da prévia) | **não existia** → gerado com PHP | `C:\tools\php\php.exe scripts/export-opy-preview.php` → "Exported 32 static preview pages" (rc=0), `preview/dist` = 14 MB |
| PHP local (Moltbot) | ressalva: "confirmar se existe" | **existe**: PHP 8.2.36 (cli) em `C:\tools\php\php.exe` | `php -v` |
| Node | — | v24.14.1 (tem `node:sqlite`) | `node -v` |
| Chrome | — | `C:\Program Files\Google\Chrome\Application\chrome.exe` | usado headless via `puppeteer-core` 26.3.0 (instalado fora do repo, em `C:\Users\Moltbot\utac042\tools`) |

`git status --short` ficou vazio no início: árvore limpa.

## 2. Desvios do enunciado (com o número medido)

1. **`preview.js` cresceu desde o UTAC 040/012.** Enunciado (042) cita 273 KB; **medido agora: 388.948 bytes (380 KB) em bruto, 117 KB em zstd**. O `preview.css` é 529.000 bytes em bruto, 108 KB em zstd. ⇒ o `/entrar/` de produção tem hoje **302 KB** (13 pedidos, medido em `https://etnias.site/entrar/`), não ~198 KB.
2. **`preview.css` (529.000 B) passa do teto `STATIC_CACHE_MAX_FILE_BYTES = 512 * 1024`** (`scripts/opy-preview-server.mjs:23`, usado em `:351`): fora do Caddy o servidor Node **não comprime** esse ficheiro (streaming cru → 517 KB na rede local). Em produção o Caddy comprime (`content-encoding: zstd`, medido com `curl -H 'Accept-Encoding: zstd, gzip'`). Ou seja: 517 KB é artefacto do caminho de dev, **não** é o que produção serve.
3. **A origem dos ~1.200 pedidos/hora do AUD-18.** No código atual o que dispara a 3 s é `calls.js:210-213` (poll de chamadas), e só em **fallback sem WebSocket**; quando `window.OpyRealtime.isConnected()` é verdadeiro o timer passa a 15 s **sem pedido** (`calls.js:209`). O refresh geral do feed é `20 s` (`preview.js:3776`), não 3 s. O número do AUD-18 descreve o **pior caso (sem WS)**, não o caso normal com Pusher ligado.
4. **`OPY_STORE_FLUSH_MS=1500` está no container mas não no `.env`** (o `.env` da VPS, na medição 041.1, tem 30 chaves e esta não está; o valor vem do default do compose, `deploy/opy/compose.yaml:57`). E **em modo sqlite não é lido**: `OPY_STORE_FLUSH_MS` só existe em `preview/server/local-store.mjs:17` (modo json). ⇒ em produção (engine sqlite) essa variável não faz nada.
5. **`medir-vps.yml` não foi editado** (R18). A execução 50428449176 (disparada à mão, `workflow_dispatch`, commit 108d3f22) ficou em **`waiting`** à espera da aprovação do ambiente `production`. Os números de VPS usados neste UTAC vêm do artifact já existente da **041.1** (run 50398340140, 22:33:30Z), guardado em `Desktop/01_PROJETOS/Projeto Etniais/RELATORIOS/UTAC041.1-ETNIAS/_logs/medicao-vps_run50398340140.txt`.
6. **As imagens de produção são WebP, o build local é PNG.** Os `.webp` de `assets/opy` existem na VPS e **não estão no git** (`git ls-files` só lista `preview/avatars/*` e `guardiao-*`): o servidor local não os tem e serve PNG (~3× maior). Números de imagem do build local não valem como peso de produção (ver FRENTE-A, revisão pós-validador).
7. **`/admin/` foi medido com conta comum** → a página renderiza `DIV.adm-denied` (negra o conteúdo). O peso da rota (que é o que se mediu) é o do bundle que a página carrega; o conteúdo admin não foi exercido.

## 3. Como foi medido (reprodutível)

- **Build**: `php scripts/export-opy-preview.php` (não alterei `preview/`).
- **Servidor local**: `node scripts/opy-preview-server.mjs` com `OPY_LOCAL_DATA_DIR=C:/Users/Moltbot/utac042/data` (fora do repo), `OPY_STORAGE_ENGINE=sqlite`, `PORT=8123`. Dados sintéticos (1 conta).
- **Navegador**: Chrome headless, viewport 412×915 (isMobile), cache desligada, **contexto isolado por rota**; passagem "peso" sem throttling e passagem "métricas" com **Slow 4G (1,6 Mbps / 750 kbps / 150 ms) + CPU 4×**; LCP/CLS/TBT/INP por `PerformanceObserver` injetado; INP via `Event Timing` com **clique real** (trusted).
- **Bytes "prod"**: para cada asset pedido pela rota, baixei o mesmo caminho de `https://etnias.site` com `curl -H 'Accept-Encoding: zstd, gzip'` e somei o `size_download` (é o que o Caddy serve, já que em produção o Node não comprime: `behindProxy`). Ficheiro: `C:/Users/Moltbot/utac042/out/prod-assets.json`.
- **Produção**: `https://etnias.site/entrar/` e `/` medidos em Chrome headless (sem sessão) e TTFB por `curl` (15 amostras cada).
- **Store**: `preview/server/sqlite-store.mjs` com estado sintético de **9.011 contas, 7.863 posts, 2.190 DMs**, 77 comunidades, 33 chatGroups, 5.000 followEvents (12,6 MB de JSON, ~18 MB de sqlite) em `C:/Users/Moltbot/utac042/synth`.
- **VPS**: só o artifact da 041.1 (read-only) + `curl` público. Nada escrito na VPS.

## 4. O que NÃO foi medido (declarado, não estimado)

- `docker stats` (CPU/RAM do container) — exige comando novo no workflow (R18-b).
- Tempo de boot/restart do container — `docker inspect StartedAt` não está no workflow; `docker ps` só diz "Up About an hour".
- Nº de anexos ainda em base64 na VPS — exige `ls`/contagem em `/data` (comando novo).
- Cache hit rate de mídia e custo de leitura não cacheada — não existe contador no código e exige leitura em `/data`.
- DAU / utilizadores simultâneos — não existe métrica (nenhuma telemetria instalada; RUM é decisão LGPD fora deste UTAC).
- INP em `/entrar/`, `/` e `/chat/` — o clique sintético não gerou entrada de `Event Timing` (0 interações registadas) nessas rotas.
- Cobertura de CSS — o `CSS.startRuleUsageTracking` devolveu 100% das regras "usadas" e só ~21 KB de intervalos (de 529 KB): resultado não fiável, declarado como **não medido**.
- `transact()` por ação **ao nível HTTP** com estado grande — o estado sintético não passou na validação do snapshot (`Cannot read properties of undefined (reading 'map')`); mediu-se ao nível do store (mesmo caminho de commit), que é o que o spec pede.
