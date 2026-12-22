# UTAC 036.3 — SEG-5: deploy, verificação em produção e fecho — 2026-12-21/22

**Estado: tudo feito EXCETO a Frente D (PUT no ruleset), que depende da conta admin
`etniassite-jpg` — não é RamonBaretec (medido: `{"admin":false}`).** O JSON e o script ficam prontos;
falta uma pessoa com essa conta correr `_logs/UTAC036.3_aplicar-ruleset.sh`. O resto está publicado.

## 1. Deploy (Frente E)

| item | valor |
|---|---|
| PR | **#65** `feat/utac036.3-deps` → `main`, merge `169d5f94` em 2026-12-22T01:10:28Z (22:10 -03) |
| run `deploy` | **50942077052** — job `ci (lint + gate-baseline + build + unit)` **success**; `deploy-production` **success** |
| aprovação do environment | o run ficou `waiting` quando o validador arrancou (22:11) e estava `success` às 22:25 — **não fui eu que aprovei** (o gate é teu, Ramon) |
| backup 037 (dentro do `publicar.sh`) | `community.sqlite guardado: 29M, integrity_check=ok, sha256 igual` (log do job `deploy-production`, 01:14:47Z) |
| smoke do `publicar.sh` | `códigos por tentativa (health/entrar/community/commit, esperado 200/200/401/169d5f94): 1:200/200/401/169d5f94` |
| `/api/health` depois | `{"ok":true,"commit":"169d5f94"}` |
| vigia | `VEREDITO=ALINHADO` (COMMIT_NO_AR=169d5f94, em relação a main: identical) |

