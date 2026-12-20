# UTAC 038.1b — Frente B: os três slice(-N) que apagavam em silêncio (2026-12-19)

Branch: `fix/utac038.1b-tetos` (worktree `../wt-utac038.1b`), base `origin/main` 2347ed80.
Separado do 038.1a (merge) por decisão do Ramon (R18 de 19/12).

## Medição (GATE 1) — antes

- `adminLog` teto 2.000, 7 módulos com a linha `if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);`:
  `admin.mjs:61`, `blogs-admin.mjs:147`, `communities-admin.mjs:275`, `guardiao.mjs:521`,
  `jobs-admin.mjs:151`, `opy-pages-admin.mjs:153`, `rbac.mjs:360`.
- `follows` teto 2.000/pessoa em **dois** sítios: `account.mjs:204` e `community.mjs:2017`
  (o spec só citava `account.mjs:182` — o segundo sítio é desvio declarado, mesma linha de código).
- `conexaoLikes` teto 20.000: `conexao.mjs:755`.

## Correção (GATE 3/5 — um só teto, um só lugar)

Novo módulo `preview/server/caps.mjs` (sem imports → sem ciclo):
- `ADMIN_LOG_MAX = 50000`, `FOLLOWS_MAX = 10000`, `CONEXAO_LIKES_MAX = 100000`.
- `capList(list, max, { name, log })` corta **no lugar** (splice, como o UTAC 037 — o sqlite-store grava a diferença),
  escreve cada descarte no log e avisa a 80% uma vez por processo (`_resetCapWarns()` para os testes).
- `capAdminLog(state)` = `capList(state.adminLog, ADMIN_LOG_MAX, …)`.

Substituições: 7 módulos do adminLog passam a `capAdminLog(state)`; `account.mjs` e `community.mjs` passam a
`capList([...list, toKey|key], FOLLOWS_MAX, { name: 'follows' })`; `conexao.mjs` passa a
`capList(state.conexaoLikes, CONEXAO_LIKES_MAX, { name: 'conexaoLikes' })`.

## Testes — `tests/opy/tetos-listas.mjs` (5 casos)

1. `adminLog`: com 2.000 registos, o `admin.log()` seguinte deixa 2.001 e o 1.º continua lá.
2. `adminLog`: no teto descarta só o mais antigo e escreve `teto de 50000 atingido: 1`; a 80% avisa uma vez.
3. `follows`: aceitar pedido de seguir com 2.000 já na lista → 2.001, 1.º preservado.
4. `conexaoLikes`: 20.000 não perde nada; 100.002 → 100.000 com `teto de 100000 atingido: 2`.
5. Fonte: os 7 módulos importam/usam `capAdminLog` e não cortam `adminLog`; `account.mjs`/`community.mjs`
   não cortam `follows` em 2.000; `conexao.mjs` não corta em 20.000.

Resultado: **5/5 pass**.

## GATE 7 — mutação

Mutação: `ADMIN_LOG_MAX=2000`, `FOLLOWS_MAX=2000`, `CONEXAO_LIKES_MAX=20000` em `caps.mjs` e
`account.mjs` de volta a `[...list, toKey].slice(-2000)`.
Resultado: **5/5 falham** (0 pass). Restaurado dos backups fora do repo → **5/5 pass** de novo.

## Não-regressão

`node --test tests/opy/{admin,blogs,communities,conexao,conexao-geo,follow-events-teto,guardiao,jobs,lgpd,community-integration,tetos-listas}.mjs`
→ 45 testes, **44 pass, 1 fail**. A falha (`lgpd.mjs` — «páginas legais são públicas…») reproduz-se igual
em `origin/main` (6 testes, 5 pass, 1 fail): é pré-existente (precisa do `preview/dist` exportado), não é regressão.

## Não feito aqui (fica no 038.1a)

Estruturação do adminLog em tabela própria e teto por pessoa — são do 039/039.2, fora do escopo.
