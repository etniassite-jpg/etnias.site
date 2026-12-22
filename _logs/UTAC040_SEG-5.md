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


## 6. Adenda pós-fecho (22/12/2026, ~21:00 UTC)

O que mudou depois de este fecho, por decisão do operador (detalhe em `_logs/UTAC040_ADENDA.md`):

- **D-040-14 fechada**: `audit` entrou nos required status checks do ruleset 29784472 (22/12, 19:33 UTC) pelo `UTAC036.3_aplicar-ruleset.sh`; checks = lint, build, unit, gate-baseline, **audit**. O passo `audit` que este UTAC acrescentou ao `deploy.yml` correu num run real: run `51156331726`, job `ci (lint + gate-baseline + build + unit + audit)` **success** em `2f6cc5e5`. Fica assim provado o que o §5 dava como não provado.
- **D-040-4**: `@vercel/blob` 3.0.0 mergeado (PR #74, `2f6cc5e5`) e **publicado** — produção `2f6cc5e5` desde 22/12. `bcryptjs` 3.0.3 (#75) antes, em `827743fe`. PRs #73 (web-push 4.0), #72 (node 26), #53 (secrets `_V2`) e #2 não mergeados — D-040-16..19.
- **Pendência declarada — D-040-20 (blob 3.x sem token real)**: o `put`/`get`/`del` de `store.mjs` só foi provado contra `MockAgent` do undici (10/10 em 3.0.0 e 10/10 em 2.8.2, mesmas chamadas e cabeçalhos), porque não há `BLOB_READ_WRITE_TOKEN` nesta máquina; a suíte do CI corre o modo local. O caminho `put`/`get`/`del` com `access: 'private'` e `ifMatch` contra `https://vercel.com/api/blob` **nunca correu em 3.0.0 com token a sério**. *A fazer:* com um store de homolog (ou produção em leitura+escrita controlada) correr `saveMedia` → `readMedia` → `deleteMedia` e um `transact` (put condicional), confirmar `etag`/`ifMatch`; se falhar, reverter para 2.8.2 (pin + deploy). Até lá, o 3.0.0 fica em produção com o A/B de cabeçalhos como única prova.
- Notas do §1/§5 que ficaram datadas: «Sem deploy» e «Produção: sem alterações. `6d0b9aec` antes e depois» valem para o fecho (PR #76, `7542c947`); depois dele a produção passou a `2f6cc5e5`.
