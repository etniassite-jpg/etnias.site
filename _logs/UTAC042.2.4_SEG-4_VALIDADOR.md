# UTAC 042.2.4 — SEG-4 (VALIDADOR ADVERSARIAL — 6.ª RONDA)

Data: 2026-12-19, 22:10Z–22:15Z. Validador: subagente separado (delegação `deleg_4b09b71a`), contexto próprio,
read-only, instruído a **refutar**. Não teve acesso a escrita: só `git log/show/ls-files/ls-tree`, `gh run view`,
`gh issue view`, `gh pr view`, `gh workflow list`, `gh api` GET, `curl` GET e leitura de ficheiros.
Limite de tempo do subagente: 4m16s. A auto-verificação do executor não conta (GATE 9).

## Veredicto

**APROVADO COM RESSALVAS** — nenhuma das 9 alegações centrais foi refutada; todas se sustentam em fonte primária
(blob de git, log de run, API do GitHub, `curl`). **Sem ressalvas graves**; 2 médias e 7 baixas.

## Verificação por alegação (como o validador a fechou)

| # | alegação | resultado | evidência primária que usou |
|---|---|---|---|
| 1 | monitor de `authorized_keys` instalado, idempotente, com allowlist e cron | confirmado | `git cat-file blob origin/main:deploy/opy/monitor-authorized-keys.sh \| sha256sum` = `533641a0…` = sha impresso na VPS; allowlist 640 B = blob do repo, `grep -c '^SHA256:'` = 2; cron `*/15 … root` 644; entradas 21:45:01 e 22:00:02 no log fora de qualquer run; run 50542802798 com `GATE_APLICADO`, `OK_SEM_ALTERACOES=1` na repetição, `docker ps`/`compose ps` ok, `id`/`cat /etc/shadow` negados |
| 2 | auditoria de exposição completa | confirmado | log 50542004297: único shell ≠ nologin é uid 0; `docker:x:106:` sem membros; `no crontab for root`; `-H fd://`, só socket unix; sudoers só `90-cloud-init-users`; 5 chaves com os fingerprints do baseline |
| 3 | limpeza (`preview.js`, backups, gate, rsync) | confirmado | `preview.js` 408 798 B / `7ff77c93…` antes, «No such file» no 50545539714; backups finais 2 (`…183423` 307 B, `…monitor-214039` 779 B); `gate-deploy.sh` VPS = `03d702cf35d5…` = blob do repo; `args=(… --no-devices --no-specials /in/)` depois das opções do cliente; rsync 3.5.2 aceita as flags |
| 4 | portão SSH do 042.2.3 intacto | confirmado | 3 chaves antigas com `command=sim restrict=sim` antes e depois; pipeline e gate_self sem `command=`; o monitor só toca linhas sem `command=`; as remoções atingiram só chaves de teste |
| 5 | 4 workflows temporários fora da main | confirmado | `git ls-tree origin/main .github/workflows` e `gh api …/contents/.github/workflows` → 7 ficheiros, nenhum dos 4; só `monitor-authorized-keys.yml` do UTAC |
| 6 | Issue #17 fechada com explicação | confirmado | `state=CLOSED`, `closedAt=22:08:49Z`, comentário com os 3 fingerprints e o estado final |
| 7 | 042.1 fechado formalmente | confirmado | `git show 0c8633b6`: `+6` em `scripts/vigia-producao.sh` (confere `entrar.css?v=` e `preview.css`) e `postcss 8.5.12→8.5.35` em `package.json` **e** `package-lock.json`; `git show --stat e480f9ad` sem ficheiros; `e1853cf6` só cria a adenda; 8 ficheiros `_logs/UTAC042.1*` versionados |
| 8 | sem regressão em 042.1/042.2 | confirmado | `curl /api/health` = `{"ok":true,"commit":"cdcb406e"}`; `/entrar/` 200, 0 `<video>`, `entrar.css?v=…` e `entrar.js?v=…`; `git log --name-only cdcb406e..origin/main` sem ficheiros da app; último deploy 50535599659 (20:25Z); vigia 50541149677 `VEREDITO=ALINHADO` |
| 9 | fecho da limpeza | confirmado | 50543116734 `cancelled`; 50545539714 passo 9: `ANTES linhas=6 com_padrao=1` → `REMOVIDA Wm4E…` → `reload_ok` → `DEPOIS linhas=5 com_padrao=0`; 50544753985 morreu no `ls` do `preview.js` por `bash -e`; o fix de `281abdf2` é suficiente e comprovado pelo run seguinte a chegar ao passo 9 |

