# UTAC 042 — SEG-3: plano priorizado (Frente E)

Base: `UTAC042_SEG-2_MEDICAO.md`. Esforço/risco são **estimativas** (declaradas); impacto é medido.

## E.1 Causas ordenadas por impacto ÷ esforço

| # | causa | evidência (medida) | impacto no utilizador | esforço | risco |
|---|---|---|---|---|---|
| 1 | **Vídeo de abertura de 6 MiB no feed**, baixado na 1.ª visita | `/assets/opy/opening-etnias.mp4` = 6 052 KiB = **92%** dos ~6 614 KiB reais da rota `/`; ref. `preview.js:3941-3957` | altíssimo em 4G: consome o plano de dados e atrasa o carregamento; é o maior item do site | **baixo** (1–2 h): decidir quando/carregar (pôster + `preload="none"`, carregar ao iniciar, ou só em Wi-Fi; ou versão mais leve) | baixo — é só o arranque visual |
| 2 | **Imagens/ícones**: 110–113 KiB em produção (WebP) / 361 KiB no build local sem `.webp` | 20 pedidos `Image` = 110–113 KiB em prod; os `.webp` existem na VPS e **não no git** (`git ls-files` só tem avatars e guardiao-*) | médio: 20 pedidos + 113 KiB; e um deploy limpo regride a PNG (logo 41 KiB) | **baixo** (2–4 h): commitar os `.webp` + `srcset`/SVG sprite | baixo |
| 3 | **Bundle monolítico**: `preview.js` 117 KiB zstd (389 KB crus, 4 021 linhas) + `preview.css` 108 KiB zstd (529 KB crus) em **todas** as rotas | 225,7 KiB de 302–317 KiB de `/entrar/` (71–75%); `/admin/` pede 31 scripts (1 291 KiB reais); cobertura 71–75% | alto: **FCP/LCP 3 544 ms** em `/entrar/` (produção, Slow 4G) | **médio/alto** (1–2 dias): code-splitting por rota (Vite ou equivalente), CSS crítico, minificação | médio — toca em todas as páginas; exige a suíte e teste manual das rotas |
| 4 | **TTFB do HTML de `/entrar/` com cauda** (p95 926 ms contra 390 ms do `/api/health`, do mesmo cliente) | `curl` n=15: `/entrar/` p50 388 / p95 926 / máx 1 653 ms; health p50 383 / p95 390 | médio: o 1.º byte às vezes demora +0,5 s; agrava com zstd na borda? (hipótese, não medida) | **baixo para investigar** (1–2 h com `curl -w` de dentro da VPS via workflow); correção desconhecida | baixo |
| 5 | **Polling de fallback**: 1 380 pedidos/h/aba quando o WS cai; `panels.js` ignora `isConnected()` | 100 `view=calls` + 15 `refresh` em 5 min; `calls.js:210-213`, `preview.js:3776`, `panels.js:91,232` | médio: banda/bateria e carga no servidor **só** no cenário de WS em baixo | **médio** (3–4 h): fallback 15 s em vez de 3 s, `panels.js` a respeitar o realtime, aviso "a reconectar" | baixo — não afeta o caso normal (WS ligado) |
| 6 | **Sem RUM** (métricas reais de utilizadores) | não existe telemetria; DAU não medido | indireto: sem isto, cada melhoria mede-se por proxy (local/Slow 4G) | médio | **LGPD**: exige consentimento — decisão do operador |
| 7 | **Mídia antiga em base64** (não se sabe quanta) | não medido; `media-<uuid>.json` vs `.bin` (`local-store.mjs:98-134`); script `opy-media-binarize.mjs` | baixo/desconhecido: até 33% de bytes por anexo + descodificação | baixo (correr `--apply` após contar) — **mas precisa do número primeiro** | baixo (o script confere byte a byte) |
| 8 | **WAL sem checkpoint periódico** | WAL 5,9 MB em produção; no ensaio chegou a 18,6 MB sem `flush()`; `flushState()` só em SIGTERM (`opy-preview-server.mjs:407`) | baixo hoje (5,9 MB) | baixo | baixo |
| 9 | `transact()` / "estado grande" | **refutado**: p95 ≤ 3,2 ms; boot 132 ms; 182 MB RSS | nenhum | — | — |

## E.2 Alvos propostos (decisão R18)

