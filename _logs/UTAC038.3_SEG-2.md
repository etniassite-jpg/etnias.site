# UTAC 038.3 — SEG-2: execução — 2026-12-21

| ficheiro | o que faz |
|---|---|
| `preview/server/migrations/0001_normalize_core.sql` | tabelas, índices, carga inicial (`INSERT … SELECT`) e 18 triggers |
| `preview/server/migrations.mjs` | lê o `user_version`, aplica o que falta numa transação, confere contagens, grava o `user_version` |
| `preview/server/core-tables.mjs` | leitura dupla: SQL ou JSON, com o mesmo formato de linha |
| `preview/server/sqlite-store.mjs` | corre a migração ao abrir o banco; `readCore` |
| `preview/server/store.mjs` | `readCore` para o app (SQLite, JSON ou Vercel) |
| `.github/workflows/medir-vps.yml` | `user_version` e contagens, só leitura (autorizado pelo operador em 21/12) |

## Decisões

- **Local do `.sql`:** `preview/server/migrations/` e não `deploy/migrations/`. O `publicar.sh` e o `Dockerfile` só levam
  `preview/server`; em `deploy/` o ficheiro nunca chegaria à produção.
- **Triggers em vez de escrita dupla no código.** Copiar uma vez deixaria as tabelas velhas à primeira escrita. O trigger
  corre na mesma transação e funciona também com o código antigo, se uma volta de deploy o puser sobre o banco migrado.
- **Uma transação** (`BEGIN IMMEDIATE`): o `user_version` é relido já com o bloqueio, e as contagens tabela/JSON são
  conferidas antes do `COMMIT`. Qualquer erro faz `ROLLBACK`.
- **Falha da migração não derruba o app.** O estado vem do JSON, que a migração não altera. O erro fica no log e o
  `readCore` responde pelo JSON.
- **Backup:** o do UTAC 037 corre no `publicar.sh` antes de a imagem nova subir, logo antes da migração.

## O que NÃO muda

`kv_root`, `list_items`, `map_entries` e `meta` ficam byte a byte iguais (há teste). Nenhuma rota usa `readCore` ainda.
