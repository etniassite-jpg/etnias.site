# UTAC 050 · SEG-1 · Baseline de Core Web Vitals (23/12/2026)

Produção medida: `998ce75e` (`origin/main`; `/api/health` devolve `{"ok":true,"commit":"998ce75e"}`).
Worktree: `CODIGO/wt-utac050`, ramo `utac050/baseline`, criado de `origin/main` depois de `git fetch`.
Este documento é só medição: nenhum ficheiro de código foi tocado.

**Limites gerais desta ronda:** tudo foi medido em Chrome headless (emulação móvel do Lighthouse e
Playwright 390×844 DPR 3). **Nada foi medido num telemóvel físico.** Não há dados de campo (CrUX ou
RUM próprio): o `/assets/rum.js` existe em produção mas não foi consultado nesta ronda. Os números
locais usam dados e conta sintéticos, num servidor local, nesta máquina (Windows, CPU mais lenta
que a do baseline do Lighthouse — `benchmarkIndex` 929–1750 no local contra 2254–2752 em produção,
com `runWarning` de CPU lenta no `local-home.json`).

## 0. Porque este UTAC é o 050 e não o 044

O pedido escrito diz «UTAC 044». O UTAC 044 **já está fechado** desde hoje de manhã: PR #118
(`42fc0c67`) e PR #119 (`6aca3e54`, fecho formal), com `_logs/UTAC044_*` na `main`. Reescrever um
UTAC fechado é o GATE 15. Este trabalho corre como **UTAC 050**, com o mesmo objeto do pedido
(medir Core Web Vitals) e o mesmo mapa de frentes.

## 1. Desvios entre o pedido e o que existe

| Pedido | Realidade medida | O que se fez |
|---|---|---|
| 3 páginas críticas públicas: `/`, `/guardiao/`, `/sobre/` | `/guardiao/` e `/sobre/` devolvem **307** com `Location: https://etnias.site/entrar/?next=%2Fguardiao%2F` (absoluto). Só `/` responde 200 | Em produção mediu-se o público: `/` e `/entrar/` |
| Duas páginas públicas distintas | `/` e `/entrar/` devolvem o **mesmo documento**: 17 071 B, mesmo `ETag W/"17071-1798068113000"` | São uma página só (o gate). As duas linhas da tabela §2 são o mesmo documento medido duas vezes |
| Servidor Nginx (ou Apache) | App Node atrás de **Caddy** em Docker; `Caddyfile` em `/srv/etnias/deploy/Caddyfile`, fora do repositório | Headers de cache são os do app (`scripts/opy-preview-server.mjs`); não há ficheiro de servidor para editar por PR |
| «Métricas atuais: [A MEDIR]» | Nunca medidas com Lighthouse | Medidas agora: 3 corridas válidas em produção, 5 no local (mais 1 independente do validador) |

Regra respeitada: **não se criou conta sintética em produção**.

## 2. Produção (público) — Lighthouse 13.9.1

Chrome headless do Lighthouse, emulação móvel por omissão (Slow 4G, CPU 4x, 412×823), e uma
corrida com `--preset=desktop`.

| Página | Modo | Perf | FCP | LCP | Speed Index | TBT | CLS | TTFB |
|---|---|---|---|---|---|---|---|---|
| `/` (visitante, recebe o gate) | móvel | **100** | 1,05 s | **1,05 s** | 2,26 s | 4 ms | **0** | 125 ms |
| `/entrar/` (o mesmo documento) | móvel | **97** | 1,06 s | **1,06 s** | 3,95 s | 124 ms | **0** | 123 ms |
| `/` (visitante) | desktop | **98** | 0,30 s | **0,30 s** | 1,57 s | 0 ms | 0,057 | 135 ms |
| `/` — corrida independente do validador | móvel | 98 | — | 1,12 s | — | 133 ms | 0 | 140 ms |
| `/guardiao/` | — | 307 → `/entrar/` | — | — | — | — | — | — |
| `/sobre/` | — | 307 → `/entrar/` | — | — | — | — | — | — |

