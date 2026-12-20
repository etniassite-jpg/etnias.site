# UTAC 037 — SEG4 Validador adversarial (registo formal)

Data: 2026-12-18. Validador: subagente adversarial `a80e3b3e510a5c88f`, num worktree descartável próprio (`C:/Users/Moltbot/tmp-utac037-val/wt`), com a `preview/node_modules` em junction para o checkout principal. O worktree foi removido no SEG6.

## Resumo
| Ronda | Base | Veredicto | Achados |
|---|---|---|---|
| 1 | `10cce3b7` (diff `ea196e8b..10cce3b7`) | **APROVADO COM RESSALVAS** | ⚠️ A1, A2, A3 (Frente A falha aberta; o teste não exercita o shell). 6 mutantes sobrevivem: A-M1..A-M5 e B-M2 |
| 2 | `919c6a6e` | **APROVADO** | A1–A3 e B-M2 corrigidos pelo próprio validador; 10/10 mutantes RED; 14/14 nos 2 testes |

- **Commit das correções:** o validador fez `aa075057` no worktree dele, sem push. Entrou no branch como **`2b19e6ea`** (mesmo pai `919c6a6e`; `git diff aa075057 2b19e6ea` vazio). Mexe só nos 3 ficheiros autorizados: `deploy/opy/publicar.sh`, `tests/opy/publicar-rollback-sqlite.mjs` e `tests/opy/follow-events-teto.mjs`.
- **Quem corrige:** a ronda 2 seguiu a regra do Ramon, «quem corrige é o adversário». A spec dizia «validador adversarial (subagente, só leitura)». Fica registado como desvio no SEG6.
- **O que fica aberto sem bloquear:** N4 (o `.depois-<stamp>` é sobrescrito num restauro repetido à mão), N5 (o tmpfs do `/tmp` tem 512 MB; os `deploys/` guardam 7 cópias do banco) e N10 (o `market-v11` inteiro está num único todo; o bug do `joinedAfter`). A guarda do A3 é estática: o teste com o `docker` falso correu à mão e não ficou na suíte.
- **Sondas:** os ficheiros `probe-a.mjs`, `probe-b.mjs`, `sim.sh` e `fk/bin/docker` ficaram no scratchpad da sessão (`…/s/838321386880/scratchpad/u037/seg4/`), que é temporário. Os resultados estão transcritos abaixo.

---

## Relatório do validador (transcrito)

> Só mudou o nível dos títulos, que desceram um. As linhas citadas na ronda 1 (`publicar.sh:59-60`, `:96-97`) são as de `10cce3b7`. Em `2b19e6ea` o backup está em `:61-67` e o check do restauro em `:101-102`.

Worktree `C:/Users/Moltbot/tmp-utac037-val/wt`, destacado em `10cce3b7` (diff `ea196e8b..10cce3b7`). Os testes correram localmente com node v24.14.1. Não houve commit, push, VPS nem edição do checkout principal.
As sondas estão em `C:/Users/Moltbot/AppData/Local/Temp/claude/s/838321386880/scratchpad/u037/seg4/` (`probe-a.mjs`, `probe-b.mjs`, `sim.sh`, `remote-backup.sh` e `remote-restore.sh`, que são o texto remoto expandido).

### Veredicto: **APROVADO COM RESSALVAS**

Hoje o código está correto. Verifiquei a expansão do texto remoto, a ordem do restauro, o journal_mode, a persistência do splice e as constantes da Frente C. A Frente A, porém, **falha aberta** (fail-open): o backup e o check do restauro só falham se o JS correr. E o teste da Frente A não exercita o shell: os meus 5 mutantes de shell sobrevivem.

---

### ⚠️ Achados graves (tratar)

