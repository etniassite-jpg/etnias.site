# UTAC 038.2 — SEG-2: correção

PR #59, commit `c08c0281`, merge `d61f5f89`.

- `groupMessageViews` (`preview/server/chat.mjs`) aplica a cada membro a regra de leitura da API: fronteira `joinedAfter` e `joinedAt`, mensagem ocultada, conta suspensa ou desativada, autor em exclusão. Devolve no máximo três vistas: a de quem escreveu, a que tem a citação legível e a que não tem.
- `realtime/emitter.mjs`: em grupos, `message.created` e `message.updated` vão para `private-user.{id}.chat` de quem pode ler. `private-chat.group_*` fica só com metadados.
- A reação própria de quem agiu deixa de seguir para as outras pessoas.
- `docs/realtime/MOBILE_REALTIME_GUIDE.md`: a tabela de canais diz onde chegam estes eventos.

Sem alteração de esquema, de cliente ou de bundle. As conversas entre duas pessoas continuam no canal da conversa.

**R18:** 1, apagar os branches do 038.1c; 2, PR; 3, não se aplica (vetor ativo); 4, não foi preciso (o filtro por membro é viável).
