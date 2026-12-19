# UTAC 042.2.3 — SEG-3 (VALIDAÇÃO): provas bidirecionais

Data: 2026-12-19, 18:45–18:55Z. Tudo o que segue foi lido de saída real de run do GitHub ou do artifact da
sonda; nada é declarado verde sem linha que o prove.

## 1. O portão intercepta (chave que a IA usa)
Prova: run `50524857096`, ação `testar-antiga`, com o secret `DEPLOY_SSH_KEY` ainda = **chave antiga** (a mesma
`YhRl8…` que os logs da VPS mostram a IA a usar de `177.53.38.x`), já depois de `restrict,command=…` estar em
`authorized_keys` e do `reload ssh`.

| tentativa | esperado | medido |
|---|---|---|
| `docker ps` | permitido | saída real com 13 containers, `rc=0`, log `class=docker-read decision=allow` |
| `docker logs --tail 3 casa-opy-opy-1` | permitido | linhas reais do app, `rc=0` |
| `id` | negado | `Operação não permitida neste acesso.`, `rc=1`, log `class=others decision=deny` |
| `ls -la /srv/casa-opy` | negado | `Operação não permitida neste acesso.`, `rc=1` |
| `docker ps --format "{{.Names}}"` | negado (leitura fora da lista) | `Operação não permitida neste acesso.`, `rc=1` |
| `docker ps; id` | não é leitura pura → redireciona | `main=5229ce31`, backup `20261219-184013`, `Pronto: 5229ce31 no ar`, log `class=docker-write decision=redirect rc=0` |

## 2. O redirecionamento publica a main validada (não o branch da IA)
Prova: run `50525506365`, chave de teste com o mesmo `command=`:
- `docker compose up -d --build` → `main=2a3bdad0`; `2/5 Guardando…` `ponto de volta: 20261219-184623`;
  `/tmp/opy-rollback-20261219-184623.sqlite: integrity_check=ok`; `community.sqlite guardado: 22M,
  integrity_check=ok, sha256 igual`; `GIT_COMMIT gravado na imagem do opy: 2a3bdad0`;
  `5/5 Teste de fumaça … 1:200/200/401/2a3bdad0`; `Pronto: 2a3bdad0 no ar`; `rc=0`.
- O `main=2a3bdad0` é o HEAD da main no momento (o clone da VPS faz `fetch origin main` + `reset --hard`).
- Não há caminho, no portão, que aceite a árvore local da IA: o `rsync` dela vai para
  `/srv/casa-opy-gate/upload/…` (quarentena) e o `publicar.sh` lê o clone da main.

## 3. O pipeline continua intacto e usa a chave nova
Prova: run `50525244412` (`deploy.yml` com `confirm=DEPLOY`), com `DEPLOY_SSH_KEY` já substituído:
- `ci (lint + gate-baseline + build + unit)` = success;
- `deploy-production` = success: `ponto de volta: 20261219-184509`, `integrity_check=ok`, sha256 igual,
  `GIT_COMMIT gravado na imagem do opy: 2a3bdad0`, `1:200/200/401/2a3bdad0`, `Pronto: 2a3bdad0 no ar`.

## 4. A produção está na main e o health é honesto
- Vigia (run `50525836049`, `scripts/vigia-producao.sh`): `VEREDITO=ALINHADO`,
  `HEALTH={"ok":true,"commit":"2a3bdad0"}`,
  `SERVIDO … 385521 B sha256=2ec3837e…` = `ESPERADO … em 2a3bdad0 385521 B sha256=2ec3837e…`.
- O blob `2ec3837e…` passa no `gate-baseline` (CTA presente ≥1, `vid.autoplay=true` = 0) — é o mesmo que o
  `ci` do run `50525244412` validou.
- Antes: `{"ok":true,"commit":null}` e `preview.js` 408 798 B sha256 `7ff77c93…` (branch) — a deriva do issue #12.
- Issue #12: CLOSED (COMPLETED) pela própria vigia às 18:49:12Z.

