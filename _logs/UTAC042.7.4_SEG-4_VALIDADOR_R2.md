# UTAC042.7.4 — SEG-4 · Validador adversarial, ronda 2 (commit a1e0dc93)

**VEREDITO: APROVADO COM RESSALVAS — nada bloqueia o merge.** Agente novo, cópia própria do código.

- A1–A5 da ronda 1 fechados: 9/10 mutantes da R1 mortos na cópia do validador; R17 vivo (declarado).
- 14 mutantes novos: 9 mortos, 5 vivos (N02, N03, N06, N10, N14), nenhum bloqueante.

| achado | severidade | destino |
|---|---|---|
| B1 — comportamento **pré-existente** do servidor, fora do diff deste PR e do #37 | MAIOR | Detalhe comunicado só ao operador (este repositório é público). Tratar no 042.7.4b ou antes. |
| B2 — lida à letra, a frase pode sugerir «Chamada perdida» também em grupo, onde não existe | MENOR | Redação aprovada pelo operador; fica para decisão dele |
| B3 — conta **em exclusão** na lista de quem viu o story não tem teste (só a desativada); o comentário do teste diz as duas | MENOR | 042.7.4b |
| B4 — a parte de grupo da frase só é guardada por uma regex sobre o código-fonte | MENOR | 042.7.4b |
| B5/B6 — N14, N03, N10; CI verde salvo `audit` | INFO | — |

## A `main` andou durante a validação

O PR #40 (`73575b73`, Karuan) entrou às 00:13Z e já está em produção: 1 linha em `deploy/opy/compose.yaml`
(`OPY_ADMIN_USERNAMES` volta a ser repassado ao container). Não toca em nenhum ficheiro deste PR; `preview.js` = 394 852 B.
Trazido para o branch por merge. **O #40 não foi auditado neste UTAC** (fora do âmbito #35–#38).
