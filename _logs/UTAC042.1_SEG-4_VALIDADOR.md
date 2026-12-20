# UTAC 042.1 — SEG-4 (VALIDADOR ADVERSARIAL, 5.ª RONDA) e o que foi feito com o veredicto

Validador: subagente separado, read-only, contexto próprio, instruído a refutar. Alvo: `cdcb406e` (squash do PR #14,
tree = `713d3f40`), base `9b348c25`. Trabalho em `C:/Users/Moltbot/utac042/validador0421/` (clones próprios, sem
worktree nem junctions). Relatório: `C:/Users/Moltbot/utac042/validador0421/RELATORIO_R5.md`.

## Veredicto da 5.ª ronda: **APROVADO COM RESSALVAS**

As alegações funcionais, de bytes e de LCP reproduzem-se, incluindo em produção; nenhuma regressão funcional ou visual
(ataque 12: 0 diferenças em 13/13 estados; ataque 16 é o único vermelho). A ressalva principal é a vigia.

### Tabela resumida (25 ataques; detalhe no relatório)
| # | ataque | resultado |
|---|---|---|
| 1 | `npm ci --prefix scripts/gerar-entrar-bundle && node scripts/gerar-entrar-bundle.mjs --verificar` | `igual` ×2, exit 0 |
| 2 | `GATE_REF=HEAD bash scripts/gate-baseline.sh` em cdcb406e | 14/14 ok (6 antigos + 8 novos) |
| 3–8 | mutantes M1–M6 (comentário sem regenerar, corpo editado à mão, page.php fora/dentro do ramo, opy.css, entrar.css apagado) | M1–M2/M4–M6 exit 1; **M3 exit 0** (sem falso vermelho) |
| 9 | CRLF forçado em 6 ficheiros (+484 B no entrar.js) | `--verificar` igual; gate exit 0 (lê blobs) |
| 10 | dist 9b348c25 × cdcb406e (`diff -rq` + normalização `?v=`) | só muda `entrar/index.html` + os 2 ficheiros novos; preview.js/.css byte-iguais |
| 11 | R18-3 (regex do `?v=`) | base: 2 URLs para o mesmo ficheiro; cdcb406e: 0 sufixos colados |
| 12 | A/B de DOM + estilo computado (32 props + ::before/::after + rect), 13 estados | **0 diferenças em 13/13**, 0 erros de JS novos |
| 13 | efeitos colaterais (pedidos, SW, storage, cookies, globals) | mesmos pedidos, `/sw.js` nos dois; faltam 5 globals só usados por código que o /entrar/ não carrega |
| 14 | on-tap | antes: 0 `<video>` e CTA; depois: 1 vídeo, `autoplay=false` |
| 15 | bytes/LCP A/B intercalado, Slow 4G | base 303,8 KiB / LCP 2 548 ms → **96,7 KiB** / LCP **1 414 ms** (−44 %) |
| 16 | **vigia com `entrar.css` servido com `body{display:none}`** | ⚠️ **ALINHADO** (falso) — ver A1 |
| 17 | vigia com `entrar.js` alterado (controlo positivo) | DIVERGENTE |
| 18 | patch 01 da vigia, nos dois sentidos | CSS alterado → DIVERGENTE; produção → ALINHADO |
| 19–21 | produção: health, HTML, 7 assets × blobs, vigia | health `cdcb406e`; assets IGUAIS; vigia ALINHADO |
| 22 | WebP negociado | icons/blogs, chat-nav, chat.png, etnias-logo = webp; icon-192 e apple-touch-icon = PNG |
| 23 | estilo produção (entrar.css × preview.css+opy.css por cima) | 0 diferenças em 249 elementos |
| 24 | Slow 4G em produção | 89,1–103,5 KiB, 12 pedidos, LCP 1 136–1 644 ms; LCP = H1 |
| 25 | deploy e CI | deploy e vigia success; testes só `audit` failure (pré-existente) |

## Achados e destino
| ID | gravidade | achado | destino |
|---|---|---|---|
| **A1** | GRAVE | a vigia não confere CSS: `entrar.css` trocado (ex. `body{display:none}`) → tela de login em branco com `VEREDITO=ALINHADO`. O `preview.css` nunca foi conferido. | **FECHADO** no 042.2.4 (patch `01-vigia-confere-css.patch`, PR #16, squash `e480f9ad`) |
| **A2** | baixo | postcss 8.5.12 fixo no gerador tem 1 advisory high (GHSA-fxqj-rqcc-2cmp, path traversal pelo `sourceMappingURL`); ferramenta só local, fora do Docker/CI | **FECHADO** no 042.2.4 (patch `02-gerador-postcss-8.5.35.patch`, mesmo PR) |
| A3 | info | o gate não vê o lock do gerador (M7): mudar versão de acorn/postcss não força regenerar; `--verificar` apanha se o output mudar | pendência declarada |
| A4 | info | fricção esperada: qualquer mudança em preview.js/.css, opy.css, i18n.js, theme.js obriga a regenerar e commitar os bundles | por desenho |
| A5 | info | CI `testes` vermelho no job `audit` por dependências da raiz (`@vercel/*`, `zod`, `cross-spawn`); igual à base, não é check obrigatório | pendência fora de escopo (UTAC 036.3) |
| A6 | info | WebP opcional (R18-4) não feito: `icon-192.png` e `apple-touch-icon.png` seguem PNG (13,3 KiB no /entrar/) | pendência declarada (alvo de 120 KiB já cumprido) |
| A7 | info | Caddy comprime zstd (12 794 B) e não gzip (11 937 B) no entrar.css; PNG negociado sai sem `Vary: Accept` | anterior, fora de escopo |
| A8 | info | SEG-2/SEG-3 untracked; SEG-4/5 inexistentes | **FECHADO** no SEG-5 (este commit) |
| A9 | info | feed de 538,1 KiB em produção não medido (exige conta e POST) | pendência declarada |

## Prova do fecho de A1 (042.2.4, medidas do executor)
Servidor estático mínimo (`utac042/exec04224/vigia/srv.mjs`) com `/api/health` fixo em `cdcb406e`, o HTML real do
`/entrar/` de produção e os 4 assets servidos a partir dos blobs LF de `cdcb406e`; `entrar.css` com
`\nbody{display:none}\n` acrescentado no braço «bad». `GH_TOKEN` só para a API de contents do GitHub.

| braço | script | resultado |
|---|---|---|
| CSS alterado (`bad`, porta 8392) | vigia **antiga** (`cdcb406e`) | `VEREDITO=ALINHADO` rc 0 ← o bug A1 |
| CSS alterado (`bad`, porta 8392) | vigia **com o patch** | `PROBLEMA=o entrar.css servido (54179 B) não é o de cdcb406e (54159 B)` · `VEREDITO=DIVERGENTE` rc 1 |
| CSS correto (porta 8393) | vigia com o patch | `VEREDITO=ALINHADO` rc 0 (entrar.js, preview.js, entrar.css, preview.css = blobs) |
| produção `https://etnias.site` | vigia com o patch | `ALINHADO` rc 0; entrar.css 54159 B `07250ab8…`, preview.css 524363 B `9c63c44f…` = blobs |

## Prova do fecho de A2
`npm ci --prefix scripts/gerar-entrar-bundle` → `found 0 vulnerabilities`; `npm audit` → `found 0 vulnerabilities`;
`node scripts/gerar-entrar-bundle.mjs --verificar` → `igual preview/entrar.js`, `igual preview/entrar.css`;
`GATE_REF=HEAD bash scripts/gate-baseline.sh` → 14/14 ok, exit 0.
