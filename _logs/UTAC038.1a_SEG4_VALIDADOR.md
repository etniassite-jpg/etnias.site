# UTAC 038.1a — SEG-4 (VALIDADOR ADVERSARIAL) — 2026-12-19

Validador: subagente independente, contexto próprio, READ-ONLY, instruído a REFUTAR
(12 pontos estruturais; o spec previa 20 blocos — os 12 pontos cobrem: events.mjs, extras.mjs,
R18 A′, marcadores/chaves duplicadas, 042.4, gate-baseline, caps 038.1b, phpMailer, bundle
do /entrar/, símbolos não declarados, testes por ficheiro, consistência git).

## 1.ª ronda — veredicto: **REFUTADO** (1 achado bloqueante; 11 pontos ok)
Ponto 4 falhou: `preview/server/mercado.mjs:111-121` tinha **dois `item:`** no mesmo literal de
`return` (linha 112 = versão de uma linha do release; 113-122 = versão da main) e, dentro do
primeiro, `expiresAt`, `status` e `sold` repetidos duas vezes cada. Só existe no resultado do
merge (main tem um `item:` limpo; release tem um `item:` limpo). Inócuo em runtime (o último
ganha), mas é artefacto de merge e nenhum teste o apanha.

Restantes 11 pontos confirmados com prova: events.mjs = main; extras.mjs byte-a-byte main (linha
130 com `&& !staff.includes(username)`); R18 A′ em rbac.mjs:241-254 + admin.mjs sem envAdmins;
042.4 (calls.js 30000/15000 e gpoll 30000/10000/5000; preview.js refresh 30 s; page.php
?v=20261219v1); gate-baseline 23/23; caps 50k/10k/100k; phpMailer = main; bundle do /entrar/
coerente; 74 .mjs + 48 .js sem erros de sintaxe e 0 imports sem export; testes extras 6/6,
admin 7/7, core-security 12/12, comment-media 1/1, correcoes-gerencia 1/1, chat 13/15 (2 todo
declarados, ficheiro igual à main).

## Fix
Commit `578549c0` — apagada a linha 112 de `preview/server/mercado.mjs` (o `item:` morto do
release). `node --check` passa; mercadoDetail fica com um só `item:`.

## 2.ª ronda
Subagente separado, instruído a refutar o FIX (diff do commit, unicidade de `item:`/chaves,
scan de duplicados nos ficheiros do merge, gate 23/23, saberes-mercado/mega-utac4, HEAD no remoto).
Resultado em `_logs/UTAC038.1a_SEG4_VALIDADOR_R2.md` (ou registo no relatório final).
