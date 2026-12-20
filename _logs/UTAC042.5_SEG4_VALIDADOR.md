# UTAC 042.5 — SEG4: validação adversarial de `medir-vps.yml` (b835a441 contra f473468d)

**Veredito: APROVADO COM RESSALVAS.**

O que se aguenta: o workflow é seguro de correr (só leitura, sem secrets no caminho de sucesso, sem gatilho novo, sem permissão nova, sem `${{ }}` em scripts).

O que caiu: tentei refutar as afirmações 1, 4 e 6 e consegui, em parte. A medição devolve **um número falso** (porta8101 dá sempre 0) e **não capta a linha de arranque**. O tempo de pior caso **não cabe em 10 min**. Se a autenticação SSH falhar, **o utilizador SSH vaza no artifact público**.

Nenhum destes achados torna o run perigoso para a VPS. Os três ⚠️ de medição/secret resolvem-se com uma linha cada. Se o run for feito sem essas correções, o relatório tem de declarar `porta8101` e o tempo de boot como **n/d**.

Método: criei o worktree em b835a441 e gerei os scripts correndo o bloco `run` do `scripts2` com `RUNNER_TEMP=out/rt`. Depois passei `bash -n` e `node --check`, carreguei o YAML com PyYAML e testei com dados sintéticos: o awk em gawk normal, `--posix` e `--traditional` (não há mawk/WSL nesta máquina), um servidor HTTP falso em 127.0.0.1:8101 e um SQLite WAL com escritor vivo. Todos os artefactos de teste estão em `C:/Users/Moltbot/tmp-utac0425-val/out/`.

---

## ⚠️ Achados graves

### ⚠️-1 — `porta8101` conta sempre 0: o hex está errado (linhas 211 e 214)
- **Linha:** `else if(p=="1F75")o++` e o comentário `1F75=8101`.
- **Prova:** `printf '%d' 0x1F75` dá **8053**, e `0x1FA5` dá **8101**. Num `/proc/net/tcp` sintético com 2 conexões ESTABLISHED em `:1FA5`, o awk devolveu `estab_total=2 ... porta8101=0` (ver `out/proc_tcp`). Os outros três valores estão certos: 01BB=443, 0050=80, 1771=6001.
- **Efeito:** o número de conexões Caddy→app sai sempre 0, em silêncio. É um número falso, não um n/d.
- **Correção:** `1F75` → `1FA5`, no código e no comentário.

### ⚠️-2 — O filtro de boot não apanha a linha de "pronto" do app (linhas 195–196)
- **Linha:** `grep -iE 'listen|ready|start|boot|sqlite|engine|seed|migra|realtime|pusher|redis'`.
- **Prova:** o app anuncia que está pronto com `console.log(\`Etnias ouvindo em http://${host}:${port}\`)` (`scripts/opy-preview-server.mjs:384`), e "ouvindo" não casa com nenhuma palavra do filtro. Teste sintético: a linha `Etnias ouvindo em http://0.0.0.0:8101` foi descartada e o `ExperimentalWarning: SQLite …` passou. A "primeira linha de log após o arranque" também não serve: com Node 22 é o ExperimentalWarning do `node:sqlite`, que sai no import e não quando o servidor fica pronto.
- **Efeito:** o tempo de boot (StartedAt → pronto) não é medível com esta saída. Se alguém o calcular com a primeira linha, subestima-o.
- **Correção:** acrescentar `ouvindo` ao filtro (por exemplo `'ouvindo|listen|ready|…'`) e documentar que boot = `ts("Etnias ouvindo") − StartedAt`. Também convém avisar: se o log-driver rodar (max-size), as linhas desde StartedAt podem já ter sido descartadas.

