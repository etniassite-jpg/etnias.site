# UTAC 038.1a — SEG-4 RONDA 2 (refutação do FIX) — 2026-12-19

Validador: subagente independente, contexto próprio, READ-ONLY, instruído a REFUTAR o fix.

## Veredicto: **APROVADO**
- `578549c0`: 1 pai (`7d39197d`, só docs), toca 1 ficheiro — `preview/server/mercado.mjs`, 1 linha removida
  (0 adições). A linha apagada era o `item:` de uma linha (versão do release), com `expiresAt`/`status`/`sold`
  repetidos. `node --check` OK.
- `marketDetail` (103-124): um único `item:` (literal 112-121, 26 chaves), os 3 campos uma vez cada.
- Scan AST (acorn) de chaves duplicadas em 122 ficheiros (`preview/server/*.mjs` + `preview/*.js`): **0 grupos**.
  Contraprova do scanner: na versão pré-fix acusa exactamente 4 grupos (`item`, `expiresAt`, `status`, `sold`).
  Alargado a `preview/**` (270 ficheiros): só hits em `preview/dist/` (resíduo de build local, gitignored).
- Inocuidade: todas as 17 chaves do objeto removido existem no sobrevivente (o segundo literal já as
  sobrescrevia) — remoção de código morto, sem regressão possível.
- gate-baseline: 23 ok / 0 falhas. `saberes-mercado` 2/2. `mega-utac4` 5 testes, 2 pass, 3 fail (as 3 já
  declaradas: mercado 10 fotos 409≠200, eventos 404, pagamentos TypeError) — sem mudança.
- Observação: `preview/dist/` (gitignored, mtime 21:20) ainda tem cópias obsoletas de `server/mercado.mjs`,
  `admin.mjs` e `communities.mjs` — regenerar/limpar antes de arrancar prévia local.

## Depois desta ronda
A main avançou (PR #23, `57284d37`: `jogos.js`/`jogos.css` + bundle) → merge resolvido em `35059944`
(`page.php` com jogos + estrutura do release; `export-opy-preview.php` união; `community.mjs` whitelist
com `filmeActions`/`paymentActions` + `tupan_*`/`turiawara_*`; bundle regenerado). gate-baseline 23/23 de novo.