| alvo | proposto | por que este número | esforço para lá chegar |
|---|---|---|---|
| `/entrar/` | **≤ 120 KiB** (hoje 302–317 KiB) como 1.ª meta; **≤ 50 KiB** só como meta de 2.ª fase | a 50 KiB não se chega com o shell atual: sem `preview.js/css` sobram ~75–91 KiB (fontes 33,8 + apple-touch 13,3 + icon-192 14,4 + opy.css 10,5 + logo 6,5 + HTML 6,1 + i18n/theme 4,5 + fetch 1,9). 50 KiB exige uma **página de entrada própria** (HTML+CSS mínimo, sem o shell do app) — é uma decisão de produto | 120 KiB: code-splitting (causa 3) + fontes/opções (causa 2). 50 KiB: página dedicada |
| LCP | **< 2,5 s em 4G** (hoje 3,54 s em `/entrar/` prod, Slow 4G) | é o limiar "bom" do Core Web Vitals | com o bundle a ≤ 120 KB e sem bloquear render com JS, é atingível; medir depois |
| TTFB | **< 200 ms de processamento no servidor** — não "TTFB visto de fora" | o TTFB de fora inclui o RTT do cliente (~380 ms desta máquina ao servidor, medido no `/api/health`); comparar TTFB absoluto entre clientes não diz nada sobre o servidor | medir `curl -w` **dentro da VPS** (loopback) via PR 042.0 |
| `transact` p95 | **< 100 ms** | já cumprido: p95 ≤ 3,2 ms (sintético, 9 011/7 863/2 190) | nenhum; manter como teste de regressão |
| Polling | **mínimo 10 s** no fallback | 10 s + 10 s = 720/h; a proposta (15 s no `calls` + 30 s no refresh) dá 240 + 120 = **360/h** em vez de 1 380/h | causa 5 |
| Peso do feed (1.ª visita) | **< 800 KiB** (hoje ~6 614 KiB) | sem o vídeo automático o feed fica em ~538 KiB (já com os WebP de produção) | causa 1 |

## E.3 UTACs derivados (ordem sugerida)

1. **042.2 — mídia de abertura e ícones** (quick win, esforço baixo, impacto altíssimo): vídeo sob demanda + ícones leves — 1–2 h para o maior número da tabela.
2. **042.1 — bundle e code-splitting** (o mais estrutural): `/entrar/` de 302 → ≤ 120 KB; Vite ou *split* manual por rota; CSS crítico; minificar `preview.css`.
3. **042.3 — polling/fallback**: `calls` 3 s → 15 s no fallback, `panels.js` a respeitar `isConnected()`, comportamento de reconexão.
4. **042.0 — instrumentação read-only** (PR ao `medir-vps.yml` + `curl` loopback): `docker stats --no-stream`, `docker inspect StartedAt`, `du -sh /data/map-tiles`, `ls /data/media-*.json | wc -l`, `curl -w` do `/entrar/` em loopback, log de acesso do Caddy (contagem de pedidos/h reais). **É o que falta para responder ao TTFB e ao base64.**
5. **042.4 — mídia base64**: correr `scripts/opy-media-binarize.mjs --apply` (depois do 042.0 contar quantos são).
6. **042.5 (só proposta) — RUM com consentimento LGPD**: web-vitals + amostragem, guardado sem PII; decisão do operador.

## E.4 O que NÃO fazer

- **Reescrever o frontend.** O problema medido é peso de bundle e um vídeo de 6 MB — não a arquitetura.
- **CDN antes de medir** (ou antes de cortar 6 MB de vídeo e 225 KB de JS/CSS): CDN serve o mesmo peso mais depressa; o peso é que é o problema.
- **Mexer no `transact()`, no SQLite ou no número de processos**: medido, não é gargalo (p95 3,2 ms; boot 132 ms).
- **Contratar Redis/cache de estado** antes de resolver o bundle: o estado já vive em RAM (182 MB) e o boot é 132 ms.
- **Instalar analytics/RUM sem consentimento** (LGPD) — e nunca "telemetria anónima" sem base legal.
- **Otimizar CSS às cegas**: a cobertura de CSS não foi medida de forma fiável (ver lacunas).

## E.5 Perguntas para o R18 (numeradas)

