# UTAC 042.2.4 — SEG-2 (EXECUÇÃO)

Data: 2026-12-19, 21:15Z–22:10Z. Executor: Hermes Agent (duas sessões: a primeira esgotou o limite de iterações
depois das Frentes A/B/C; esta retomou no fecho). Validador: subagente separado, read-only (SEG-4).
Repo: `etniassite-jpg/etnias.site`. VPS: só por SSH do pipeline (environment `production`, comandos fixos).

Frente A do 042.1 fechada; Frente B (monitor de `authorized_keys`) instalada e provada; Frente C (auditoria +
limpeza) feita; Frente D (OPA) declarada como pendência. Nada aqui foi reexecutado nesta sessão: os números
abaixo vêm dos logs dos runs citados.

## Frente A — fecho do 042.1 (A1 + A2)

| item | o que ficou | prova |
|---|---|---|
| A1 — vigia confere o CSS (`entrar.css`, `preview.css`) | vigia antiga dava ALINHADO com `body{display:none}`; vigia nova dá DIVERGENTE; ficheiro correto dá ALINHADO; produção real dá ALINHADO | provas nos dois sentidos (GATE 8) registadas no SEG-2/SEG-3 do 042.1 |
| A2 — `postcss` 8.5.35 no gerador | `npm audit --omit=dev` = 0 no gerador; bundle de `/entrar/` byte-idêntico ao anterior à subida do postcss | idem |
| entrada em main | PR #15 (`0c8633b6`) com o mesmo conteúdo; PR #16 (`e480f9ad`) é squash vazio sobre o #15 | adenda do SEG-5 do 042.1 (`e1853cf6`) |
| logs do 042.1 versionados | 8 ficheiros (`_logs/UTAC042.1*`), commit `8eebf5d8` + adenda `e1853cf6` | `git ls-files _logs/ \| grep 042.1` |
| gate-baseline | 14 linhas `ok` no log e «gate-baseline: tudo dentro dos limites.» | run do PR #20 (50545755385) |

Os logs do 042.3 (`_logs/UTAC042.3_SEG-1.md`, `_SEG-4.md`) ficaram **untracked** — não entram neste UTAC.

## Frente B — monitor de `authorized_keys`

Instalado na VPS (comandos fixos, executados pelo workflow temporário `aplicar-04224`, run **50542370259**, sucesso):

| peça | valor medido |
|---|---|
| `/usr/local/bin/monitor-authorized-keys.sh` | sha256 `533641a0159aae46e3e80f0dc56fefc2751bdc5214a9ef2d45c08a775559dfec` = blob de `deploy/opy/monitor-authorized-keys.sh` (conferido no run 50545539714: repo e VPS com o mesmo sha) |
| `/etc/opy/monitor-allowlist.txt` | `600`, 2 fingerprints (pipeline `SHA256:dp27w+yQ6RPo/1gs5ihZ1sFSR137yNj/6ucsyeW8DUQ`; gate_self `SHA256:+aJpDUm0/3wxXdSV2z2nL3Gb08Eyq1ZTcqZ/EWQ5L/w`) — `grep -c '^SHA256:'` = 2 |
| `/etc/cron.d/monitor-authorized-keys` | `644`, `*/15 * * * * root /usr/local/bin/monitor-authorized-keys.sh >/dev/null 2>&1` (independe do GitHub) |
| lógica | chave sem `command=` fora da allowlist recebe `restrict,command="/usr/local/bin/gate-deploy.sh"`; o acesso não é retirado; backup `authorized_keys.bak-monitor-<stamp>` antes de escrever; `sshd -t` antes do reload e reposição do backup se falhar; log em `/var/log/monitor-authorized-keys.log` (só fingerprints); alerta em `/var/log/casa-opy-alertas.log` |
| workflow `monitor-authorized-keys.yml` | `workflow_dispatch` apenas; lê o estado por SSH, compara com a allowlist versionada, corre o monitor se preciso e abre/actualiza/comenta a issue; fecha-a quando não há chaves fora da allowlist nem eventos em 24 h |

**Prova (dois sentidos)** — run **50542802798** (`teste-monitor-04224`, sucesso; é este o run que faz a prova de
comportamento): chave ed25519 nova sem opções → o monitor aplicou o gate
(`GATE_APLICADO fp=SHA256:WVCCdJNmVbo5D4kCkyd/Nis2ReYoRqXq00G1e9ZpgqI` no v1 e
`fp=SHA256:oQ2w995tG/UNKd4MY3ZX9HqHp0VcREnDv5oGBVLrnLU` no v2), a chave continuou a autenticar mas
com o caminho passado pelo portão; execuções seguintes = `OK_SEM_ALTERACOES=1` / `alteradas=0` (idempotente);
com a chave portada, o portão aceita só comandos de leitura da sua lista (`docker ps`, `docker compose ps`
responderam) e recusa o resto (`id` e `cat /etc/shadow` → «Operação não permitida neste acesso.»); alerta
escrito em `/var/log/casa-opy-alertas.log`. O run **50542956481** (`monitor-authorized-keys`) foi leitura +
abertura da issue #17 (o `GATE_APLICADO` que imprime vem do log de 24 h, não de uma aplicação nova). O run
**50542564770** (v1 do teste) falhou e foi corrigido em `69cac646` (v2: sem pipes, limpa resto, `set +e`).
O cron `*/15` da VPS correu por conta própria às 21:45:01 e 22:00:02 (`alteradas=0`), fora de qualquer run.

