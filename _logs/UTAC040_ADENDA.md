# UTAC 040 — adenda (22/12/2026, ~20:15 UTC)

O 040 fechou no PR #76 (`7542c947`). Esta adenda regista o que aconteceu depois, na mesma sessão, por decisão do operador: o `audit` entrou nos required checks do ruleset e os PRs de dependências foram triados.

## 1. D-040-14 fechado — `audit` é required check

- Corrido o `_logs/UTAC036.3_aplicar-ruleset.sh` (do 036.3, com a sessão do dono `etniassite-jpg`) com uma cópia local só com `D` em caminho Windows — o original passa `dirname $0` em formato MSYS (`/c/...`) e o `node` nativo lia `C:\c\...` (ENOENT antes de qualquer PUT). Script original não alterado.
- A guarda do script passou: o estado atual (com `audit` acrescentado) era igual ao `UTAC036.3_ruleset.json` — o ruleset não tinha mudado desde o 036.3 (só `_links`/`updated_at`/`current_user_can_bypass`).
- GET final (16:33 local / 19:33 UTC, `updated_at 2026-12-22T16:33:22-03:00`):

| campo | valor |
|---|---|
| id / nome | 29784472 / main-protection, `enforcement: active` |
| required checks | **lint, build, unit, gate-baseline, audit** (`audit` com `integration_id` 15368) |
| aprovações | 0 · `strict_required_status_checks_policy: true` |
| outras regras | pull_request, required_status_checks, deletion, non_fast_forward |
| bypass | 353929779 / User / always (inalterado) |

- Artefactos: `wt-utac039.2/_logs/UTAC036.3_ruleset-antes.json` (reescrito) e `UTAC036.3_ruleset-depois.json` (novo) — não commitados, essa árvore é do 036.3.

## 2. PRs de dependências (22/12/2026)

| PR | decisão | resultado |
|---|---|---|
| #75 bcryptjs 3.0.2→3.0.3 | merge direto | **merged** squash `827743fe`. O `unit` falhou 1× em `tests/opy/lgpd.mjs:86` (`The input did not match /LGPD: 1 conta/` — a corrida do log já documentada no 042.7.7); re-run passou: 5 checks verdes. |
| #74 @vercel/blob 2.8.2→3.0.0 | testar put/get/del e mergear | **merged** squash `2f6cc5e5`. Conflito com o #75 em `preview/package.json` + lock: resolvido na branch (bcryptjs ^3.0.3 + blob 3.0.0; lock regenerado; só o subárvore do blob mudou: cli-config 0.6.1, cli-exec 2.0.2, oidc 6.0.5, sai `jose`, xdg-app-paths 5.1.0). 5 checks verdes em `dcee2fa9`. |
| #73 web-push 3.6.7→4.0.0 | ver changelog; quebra → pendência | **não mergeado** — D-040-16. |
| #72 node 22-alpine→26-alpine | não mergear agora | **não mergeado** — D-040-17. |
| #53 secrets `_V2` | bloqueado no operador | **não mergeado** — 6 secrets a criar — D-040-18. |
| #2 Jogo da Onça | avaliar se ainda faz sentido | **não tocado** — CONFLICTING, provavelmente obsoleto — D-040-19. |

### 2.1 Teste do blob (put/get/del) — 10/10 em A/B pareado

Script: `_logs/UTAC040_blob3-mock.mjs` (copiar para `preview/` como `_blobcheck.mjs` e correr `VERCEL_BLOB_RETRIES=0 node _blobcheck.mjs`; não fica em `preview/`). Usa `MockAgent` do `undici` (o mesmo que `@vercel/blob` importa) com `disableNetConnect`, token falso e sem tocar em produção.

| verificação | 2.8.2 (main antes) | 3.0.0 (PR #74) |
|---|---|---|
| `readState` com 404 → estado inicial, etag null | PASS | PASS |
| `transact` 1.ª escrita: PUT sem `x-if-match`, `x-allow-overwrite: 0`, `x-add-random-suffix: 0` | PASS | PASS |
| `put` com `cacheControlMaxAge: 60` (`x-cache-control-max-age`) | PASS | PASS |
| `readState` lê o escrito e o etag chega limpo (sem `W/`) | PASS | PASS |
| 2.ª escrita leva `x-if-match` com o etag lido (+ `x-allow-overwrite: 1`) | PASS | PASS |
| `saveMedia` → PUT `opy-v2/media/m1` | PASS | PASS |
| `readMedia` → GET com `cache=0` e devolve os bytes | PASS | PASS |
| `deleteMedia` → POST `/api/blob/delete` com o pathname | PASS | PASS |
| `readMedia` depois do del → null | PASS | PASS |
| **total** | **10/10** | **10/10** |

Sequência de chamadas idêntica nas duas versões. API base igual: `https://vercel.com/api/blob`.

**Não medido (declarado):** put/get/del contra o Vercel Blob real — não há `BLOB_READ_WRITE_TOKEN` nesta máquina (não há CLI `vercel` autenticado nem `.env` do projeto). O que fica provado é que o `store.mjs` faz as mesmas chamadas, com os mesmos cabeçalhos, em 3.0.0 e em 2.8.2. O `ci` do deploy do commit `2f6cc5e5` (com `audit`) e a suíte `unit` do CI passaram.

### 2.2 O passo `audit` do `deploy.yml` correu num run real

- Run `51156331726` (`deploy.yml`, `headSha 2f6cc5e5`): job **ci (lint + gate-baseline + build + unit + audit) → success**; `deploy-production` → `waiting` (aprovação do environment `production`). Era a única coisa que o fecho do 040 declarou não provada.
- O run `51155572834` (`827743fe`, deploy do #75) foi cancelado: já não era a ponta da main e a guarda recusá-lo-ia.

## 3. Estado de produção

Produção à data desta adenda: `6d0b9aec` (inalterada). Deploy de `2f6cc5e5` pendente de aprovação no environment `production`.

## 4. Pendência real que fica — D-040-20 (blob 3.0.0 sem token)

O teste de `put`/`get`/`del` do §2.1 correu com `MockAgent` do undici (sem rede, token falso). Não há `BLOB_READ_WRITE_TOKEN` nesta máquina e a suíte do CI usa o modo local de `store.mjs` (`OPY_LOCAL_DATA_DIR`), por isso o caminho real (`access: 'private'`, `ifMatch`, `https://vercel.com/api/blob`) **nunca correu em 3.0.0 com token a sério**.

- Registado como **D-040-20** em `_logs/DIVIDA.md` e na adenda do `_logs/UTAC040_SEG-5.md` (§6).
- *A fazer, quando houver token (store de homolog, ou produção em leitura+escrita controlada):* `saveMedia` → `readMedia` → `deleteMedia` e um `transact` (put condicional), confirmar `etag`/`ifMatch`; se falhar, reverter para `@vercel/blob` 2.8.2 (pin em `preview/package.json` + `npm install --package-lock-only` + deploy).
- Enquanto isso o 3.0.0 está em produção (`2f6cc5e5`) com o A/B de cabeçalhos e a suíte do CI como prova.
