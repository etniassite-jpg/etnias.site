# UTAC 042.2.3 — SEG-2 (EXECUÇÃO): portão SSH na chave da IA + restaurar a main

Data: 2026-12-19, 18:20–18:50Z. Executor: Hermes Agent. Commits em `main`: `39790011` → `a7a26858` → `fb7f3235`
→ `ce5299f9` → `5229ce31` → `2a3bdad0` (todos `[skip actions]`, exceto o deploy manual da main).

## Frente A — descoberta (read-only) ✔
Workflow `medir-vps-acessos.yml` (comandos fixos, sem input livre, sem imprimir chaves; só fingerprints).
Runs `50522877264` e `50523708234` (aprovados no environment). Resultado em `_logs/UTAC042.2.3_SEG-1.md` §2.
Achado decisivo: **a IA do Karuan e o pipeline usam a MESMA chave** (`SHA256:YhRl8…`, comentário
`casa-opy-deploy-win`); 464 logins em 7 dias de `177.53.38.x` (mais `187.90.195.x`, `177.53.39.x`) com essa chave.
Só `root` tem shell; `authorized_keys` com 3 linhas sem opções; sem `.git` e sem `publicar.sh` na VPS.

## Frente B — portão SSH ✔
Ficheiros: `deploy/opy/gate-deploy.sh`, `deploy/opy/gate-deploy-main.sh`, `.github/workflows/gate-karuan.yml`.

**gate-deploy.sh** (instalado em `/usr/local/bin`, 755, sha256 `4183ce51…`): lê `SSH_ORIGINAL_COMMAND`,
`set -f`, `LC_ALL=C`, sem `eval`, sem expansão de shell; classifica com regex ancoradas e `exec` de arrays:
| comando | decisão |
|---|---|
| `docker ps/logs/inspect/images/version/info/stats/top/port/diff`, `docker image/container ls`, `docker compose ps/logs/config/ls/images/top` (só tokens `[A-Za-z0-9._/@:=+,-]+`, prefixo opcional `cd /srv/casa-opy… &&`) | executa o comando pedido (leitura) |
| leitura com sintaxe fora da lista (aspas, `{}`, `;`, pipe, formatos) | **nega** (não publica) |
| todo o resto de `docker`/`docker-compose` (compose up/down/build/restart, run, create, start, rm, build, exec, …) | **redireciona** para `gate-deploy-main.sh` |
| `rsync --server … /srv/casa-opy…` e `scp -t /srv/casa-opy…` | aceita e **reescreve o destino** para `/srv/casa-opy-gate/upload/…` (quarentena; valida caminho sem `..`, opções por lista fechada) |
| qualquer outro comando | nega com mensagem genérica (`Operação não permitida neste acesso.`) |
Registo em `/var/log/gate-deploy.log` (600): data, IP do cliente, classe, decisão, rc (nunca o comando).

**gate-deploy-main.sh**: `flock` em `/run/gate-deploy.lock`, `git fetch --depth 1 origin main` + `reset --hard`
na cópia `/srv/casa-opy-gate/main`, e `bash deploy/opy/publicar.sh` com `OPY_VPS=root@127.0.0.1`,
`OPY_SSH_KEY=/root/.ssh/gate_self`, `OPY_SITE=https://etnias.site`, `OPY_SKIP_TESTS=1`.

**Instalação** (`gate-karuan.yml`, ação `instalar`, run `50524258091`, chave antiga):
- backup de `authorized_keys` (3 cópias `.bak-20261219-183423/183712/184236`, 600);
- scripts em `/usr/local/bin` (sha256 iguais aos do repo);
- clone raso da main em `/srv/casa-opy-gate/main` (clone = remoto = `fb7f3235`);
- chave local `gate_self` (fp `SHA256:+aJp…`) e `known_hosts` para `127.0.0.1`;
- `authorized_keys` passou a 5 linhas: 3 antigas (sem portão ainda), pipeline nova `etnias-pipeline-20261219`
  (fp `SHA256:dp27w+yQ…`, sem opções) e `gate_self` (`from="127.0.0.1,::1",restrict`).

**Rotação do pipeline** (R18-1):
- chave ED25519 nova gerada fora do repo (`pipeline_nova`, comentário `etnias-pipeline-20261219`);
- secret `DEPLOY_SSH_KEY_NEXT` (environment production) criado 18:35:32Z para provar a chave nova antes de mexer no
  secret do pipeline: run `50524455570` (`verificar`, `usar_proxima_chave=sim`) → root pleno, 5 linhas, clone=remoto. ✔