#### ⚠️ A1. O backup falha aberto: `deploy/opy/publicar.sh:59-60`
A decisão «há banco a copiar?» está dentro do JS (`fs.existsSync(a)`), e o shell só confere `test -f $T`. Se o node não receber o script, sai com 0, não cria o `$T`, o `if` salta em silêncio e a publicação segue **sem a cópia do community.sqlite**. Isto acontece se faltar o `-i`, se o ssh passar a `-n` ou se algum comando anterior consumir o stdin. Depois, se o deploy falhar, o restauro salta o bloco sqlite (não há `$D/community.sqlite`), sobe o app com o banco do deploy falho e imprime «banco restaurado da cópia». Isto contraria a afirmação «Sem esta cópia não se publica».
- **Prova:** os mutantes A-M1 (`docker exec -i` → `docker exec`) e A-M5 (`if docker exec … test -f $T` → `if false`) ficam verdes: `ℹ pass 6 ℹ fail 0`.
- **Correção proposta (não aplicada):**
```diff
-docker exec -i casa-opy-opy-1 node --no-warnings - backup /data/community.sqlite \$T
-if docker exec casa-opy-opy-1 test -f \$T; then
+if docker exec casa-opy-opy-1 test -f /data/community.sqlite; then
+  docker exec -i casa-opy-opy-1 node --no-warnings - backup /data/community.sqlite \$T | grep ': integrity_check=ok\$'
+  docker exec casa-opy-opy-1 test -s \$T
```
  O remoto não tem pipefail, por isso o código de saída é o do `grep`. Se o node não correr ou não imprimir `=ok`, o `set -e` aborta. A engine json continua a saltar, mas agora pela presença real do ficheiro em `/data`.

#### ⚠️ A2. O check do restauro passa no vazio: `deploy/opy/publicar.sh:96-97` e o JS em `:53`
(a) Sem `-i`, o `node -` lê um stdin vazio e sai com 0. O `|| { … exit 3; }` nunca dispara (o mutante A-M2 sobrevive).
(b) O modo `check` com um caminho inexistente **cria um banco vazio e responde ok**. O `new DatabaseSync(file)` cria o ficheiro, e o `integrity_check` de um banco vazio dá `ok`.
- **Prova** (`probe-a.mjs`): `check missing 0 …\naoexiste.sqlite: integrity_check=ok created? true`.
- **Correção proposta:**
```diff
-let r;
-try { const db = new DatabaseSync(file); …
+let r;
+if (!fs.existsSync(file) || fs.statSync(file).size === 0) { console.log(file + ': integrity_check=ausente'); process.exit(2); }
+try { const db = new DatabaseSync(file); …
```
```diff
-  docker run --rm -i --user node --entrypoint node -v casa-opy_opy-data:/data casa-opy:antes-${STAMP} --no-warnings - check /data/community.sqlite \
+  docker run --rm -i --user node --entrypoint node -v casa-opy_opy-data:/data casa-opy:antes-${STAMP} --no-warnings - check /data/community.sqlite | grep -q ': integrity_check=ok\$' \
     || { echo 'integrity_check … FALHOU …' >&2; exit 3; }
```
  Dentro das aspas duplas do ssh, o `\$` chega ao remoto como a âncora `$` dentro das aspas simples.

#### ⚠️ A3. O teste da Frente A não protege o shell: `tests/opy/publicar-rollback-sqlite.mjs:84-97`
O teste corre o JS extraído e confere a ordem por `indexOf`. Nenhuma linha de shell é executada. Os 5 mutantes de shell sobrevivem todos (tabela abaixo). Entre eles estão **apagar a comparação sha256** (`:63`) e trocar `exit 3` por `true`: neste segundo caso o restauro segue até ao `up` com um banco que falhou o integrity_check. Os «4 mutantes RED» declarados cobrem o JS e a ordem textual, não o fluxo do bash.
- **Correção proposta** (mínimo textual e, melhor, um teste de comportamento):
```diff
+  assert.match(script, /docker exec -i casa-opy-opy-1 node --no-warnings - backup/);
+  assert.match(script, /docker run --rm -i --user node --entrypoint node/);
+  assert.match(script, /\[ \\"\\\$H\\" = \\"\\\$\(sha256sum \\\$D\/community\.sqlite/);
+  assert.match(restoreBlock, /integrity_check do community\.sqlite restaurado FALHOU[^\n]*exit 3; \}/);
```
  Melhor ainda: um teste que expanda os dois textos remotos (como no `sim.sh`) e os corra com `bash` contra um `docker` falso no PATH, que encaminhe `exec -i … node -` para o `process.execPath` local. Esse teste apanharia o A-M1, o A-M2 e o A-M5.