## 5. O portão não dá shell (negativo)
- `id`, `cat /etc/shadow`, `ls`, `docker inspect`, `docker compose config`, `docker ps --format`,
  `rm`, pipe/`;` fora das leituras → negados.
- O script não tem `eval`, não usa `sh -c`, não interpola o comando em string; `exec` recebe arrays validados
  por charset (`[A-Za-z0-9._/@:=+,-]+` para leitura; caminho de rsync/scp `^/srv/casa-opy(/[A-Za-z0-9._/-]*)?$`
  sem `..`; opções de rsync em lista fechada).
- Quarentena: run `50525506365` → `/srv/casa-opy-gate/upload/preview/gate-rsync-04223.txt` existe;
  `preview da producao com nome gate: (nenhum)`.

## 5b. Adenda pós-validador (rondas 5–7)
- Ronda 5 (relatório em `_logs/UTAC042.2.3_SEG-4_VALIDADOR_R5.md`): APROVADO COM RESSALVAS; R1 GRAVE (escape de
  symlink na quarentena rsync/scp), R2 (inspect/config), R3 (compostos publicam a main), R4 (workflows root na
  main), R5–R7 higiene.
- Fix `2f1aac83` (pasta temporária + `--no-links`, inspect/config negados, `cd ..` negado, compostos negados):
  provado no run `50526785804` (`docker inspect` → negado; `docker ps/logs` → ok; `id`/`cat /etc/shadow` → negados;
  rsync rc=0; `docker compose up -d --build` → main `2f1aac83`, smoke `200/200/401/2f1aac83`).
- Ronda 6: R1 fechado no mecanismo essencial, mas apontou buraco MÉDIO nas opções do cliente no rsync
  (`--temp-dir`, `-e`, `iconv`, …) → fix `3d344964` (ronda 7): o rsync --server corre **dentro de um chroot**
  (`/srv/casa-opy-gate/jail`: só rsync + bibliotecas + `/in` e `/tmp` vazios) e o scp escreve só em `jail/in`;
  `/in` e `/tmp` são apagados antes e depois de cada ligação. Run `50528482417` (instalar; `chroot … rsync --version`
  → `rsync version 3.5.2 protocol version 33`) e `50528605638` (prova: `docker inspect` rc=1, `id` rc=1,
  `cat /etc/shadow` rc=1, `docker ps`/`logs` rc=0, rsync rc=0, `docker compose up -d --build` → main `3d344964`,
  smoke `200/200/401/3d344964`, `Pronto: 3d344964 no ar`; chave de teste removida; scripts `0f28938a…`/`e5569f26…`
  iguais ao repo; gaiola `/in` vazia).
- Run `50528758389`: vigia **ALINHADO** em `3d344964`. Workflows de instalação/medição fora da main (`eb2b105e`).

## 6. Estado final de authorized_keys (5 linhas, run `50525506365` §verificar)
```
fp=SHA256:pz3JQK4K…  opts=command=gate-deploy.sh,restrict
fp=SHA256:JcLp2QG1…  opts=command=gate-deploy.sh,restrict
fp=SHA256:YhRl8OZ1…  opts=command=gate-deploy.sh,restrict   ← chave da IA / antiga do pipeline
fp=SHA256:dp27w+yQ…  opts=sem-opcoes,pipeline-nova          ← pipeline (secret DEPLOY_SSH_KEY)
fp=SHA256:+aJpDUm0…  opts=sem-opcoes,from=127.0.0.1,restrict← publicar.sh local
```
Estado do portão: `sha256(gate-deploy.sh instalado)=4183ce51…` = repo; `gate-deploy-main.sh` `114dbef0…` = repo;
`clone=remoto=2a3bdad0`.

## 7. Resíduo conhecido (não é regressão)
`/srv/casa-opy/preview/preview.js` na VPS continua 408 798 B (bytes do branch) porque o `rsync` do
`publicar.sh` nunca envia `preview/preview.js` (só `preview/dist/public`, o build). O ficheiro não é montado
nem copiado pela imagem; o que é servido vem de `preview/dist/public` do clone da main (`2ec3837e…` provado
pela vigia): o resíduo é cosmético e é o mesmo comportamento de antes deste UTAC.
