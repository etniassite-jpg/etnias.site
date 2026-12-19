# UTAC 037 — SEG6 Fecho

**Estado: FECHADO.** As 3 frentes estão entregues, validadas e em produção. O merge é `ee8d3f17` (PR #10), o deploy é o run 50413892159 e o health responde `{"ok":true,"commit":"ee8d3f17"}`.

## Entregas
| Frente | Entrega | Prova | Estado |
|---|---|---|---|
| **B**: teto do followEvents | `account.mjs`: `appendFollowEvent` (:185), `FOLLOW_EVENTS_MAX=50000` (:181) e `FOLLOW_EVENTS_WARN_AT=40000` (:182). Os 2 escritores chamam-na: `account.mjs:205` (aprovar pedido) e `community.mjs:2015` (seguir direto). O evento entra por push no array; o descarte no teto e o aviso de 80% vão para o log | `follow-events-teto.mjs`. Executor: M1–M5 RED. Validador: B-M1, B-M3 e B-M4 RED; o B-M2 sobreviveu na ronda 1 e ficou RED na ronda 2. PoC: 82–95 ms → 20 ms por follow com 45000 eventos | ✅ |
| **A**: rollback do community.sqlite | `publicar.sh`. **Backup:** `VACUUM INTO` via `docker exec -i … node` (:61-67), com `integrity_check=ok` obrigatório (grep), `test -s` e sha256; se falhar, sai com `exit 1` e não publica. **Restauro:** o trio passa a `.depois-<stamp>`, a cópia entra, o check com o node da imagem `antes-<stamp>` exige `integrity_check=ok` e só então `up`; se o check falhar, `exit 3` com o opy parado (:98-102). O modo `check` dá `exit 2` com o ficheiro ausente ou vazio (:54) | `publicar-rollback-sqlite.mjs`. Executor: MA1–MA4 RED. Validador: A-M1 a A-M9 RED na ronda 2 e `docker` falso. **Produção:** o backup correu no deploy 50413892159 (`community.sqlite guardado: 22M, integrity_check=ok, sha256 igual`) | ✅ backup provado em produção · ⚠️ restauro provado só localmente |
| **C**: 19 falhas do unit | Duplo do store, constantes e Migração v3 atualizados. Image-variants passa a `skip` sem ffmpeg. 6 `todo` e 1 `skip` com a razão escrita; código de produção intocado | CI 50412487877 (`2b19e6ea`): **195 testes, 182 pass, 0 fail, 6 todo, 7 skipped**, exit 0. Na main (50413892150): igual | ✅ |

## Decisões R18 aplicadas
| Decisão | O que se decidiu | Como ficou |
|---|---|---|
| **R18-B** | Teto de 50000 numa constante única, aviso a 80% uma vez por processo, todo descarte no log, schema intocado | ✅ `FOLLOW_EVENTS_MAX` e `FOLLOW_EVENTS_WARN_AT`; `console.warn` no descarte e aos 40000; `_resetFollowEventsWarn` só para os testes |
| **R18-B2** | Autorizado alterar `community.mjs:2015`; os 2 escritores usam a mesma função | ✅ `community.mjs` muda só o import (:127) e a linha :2015. O validador confirmou-o (N11) |
| **R18-A** | `VACUUM INTO` via `docker exec casa-opy-opy-1 node` + `integrity_check` para `deploys/<stamp>/community.sqlite`. Restauro: parar, tirar o -wal/-shm, copiar, check, subir | ✅ Igual. O `/tmp` do opy é tmpfs e o `docker cp` não o lê, por isso a cópia sai por `docker exec … cat`, com sha256 |
| **R18-C** | Atualizar os testes ao comportamento atual (incluindo o duplo e o stub); image-variants salta sem ffmpeg; «grupo só com contatos» e realtime-flows como `todo` (**2 todo**), declarados pendência | ✅ com desvio: ficaram **6 todo e 1 skip**, não 2 todo (ver o desvio 2) |

## Pendências declaradas (código intocado; marcadas no teste)
| # | Pendência | Marca | Onde | Natureza |
|---|---|---|---|---|
| 1 | O `chat_group_invite` não grava `joinedAfter`: quem entra no grupo no mesmo milissegundo vê a mensagem anterior | todo | `chat.mjs:650-653` contra o aceite antigo em `:620` | 🔴 **bug real de privacidade**, precisa de UTAC próprio |
| 2 | A regra «grupo só com contatos» foi removida em 91d2e84d | todo | `tests/opy/chat.mjs` (o antigo `:138`, 403) | decisão de produto/privacidade (operador) |
| 3 | realtime-flows: o `message.created` não chega ao canal do DM logo a seguir ao `dm` | todo | `realtime/`; o `emitter.mjs:145` ainda publica | possível bug, fora do escopo |
| 4 | 2 testes do coleta assumem confirmação imediata; desde b23ffa7e quem confirma é o núcleo Etnias Pagamentos | 2 todo | `coleta.mjs:349-352`, `payments.mjs:715-738`; `applyConfirmedContribution` (`coleta.mjs:463`) não tem chamador | teste a reescrever |
| 5 | O roteiro market-v11 não conhece o frete nem o CEP obrigatório | todo | `shipping.mjs:99`; o ficheiro inteiro está num único todo (N10) | teste a reescrever |
| 6 | O chat-races não conhece o envio otimista (e90ef6a1) | skip | o corpo do todo deixava atividade assíncrona e derrubava o exit code (`chat-races.mjs:26`) | teste a reescrever |

As 6 pendências correspondem a 7 marcas (6 todo e 1 skip), porque o coleta tem 2.

**Notas do validador abertas, sem bloquear:**
- **N4:** num restauro repetido à mão, o `mv` sem `-n` sobrescreve o `.depois-<stamp>`.
- **N5:** o tmpfs do `/tmp` tem 512 MB, e os `deploys/` guardam 7 cópias completas do banco (22 MB hoje). Convém vigiar.
- **A3:** a guarda é estática. O teste com o `docker` falso não ficou na suíte.

**O que não se provou:**
- O restauro real na VPS, que só corre num deploy falho ou num rollback simulado pelo operador.
- O audit continua vermelho, como já estava antes deste UTAC.

## Desvios registados
1. **HI5 (60 min) excedido.** Já constava da ressalva da spec: só o SEG-1 gastou ~40 min, e houve 3 frentes com validador em 2 rondas.
2. **A classificação da C mudou entre o SEG-1 e o SEG2.**
   - No SEG-1, o coleta, o market-v11 e o chat-races eram «expectativa antiga a atualizar». Medidos de perto, são roteiros de fluxos que já não existem, por isso ficaram `todo`/`skip` pela regra do R18-C.
   - O R18-C previa 2 todo. O resultado final tem 6 todo e 1 skip.
   - O P2/pendência 1 (`joinedAfter`) é um achado novo do SEG2.
3. **O chat-races passou de todo a skip** (`919c6a6e`). O todo corria o corpo, que deixava atividade assíncrona, e o `node --test` saía com 1 mesmo com fail 0.
4. **O validador fez commit.** A spec autorizava um «validador adversarial (subagente, só leitura)». Na ronda 2 seguiu-se a regra do Ramon, «quem corrige é o adversário»: o validador corrigiu A1–A3 e B-M2 em `aa075057`, que entrou como `2b19e6ea` (árvore idêntica). Tocou só nos 3 ficheiros autorizados.
5. **O fecho trazia contagens erradas.** O enunciado dizia «7 todo, 6 skip», mas o CI final mede 6 todo e 7 skipped. Esse era o número do 1.º run (`10cce3b7`). Vale o medido (SEG5).
6. **Mutante MA1 (Frente A).** Na 1.ª volta sobreviveu, porque o `flush()` do teste fazia checkpoint do WAL. O teste passou a não dar flush, como em produção, e o MA1 ficou RED (SEG1).
7. **Higiene.** O teste do coleta grava `data/payments.sqlite` no cwd. Foi apagado à mão no SEG2, e o worktree base ainda tinha um `data/`, que saiu com a limpeza. Não está versionado.

## Limpeza (SEG6)
- **Worktrees temporários removidos:**
  - `C:/Users/Moltbot/tmp-utac037-val/wt` (validador, `aa075057`);
  - `C:/Users/Moltbot/tmp-utac037-base/wt` (baseline `ea196e8b`, com `data/`);
  - `C:/Users/Moltbot/tmp-utac037-poc` (pasta com o `poc_mock.txt` da PoC do SEG-1; o worktree dela já tinha sido removido).
- **Junctions antes de remover.** Os dois worktrees tinham `preview/node_modules` em **junction** para o node_modules real do checkout principal, e `tests/node_modules` em symlink. Tirei primeiro os links (`rmdir` da junction e apagar o symlink sem alvo), confirmei 0 reparse points e só depois corri `git worktree remove --force` e `git worktree prune`.
  - O node_modules real ficou intacto: 522 entradas a profundidade 3, antes e depois.
- **Preservados:** o checkout principal e os worktrees `wt-design-system`, `wt-fundacao`, `wt-homologacao`, `wt-integration` e `wt-medir-vps`.
- O branch `utac037/rollback-followevents-unit` (local e remoto) não foi apagado: está mergeado e fica para decisão do operador.

## Commits do UTAC 037
`12b1f9ad` (B) · `a22f20d6` (A) · `10cce3b7` (C) · `919c6a6e` (fix chat-races) · `2b19e6ea` (validador) → merge `ee8d3f17` (PR #10). Os logs entram na main num commit com `[skip actions]`.

## Próximos UTAC sugeridos (não abertos aqui)
- O bug de privacidade do `joinedAfter` (pendência 1).
- Decidir a regra «só contatos» (pendência 2).
- O realtime-flows (pendência 3).
- Reescrever os roteiros do coleta, do market-v11 e do chat-races (pendências 4–6).
- O UTAC 039 (normalização do schema), que também resolve o custo O(N) do `syncListIncremental`.
