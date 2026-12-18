# UTAC 041.1 — Medição da VPS (só leitura)

- **Fonte:** workflow `medir-vps.yml`, run 50398340140 (workflow_dispatch, aprovado na UI pelo revisor do ambiente production). Correu a 2026-12-18 22:33:30Z, com o commit 8685a12e. Todos os passos ficaram verdes.
- **Dados brutos:** o artifact `medicao-vps.txt` (369 linhas) não está versionado, porque o repo é público. Fica guardado em `Desktop/01_PROJETOS/Projeto Etniais/RELATORIOS/UTAC041.1-ETNIAS/_logs/`.
- **O que não aconteceu:** nada foi alterado na VPS. O merge do PR #8 levou `[skip actions]` e não houve run do deploy.yml para 8685a12e: o último continua a ser o de 1f3b6fb8.

## Respostas às perguntas do UTAC 041

| Pergunta | Medido |
|---|---|
| Engine ativo | **`OPY_STORAGE_ENGINE=sqlite`** no container `casa-opy-opy-1`, que está Up e healthy. A variável também está definida no `.env` da VPS (o valor não foi lido; o do container é `sqlite`). |
| compose da VPS = compose do repo? | **Sim.** sha256 `e3030261…6e667e08` nos dois. |
| community.json | 13,3 MB (13 945 799 bytes). **Parado desde 2026-12-04 19:01**. |
| community.json.pre-sqlite-backup | 13,3 MB, mesmo tamanho, criado a 2026-12-04 19:02. É a migração automática do sqlite-store.mjs:184-186. |
| community.sqlite | 22,8 MB (5835 páginas × 4096) mais 5,9 MB de `-wal`. `journal_mode=wal`, `quick_check=ok`. |
| payments.sqlite / shipping.sqlite | 220 KB (+ 4,1 MB de wal) / 240 KB (+ 0,25 MB de wal). |
| Volume /data inteiro | 3,6 GB (quase tudo mídia). |
| meta | `initialized=1`, `schema_version=1` |
| Contagens (list_items) | **accounts 9011 · posts 7863 · dms 2190** · followEvents 5000 · communities 77 · chatGroups 33 |
| Contagens (map_entries) | follows 3327 · friends 1628 · friendRequests 297 · chatPreferences 256 · etnia 177 · pushSubscriptions 121 |
| kv_root | 83 chaves. As maiores: guardiao 130 KB · adminLog 110 KB · guardiaoNotices 109 KB · conexaoLikes 77 KB · conexaoPasses 51 KB |
| IDs sintéticos `__idx_` | **0** |
| MariaDB legado | `etnias-db-1` (mariadb:11.4) **Exited (0) há 4 semanas**. O container existe, está parado e nada o reinicia. |
| Backup agendado | Existe `/etc/cron.d/casa-opy-backup`, que cita `opy-backup.sh`. A linha «(nenhum cron…)» que aparece a seguir na saída é um falso negativo: o `grep` devolve rc=2 por causa de um glob sem arquivos. O opy-backup.sh:11 faz tar do volume inteiro, o que inclui o .sqlite e o -wal. |
| Nomes das chaves do `.env` (/srv/casa-opy/deploy/opy/.env) | OPY_ADMIN_USERNAMES, OPY_BEHIND_PROXY, OPY_GEOCODER_UA, OPY_GEOCODER_URL, OPY_PUBLIC_IP, OPY_REALTIME_PROVIDER, OPY_REDIS_URL, OPY_REGISTER_PER_HOUR, OPY_RT_INLINE_WORKER, OPY_SESSION_SECRET, OPY_STORAGE_ENGINE, OPY_STUN_URLS, OPY_TURN_REALM, OPY_TURN_SECRET, OPY_TURN_URLS, OPY_VAPID_PRIVATE_KEY, OPY_VAPID_PUBLIC_KEY, OPY_VAPID_SUBJECT, OPY_WHATSAPP_WAHA_KEY, OPY_WHATSAPP_WAHA_URL, PUSHER_APP_CLUSTER, PUSHER_APP_ID, PUSHER_APP_KEY, PUSHER_APP_SECRET, PUSHER_HOST, PUSHER_PORT, PUSHER_PUBLIC_HOST, PUSHER_PUBLIC_PORT, PUSHER_PUBLIC_TLS, PUSHER_USE_TLS (30 chaves). `/srv/casa-opy/.env` não existe. |

## Conclusão

**A produção já roda em SQLite desde 2026-12-04, por volta das 19:02** (é a hora do `.pre-sqlite-backup`). O `community.json` está parado há 14 dias: é uma cópia velha, não é a fonte de verdade.

## O que muda no plano do UTAC 041

1. **O 039 não é «a migração».** Passa a ser a **normalização das tabelas** (expand-contract por coleção) dentro do mesmo `community.sqlite`. A F0 do plano fica feita.
2. 🔴 **O rollback de dados do deploy não funciona.** O `publicar.sh:32` guarda `community.json` e o `publicar.sh:62` restaura `community.json`, mas o store usa o `community.sqlite` sempre que ele existe (store.mjs:20-23). Hoje um rollback devolve código antigo com os dados atuais, e o «backup de banco» do deploy é um JSON de 04/12. A correção (`VACUUM INTO` / `.backup` do SQLite em vez de `docker cp` do JSON) é **pré-requisito do 039** e entra no UTAC 037.
3. 🟠 **`followEvents` = 5000, exatamente o teto do `slice(-5000)`** (account.mjs:183). O truncamento silencioso já está a apagar eventos antigos. Isto confirma a prioridade do 039.2.
4. **Limpeza (com autorização):**
   - `/data/community.json.b5646ab1-….tmp` (3,6 MB, de 2026-11-09) é o resto de uma escrita atómica interrompida.
   - Há 2 arquivos `community.json.antes-importacao-*` (de 08/11).
   - O container `etnias-db-1` está parado e pode ser arquivado depois de um dump (decisão do Karuan).
5. O tamanho (22,8 MB + 5,9 MB de wal) e as contagens são pequenos: a normalização por coleção não precisa de janela de manutenção longa.

## Ainda não medido

- O conteúdo do `/etc/cron.d/casa-opy-backup` (horário) e a data do último backup enviado ao Blob.
- A contagem de itens das chaves kv_root (só se mediram os bytes).
