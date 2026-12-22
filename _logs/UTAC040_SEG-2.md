# UTAC 040 — SEG-2: execução (2026-12-22)

Base `6d0b9aec` · branch `utac040/higiene-ci` · worktree `CODIGO/wt-utac040`

## Frente B — `audit` no `deploy.yml` e comentário do `testes.yml`

1. `.github/workflows/deploy.yml`:
   - comentário do job `ci` (l. 25–30) reescrito: o `audit` passou a correr aqui, com o mesmo comando do `testes.yml`, e fica dito que o ruleset ainda não o exige;
   - `name:` do job → `ci (lint + gate-baseline + build + unit + audit)`;
   - passo novo no fim do `ci`:
     ```yaml
     - name: audit (= testes.yml › audit)
       run: |
         (cd preview && npm audit --omit=dev --audit-level=high)
     ```
   Nada mais no ficheiro foi tocado: a guarda «Só a ponta da main», os segredos, a aprovação do environment e o `publicar.sh` ficam iguais.
2. `.github/workflows/testes.yml`: comentário do job `audit` (l. 37–40) reescrito com o medido — continua **fora** dos checks obrigatórios do ruleset 29784472 (required = lint, build, unit, gate-baseline), o PUT previsto no 036.3 não foi aplicado, e o `npm audit` de `preview/` está em 0 vulnerabilidades desde o override de `zod` 4.6.7.

## Frente C — audit de `public_html/nodejs` e `games/tupan`

**Declarado fora de escopo** (R18-2), com o medido: `public_html/nodejs` 49 vulnerabilidades (9 critical), `games/tupan` 1 high (`zod`), ambos com `package-lock.json`. Registado em `_logs/DIVIDA.md` › D-040-12. Não entram no CI: entrariam vermelhos e travariam todos os PRs.

## Frente D — `@vercel/blob` 3.x

**Não feito, declarado** (R18-1). `preview/package.json` não foi tocado. O PR dependabot #74 (`2.8.2 → 3.0.0`) está `MERGEABLE` com os 5 checks verdes e fica disponível para um UTAC de dependências; o motivo de segurança do 036.3 (zod embutido) já está neutralizado pelo `overrides.zod = 4.6.7` (audit 0). Registado em D-040-4. **Sem deploy.**

## Frente E — limpeza

| item | feito |
|---|---|
| `tests/node_modules` | `git rm --cached tests/node_modules` + `rm` do link no disco (o alvo `preview/node_modules` não foi tocado) + `tests/node_modules` no `.gitignore` (com comentário a explicar por que `node_modules/` não bastava) |
| dívida | consolidada em `_logs/DIVIDA.md` › «UTAC 040 — dívida consolidada» (D-040-1 … D-040-15), com origem, severidade e estado; **desvio declarado**: `_logs/DEBT.md` não foi criado porque o registo único do repo é o `DIVIDA.md` |
| logs do 042.3 | **não havia o que commitar** — inexistentes no repo, nos worktrees, no disco e em todos os branches (D-040-13) |
| branches `utac038.2/*` | **já não existem** no remoto (verificado por `gh api …/branches`) |
| temporários 036.3 | 295 diretorias apagadas em `C:\Users\Moltbot\AppData\Local\Temp` com os prefixos `fg-test-`, `etnias-pay-test-`, `etnias-e2e-5stores-`, `opy-shipping-multistore-`: **295/295 apagadas, 0 falhas, 260 750 784 B (248,7 MB) libertados, 0 sobras**. Script próprio com raiz e prefixos literais, guarda de raiz/prefixo e recusa de qualquer alvo com reparse point (a varredura prévia deu 0). |

Fora do escopo da limpeza e deixados como estavam (declarado): `%TEMP%\etnias-axe-*` (2) e `%TEMP%\opy-shipping-v2-*` (63) — prefixos não listados no spec. Como não toquei neles, não sei se têm junctions: se forem limpos depois, usar o mesmo método (reparse point primeiro).

## Ficheiros tocados

- `M .github/workflows/deploy.yml`
- `M .github/workflows/testes.yml`
- `M .gitignore`
- `D tests/node_modules` (saída do índice e do disco)
- `M _logs/DIVIDA.md`
- `A _logs/UTAC040.spec.yml`, `A _logs/UTAC040_SEG-1.md`, `A _logs/UTAC040_SEG-2.md`, `A _logs/UTAC040_SEG-3.md`