### ⚠️-3 — `DEPLOY_SSH_USER` vaza no artifact público quando o SSH falha (linha 337; o mesmo defeito já existe na 161)
- **Linha:** `perl -pi -e 's/\Q$ENV{DEPLOY_SSH_HOST}\E/<host>/g'` só mascara o host.
- **Prova:** quando a autenticação falha, o OpenSSH escreve `"%s@%s: Permission denied (%s)."` (é a conhecida mensagem `git@github.com: Permission denied (publickey).`). Com `2>&1` para `$OUT`, a linha fica `<user>@<host>`, com o utilizador em claro: o perl troca o host e deixa o user. O GitHub não mascara secrets dentro de artifacts.
- **Agravante:** a máscara do host corre **depois** do bloco. Se o step for morto pelo `timeout-minutes` do job (ver ⚠️-4), o perl não corre, e o artifact enviado pelos steps `always()` pode levar também o host em claro (`ssh: connect to host X port 22 …`).
- **Correção:** filtrar em linha, para que nada chegue a `$OUT` sem máscara:
  `{ … } 2>&1 | perl -pe 's/\Q$ENV{DEPLOY_SSH_HOST}\E/<host>/g; s/\Q$ENV{DEPLOY_SSH_USER}\E\@/<user>@/g' >> "$OUT"`
  Mascarar `user@` em vez de `user` sozinho evita estragar texto quando o user é uma palavra comum (`root`, `deploy`). Aplicar o mesmo ao step `medir` (linha 161), que é anterior ao diff.

### ⚠️-4 — Os timeouts não garantem que o job caiba em 10 min (linha 28 contra 187–249 e 289–314)
- **Prova (soma dos tetos do `medir2`):** docker stats 60 + docker logs 30+30 + du `$APP` 90 + du map-tiles 60 + du /data 60 + find 60 + caddy 5m 60 + caddy 1h 90 + curl 45×10 (450) dão **990 s só no `remoto2.sh`**. O `ttfb.js` soma mais **45×10 s = 450 s** (servidor sintético que não responde: 15 amostras de `/entrar/` levaram 15×timeout). O `disco.js` e o `contar2.js` não têm teto. O step `medir` (041.1) também corre sem nenhum timeout. **Pior caso ≈ 24 min, contra `timeout-minutes: 10`.** O caso típico deve rondar 1–3 min.
- **Efeito:** quando estoura, o job é cancelado. Os steps `always()` (Resumo/artifact/limpeza) ficam com uma janela curta e sem garantia, e a medição do 041.1 já gravada em `$OUT` pode perder-se. Somado ao ⚠️-3, pode até sair sem máscara.
- **Correção:**
  - pôr `timeout-minutes: 6` no step `medir2` (e `3` no `medir`). Com `continue-on-error: true`, o step falha mas o upload corre;
  - envolver cada `ssh` com `timeout 300`;
  - baixar `curl --max-time` para 5 e o `req.setTimeout` do `ttfb.js` para 5000;
  - opcional: abortar a rota depois de 3 timeouts seguidos.

---

## ℹ️ Notas

**ℹ️-1 — A máscara do `disco.js` funciona por lista negra e deixa passar alguns nomes (linha 255).** Testei com 19 nomes (`out/` → ver o teste em linha):
- passam sem máscara `joao.silva.json`, `maria-souza`, `tok_AbCdEfGhIjK.json` (15 letras sem dígito) e `ana@ex.com.json`;
- `+5511987654321.json` sai como `+<id>.json`, o que está bem.

Hoje não há risco real. Os nomes de topo que o app grava em `/data` são fixos (`community.*`, `payments.sqlite`, `shipping.sqlite`, `map-tiles`, `thumbs`, `uploads`, `video-jobs`, `fotogravos-originals`, `private-receipts`), mais `media-<uuid>.*` e `payments-backup-<timestamp>` (que sai `<n>`). Sugestão: usar lista positiva (nomes conhecidos em claro, todo o resto agregado como `outros: n, bytes`).

**ℹ️-2 — A máscara das linhas de boot também funciona por lista negra (linha 183).** No teste sintético passaram em claro:
- IPv6 (`ip=2804:14c:65a1:8000::1`);
- credenciais em URL sem TLD (`redis://default:S3cr3tP4ss@redis:6379`);
- handles em caminhos (`/api/perfil/joao.silva`).

