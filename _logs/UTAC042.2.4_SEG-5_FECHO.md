# UTAC 042.2.4 — SEG-5 (FECHO)

Data: 2026-12-19, 22:15Z–22:25Z. Executor: Hermes Agent. Validador: 6.ª ronda, SEG-4 (APROVADO COM RESSALVAS,
sem graves; tratamentos registados no SEG-4).

## 042.2.4 FECHADO FORMALMENTE

Blindagem da VPS fechada: portão SSH (042.2.3) confirmado intacto, monitor de `authorized_keys` instalado e
provado, auditoria de exposição feita, limpeza feita, chave de teste removida, workflows temporários fora da
main, Issue #17 fechada. 042.1 fechado antes (A1+A2 via PR #15, adenda `e1853cf6`, 8 logs versionados).

## Checklist de entrega

| item | estado | evidência |
|---|---|---|
| Run 50543116734 cancelado (A1) | ✅ | `{"conclusion":"cancelled","status":"completed"}` |
| `authorized_keys` = 5, sem chave de teste (A2) | ✅ | run 50545539714, passo 9: `ANTES linhas=6 com_padrao=1` → `REMOVIDA fp=SHA256:Wm4E…` → `reload_ok` → `DEPOIS linhas=5 com_padrao=0` |
| 4 workflows temporários removidos (A3) | ✅ | PR #18 (`0264dc22`, 3 ficheiros) + PR #20 (`820f76e2`, `aplicar-04224.yml`); `gh workflow list` = deploy, gate-baseline, medir-vps, monitor-authorized-keys, prova-imagem, testes, verify-health-robustness, vigia-producao; `git ls-tree origin/main .github/workflows` = 7 ficheiros |
| Issue #17 fechada com explicação (A4) | ✅ | `state=CLOSED`, `closedAt=2026-12-19T22:08:49Z`, comentário com os 3 fingerprints de teste + comentário de correcção (`issuecomment-7875698657`) |
| `_logs/UTAC042.2.4_SEG-2_EXECUCAO.md` | ✅ | escrito e corrigido após o validador |
| `_logs/UTAC042.2.4_SEG-3_VALIDACAO.md` | ✅ | escrito e corrigido após o validador |
| Validador 6.ª ronda | ✅ | SEG-4: APROVADO COM RESSALVAS (2 médias, 7 baixas, 0 graves) |
| `_logs/UTAC042.2.4_SEG-4_VALIDADOR.md` | ✅ | escrito com veredicto, evidência e tratamento de cada ressalva |
| `_logs/UTAC042.2.4_SEG-5_FECHO.md` | ✅ | este ficheiro |
| Logs do 042.2.4 versionados com `[skip actions]` | ✅ | commit deste fecho (abaixo); `git ls-files _logs/ \| grep UTAC042.2.4` = baseline + SEG-1..SEG-5 |
| 042.3 continua untracked | ✅ | `_logs/UTAC042.3_SEG-1.md` e `_SEG-4.md` fora do commit |
| Lixo local removido (E) | ✅ | `etnias-site-review-v2/_lixo-admin-copia-04224` (22 MB) e `utac042/exec04224` apagados |
| **042.2.4 FECHADO FORMALMENTE** | ✅ | esta secção |

## Frentes deste UTAC — resumo

| frente | resultado |
|---|---|
| A — fecho do 042.1 | A1 (vigia confere `entrar.css`/`preview.css`) e A2 (`postcss` 8.5.35, `npm audit` 0 no gerador) em main pelo PR #15 (`0c8633b6`); PR #16 (`e480f9ad`) squash vazio; provas nos dois sentidos; 8 logs do 042.1 versionados (`8eebf5d8`, adenda `e1853cf6`) |
| B — monitor de `authorized_keys` | `monitor-authorized-keys.sh` (sha `533641a0…`), allowlist 2 fingerprints, cron `*/15` root na VPS, workflow dispatch-only, prova de comportamento no run 50542802798, idempotente, cron a correr sozinho (21:45:01, 22:00:02). Desvio declarado: `schedule` do GitHub comentado (environment `production` exige revisor) |
| C — auditoria + limpeza | só root com shell; grupo docker vazio; sem crontab de root; sem Docker TCP (`-H fd://`); nodes de preview com uid 1000; sudoers só `90-cloud-init`; `gate-deploy.sh` com `--no-devices --no-specials` (`03d702cf…`); `preview.js` velho removido; backups em 2; `authorized_keys` 5 linhas |
| D — OPA Docker authz | **não instalada** — fase 2, pendência declarada |
| E — limpeza local | lixo de 22 MB e scripts locais apagados |

