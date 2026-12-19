# UTAC 038.1a — SPEC (auto-contido) — merge do release/2026-11-30 na main

> Escrito em 19/12/2026 pelo fecho do UTAC 038.1 (sessão anterior). Este ficheiro é o spec auto-contido:
> quem o lê não precisa de abrir o histórico da sessão anterior.

## O que é

Trazer o `release/2026-11-30` (validado em 4 rondas adversariais) para a `main` por merge de três vias,
**preservando os dois lados** em cada conflito (main = base, release = proposta). O merge é pré-requisito do
UTAC 039 (normalização): o release traz o modelo de dados correto (adminLog LGPD, `roleOf` por ID, `sanitize`,
LGPD completa) que o 039 vai normalizar.

**Estado: 22 ficheiros em conflito, 81 blocos (47 triviais, 20 estruturais). Merge NÃO iniciado resolvido.**
O 038.1b (3 `slice(-N)`) já fechou, mergeado e em produção — **não repetir**.

## Sítios (medido em 19/12)

- Repo: `C:\Users\Moltbot\etnias-site-review-v2\etnias.site` (worktree principal — **NÃO TOCAR**: é o 042.4)
- **Worktree de trabalho desta UTAC**: `C:\Users\Moltbot\etnias-site-review-v2\wt-utac038.1`
  (branch `feat/utac038.1-release`, base `origin/main` 2347ed80 + 3 commits de log)
- Branch do release: `release/2026-11-30` = `8a14992fe66cf0c7fd0bb51e765e5b79ee4e9cad` (só local; a
  `origin/release/2026-11-30` é `c98afa09`, 5 commits atrás — **não usar a remota**)