---

### ℹ️ Notas

- **N1. A expansão está correta** (`seg4/sim.sh` → `remote-backup.sh` e `remote-restore.sh`; `sh -n` e `bash -n` dão ok). `\$T`, `\$D`, `\$H` e `\$x` chegam literais ao remoto, e `${APP}`, `${STAMP}` e `${COMPOSE}` são expandidos localmente. A mensagem do `exit 3` sai como `'… Cópia em '$D'; … /data/community.sqlite*.depois-20261218-101500.'`: o `$D` é expandido pelo remoto entre os pedaços de aspas simples e o `*` fica literal. A captura do STAMP (`:29-34`) não foi tocada.
- **N2. Stdin.** No backup, o `docker exec -i` é o 1.º comando e consome o here-string. No restauro, o `cp`, o `docker tag`, o `compose stop` e os `docker run` sem `-i` não leem o stdin, por isso o `docker run -i` do check recebe o script. Isto foi raciocinado e não medido na VPS.
- **N3. Journal mode e permissões.** A saída do VACUUM INTO tem o cabeçalho 18,19 = `1 1` (rollback journal), enquanto a origem WAL tem `2 2`. O check deixa só o `.sqlite`, sem `-wal` nem `-shm` (`probe-a.mjs`). O `/data` é `chown node:node` (`Dockerfile:16`), e o cp como root é seguido de chown node.
- **N4. `.depois-<stamp>`: `publicar.sh:95`.** Não colide numa execução normal, porque o STAMP é único por deploy. Se o bloco de restauro for corrido de novo à mão, por exemplo depois de um `exit 3`, o `mv` sem `-n` **sobrescreve** o banco «depois» verdadeiro com a cópia restaurada. Proposta: `if [ -e /data/\$x.depois-${STAMP} ]; then echo "já existe"; exit 1; fi` antes do `mv`. Os `.depois-*` também se acumulam no volume.
- **N5. Espaço.** O `/tmp` do opy é tmpfs de 512 MB (`compose.yaml:14`). Um banco acima disso faz o deploy abortar (falha fechada). Os `deploys/` guardam 7 cópias completas do sqlite. Convém vigiar o tamanho. Se o check falhar depois do VACUUM, o `$T` fica no tmpfs.
- **N6. Frente B: persistência.** `probe-b.mjs` parte de 50000 eventos, faz 2 appends no sqlite-store, flush e reabertura: `reopen len 50000 first a2 last novo2 novo1`, com 2 linhas de log. O `splice(0, over)` através do Proxy (`sqlite-store.mjs:258-268`) persiste bem. O teste do construtor só cobre 5001 no sqlite, não o splice no teto: vale a pena acrescentar este caso.
- **N7. Frente B: escritores.** O `grep -rn followEvents preview/` encontra um 3.º escritor, `lgpd.mjs:123`, que reatribui com `filter`. É um apagamento LGPD intencional, não um teto. O teste estático (`follow-events-teto.mjs:68-74`) só vê `= [` em 2 ficheiros, e o B-M2 (um `splice` próprio depois do `appendFollowEvent` em `community.mjs`) sobrevive. Não há teste de comportamento do caminho `community.mjs:2015`.
- **N8. Frente B: aviso.** O aviso «uma vez por processo» funciona (o B-M4, de fronteira `>=`→`>`, fica RED). No teto, cada follow gera 1 linha de log, como foi decidido no R18-B. O `_resetFollowEventsWarn` é um gancho de teste exportado em código de produção (aceitável).
- **N9. Frente C: confirmado no código.** `MAX_IMAGE_BYTES` = 30 MB (`community.mjs:700`). O `MAX_BODY_CHARS` deixa passar 31 MB, e o 413 vem do check de foto (`:761`); o C-M2 (32 MB) fica RED, logo não é um verde falso. A Migração v3 está em `opy-pages-admin.mjs:87-90`, e o C-M1 fica RED nos 2 testes. `GCALL_MAX = 10` (`groupcalls.mjs:8`) e `MAX_MARKET_PHOTOS = 10` (`mercado.mjs:17`). Contei 7 `todo`: chat-races 1, chat 2, coleta 2, market-v11 1, realtime-flows 1. O image-variants usa `skip` e não `todo`. As asserções removidas estão todas declaradas em comentário: `chat.mjs:85-86` (o 404 «Não aceitei» e o aceite) e `chat.mjs:140` (a regra de contatos, que passou para um todo). Em market-products, a troca hub → detalhe é plausível pelo `available: … && stock > 0` (`mercado.mjs:79`), mas não confirmei a fundo o filtro da vitrine.
- **N10. Frente C: alcance dos todo.** O `market-v11.mjs` inteiro (cerca de 200 linhas de asserções, incluindo as que ainda passam) ficou dentro de um único `todo` e deixou de pesar no CI. Está declarado, mas é largo. O todo «mesmo milissegundo» (`chat.mjs:94-97`) documenta um **bug de privacidade real** em `chat.mjs`: o `chat_group_invite` não grava `joinedAfter`. Está fora do escopo pelo R18-C e precisa de um UTAC próprio.
- **N11. R20.** O diff só toca os ficheiros autorizados. Em `community.mjs` muda apenas o import (`:127`) e a linha `:2015`. Os stubs `mediaFile`/`localDataDir` vivem só nos testes. Nada em `_logs/`. Não encontrei nada concebido fora do escopo.

