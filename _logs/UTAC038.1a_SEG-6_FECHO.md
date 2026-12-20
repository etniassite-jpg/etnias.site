# UTAC 038.1a — SEG-6 (FECHO) — 2026-12-20

## Estado: **FECHADO** — merge do `release/2026-11-30` na main, deploy verde, `/api/health` confirmado

Cadeia final: `feat/utac038.1-release` `df872d79` → merge do PR #24 = **`aec83a62`** (main) →
deploy run `50579296214` **success** → `https://etnias.site/api/health` = `{"ok":true,"commit":"aec83a62"}`.

## Frentes

| frente | resultado | prova |
|---|---|---|
| **A** diagnóstico do `unit` | causa: fuga do servidor filho no F5 de `ronda3.mjs` (asserção a falhar antes do `t.after`); NÃO era OOM nem paralelismo | `_logs/UTAC038.1a_SEG-1_FRENTE-A_DIAGNOSTICO-UNIT.md`; `chat-perf` isolado 2/2, 64 ms, pico RSS 70,6 MB |
| **B** F5 | decisão do operador **opção A**: teste adaptado ao portão §17 da main, `t.after` movido para antes das asserções | `_logs/UTAC038.1a_SEG-1_FRENTE-B_F5_DECISAO.md`; ronda3 **8/8** |
| **C** 10 falhas reais | 8 corrigidas (conflito de merge ou adaptação de fixture) + 2 `test.todo` justificados (eventos de membro, módulo não mergeado) | `_logs/UTAC038.1a_SEG-2_FALHAS_REAIS.md`; homologação 11+1 todo, mega-utac4 4+1 todo, uxfix 24/24 |
| **D** CI | `timeout-minutes: 20` no job `unit` (sem `continue-on-error`); CI do PR verde | run `50579090354`: unit **success**, lint **success**, build **success**, audit failure (pré-existente 036.3) |
| **E** merge + deploy + fecho | PR #24 MERGED (`--merge --delete-branch`, sem `--admin`); `pending_deployment` do environment `production` aprovado via API; deploy success | `/api/health` = `aec83a62` |

## Commits desta sessão

| sha | o que |
|---|---|
| `96726f20` | fix do `unit` (fuga do F5), F5 opção A, F4b (`conexaoMedia` com `hidden`), busca do chat filtra conta em exclusão, `paintUnread` + canais `opy-support` repostos em `preview.js`, teardown do arnês, fixtures de homologação/mega-utac4, `test.todo` justificados, `timeout-minutes` no job `unit` |
| `82823498` | merge de `origin/main` `f93e6bd2` (PRs #25/#26): conflitos de `preview/page.php` e `scripts/export-opy-preview.php` resolvidos semanticamente (base o `<head>` da main + meta `opy-support`, `tokens.css`, `components.css`, `ui.js` do release; união das listas do export = 54 ficheiros); `preview/entrar.{js,css}` regenerados por último |
| `df872d79` | `tests/opy/stickers.mjs`: scan ignora `node_modules`/`dist` e tolera link pendente (ENOENT que derrubou o 1.º CI, run `50578677193`) |
| `aec83a62` | merge do PR #24 na main (merge commit gerado pelo GitHub) |

## Decisões R18

1. **R18 #1** (diagnóstico do unit): cumprido — medido antes (ronda3 isolado, `--test-name-pattern=F5`, RSS do
   `chat-perf`), fix mínimo no teste + `timeout-minutes: 20` no workflow. Sem `continue-on-error`.
2. **R18 #2** (F5): perguntado no SEG-1 com os dois lados e recomendação; operador decidiu **A** (20/12, 02:47 UTC).
3. **R18 #3** (10 falhas): classificadas (`release-test-adaptation` / `merge-conflict`) e fechadas; o que ficou
   em `test.todo` tem razão escrita no nome e ligação a `_logs/DIVIDA.md`.
4. **R18 #4** (CI): commit real sem `[skip actions]`; o 1.º push não disparou run porque o PR estava em conflito
   com a main (sem merge ref) — resolvido com o merge de `origin/main`.
5. **R18 #5** (merge): `gh pr merge 24 --merge --delete-branch`, **sem** `--admin`; required verdes.
6. **R18 #6** (deploy): `pending_deployment` aprovado via API (environment `production`, deploy `8698744957`);
   `/api/health` confirmado.
7. **R18 #7** (Karuan): ver pendências abaixo.

## Suíte (medidas)

- Runner conjunto local, `node --test tests/opy/*.mjs` (pós-merge f93e6bd2): **333 testes · 318 pass · 6 fail ·
  8 todo · 1 skip · 137 s**. Os 6 `fail` são ambiente local, não lógica: 4 `EPERM` de `rmSync` em temporários
  Windows (`fotogravos`, `payments-v2`, `multistore-full-e2e`, `shipping-multistore`) e 2 flokes de contenção
  (`market-v2` «§4…Pixels», `video-pipeline` «worker: undefined») — **todos passam isolados** (market-v2 5/5,
  video-pipeline 4/4).
- CI (`ubuntu-latest`, run `50579090354`, head `df872d79`): `unit` **success** — **333 testes · 318 pass · 0 fail ·
  7 skipped · 8 todo** (1m25s). O run anterior (`50578677193`, head `82823498`) tinha `unit` com 2 falhas
  (`stickers.mjs`: `ENOENT stat preview/node_modules/node_modules`), corrigidas em `df872d79`.
- `bash scripts/gate-baseline.sh`: **23/23**.

## Pendências declaradas

- **Eventos de membro** (release) não portados para o OPY Eventos unificado da main — `_logs/DIVIDA.md`;
  os 2 `test.todo` de `homologacao.mjs` e `mega-utac4.mjs` apontam para lá.
- `audit` do `testes.yml` continua vermelho (036.3, 5 vulnerabilidades de dependências) — fora dos checks
  obrigatórios; UTAC próprio.
- Flokes de tempo do runner local com 8 ficheiros em paralelo em 8 núcleos/6 GB (registado em
  `_logs/UTAC038.1a_SEG-1_FRENTE-A_DIAGNOSTICO-UNIT.md`): se voltar a aparecer no CI, repetir com
  `--test-concurrency=2` — não é regressão.
- `_logs/UTAC038.1a_baseline-pos-merge-main.txt`, `_logs/UTAC038.1a_suite-pos-merge.txt` e os ficheiros de
  arranque da sessão 1 foram **movidos** para `etnias-site-review-v2/_scratch-utac038.1a/` (não entram no repo).
- **Karuan** (fora do UTAC): `OPY_ADMIN_IDS` no `.env` da VPS + remover `OPY_ADMIN_USERNAMES` (AUD-04);
  2FA em `etniassite-jpg` (prazo 25/12/2026); rotação das 3 chaves (MySQL, SIFBA, Google/YT).
