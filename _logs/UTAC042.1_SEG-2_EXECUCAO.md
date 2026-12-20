# UTAC 042.1 — SEG0 + SEG-2 (EXECUÇÃO): Frentes B e C, R18-5

Data: 2026-12-19, 19:40–20:40Z. Executor: Claude Code (Opus 5.5). Baseline: `main` 9b348c25, produção 3d344964.
Decisões do operador (R18-1..9): todas as recomendações do SEG-1 aprovadas; R18-7 resolvida pelo 042.2.3 (não esperar).

## SEG0 — conflitos encontrados ao executar (resolvidos pela intenção declarada do operador; nenhum muda escopo)
| ID | conflito | resolução |
|---|---|---|
| C-1 | «Commit(s) via PR com [skip actions]» × R18-2 «PR para o CI rodar o gate novo antes do merge». `[skip actions]` na cabeça do PR suprime os workflows `pull_request`; os 4 checks obrigatórios nunca reportariam. | Commits do PR **sem** `[skip actions]` (o CI correu); o squash para a `main` leva `[skip actions]` (não dispara o deploy por push); o deploy foi pedido por `workflow_dispatch`, como diz a Frente E. |
| C-2 | Frente C «o CI regenera e compara» × R18-9 «acorn/postcss não entram no CI». | O gate recalcula, em bash e sem dependências, os sha256 que o gerador grava na 1.ª linha de cada bundle (7 fontes + corpo). Deteta fonte alterada sem regenerar e bundle editado à mão (mutantes M1–M10, SEG-3). |
| C-3 | «aprovação do Ramon no environment». | O pedido de aprovação pela API com a conta RamonBaretec (precedente do 042.2.3) foi **recusado pelo sistema de permissões** do executor: a aprovação fica com o Ramon (UI ou confirmação explícita). |

## Frente B — o split (desenho a1)
| ficheiro | o quê |
|---|---|
| `scripts/gerar-entrar-bundle.mjs` (novo) | gera os bundles. JS: fecho por nome das declarações de topo do IIFE a partir de `bindWelcome` + 4 statements medidos (`offerInstall();`, *press binding*, `labelBottomBar();`, `initOpeningVideo`), ordem original, `bindWelcome();` inserido antes de `offerInstall();`. CSS: regras do `opy.css` e do `preview.css` (por esta ordem) cujos seletores só usam classes/ids do ramo `entrar` do `page.php`, das strings do JS recortado, do `i18n.js` e do `theme.js`; sem comentários; keyframes só se usados (nos dois ficheiros). **Falha fechado** (exit 2): statement de topo novo sem classificação (`STMT_ENTRAR`/`STMT_FORA`, 52 de fora), declaração de topo nova com efeito no valor inicial, IIFE com outra forma, `url()` relativa numa regra mantida. `--verificar` não escreve. |
| `scripts/gerar-entrar-bundle/package.json` + lock (novos) | acorn 8.16.0 + postcss 8.5.12 (nanoid 3.3.20, picocolors 1.1.1, source-map-js 1.3.0), só para o gerador (R18-9). |
| `preview/entrar.js`, `preview/entrar.css` (novos, gerados) | 31 680 B (zstd 11 299) e 54 159 B (zstd 12 699). 1.ª linha: sha256/16 de `preview.js`, `preview.css`, `opy.css`, `i18n.js`, `theme.js`, `page.php#entrar`, o gerador, e `corpo`. |
| `preview/page.php` | ramo `entrar`: `entrar.css` no lugar de `opy.css` + `preview.css`; `entrar.js` no lugar de `preview.js`. |
| `scripts/export-opy-preview.php` | copia `entrar.js`/`entrar.css`; `RuntimeException` se faltarem; regex `?v=[0-9.]+` → `[0-9A-Za-z.]+` (R18-3). |
| `scripts/vigia-producao.sh` (R18-8) | confere o script que o `/entrar/` referencia contra o blob do commit no ar: `entrar.js` se esse commit tem `preview/entrar.js` (404 → `preview.js`, layout antigo); com o split, também falha se o `/entrar/` ainda carregar o `preview.js`, e confere o `/assets/preview.js` pedido direto (nenhuma página pública o referencia). Só há Caddy à frente (sem CDN): pedido direto é o ficheiro servido. |

