# UTAC 040 — SEG-3: validação local e prova de mutação (2026-12-22)

## 1. Validação local (o que correu de facto, nesta máquina)

| verificação | comando | resultado |
|---|---|---|
| sintaxe JS/MJS/CJS (igual ao job `lint`) | `find preview scripts tests -type f \( -name '*.mjs' -o -name '*.js' -o -name '*.cjs' \) ! -path '*/node_modules/*' ! -path '*/dist/*' ! -path '*/vendor/*' -print0 \| xargs -0 -n1 node --check` | **LINT OK** (exit 0) |
| limites de regressão | `bash scripts/gate-baseline.sh` | **«gate-baseline: tudo dentro dos limites.»** (exit 0) |
| YAML dos dois workflows | `python -c "import yaml; yaml.safe_load(...)"` | `deploy.yml` 2 jobs · `testes.yml` 4 jobs — parse OK |
| `.gitignore` apanha o link | `git check-ignore -v tests/node_modules` | `.gitignore:25:tests/node_modules` (exit 0) |
| symlink fora do índice | `git ls-files -s tests/node_modules` | **vazio** (era `120000 …`) |
| link fora do disco | `ls -la tests/` | só `opy/` |
| `actionlint` | `which actionlint` | **não instalado** — não medido; o YAML válido + o CI são a prova |

**Não correu localmente (declarado):** a suíte `node --test tests/opy/*.mjs` (precisa de `npm ci` em `preview/` e do build PHP; em Windows dá falhas de ambiente `EPERM/EBUSY` no `%TEMP%` que não dizem nada sobre este diff — e este diff não toca em `preview/`, `scripts/` nem `tests/opy/`). A prova da suíte é o job `unit` do CI neste PR.

## 2. Prova de que o passo novo morde (GATE 7)

O comando do passo novo é `(cd preview && npm audit --omit=dev --audit-level=high)`.

| diretório | comando idêntico ao do workflow | exit |
|---|---|---|
| `preview/` (o que o passo mede) | `npm audit --omit=dev --audit-level=high` | **0** (0 vulnerabilidades) |
| `games/tupan/` (mesmo comando, árvore com 1 high) | `npm audit --omit=dev --audit-level=high` | **1** |

Ou seja: o comando não é verde por construção — com uma vulnerabilidade alta na árvore, sai 1 e derruba o job. O mesmo vale para o job `audit` do `testes.yml`, que usa exatamente esta linha.

**Mutação textual (bidirecional):** `grep -n "npm audit" ` no `deploy.yml` dá 2 linhas — a 29 (comentário) e a **90 (o passo novo, `(cd preview && npm audit --omit=dev --audit-level=high)`)**; no `testes.yml` dá a 51 (o job original, intocado). Se o passo novo for removido, a contagem no `deploy.yml` cai de 2 para 1 e a linha 90 desaparece — é esta a verificação de presença usada no SEG-4.

## 3. Riscos avaliados

- **`tests/node_modules` fora do Git:** o CI cria o link com `ln -s ../preview/node_modules tests/node_modules` (testes.yml › unit e deploy.yml › ci). Antes, com o link versionado, esse `ln -s` criava um link *dentro* do alvo (`preview/node_modules/node_modules`) por o alvo já existir; agora cria o link certo. Os testes locais (`tests/opy/*.mjs`) continuam a precisar do link — quem correr localmente faz `ln -s ../preview/node_modules tests/node_modules` (ou `mklink /J` no Windows), e ele já não aparece como alteração no `git status`.
- **`audit` no `ci` do `deploy.yml`:** não precisa de `npm ci` (lê o `package-lock.json`); corre depois do `unit`, com o mesmo node 22 do job. Se um dia o `preview/` tiver vulnerabilidade alta, o deploy para — que é o objetivo.
- **`preview/package.json` intacto:** `git diff -- preview/` vazio; sem deploy (R18-1).
