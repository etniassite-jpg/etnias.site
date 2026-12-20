# UTAC 042.2.3 — 5.ª ronda, validador adversarial separado (READ-ONLY)

Data: 2026-12-19 (execução ~18:50–19:05Z). Repo lido: `C:\Users\Moltbot\etnias-site-review-v2\etnias.site`
(main = `2a3bdad0`, working tree limpo nos paths auditados). `origin` = rooseveltsa/etnias.site → renomeado para
`etniassite-jpg/etnias.site` (confirmado: `gh repo view` devolve os dois como o mesmo repo, PÚBLICO, viewer=RamonBaretec WRITE).
Nada foi escrito no repo nem na VPS. Ficheiros temporários só nesta pasta.

## (a) VEREDICTO

**APROVADO COM RESSALVAS** — as 7 afirmações resistem à refutação nos pontos factuais (fingerprints, sha256, runs, ruleset,
environment, health, issue), mas há 1 ressalva GRAVE não declarada (a quarentena rsync/scp não resiste a symlink) e 3 médias.

## (b) Afirmação → veredicto → prova

| # | Veredicto | Prova concreta |
|---|---|---|
| A1 | CONFIRMADO | run **50524722620** (18:38Z) e **50525121024** (18:42Z), secção `authorized_keys (fingerprints e opcoes)`: 5 linhas; `pz3JQK4K…`/`JcLp2QG1…`/`YhRl8…` = `command=gate-deploy.sh,restrict`; `dp27w+yQ6…` = `sem-opcoes,pipeline-nova`; `+aJpDUm0…` = `sem-opcoes,from=127.0.0.1,restrict`. Funcional: **50524857096** (chave ANTIGA = secret antes das 18:41:58Z) `id`→rc=1, `ls -la /srv/casa-opy`→rc=1, `docker ps`/`docker logs`→rc=0 ⇒ `command=` ativo na chave da IA. Chave nova com shell pleno: **50525121024** `USAR=nao` (já era a nova, secret atualizado 18:41:58Z) correu `bash -s -- instalar`; **50525244412** `deploy.yml` fez rsync para /srv/casa-opy e o servido passou a ser o de main ⇒ nova sem `command=`. |
| A2 | CONFIRMADO NO CÓDIGO / **RESSALVA GRAVE** | `deploy/opy/gate-deploy.sh` sha256 **4183ce51…** = repo = VPS (log 50525121024 e 50525506365: `4183ce51… /usr/local/bin/gate-deploy.sh`). Sem `eval`, sem `sh -c`, `set -f`, `exec "${argv[@]}"`, `cd -- "$dir"`; lista fechada de leitura; escrita→`gate-deploy-main.sh` (sha `114dbef0…` = repo) → `publicar.sh` da main. MAS: (i) quarentena é só reescrita de caminho, sem chroot/jail e sem rejeitar symlinks (ver R1); (ii) "nega o resto" não é exato: qualquer comando com a palavra `docker` que não case leitura (ex. `docker ps; id`, `docker exec …`, `docker rm -f …`, `docker compose down`) **publica a main em vez de negar** (confirmado no log 50524857096: `docker ps; id` → `main=5229ce31` + deploy completo; e no meu harness local). |
| A3 | CONFIRMADO | `gh run view 50525244412`: conclusion=success, event=workflow_dispatch, jobs `ci (lint + gate-baseline + build + unit)` success e `deploy-production` success (18:43:23→18:45:23Z); log: `3/5 Enviando 2a3bdad0…`, `GIT_COMMIT gravado na imagem do opy: 2a3bdad0`, `códigos por tentativa … 1:200/200/401/2a3bdad0`, `Pronto: 2a3bdad0 no ar` (ponto de volta 20261219-184509). |
| A4 | CONFIRMADO | run **50525506365** (redirecionar, 18:46Z): chave de teste `fp=SHA256:gxuQW…` `opts=command=gate-deploy.sh,restrict`; `docker ps` rc=0; `docker logs --tail 3 casa-opy-opy-1` rc=0; `id` rc=1 "Operação não permitida"; `cat /etc/shadow` rc=1; rsync → `rc=0` e `quarentena` lista `/srv/casa-opy-gate/upload/preview/gate-rsync-04223.txt`, `preview da producao com nome gate: (nenhum)`; `docker compose up -d --build` → `main=2a3bdad0 … ponto de volta 20261219-184623 … integrity_check=ok … community.sqlite 22M integrity_check=ok sha256 igual … smoke 1:200/200/401/2a3bdad0 … Pronto: 2a3bdad0 no ar`; chave de teste removida (volta a 5 linhas). Gate log: `class=rsync decision=quarantine`, `docker-write redirect rc=0`, `others deny`. |
| A5 | CONFIRMADO | run **50525836049** (vigia): `HEALTH={"ok":true,"commit":"2a3bdad0"}`, `SERVIDO=/assets/preview.js?v=… 385521 B sha256=2ec3837e…8d0`, `ESPERADO=preview/preview.js em 2a3bdad0 385521 B sha256=2ec3837e…8d0`, `COMMIT_NO_AR=2a3bdad0 (identical)`, `VEREDITO=ALINHADO`; `gh issue view 12`: state=CLOSED, stateReason=COMPLETED, closedAt 2026-12-19T18:49:14Z. |
| A6 | CONFIRMADO (um ponto não enumerável) | ruleset 29784472: `updated_at=2026-12-19T04:09:50-03:00` (**07:09:50Z, antes do UTAC começar às 18:20Z**), enforcement=active, regras `pull_request required_approving_review_count=0`, `required_status_checks` = lint, build, unit, gate-baseline, deletion, non_fast_forward — JSON de regras **idêntico** byte a byte ao `_logs/UTAC042.2.2_ruleset.json`; só um ruleset no repo. `current_user_can_bypass=always`. Environment `production`: `updated_at=2026-12-17T06:36:18Z` (não tocado), `can_admins_bypass=true`, `prevent_self_review=false`, required_reviewers = etniassite-jpg + RamonBaretec, `deployment_branch_policy={protected_branches:false, custom_branch_policies:true}`, única política = `main branch`. Secrets: 7 no environment, 0 no repo; `DEPLOY_SSH_KEY 2026-12-19T18:41:58Z`; `DEPLOY_SSH_KEY_NEXT` inexistente. |
| A7 | CONFIRMADO COM RESSALVA DE REDAÇÃO | Todos os logs dos 9 runs e os 2 artifacts `acessos-vps` varridos: **0** ocorrências de `PRIVATE KEY`, `ghp_/gho_/github_pat_`, `password=`/`API_KEY=`/`SECRET=`; host e IP real do VPS (179.66.136.125 / srv2135798) **não** aparecem em nenhum log (mascarados como `***`); artifacts: IPs com último octeto `x`, só fingerprints. MAS: `gate_self` e a chave NOVA do pipeline são tecnicamente chaves root **sem portão** (a primeira só `from=%127.0.0.1,::1`,restrict) — a frase literal "não sobrou chave root sem portão" é falsa; o correto é "nenhuma chave dormente/da IA ficou sem portão". |