- `origin/main` em 19/12 20:00 passou a `abe6aed2` (merge do PR #21 = 038.1b). **`git fetch origin` e
  `git merge origin/main` no `wt-utac038.1` antes de tudo** (o 038.1b manteve os mesmos tetos, sem conflito esperado).
- Logs: `_logs/UTAC038.1_SEG-1.md` (medição + decisão do Ramon), `_logs/DIVIDA.md`, `_logs/UTAC038.1_SEG-6_FECHO.md`
- Contexto do projeto: `_logs/contexto-PROJETO.md` (o repo mudou de clone: hoje é `etnias-site-review-v2`,
  remote `github.com/rooseveltsa/etnias.site` — declara o desvio de caminho).
- Testes: `node --test tests/opy/*.mjs` (no worktree, `preview/node_modules` é um junction para o do worktree
  principal; se faltar: `ln -s /c/Users/Moltbot/etnias-site-review-v2/etnias.site/preview/node_modules preview/node_modules`).
  `php scripts/export-opy-preview.php` gera `preview/dist/public` (necessário para alguns testes).

## Decisão do Ramon (R18, 19/12) — VINCULATIVA

1. `preview/server/events.mjs` (add/add): **fica o da main** (OPY Eventos unificado, 1360 l., consumido por
   `community.mjs:70`, `conexao.mjs:8`, `opy-pages-admin.mjs:7`, `pages.mjs:26`, `realtime/index.mjs:7`,
   `realtime/worker.mjs:8`). O do release (102 l., MEGA-UTAC4, `eventList`/`eventDetail`/`eventAction`) fica
   **de fora** — o recurso «eventos de membro» é portado em UTAC próprio, depois.
   → `git merge` e, no `events.mjs`, `git checkout --ours preview/server/events.mjs` + `git add`.
2. **OpyUI/ModalConfirme do release FICA** (é adição: `preview/ui.js`, `tokens.css`, `components.css` que a main
   não tem). Conflitos em `preview.js` / `preview.css` / `page.php` resolvem-se «manter ambos» (o que a main tem +
   o que o release traz), adoptando o OpyUI onde o release o usa.
3. **Dependência declarada**: `preview/server/areas.mjs` do release importa `eventList`/`eventDetail` de
   `events.mjs`. Como fica o `events.mjs` da main, `areas.mjs` do merge usa `allPageEvents` (main) e o ramo
   `type === 'filmes'` do release (`filmeList`/`filmeDetail` de `filmes.mjs`) mantém-se se `filmes.mjs` entrar.
   Registar como **pendência para o UTAC de portagem** dos eventos de membro (no log e no `_logs/DIVIDA.md`).
4. UTAC dividido: **038.1a = este merge** · 038.1b = os 3 `slice(-N)` (**já fechado**, main `abe6aed2`).

## Frentes

**A — merge (ordem de resolução aprovada pelo Ramon)**
1. `git merge origin/main` (trazer o 038.1b). Se limpo, seguir.
2. `git merge --no-ff --no-commit release/2026-11-30` → `git checkout --ours preview/server/events.mjs`; `git add`.
3. Resolver por esta ordem: `preview.css` → `lgpd.mjs` → `community.mjs` → `preview.js` → `chat.js` →
   `pages.js` → `chat.mjs` → `mercado.mjs` → `areas.mjs`; depois os triviais:
   `calls.js`, `chat.php`, `page.php`, `pages.js`, `admin.mjs`, `chat.mjs`, `communities.mjs`, `extras.mjs`,
   `live.mjs`, `post-media.mjs`, `phpMailer_config.php`, `saberes-mercado.mjs`, `export-opy-preview.php`,
   `opy-preview-server.mjs`.
4. **Conflito semântico (mesma função reescrita dos dois lados) → PARAR e escalar ao Ramon**; não inventar.
5. `node --test tests/opy/*.mjs` — comparar com o baseline (pré-existentes: `lgpd.mjs` «páginas legais» sem
   `preview/dist`; `jobs.mjs` «empregos HTTP E2E» flaky; `audit` do CI vermelho desde 1f3b6fb8 = UTAC 036.3).

**C — C7 + joinedAfter**: localizar no release (`git log release/2026-11-30 --grep`, `git show` do commit),
validar que vêm no merge e que não conflitam com a main. Se dependerem de algo só do release → R18.

**D — Não-regressão (obrigatória, se falhar o 038.1a NÃO fecha)**
Guardião intacto (`preview/server/guardiao.mjs` existe, rota `/guardiao/` responde, guardiao.css/JS, testes do
Guardião passam) + release presente (`ModalConfirme` no `preview.js`/`ui.js`, `sanitize.mjs` existe, `roleOf` por
ID/`OPY_ADMIN_IDS`, fotos em comentários, chat reestruturado, mercado 10 fotos) + 042.x intacto (`/entrar/` e feed
leves, 47 `.webp`, `/api/health` com `GIT_COMMIT`) + gate-baseline verde + os 3 `slice(-N)` do 038.1b intactos
(`caps.mjs` com 50000/10000/100000, `tests/opy/tetos-listas.mjs` 5/5).

**E — Validador adversarial OBRIGATÓRIO** (é aqui que tem valor: 20 blocos estruturais = risco semântico que
suite/mutação não pega). Subagente independente, em worktree próprio, instruído a REFUTAR: sumiu algo do Guardião?
perdeu-se algo do release? algum 042.x regrediu? o 042.4 foi tocado? os 3 `slice(-N)` continuam corrigidos?
2.ª ronda contra o fix se houver achado.

**F — PR, CI, merge, fecho**
Commit nomeado (nunca `git add -A`), push, `gh pr create` para `main`, CI (audit é pré-existente; bypass `--admin`
só se estritamente necessário e com justificativa no log), merge, aprovar `deploy-production` no environment
`production` via API (`gh api -X POST repos/etniassite-jpg/etnias.site/actions/runs/<id>/pending_deployments`),
log em `_logs/UTAC038.1a_SEG*.md`, relatório em `Desktop/UTAC038.1a-RELATORIO.md`, decisão em 3 lugares
(`_logs/`, `_logs/DIVIDA.md`, relatório).

## O QUE NÃO FAZ

- NÃO altera schema do `community.sqlite` (UTAC 039) · NÃO toca `payments.sqlite`/`shipping.sqlite` (039.1) ·
  NÃO troca tetos globais por teto por pessoa (039.2) · NÃO corrige cross-spawn/@vercel/blob (036.3).
- **NÃO toca no 042.4**: worktree principal, `panels.js`, `gate-baseline`, `_logs` do 042.4, nem abre outra sessão
  que escreva em `preview/`, `community.mjs`, `admin.mjs`, `account.mjs`, `conexao.mjs`, `preview.js`, `page.php`.
- NÃO regride o Guardião do Karuan · NÃO regride o 042.x · NÃO perde o release · NÃO usa `git add -A` ·
  NÃO usa `continue-on-error` para esconder falha · NÃO inventa resolução semântica (PARA e escala).
- NÃO abre validador retroativo do 038.1b (decisão do Ramon: fechado com 5 camadas).

## Checklist de entrega

- [ ] `origin/main` medido de novo e `git merge origin/main` feito no `wt-utac038.1`
- [ ] `events.mjs` = da main (`--ours`), com o motivo registado no commit/log
- [ ] 81 blocos resolvidos mantendo ambos (ou escalados em R18 com a decisão registada)
- [ ] C7 + joinedAfter localizados e validados
- [ ] Não-regressão (D) toda verde
- [ ] Validador adversarial aprovado (2.ª ronda se houver achado)
- [ ] PR aberto, CI validado, merge na main, deploy aprovado no environment
- [ ] Fecho nos 3 lugares + pendência `areas.mjs`/eventos de membro no `_logs/DIVIDA.md`