Não mudaram: `preview.js` (385 521 B, sha 2ec3837e…), `preview.css` (524 363 B), assets, servidor, Dockerfile, publicar.sh.

**Igual ao PoC validado no SEG-1:** o corpo do `entrar.js` é **byte a byte** o `entrar-estimado.js` do PoC (31 279 B). O CSS tem as 362 regras do PoC **+ 1** (`.opy-tools-menu a[href="/#criar"]`, que o PoC descartava ao ler o `#criar` do atributo como id; o gerador tira os `[…]` antes de ler classes/ids); os −19,7 KB vêm dos comentários (231 comentários, 17 373 B só no `preview.css`).

## Frente C — gate-baseline (R18-6)
`scripts/gate-baseline.sh`: os 6 limites antigos iguais, mais 8:
`entrar.js` ≤ 40 000 B · `entrar.css` ≤ 85 000 B · `entrar.js` com «Ver a abertura» ≥ 1 · `entrar.js` com `vid.autoplay=true` = 0 ·
ramo `entrar` do `page.php` com `/assets/preview.(js|css)` = 0 · com `entrar.js` e `entrar.css` ≥ 2 · sha que não batem = 0 (×2).
O ramo `entrar` recorta-se com as mesmas marcas do gerador (linha que começa por `if ($route === 'entrar') { ?>` até à 1.ª
linha seguinte com `<?php return; }`); bytes sem CR. `gate-baseline.yml`: só comentário e nome do passo (o job continua
`gate-baseline`, o nome do check obrigatório). `deploy.yml`/`testes.yml` não foram tocados.

## Git, PR, deploy
| passo | prova |
|---|---|
| commits `bc243002` (B) + `713d3f40` (C), branch `utac042.1/split-entrar` | `git log` |
| PR #14 — checks obrigatórios | gate-baseline ✔ (run 50535283409), lint ✔, build ✔, unit ✔ (run 50535283382) |
| `audit` ✘ | **pré-existente**: o último `testes.yml` da `main` também tem `audit failure` (`npm audit --omit=dev --audit-level=high`); fora do ruleset (UTAC 036.3) |
| squash → `main` **cdcb406e** `[skip actions]` | `git diff 713d3f40 cdcb406e` vazio (tree igual ao testado) |
| deploy `workflow_dispatch` run **50535599659** | job `ci` ✔ sobre cdcb406e; `deploy-production` **à espera da aprovação** do environment (C-3) |

## R18-5 — limpeza
`wt-prova` estava limpo; a única ligação era `tests\node_modules` (`<SYMLINK>` pendurado → `..\preview\node_modules`, que
não existia). Backup: `C:\Users\Moltbot\utac042\u0421\b\prova-imagem-5de96fed.bundle` (verificado). `del` da ligação →
0 reparse points → `git worktree remove --force` (só o ` D tests/node_modules`) → `git branch -D` →
`git push origin --delete utac042.2.2/prova-imagem` (`ls-remote` vazio). `preview/node_modules` do repo intacto (46 entradas).

## Efeito lateral declarado (R18-3)
Com o `?v=` sem sufixo, **todas** as páginas passam a pedir os assets por URLs novas (ex. `preview.js?v=079df35555v10` →
`?v=079df35555`): quem volta depois do deploy baixa cada asset **uma vez** (cache `immutable` de 1 ano noutra URL). Os bytes
dos ficheiros não mudam. Depois disso, o `/entrar/` e o `/` partilham as URLs de `theme.js`/`i18n.js`, e o `preview.css` do
feed passa a ter a mesma URL que o das páginas legais.
