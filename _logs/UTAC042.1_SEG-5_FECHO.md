# UTAC 042.1 — SEG-5 (FECHO): bundle e code-splitting do `/entrar/`

Executores: Claude Code (Opus 5.5, SEG-1..3, Frentes B/C) e Hermes Agent (042.2.4, Frente A: A1+A2, SEG-4/5, logs).
Validador adversarial separado, read-only: 5.ª ronda (`UTAC042.1_SEG-4_VALIDADOR.md`) + 6.ª ronda no 042.2.4.
Commits: PR #14 → `cdcb406e` (código, produção); PR #16 → `e480f9ad` (A1+A2); este commit (logs, `[skip actions]`).

## Veredito: **FECHADO COM RESSALVAS DECLARADAS**

O `/entrar/` passou a carregar um bundle de entrada gerado (`preview/entrar.js` + `preview/entrar.css`) em vez do
`preview.js`/`preview.css` inteiros, sem tocar no `preview.js`/`.css` (o feed e as outras rotas ficam iguais por
construção). Em produção: 316,6 KiB → 89,1–103,5 KiB, LCP 1 136–1 644 ms em Slow 4G. As duas ressalvas do validador
(A1 vigia sem CSS, A2 postcss) foram fechadas no 042.2.4 pelo PR #16.

## Checklist do enunciado
| item | estado | prova |
|---|---|---|
| SEG-1 (medição, opções de desenho, R18-1..9) | ✔ | `UTAC042.1_SEG-1_MEDICAO.md`; `UTAC042.1.spec.yml` |
| Gerador determinístico e fail-closed | ✔ | `scripts/gerar-entrar-bundle.mjs` + `scripts/gerar-entrar-bundle/` (acorn 8.16.0, postcss 8.5.35); `--verificar` = igual ×2; mutantes M1–M10 (SEG-3 §4) |
| Bundles versionados | ✔ | `preview/entrar.js` 31 680 B (zstd 11 299), `preview/entrar.css` 54 159 B (zstd 12 699), 1.ª linha com sha256/16 das 7 fontes + corpo |
| `page.php` (ramo entrar) e export | ✔ | `entrar.css` no lugar de `opy.css`+`preview.css`; `entrar.js` no lugar de `preview.js`; regex `?v=` corrigida (R18-3) |
| Gate-baseline com os 8 limites novos | ✔ | `scripts/gate-baseline.sh` 14/14 ok (6 antigos + 8 novos), exit 0 |
| Vigia (R18-8) | ✔ | `scripts/vigia-producao.sh`: run `50536796495` **ALINHADO** em `cdcb406e` |
| PR verde e mergeado | ✔ | PR #14: gate-baseline, lint, build, unit ✔ (`audit` ✘ pré-existente, A5) |
| Produção com o split | ✔ | `/api/health` `{"ok":true,"commit":"cdcb406e"}`; HTML do `/entrar/` = dist local; 7 assets byte-iguais aos blobs |
| Validador adversarial (5.ª ronda) | ✔ APROVADO COM RESSALVAS | `UTAC042.1_SEG-4_VALIDADOR.md` |
| **A1 (grave) fechado** | ✔ | PR #16 `e480f9ad`: vigia confere `entrar.css?v=` e `/assets/preview.css`; CSS com `body{display:none}` → DIVERGENTE; correto → ALINHADO; produção → ALINHADO |
| **A2 (baixo) fechado** | ✔ | postcss 8.5.35; `npm audit` 0; `--verificar` igual; bundle idêntico |
| SEG-4 e SEG-5 versionados | ✔ | este commit |
| 042.1 FECHADO | ✔ com ressalvas | abaixo |

## Números antes × depois
| medida | antes (`9b348c25` / produção 3d344964) | depois (`cdcb406e` em produção) |
|---|---|---|
| `/entrar/` bytes (Slow 4G, produção) | 316,6 KiB (local A/B 303,8) | **89,1–103,5 KiB** (validador R5: 89,1–103,5; executor: 96,7 local) |
| pedidos | 13–14 | 12–13 |
| LCP Slow 4G, produção | 2 820–4 124 ms (deriva) · 3 544 ms (042) | **1 136–1 644 ms** (R5) · 1 572–1 896 ms (executor) |
| LCP local A/B intercalado | 2 236–2 396 ms (mediana) | 1 260–1 414 ms (mediana) |
| `preview.js` servido em `/entrar/` | 385 521 B (zstd ~120 KB) | não carrega; `entrar.js` 31 680 B (zstd 11 299) |
| `preview.css` servido em `/entrar/` | 524 363 B (zstd ~112 KB) | não carrega; `entrar.css` 54 159 B (zstd 12 699) |
| DOM/estilo do `/entrar/` | — | 0 diferenças em 13/13 estados (R5 ataque 12) e 0 em 249 elementos em produção (ataque 23) |
| on-tap / WebP / feed | — | on-tap intacto (0 `<video>` antes do toque, CTA presente); WebP ativo; preview.js/.css byte-iguais (feed igual por construção) |

## Pendências declaradas (não fechadas neste UTAC)
| ID | pendência |
|---|---|
| A3 | o gate não vê o lock do gerador (M7): mudar versão de acorn/postcss não força regenerar; `--verificar` apanha se o output mudar |
| A4 | fricção por desenho: mudança em preview.js/.css, opy.css, i18n.js ou theme.js obriga a regenerar e commitar os bundles |
| A5 | CI `testes` › `audit` vermelho por dependências da raiz (`@vercel/*`, `zod`, `cross-spawn`); igual à base, não é check obrigatório (UTAC 036.3) |
| A6 | WebP de `icon-192.png` e `apple-touch-icon.png` não feito; seguem PNG (13,3 KiB no `/entrar/`) |
| A7 | Caddy comprime zstd (12 794 B) e não gzip (11 937 B) no entrar.css; PNG negociado sai sem `Vary: Accept` |
| A9 | feed de 538,1 KiB **não medido em produção** (exige conta e POST); localmente idêntico (1 638 elementos, 0 diferenças) |
| V-2 | assets referenciados de dentro do JS usam `?v=` manual (`cocar-verificado.png?v=20261216v1`, mp4 `?v=20261201a`), com cache `immutable` de 1 ano |
| R18-4 (fase 2) | página dedicada de login ≤ 50 KiB e restantes alavancas (fontes 34,6 KiB, ícones) |
| P-TTFB | o LCP < 2 500 ms depende do TTFB de produção (429–1 652 ms); fora do escopo (P-rede do 042.2.2) |

## O que ficou no repo (main)
- `preview/entrar.js`, `preview/entrar.css` (gerados), `scripts/gerar-entrar-bundle.mjs`,
  `scripts/gerar-entrar-bundle/{package.json,package-lock.json}`.
- `preview/page.php` (ramo entrar), `scripts/export-opy-preview.php` (copia os bundles + regex `?v=`),
  `scripts/gate-baseline.sh` (8 limites novos), `scripts/vigia-producao.sh` (bundle + CSS), `.github/workflows/gate-baseline.yml` (comentário).
- `_logs/UTAC042.1.spec.yml`, `_SEG-1_MEDICAO.md`, `_SEG-2_EXECUCAO.md`, `_SEG-3_VALIDACAO.md`,
  `_SEG-4_VALIDADOR.md`, `_SEG-5_FECHO.md` (este commit, `[skip actions]`).
- Untracked, de outro UTAC: `_logs/UTAC042.3_SEG-1.md`, `_logs/UTAC042.3_SEG-4.md` — **não commitados**.
