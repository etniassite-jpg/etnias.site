# UTAC 042.1 — SEG-5 ADENDA: atribuição do A1+A2 (correção do registo)

Data: 2026-12-19, ~21:35Z. Executor: Claude Code (Opus 5.5), sessão `u0421f` (a **Sessão A**). Pedida pelo operador, que também
decidiu não reescrever o SEG-4/SEG-5 (GATE 15) e corrigir a atribuição só por esta adenda.

## 1. O que esta adenda corrige
O `_SEG-4_VALIDADOR.md` (tabela «Achados e destino») e o `_SEG-5_FECHO.md` (cabeçalho, veredito e checklist), commitados em
`8eebf5d8`, atribuem o fecho de A1+A2 ao **PR #16 / `e480f9ad`** e não mencionam o PR #15.
O registo correto é este:

| | PR | commit na `main` | sessão | o que fez |
|---|---|---|---|---|
| **código A1+A2** | **#15** `utac042.1/fecho-a1-a2` | **`0c8633b6`** | **A**: Claude Code, clone `utac042/u0421f` | **foi este que mudou a `main`.** Muda `scripts/vigia-producao.sh` (+6), `scripts/gerar-entrar-bundle/package.json` e `package-lock.json`, com os patches 01 e 02 do validador R5 sem alterações. |
| duplicado | #16 `utac042.2.4/fecho` | `e480f9ad` | **B**: Hermes, UTAC 042.2.4 | **squash vazio**: `git diff 0c8633b6 e480f9ad` é vazio e `git show --stat e480f9ad` não lista ficheiros. Os mesmos 3 ficheiros já estavam na `main` desde `0c8633b6`. |

Onde o SEG-4/SEG-5 diz «PR #16 / `e480f9ad`», deve ler-se: **PR #15 / `0c8633b6`** (o código) mais **PR #16 / `e480f9ad`** (um duplicado vazio).
O resto do SEG-4/SEG-5 mantém-se: veredito do R5, achados A3–A9, números antes × depois e pendências.

## 2. Cronologia (UTC, `gh api` e `git log`)
| hora | o quê |
|---|---|
| 21:17:15 | Sessão A abre o PR #15 (`1f1a2c71` A1 + `415130dd` A2). |
| 21:17 | CI do #15: gate-baseline ✔ (50540832659), lint/build/unit ✔ (50540832645); `audit` ✘, o mesmo da `main` (zod/@vercel da raiz). |
| **21:19:38** | **#15 squash → `main` `0c8633b6` `[skip actions]`**, com `--match-head-commit 415130dd` e `git diff 415130dd 0c8633b6` vazio. |
| 21:19:50 | Sessão B abre o PR #16 (`9171117c`, os mesmos 3 ficheiros), a partir de `cdcb406e`. |
| 21:20:26 | Sessão A: vigia `workflow_dispatch`, run **50541149677**, sobre `0c8633b6`. `entrar.js`, `preview.js`, `entrar.css` e `preview.css` são iguais ao blob de `cdcb406e`: **ALINHADO**. |
| 21:22:01 | #16 squash → `main` `e480f9ad` `[skip actions]`, sem alterações. |
| 21:22:27 | Sessão B escreve o seu `_SEG-4_VALIDADOR.md` por cima do da Sessão A, ainda untracked. |
| 21:23:39 | Sessão B commita os logs do 042.1 (`8eebf5d8`). |

Runs por commit: `0c8633b6` → 1 (só a vigia acima), `e480f9ad` → 0, `8eebf5d8` → 0. Não houve deploy: o `/api/health` continua
`{"ok":true,"commit":"cdcb406e"}`.

## 3. Provas da Sessão A (fora do repo, em `C:\Users\Moltbot\utac042\u0421f\out\`)
`PROVAS-sessao-u0421f.md` (resumo), `testar-vigia.saida.txt`, `vigia-nova-producao.txt`, `sha-*.txt`, `pr15-checks.txt`.

