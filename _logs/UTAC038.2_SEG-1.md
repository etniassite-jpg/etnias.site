# UTAC 038.2 — SEG-1: vetor e mapa de eventos — 2026-12-21

Escrito com a correção já em produção (`d61f5f89`). Base: produção `0f01897e`.

## O tempo real estava ativo em produção

- A CSP de `https://etnias.site/entrar/` traz `wss://etnias.site`; o servidor só acrescenta esse host quando o provedor Pusher está configurado (`cspConnectHosts`).
- Um WebSocket para `wss://etnias.site/app/<chave inexistente>` recebe do soketi o erro 4001.
- O cliente (`preview/realtime.js`) liga-se sempre que `realtime_config` diz `enabled`.

Não se leu o `.env` nem se contaram as ligações ativas.

## Eventos de chat em `realtime/emitter.mjs` (antes)

| evento | canal | levava texto? | filtro por membro? |
|---|---|---|---|
| `message.created` (envio, resposta) | `private-chat.group_*` | sim, e a citação | **não**: projetado com os olhos de quem enviou |
| `message.updated` (editar, reagir) | `private-chat.group_*` | sim, o texto completo, mesmo antigo | **não** |
| `conversation.updated` | `private-user.*.chat` | só o da mensagem nova | membros |
| `message.deleted`, `message.read`, `typing.*` | `private-chat.group_*` | não | não se aplica |
| `conversation.created`, `channel.access.revoked`, chamadas de grupo | canal pessoal / da chamada | não | não se aplica |
| notificações | `private-user.*.notifications` | não para mensagens de chat | não se aplica |

## Duas falhas

1. Quem entrou depois recebia o texto de mensagens anteriores à sua entrada.
2. O canal do grupo só é autorizado ao subscrever. Quem deixava de ser membro sem aviso (por exemplo, ao sair de uma comunidade ou ser retirado) e mantinha a ligação continuava a receber mensagens novas. Não constava do enunciado; a mesma correção resolve as duas.