Antes do merge a `main` andou: `e808da7f` (docs do 039.2) → `55d8d5fe` (#64, 038.3 schema). O PR #65 foi
rebaseado por merge de `origin/main` (`5cff5df9`) e o CI correu de novo **verde** (inclui o 038.3), antes
do merge. Runs: `50940830279` (`12aaacc8`), `50941743835` (`5cff5df9`), `50942077062` (main `169d5f94`).

## 2. Produção sem regressão (só leitura)

| pedido (sem sessão) | resultado |
|---|---|
| `GET /api/health` | 200 `{"ok":true,"commit":"169d5f94"}` |
| `GET /entrar/` | 200, 17 071 B (referencia `/assets/entrar.js?v=cfe8a18926`, o mesmo hash de antes) |
| `GET /feed/` | 307 → `/entrar/?next=%2Ffeed%2F` |
| `GET /api/community` | 401, 36 B |

A vigia confere os 4 assets servidos (`entrar.js`, `preview.js`, `entrar.css`, `preview.css`) byte a
byte contra os blobs de `169d5f94` — os 4 iguais. O que mudou neste UTAC são duas versões de pacotes no
`preview/package-lock.json`; nenhum ficheiro servido ao browser mudou (os hashes são os mesmos do 039.2).

**Não medido:** o interior do contentor (versões instaladas em produção). A prova é o build da imagem
a partir de `169d5f94` com `npm ci --omit=dev` e o job `audit` verde nesse commit.

## 3. Checklist do envelope

| item | estado |
|---|---|
| Inventário de dependências (A) | ✅ SEG-1 §2 (tabela pacote × versão × direta/transitiva × aviso × corrigida) |
| cross-spawn atualizado (B) | ✅ 7.0.6 → 7.1.1 (override) |
| zod atualizado (B) | ✅ 4.1.11 → 4.6.7 (override) — **mas ver pendência 1**: o 4.1.11 continua embutido no `cli-config` |
| @vercel/blob atualizado (B) | ⚠️ **não atualizado** (2.8.2, já ≥ 2.0.1 que o envelope pedia); o achado dele era por cadeia (`via @vercel/oidc`) e sai com os overrides — ver pendência 1 para o fix de raiz (3.x) |
| npm audit 0 high/critical (B) | ✅ `found 0 vulnerabilities`, exit 0 (local e CI) |
| Testes verdes (C) | ✅ CI `unit`: `tests 491 · pass 476 · fail 0 · skipped 7 · todo 8`; local com as falhas de ambiente conhecidas (SEG-3 §2) |
| Ruleset com `audit` nos required checks (D) | ⏳ **PENDENTE DE TI** — JSON `_logs/UTAC036.3_ruleset.json` (atual + `{"context":"audit","integration_id":15368}`), script `_logs/UTAC036.3_aplicar-ruleset.sh`; medido às 22:50: ruleset ainda com `lint, build, unit, gate-baseline` (`updated_at` 2026-12-19) |
| Deploy verde + health/backup/smoke/vigia (E) | ✅ §1 e §2 |
| Validador adversarial (E) | ✅ SEG-4: **APROVADO COM RESSALVAS**, 8 achados; 4 correções aplicadas aos meus logs, 1 ao script, 2 pendências |
| Logs do 036.3 versionados (E) | ✅ PR de logs próprio, `[skip actions]` |
| 036.3 FECHADO FORMALMENTE (E) | ⏳ **falta a Frente D** — depois do PUT, este UTAC fecha |

## 4. Números

| item | valor |
|---|---|
| ficheiros de código no PR #65 | 2 (`preview/package.json` +4 linhas, `preview/package-lock.json` 12 linhas) |
| pacotes que mudaram na árvore | 2: cross-spawn 7.0.6→7.1.1, zod 4.1.11→4.6.7 |
| vulnerabilidades antes → depois | 5 (4 high, 1 critical) → **0** |
| suíte local (Windows, Node 24) | `471 · 454 pass · 8 fail · 1 skipped · 8 todo` — 8 falhas de ambiente (SEG-3 §2) |
| suíte em CI (Linux, Node 22) | `491 · 476 pass · 0 fail · 7 skipped · 8 todo` |
| ressalvas do validador | 8 (3 correções aos logs, 1 ao script, 2 pendências, 2 notas) |

## 5. Pendências declaradas (dívida; não bloqueiam o fecho, exceto a 5.0 que é o próprio D)

0. **Frente D (ruleset) — a única ação que falta.** Com a conta admin `etniassite-jpg`:
   `gh auth login -h github.com` → `bash _logs/UTAC036.3_aplicar-ruleset.sh` → `gh auth switch -u RamonBaretec`.
   O script recusa outra conta (testado: rc=1 com "PARADO"), guarda o `antes` de forma atómica e **para**
   se o ruleset tiver mudado entretanto (testado: 2 aprovações → para; check `e2e` → para).
1. **O `zod` vulnerável continua dentro do `@vercel/cli-config`.** O override cala o `npm audit` (o
   pacote `zod@4.6.7` fica na árvore e nunca é carregado), mas o `@vercel/cli-config@0.3.1`/`dist/index.js`
   traz o **zod 4.1.11 embutido**. O fix de raiz é `@vercel/blob@3.x` (pede `oidc@^6.0.4`, fora das faixas
   vulneráveis) ou um `@vercel/cli-config` mais novo — é major numa dependência usada em produção
   (`store.mjs`, `deploy/opy/backup/blob.mjs`) e fica para UTAC próprio, com teste do blob (put/get/del).
   *Até lá, "audit 0" significa "npm não vê", não "o código não existe".*
2. **Comentário desatualizado no workflow.** `.github/workflows/testes.yml`, acima do job `audit`, diz
   "FORA dos checks obrigatórios da main até um UTAC de dependências corrigir as 5 vulnerabilidades".
   Depois do PUT deixa de ser verdade. Mudar o comentário no mesmo PR em que se aplicar o ruleset (ou a seguir).
3. **`deploy.yml` › job `ci` não corre `audit`.** O comentário do próprio workflow diz que o `audit` fica
   de fora "como no ruleset, até ao UTAC 036.3" (P-dup do 042.2.2: o `ci` duplica os passos do
   `testes.yml`). Agora que o ruleset passa a exigi-lo, um `workflow_dispatch` de deploy não corre
   `audit` — o risco é baixo (a `main` já exige `audit` no PR), mas os dois têm de andar juntos.
4. **`public_html/nodejs` com 43 vulnerabilidades (9 critical, 22 high)** (`--omit=dev`), `games/tupan`
   com 1 high, medidos no SEG-1 §3. Nenhum é auditado pelo CI. O `public_html/nodejs` é app legado
   (express 4, socket.io 2, sequelize 6) que o Dockerfile não copia. Triagem em UTAC próprio.
5. **`@vercel/blob` continua em 2.8.2** (ver 1): o envelope pedia "≥ 2.0.1" e já estava acima; nada a fazer
   sem o major.

## 6. Como se reproduz

```bash
cd preview && npm audit --omit=dev --audit-level=high   # 0, exit 0
npm ls cross-spawn zod                                   # 7.1.1 e 4.6.7 (overridden)
TMPDIR="C:/Users/Moltbot/AppData/Local/Temp" bash scripts/vigia-producao.sh   # ALINHADO
```

## 7. Declaração

O código do UTAC 036.3 está **em produção desde 2026-12-22T01:15Z em `169d5f94`**, com o `audit` do CI
**verde** (5 → 0 vulnerabilidades), backup 037 `integrity_check=ok`, smoke 200/200/401/169d5f94 e vigia
ALINHADO; o validador adversarial deu **APROVADO COM RESSALVAS** e as correções foram aplicadas.
**O UTAC 036.3 fica FECHADO quando a Frente D for aplicada** (PUT do ruleset com `audit` nos required
checks, pela conta `etniassite-jpg`) — é a única caixa do checklist do envelope que falta, e é uma
ação de conta admin, não de código.
