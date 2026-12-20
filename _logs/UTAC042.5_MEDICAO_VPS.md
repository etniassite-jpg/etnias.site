# UTAC 042.5 — Medição da VPS só de leitura e fecho das lacunas do 042

- **Tipo:** diagnóstico. Não se tocou em nenhuma linha do app nem se fez deploy do app.
- **Data:** 2026-12-20. A medição na VPS foi feita às 05:06:08Z.
- **Executor:** Opus (Claude Code, Moltbot), no worktree `wt-utac042.5`.
- **Fonte de todos os números:** `_logs/UTAC042.5_medicao-vps.txt`, o artifact bruto do run **50584024090**, sem edição. O que este documento chama «medido» sai desse ficheiro. O que não foi medido está marcado **n/d**.

## 1. SEG-1 — baseline e conflitos com o enunciado

| Item | Enunciado | Medido |
|---|---|---|
| `origin/main` | `aec83a62` | **`f473468d`**: é `aec83a62` mais 1 commit só de docs (`_logs/UTAC038.1a_*`, `[skip actions]`). O código do app é o de `aec83a62` |
| Produção `/api/health` | `aec83a62` | `{"ok":true,"commit":"aec83a62"}`, antes e depois do merge. O health lê o `COMMIT_NO_AR` e não a imagem (ressalva do 042.2.1) |
| Ligar direto a `127.0.0.1:8101` no host | tentar | **não existe**. O `compose.vps-caddy.yaml` faz `ports: !reset []`, por isso o 8101 só existe dentro do container. O TTFB direto mediu-se com node dentro do `casa-opy-opy-1` |
| `du -sh /data/media-* \| tail -5` e `du -sh /data/*` | listar nomes | **não se listou nenhum nome**. O `<id>` de `media-<id>.*` é a chave da URL da mídia e o artifact é público. A mídia sai agregada por extensão e os outros nomes saem com os ids mascarados |
| `docker logs --tail 100 \| tail -30` | linhas cruas | as linhas saíram **filtradas** (palavras de boot) e **mascaradas** (e-mail, IP e UUID). O log do Caddy saiu só como agregados |
| Chaves do `.env` com `grep` | só alguns prefixos | o step do 041.1 já lista **todos os nomes**, sem valores. Não se duplicou |

Árvore: worktree novo a partir de `origin/main`. Não se tocou em nenhum outro worktree. No arranque, `gh pr list` não mostrava nenhum PR de outra sessão sobre o 042.5.

## 2. Frentes A e B — workflow estendido e merge

- **PR #27.** Tem dois commits:
  - `b835a441`: steps `scripts2` e `medir2`;
  - `08c76309`: as correções do SEG4.
- **Merge `9bee045f`**, com o subject `[skip actions] UTAC 042.5: …`. Não foi preciso `--admin`, porque o ruleset pede 0 aprovações. **Nenhum deploy disparou**: `gh run list` não mostra nenhum run de push.
- **CI:** lint, build, unit e gate-baseline ✅. O `audit` ❌ já falhava antes (036.3) e não é obrigatório.
- **Travas mantidas:**
  - só `workflow_dispatch`;
  - `permissions: {}` e, no job, `contents: read`;
  - ambiente `production`;
  - os mesmos secrets, nenhum novo;
  - `StrictHostKeyChecking=yes` com o known_hosts do secret;
  - scripts por stdin, sem nada gravado na VPS;
  - SQLite em `readOnly` com `query_only`;
  - host e user do SSH mascarados no pipe;
  - tetos de tempo: step `medir` 3 min, `medir2` 6 min, ssh 150/240 s, curl e ttfb 5 s.
