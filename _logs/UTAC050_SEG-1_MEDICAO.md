# UTAC 050 · SEG-1 · Baseline de Core Web Vitals (23/12/2026)

Produção medida: `998ce75e` (`origin/main`; `/api/health` devolve `{"ok":true,"commit":"998ce75e"}`).
Worktree: `CODIGO/wt-utac050`, ramo `utac050/baseline`, criado de `origin/main` depois de `git fetch`.
Este documento é só medição: nenhum ficheiro de código foi tocado.

**Limites gerais desta ronda:** tudo foi medido em Chrome headless (emulação móvel do Lighthouse e
Playwright 390×844 DPR 3). **Nada foi medido num telemóvel físico.** Não há dados de campo (CrUX ou
RUM próprio): o `/assets/rum.js` existe em produção mas não foi consultado nesta ronda. Os números
locais usam dados e conta sintéticos, num servidor local, nesta máquina — CPU mais lenta que a do
baseline do Lighthouse (`benchmarkIndex` 929,5–1750,5 no local contra 2254–2752 em produção;
`runWarning` de CPU lenta em `local-home.json`).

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
| Servidor Nginx (ou Apache) | App Node atrás de **Caddy** em Docker (`Via: 1.1 Caddy`); `Caddyfile` em `/srv/etnias/deploy/Caddyfile`, fora do repositório | Headers de cache são os do app (`scripts/opy-preview-server.mjs`); não há ficheiro de servidor para editar por PR |
| «Métricas atuais: [A MEDIR]» | Nunca medidas com Lighthouse | Medidas agora: 3 corridas válidas de Lighthouse em produção, 1 no local (mais 1 independente do validador) e 3 séries completas do harness de vitals |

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
TBT entre 4 e 133 ms. A corrida desktop só fechou na segunda execução (a primeira morreu com
`NO_NAVSTART`, runtime intermitente do Lighthouse nesta máquina); o artefacto válido é
`base-home-desktop.json`.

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
| `/assets/preview.css?v=...` | `public, max-age=31536000, immutable` | zstd; ver tamanhos abaixo |
| `/assets/ui.js` (sem `?v=`) | `public, max-age=3600` | zstd |
| `/assets/opy/etnias-logo.png` (sem `?v=`) | `public, max-age=3600` | `Vary: Accept` (WebP negociado) |
| `/sw.js` | `no-cache` | zstd |

Tamanhos do `preview.css?v=579a54e75f` em produção (baixado para ficheiro e medido em disco, 4
requisições independentes): **identity 527 871 B · gzip 108 471 B · zstd 111 923 B** (109,3 KiB).
`br` não é suportado (devolve identity). *Nota de método:* uma primeira leitura com
`curl --compressed -o /dev/null` deu 20 819 B — é um valor falso do `curl` do MSYS com resposta
`chunked`; o validador refutou-o e a medição em ficheiro é a que fica.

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
página, um toque em `main`. Três séries completas, cada uma gravada em ficheiro:

| Tela | LCP (séries A / B / C) | CLS | pior resposta ao toque (A / B / C) | KB | pedidos | elemento LCP |
|---|---|---|---|---|---|---|
| `/` | 5 992 / 5 728 / 6 392 ms | 0 | 752 / 600 / 1 008 ms | 920 | 51 | `<p>` |
| `/guardiao/` | 5 904 / 6 080 / 5 836 ms | 0 | 80 / 72 / 48 ms | 951 | 60 | `<p>` |
| `/sobre/` | 632 / 888 / 672 ms | 0,002 / 0 / 0,001 | 0 / 0 / 0 ms | 0* | 39 | `<p>` |
| `/chat/` | 5 960 / 5 992 / 5 780 ms | 0 | 184 / 176 / 144 ms | 915 | 43 | `<p>` |

\* `/sobre/` com 0 KB e 39 pedidos (nas três séries) é internamente incoerente (o LCP não se sustenta com peso
zero) e traz 1 erro de consola `404` nas três séries, que não se reproduziu numa visita isolada,
sem URL capturado. Aquela linha não serve para decidir nada.

`920 KB` acima é a leitura com CPU 4x; na corrida com CPU 1x (tabela d) a mesma home dá `961 KB`,
porque mais recursos terminam de carregar antes do retrato. As duas leituras são do mesmo
`transferSize` no fim de janelas diferentes.

«Pior resposta ao toque» é **proxy de INP** (máximo de `event.duration` de um único toque em
`main`), não INP: falta `interactionId` e várias interacções. Não é comparável com o alvo de 200 ms
sem essa ressalva.

