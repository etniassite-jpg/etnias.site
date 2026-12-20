# UTAC042.7 — SEG-2 (Fase 1): execução do fix

- **Data:** 2026-12-20, 07:05Z–07:20Z.
- **Branch:** `utac042.7/stories`. Commit `a8272de0` sobre `dace9c84`.
- **PR:** #28.
- **Decisões do operador:** R18-1..7 e R18-2b, no SEG-1 §R18 e mais abaixo.

## Mudanças (4 ficheiros, `git add` um a um, sem `-A`)
| ficheiro | mudança | prova |
|---|---|---|
| `preview/preview.js:2455` | `paintUnread(chatHeaderLink,…)` → `paintUnread(chatHeaderLink(),…)` | `git diff`: 1 linha. LF passa de 393 594 para 393 596 B |
| `preview/entrar.js` / `.css` | muda só o cabeçalho: `preview/preview.js=8b28a68a…` → `4b5fd89b…`. O `corpo=` fica igual (`c2ecdc69…` / `99202247…`) | `node scripts/gerar-entrar-bundle.mjs`, depois `--verificar` = «igual» nos 2 |
| `tests/opy/utac0427-render-badge.mjs` | 3 testes novos com o `$`, o `chatHeaderLink`, o `paintUnread` e o argumento REAIS da chamada em `render()`, corridos em `vm` | ver abaixo |

## Prova por mutação (R18-5/7)
| estado do `preview.js` | teste novo (3) | teste antigo `uxfix` P2-8 (2) |
|---|---|---|
| fix (`chatHeaderLink()`) | **3/3 ok** | 2/2 ok |
| mutante: linha 2455 original | **0/3** (3 `not ok`, «root.querySelector is not a function») | **2/2 ok** ⇒ o teste antigo não via o defeito |
| reposto | 3/3 ok | — |

Comando: `node --test --test-reporter=tap tests/opy/utac0427-render-badge.mjs`. O mutante foi feito com `sed` na linha 2455. Para repor, usou-se `cp` da cópia guardada e confirmou-se com `git diff`.

## Lint, gate e tamanhos
- `node --check` passa em `preview/preview.js`, `preview/entrar.js` e no teste novo. O `preview/package.json` não tem `lint`, por isso o CI faz o mesmo `node --check`.
- `bash scripts/gate-baseline.sh` (HEAD `a8272de0`): **23/23 ok**.
  - `preview.js` 393 596 ≤ 400 000.
  - `preview.css` 528 625 ≤ 530 000.
  - `entrar.js` 32 648 ≤ 40 000.
  - `entrar.css` 54 208 ≤ 85 000.
  - 0 sha divergentes no bundle.

## Higiene
- Junctions criadas, a tirar antes de qualquer `worktree remove`:
  - `wt-utac042.7/preview/node_modules`;
  - `wt-utac042.7/scripts/gerar-entrar-bundle/node_modules`;
  - `wt-utac042.7-base/preview/node_modules`.
- O worktree `wt-utac042.7-base` (detached em `dace9c84`) existe só para o A/B da suíte.
- **A-6 (achado):** a suíte cria `data/payments.sqlite` e `data/shipping.sqlite` na raiz do repo. Aconteceu nos dois worktrees às 07:07Z. É resíduo de teste antigo, não foi commitado e é limpo no fecho.

## R18-2b (operador, 20/12, durante o SEG-2)
Autorizada a aprovação do `pending_deployment` do environment production **via API**, assim que o CI do deploy.yml passar. A R18-2 já incluía isto. Depois, verificar que `/api/health` devolve o SHA do merge e reportar. **Se algo falhar a meio** (CI vermelho, health diferente do esperado ou falha do smoke), **parar e avisar** antes de continuar.
