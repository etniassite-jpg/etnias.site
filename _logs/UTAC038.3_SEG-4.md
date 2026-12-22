# UTAC 038.3 — SEG-4: validador adversarial — 2026-12-21

Subagente separado, só de leitura, 2 rondas. **Veredito nas duas: APROVADO COM RESSALVAS**, sem bloqueantes nem maiores.
As correções da ronda 2 foram provadas por teste e mutação, sem 3.ª ronda.

| achado | severidade | destino |
|---|---|---|
| M1: JSON com mais de 1000 níveis fazia falhar a escrita | menor | corrigido: grava, e a linha sai das tabelas |
| M2: `readCore` diverge entre SQL e JSON em casos de borda | menor | erro do SQL recua para o JSON; filtros inválidos recusados; o resto documentado em `core-tables.mjs` |
| M3, M4: mutações que os testes não apanhavam | menor | testes novos |
| M5: editar um post regrava os seus comentários | menor | aceite: máximo de 60 por post, p50 de cerca de 1,5 ms |
| M6: banco bloqueado no arranque atrasa 5,8 s e a migração fica para o arranque seguinte | info | aceite |
| M7: textos de posts, comentários e mensagens em duplicado no banco e nos backups | info | aceite até à Fase 3; apagar no JSON apaga nas tabelas |
| N1: linha ilegível que voltava a ser legível não regressava | menor | corrigido, com teste nas 4 coleções |
| N2, N4: diferenças do `readCore` por documentar | menor / info | documentadas, menos a escrita de números ≥ 1e21 em campos de texto |
| N3, N5: logs desatualizados e mutações vivas | menor / info | corrigidos |

Resistiu a: 40 processos mortos a meio da migração, 4 processos a migrar ao mesmo tempo, disco cheio, bloqueio preso,
3 000 escritas aleatórias com o código antigo e o novo alternados (nas duas rondas), injeção de SQL e procura de dados privados.

Não verificado pelo validador: imagem alpine, VPS, banco real e a volta automática completa do `publicar.sh`.