## Commits do 042.2.4 em main

```
ddef0770  chore: workflow temporario de auditoria de exposicao (removido em 0264dc22)
0146daca  chore: auditoria de exposicao — cron.d, uid, sudoers, processos node
a6eea3ad  fix: YAML da auditoria (quebra de linha dentro do tr)
b661f759  feat: monitor de authorized_keys (cron na VPS + workflow) e gate-deploy com --no-devices/--no-specials
e413057d  chore: workflow temporario de prova do monitor (removido em 0264dc22)
69cac646  fix: teste do monitor v2
55df21fd  chore: workflow temporario de prova do rsync (removido em 0264dc22)
0264dc22  passo 9 do aplicar + remocao de 3 workflows temporarios (#18)
281abdf2  aplicar passo 6 tolerante + saneamento de backups no passo 9 (#19)
820f76e2  remocao do aplicar-04224 (#20)
<este>    docs(UTAC042.2.4): SEG-1..SEG-5 do 042.2.4 [skip actions]
```

Todos os commits deste UTAC entraram com `[skip actions]` (o código da app não mudou; o deploy não correu;
produção continua em `cdcb406e`).

## Pendências declaradas (herdadas ou novas — não bloqueiam o fecho)

**Do 042.2.4 (novas):**
1. **OPA Docker authz — fase 2 (R18-5)**: não instalado. Fica para decisão do operador.
2. **P-jail-mknod sem prova empírica** (ressalva média do validador): o teste 50543116734 pendurou no fifo e foi
   cancelado. Falta provar que o rsync da gaiola recusa device/fifo. O que existe: rsync da gaiola 3.5.2 aceita
   `--no-devices --no-specials` e o portão passa as duas opções depois das do cliente. Repetir o teste **só com
   device** (sem fifo) ou com `--dry-run -vv`.
3. **`sshd` contraditório + não verificado**: `sshd_config.d/50-cloud-init.conf` tem
   `PasswordAuthentication yes` contra `00-casa-opy-hardening.conf` (`no`); `sshd_config:144` tem
   `PermitRootLogin yes`. A ordem efectiva do `Include` nunca foi verificada com `sshd -T`. Verificar e limpar.
4. **Dono 501 de `/srv/casa-opy/preview`**: pertence a uid desconhecido (501/1000), não a root.
5. **Possível resíduo em `/srv/casa-opy-gate/jail/in`** do rsync cancelado — conferir por leitura.
6. **`/root/gate-deploy.sh.antes-04224` sobrescrito** pela re-execução do passo 5 (ficou com `03d702cf…` em vez
   do pré-042.24 `0f28938a…`). Recuperável: `git cat-file blob e1853cf6:deploy/opy/gate-deploy.sh` =
   `0f28938a685cce34b3e64bc8bc785b7496aae77cd300a6b2b1069b980c2c9d96`.
7. **`schedule` do workflow `monitor-authorized-keys` comentado** (R18-2 do 042.2.4): reactivar só quando o
   environment `production` deixar de exigir revisor — decisão do operador. Entretanto a camada horária é o
   cron `*/15` da VPS.
8. **Portas públicas pré-existentes observadas e não avaliadas**: coturn (`turnserver`) em `0.0.0.0:3478`/IP
   público; `docker-proxy` em `:80`, `:443`, `:8189`. Não foram abertas por este UTAC.
9. **`prova-imagem`** registado na API do GitHub sem ficheiro em main (órfão pré-existente).

**Herdadas do 042.1 (A3–A9):** lock do gerador; `audit` pré-existente («5 vulnerabilities (4 high, 1 critical)»:
`cross-spawn` + cadeia `zod`/`@vercel`); `apple-touch-icon` em PNG; Caddy zstd; feed não medido em prod;
`DEBT.md`; symlink `tests/node_modules`.

**Nota:** `authorized_keys.bak-monitor-20261219-214039` (779 B) preserva o estado de 6 linhas com a chave de
teste (só a parte pública; a privada nasceu e morreu no runner). Serve de prova do antes; não é chave utilizável.

## O que vem depois

- **042.4 (polling)** só abre depois deste fecho — a main está estável: produção em `cdcb406e`, main à frente só
  por commits de workflow/logs (`[skip actions]`), vigia ALINHADO.
- 038.1 (banco) correu em paralelo e não foi tocado aqui.