## (c) Ressalvas e problemas (por gravidade)

**R1 — GRAVE — a quarentena rsync/scp não é uma fronteira: escapa por symlink.** `gate-deploy.sh` aceita qualquer opção curta
`^-[A-Za-z0-9.]+$` (logo `-a`, `-l`, `-K`, `-e.LsfxCIvu`) e `--exclude=*`, não verifica symlinks em `/srv/casa-opy-gate/upload` e só
faz `mkdir -p` + `exec rsync --server … <dest reescrito>`. Sequência (tudo em duas ligações): (1) `rsync -a` de uma árvore com um
symlink `x -> /usr/local/bin` para `/srv/casa-opy/` → o symlink é criado em `upload/x`; (2) `rsync --server -aK . /srv/casa-opy/x/`
→ `new=/srv/casa-opy-gate/upload/x/`, `mkdir -p` sucede (é link para dir) e o rsync faz chdir/seguir o link e escreve em
`/usr/local/bin` — incluindo sobrescrever o próprio `gate-deploy.sh` ⇒ root pleno na próxima ligação. Idem para
`/srv/casa-opy-gate/main/deploy/opy/publicar.sh` ou `/srv/casa-opy/preview`. Mesmo sem `-K`, o `chdir` do destino segue um
symlink de topo; `-K` só torna o caso dos subdiretórios garantido. `scp -t` tem o mesmo problema (destino por symlink).
**Não reproduzi com rsync real** (não há rsync/WSL neste host; o harness local usa um rsync falso). Confirmado localmente que o
classificador aceita os argv necessários (`--server -aK . <dest>` → reescrito para `…/upload/preview/`, rc=0; `-e.LsfxCIvu`
idem; `--sender` e `..` são negados). Fecho recomendado: correr o rsync/scp server dentro de chroot/jail ou `find -type l` em
upload antes de cada upload, ou negar `-K`/`-l`/`-e*` e apagar o que estiver no upload.

**R2 — ALTA — o portão não protege segredos, só execução.** A leitura permitida inclui `docker inspect` e `docker compose config`,
que devolvem o `.env` de produção interpolado (`OPY_SESSION_SECRET`, `OPY_VAPID_PRIVATE_KEY`, `PUSHER_APP_SECRET`,
`OPY_REDIS_PASSWORD`, `OPY_TURN_SECRET`, …) e o `Env` de qualquer contentor. E não há filtro por contentor: o `docker ps` do
run 50525506365 mostra que a chave portada pode ler `docker logs`/`inspect` de `casa-opy-whatsapp` (waha), `soketi`, `redis`,
`homolog`, `coturn`, `mediamtx`, etc. (host partilhado com outros projetos; logs do waha podem conter conteúdo de mensagens —
risco LGPD). Isto estava decidido em R18-3 como "leitura para a IA trabalhar", mas a consequência (a IA continua a poder
exfiltrar todos os segredos da aplicação e de terceiros no host) não vem declarada como risco aceite. Agravante: o log do
portão grava só `class/decision`, nunca o comando ⇒ exfiltração por leitura não é auditável.

