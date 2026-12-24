# UTAC 050 · SEG-1 · Baseline de Core Web Vitals (23/12/2026)

Produção medida: `998ce75e` (`origin/main`, `/api/health` devolve o mesmo commit).
Worktree: `CODIGO/wt-utac050`, ramo `utac050/baseline`, criado de `origin/main` depois de `git fetch`.
Este documento é só medição: nenhum ficheiro de código foi tocado nesta ronda.

## 0. Porque este UTAC é o 050 e não o 044

O pedido escrito diz «UTAC 044». O UTAC 044 **já está fechado** desde hoje de manhã: PR #118
(`42fc0c67`) e PR #119 (`6aca3e54`, fecho formal), com `_logs/UTAC044_*` na `main`. Reescrever um
UTAC fechado é o GATE 15. Este trabalho corre como **UTAC 050**, com o mesmo objeto do pedido
(medir Core Web Vitals) e o mesmo mapa de frentes.

## 1. Desvios entre o pedido e o que existe

| Pedido | Realidade medida | O que se fez |
|---|---|---|
| 3 páginas críticas públicas: `/`, `/guardiao/`, `/sobre/` | `/guardiao/` e `/sobre/` respondem **307** com `Location: /entrar/?next=...` a visitante | Em produção mediu-se o que é público: `/` (que serve o gate) e `/entrar/`. As outras duas só existem com sessão |
| Servidor Nginx (ou Apache) | App Node atrás de **Caddy** em Docker; `Caddyfile` em `/srv/etnias/deploy/Caddyfile`, fora do repositório | Headers de cache são os do app (`scripts/opy-preview-server.mjs`); não há ficheiro de servidor para editar por PR |
| «Métricas atuais: [A MEDIR]» | Nunca medidas com Lighthouse | Medidas agora: 5 corridas em produção, 4 no local autenticado |

Regra respeitada: **não se criou conta sintética em produção** (proibido no spec do 044).

## 2. Produção (público) — Lighthouse 13.9.1

Chrome headless do Lighthouse, emulação móvel por omissão (Slow 4G, CPU 4x, 412×823), e uma
corrida com `--preset=desktop`.

| Página | Modo | Perf | FCP | LCP | Speed Index | TBT | CLS | TTFB |
|---|---|---|---|---|---|---|---|---|
| `/` (visitante, recebe o gate) | móvel | **100** | 1,05 s | **1,05 s** | 2,26 s | 4 ms | **0** | 125 ms |
| `/entrar/` | móvel | **97** | 1,06 s | **1,06 s** | 3,95 s | 124 ms | **0** | 123 ms |
| `/` (visitante) | desktop | **98** | 0,30 s | **0,30 s** | 1,57 s | 0 ms | 0,057 | 135 ms |
| `/guardiao/` | — | 307 → `/entrar/` | — | — | — | — | — | — |
| `/sobre/` | — | 307 → `/entrar/` | — | — | — | — | — | — |

Notas de execução: a primeira corrida desktop e uma das móveis morreram com `NO_NAVSTART`
(runtime do Lighthouse, intermitente nesta máquina); as tabelas usam só as corridas que fecharam.

TTFB medido direto, com `curl` (3 amostras cada, `--compressed`):

| Rota | amostras (s) |
|---|---|
| `/` | 0,395 · 0,448 · 0,477 |
| `/entrar/` | 0,621 · 0,456 · 0,395 |

### Cache e compressão (medidos com `curl -D -`)

| Recurso | `Cache-Control` | Outros |
|---|---|---|
| HTML `/` e `/entrar/` | `no-cache` | ETag fraco |
| `/assets/components.css?v=...` | `public, max-age=31536000, immutable` | `Content-Encoding: zstd` |
| `/assets/ui.js` (sem `?v=`) | `public, max-age=3600` | zstd |
| `/assets/opy/etnias-logo.png` (sem `?v=`) | `public, max-age=3600` | `Vary: Accept` (WebP negociado) |
| `/sw.js` | `no-cache` | zstd |

## 3. Local autenticado — o que a produção esconde

Servidor local: `PORT=8150 OPY_SESSION_SECRET=... OPY_LOCAL_DATA_DIR=<tmp> node
scripts/opy-preview-server.mjs`, no worktree já compilado do UTAC 044 (`7abc8174`), com dados
sintéticos e uma conta sintética local (não em produção).

Duas medições:

**(a) Lighthouse 13.9.1 com cookie** (`--extra-headers=headers.json`, móvel):

| Página | Perf | FCP | LCP | TBT | CLS | TTFB |
|---|---|---|---|---|---|---|
| `/guardiao/` | 34 | 4,06 s | 7,96 s | 4 182 ms | 0 | 41 ms |
| `/` | não fechou | — | — | — | — | — |
| `/sobre/` | não fechou | — | — | — | — | — |

`/`, `/sobre/` e o desktop local falharam com `NO_NAVSTART` em repetição (8 tentativas). Só
`/guardiao/` fechou. Fica como pendência de método, não como resultado.