**Desvio declarado (R18-2 do 042.2.4)**: o bloco `schedule` do workflow ficou **comentado**. O environment
`production`, onde vivem os secrets SSH, tem `required_reviewers` — um cron de workflow ficaria eternamente em
`waiting` sem revisor a cada run, e mexer no environment está fora do escopo. A camada que corre sozinha é o
cron da VPS (`*/15`, root). Para reactivar o horário no GitHub basta tirar o revisor do environment
(decisão do operador) e descomentar o bloco.

## Frente C — auditoria de exposição + limpeza

Auditoria só de leitura, run **50542004297** (o run 50541620589 foi a primeira versão, com um YAML quebrado em
`tr` — corrigido em `a6eea3ad`):

| item | achado |
|---|---|
| utilizadores com shell | só `root` (uid 0); `etnias` (uid 997) é `nologin` |
| grupo `docker` | vazio (`docker:x:106:`) |
| crontab de root | inexistente |
| `/etc/cron.d` | `casa-opy-backup`, `casa-opy-monitor`, `etnias` (comentado), `e2scrub_all`, `.placeholder`; depois do run 50542370259 acrescentou-se `monitor-authorized-keys` |
| Docker TCP | ausente — `ExecStart=/usr/bin/dockerd -H fd:// --containerd=/run/containerd/containerd.sock`; só o socket unix `/var/run/docker.sock` (660 root:docker) |
| processos node | `node dist/main` e `node .output/server/index.mjs` correm como root no contentor da app; os 4 processos de `preview/server/video-worker.mjs` e `scripts/opy-preview-server.mjs` correm com **uid 1000** (utilizador `etnias`, `nologin`) |
| sudoers | só `/etc/sudoers.d/90-cloud-init-users` (root `NOPASSWD:ALL`, do cloud-init); `README` |
| `authorized_keys` | 5 linhas válidas: 3 antigas com `restrict,command="/usr/local/bin/gate-deploy.sh"`, pipeline `dp27…` e `gate_self` `+aJp…` (esta com `from=127.0.0.1,::1`) |

Limpeza (run 50542370259):

| item | resultado |
|---|---|
| `gate-deploy.sh` | actualizado com `--no-devices --no-specials` (rsync confinado à gaiola, `args=(… --no-devices --no-specials /in/)`); sha256 `03d702cf35d52f009e1726509840373fab1e688d1340139474ec24e1e8f2e9fc` = blob do repo; backup em `/root/gate-deploy.sh.antes-04224` |
| rsync da gaiola | `chroot /srv/casa-opy-gate/jail /usr/bin/rsync --no-devices --no-specials --version` = 3.5.2 (aceita as opções) |
| `preview.js` velho | removido (408 798 B, sha256 `7ff77c93…`); no run 50545539714 o `ls` confirma `No such file` |
| backups `authorized_keys.bak-*` | saneados de 8 para 2: `authorized_keys.bak-20261219-183423` (307 B, pré-portão) e `authorized_keys.bak-monitor-20261219-214039` (779 B) |
| `authorized_keys` | 5 linhas (3 gated + pipeline + gate_self) |

**Achado fora das frentes (declarado, não tratado)**: `/etc/ssh/sshd_config.d/50-cloud-init.conf` tem
`PasswordAuthentication yes` contra `/etc/ssh/sshd_config.d/00-casa-opy-hardening.conf` (`no`), e
`/etc/ssh/sshd_config:144` tem `PermitRootLogin yes`. O `00-…` põe `PasswordAuthentication no`, mas a ordem
efectiva do `Include` **não foi verificada com `sshd -T`** — não se afirma que está seguro por ordem de
leitura. Pendência de verificação/limpeza registada no SEG-5, fora do escopo deste UTAC.

**Observação de infraestrutura (pré-existente, fora do escopo, não avaliada)**: a listagem de portas do run
50542004297 mostra `coturn` (`turnserver`) em `0.0.0.0:3478`/IP público e `docker-proxy` em `:80`, `:443`,
`:8189`. Nenhuma foi aberta por este UTAC; não faz parte da auditoria pedida (usuários, cron, docker TCP,
sudo, node) e fica registada como observação, não como achado.

## Frente D — OPA Docker authz

**Não instalada.** Fase 2 (R18-5 do enunciado): declarada como pendência no SEG-5. Não houve mudança de
política de autorização do Docker nesta UTAC; o que existe é o que já existia (socket unix, grupo docker
vazio, sem TCP).

## Frente E (deste fecho) — limpeza da chave de teste e dos workflows

Ver SEG-3, secção «Frente A do fecho».
