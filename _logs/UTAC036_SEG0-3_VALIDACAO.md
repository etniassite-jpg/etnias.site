# UTAC 036 — SEG0-3 VALIDAÇÃO DO PRIOR WORK (2026-12-17)

Nenhum dos 5 arquivos foi alterado. Testes locais e uma mutação (restaurada, md5 idêntico).

## Resultados medidos (Frente E)
| verificação | resultado |
|---|---|
| YAML (`yaml.safe_load`) testes.yml + deploy.yml | OK |
| `actionlint` 1.7.12 nos dois | exit 0 |
| `node --check scripts/opy-preview-server.mjs` | exit 0 |
| `php -l preview/page.php` | sem erros |
| `?v=` preview.css, 2 builds sem mudança | `d0c58e33` = `d0c58e33` = sha256[0:8] ✅ |
| MUTAÇÃO: +1 linha em preview.css | `?v=` mudou → `908b1a4a5ba03e40` ✅ (ver ⚠️3 sobre o formato) |
| restauração (`git checkout -- preview/preview.css`) | md5 idêntico ✅ |
| `/api/health` com `COMMIT_NO_AR=teste` | `{"ok":true,"commit":"teste"}` ✅ |
| `/api/health` sem `COMMIT_NO_AR` | `{"ok":true,"commit":null}` ✅ |
| `npm audit --omit=dev --audit-level=high` (preview/) | **exit 1** — 1 critical, 4 high ⚠️4 |

## Frente A — testes.yml
✅ `continue-on-error` removido · lint (`node --check`) · build (export no runner com PHP 8.2) · playwright em job
separado · jobs `unit`/`lint`/`build`/`playwright` · gatilhos PR+push main · `permissions: {}` + `contents: read`.
- ⚠️4 O audit agora bloqueante **falha hoje**: `cross-spawn` (critical, fix sem major) e `@vercel/blob`,
  `@vercel/cli-config`, `@vercel/oidc`, `zod` (high, fix exige `@vercel/blob@2.4.0`, major). O job `unit`
  fica vermelho → com a proteção pedida (unit obrigatório) nenhum PR entra na main.
- ℹ️ playwright roda todo `tests/opy/*.cjs` (inclui `audit-screens.cjs`, `header-measure.cjs`, que parecem
  medições, não testes). Não está nos checks obrigatórios — não bloqueia.

## Frente B — deploy.yml
✅ gatilhos, `concurrency`, SSH com `StrictHostKeyChecking=yes` + `UserKnownHostsFile` + `GlobalKnownHostsFile=/dev/null`,
5 secrets, timeouts 30m/20m, permissões mínimas, limpeza das credenciais.
- ⚠️1 **O passo remoto não funciona como desenhado.** Executa `bash deploy/opy/publicar.sh` *dentro da VPS*, mas
  o `publicar.sh` foi feito para rodar numa máquina de desenvolvimento: faz SSH para `root@179.66.136.125` com
  `~/.ssh/casa_opy_deploy`, `docker run php:8.2-cli` local, `rsync` local→VPS e `node --test` local. Na VPS ele
  faria SSH para si mesma e precisaria de Node e da chave lá. Também não se sabe se `DEPLOY_PATH` é um clone
  git (o `git reset --hard` lá). Não medi a VPS (produção — proibido).
- ⚠️1b `environment: production` **não existe** no GitHub e não há secrets. No primeiro push na main o GitHub
  cria o environment **sem revisores** e o job roda sem aprovação (hoje falharia no SSH por falta de secrets).
- ℹ️ O `TARGET_SHA` gravado pelo workflow é sobrescrito pelo próprio `publicar.sh` (passo 4) com o short SHA real.

## Frente C — /api/health e ?v=
- ⚠️2 **Em produção `/api/health` vai devolver `commit: null`.** O container não vê o arquivo: o
  `Dockerfile.dockerignore` (`*` + lista) não leva `COMMIT_NO_AR` para a imagem, não há volume de `/srv/casa-opy`, e
  `COMMIT_NO_AR: ${COMMIT_NO_AR:-}` no compose fica vazio porque o `publicar.sh` não exporta a variável.
- ⚠️3 **`?v=` por hash já existia.** `scripts/export-opy-preview.php` L100-110 já troca todo `?v=[0-9.]+` de JS/CSS por
  `md5[0:10]` do conteúdo. A mudança no `page.php` duplica o mecanismo; quando o sha256 começa por dígitos o regex do
  export reescreve esses dígitos e gera valores mistos de 16-17 chars (`opy.css?v=c0c34d3db9fefb1c`,
  `preview.js?v=f88caa42d5aab6d7c`). Continua mudando com o conteúdo, mas é redundante (GATE 5) e o formato varia.
- ✅ `compose.yaml`: `COMMIT_NO_AR` exposto (mas ver ⚠️2).

## Frente D — Desktop/BRANCH-PROTECTION-MAIN.md
✅ PR obrigatório (1 aprovação), checks `unit`/`lint`/`build`, `strict` (up to date), dismiss stale, `enforce_admins`
(sem bypass), sem force push/deleção, equivalente `gh api`.
- ℹ️ Falta: criar o environment `production` com revisores e os 5 secrets **antes** do merge (ver ⚠️1b).
- ℹ️ Com 1 aprovação obrigatória + `enforce_admins`, o autor não aprova o próprio PR: precisa de um segundo revisor.

## Veredito
**PARAR** antes da Frente F (sem branch, commit, push ou PR). 4 achados ⚠️ pedem decisão do operador (GATE 12).
SEG4 (validador adversarial) não foi despachado: não há commit para validar.