- secret `DEPLOY_SSH_KEY` substituído em 18:41:58Z; `DEPLOY_SSH_KEY_NEXT` apagado; `known_hosts` não mudou.

**Portão aplicado** (ação `portao`, run `50524564074`, chave antiga; depois de `set +e` no workflow):
- `restrict,command="/usr/local/bin/gate-deploy.sh"` nas 3 chaves antigas; `sshd -t` ok; `systemctl reload ssh` ok;
- estado verificado no run `50524722620`: 3 chaves com `command=gate-deploy.sh,restrict`, pipeline nova
  `sem-opcoes,pipeline-nova`, `gate_self` `from=127.0.0.1,restrict`; `forcecommand none` (o portão é por chave).
- **Testes com a chave ANTIGA (a própria chave da IA)**, run `50524857096`:
  - `docker ps` → saída real, `rc=0`, log `class=docker-read decision=allow`;
  - `docker logs --tail 3 casa-opy-opy-1` → saída real, `rc=0`;
  - `id` → «Operação não permitida neste acesso.», `rc=1`, log `class=others decision=deny`;
  - `ls -la /srv/casa-opy` → negado, `rc=1`;
  - `docker ps --format "{{.Names}}"` → negado, `rc=1`;
  - `docker ps; id` (composto) → `class=docker-write decision=redirect`: publicou a **main** (`main=5229ce31`,
    backup 037 `integrity_check=ok`, `Pronto: 5229ce31 no ar`) e log `rc=0`.

**Defeito encontrado e corrigido (BOULDER, 2 voltas):**
1. `gate-deploy.sh` fazia `exec rsync "${a[@]}"` (o nome do comando ficava como argumento do rsync) →
   o teste de rsync do run `50524857096` falhou (`rc=3`, receiver tentou `change_dir …/rsync`).
   Correção `2a3bdad0`: `exec "${a[@]}"`; reinstalado no run `50525121024` (sha256 `4183ce51…` = repo).
2. Passos de teste com `bash -e` do runner abortavam na primeira negação → `set +e` (`ce5299f9`) e ação
   `testar-antiga` (`5229ce31`).

## Frente C — defesa em profundidade (R18-2) — NÃO FEITA, declarada
Decisão do operador (recomendação adoptada): OPA Docker authz fica para a fase 2. Nota: o grupo `docker` está
vazio e só `root` tem shell; quem tem a chave portada não corre comandos fora da lista do portão, por isso o
caminho da IA está fechado no SSH. Se um dia a IA correr docker **dentro** da VPS (sem SSH), o portão não a
alcança — é a limitação declarada no enunciado.

## Frente D — restaurar a main + testar o gate ✔
1. **Pipeline com a chave nova**: `deploy.yml` workflow_dispatch (`confirm=DEPLOY`), run `50525244412`:
   `ci` (lint + gate-baseline + build + unit) verde e `deploy-production` verde:
   `ponto de volta: 20261219-184509`, `community.sqlite 22M integrity_check=ok sha256 igual`,
   `GIT_COMMIT gravado na imagem do opy: 2a3bdad0`,
   `1:200/200/401/2a3bdad0`, `Pronto: 2a3bdad0 no ar`. Aprovado no environment por RamonBaretec (API).
2. **Redirecionamento com chave de teste** (mesmo `command=`, criada e apagada pelo workflow), run `50525506365`:
   - `docker ps`/`docker logs` → permitidos (`rc=0`);
   - `id`, `cat /etc/shadow` → negados (`rc=1`);
   - `rsync` para `/srv/casa-opy/preview/` → `rc=0` e o ficheiro ficou em
     `/srv/casa-opy-gate/upload/preview/gate-rsync-04223.txt`; `preview da producao com nome gate: (nenhum)`;
   - `docker compose up -d --build` → `main=2a3bdad0`, backup `20261219-184623`, `integrity_check=ok`,
     `1:200/200/401/2a3bdad0`, `Pronto: 2a3bdad0 no ar`, `rc=0`;
   - chave de teste removida: 5 linhas (3 com portão + pipeline nova + gate_self);
     `clone=remoto=2a3bdad0`.