No código atual nada disto chega ao filtro: `AUTH_FALHA ip=` não casa com nenhuma palavra; o redis-client só loga `host:port`; o Pusher só loga `Pusher HTTP <status>`; o `mediaId` do `job_started` é `randomUUID` e é mascarado. O risco fica para o futuro. Sugestão: lista positiva das mensagens de boot conhecidas e máscara IPv6 `([0-9a-f]{0,4}:){2,7}[0-9a-f]{0,4}`.

**ℹ️-3 — O SQLite em readOnly não cria ficheiros, mas escreve na `-shm`.** Montei um teste com escritor vivo em WAL e corri o `contar2.js`. O conjunto de ficheiros ficou igual (`.sqlite`, `-wal`, `-shm`) e o sha1 do `.sqlite` e do `-wal` não mudou. O sha1 do `-shm` **mudou** (`334078da` → `a2c03532`): é o read-mark do wal-index. É o comportamento normal do SQLite e não altera dados, mas a frase "nada é escrito na VPS" (linha 5) é tecnicamente imprecisa. Sugestão de redação: "nenhum dado nem ficheiro novo; a -shm (índice partilhado) é tocada como por qualquer leitor".

**ℹ️-4 — `host ss :443/:80` vai contar ≈ 0 (linhas 207–208).** As portas publicadas pelo Docker fazem DNAT, por isso as conexões externas ao Caddy não aparecem como sockets do host. Só aparecem as de loopback via docker-proxy, ou seja, os próprios curls. O número válido é o do netns do Caddy (`/proc/net/tcp` do container). Isto deixa de valer se o Caddy usar `network_mode: host`, o que não dá para verificar daqui porque o compose do Caddy está em `/srv/etnias`. Convém dizê-lo no relatório.

**ℹ️-5 — O awk do Caddy está correto, com ressalvas de interpretação (linhas 219–239).**
- Offsets: `"status":` tem 9 caracteres (RSTART+9 = 1.º dígito) e `"duration":` tem 11. Ambos certos.
- Portabilidade: o código é POSIX, sem intervalos `{n}` e sem extensões gawk. O resultado foi idêntico em gawk, `--posix` e `--traditional`. Não testei em mawk real.
- Injeção: um header com `\"status\":500` não engana o match, porque as aspas vêm escapadas em JSON.
- Saída: só números. IPs e URIs nunca são impressos.
- **Mas** `acessos_1h=0` não quer dizer "sem tráfego". Pode querer dizer que não há diretiva `log`, que o formato é `console` ou que o log vai para ficheiro. Nesses casos é n/d.
- O `timeout 90` corta em silêncio (não imprime o rc), e a contagem fica parcial sem aviso. Imprimir `${PIPESTATUS[0]}`.
- "Hit rate de mídia" não se mede aqui: os hits de cache do browser nunca chegam ao servidor, só se veem os 304. A mídia legada (`/legacy-media`) também fica de fora.

**ℹ️-6 — TTFB via Caddy inclui o handshake TLS completo (linhas 243–249).** Cada `curl` é um processo novo, logo não há retoma de sessão. Além disso, `Accept-Encoding: zstd, br, gzip` faz o Caddy comprimir on-the-fly e o teste direto usa `identity`. Por isso, "via-caddy − direto" mistura TLS, compressão e proxy. Sugestão: imprimir `%{time_connect} %{time_appconnect} %{http_version} %{remote_ip}` e confirmar `Server: Caddy` para provar que o `--resolve` chegou ao Caddy. Daqui não dá para verificar que a porta 443 está publicada em 0.0.0.0 (se estiver num IP específico, os curls dão `000`/rc=7, o que se vê, não é silencioso). O p50/p95 via Caddy não é calculado no script e tem de ser feito offline.

**ℹ️-7 — O `ttfb.js` mede o que diz (linhas 289–314).** No teste: servidor sintético com headers aos 50 ms e corpo aos 250 ms deu `ttfb_ms≈64`, `total_ms≈271`. Houve 30 pedidos em 30 sockets, todos com `Connection: close`, ou seja, keepAlive desligado de facto. Ressalvas:
- **com n=15, p95 é o máximo** (nearest-rank: `ceil(0.95·15)−1 = 14`). O teste confirmou `p95_ms == max_ms`. É honesto, mas o relatório tem de dizer "p95 = máx. de 15";
- a 1.ª amostra é fria;
- o processo de medição partilha a cota `cpus: 2.0` e o `mem_limit: 3g` com o app. Isto é ruído pequeno. Também há risco teórico de OOM se o container estiver perto do limite: o `docker stats` do próprio run mostra a margem.