Uma corrida por página: **não há mediana nem desvio**. O `100` e o `TBT 4 ms` da home são o extremo
otimista de uma banda larga — a corrida independente do validador, na mesma página, deu `98` e
`TBT 133 ms`. O que se pode afirmar: a página pública está na ordem dos 100, com LCP ~1,0–1,1 s e
TBT entre 4 e 133 ms. A corrida desktop morreu uma vez com `NO_NAVSTART` (runtime intermitente do
Lighthouse nesta máquina) e só a segunda fechou.

O TTFB de 123–125 ms é o do documento, medido pelo Lighthouse (servidor). O `curl` abaixo mede
outra coisa: `time_starttransfer` inclui TCP e TLS.

| Rota | `time_connect` | `time_starttransfer` | `curl` 3 amostras (`starttransfer`, s) |
|---|---|---|---|
| `/` | ~0,13–0,16 s | 0,39–0,48 s | 0,395 · 0,448 · 0,477 |
| `/entrar/` | ~0,13 s | 0,39–0,62 s | 0,621 · 0,456 · 0,395 |

### Cache e compressão (medidos com `curl -D -`)

| Recurso | `Cache-Control` | Outros |
|---|---|---|
| HTML `/` e `/entrar/` | `no-cache` | ETag fraco |
| `/assets/components.css?v=...` | `public, max-age=31536000, immutable` | `Content-Encoding: zstd` |
| `/assets/preview.css?v=...` | `public, max-age=31536000, immutable` | zstd, 527 871 B → **20 819 B** na rede |
| `/assets/ui.js` (sem `?v=`) | `public, max-age=3600` | zstd |
| `/assets/opy/etnias-logo.png` (sem `?v=`) | `public, max-age=3600` | `Vary: Accept` (WebP negociado) |
| `/sw.js` | `no-cache` | zstd |

O «cumpre» do cache vale para URLs **com** `?v=`. Sem versão (`ui.js`, `etnias-logo.png`) o prazo é
1 hora. É o próprio app que decide, por presença de `?v=`.

## 3. Local autenticado — o que a produção esconde

Servidor local: `PORT=8150 OPY_SESSION_SECRET=... OPY_LOCAL_DATA_DIR=<tmp> node
scripts/opy-preview-server.mjs`, no worktree já compilado do UTAC 044 (`7abc8174`), com dados
sintéticos e conta sintética local.

### (a) Lighthouse 13.9.1 com cookie (`--extra-headers`, móvel)

| Página | Perf | FCP | LCP | TBT | CLS | TTFB |
|---|---|---|---|---|---|---|
| `/guardiao/` | 34 | 4,06 s | 7,96 s | 4 182 ms | 0 | 41 ms |
| `/`, `/sobre/`, desktop | não fechou | — | — | — | — | — |

`NO_NAVSTART` em repetição: ficaram **4 artefactos falhados** em disco (`local-home.json`,
`local-sobre.json`, `local-desktop-home.json`, `test-home.json`). O número de tentativas não é
verificável (o script de retry reescreve o mesmo ficheiro) e por isso não se afirma. Só
`/guardiao/` fechou — e essa corrida saiu numa máquina ~1,8× mais lenta que o baseline de produção
(ver limites), pelo que o `TBT 4 182 ms` está inflado.

### (b) Harness de vitals (cópia adaptada de `tests/opy/vitals.cjs`)

Playwright, 390×844 DPR 3, Slow 4G 150 ms / 1,6 Mbps, CPU 4x, cache desligada, contexto novo por
página, um toque em `main`. Duas corridas completas (a variância é grande; reporta-se o intervalo):

| Tela | LCP (corrida 1 / 2) | CLS | pior resposta ao toque (1 / 2) | KB | pedidos | elemento LCP |
|---|---|---|---|---|---|---|
| `/` | 5 544 / 6 392 ms | 0 / 0 | 648 / 1 008 ms | 920 | 51 | `<p>` |
| `/guardiao/` | 5 492 / 5 836 ms | 0 / 0 | 40 / 48 ms | 951 | 60 | `<p>` |
| `/sobre/` | 580 / 672 ms | 0 / 0,001 | 0 / 0 ms | 0* | 40 / 39 | `<p>` |
| `/chat/` | 5 756 / 5 780 ms | 0 / 0 | 152 / 144 ms | 915 | 43 | `<p>` |