**(b) Harness de vitals** (cópia adaptada de `tests/opy/vitals.cjs`: Playwright, 390×844 DPR 3,
Slow 4G 150 ms/1,6 Mbps, CPU 4x, **cache desligada e contexto novo por página**, toque num
elemento de `main`):

| Tela | LCP | CLS | pior resposta ao toque | KB | pedidos | carga total | elemento LCP |
|---|---|---|---|---|---|---|---|
| `/` | **5 544 ms** | 0 | **648 ms** | 920 | 51 | 17,4 s | `<p>` |
| `/guardiao/` | **5 492 ms** | 0 | 40 ms | 951 | 60 | 11,4 s | `<p>` |
| `/sobre/` | 580 ms | 0 | 0 ms | 0* | 40 | 11,2 s | `<p>` |
| `/chat/` | **5 756 ms** | 0 | 152 ms | 915 | 43 | 10,1 s | `<p>` |

\* `/sobre/` deu 0 KB transferidos e 1 erro de consola `404`; o 404 **não** se reproduziu numa
segunda visita isolada e o URL não ficou capturado.

Leitura obrigatória dos números locais: o servidor local **não comprime** (a produção serve zstd)
e não tem CDN, portanto 920 KB aqui são bem menos em produção. Os valores absolutos são um teto
pessimista; servem para A/B e para ordenar prioridades, não para comparar com o campo.

## 4. O que já está dentro da meta e o que não está

| Critério do pedido | Alvo | Medido | Veredicto |
|---|---|---|---|
| LCP (produção, público) | < 2,5 s | 1,05 s em `/`; 1,06 s em `/entrar/`; 0,30 s desktop | **cumpre** |
| LCP (autenticado, local) | < 2,5 s | 5,5 s em `/`, `/guardiao/`, `/chat/` | **não cumpre** |
| CLS | < 0,1 | 0 em todas; 0,057 no desktop | **cumpre** |
| TTFB | < 800 ms | 123–125 ms (Lighthouse) e 0,40–0,62 s (`curl`) | **cumpre** |
| Cache de estáticos | 1 ano, imutável | `?v=` com `max-age=31536000, immutable`; HTML `no-cache` | **cumpre** |
| INP | < 200 ms | não medido em produção; 648 ms no `/` local; 40 ms no `/guardiao/` local | **não cumpre na home** |

Causa provável do LCP autenticado (não confirmada nesta ronda): o elemento LCP é sempre um `<p>`
de texto e não uma imagem — o atraso está em CSS/JS de bloqueio e na espera de `/api/community`
antes da primeira pintura. A home autenticada traz 5 folhas de estilo e 19 scripts (18 `defer` e
1 síncrono no `<head>`, o `theme.js`), num HTML de 53 714 B.

## 5. Pendências abertas por esta medição

| ID | Descrição | Severidade | Estado |
|---|---|---|---|
| D-050-1 | LCP autenticado ~5,5 s no local (Slow 4G, CPU 4x, cache fria) em `/`, `/guardiao/` e `/chat/`, contra 2,5 s de meta. Elemento LCP é `<p>`. Medir em campo exige RUM (já existe `/assets/rum.js`) ou sessão autorizada; não com conta sintética em produção | alta | aberta — pede frente própria |
| D-050-2 | Pior resposta ao toque na home autenticada 648 ms (local); `/guardiao/` 40 ms. D-044-1 (controlos do mapa, 344 ms) segue aberta | média | aberta |
| D-050-3 | Lighthouse não fecha `/`, `/sobre/` nem o desktop em local autenticado (`NO_NAVSTART`, 8 tentativas); só `/guardiao/` fechou | baixa | aberta — método |
| D-050-4 | Um `404` de consola em `/sobre/` numa medição; não reproduzido, URL não capturado | baixa | aberta |
| D-050-5 | D-044-2 (tamanho da página inicial com sessão, alvo 1 MiB) continua sem medição em produção; esta ronda mediu só local | baixa | aberta |

## 6. Como repetir

```bash
# Produção
lighthouse https://etnias.site/ --output=json --output-path=home.json --only-categories=performance
lighthouse https://etnias.site/entrar/ --output=json --output-path=entrar.json --only-categories=performance
lighthouse https://etnias.site/ --preset=desktop --output=json --output-path=home-desktop.json --only-categories=performance

# Local autenticado
PORT=8150 OPY_SESSION_SECRET=utac050-local-synthetic-secret-0123456789 \
  OPY_LOCAL_DATA_DIR=<dir> node scripts/opy-preview-server.mjs
# harness de vitals com contexto novo por página (script temporário desta ronda)
PLAYWRIGHT_MODULE=<playwright> OPY_REPO=<repo> OPY_PREVIEW_URL=http://127.0.0.1:8150 node vitals-fresco.cjs
```

Artefactos brutos desta ronda (temporários, fora do repositório): `C:\Users\Moltbot\utac050\`
(`base-home-mobile.json`, `base-entrar-mobile.json`, `base-home-desktop.json`,
`local-guardiao.json`, `local-home.json`, `local-sobre.json`, `local-desktop-home.json`).
