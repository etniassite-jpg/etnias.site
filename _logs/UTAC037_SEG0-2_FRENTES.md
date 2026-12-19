# UTAC 037 — SEG0 a SEG2: frentes B → A → C

Branch `utac037/rollback-followevents-unit`. Commits: B `12b1f9ad`, A `a22f20d6`, C `10cce3b7`. PR #10.

## SEG0 — Frente B: teto do followEvents (R18-B, R18-B2)
- **PoC antes de tocar** (sqlite-store real, 20 transações por braço, A/B intercalado com 45000 eventos):

| Braço | 5000 eventos (p50) | 45000 (p50) | 45000 (p50, 2.ª volta) | 50000 no teto (p50) |
|---|---|---|---|---|
| Reatribuição + `slice` (código antigo) | 8,86 ms | 82,31 ms | 94,92 ms | 131,29 ms |
| `push` no array + `splice` no teto | 1,46 ms | 19,98 ms | 20,08 ms | 27,22 ms |

  → Ficou o push. O custo residual O(N) está no `syncListIncremental` do sqlite-store, que fica fora do escopo (UTAC 039).
- **Correção:**
  - `account.mjs` ganha `appendFollowEvent`, `FOLLOW_EVENTS_MAX=50000`, `FOLLOW_EVENTS_WARN_AT=40000` e `_resetFollowEventsWarn` (para os testes).
  - O `approveFollow` (:183) e o `community.mjs:2015` passam a chamá-la. No `community.mjs`, a outra mudança é o import (:127).
  - Uma lista corrompida (não-array) dá `TypeError` visível e não é trocada por `[]`.
- **Teste bidirecional** em `tests/opy/follow-events-teto.mjs`, 7/7:
  1. o 5001.º evento preserva o mais antigo;
  2. no teto, o descarte aparece no log;
  3. o aviso de 80% sai uma única vez;
  4. lista ausente ou corrompida;
  5. `follow_request_accept` real;
  6. guarda estática para os 2 escritores;
  7. a persistência sobrevive a reabrir o sqlite-store.
- **Mutação (5/5 RED, md5 restaurado idêntico):**

| Mutante | Resultado |
|---|---|
| M1 `approveFollow` volta ao `slice(-5000)` | fail 2 |
| M2 `community.mjs:2015` volta ao `slice(-5000)` | fail 1 |
| M3 descarte sem log | fail 1 |
| M4 teto 5000 | fail 5 |
| M5 lista corrompida vira `[]` | fail 2 |

- **Regressão** (suíte completa local, Windows/Node 24, A/B base `ea196e8b` × depois):
  - base: 177 testes / 33 falhas; depois: 184 / 31;
  - **0 falhas novas**;
  - as 2 a menos são E2E de vídeo instáveis no Windows.
  - O local tem 14 falhas de ambiente a mais do que o CI (não há PHP nem `preview/dist/public`). Por isso a referência é o CI.

## SEG1 — Frente A: rollback do community.sqlite (R18-A)
- **PoC** (`node:sqlite`, local):
  1. O `VACUUM INTO` com o app vivo apanha dados que ainda só estão no WAL. Sai um ficheiro único, `journal_mode=delete`, sem `-wal`.
  2. **Um `-wal` velho deixado ao lado da cópia é reaplicado.** Com o schema do sqlite-store, o banco fica **corrompido**: `integrity_check: wrong # of entries in index idx_list_order`. Por isso o restauro tem de tirar o `-wal`/`-shm`.
  3. Com `PRAGMA query_only=1`, o `VACUUM INTO` falha: não se usa.
  4. O `/tmp` do opy é tmpfs (`compose.yaml:10`, 512m) e o `docker cp` não lê tmpfs. A cópia sai por `docker exec … cat` e confere-se por sha256.
- **Correção** (`publicar.sh`):
  - O heredoc `SQLITE_JS` tem os modos `backup` e `check`, e corre no node da própria imagem, porque não há `sqlite3` na imagem.
  - **Backup:** depois do STAMP e antes do rsync, numa chamada ssh própria (não polui o STAMP), com `umask 077` e verificação do sha256. Se falhar, sai com `exit 1`: «nada foi publicado».
  - **Restauro:** o restauro do JSON fica como estava. Depois: o trio passa a `.depois-<stamp>` (não se apaga), a cópia entra com `chown node`, `check` com o node da imagem `antes-<stamp>`, e só então `up`. Se o check falhar, sai com `exit 3` e o opy fica parado, com os caminhos da cópia e do banco anterior na mensagem.