CI: PRs #18/#19/#20 com `lint`, `build`, `unit`, `gate-baseline` **success** e `audit` **failure**; o ruleset
`main-protection` exige só os quatro primeiros. Flake confirmado: job 155961338955 (`privacidade.mjs:129`) falhou
e o job 155962035951 passou à segunda.

## Ressalvas e tratamento

### Médias

1. **P-jail-mknod sem prova empírica** — o único teste (50543116734) pendurou no fifo e foi cancelado; nunca se
   demonstrou que o rsync da gaiola recusa device/fifo. Há aceitação das flags (`rsync 3.5.2 --version`) e a
   ordem dos argumentos (`--no-devices --no-specials` depois das opções do cliente), não há execução.
   **Tratamento: não fechado.** Declarado como pendência no SEG-5 com o que falta (repetir o teste só com device,
   sem fifo, ou com `--dry-run` e `-vv`), em vez de dar por verde o que não correu. Risco imediato baixo: o rsync
   da gaiola é 3.5.2 (aceita as duas opções) e o comando do portão as passa na posição correcta.
2. **Logs do 042.2.4 não versionados** (na altura do veredicto: `SEG-1`, `SEG-2`, `SEG-3` untracked; sem
   `UTAC042.2.4.spec.yml`).
   **Tratamento: fechado** pelo commit dos logs com `[skip actions]` (SEG-1 a SEG-5), verificado com
   `git ls-files _logs/ | grep UTAC042.2.4`. O `UTAC042.2.4.spec.yml` não existia: o enunciado não o pedia e
   nenhum UTAC da série 042.2.x (2.1, 2.2, 2.3) tem `spec.yml` — o 042.1 tem (`_logs/UTAC042.1.spec.yml`,
   versionado), mas isso não foi regra da série. Não se inventa ficheiro para cumprir forma.

### Baixas

3. **`sshd -T` nunca correu** — «o `00-hardening` ganha ao `50-cloud-init`» não estava evidenciado; `PermitRootLogin
   yes` em `sshd_config:144` também só seria anulado por ordem de `Include`.
   **Tratamento:** o SEG-2 foi corrigido — deixa de afirmar segurança por ordem de leitura e passa a declarar a
   verificação como pendência. Não se correu `sshd -T` (exigiria novo run de escrita; fora do escopo).
4. **`/root/gate-deploy.sh.antes-04224` sobrescrito** — o passo 5 do `aplicar-04224` re-executou
   `cp -p /usr/local/bin/gate-deploy.sh /root/gate-deploy.sh.antes-04224` nos runs 50544753985 e 50545539714,
   quando o ficheiro já era a versão nova (`03d702cf…`); o backup pré-042.24 (`0f28938a…`) deixou de existir ali.
   **Tratamento:** declarado no SEG-5 com o caminho de recuperação — `git cat-file blob
   e1853cf6:deploy/opy/gate-deploy.sh | sha256sum` = `0f28938a685cce34b3e64bc8bc785b7496aae77cd300a6b2b1069b980c2c9d96`
   (conferido nesta sessão). Efeito colateral da re-execução idempotente do workflow temporário; o temporário
   já saiu da main.
5. **Possível resíduo em `/srv/casa-opy-gate/jail/in`** do rsync cancelado (o gate limpa no início/fim, não em
   desconexão abrupta). Não verificado.
   **Tratamento:** declarado como pendência de verificação no SEG-5 (leitura barata no próximo run de medição).
6. **Issue #17 atribuía o gate de `Wm4E…` ao cron `*/15`** (21:40:39 não é múltiplo de 15; foi o passo 0 do
   workflow teste-rsync).
   **Tratamento: fechado** — comentário de correcção publicado na issue #17
   (`issuecomment-7875698657`), a dizer que foi o run 50543116734 e que o cron correu às 21:45:01 e 22:00:02 com
   `alteradas=0`.
