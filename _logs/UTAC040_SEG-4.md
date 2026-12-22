# UTAC 040 — SEG-4: validação (CI) — 2026-12-22

**PR:** [#76](https://github.com/etniassite-jpg/etnias.site/pull/76) · branch `utac040/higiene-ci` · head `012080a0`
**Run do `testes.yml`:** `51144315751` · **gate-baseline:** run `51144315658`

| check | resultado | tempo | job |
|---|---|---|---|
| lint | **pass** | 22 s | 157947906937 |
| build | **pass** | 10 s | 157947906832 |
| unit | **pass** | 1 m 37 s | 157947906315 |
| gate-baseline | **pass** | 9 s | 157947906209 |
| audit | **pass** | 12 s | 157947906869 |

- `unit`: `# tests 491 · # pass 476 · # fail 0 · # skipped 7 · # todo 8` (lido do log do job 157947906315).
- `mergeStateStatus: CLEAN` · `mergeable: MERGEABLE` em `012080a0`.

## O que o CI **não** provou

- **O passo `audit` do `deploy.yml` não correu num run real**: o `deploy.yml` só dispara em `push` na `main` ou `workflow_dispatch`, e o merge vai com `[skip actions]` (não há deploy neste UTAC). O que está provado: o mesmo comando passou no job `audit` do `testes.yml` (12 s, pass) e, localmente, sai 0 em `preview/` e 1 em `games/tupan/` (1 high). O primeiro run real do `deploy.yml` com este ficheiro é o próximo deploy.
- **`actionlint`**: não instalado nesta máquina; o YAML parseia (`yaml.safe_load`, 2 jobs em `deploy.yml`, 4 em `testes.yml`) e o `testes.yml` passou inteiro no GitHub.
- **Suíte local**: não correu em Windows (falhas de ambiente `EPERM` no `%TEMP%`); a prova é o `unit` do CI, 0 fail.

## Observações do PR

- PR criado pelo RamonBaretec (o token do `gh` da conta `etniassite-jpg` não tem o escopo `workflow` e o push de `.github/workflows/deploy.yml` foi recusado por isso: `refusing to allow an OAuth App to create or update workflow ... without workflow scope`). A conta `RamonBaretec` já tinha `repo` + `workflow`; não foi preciso mudar permissões.
- Branch criado de `origin/main` = `6d0b9aec` (ponta no momento do arranque; a `main` não avançou durante o UTAC — production medido em `6d0b9aec`).