\* `/sobre/` com 0 KB e 40 pedidos é internamente incoerente (o LCP de 580 ms não se sustenta com
peso zero) e traz 1 erro de consola `404` que não se reproduziu numa visita isolada, sem URL
capturado. Aquela linha não serve para decidir nada.

«Pior resposta ao toque» é **proxy de INP** (máximo de `event.duration` de um único toque em
`main`), não INP: falta `interactionId` e várias interacções. Não é comparável com o alvo de 200 ms
sem essa ressalva.

Saída das duas corridas gravada em `C:\Users\Moltbot\utac050\vitals-fresco-saida.txt` e nos JSONs
de Lighthouse da mesma pasta.

### (c) Porque o local pesa mais do que a produção — um ficheiro, não o servidor

O servidor local **comprime** (gzip) o texto que sai por `res.end(body)`, mas os estáticos acima de
512 KiB saem por `createReadStream().pipe()` (`preview/server/files.mjs`) e **não** são comprimidos.
O `preview.css` tem 533 362 B: passou por esse caminho e foi transferido inteiro.

| Recurso | Local | Produção |
|---|---|---|
| `/assets/preview.css` | 521 KiB sem compressão | 20,8 KiB (zstd), `immutable` com `?v=` |
| total da home autenticada | 961 KiB | não medido (exige sessão) |

Por isso os 920–951 KiB das tabelas acima estão inflados em ~500 KiB por um único ficheiro. Sem o
`preview.css` (abortado na rede, só para estimar peso) a home fica em 364 KiB e o `/guardiao/` em
418 KiB — mas a página sem o CSS não tem layout válido (CLS 0,7 e 2,05), logo isto é uma estimativa
de peso, não uma medição de página.

Peso restante por tipo, na home (KiB): `link` 556 (dos quais 521 são o preview.css), `script` 256,
`img` 113, `css` 34, `fetch` 1.

### (d) Atribuição do LCP da home (duas séries, só o `/`)

| Rede | CPU | LCP 1.ª série | LCP 2.ª série | pior toque (2.ª) |
|---|---|---|---|---|
| Slow 4G | 4x | 5 544 ms | 6 392 ms | 1 008 ms |
| sem estrangulamento de rede | 4x | 2 152 ms | 1 188 ms | 776 ms |
| Slow 4G | 1x | 5 032 ms | 4 992 ms | 88 ms |
| sem nenhum | 1x | 420 ms | 440 ms | 184 ms |

O LCP segue a **rede** (peso) e não o CPU; o toque segue o **CPU** (776–1 008 ms com CPU 4x,
88–184 ms sem). Aritmética de apoio: 920 KB a 1,6 Mbps dá ~4,5 s só de transferência.

## 4. O que já está dentro da meta e o que não está

| Critério do pedido | Alvo | Medido | Veredicto |
|---|---|---|---|
| LCP público | < 2,5 s | 1,05 s (`/`), 1,06 s (`/entrar/`), 0,30 s desktop; 1,12 s na corrida do validador | **cumpre** |
| LCP autenticado | < 2,5 s | local: 5,5–6,4 s com o `preview.css` não comprimido; **~364 KiB e 4,6 s estimados sem ele** | **acima do alvo no local**; produção não medida (exige sessão) |
| CLS | < 0,1 | 0 em todas as corridas; 0,057 no desktop | **cumpre** |
| TTFB (servidor) | < 800 ms | 123–125 ms (Lighthouse); `starttransfer` com TCP+TLS 0,39–0,62 s | **cumpre** |
| Cache de estáticos com `?v=` | 1 ano, imutável | `max-age=31536000, immutable`; HTML `no-cache`; sem `?v=` fica 1 h | **cumpre** (só com `?v=`) |
| INP | < 200 ms | não medido (só proxy): 648–1 008 ms na home, 40–48 ms no `/guardiao/`, 144–152 ms no `/chat/`, local | **não medido**; proxy acima do alvo na home |

