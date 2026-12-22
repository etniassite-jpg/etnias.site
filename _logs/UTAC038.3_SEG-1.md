# UTAC 038.3 — SEG-1: inventário e desenho do esquema — 2026-12-21

Baseline: `main` = `e808da7f`, produção = `aac70633` (health ok). Ramo `utac038.3/schema-relacional`.

## 1. Como o banco é usado hoje (muda o desenho)

- O app lê o `community.sqlite` **uma vez**, no arranque, e fica com o estado em memória. Depois só escreve diferenças.
- Por isso «quente/fria» aqui é a frequência de **escrita** no banco e o uso no código, não a de `SELECT`.
- Só o processo `opy` escreve neste arquivo (o `publicar.sh` e o `medir-vps.yml` abrem-no para ler). O `video-worker` não importa o store.
- O enunciado dizia `user_version = 1`. O código **nunca** o grava e o 041.1 só mediu `meta.schema_version = 1`; o
  valor esperado em produção é 0. A migração aceita 0 e 1.

## 2. Chaves e coleções

O código refere 114 chaves de topo (varredura de `state.X` em `preview/server`). Em produção existiam 85 no `kv_root`
no 042.5. Volumes do 042.5:

| onde | coleção | linhas | bytes |
|---|---|---|---|
| list_items | posts | 7 953 | 6 998 175 |
| list_items | accounts | 9 030 | 4 327 726 |
| list_items | dms | 2 260 | 986 900 |
| list_items | followEvents | 5 049 | 570 537 |
| list_items | chatGroups | 34 | 394 081 |
| list_items | communities | 77 | 276 244 |
| map_entries | follows, friends, etnia, chatPreferences, pushSubscriptions, friendRequests | 5 841 | 1 884 165 |
| kv_root | 85 chaves | 85 | 832 677 |

Referências no código (leituras/escritas/módulos), as mais usadas: accounts 159/6/39, posts 84/20/16, pages 64/6/15,
chatGroups 34/20/12, follows 41/3/7, market 31/6/8, dms 27/7/7, adminLog 9/23/11, friends 28/3/6, guardiao 25/1/3,
communities 21/3/7. As restantes ~100 são de um só módulo e quase todas configurações, avisos ou registos.

## 3. Esquema da Fase 1

| tabela | chave | colunas | índices |
|---|---|---|---|
| accounts | id | pos, username, name, status, created_at | username |
| posts | id | pos, author_id, author, text, audience, community_id, page_id, created_at | (author_id, created_at), (community_id, created_at) |
| comments | (post_id, pos) | id, parent_id, author_key, author, text, created_at | (author_key, created_at) |
| dms | id | pos, from_key, to_key, text, reply_to, deleted, created_at | (from_key, created_at), (to_key, created_at) |
| chat_groups | id | pos, name, description, created_by, community_id, event_id, page_id | community_id |

- Senha, e-mail, telefone e sessões **não** são copiados: ficam só no JSON.
- Sem `UNIQUE`, `NOT NULL` nem `REFERENCES` sobre valores do JSON. Uma restrição nova faria falhar escritas que hoje passam.
- Nomes em `snake_case`, como em `payments.sqlite` e `shipping.sqlite`.

## 4. Fases

1. **Este UTAC:** as 5 tabelas, sincronizadas a cada escrita. Nenhuma rota muda de fonte.
2. **UTAC próprio:** rotas a ler por `readCore`; membros de grupo, `communities`, `follows`/`friends`, `followEvents`, `pages`, `market`.
3. **UTAC próprio:** escrita direta nas tabelas e saída do JSON, coleção a coleção; só aí entram FK e `UNIQUE`.

## 5. payments.sqlite e shipping.sqlite (R18-1)

11 e 14 tabelas. Cerca de 240 linhas de SQL em `payments.mjs`, `payments-db.mjs` e `shipping.mjs`.
**Decisão do operador (21/12): ficam separados.** Motivo e condições no SEG-5.
