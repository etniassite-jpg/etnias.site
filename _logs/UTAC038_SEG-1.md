# UTAC 038 — SEG-1 (medição e confirmação de baseline)

Data: 2026-12-18 · Working dir: `C:\Users\Moltbot\etnias-site-review-v2\etnias.site` · branch `main`

## Baseline confirmado
- `git fetch origin` → `origin/main` = `aacef295` (docs UTAC037 [skip actions]) — confere com o spec.
- `release/2026-11-30` local = `8a14992f` (Rondas 2-5); `origin/release/2026-11-30` = `c98afa09` (Ronda 1).
- merge-base main↔release = `059d5315` (17/11). `main` andou **207 commits** desde a base.
- Diff release (base..8a14992f): **62 ficheiros, +4445 / -406**.
- Node local: v24.14.1. `node --test tests/opy/guardiao.mjs` = **4/4 pass**.
- (o teste `tests/opy/lgpd.mjs` falha parcialmente em local por faltar o build `preview/dist` — 404 /privacidade; falha de ambiente, não de código.)

## Ficheiros/dados medidos em aacef295 (reconferência dos números do UTAC 034)

| Achado | Ficheiro:linha | Medido |
|---|---|---|
| G-07/R5 slice cego denúncias | `preview/server/guardiao.mjs:741` | `if (g.denuncias.length > 2000) g.denuncias = g.denuncias.slice(-2000)` — confirmado |
| A2 audit slice | `preview/server/guardiao.mjs:396` | `if (g.audit.length > 1000) g.audit = g.audit.slice(-1000)` — confirmado |
| adminLog slice | `preview/server/guardiao.mjs:399` | `slice(-2000)` (fora do escopo → 038.1) |
| guardiaoNotices slice | `preview/server/guardiao.mjs:406` | `slice(-400)` (anéis de aviso, fora do escopo) |
| G-01/R1 casas decimais | `guardiao.mjs:797-798` (pontos), `831-832` (trilhas), `885-886` (vegetação) | `Number(lat.toFixed(6))` — ~10 cm; denúncia já usa `roundSafeCoord` (2 casas, `:715`) |
| G-02/R1b EXIF | `guardiao.mjs:424-439` (`guardiaoPrepareUpload`) | aceita os bytes do browser sem recompressão; `saveMedia(up.id, up.bytes, up.type)` |
| G-03/R2 proxy OSM | `guardiao.mjs:1429-1469` (`guardiaoMapTile`), chamado em `community.mjs:955` | sem auth obrigatória, sem limite por conta, sem teto de disco; `z 3..16`; grava em `<dataDir>/map-tiles/osm/z/x/y.png` |
| G-04/R3 atribuição OSM | `preview/guardiao-map.js` | nenhuma menção visível a "(c) OpenStreetMap" (só comentários de código) |
| G-06/R4 LGPD | `preview/server/lgpd.mjs` | `exportAccountData` e `purgeAccount` não tocam `state.guardiao` |
| G-08/R7 aviso de emergência | `preview/guardiao.js` | nenhuma menção a 193/Prevfogo |
| G-09/R8 fila offline | `preview/guardiao.js:23` | `OFFLINE_KEY = 'opy_guardiao_offline_v1'` (chave global entre contas) |
| G-13/R12 teto de mídia | `guardiao.mjs:425` | até 6 imagens de 6 MB por ação, sem teto por conta |
| Trilhha cap | `guardiao.mjs:828` | `rawPts.slice(0, 2500)` — 2.500 pontos por trilha; sem paginação na view |

### Medição B2 (baseline, sintético, antes do fix)
200 trilhas × 1.250 pontos (cada ponto `{lat,lng,t,acc,alt}`) em `state.guardiao.trilhas`:
- `JSON.stringify(guardiaoView(state, conta))` = **22.261.368 bytes (~22,3 MB)**, **169 ms** só de stringify.
- Escala linear: 200 × 2.500 pts ≈ 44 MB (o UTAC 034 mediu 62,5 MB com 2.500 pts e 200 trilhas + resto do payload; mesma ordem, confirmado).
- Uma única resposta desse tamanho no processo único bloqueia o event loop; ~1.700 trilhas estouram o limite de string do V8.