- **Teste** (`tests/opy/publicar-rollback-sqlite.mjs`, 6/6). Extrai o JS do próprio `publicar.sh`, com CRLF tolerado, e cobre:
  1. backup com o app vivo (dado só no WAL), o app escreve, restauro, `integrity_check=ok`, e **o sqlite-store reaberto lê o estado do ponto de volta**;
  2. controlo: com o `-wal` velho, o resultado não é o ponto de volta;
  3. banco corrompido é recusado, engine json não cria nada, modo inválido sai com 64;
  4. ordem no script: backup antes do rsync, abort, e mv → cp → check → up;
  5. `bash -n`.
- **Mutação (4/4 RED, md5 idêntico):**

| Mutante | Resultado |
|---|---|
| MA1 cópia simples do `.sqlite` | o 1.º teste não a apanhou (o `flush()` fazia `wal_checkpoint(PASSIVE)`, `sqlite-store.mjs:603`); o teste passou a não dar flush, como em produção (5,9 MB de `-wal`), e aí fail 1 |
| MA2 restauro sem tirar `-wal`/`-shm` | fail 1 |
| MA3 check sempre ok | fail 2 |
| MA4 falha da cópia não aborta | fail 1 |

- **Não provado aqui:** a execução real na VPS (ssh, docker). Não há Docker local e o UTAC proíbe o deploy. A primeira execução real será o próximo deploy, ou um rollback simulado pelo operador.

## SEG2 — Frente C: as 19 falhas (R18-C)
| Grupo | Testes | Tratamento |
|---|---|---|
| Duplo do store sem `localDataDir`/`mediaFile` | community-integration, correcoes-gerencia, privacidade, saberes-mercado, mentions-community-chat, pagina-publica | duplo atualizado nos 6 |
| Escondidas atrás do duplo | mentions (foto até 30 MB, `community.mjs:700`), pagina-publica (Migração v3, `opy-pages-admin.mjs:86-90`) | 413 passa a usar 31 MB; config com `requireApprovalMigratedV3:true` |
| Expectativa antiga | market-products (10 fotos; indisponível sai da vitrine e o detalhe confere a reordenação), groupcalls (`GCALL_MAX` 10, +4 pessoas só no teste), chat :82/:174 (adesão imediata, 91d2e84d), group-chat-access (Migração v3) | atualizado |
| Ambiente | image-variants (o CI não tem ffmpeg) | `skip` só quando falta o ffmpeg |
| **todo + pendência** | P1 «grupo só com contatos» (privacidade, 91d2e84d) · P2 **bug real** `chat_group_invite` sem `joinedAfter`: quem entra no mesmo ms vê a mensagem anterior (`chat.mjs:650-653` contra o aceite antigo em `:620`) · P3 realtime-flows `message.created` · P4/P5 coleta §§6-7-14-17 e §§8-12-18-21 (desde b23ffa7e a confirmação é do núcleo Etnias Pagamentos, `payments.mjs:715-738`; o módulo não confirma, `coleta.mjs:349-352`; `applyConfirmedContribution` em `coleta.mjs:463` não tem chamador) · P6 market-v11 (o pedido passa pelo frete e pelo CEP, `shipping.mjs:99`; cada correção revela o requisito seguinte) · P7 chat-races (envio otimista, e90ef6a1) | `{ todo: razão }`; código intocado |

- ⚠️ **Desvio declarado face ao SEG-1.** No SEG-1, o coleta, o market-v11 e o chat-races foram classificados como «expectativa antiga a atualizar». Medidos de perto, não são uma linha velha: são roteiros feitos para fluxos que já não existem (núcleo de pagamentos, frete, envio otimista). Pela regra do R18-C («o que não é teste velho → todo e pendência»), ficaram `todo`. O P2 é um achado novo deste segmento.
- 🧹 **Higiene (HI):** o `coleta.mjs` grava `data/payments.sqlite` no cwd. Apaguei-o à mão duas vezes; não está versionado. Fica registado.
- **Local, ficheiros alterados:** chat+groupcalls 17 pass / 2 todo; mercado+chat-races 3 pass / 2 todo; os restantes verdes. **A prova da C é o CI do PR #10.**

### CI do PR #10 — 1.º run (50410803079, head 10cce3b7)
- **unit: 194 testes · 181 pass · fail 0 · todo 7 · skipped 6**, mas o job saiu com **exit 1**. Era 155/19 no 50404274266.
- Causa medida: o corpo do `todo` do chat-races deixava atividade assíncrona depois do fim (`chat-races.mjs:26`, «generated asynchronous activity after the test ended»), e o `node --test` marca o processo como falhado.
- Correção `919c6a6e`: esse teste passou de `todo` a `skip`, com a mesma razão. Controlo positivo local: `node --test tests/opy/chat-races.mjs` dava rc=1 antes e rc=0 depois.
- Fica: 6 pendências `todo` e 1 `skip` (P7). O audit continua vermelho, como já estava (fora do escopo). lint ✅ build ✅.