O que os números dizem, sem exagerar: a **página pública está bem** (LCP ~1,0–1,1 s, CLS 0, cache
correto). A **área autenticada é pesada**: ~400–960 KiB, LCP entre 4,6 e 6,4 s em Slow 4G local, e
o custo de CPU no toque da home é visível. Como o CSS grande é comprimido em produção (zstd) e não
localmente, o valor mais próximo do que um telemóvel veria é a estimativa sem `preview.css`
(~4,6 s), ainda acima da meta. Confirmar com dados de campo.

## 5. Pendências abertas por esta medição

| ID | Descrição | Severidade | Estado |
|---|---|---|---|
| D-050-1 | **LCP autenticado acima de 2,5 s no local**: 5,5–6,4 s em `/` e `/guardiao/`, 5,8 s em `/chat/` (Slow 4G, CPU 4x, cache fria). 521 KiB são um `preview.css` que o servidor local não comprime e a produção serve em 20,8 KiB; sem ele sobram ~364 KiB e ~4,6 s. Medir em produção pede RUM ou sessão autorizada | alta | aberta |
| D-050-2 | **Proxy de INP da home 648–1 008 ms** (local, CPU 4x), contra 40–48 ms no `/guardiao/` e 144–152 ms no `/chat/`. D-044-1 (controlos do mapa, 344 ms) segue aberta | média | aberta |
| D-050-3 | Lighthouse não fecha `/`, `/sobre/` nem o desktop em local autenticado (`NO_NAVSTART`; 4 artefactos falhados guardados); só `/guardiao/` fechou. A comparação antes/depois fica pelo harness de vitals | baixa | aberta — método |
| D-050-4 | `/sobre/` local: 1 erro de consola `404` numa das corridas, não reproduzido, URL não capturado; a linha tem 0 KB e LCP 580 ms, incoerentes | baixa | aberta |
| D-050-5 | D-044-2 (tamanho da página inicial com sessão, alvo 1 MiB) continua sem medição em produção; esta ronda mediu só local (961 KiB com o CSS não comprimido, 364 KiB sem ele) | baixa | aberta |
| D-050-6 | O servidor local não comprime estáticos acima de 512 KiB (caminho `createReadStream`), ao contrário do proxy em produção. Qualquer medição local futura que inclua `preview.css` está inflada em ~500 KiB | baixa | aberta — ambiente de medição |

## 6. Como repetir

```bash
# Produção
lighthouse https://etnias.site/ --output=json --output-path=home.json --only-categories=performance
lighthouse https://etnias.site/entrar/ --output=json --output-path=entrar.json --only-categories=performance
lighthouse https://etnias.site/ --preset=desktop --output=json --output-path=home-desktop.json --only-categories=performance

# Local autenticado
PORT=8150 OPY_SESSION_SECRET=utac050-local-synthetic-secret-0123456789 \
  OPY_LOCAL_DATA_DIR=<dir> node scripts/opy-preview-server.mjs
PLAYWRIGHT_MODULE=<playwright> OPY_REPO=<repo> OPY_PREVIEW_URL=http://127.0.0.1:8150 \
  node vitals-fresco.cjs    # harness desta ronda: contexto novo por página, cache fria
```

Artefactos brutos (temporários, fora do repositório): `C:\Users\Moltbot\utac050\` —
`base-home-mobile.json`, `base-entrar-mobile.json`, `base-home-desktop.json`,
`local-guardiao.json`, `local-home.json`, `local-sobre.json`, `local-desktop-home.json`,
`test-home.json`, `vitals-fresco-saida.txt`, `attrib-sem-rede.txt`, `attrib-sem-cpu.txt`,
`attrib-sem-nada.txt`, `vitals-fresco.cjs`, `vitals-attrib.cjs`, `vitals-abort.cjs`,
`top-recursos.cjs`, `headers.json`, `conta.json`, `home-auth.html`, `sobre.html`, `prod-home.html`.