- **Controlo positivo local (GATE 7 adaptado):** cada script novo deu o valor conhecido com dados sintéticos.
  - Agregador do Caddy: 5 linhas, 4 acessos, 2 e 3 IPs, histograma certo.
  - Máscara: e-mail, IP e UUID → `<…>`.
  - `disco.js`: mídia agregada, `pre-sqlite-backup` preservado.
  - `ttfb.js`: 2 ms contra 20 ms.
  - `contar2.js`: SQLite WAL sintético.
  - Correções: `porta8101=2` num `/proc/net/tcp` sintético, e `user@host` → `<user>@<host>`.

## 3. SEG4 — validador adversarial

O relatório completo está em `_logs/UTAC042.5_SEG4_VALIDADOR.md`. O subagente correu separado, num worktree seu e destacado (detached). **Veredito: APROVADO COM RESSALVAS.**

| Achado ⚠️ | Tratamento (commit `08c76309`) |
|---|---|
| 1. `porta8101` saía sempre 0 (`1F75` = 8053) | trocado por `1FA5`, com controlo positivo. No run deu `porta8101=1` |
| 2. O filtro de boot perdia «Etnias ouvindo em» | `ouvindo` entrou no grep. No run a linha aparece |
| 3. `DEPLOY_SSH_USER` (e o host, se houvesse timeout) podia ir para o artifact | máscara no próprio pipe (`perl -pe`, sem buffer) nos **dois** steps, incluindo o do 041.1 |
| 4. Pior caso de cerca de 24 min, contra os 10 do job | tetos por step, por ssh, no curl e no ttfb. O run real durou **35 s** |

Estas correções **não passaram por uma 2.ª ronda do validador**, e isso fica declarado. Estão cobertas pelo controlo positivo e pelo próprio run. As notas ℹ️ ficam registadas no relatório do validador. Algumas pesam na leitura dos números abaixo:
- com n=15, o p95 é o máximo;
- o TTFB via Caddy inclui o handshake TLS;
- o log do servidor não vê os hits de cache do browser;
- a `-shm` muda com um leitor readOnly.

## 4. Frente C — números medidos (run 50584024090, 2026-12-20T05:06Z)

### 4.1 Host e containers

| Métrica | Valor |
|---|---|
| Host | 4 vCPU, 15 987 MiB de RAM, sem swap |
| RAM | 1 690 MiB usados, 14 293 MiB em buff/cache, 14 296 MiB disponíveis |
| Uptime e carga | 43 dias; load 0,66 / 0,23 / 0,13 |
| Disco do host | `/dev/sda1` com 193 G: 101 G usados (53 %), 93 G livres |
| `casa-opy-opy-1` | CPU **0,13 %**, RAM **114,1 MiB / 3 GiB (3,71 %)**, 11 PIDs |
| `casa-opy-soketi-1` | CPU 1,08 %, RAM 45,3 MiB / 256 MiB (**17,7 %** do limite) |
| `casa-opy-redis-1` | 3,3 MiB / 160 MiB |
| `etnias-caddy-1` | CPU 0,46 %, 30,5 MiB; NetIO 487 GB / 369 GB desde 04/12 |
| `casa-opy-video-worker-1` | CPU 6,22 %, 26,8 MiB / 2 GiB |

O `docker stats --no-stream` é um único instante, a uma hora de pouco tráfego (05:06Z, 02:06 em Brasília). **Não é pico.**

Há mais containers no mesmo host, fora do escopo:
- `casa-opy-homolog`, com o seu soketi, redis e video-worker;
- `casa-opy-whatsapp` (343 MiB);
- `tupan-game`;
- `casa-opy-live-1`.

Ver o achado N-2.

### 4.2 Arranque e restarts

| Métrica | Valor |
|---|---|
| `casa-opy-opy-1` StartedAt | 2026-12-20T04:14:33.476Z (deploy de `aec83a62`) |
| Primeira linha de log | 04:14:34.673Z (ExperimentalWarning do `node:sqlite`) |
| «Etnias ouvindo em …:8101» | **04:14:34.680Z**, ou seja, **~1,20 s** entre o arranque do container e o listen |
| Restarts / OOMKilled | **0 / false** em todos os 13 containers que estão a correr. O opy, o video-worker e o homolog estão `healthy` |
| soketi, redis, caddy | a correr desde 04/12 (16 dias), 0 restarts |
| Legado | `etnias-web-1` e `etnias-db-1` estão `exited` desde 06/11 (o db está `unhealthy`) |

