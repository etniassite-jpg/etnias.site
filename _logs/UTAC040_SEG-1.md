# UTAC 040 — SEG-1: baseline e medição (2026-12-22)

**Executor:** Hermes (DeepSeek) · **Worktree:** `CODIGO/wt-utac040` (novo, criado de `origin/main`, não o principal)
**Base:** `origin/main` = `6d0b9aec` · **Produção:** `GET https://etnias.site/api/health` → `{"ok":true,"commit":"6d0b9aec"}` (igual à ponta)
**Spec:** `_logs/UTAC040.spec.yml`

## 1. O que foi medido (comando → resultado)

| # | verificação | comando | resultado |
|---|---|---|---|
| 1 | ponta da main | `git fetch origin` + `git log --oneline origin/main -1` | `6d0b9aec` (local `main` em `f80971aa`, 456 commits atrás — worktree principal vazio, ver D-040-15) |
| 2 | produção | `curl -s https://etnias.site/api/health` | `{"ok":true,"commit":"6d0b9aec"}` |
| 3 | ruleset 29784472 | `gh api repos/etniassite-jpg/etnias.site/rulesets/29784472` | `required_status_checks` = lint, build, unit, gate-baseline · **sem `audit`** · review 0 · bypass `always` (RamonBaretec) |
| 4 | PR #68 (logs 036.3) | `gh pr view 68 --json state,mergedAt` | **OPEN** (não mergeado) |
| 5 | PR #67 (logs 038.3) | `gh pr view 67 --json state,mergedAt` | **MERGED** `2026-12-22T01:25:25Z` |
| 6 | `deploy.yml` › `ci` | leitura do ficheiro (l. 24–85) | corre lint, gate-baseline, build, unit; **não corre `audit`** |
| 7 | `testes.yml` › comentário do `audit` | leitura (l. 37–38) | dizia «FORA dos checks obrigatórios … até um UTAC de dependências corrigir as 5 vulnerabilidades» — continua verdadeiro quanto aos obrigatórios; as 5 já não existem |
| 8 | `npm audit` em `preview/` | `npm audit --omit=dev --audit-level=high` | **0 vulnerabilidades**, exit 0 (zod fixado em 4.6.7 pelo `overrides`) |
| 9 | `npm audit` em `public_html/nodejs/` | `npm audit --json` | **49** (5 low · 7 moderate · 28 high · **9 critical**), exit 1 — tem `package-lock.json` |
| 10 | `npm audit` em `games/tupan/` | `npm audit --json` | **1 high** (`zod`), exit 1 — tem `package-lock.json` |
| 11 | `tests/node_modules` | `git ls-files -s tests/node_modules` | `120000 …` (symlink versionado) → `../preview/node_modules` |
| 12 | `@vercel/blob` | `preview/package.json` + lock | `2.8.2` (lock: `@vercel/cli-config 0.3.1`, `@vercel/oidc 3.8.10`, `zod 4.6.7`) |
| 13 | dependabot blob 3 | `gh pr view 74` | `MERGEABLE`, checks lint/build/unit/gate-baseline/audit = SUCCESS; 3.0.0 exige Node ≥22 |
| 14 | `_logs/DEBT.md` | `ls _logs/` | não existe; existe `_logs/DIVIDA.md` (o registo que `tests/opy` cita) |
| 15 | logs do 042.3 | `find ~/Desktop -iname 'UTAC042.3*'` + `git log --all -- '*UTAC042.3*'` | **nada** — nunca existiram no repo/disco |
| 16 | branches `utac038.2/*` | `gh api …/branches --paginate \| grep 038.2` | **nenhum** (já apagados) |
| 17 | temporários do validador 036.3 | `os.scandir(%TEMP%)` com os 4 prefixos | **295 diretorias**, 945 entradas, **260 750 784 B** (248,7 MB), **0 reparse points/junctions** |

## 2. Achados que contrariam o enunciado (declarados, não silenciados)

- **O `audit` não é required check.** O PUT do 036.3 nunca foi aplicado (e os logs do 036.3 estão no PR #68, aberto). O comentário do `testes.yml` não estava falso; o que estava era desatualizado nas «5 vulnerabilidades» (hoje 0).
- **Os logs do 042.3 não existem** em lado nenhum: não há o que commitar (R18-4 não aplicável).
- **Os branches `utac038.2/grupos` e `utac038.2/logs` já não existem** no remoto (R18-5 não aplicável).
- **`_logs/DIVIDA.md` é o registo único de dívida** (citado em `tests/opy/homologacao.mjs` e `mega-utac4.mjs`). Criar um `_logs/DEBT.md` paralelo partiria o registo em dois. Desvio declarado: a consolidação foi feita no `DIVIDA.md`.

## 3. Decisões (R18) adotadas, com o motivo medido

| R18 | decisão | motivo |
|---|---|---|
| 1 (`@vercel/blob` 3.x) | **não fazer agora** — pendência | o motivo de segurança já não existe (audit 0 pelo override `zod 4.6.7`); o PR #74 verde fica pronto; um major + deploy de produção não cabe num UTAC «sem tocar em código de produção» |
| 2 (audit dos dois diretórios) | **declarar fora de escopo** | os dois estão vermelhos (49 e 1 high): pôr no CI punha-o vermelho de forma permanente; precisam de UTAC próprio (public_html/nodejs é o legado WoWonder) |
| 3 | PR único | higiene |
| 4 (logs 042.3) | não aplicável | inexistentes |
| 5 (branches) | não aplicável | já apagados |
| 6 (temporários) | **sim** | limpos com caminhos absolutos literais, guarda de prefixo e de raiz |
| 7 (validador adversarial) | **não** | higiene sem código de produção; o CI valida |

## 4. Escopo cirúrgico (o que NÃO se toca)

`community.mjs`, `account.mjs`, `caps.mjs` (041) · `readCore` nas rotas (042) · `publicar.sh`, `sshd_config`, OPA (043) · `preview.css`, assets, `gate-baseline.sh` (044) · ruleset (não autorizado) · `preview/package.json` (R18-1 não aprovado).
