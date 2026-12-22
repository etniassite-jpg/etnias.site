# UTAC 040 — SEG-5: fecho formal — 2026-12-22

**Estado: UTAC 040 FECHADO.** PR único [#76](https://github.com/etniassite-jpg/etnias.site/pull/76), 5 checks verdes em `012080a0` (lint, build, unit, gate-baseline, audit). **Sem deploy** (R18-1 não aprovado): o squash do PR leva `[skip actions]`, como nos fechos de documentação, para não disparar o `deploy.yml`.

## 1. Checklist da entrega

| item | estado | prova |
|---|---|---|
| Baseline confirmado (A) | ✅ | `origin/main` = `6d0b9aec` = produção (`/api/health`); ruleset 29784472 sem `audit`; PR #68 OPEN, #67 MERGED — SEG-1 §1 |
| `deploy.yml` com `audit` (B) | ✅ | passo `audit (= testes.yml › audit)` no job `ci`, depois do `unit`; comando `(cd preview && npm audit --omit=dev --audit-level=high)`; job renomeado |
| Comentário do `testes.yml` corrigido (B) | ✅ | comentário do job `audit` reescrito com o medido (fora dos required checks; 0 vulnerabilidades em `preview/`) |
| Audit de `public_html/nodejs` e `games/tupan` coberto ou declarado (C) | ⚠️ declarado | fora de escopo (R18-2): 49 (9 critical) e 1 high (`zod`), medidos em 22/12 — D-040-12 |
| `@vercel/blob` 3.x testado ou pendência declarada (D) | ⚠️ pendência | não aprovado (R18-1); `preview/package.json` intacto; PR dependabot #74 verde — D-040-4 |
| Symlink `tests/node_modules` removido (E) | ✅ | `git rm --cached` + `rm` do link; `git ls-files -s tests/node_modules` vazio; `.gitignore:25` |
| `_logs/DEBT.md` criado (E) | ⚠️ desvio | consolidado em `_logs/DIVIDA.md` (registo único do repo, D-040-1…15), para não partir o registo em dois |
| Logs do 042.3 commitados ou declarados (E) | ⚠️ não aplicável | inexistentes no repo, no disco e em todos os branches — D-040-13 |
| Branches `utac038.2/*` apagados (E) | ⚠️ não aplicável | já não existem no remoto (`gh api …/branches`) |
| Temporários do validador 036.3 limpos (E) | ✅ | 295/295 diretorias, 0 falhas, 248,7 MB; 0 junction pré-existente; 0 sobras com os 4 prefixos |
| PR verde (F) | ✅ | PR #76 · run 51144315751 (unit 491/476/0 fail) · SEG-4 |
| Deploy se R18-1 aprovado (F) | — | não aprovado → **sem deploy**; produção continua `6d0b9aec` |
| Logs do 040 versionados (F) | ✅ | `_logs/UTAC040.spec.yml` + `SEG-1..5` |
| 040 FECHADO FORMALMENTE (F) | ✅ | este ficheiro |

## 2. Ficheiros no PR

`M .github/workflows/deploy.yml` · `M .github/workflows/testes.yml` · `M .gitignore` · `D tests/node_modules` · `M _logs/DIVIDA.md` · `A _logs/UTAC040.spec.yml` · `A _logs/UTAC040_SEG-1.md` · `A _logs/UTAC040_SEG-2.md` · `A _logs/UTAC040_SEG-3.md` · `A _logs/UTAC040_SEG-4.md` · `A _logs/UTAC040_SEG-5.md`

Nada em `preview/`, `public_html/`, `deploy/`, `scripts/`, `tests/opy/`, `games/`. `bash scripts/gate-baseline.sh` verde; `node --check` verde; `git diff -- preview/` vazio.

## 3. O que ficou declarado como dívida (D-040-*, em `_logs/DIVIDA.md`)

- D-040-1/2 (amizades partidas; `opy-import-legacy` sem `capFriends`) — 039.2, continua aberta
- D-040-3 `publicar.sh` sem backup/rollback de `payments.sqlite` e `shipping.sqlite`
- D-040-4 `@vercel/blob` 3.x (PR #74 verde, pronto a mergear num UTAC de dependências)
- D-040-5 OPA · D-040-6 `sshd` contraditório · D-040-7 dono 501 · D-040-8 `mknod` no chroot (043)
- D-040-9 resíduos V-5/V-6/V-7 · D-040-10 vigia 19:15 · D-040-11 UX residual do 038.2
- D-040-12 audits fora do CI (49 e 1 high) · D-040-13 logs do 042.3 · D-040-14 `audit` fora dos required checks · D-040-15 worktree principal vazio

## 4. O que este UTAC não fechou (para os próximos)

1. **`audit` como required check** (D-040-14): precisa de um `PUT` no ruleset 29784472 (`contexts` + `audit`) — não estava nas autorizações. Agora que o `audit` também corre no `ci` do deploy, o passo é só incluir o contexto na proteção.
2. **`public_html/nodejs` (49 vulns) e `games/tupan` (1 high)**: UTAC próprio (legado WoWonder); só depois entram no CI.
3. **`@vercel/blob` 3.x**: mergear o PR #74 (verde) ou um UTAC de dependências, com o deploy respetivo.
4. **`_logs/DEBT.md`**: se o operador quiser mesmo esse nome, é uma renomeação de `DIVIDA.md` + 4 referências em `tests/opy` — não feito aqui para não partir o registo.
5. **Produção**: sem alterações. `6d0b9aec` antes e depois.

## 5. Ressalvas

- O passo `audit` do `deploy.yml` só será exercitado no primeiro deploy posterior a este merge (o `deploy.yml` não corre em PR; o merge leva `[skip actions]`).
- `%TEMP%\etnias-axe-*` (2) e `%TEMP%\opy-shipping-v2-*` (63) ficaram por limpar: prefixos fora dos 4 autorizados.
- Os scripts temporários usados (`utac040_limpar_temp.py`, `utac040_scan_reparse.py`, `hermes-verify-utac040.py`, `utac040-pr-body.md`) foram apagados de `%TEMP%`.