Os ~1,2 s vão do arranque do processo até ao listen. Não incluem o build da imagem nem o `up` do compose.

### 4.3 Disco e mídia

| Item | Valor |
|---|---|
| `/data` (dentro do container) | **3,7 G** (no 041.1 eram 3,6 G) |
| `/data/map-tiles` | **65,7 M**, 4 646 ficheiros |
| `media-<id>.bin` | **4 458 ficheiros, 3 369,2 MiB**, média de 773,9 KiB |
| `media-<id>.type` | 4 458 (um por `.bin`) |
| **`media-<id>.json` (base64 legado)** | **0**. Já não há anexos em base64 em `/data` |
| `media-<id>.tmp` | 1 (270 KiB): upload em curso ou órfão |
| Estado e backups em `/data` | `community.sqlite` 22,1 MiB + `-wal` 4,0 MiB · 3× `community.sqlite.<id>` (backups do publicar.sh) 66,1 MiB · 3× `-wal.<id>` 7,2 MiB · `community.json` 13,3 MiB (parado desde 04/12) · `.pre-sqlite-backup` 13,3 MiB · 2× `community.json.<id>` 7,0 MiB · `community.json.<id>.tmp` 3,5 MiB · `payments.sqlite-wal` 3,9 MiB |
| `/srv/casa-opy` | `legacy-media` **8,6 G** · `preview` 553 M · `deploys` 246 M · `legacy-import.json` 5,9 M |

### 4.4 SQLite (`community.sqlite`, readOnly)

| Item | Valor |
|---|---|
| Páginas | `page_count` 5 649 × `page_size` 4 096 = **23,1 MB**; `freelist_count` 1 |
| `list_items` | **24 403 linhas, 13,55 MB de JSON**. Por bytes: posts 7 953 (7,00 MB) · accounts 9 030 (4,33 MB) · dms 2 260 (0,99 MB) · followEvents 5 049 (0,57 MB) · chatGroups 34 (0,39 MB) · communities 77 (0,28 MB) |
| `map_entries` | **5 841 entradas, 1,88 MB**. follows 3 340 (1,24 MB) · friends 1 630 · etnia 183 · chatPreferences 260 · pushSubscriptions 126 · friendRequests 302 |
| `kv_root` | 85 chaves, 0,83 MB |
| `meta` | `initialized` e `schema_version`, 1 byte cada; `quick_check=ok` |

Comparação com o 042:
- O estado sintético local tinha 24 174 linhas e 12,78 MB; produção tem **24 403 linhas e 13,55 MB**. O sintético era representativo (≈ 0,94× em bytes), e os números de transact local do 042 (p95 ≤ 3,2 ms) foram medidos sobre um estado do tamanho certo.
- Os `followEvents` passaram de 5 000 para **5 049**. O teto de 5 000 que o 041.1 encontrou já não trunca, o que bate com o fix do 038.1b (`abe6aed2`).

### 4.5 TTFB do lado do servidor (15 amostras por rota)

A estatística é por *nearest rank*: com n=15, o p50 é a 8.ª amostra e **o p95 é o máximo**.

| Rota | Direto no app (node → 127.0.0.1:8101, `identity`) p50 / p95 | Via Caddy (curl `--resolve` → 127.0.0.1:443, TLS novo a cada amostra) p50 / p95 | Via Caddy sem o handshake (ttfb − tls) p50 / máx |
|---|---|---|---|
| `/api/health` | **1,75 / 10,87 ms** (1.ª amostra fria; as outras ≤ 2,2) | 14,76 / 17,42 ms | 2,19 / 3,33 ms |
| `/entrar/` | **1,00 / 2,15 ms** (17 014 B) | 15,11 / 18,22 ms (5 630 B comprimido) | 3,17 / 5,64 ms |
| `/` | **1,04 / 1,76 ms** | 15,55 / 18,26 ms | 3,34 / 4,64 ms |