Saídas gravadas: `vitals-serie-A.txt`, `vitals-serie-B.txt`, `vitals-fresco-saida.txt` (série C) em
`C:\Users\Moltbot\utac050\`.

### (c) Porque o local pesa mais do que a produção — um ficheiro, não o servidor

O servidor local **comprime** (gzip) o texto que sai por `res.end(body)`, mas os estáticos acima de
512 KiB (`STATIC_CACHE_MAX_FILE_BYTES = 512*1024`, em `scripts/opy-preview-server.mjs:25`) saem
por `createReadStream().pipe()` (`preview/server/files.mjs`) e **não** são comprimidos. O `preview.css` tem 533 362 B: passou por
esse caminho e foi transferido inteiro.

| Recurso | Local | Produção |
|---|---|---|
| `/assets/preview.css` | 533 362 B, sem `Content-Encoding` | 527 871 B identity · 108 471 B gzip · **111 923 B zstd** (109,3 KiB), `immutable` com `?v=` |
| total da home autenticada | 961 KiB | não medido (exige sessão) |

Ou seja: os 920–961 KiB das tabelas acima estão inflados em **~412 KiB** (521 − 109) por um único
ficheiro. Peso provável da home em produção, se o resto se comportar como o zstd do Caddy: **entre 473 e
549 KiB**, conforme se parta do peso observado com o CSS fora (364 + 109 = 473) ou do total menos
o CSS (440 + 109 = 549). A diferença de 76 KiB vem de a corrida com abort ter 48 pedidos contra 51
e esses 3 pedidos não terem sido identificados. É aritmética, **não** uma medição.

Peso por tipo, na home local (KiB): `link` 556 (dos quais 521 são o preview.css), `script` 256,
`img` 113, `css` 34, `fetch` 1. Esta abertura veio de uma medição de 23:27 sem artefacto em disco;
o total que ela soma (961 KiB) é o mesmo das tabelas.

### (d) Atribuição do LCP da home (só o `/`)

| Rede | CPU | LCP | CLS | pior toque | ficheiro |
|---|---|---|---|---|---|
| Slow 4G | 4x | 5 728–6 392 ms (3 séries) | 0 | 600–1 008 ms | `vitals-serie-*.txt` |
| sem estrangulamento de rede | 4x | 1 188 ms | 0 | 776 ms | `attrib-sem-rede.txt` |
| Slow 4G | 1x | 4 992 ms | 0,015 | 88 ms | `attrib-sem-cpu.txt` |
| sem nenhum | 1x | 440 ms | 0 | 184 ms | `attrib-sem-nada.txt` |

Leitura: **com a rede estrangulada** o LCP segue o peso dos ficheiros (5,7–6,4 s), e sem
estrangulamento de rede mas com CPU 4x cai para 1 188 ms. Logo o peso domina o LCP, mas o CPU
também conta (2,7× entre CPU 4x e 1x sem estrangulamento de rede). O toque segue o CPU: 600–1 008 ms
com 4x, 88–184 ms sem.

### (e) Estimativa de peso de produção, com o CSS fora

Abortando `preview.css` na rede (a página perde o layout: CLS 0,715 na home e 2,054 no
`/guardiao/`, e não é uma página válida):

| Tela | LCP | CLS | KB | ficheiro |
|---|---|---|---|---|
| `/` | 3 664 ms | 0,715 | 364 | `vitals-abort-saida.txt` |
| `/guardiao/` | 1 344 ms | 2,054 | 418 | `vitals-abort-saida.txt` |

Uma corrida do validador com o mesmo abort deu 3 648 ms na home e 1 424 ms no `/guardiao/`. Estes
números servem para dizer que, com ~364–473 KiB, a home ainda leva 3,6–3,7 s no local (Slow 4G,
CPU 4x) e o `/guardiao/` desce a 1,3–1,4 s — mas com layout quebrado, portanto **não são baseline
de página**.

## 4. O que já está dentro da meta e o que não está

| Critério do pedido | Alvo | Medido | Veredicto |
|---|---|---|---|
| LCP público | < 2,5 s | 1,05 s (`/`), 1,06 s (`/entrar/`), 0,30 s desktop; 1,12 s na corrida do validador | **cumpre** |
| LCP autenticado | < 2,5 s | local com o `preview.css` não comprimido: 5,7–6,4 s em `/`, 5,8–6,1 s em `/guardiao/`, 5,8–6,0 s em `/chat/`; com o CSS fora (peso 364 KiB no `/` e 418 KiB no `/guardiao/`, layout quebrado): 3,6–3,7 s em `/` e 1,3–1,4 s em `/guardiao/` | **inconclusivo em produção** (exige sessão/RUM); no local, acima do alvo na home e no `/chat/` |
| CLS | < 0,1 | 0 nas corridas móveis (0,002 no `/sobre/` série A); 0,015 numa corrida da home com CPU 1x; 0,057 no desktop | **cumpre** |
| TTFB (servidor) | < 800 ms | 123–125 ms (Lighthouse); `starttransfer` com TCP+TLS 0,39–0,62 s | **cumpre** |
| Cache de estáticos com `?v=` | 1 ano, imutável | `max-age=31536000, immutable`; HTML `no-cache`; sem `?v=` fica 1 h | **cumpre** (só com `?v=`) |
| INP | < 200 ms | não medido (só proxy): 600–1 008 ms na home, 48–80 ms no `/guardiao/`, 144–184 ms no `/chat/`, local | **não medido**; proxy acima do alvo na home |

Resumo sem exageros: a **página pública está bem** (LCP ~1,0–1,1 s, CLS 0, cache correto). A **área
autenticada é pesada** — 915–961 KiB no local, dos quais 521 KiB são um `preview.css` que a produção
serve em 109 KiB. Com o peso mais parecido com o de produção, o LCP da home ainda fica em 3,6–3,7 s
numa máquina mais lenta que a de produção, e o proxy de INP da home é de 600–1 008 ms. Falta medição
em produção para decidir o tamanho real do problema.

## 5. Pendências abertas por esta medição

| ID | Descrição | Severidade | Estado |
|---|---|---|---|
| D-050-1 | **LCP autenticado acima de 2,5 s no local**: 5,7–6,4 s em `/`, 5,8–6,1 s em `/guardiao/`, 5,8–6,0 s em `/chat/` (Slow 4G, CPU 4x, cache fria, 3 séries). 521 KiB são o `/assets/preview.css` (533 362 B) que o servidor local não comprime e a produção serve em 111 923 B (zstd, 109,3 KiB). Com o CSS fora (peso ~364–473 KiB, layout quebrado) a home fica em 3,6–3,7 s e o `/guardiao/` em 1,3–1,4 s. Produção não medida (exige sessão; conta sintética em produção é proibida) | alta | aberta — exige RUM ou sessão autorizada |
| D-050-2 | **Proxy de INP da home 600–1 008 ms** (local, CPU 4x), contra 48–80 ms no `/guardiao/` e 144–184 ms no `/chat/`. É máximo de `event.duration` de um toque, não INP. D-044-1 (controlos do mapa, 344 ms) segue aberta | média | aberta |
| D-050-3 | Lighthouse não fecha `/`, `/sobre/` nem o desktop em local autenticado (`NO_NAVSTART`; 4 artefactos falhados guardados, número de tentativas não verificável); só `/guardiao/` fechou (perf 34, LCP 7,96 s, TBT 4 182 ms, em máquina ~1,8× mais lenta que o baseline de produção) | baixa | aberta — método |
| D-050-4 | `/sobre/` local: 1 erro de consola `404` nas três séries, não reproduzido numa visita isolada, URL não capturado; a linha tem 0 KB e 632–888 ms de LCP, incoerentes entre si | baixa | aberta |
| D-050-5 | D-044-2 (tamanho da página inicial com sessão, alvo 1 MiB) continua sem medição em produção; esta ronda mediu só local (961 KiB com o CSS não comprimido; ~473 KiB estimados com o CSS comprimido) | baixa | aberta |
| D-050-6 | O servidor local não comprime estáticos acima de 512 KiB (caminho `createReadStream` em `preview/server/files.mjs`), ao contrário do proxy de produção. Medição local que inclua `preview.css` fica inflada em ~412 KiB | baixa | aberta — ambiente de medição |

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
`test-home.json`, `vitals-serie-A.txt`, `vitals-serie-B.txt`, `vitals-fresco-saida.txt`,
`attrib-sem-rede.txt`, `attrib-sem-cpu.txt`, `attrib-sem-nada.txt`, `vitals-abort-saida.txt`,
`vitals-fresco.cjs`, `vitals-attrib.cjs`, `vitals-abort.cjs`, `top-recursos.cjs`, `headers.json`,
`conta.json`, `home-auth.html`, `sobre.html`, `prod-home.html`, `pv_zstd.bin`, `pv_gzip.bin`,
`pv_id.bin`.
