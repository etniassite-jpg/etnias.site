# UTAC 042.2.4 — SEG-1 (ABERTURA E BASELINE)

Data: 2026-12-19, 21:15Z– … Executor: Hermes Agent. Validador: subagente separado, read-only (6.ª ronda, SEG-4).
Trabalho em `C:\Users\Moltbot\etnias-site-review-v2\etnias.site` (worktree do repo). VPS: só por pipelines read-only/escrita
via SSH do `deploy.yml` (environment `production`), com comandos fixos.

## Escopo
(a) Fechar o 042.1: aplicar A1 (vigia confere CSS) e A2 (postcss 8.5.35), escrever SEG-4/SEG-5 do 042.1 e commitar os logs.
(b) Fechar as camadas finais do portão SSH: monitor de `authorized_keys` (chave nova fora das 3 gated), auditoria de
exposição da VPS, `--no-devices --no-specials` no chroot do rsync (P-jail-mknod), limpeza (preview.js velho, backups
`authorized_keys.bak-*`), OPA Docker authz só se R18-5 aprovar.

## Baseline reconfirmada em 21:15–21:20Z
| item | medido |
|---|---|
| `origin/main` | `e1853cf6` (…) → depois dos commits deste UTAC: ver SEG-5 |
| produção | `/api/health` = `{"ok":true,"commit":"cdcb406e"}` (o código do 042.1; main só andou com logs/comandos `[skip actions]`) |
| vigia | run `50536796495` ALINHADO em `cdcb406e` |
| `.github/workflows` | deploy, gate-baseline, medir-vps, testes, verify-health-robustness, vigia-producao |
| secrets | só no environment `production` (DEPLOY_SSH_*, TS_OAUTH_*), com `required_reviewers` (dois revisores) |
| portão SSH | 3 chaves antigas com `restrict,command="/usr/local/bin/gate-deploy.sh"`; pipeline `etnias-pipeline-20261219` e `gate-self` sem `command=` |
| gate instalado | `/usr/local/bin/gate-deploy.sh` sha256 `0f28938a…` = blob de main; `/usr/local/bin/gate-deploy-main.sh` `e5569f26…` |

## Decisões R18 (recomendações do enunciado, adotadas)
| ID | decisão |
|---|---|
| R18-1 | A1+A2 por PR (feito: PR #16, e o PR #15 já tinha o mesmo conteúdo — ver adenda no SEG-5 do 042.1) |
| R18-2 | monitor de `authorized_keys` horário — **desvio declarado**: o `schedule` do workflow fica comentado porque o environment `production` exige revisor a cada run; a camada horária passou a ser um cron na VPS (a cada 15 min, sem depender do GitHub). Ver SEG-2 |
| R18-3 | o monitor auto-aplica o portão na chave nova + alerta (webhook/`/var/log/casa-opy-alertas.log` + issue do workflow) |
| R18-4 | limpeza autorizada: `--no-devices --no-specials`, remover `preview.js` velho, sanear backups |
| R18-5 | OPA Docker authz **fase 2** (declarada como pendência) |
| R18-6 | n/a (OPA não instalado) |

## Nota de concorrência
Outra sessão («Sessão A») trabalhou no 042.1 em paralelo: abriu o PR #15 (`0c8633b6`, mesmo conteúdo dos patches A1/A2) e
acrescentou a adenda no `SEG-5_FECHO.md` do 042.1 (`e1853cf6`). O PR #16 deste UTAC (`e480f9ad`) ficou com diff vazio sobre
o #15. Antes de cada push foi feito `git fetch && git pull --rebase origin main`.