---

### Mutantes independentes

O md5 foi conferido no fim com `md5sum -c`: os 4 ficheiros deram OK e o `git status` ficou limpo. O `data/` não foi criado.

| mutante | teste | resultado | md5 restaurado |
|---|---|---|---|
| A-M1 `docker exec -i … node` → sem `-i` (`:59`) | publicar-rollback-sqlite | **sobrevive** (6/0) | ✅ |
| A-M2 `docker run --rm -i --user node` → sem `-i` (`:96`) | publicar-rollback-sqlite | **sobrevive** | ✅ |
| A-M3 apagar `[ "$H" = … sha256 ]` (`:63`) | publicar-rollback-sqlite | **sobrevive** | ✅ |
| A-M4 `exit 3; }` → `true; }` (`:97`) | publicar-rollback-sqlite | **sobrevive** | ✅ |
| A-M5 `if docker exec … test -f $T` → `if false` (`:60`) | publicar-rollback-sqlite | **sobrevive** | ✅ |
| B-M1 `splice(0, over)` → `splice(-over)` | follow-events-teto | RED (1 fail) | ✅ |
| B-M2 `community.mjs:2015` + `splice` próprio a 5000 | follow-events-teto | **sobrevive** | ✅ |
| B-M3 `over > 0` → `over > 1` | follow-events-teto | RED | ✅ |
| B-M4 `>= WARN_AT` → `> WARN_AT` | follow-events-teto | RED | ✅ |
| C-M1 Migração v3 sempre ativa (`opy-pages-admin.mjs:87`) | group-chat-access / pagina-publica | RED / RED | ✅ |
| C-M2 `MAX_IMAGE_BYTES` 30→32 MB | mentions-community-chat | RED | ✅ |

md5 originais: publicar.sh `f9d7863a…`, account.mjs `931f7778…`, community.mjs `d725c782…`, opy-pages-admin.mjs `5d883bdd…`.

---

### Ronda 2: correções aplicadas pelo adversário

Partiu da base `919c6a6e`. Fiz o commit **`aa075057`** (destacado, sem push), que mexe só nos 3 ficheiros autorizados: `deploy/opy/publicar.sh`, `tests/opy/publicar-rollback-sqlite.mjs` e `tests/opy/follow-events-teto.mjs`.

