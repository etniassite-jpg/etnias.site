# UTAC 038.1c — SEG-2 a SEG-4 (execução, provas e validador) — 2026-12-21

PR #56, commits `23b1f05c` e `e9d24f4c`, merge `0f01897e` (sem `--admin`).

## O que mudou em `preview/server/chat.mjs`

- `chat_group_invite` volta a gravar `joinedAfter`.
- `afterJoin` é a regra única de leitura para quem entra num grupo: depois da fronteira **e** não antes do `joinedAt`. Usam-na `canRead`, `messagesOf`, a lista de conversas e o contador de não lidas.
- `messagesOf` procura a fronteira uma vez por chamada.

Sem alteração de esquema, de cliente ou de bundle.

## Testes

| prova | resultado |
|---|---|
| `tests/opy/chat.mjs` | 19 testes: 18 pass, 1 todo (decisão de produto «só contatos») |
| `tests/opy/communities.mjs` | 7 pass, com o teste novo do R13 |
| mutações | 9 de 9 apanhadas (o R13 foi mutado à parte e também é apanhado) |
| CI do PR em `e9d24f4c` | lint, build, unit e gate-baseline verdes; `audit` vermelho (036.3, não obrigatório) |
| suíte completa no Windows, em `23b1f05c` | 451 testes, 435 pass, 7 fail |

Das 7 falhas no Windows, 6 repetem-se na `main` sem este PR; a sétima (`video-pipeline`) passa isolada, 4/4. No Linux o `unit` está verde.

## Validador adversarial

- **Ronda 1 (`23b1f05c`): aprovado com ressalvas.** Apontou que o `chat_read` ficava quadrático para convidados, custo introduzido por este PR. Corrigido em `e9d24f4c`.
- **Ronda 2 (`e9d24f4c`): APROVADO.** 1 680 000 comparações entre a regra antiga e a nova de `messagesOf`, 0 divergências. `chat_read` com 20 000 mensagens, metade no grupo: 1 939 ms → 1,1 ms (a `main` anterior dava 3,3 ms).
- Os três tetos e o merge do release foram confirmados na `main` e em `9ca0627e`.