**ℹ️-8 — Contagens que podem sair parciais em silêncio (linhas 205 e 218).** `find … | wc -l` com `timeout 60` devolve uma contagem parcial sem rc. Imprimir o rc como já se faz no `du`.

**ℹ️-9 — Efeitos colaterais mínimos.** Os 45 GETs via Caddy e os 45 diretos deixam linhas no access log do Caddy. Se o workflow for corrido de novo dentro de 1 h, essas linhas entram no `acessos_1h` e somam +1 aos `remote_ip_distintos` (o IP do gateway docker). Não vi efeitos de estado no app: `/api/health`, `/` e `/entrar/` anónimos não gravam nada (não há pageviews nem sessão).

**ℹ️-10 — Fora do diff, mas relevante para o artifact público.** O `ls -la "$APP/"` do step 041.1 (linha 90) mostra o dono e o grupo dos ficheiros, e o dono provavelmente é o utilizador SSH: mesmo vazamento do ⚠️-3. Os valores de `meta` impressos pelo `contar.js` (linha 123) são pré-existentes.

---

## Afirmações: resultado

| # | Afirmação | Resultado |
|---|---|---|
| 1 | Nenhum valor de secret chega ao artifact ou ao log | **Refutada em parte.** No log nada vaza (só a contagem de linhas). No artifact, `DEPLOY_SSH_USER` vaza quando a autenticação falha, e o host também se o step for morto antes do perl (⚠️-3). O `.env` e o env do container não são lidos no 042.5, e o `docker inspect` usa só campos de estado. |
| 2 | Nenhum comando escreve na VPS nem muda estado | **Mantém-se**, com a nota sobre a `-shm` (ℹ️-3) e as linhas no access log (ℹ️-9). docker stats/inspect/logs, du, find, df, ss e cat /proc são só leitura; o `node -` vem por stdin. |
| 3 | Nenhuma PII nem capability vai para o artifact | **Mantém-se no código atual.** `media-<id>` sai só agregado; a regex mascara os ids de hoje; o Caddy dá só números; o TTFB não leva PII. As máscaras por lista negra deixam brechas para o futuro (ℹ️-1 e ℹ️-2). |
| 4 | Mede o que diz medir | **Refutada:** porta8101 (⚠️-1), boot (⚠️-2), orçamento de tempo (⚠️-4) e host ss (ℹ️-4). O awk, os offsets e o `ttfb.js` estão certos, e o p95 é honesto desde que se declare "= máx." (ℹ️-7). |
| 5 | YAML válido, sem gatilhos nem permissões novos, sem injeção | **Mantém-se.** O PyYAML carrega o ficheiro; `on` continua só `workflow_dispatch`; `permissions: {}` no topo e `contents: read` no job; `${{ }}` só em `env:` (linhas 34, 49–50, 57–58, 146–147, 320–321); os heredocs têm delimitador entre aspas e `bash -n` passa. |
| 6 | Não há bug que falhe em silêncio ou dê número falso | **Refutada:** porta8101=0 (⚠️-1), contagens parciais em timeout (ℹ️-5 e ℹ️-8), `acessos_1h=0` ambíguo (ℹ️-5). |

## Correções mínimas antes de correr (por ordem)
1. Linha 214: `1F75` → `1FA5`, e o mesmo no comentário da linha 211.
2. Linha 196: acrescentar `ouvindo` ao `grep -iE`.
3. Linha 336/337: máscara em linha de `<host>` e `<user>@` no pipe para `$OUT`, e o mesmo no step `medir`.
4. `timeout-minutes` por step (`medir2: 6`, `medir: 3`), `timeout 300` em cada `ssh`, curl `--max-time 5`, `ttfb.js` com 5000 ms.