## Custo previsto por frente (para o R18)
- Frente A (A1+A2): ~40 linhas em `guardiao.mjs` + testes. Baixo risco.
- Frente B (paginação/resumo + tetos por conta + log): ~120 linhas em `guardiao.mjs`, ajuste de 2 chamadas em `community.mjs`, pequeno ajuste de leitura em `preview/guardiao.js` (campos novos), testes novos. Médio.
- Frente C (C1..C6 + C7): ~250 linhas (EXIF stripper em JS puro sem dependências, proxy com limite por conta + teto de disco + zoom, attribution + aviso de emergência no front, lgpd export/purge, C7 menores). Médio.
- Frente D (merge): `git merge-tree` já mostra **21 ficheiros em conflito** (`calls.js, chat.js, chat.php, page.php, pages.js, preview.css, preview.js, server/admin.mjs, areas.mjs, chat.mjs, communities.mjs, community.mjs, events.mjs, extras.mjs, lgpd.mjs, live.mjs, mercado.mjs, post-media.mjs, phpMailer_config.php, export-opy-preview.php, opy-preview-server.mjs, saberes-mercado.mjs`), 22 marcadores de conflito, sobre 207 commits de base. Alto risco/tempo — candidato natural a 038.1.

## R18 — propostas numeradas (decisão do operador)
1. **A1 (teto de denúncias):** cap 2.000; ao estourar, descartar a mais antiga **não protegida** (protegidas = `verificado` e `aprovado`), com registo no audit; se todas forem protegidas, não descarta nada (cresce) e regista aviso. Alternativa: subir o teto ou paginar.
2. **A2 (audit):** aplicar a mesma proteção ao audit (não descarta entradas ligadas a denúncia ainda `verificado`); resto mantém cap 1000.
3. **B1 (paginação/tetos):** page fixa (`pagina`/`porPagina`, default 20, máx 50) para trilhas, 200/page para pontos, 100/page para vegetação, com `*Total`/`*HasMore`; na lista, geometria da trilha decimada a no máx. 300 pontos (com `pontosTotal` e `pontosResumo:true`); comentários por vegetação limitados a 100 na view. Tetos por conta: 300 pontos, 50 trilhas, 200 vegetações, 500 comentários (por conta) e 500 por vegetação, com log no audit ao passar de 80%.
4. **C (privacidade/disco/LGPD):** entra neste UTAC C1 (arredondar pontos/trilhas a 2 casas), C2 (remover EXIF/APP1 no servidor), C3 (limite por conta no map_tile + teto de disco 200 MB + zoom máx 15), C4 (atribuição OSM visível), C5 (aviso 193/Prevfogo), C6 (LGPD export+purge do Guardião). C7 (fila offline entre contas, texto do menu, CHECK do SQLite, ?v= do CSS, mídia órfã, centralRoleOf, autor_nome) → 038.1.
5. **D (merge release):** 21 ficheiros em conflito. Recomendação: **038.1** (merge próprio, com base já saneada).
6. **Pendência 1 do 037 (chat_group_invite/joinedAfter)** e **outros slice(-N) fora do Guardião** (adminLog, follows, conexaoLikes): 038.1.

## Decisão do R18 (aprovada pelo operador em 2026-12-18)
Pacote recomendado: **A + B + C1..C6** neste UTAC. Para 038.1: **D** (merge do release/2026-11-30),
**C7** (achados pequenos), **pendência 1 do 037** (chat_group_invite sem joinedAfter) e **outros
slice(-N)** fora do Guardião (adminLog, follows, conexaoLikes).