O handshake TLS em loopback deu p50 de 11,96 ms (máx 15,18, n=45). Visto da máquina local, o TTFB público de `/api/health` foi **398 ms**.

**Conclusão:** o servidor responde em 1–3 ms e o Caddy acrescenta ~1–2 ms mais o TLS. Os **~390 ms do TTFB público do 042 (p50 388) são rede ou RTT**, não servidor.

### 4.6 Tráfego real (log do Caddy, última hora até 05:06Z, só agregados)

| Métrica | Valor |
|---|---|
| Linhas / acessos | 661 linhas, **653 pedidos tratados**, 21 linhas nos últimos 5 min |
| IPs distintos | **71** (`remote_ip` = `client_ip`). Não é DAU: NAT e IPv6 distorcem, e a janela é de 1 h de madrugada |
| WebSocket (`/app/`, soketi) | 30 upgrades (status 101) |
| Status | 2xx 544 · 3xx 73 · 1xx 30 · 4xx 4 · **5xx 2** |
| `/api/media*` | 31 pedidos: 200 = 17, 206 (range, vídeo) = 14, **304 = 0** |
| Duração, todos exceto `/app/` (n=623) | <10 ms 417 (67 %) · <50 ms 59 · <100 ms 4 · <250 ms 26 · <500 ms 53 · <1 s 59 · <2,5 s 4 · ≥2,5 s 1. **p50 < 10 ms; p95 entre 500 ms e 1 s** |
| Duração, `/api/*` (n=205) | <10 ms 104 (51 %) · <50 ms 38 · <100 ms 3 · <250 ms 11 · <500 ms 24 · <1 s 21 · <2,5 s 4. **p50 ≈ 10 ms; p95 entre 500 ms e 1 s** |

A `duration` do Caddy é o tempo total do pedido, incluindo o envio do corpo ao cliente. Num pedido de mídia ou num cliente lento mede rede, não servidor. O p95 do `/api/*` entre 500 ms e 1 s **não é o TTFB do servidor** (que deu 1–3 ms em loopback). Para separar as duas coisas é preciso saber por endpoint, e isso não foi medido (ver P-3).

### 4.7 Conexões ESTABLISHED (05:06Z)

| Onde | Valor |
|---|---|
| `etnias-caddy-1` (netns) | 7 no total, **4 na porta 443** |
| `casa-opy-soketi-1` | **2 na porta 6001** |
| `casa-opy-opy-1` | 1 na porta 8101 (o próprio pedido de medição, ou o Caddy) |
| Host `ss` :443/:80 | 0. As portas publicadas pelo Docker fazem DNAT; o número que vale é o do netns do Caddy |

## 5. Frente D — INP/CLS e cobertura de CSS

**Não foram medidos nesta sessão.** O HI5 de 45 min foi para A, B, C e o SEG4. Ficam para o **042.5.1**: INP com cliques trusted em `/entrar/`, `/` e `/chat/`, e cobertura de CSS por rota.

## 6. Lacunas do 042: estado depois do 042.5