- **A1.** A vigia antiga (`cdcb406e`) e a nova correram sobre 5 casos, cada um num servidor estático fresco com `health=cdcb406e`:

  | caso | vigia antiga | vigia nova |
  |---|---|---|
  | `entrar.css` + `body{display:none}` | **ALINHADO** | DIVERGENTE |
  | `preview.css` + `body{display:none}` | **ALINHADO** | DIVERGENTE |
  | `/entrar/` sem o `<link>` do `entrar.css` | **ALINHADO** | DIVERGENTE |
  | dist correto | ALINHADO | ALINHADO |
  | `entrar.js` alterado (controlo positivo) | DIVERGENTE | DIVERGENTE |

  Contra a produção, só com GET, a vigia nova dá ALINHADO.
- **A2.** `npm audit`: 1 high com 8.5.12, 0 com 8.5.35. `--verificar` dá igual ×2. Os bundles regenerados têm sha256 iguais aos blobs de `cdcb406e`. Gate local: 14/14.
- As provas da Sessão B, no SEG-4 commitado (3 braços + produção), batem com estas. Não há contradição de resultado, só de atribuição.

## 4. Causa da colisão
Segundo o operador, foi a instrução: o enunciado do UTAC 042.2.4 embutia o fecho do 042.1, e o fecho do 042.1 foi pedido também
como UTAC próprio. As duas sessões correram em paralelo na mesma árvore
(`C:\Users\Moltbot\etnias-site-review-v2\etnias.site`), e nenhuma sabia da outra.
- A Sessão B mudou o checkout da árvore partilhada para `utac042.2.4/fecho`.
- A Sessão A trabalhava num clone LF próprio. Por isso o código não colidiu, mas o `_logs/` da árvore partilhada sim.

**Lição:** antes de cada passo para fora (push, PR, merge, escrever ou commitar logs), conferir o estado da árvore partilhada:
`git branch --show-current`, `git reflog -3`, `git status --short` e `gh pr list --state all`. Se outra sessão estiver a trabalhar
no mesmo UTAC, parar e perguntar ao operador.

## 5. O que fica como está (decisão do operador)
- O `_SEG-4_VALIDADOR.md` e o `_SEG-5_FECHO.md` de `8eebf5d8` **não são reescritos** (GATE 15). Esta adenda é a correção.
- O `e480f9ad` fica no histórico da `main`: o ruleset tem `non_fast_forward`, e um commit vazio não altera nenhum ficheiro.
- Depois desta adenda, por decisão do operador, apagam-se os 3 branches mergeados, locais e remotos: `utac042.1/split-entrar`
  (`713d3f40`), `utac042.1/fecho-a1-a2` (`415130dd`) e `utac042.2.4/fecho` (`9171117c`). O backup, verificado antes, está em
  `C:\Users\Moltbot\utac042\u0421f\b\branches-042.1-merged.bundle` (sha256 `d248801c…`, com as 3 pontas e a história completa).

## 6. Estado do 042.1: **FECHADO FORMALMENTE**
O código está em produção desde `cdcb406e` (PR #14), as ressalvas A1+A2 entraram em `0c8633b6` (PR #15), os logs estão
versionados (`8eebf5d8`) e esta adenda corrige a atribuição. Os logs do 042.3 continuam untracked.

**Pendências declaradas (não bloqueiam):**
- **A3:** o gate não vê o lock do gerador.
- **A5:** o `audit` da raiz falha (zod e `@vercel/*`).
- **A6:** os ícones WebP não foram feitos; o `apple-touch-icon` continua PNG (13,3 KiB).
- **A7:** o Caddy serve zstd; o PNG negociado sai sem `Vary: Accept`.
- **A9:** o feed de 538,1 KiB não foi medido em produção.
- **V-2:** o `?v=` dentro do JS é manual.
- Falta o `_logs/DEBT.md` (HI-1).
- O symlink `tests/node_modules` está versionado (HI-2).
