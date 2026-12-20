# UTAC 042 — SEG6 Fecho

**Estado: FECHADO FORMALMENTE.** UTAC de diagnóstico (só leitura): o resultado é um diagnóstico
medido, validado por agente separado e versionado — não há código de produção nem deploy.
Produção inalterada em `108d3f22` (`/api/health` → `{"ok":true,"commit":"108d3f22"}`).

## 1. O que foi entregue

| Peça | Ficheiro / local |
|---|---|
| Diagnóstico completo (SEG-1..SEG-4 + Frentes A–D) | `_logs/UTAC042_SEG-1.md`, `_SEG-2_MEDICAO.md`, `_SEG-3_PLANO.md`, `_SEG4_VALIDADOR.md`, `_FRENTE-A..D.md` |
| Relatório para o operador | `C:\Users\Moltbot\Desktop\RELATORIO-UTAC042-PERFORMANCE.txt` |
| Dados brutos das medições | `C:/Users/Moltbot/utac042/out/*.json` (fora do repo) |
| Veredicto adversarial (GATE 9) | **APROVADO COM RESSALVAS** — 8 achados ⚠️ corrigidos; 1 achado novo acionável |

## 2. Números que saíram do 042 (os que valem como "antes")

| Rota / item | Medido em produção |
|---|---|
| `/entrar/` | **316,7 KiB** / 13 pedidos · LCP 3 544 ms (Slow 4G + CPU 4×) · TTFB p50 388 / p95 926 ms |
| `/` (feed, 1.ª visita) | **~6 590–6 614 KiB** — `opening-etnias.mp4` = 6 052 KiB = **92%** (`preview/preview.js:3956`) |
| Feed sem o vídeo | ~538 KiB |
| Logo | WebP 6 568 B (PNG 41 321 B) — negociado; PNG só sem `Accept: image/webp` |
| 20 ícones do feed | ~110,3 KiB em produção (WebP) vs 361 KiB no build local sem `.webp` |
| Polling de fallback (sem WS) | 1 380/h (100 ×3 s em `view=calls` + 15 ×20 s de refresh) |
| `transact` | p95 ≤ 3,2 ms · boot 132 ms · RSS 182 MB → **refutado como gargalo** |
| Estado no SQLite | 24 174 linhas · 12,78 MB · WAL 5,9 MB |

## 3. Decisões R18 aplicadas (operator, 2026-12-19) — `SEG-3 §E.5.1`

| # | Decisão |
|---|---|
| 1 | Alvos aprovados: `/entrar/` ≤120 KiB (1.ª meta), 50 KiB só com página dedicada (042.1), LCP <2,5 s em 4G, TTFB <200 ms em loopback, `transact` p95 <100 ms, polling mínimo 10 s → **15 s `calls` + 30 s refresh = 360/h** |
| 2 | PR 042.0 (instrumentação `medir-vps.yml` read-only) **autorizado** |
| 3 | **Playwright/Lighthouse autorizados** em `C:/Users/Moltbot/utac042` (não toca no repo) |
| 4 | Ordem: **042.2 → 042.1 → 042.3 → 042.0 → 042.4 → 042.5**; 1.º passo do 042.2 = versionar os `.webp` |
| 5 | RUM/analytics: só proposta no 042.5 (LGPD, consentimento) |
| 6 | Vídeo de abertura: **AO TOQUE** (não automático no 1.º acesso) |
| 7 | Run `50428449176` a aprovar no ambiente `production` (reconfirmação; não bloqueia) |

## 4. Pendências declaradas (viram UTACs próprios — nenhuma foi tocada aqui)

| # | Pendência | Destino |
|---|---|---|
| 1 | `assets/opy/*.webp` (logo + ícones) existem na VPS e **não no git** → deploy limpo regride a PNG (41 KiB / 361 KiB) | **042.2, Frente A (1.º passo)** |
| 2 | Bundle monolítico: `preview.js` 117,2 KiB + `preview.css` 108,5 KiB = **225,7 KiB (71–75% de `/entrar/`)** | 042.1 |
| 3 | Polling de fallback 1 380/h + `panels.js:91,232` ignoram `isConnected()` | 042.3 |
| 4 | Sem instrumentação de VPS (`docker stats`, boot, loopback TTFB) e sem contagem de base64 | 042.0 / 042.4 |
| 5 | Sem RUM/DAU (LGPD: exige consentimento) | 042.5 |
| 6 | `preview.css` 529 000 B > teto `STATIC_CACHE_MAX_FILE_BYTES` 524 288 → em dev o Node não comprime (Caddy comprime em produção) | 042.1 (nota) |

## 5. Desvios e ressalvas registados

1. **HI5 excedido** (o diagnóstico levou bem mais de 2 h: 4 frentes + 2 medições de produção +
   validador em 2 rondas + correções pós-validador). Declarado, não escondido.
2. **Os primeiros números de imagem estavam errados** (build local sem `.webp` → PNG ~3× maior).
   O validador refutou; corrigido com medição em produção (achados ⚠️1–⚠️3 do SEG-4).
3. **Os VPS numbers** vieram do artifact da 041.1 (run 50398340140), porque a run `50428449176`
   ficou em `waiting`. Declarado em SEG-1 §2.5.
4. **`medir-vps.yml` não foi editado** (R18): os comandos novos são o PR 042.0.
5. **"WebSocket ativo em produção" é indício, não facto** (CSP `connect-src wss://etnias.site` +
   `isConfigured()`); declarado como inferência.

## 6. Fecho — checklist

| Item | Estado |
|---|---|
| 8 logs `UTAC042_*` versionados | ✅ `1e4a0db8` (8 ficheiros, 493 inserções), push `108d3f22..1e4a0db8` |
| `[skip actions]` respeitado | ✅ nenhuma run nova disparada para `1e4a0db8` |
| 7 R18 respondidas e registadas | ✅ `SEG-3 §E.5.1` |
| SEG5 + SEG6 escritos | ✅ este par de ficheiros (commit seguinte, `[skip actions]`) |
| Run `50428449176` aprovada | ✅ aprovada via API (ambiente `production`, environment id 31108779405) → **`completed` / `success`** (02:54:53Z). Reconfirmação de WAL/env; os comandos novos são o PR 042.0 |
| Validador adversarial | ✅ APROVADO COM RESSALVAS |
| O que não foi medido | ✅ declarado (SEG-5 §5.5) |
| Custo | não medido na sessão do 042; saldo lido em 2026-12-19: USD 3,40 |

## 7. Próximo UTAC

**042.2 — vídeo on-tap + versionar os `.webp`**, com o pré-requisito cumprido nos 5 itens
(P1–P7). Herdadas: R18-6 do 042 → R18-1 do 042.2 (vídeo **ao toque**); R18-3 do 042 → R18-7
(Playwright/Lighthouse autorizados). Inventário da Frente A tem de vir da **VPS/artefacto**, não
do repo local (`assets/opy/*.webp`: 0 em disco, 0 em `git ls-files`). R18 ainda por formular no
042.2: poster, webm, pasta dos `.webp`, autorização de deploy, `[skip actions]` no intermediário.