| Lacuna do 042 | Estado | Número |
|---|---|---|
| docker stats CPU/RAM | ✅ **fechada** (um instante, fora do pico) | opy 0,13 % CPU e 114 MiB de 3 GiB; host 16 GB com 14 GB livres |
| Boot/restart do container | ✅ **fechada** | ~1,20 s até ao listen; 0 restarts; 0 OOM |
| du de `/data`, map-tiles e mídia | ✅ **fechada** | 3,7 G; map-tiles 65,7 M; mídia 3 369 MiB em 4 458 `.bin` |
| Anexos em base64 (`.json` contra `.bin`) | ✅ **fechada** | **0 `.json`**, 4 458 `.bin` |
| TTFB do lado do servidor | ✅ **fechada** | direto p50 1,0–1,75 ms; via Caddy sem TLS p50 2–3 ms |
| Conexões ativas | ✅ **fechada (instante)** | Caddy 4 em :443; soketi 2 em :6001; 30 upgrades de WS por hora |
| Hit rate e custo de mídia | ⚠️ **parcial** | 31 pedidos/h (17 × 200, 14 × 206, 0 × 304). O hit rate de cache do browser ou do SW não se vê no servidor (n/d) |
| DAU / simultâneos | ⚠️ **parcial** | 71 IPs distintos em 1 h às 05Z. **DAU n/d** (precisa de RUM ou de uma janela de 24 h) |
| INP em `/entrar/`, `/` e `/chat/` | ❌ n/d | 042.5.1 |
| Cobertura de CSS | ❌ n/d | 042.5.1 |
| Transact ao nível HTTP com estado grande | ❌ n/d | o tamanho real já está medido (24 403 linhas e 13,55 MB); o teste HTTP fica por fazer |
| RUM (web-vitals reais) | ❌ n/d | fora do escopo, por R18.6 |

## 7. Achados novos e pendências

- **N-1.** Há 3,5 MiB de `community.json.<id>.tmp` e 1 `media-<id>.tmp` em `/data`, e cerca de 110 MiB de backups e resíduos (`community.sqlite.<id>` ×3, `.wal.<id>` ×3, `community.json*` ×4). É dívida de higiene; quem decide a retenção é o operador.
- **N-2.** O **homolog** (`casa-opy-homolog` com o seu soketi, redis e video-worker), o `casa-opy-whatsapp` e o `tupan-game` correm **no mesmo host de produção**. Não há impacto medido agora (CPU baixa), mas partilham disco e RAM com produção.
- **N-3.** O soketi está a 17,7 % do limite de 256 MiB com 2 conexões, ou cerca de 45 MiB em repouso. Vigiar sob carga.
- **N-4.** Houve 2 respostas 5xx na hora medida. A causa não se mediu, porque não se exportam URIs.
- **P-1.** Para o DAU, é preciso uma janela de 24 h no Caddy, com um agregado igual a este, ou RUM. Mudar `--since 1h` exige PR.
- **P-2.** O hit rate de mídia só se mede com um contador no cliente ou no SW. Cabe na decisão sobre RUM.
- **P-3.** Para explicar o p95 de 500 ms–1 s do `/api/*`, é preciso um histograma por endpoint sem IDs, numa próxima extensão do workflow.
- **P-4.** O artifact dura 1 dia, e por isso o bruto foi copiado para `_logs/UTAC042.5_medicao-vps.txt`.

## 8. Artefactos

- `.github/workflows/medir-vps.yml`: commits `b835a441` e `08c76309`, merge `9bee045f`.
- `_logs/UTAC042.5.spec.yml`: o spec da skill UTAC.
- `_logs/UTAC042.5_medicao-vps.txt`: o artifact `medicao-vps` do run 50584024090, sem edição. Inclui a secção 041.1 do mesmo run. Foi verificado que não contém e-mails nem IPs além de 127.0.0.1, e que `<host>`/`<user>` não aparecem, porque o SSH não falhou.
- `_logs/UTAC042.5_SEG4_VALIDADOR.md`: o relatório do validador.
- `Desktop/RELATORIO-UTAC042-PERFORMANCE.txt`: secção §12. `Desktop/RELATORIO-UTAC042.5.txt`: resumo executivo.

**Aprovação do environment:** feita via API (`POST /actions/runs/50584024090/pending_deployments`, env `production` id 31108779405, com comentário), autorizada pelo operador (R18.4).