#### O que mudou
- **A1, `publicar.sh` (bloco do backup):** a condição passou a ser `if docker exec casa-opy-opy-1 test -f /data/community.sqlite; then`. Dentro dela, o `docker exec -i … backup … | grep ': integrity_check=ok\$'` e o `docker exec … test -s \$T` são obrigatórios. Se não houver banco (engine json), o `else` escreve no log `sem /data/community.sqlite (engine json): só o community.json`. O `if test -f \$T` desapareceu.
- **A2, `publicar.sh` (JS e restauro):** o `check` sai com `exit 2` e `integrity_check=ausente ou vazio` se o ficheiro não existir ou tiver 0 bytes, por isso já não cria um banco vazio. O check do restauro passou a `… - check /data/community.sqlite | grep -q ': integrity_check=ok\$' || { …; exit 3; }`.
- **A3, `publicar-rollback-sqlite.mjs`:** entrou o teste novo «guardas do shell», com o bloco do backup (`-i`, grep e `test -s`), a linha do sha256, a proibição do `test -f \$T` e a linha do check do restauro (`-i`, grep e `exit 3`). O teste do check passou a cobrir também o ficheiro ausente (exit 2, sem criar o ficheiro) e o ficheiro de 0 bytes.
- **B-M2, `follow-events-teto.mjs`:** a guarda passou a apanhar `followEvents` reatribuído (`=` mas não `==`) e `.splice`, `.slice`, `.shift`, `.pop`, `.filter` e `.length =` em `account.mjs` e em `community.mjs`.

#### Revalidação
- `bash -n deploy/opy/publicar.sh`: ok. A expansão do restauro voltou a ser simulada (`seg4/fk/sim2.sh`) e o `sh -n` deu ok. A linha remota fica `… check /data/community.sqlite | grep -q ': integrity_check=ok$' || { echo '…Cópia em '$D'…depois-20261218-101500.' >&2; exit 3; }`.
- `node --test tests/opy/publicar-rollback-sqlite.mjs tests/opy/follow-events-teto.mjs`: **14/14 pass, 0 fail**.
- **Teste de comportamento com um `docker` falso** (`seg4/fk/bin/docker`, que corre o texto remoto expandido com o bash):

  | caso | resultado |
  |---|---|
  | engine sqlite | cópia feita, `integrity_check=ok`, sha256 igual, exit 0, `$T` removido |
  | engine json | ramo `else`, exit 0 |
  | stdin vazio (o A-M1 real) | **exit 1**, sem cópia (antes passava em silêncio) |
  | banco corrompido | exit 1 |

#### Mutantes da ronda 2
O md5 foi conferido no fim com `md5sum -c`: os 4 ficheiros deram OK e não foi criado nenhum `data/`.

| mutante | teste | resultado | md5 restaurado |
|---|---|---|---|
| A-M1 `docker exec -i … node` → sem `-i` | publicar-rollback-sqlite | RED (1 fail) | ✅ |
| A-M2 `docker run --rm -i --user node` → sem `-i` | publicar-rollback-sqlite | RED | ✅ |
| A-M3 apagar a comparação sha256 | publicar-rollback-sqlite | RED | ✅ |
| A-M4 `exit 3; }` → `true; }` | publicar-rollback-sqlite | RED | ✅ |
| A-M5 `if docker exec … test -f /data/community.sqlite` → `if false` | publicar-rollback-sqlite | RED | ✅ |
| A-M6 tirar o `\| grep … integrity_check=ok` do backup | publicar-rollback-sqlite | RED | ✅ |
| A-M7 tirar o `\| grep -q … integrity_check=ok` do restauro | publicar-rollback-sqlite | RED | ✅ |
| A-M8 apagar a guarda `existsSync`/0 bytes do check | publicar-rollback-sqlite | RED | ✅ |
| A-M9 `test -s \$T` → `true` | publicar-rollback-sqlite | RED | ✅ |
| B-M2 `splice` próprio a 5000 em `community.mjs:2015` | follow-events-teto | RED | ✅ |

#### Veredicto final: **APROVADO**
Os ⚠️ A1, A2 e A3 ficaram corrigidos e foram revalidados, e os 10 mutantes (os 9 de shell/JS e o B-M2) estão todos RED. As notas ℹ️ continuam abertas, sem bloquear:
- N4: o `.depois-<stamp>` é sobrescrito se o restauro for corrido de novo à mão.
- N5: o tmpfs do `/tmp` tem 512 MB e os `deploys/` guardam 7 cópias do banco.
- N10: o `market-v11` inteiro está num único todo, e o `chat_group_invite` não grava `joinedAfter` (bug de privacidade, precisa de um UTAC próprio).

A guarda do A3 é estática: o teste com o docker falso foi corrido à mão e não ficou na suíte.
