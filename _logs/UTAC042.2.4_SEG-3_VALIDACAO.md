# UTAC 042.2.4 — SEG-3 (VALIDAÇÃO)

Data: 2026-12-19, 21:20Z–22:12Z. Executor: Hermes Agent. Validador adversarial: SEG-4 (subagente separado,
read-only). Toda a evidência abaixo é saída de run, de commit ou de `curl` — nada foi dado por verde sem medir.

## 1. Verificações das Frentes A/B/C (primeira sessão)

| run | workflow | resultado | o que prova |
|---|---|---|---|
| 50541620589 | auditoria-exposicao (v1) | sucesso, 2m14s | primeira leitura da VPS; YAML quebrado no `tr` corrigido em `a6eea3ad` |
| 50542004297 | auditoria-exposicao (v2) | sucesso, 44s | só root com shell; grupo docker vazio; sem crontab de root; sem Docker TCP (`-H fd://`); nodes em contentor com uid 1000; sudoers só 90-cloud-init; authorized_keys 5 linhas (3 gated + pipeline + gate_self) |
| 50542370259 | aplicar-04224 | sucesso, 49s | monitor instalado (sha `533641a0…` = repo), allowlist 600 com 2 fingerprints, cron `*/15` 644, gate-deploy `03d702cf…` = repo com `--no-devices --no-specials`, rsync da gaiola 3.5.2 aceita as opções, `preview.js` velho removido, backups 8 → 2 |
| 50542564770 | teste-monitor-04224 (v1) | falha | iteração do teste (pipes a atrapalhar); corrigida em `69cac646` |
| 50542802798 | teste-monitor-04224 (v2) | sucesso, 46s | chave nova sem `command=` → `GATE_APLICADO`; com a chave portada `docker ps`/`docker compose ps` permitidos, `id`/`cat /etc/shadow` negados; idempotente |
| 50542956481 | monitor-authorized-keys | sucesso, 41s | o workflow lê a VPS, vê o evento das 24 h, abre a issue #17 (esperado) |
| 50543116734 | teste-rsync-04224 | **cancelado** (Frente A do fecho) | o teste do rsync ficou pendurado (fifo); a chave de teste ficou na VPS e foi limpa adiante |
| 50541149677 | vigia-producao | sucesso | `HEALTH={"ok":true,"commit":"cdcb406e"}`; `COMMIT_NO_AR=cdcb406e (em relação a main: ahead)`; **VEREDITO=ALINHADO** |

## 2. Frente A do fecho — limpeza urgente (esta sessão)

### A1 — run 50543116734 cancelado

`gh run cancel 50543116734` → `{"conclusion":"cancelled","status":"completed"}` (run de 12m22s, `workflow_dispatch`,
main). Motivo: pendurado no fifo do payload do teste de rsync; o passo de remoção da chave não chegou a correr.

### A2 — `authorized_keys` = 5 linhas, sem a chave de teste

Precisou de um run de escrita, porque a remoção não é read-only e os workflows de escrita temporários estavam
para sair. O caminho mínimo foi reaproveitar o `aplicar-04224.yml` (já marcado para remoção) e acrescentar-lhe
um passo 9 (PR #18). O run **50544753985** falhou **no passo 6**: com o `bash -e` do GitHub Actions, o `ls` do
`preview.js` já removido (rc=2) abortava o passo antes do passo 9 — regressão de idempotência introduzida pela
própria limpeza da Frente C. Corrigido no PR #19 (`|| true` no `ls`/`sha256sum` + saneamento dos backups no fim
do passo 9). Run **50545539714** = **sucesso**, saída do passo 9:

```
== 9) limpar chave de teste utac04224-teste-rsync (resto do run cancelado 50543116734) ==
ANTES linhas=6 com_padrao=1
REMOVIDA fp=SHA256:Wm4EPBjJ8XZoDviz84ZslH6ygGY5ZK9jnZLHjL1BbVo
reload_ok
DEPOIS linhas=5 com_padrao=0
manter authorized_keys.bak-20261219-183423
removido authorized_keys.bak-limpeza-20261219-220541
manter authorized_keys.bak-monitor-20261219-214039
authorized_keys.bak-20261219-183423
authorized_keys.bak-monitor-20261219-214039
```

Passo 8 do mesmo run (inventário só com fingerprints, antes da remoção): 6 chaves — 3 antigas com
`command=sim`, `etnias-pipeline-20261219` e `gate-self` com `command=nao` (as duas da allowlist) e
`utac04224-teste-rsync` com `command=sim` (já portada pelo monitor às 21:40:39, `GATE_APLICADO`).
Depois da remoção: 5 linhas, `com_padrao=0`, `sshd -t` + `systemctl reload ssh` ok, backups em 2.

O backup criado no momento da edição (`authorized_keys.bak-limpeza-20261219-220541`) foi removido pelo próprio
saneamento do passo 9 (mantém o pré-portão `…183423` e o mais recente). O estado pré-remoção fica preservado em
`authorized_keys.bak-monitor-20261219-214039` (779 B = as 6 linhas, com a chave de teste); o `…183423` (307 B) é
o pré-portão. Nenhum material de chave foi impresso: só fingerprints.

### A3 — 4 workflows temporários fora da main