3. **Produção**: `/api/health` = `{"ok":true,"commit":"2a3bdad0"}`; `GIT_COMMIT=2a3bdad0`;
   `COMMIT_NO_AR=2a3bdad0`; `StartedAt=2026-12-19T18:46:32Z`.
4. **Vigia** (run `50525836049`): `HEALTH={"ok":true,"commit":"2a3bdad0"}`,
   `SERVIDO=…/preview.js?v=079df35555v1 385521 B sha256=2ec3837e…`,
   `ESPERADO=preview/preview.js em 2a3bdad0 385521 B sha256=2ec3837e…`, **`VEREDITO=ALINHADO`**.
   A issue **#12** foi fechada pela vigia (comentário de 18:49:12Z).
   O CTA «Ver a abertura» e a ausência de `vid.autoplay=true` são garantidos pelo `gate-baseline` sobre o blob
   `2ec3837e…` (o blob servido é exatamente esse).

## Limitações / ressalvas declaradas
- O deploy do portão **não** passa pelo job `ci` nem pela aprovação do environment (não há token GitHub na VPS):
  corre o `publicar.sh` do commit atual da main; a main é protegida pelo ruleset (lint/build/unit/gate-baseline).
- A cópia `/srv/casa-opy/preview/preview.js` continua com os bytes antigos do branch (408 798 B): **não é usada**
  pelo build nem é servida — o `publicar.sh` envia `preview/dist/public` e o Dockerfile copia `preview/dist/public`
  do clone da main. É resíduo do rsync antigo, igual ao que o pipeline já deixava.
- A IA mantém o acesso SSH pela chave antiga (portão): leitura docker e "subir" (que publica a main).
- `gate-karuan.yml` e `medir-vps-acessos.yml` ficam no repo (dispatch manual, environment production).
- Backups de `authorized_keys` no VPS (`/root/.ssh/authorized_keys.bak-*`, 600) e a chave `gate_self` (local).
- Se a IA/Karuan criar uma chave nova para root, o portão não a apanha (monitorar `authorized_keys`; P-chaves).

## Adenda — ciclo do validador (5.ª e 6.ª rondas)
A 5.ª ronda (validador separado, `utac042/validador04223/RELATORIO_R5.md`) deu **APROVADO COM RESSALVAS**:
R1 GRAVE (a quarentena rsync/scp podia escapar por symlink), R2 ALTA (`docker inspect`/`compose config` expõem o
ambiente dos contentores), R3 MÉDIA (qualquer comando com `docker` publicava a main; `docker ps; id` publicado),
R4 MÉDIA (os workflows de instalação/medição com capacidade root ficavam na main), R5 BAIXA/MÉDIA (`preview.js`
velho em `/srv/casa-opy/preview`), R6 BAIXA (comentário do workflow dizia host mascarado, o artifact mostra o
hostname), R7 BAIXA (higiene: `cd` com `..`, backup do `git status`, backups acumulados).

Correções (commit `2f1aac83`), reinstaladas no run `50526689937` e provadas no run `50526785804`:
- `gate-deploy.sh` (novo sha256 `7afbc366…`): rsync/scp escrevem numa pasta **temporária nova**
  (`/srv/casa-opy-gate/upload/.in-XXXXXX`, 700) com `--no-links --no-devices --no-specials`, apagada por `trap`
  no fim; `inspect` e `compose config` saíram da leitura (negados); comandos docker com metacaracteres de shell
  (`;`, `&`, `|`, crase, `$`, `(`, `)`, `<`, `>`) negados; `cd` de leitura com `..` negado;
- `gate-deploy-main.sh` (sha256 `e5569f26…`): sem o `git status` redundante;
- workflow: ação `limpar` (run `50527463043`) esvaziou a quarentena antiga; os dois workflows
  (`gate-karuan.yml`, `medir-vps-acessos.yml`) **saíram da main** no commit `8d44d17f`; a sonda final
  (run `50527562567`) confirma 5 linhas em `authorized_keys`, scripts iguais ao repo, quarentena vazia,
  `health=2f1aac83`.
- run `50527355134`: vigia **ALINHADO** em `2f1aac83` (preview.js 385521 B `2ec3837e…`).
- Nota: um run da vigia (`50526930187`) deu DIVERGENTE por falha de rede runner→site (P-C5/P-rede) e abriu a
  issue #13; o run seguinte (`50527355134`) deu ALINHADO e fechou a #13. Não era deriva.