7. **`audit` descrito só como `cross-spawn`** — o relatório real é «5 vulnerabilities (4 high, 1 critical)»
   (`cross-spawn` critical + cadeia `zod`/`@vercel`). Pré-existente, fora dos checks obrigatórios.
   **Tratamento:** SEG-3 corrigido com o texto real do relatório.
8. **«gate-baseline 14/14» não aparece literalmente no log** (só «gate-baseline: tudo dentro dos limites.»).
   **Tratamento:** SEG-2 corrigido; conferido nesta sessão: o log do run 50545755385 tem 14 linhas `ok` e a
   frase final. A contagem existe, a frase «14/14» era do registo do 042.1.
9. **`prova-imagem` registado na API sem ficheiro em main** (órfão pré-existente) e `sem_portao_restantes` a
   contar linhas (cosmético).
   **Tratamento:** declarados no SEG-3 e no SEG-5; não são do 042.2.4 e não se mexeu neles.

## O que o validador não pôde verificar (e o que isso vale)

- **Estado actual da VPS** (sem SSH): a última medição autoritativa é o run 50545539714 (22:05Z); depois disso só
  o cron `*/15` pode ter escrito — qualquer chave nova ficaria portada e registada, nunca removida. É ressalva
  baixa de estado, não do que foi feito.
- Config sshd efectiva; rejeição real de device/fifo pelo rsync da gaiola; resíduos na gaiola; se algum cliente
  tenta rsync pelo portão depois da troca.

## Segunda ronda (refutação do tratamento)

Subagente separado (delegação `deleg_3bebbc8f`), read-only, 1m38s, mandato: refutar o **tratamento** das
ressalvas (não repetir a validação original). Veredicto: **APROVADO COM RESSALVAS** — 0 graves, 0 médias novas,
1 baixa nova. Confirmou com fonte primária os 8 pontos: logs versionados (`git ls-tree origin/main _logs/` +
`git show --name-only 2f124fc3` = os 5 SEG, subject com `[skip actions]`, 042.3 untracked); as correções de
texto aplicadas de facto (sshd sem afirmação de segurança, 14 linhas `ok` no log 50545755385, «5 vulnerabilities
(4 high, 1 critical)» no job 155959758754, nodes root vs uid 1000, prova de comportamento atribuída ao
50542802798); Issue #17 com 2 comentários, o 2.º com a correcção (log do 50543116734 confirmado: `21:40:39
GATE_APLICADO=SHA256:Wm4E…`, `OK_ALTERADAS=1`; cron às 21:45:01 e 22:00:02 com `alteradas=0`); SEG-4 fiel ao
veredicto (9 alegações, 2 médias, 7 baixas, 0 graves); nenhum log dá o P-jail-mknod por provado nem o sshd por
seguro; recuperação do `gate-deploy.sh` confere (`0f28938a…` em `e1853cf6`, `03d702cf…` em main); SEG-5 com
«042.2.4 FECHADO FORMALMENTE» e checklist conforme; produção ainda `cdcb406e`, nenhum run disparado pelos commits
de docs.

**Baixa nova, tratada:** o SEG-4 afirmava que o 042.1 «também não tem `spec.yml`» — falso:
`_logs/UTAC042.1.spec.yml` existe e está versionado. A frase foi corrigida: o que é verdade é que nenhum UTAC da
série 042.2.x tem `spec.yml` e o enunciado do 042.2.4 não o pedia. Nota cosmética também corrigida: o SEG-5
passou a dizer main `2f124fc3` (era `820f76e2` antes do commit dos logs).

## Conclusão do executor

O validador não refutou nenhuma alegação central e não levantou ressalvas graves. Das duas médias, uma foi
fechada (logs versionados neste commit) e a outra é uma prova que **não correu** (P-jail-mknod) e fica declarada
como pendência — não é dada por verde. As baixas foram corrigidas no texto (3, 7, 8), num comentário na issue
(6) ou declaradas com caminho de recuperação/verificação (4, 5, 9).