**R3 — MÉDIA — a chave portada (e qualquer comando com "docker") pode forçar deploys de produção à vontade, sem CI e sem
aprovação.** `docker compose down`, `docker rm -f`, `docker exec …` ou até `docker ps; id` não são negados: caem no ramo de
escrita e publicam a main (run 50524857096: `docker ps; id` publicou `5229ce31`). Ou seja: DoS/restart de produção e
churn de backups e imagens sem qualquer aprovação (só `flock -w 900`). O mesmo caminho (`gate-deploy-main.sh`) **não passa pelo
job `ci`** (declarado em SEG-1 §4) e executa `publicar.sh` do commit da main obtido por `git fetch` HTTPS sem verificação de
assinatura.

**R4 — MÉDIA — capacidades root permanentes deixadas no repo.** `gate-karuan.yml` e `medir-vps-acessos.yml` ficam na main
com `environment: production` e a chave root `DEPLOY_SSH_KEY`; `gate-karuan.yml` mantém `instalar` (que acrescenta a
`/root/.ssh/authorized_keys` uma chave pública passada em input, **sem `command=`**), `addtest`/`deltest`, `portao` (reescreve
`authorized_keys`) e `redirecionar`. Além disso o ruleset tem 0 aprovações e bypass `always` para RamonBaretec: qualquer PR
com checks verdes entra sem revisão; a única barreira é a aprovação do environment — que é auto-aprovável
(`prevent_self_review=false`, `can_admins_bypass=true`). Os commits do próprio UTAC (`39790011`…`2a3bdad0`) entraram
diretos na main por bypass, sem PR. Recomendo apagar os dois workflows de teste quando o UTAC fechar (o de medição é
declarado "mantido para auditoria" — regist(r)o o custo).

**R5 — BAIXA/MÉDIA — resíduo de deriva em produção:** `/srv/casa-opy/preview/preview.js` continua a ser o do branch
(`7ff77c93…`, 408798 B) também depois do deploy da main (run 50525506365, secção `producao`), porque o `publicar.sh` não
sincroniza `preview/preview.js` e o Dockerfile não o copia. Não é servido (vigia provou 385521 B = main), é inerte hoje, mas
é um ficheiro de branch dentro da árvore de produção que um build futuro ou um deploy manual pode voltar a apanhar — e foi
exatamente o artefacto da deriva anterior.

**R6 — BAIXA — o artifact "acessos-vps" contradiz o SEG-1:** o cabeçalho do workflow diz "o host sai mascarado no artifact",
mas o artifact tem `host=srv2135798` 41 vezes (uid, `/srv/…`, fingerprints, IPs com último octeto `x`). O repo é **público**,
logo os artifacts também. Não é segredo, mas é uma afirmação do SEG-1 que não se verifica.

**R7 — BAIXA — higiene do portão:** `mkdir -p "$UPLOAD$sufixo"` cria diretórios na quarentena para qualquer caminho válido
(ok); os backups `/root/.ssh/authorized_keys.bak-*` acumulam-se (já 2+ no run 50525121024) com chaves antigas sem portão, 0600;
o `cd /srv/casa-opy<qualquer coisa>` do prefixo de leitura aceita `..` (só afeta comandos docker de leitura); o `git reset --hard`
do `gate-deploy-main.sh` torna o teste `git status --porcelain` seguinte sempre vazio (falso conforto); a verificação mais
recente do estado do portão é das 18:46:41Z — nada depois disso (18:49→ agora) voltou a medir `authorized_keys`/sha dos
scripts.

## (d) O que NÃO consegui verificar

- **R1 na prática**: sem rsync real neste host e sem acesso à VPS (read-only), o escape por symlink é análise de código, não
  reprodução. É a única coisa que separa este veredicto de "limpo em A2".
- **bypass_actors do ruleset**: a REST de hoje **omite** o campo (`bypass_actors` ausente; só `current_user_can_bypass=always`).
  A prova de "só RamonBaretec" é o snapshot `_logs/UTAC042.2.2_ruleset.json` (escrito pelo próprio executor) — não é
  enumeração independente. Idem para a garantia de que o ruleset/environment não mudaram depois das 18:46Z: tenho
  `updated_at` anterior ao UTAC, não um snapshot final meu.
- **Estado atual da VPS**: tudo o que sei de `authorized_keys`, sha dos scripts, `/srv/casa-opy*` e log do portão vem dos
  logs dos runs até 18:46:41Z. Não posso (nem disparei) nova medição; se algo mudou depois, não vi.
- **Conteúdo real de `.env`/`Env`** dos contentores (não li; inferido das chaves `${…}` do `compose.yaml`).
- **Se a IA do Karuan tem ou não conta GitHub com escrita** (irrelevante para o portão mas relevante para R4): só sei os
  colaboradores/PRs; não auditei colaboradores do repo.
