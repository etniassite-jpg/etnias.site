# UTAC 044 · SEG-4 · Frente F: testes do PR #95 (23/12/2026)

`tests/opy/utac044-jogos-feed.mjs`, 10 testes. `community.mjs` e `jogos.js` não foram alterados.

- Servidor (handler real): `turiawara_announce` não publica; `turiawara_score_save` guarda o recorde, não o baixa com uma corrida pior e só publica com `manualShare`; `tupan_announce` só publica com `manualShare`, e sem ele não gasta a chave de repetição.
- Cliente (`jogos.js` real): início e fim de partida não fazem pedidos; o botão de convite continua a publicar, e só vindo da origem do jogo.
- Mutação 7/7 RED.

**Observação, por confirmar:** no `turiawara_score_save`, um `matchId` já visto sai antes de olhar para `manualShare`. Se o jogo gravar o recorde e depois partilhar com o mesmo `matchId`, a partilha não aparece. O código do jogo não foi verificado; fica fora deste UTAC.
Isto responde a D-046-10 (acrescentar testes). O `_logs/DIVIDA.md` não foi tocado, por proibição do spec.
