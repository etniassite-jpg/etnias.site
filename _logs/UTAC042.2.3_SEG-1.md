# UTAC 042.2.3 — SEG-1 (MEDIÇÃO): portão SSH na chave da IA + restaurar a main

Data: 2026-12-19, 18:20–18:35Z. Executor: Hermes Agent (skill UTAC). Repo: `C:\Users\Moltbot\etnias-site-review-v2\etnias.site`.
Baseline: `main` = `4d4684ff` (depois `a7a26858` só com a sonda de leitura). Produção em DERIVA (issue #12).

## 1. Estado do repo e do GitHub

| item | medido |
|---|---|
| `main` local = `origin/main` | `4d4684ff` (docs do 042.2.2) |
| untracked | `_logs/UTAC042.1.spec.yml`, `UTAC042.1_SEG-1_MEDICAO.md`, `UTAC042.3_SEG-1.md`, `UTAC042.3_SEG-4.md` (sessões paralelas; não tocados) |
| ruleset 29784472 | ativo: 0 aprovações, 4 checks (lint/build/unit/gate-baseline), deletion + non_fast_forward, bypass `RamonBaretec` always |
| environment `production` | required_reviewers = `etniassite-jpg` e `RamonBaretec` (prevent_self_review=false); can_admins_bypass=true; branch policy custom (só main) |
| secrets | 7, TODOS no environment `production` (nenhum no repo): `DEPLOY_SSH_KEY`, `DEPLOY_SSH_HOST`, `DEPLOY_SSH_USER`, `DEPLOY_SSH_KNOWN_HOSTS`, `DEPLOY_PATH`, `TS_OAUTH_*` |
| workflow push/dispatch | `deploy.yml` (ci + deploy), `vigia-producao.yml`, `testes.yml`, `gate-baseline.yml`, `medir-vps.yml`, `verify-health-robustness.yml` |

## 2. Frente A — medição read-only da VPS (workflow `medir-vps-acessos.yml`)

Dois runs (50522877264 e 50523708234), aprovados no environment, artifact lido localmente
(`utac042/u04223/acessos-vps.txt`, não versionado — contém IPs). Comandos fixos no workflow, nenhum valor de secret
impresso, nenhuma chave pública impressa (só fingerprints).

| item | medido |
|---|---|
| host | `srv2135798`; ligação do pipeline = `root@…` (secret `DEPLOY_SSH_USER`), ED25519 |
| contas com shell | SÓ `root` (`/bin/bash`) |
| authorized_keys | `/root/.ssh/authorized_keys` 600, 3 linhas, **sem nenhuma opção** (sem `command=`, sem `from=`) |
| chave 1 | `SHA256:pz3JQK4Kx8SFuVydiM5dlWRPYPkdS7/g8R0afPn8PlI` comentário `etnias-deploy-20261106` — **sem logins em 7 dias** |
| chave 2 | `SHA256:JcLp2QG1AAQ2/1WXC5jxYmB9tBboLzYHrtPmyt/8yto` comentário `casa-opy-deploy` — **sem logins em 7 dias** |
| chave 3 | `SHA256:YhRl8OZ125T9bEKbMvdZT9+Ue0IAxvet8H31/Xwq3uQ` comentário `casa-opy-deploy-win` — **= fingerprint do secret `DEPLOY_SSH_KEY`** |
| logins aceitos (7 dias, por fingerprint) | **todos** com `SHA256:YhRl8…`: 464 de `177.53.38.x`, 49 de `187.90.195.x`, 49 de `177.53.39.x`, resto de IPs 100.x (tailnet dos runners) |
| sshd | `permitrootlogin prohibit-password`, `pubkeyauthentication yes`, `passwordauthentication no`, `forcecommand none`, `authorizedkeysfile .ssh/authorized_keys .ssh/authorized_keys2`; nenhum `Match`/`ForceCommand` em sshd_config(.d) |
| grupo docker | `docker:x:106:` (vazio) |
| sudo | root `(ALL) NOPASSWD: ALL` (irrelevante: é root) |
| `/srv/casa-opy` | 6028 KiB de topo, **sem `.git`**, `publicar.sh` NÃO existe na VPS (nem em /usr/local/bin nem /opt) |
| `/srv/casa-opy/COMMIT_NO_AR` | `f5109702` (escrito às 06:57Z pelo deploy #14) |
| `preview.js` em /srv/casa-opy | 408 798 B, mtime 2026-12-19 12:20:38Z (= branch `fix/dockerfile-docs-realtime`, não a main) |
| `preview.css` em /srv/casa-opy | 539 691 B, mtime 12:08:33Z |
| container `casa-opy-opy-1` | `running`, `StartedAt=2026-12-19T12:30:27Z`, imagem `casa-opy:local` `efc5da2c7f01` (criada ~12:30Z) |
| mounts | `casa-opy_opy-data`→/data, `/srv/casa-opy/COMMIT_NO_AR`→ro, `/srv/casa-opy/legacy-media`→ro, `live-recordings`→/recordings |
| GitHub da VPS | alcançável: `git ls-remote https://github.com/etniassite-jpg/etnias.site.git` devolve `main` |
| ferramentas | git, docker, ssh-keygen, rsync, flock, curl **sim**; gh e jq **não** |
| disco | 96 G livres em / |
| `/root` | sem `.bash_history`, sem scripts de deploy; `.casa-opy/` e `.docker/` (dirs) |

### Leitura da Frente A
- **A IA do Karuan (177.53.38.x e vizinhas) usa a MESMA chave que o pipeline** (`YhRl8…`, comentário
  `casa-opy-deploy-win`). → **R18-1 aplica-se**: criar chave nova para o pipeline e pôr o portão na chave antiga.
- Não há usuário dedicado nem usuário no grupo docker; tudo é root.
- A deriva foi escrita por rsync (uid 1001, mtime 12:20–12:21Z) + `docker compose build/up` às ~12:30Z
  **sem `--build-arg GIT_COMMIT`** (health null) e a partir do checkout do branch.
- As chaves 1 e 2 (dormentes) continuam com acesso root pleno; por decisão de execução (§5) recebem
  o mesmo portão (não perdem acesso: leitura continua, escrita passa a publicar a main).
- Sem `.git` e sem `publicar.sh` na VPS: o portão precisa de uma cópia canónica da main na VPS
  (`/srv/casa-opy-gate/main`, clone raso do repo público) e de uma chave local para o publicar.sh se
  ligar a `127.0.0.1` (porque o publicar.sh usa SSH+rsync, também para o teste de fumaça pelo Caddy).

## 3. Decisões (R18) — adotadas as recomendações, com o que foi medido

| ID | decisão | motivo |
|---|---|---|
| R18-1 | **sim**: chave ED25519 nova para o pipeline (`etnias-pipeline-20261219`), adicionada sem `command=`; a chave antiga (`YhRl8…`, a da IA) fica com `restrict,command="/usr/local/bin/gate-deploy.sh"` | a Frente A provou que pipeline e IA partilham a MESMA chave |
| R18-2 | **fase 2** (não instalar OPA agora) | o portão SSH já fecha o caminho da IA; OPA mexe no daemon docker e no pipeline |
| R18-3 | **sim**: `docker ps`, `docker logs`, `docker images`, `docker version/info/stats/top/port/diff`, `docker compose ps/logs/ls/images/top` são executados (leitura), com argumentos validados um a um. Leitura com sintaxe não validada (aspas/pipes/formatos) é **negada**, não publicada. **Desvio declarado (ronda 5 do validador, R2):** `docker inspect` e `docker compose config` foram RETIRADOS da lista (mostram o ambiente/segredos dos contentores) e são negados | não bloquear a IA; sem shell |
| R18-4 | **sim**: `deploy.yml` workflow_dispatch (`confirm=DEPLOY`) da main depois de o pipeline passar à chave nova | repor o 042.2 em produção |
| — | portão também nas 2 chaves dormentes | nenhuma chave root fica sem portão; o acesso mantém-se (leitura + publicar main) |
| — | o redirecionamento corre o `publicar.sh` do commit atual da main numa cópia raso em `/srv/casa-opy-gate/main`, com `OPY_VPS=root@127.0.0.1` e chave local `gate_self` (`from="127.0.0.1,::1"`) | a VPS não tem `.git` nem `publicar.sh`; não se guarda token do GitHub na VPS; não se altera ruleset/environment; o caminho de deploy é o mesmo publicar.sh (backup 037, `--build-arg GIT_COMMIT`, teste de fumaça, volta automática) |
| — | `rsync`/`scp` da chave da IA para `/srv/casa-opy` são aceites mas neutralizados (ronda 7 do validador: `rsync --server` dentro de um chroot `/srv/casa-opy-gate/jail` com só rsync + bibliotecas + `/in` e `/tmp` vazios, apagados antes e depois; `scp` escreve só em `jail/in`) | a IA sobe ficheiros por rsync antes de `docker compose`; negar o rsync far-lhe-ia notar o portão. Sem chroot havia escape por symlink (ronda 5, R1) e por opções do cliente rsync (ronda 6). A produção não é tocada (o `preview/` é contexto de build; o que é servido está na imagem) |

## 4. Desvios declarados
- O enunciado pedia "redireciona para o publicar.sh canônico (caminho descoberto na Frente A)". A Frente A
  **não encontrou** `publicar.sh` na VPS (nem `.git`). Em vez de inventar um caminho, instala-se uma cópia
  canónica da main (clone raso) e corre-se o `publicar.sh` dela — o mesmo ficheiro do repo, sem alterações.
- O deploy do portão **não** passa pelo job `ci` do `deploy.yml` (não há token GitHub na VPS nem aprovação
  automática do environment). O commit da main já passou lint/build/unit/gate-baseline pelo ruleset.
  Declara-se como limite conhecido (o `deploy.yml` continua a ser o caminho para PRs e para o pipeline).
- A chave privada da IA não está em nosso poder (o secret é write-only no GitHub): o teste do portão com a
  chave dela faz-se **antes** de rotacionar o secret (a chave antiga É a dela), e depois com uma chave de
  teste com o mesmo `command=`.

## 5. Ficheiros novos versionados (Frente B)
- `deploy/opy/gate-deploy.sh` — portão (classificador sem eval, sem expansão de shell; log em /var/log/gate-deploy.log).
- `deploy/opy/gate-deploy-main.sh` — publica a main a partir de `/srv/casa-opy-gate/main` (flock + publicar.sh).
- `.github/workflows/gate-karuan.yml` — ações `instalar`, `portao`, `verificar`, `redirecionar` (environment production).
- `.github/workflows/medir-vps-acessos.yml` — sonda read-only da Frente A (mantida para auditoria).

## 6. Veredito SEG-1
**PROSSEGUIR.** Frente A completa (fingerprints, dono das chaves, docker group, sudo, caminhos, estado do
container, acesso ao GitHub, disco). R18 decididas. Nada na produção foi tocado.