1. **Alvos**: aceita `/entrar/` ≤ 120 KB como 1.ª meta e 50 KB só com página de entrada dedicada? E LCP < 2,5 s em 4G, `transact` p95 < 100 ms (já cumprido), TTFB < 200 ms **medido em loopback na VPS** (não de fora), polling mínimo 10 s (proponho 15 s em `calls` e 30 s no refresh)?
2. **`medir-vps.yml`**: autoriza o PR 042.0 (só leitura) para acrescentar `docker stats --no-stream`, `docker inspect StartedAt`, `du` de `/data/map-tiles` e da mídia, contagem `media-*.json` vs `.bin` e `curl -w` em loopback? Sem isto, TTFB-servidor, base64 e boot ficam por medir.
3. **Ferramentas**: `puppeteer-core` (26.3.0) já foi usado com o Chrome local; Playwright/Lighthouse podem ser instalados em `C:/Users/Moltbot/utac042` se quiser Lighthouse formal no 042.1/042.3. Autoriza?
4. **Ordem dos derivados**: proponho 042.2 (vídeo+ícones) → 042.1 (bundle) → 042.3 (polling) → 042.0 (instrumentação) → 042.4 (base64). Confirma ou troca bundle antes de mídia?
5. **RUM/analytics**: fica como **proposta** no 042.5 (com consentimento explícito) ou sai do plano?
6. **Vídeo de abertura**: é decisão de produto — manter automático no 1.º acesso, mostrar só em Wi-Fi, ou carregar ao toque?
7. **Aprovação da execução 50428449176** do `medir-vps` (está `waiting` no ambiente `production`): aprovar agora (reconfirma WAL/env atuais) ou deixar para o 042.0?

### E.5.1 Respostas do R18 (operador, 2026-12-19) — as 7 respondidas

| # | Pergunta | Resposta do operador |
|---|---|---|
| 1 | Alvos (`/entrar/` ≤120 KB, 50 KB fase 2, LCP <2,5 s, TTFB <200 ms loopback, `transact` p95 <100 ms, polling mínimo 10 s) | **APROVADO.** `/entrar/` ≤120 KiB (1.ª meta); 50 KiB só com página de entrada dedicada (fase 2, alvo do 042.1); LCP <2,5 s em 4G; TTFB <200 ms em loopback; `transact` p95 <100 ms (já cumprido, 3,2 ms); polling mínimo 10 s → **adotar 15 s em `calls` + 30 s no refresh = 360/h** em fallback (em vez de 1.380/h) |
| 2 | PR 042.0 (`medir-vps.yml` só leitura: `docker stats --no-stream`, `StartedAt`, `du` map-tiles/mídia, `media-*.json` vs `.bin`, `curl -w` loopback) | **AUTORIZADO** (só leitura; sem isto CPU/RAM/boot/base64/TTFB-servidor ficam por medir) |
| 3 | Ferramentas: Playwright/Lighthouse em `C:/Users/Moltbot/utac042` | **AUTORIZADO** instalar em `C:\Users\Moltbot\utac042`. Não toca no repo. Se o Chrome headless existente bastar, usar o que existe; Playwright só se for necessário para a medição do 042.2 |
| 4 | Ordem dos derivados | **APROVADA:** 042.2 → 042.1 → 042.3 → 042.0 → 042.4 → 042.5. **1.º passo do 042.2 = versionar os `.webp`** (achado do validador) |
| 5 | RUM/analytics | **PROPOSTA (042.5), não entra agora.** LGPD exige consentimento — decisão de produto |
| 6 | Vídeo de abertura | **AO TOQUE.** Não automático no 1.º acesso. Wi-Fi auto + clique em 4G fica como refinamento opcional da Frente B do 042.2 |
| 7 | Aprovação da run 50428449176 (`medir-vps`, `waiting` em `production`) | **APROVAR** no environment `production`. Ciente de que só reconfirma WAL/env — os comandos novos vêm com o PR 042.0. Não bloqueia o fecho do 042 (é reconfirmação, não pré-requisito de código) |

Consequências diretas para o 042.2 (herdadas, não precisam de nova resposta):
R18-6 (vídeo ao toque) → R18-1 do 042.2; R18-3 (Playwright/Lighthouse autorizados) → R18-7 do 042.2.

## E.6 Fecho desta frente

- Relatório consolidado para o Desktop: `C:\Users\Moltbot\Desktop\RELATORIO-UTAC042-PERFORMANCE.txt`.
- Nenhuma alteração de código, sem deploy, sem commit (à espera de autorização — GATE 10).