| PR | commit em main | conteúdo | checks |
|---|---|---|---|
| #18 | `0264dc22` | remoção de `auditoria-exposicao.yml`, `teste-monitor-04224.yml`, `teste-rsync-04224.yml` + passo 9 no `aplicar-04224.yml` | lint/build/unit/gate-baseline **pass**; `audit` fail pré-existente (`cross-spawn` 7.0.0-7.1.0) |
| #19 | `281abdf2` | passo 6 tolerante + saneamento de backups no passo 9 | lint/build/gate-baseline **pass**; `unit` falhou por flake em `tests/opy/privacidade.mjs` e **passou no rerun** (`gh run rerun --failed`, job 155962035951) — código idêntico ao do #18, que passou; `audit` fail pré-existente |
| #20 | `820f76e2` | remoção de `aplicar-04224.yml` | lint/build/unit/gate-baseline **pass**; `audit` fail pré-existente |

Os commits de merge levam `[skip actions]` para não disparar `deploy.yml` (que corre em `push` para main): as
mudanças são só ficheiros de workflow, o código da app não mudou. Os commits de branch (sem a marca) deixaram o
CI validar o PR. `audit` não é check obrigatório do ruleset (obrigatórios: lint, build, unit, gate-baseline);
a falha é a dívida «audit pré-existente» já declarada (A3–A9 do 042.1).

Estado final de `gh workflow list`:

```
deploy, gate-baseline, medir-vps, monitor-authorized-keys, prova-imagem, testes,
verify-health-robustness, vigia-producao
```

Só `monitor-authorized-keys.yml` subsiste dos workflows do 042.2.4.

### A4 — Issue #17 fechada

`gh issue close 17` com comentário explicando a origem (testes), listando os 3 fingerprints de teste portados
(`WVCC…` teste do monitor v1, `oQ2w…` teste do monitor v2, `Wm4E…` chave do rsync), o estado final do
`authorized_keys` (5 linhas, 3 gated + pipeline + gate_self) e que nada há a alterar na allowlist.
`{"state":"CLOSED","closedAt":"2026-12-19T22:08:49Z"}`. O fecho automático do workflow só aconteceria 24 h depois
do último evento; fechada à mão pelo operador deste UTAC (autorizado).

## 3. Sem regressão em 042.1 / 042.2

| verificação | medido agora |
|---|---|
| `/api/health` | `{"ok":true,"commit":"cdcb406e"}` — produção no mesmo commit de antes do 042.2.4 |
| `/entrar/` | HTTP 200; 0 elementos `<video>` no HTML; referencia `entrar.css` (1×) e `entrar.js` (1×) |
| vigia | run 50541149677: `VEREDITO=ALINHADO` (compara ancestralidade com main; os commits `[skip actions]` do 042.2.4 mantêm main à frente de produção, logo ALINHADO) |
| deploy | não correu em nenhum dos commits deste UTAC (`[skip actions]`); produção intocada |
| testes locais | `unit` passou nos PRs #18 e #20; no #19 passou no rerun (flake em `privacidade.mjs`) |
| gate-baseline | pass nos 3 PRs |

Não remedido nesta sessão: os números de assets do 042.2 (feed 538,1 KiB, 47 `.png.webp`, 2 mp4, on-tap) — a
produção está no mesmo commit `cdcb406e` em que foram medidos, e nenhum ficheiro de `preview/`, `entrar.*` ou
assets foi tocado por este UTAC. Fica declarado em vez de re-citado como se fosse medido hoje.

## 4. O que foi cancelado / removido / limpo neste fecho

| item | antes | depois |
|---|---|---|
| run 50543116734 (teste-rsync) | `in_progress` 12m22s | `cancelled` |
| `authorized_keys` | 6 linhas (com `utac04224-teste-rsync`) | 5 linhas, `com_padrao=0` |
| workflows temporários | 4 na main | 0; só `monitor-authorized-keys.yml` do UTAC |
| backups `authorized_keys.bak-*` | 5 depois do aplicar (2 + 3 do monitor) | 2 (`…183423`, `…monitor-214039`) |
| Issue #17 | aberta | fechada com explicação |

## 5. Observações registadas (não bloqueiam)

- `audit` (npm) falha por «5 vulnerabilities (4 high, 1 critical)»: `cross-spawn` (critical) e a cadeia
  `zod`/`@vercel` — dívida pré-existente (A3–A9 do 042.1), não é check obrigatório do ruleset.
- `unit` tem um flake conhecido em `tests/opy/privacidade.mjs` (falhou no PR #19, passou no rerun e nos #18/#20).
- `/var/log/monitor-authorized-keys.log` grava `sem_portao_restantes` com o total de linhas do `authorized_keys`
  (é o nome que engana: `fim alteradas=0 sem_portao_restantes=6` = 6 linhas); cosmético, no script do repo.
- Achado fora das frentes: `sshd_config.d/50-cloud-init.conf` (`PasswordAuthentication yes`) contradiz o
  `00-casa-opy-hardening.conf` (`no`) e `sshd_config:144` tem `PermitRootLogin yes`; a ordem efectiva do
  `Include` não foi verificada com `sshd -T` (declarado como pendência no SEG-5, sem afirmar segurança).
- O `prova-imagem` aparece em `gh workflow list` sem ficheiro em main (registo órfão pré-existente).
- Os 3 ramos `chore/utac04224-*` ficam no origin (histórico dos PRs #18/#19/#20).
- Portas públicas observadas na auditoria (coturn 3478 em IP público; docker-proxy 80/443/8189): pré-existentes,
  fora do escopo, não avaliadas.
