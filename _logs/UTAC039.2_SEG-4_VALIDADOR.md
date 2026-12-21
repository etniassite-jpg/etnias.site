# UTAC 039.2 — SEG-4: validador adversarial — 2026-12-21

## Quem validou

Agente **separado**, contexto próprio, instruído a **refutar**. As duas tentativas de usar o subagente
do Hermes falharam por saldo do fornecedor (`HTTP 402 Insufficient Balance` em `deepseek-v4-flash`;
`deleg_303e0519` e `deleg_8c9ffb66`, ambos em 1,6 s). O validador correu então em **Claude Code CLI**
(`claude -p --model opus`), três rondas: a 1.ª sobre o fix (`4d7920fe`), a 2.ª refuta o fix (`de179893`),
a 3.ª confirma o fecho das ressalvas (`6b3ea2a5`). Read-only; cada ronda deixou o repo em `git status`
limpo (só os `_logs` não rastreados deste UTAC).

## Ronda 1 — `4d7920fe`: APROVADO COM RESSALVAS

Tentou quebrar simetria e ordem com fuzz próprio (20 × 30 000 estados), handler real, SQLite reaberto e
mutações: **não conseguiu** pôr amizade pela metade nem lista acima de 200; ordem preservada. Achados:

| # | gravidade | achado | destino |
|---|---|---|---|
| 1 | menor | 3 mutações sobreviviam (tratar só o 1.º de `keys`; `splice(0,1)` com `over>1`; simetria só na 1.ª cortada); faltavam os casos «quem pediu também no teto» e «lista com vários excedentes» | **fechado** em `de179893` + 2 testes |
| 2 | menor | o log de `friendRequests` dizia `UTAC 038.1b` (texto fixo em `capList`) | **fechado**: `capList` aceita `utac`, `friendRequests` passa `'039.2'` |
| 3 | menor (anterior) | amizades já partidas pelo corte antigo não são reparadas; aceitar um pedido de quem já consta como amigo desfaz a amizade dos dois lados | **pendência** — UTAC próprio |
| 4 | nota | em três condições raras o próprio aceite podia cortar a amizade nova (simétrico) e ainda anunciava «Amizade aceita» | registado |
| 5 | nota | `scripts/opy-import-legacy.mjs` não tem teto (bilateral, mas pode passar de 200) | registado na pendência 3 |
| 6 | nota | aceitar duas vezes desfaz a amizade (alternador, anterior, simétrico) | registado |
| 7 | nota | a aritmética do SEG-3 não fechava (451 vs 435+7+1) | falta o `todo 8` (os ⚠ anteriores); corrigido no SEG-3 |

## Ronda 2 — `de179893` (refuta o fix): APROVADO COM RESSALVAS

Confirmou as 3 mutações da ronda 1 mortas e o log `[friendRequests] … (UTAC 039.2)` / `[adminLog] … (UTAC 038.1b)`.
Sobreviviam 5 mutações novas, todas de cobertura: N1/N2 (`capList` ignora `utac`), N3 (valor por omissão
`'039.2'`), N4 (handler só trata um lado), N6 (amizade nova no início da lista de quem pediu).
Sem PII nas linhas de log. **Fechadas** em `6b3ea2a5` (teste unitário que lê a linha de `capList`; o
handler passou a ter `bia` também com 200 amigos). Reproduzi as 5 em cópia temporária: as 5 morrem.

## Ronda 3 — `6b3ea2a5`: APROVADO COM RESSALVAS (não bloqueia)

Confirmou N1–N4 e N6 mortas (e N4b, X1, X3 novas também). Apontou 3 lacunas de asserção: ordem só
verificada do lado de quem pediu (X2), rótulo do UTAC nas linhas de `capFriends` (X4/X5). **Fechadas**
em `c15c8916` com 3 asserções (`listaAna.at(-1)`, `(UTAC 039.2)` no aviso de 80% e na linha do descarte).
Reproduzi X2, X4 e X5: as três morrem agora.

## Tabela final de mutações (todas mortas)

| mutação | onde | morta por |
|---|---|---|
| `.slice(-200)` de volta no handler | `community.mjs` | teste do handler + teste de fonte |
| simetria sem remoção do outro lado | `caps.mjs` | unitário + handler |
| `lista.length = FRIENDS_MAX` | `caps.mjs` | «saiu a mais antiga, não a mais nova» |
| `keys.slice(0, 1)` | `caps.mjs` | «bia também fica em 200» |
| `splice(0, 1)` com `over > 1` | `caps.mjs` | «acima do teto corta todos os excedentes» |
| simetria só na 1.ª cortada | `caps.mjs` | «uma linha por cortada» |
| `capList` ignora `utac` (descarte / 80%) | `caps.mjs` | teste do rótulo no log |
| omissão de `utac` passa a `'039.2'` | `caps.mjs` | «por omissão continua 038.1b» |
| handler só trata um lado | `community.mjs` | «bia também fica em 200» |
| amizade nova no início (lado de quem pediu / de quem aceitou) | `community.mjs` | `listaBia.at(-1)` / `listaAna.at(-1)` |
| rótulo 038.1b nas linhas de `capFriends` | `caps.mjs` | asserção do aviso 80% e do descarte |

## Veredito final

**APROVADO** — ressalvas das três rondas fechadas com testes; o que resta (achado 3) é anterior a este
UTAC e fica registado como pendência.

## O que o validador não verificou

- A suíte completa (só os ficheiros ligados a `friends`).
- Produção: nenhum validador tem sessão; a prova em produção é a do SEG-5 (health, vigia, smoke).
