# UTAC 042 — Frente D: banco e mídia

## D.1 `community.sqlite` — coleções (só leitura; artifact da 041.1, run 50398340140, 22:33Z)

`list_items` (contagem e bytes do JSON por item):

| coleção | linhas | bytes (JSON) | MB | média/item |
|---|---|---|---|---|
| `posts` | 7 863 | 6 918 880 | 6,60 | 880 B |
| `accounts` | 9 011 | 4 299 261 | 4,10 | 477 B |
| `dms` | 2 190 | 957 414 | 0,91 | 437 B |
| `followEvents` | 5 000 | 565 000 | 0,54 | 113 B |
| `chatGroups` | 33 | 390 791 | 0,37 | 11,8 KB |
| `communities` | 77 | 274 934 | 0,26 | 3,6 KB |
| **soma** | **24 174** | **13 406 280** | **12,78** | — |

`map_entries`: follows 3 327 · friends 1 628 · friendRequests 297 · chatPreferences 256 · etnia 177 · pushSubscriptions 121.
`kv_root`: **83 chaves**. Maiores: `guardiao` 130 247 B · `adminLog` 110 016 B · `guardiaoNotices` 109 401 B · `conexaoLikes` 76 957 B · `conexaoPasses` 50 982 B.
`meta`: `initialized=1`, `schema_version=1`. `journal_mode=wal`, `page_count=5835`, `page_size=4096` → 22,8 MB; WAL 5,9 MB. `quick_check=ok`. `followEvents` = 5 000 = teto do `slice(-5000)` (já apontado na 041.1).

Leitura destes números: **o estado é pequeno** (12,8 MB de JSON úteis, 22,8 MB de ficheiro, 18 464 768 B no ensaio sintético equivalente) e cabe inteiro em RAM (182 MB de RSS medidos no ensaio). O caminho quente não é o tamanho do banco.

## D.2 Anexos em base64 — **não medido** (declarado)

O que se sabe pelo código (não é medição de produção):
- Anexos novos: `.bin` + `.type` (`preview/server/local-store.mjs:98-134`, comentário "Anexos novos ficam em binário…").
- Anexos antigos: `media-<uuid>.json` com base64, lidos ainda hoje.
- `scripts/opy-media-binarize.mjs` converte (ensaio por omissão; `--apply` grava, confere byte a byte e só então apaga o `.json`).
- **Não há marcador no estado** que diga se o `--apply` correu na VPS; e o artifact do workflow não lista `/data` de mídia (só `du -sh /data` = 3,6 GB e os `community*`). ⇒ **não foi possível contar**. Comando que resolveria (exige comando novo no workflow → PR 042.0, R18-b):
  `docker exec casa-opy-opy-1 sh -c 'ls /data/media-*.json 2>/dev/null | wc -l; ls /data/media-*.bin 2>/dev/null | wc -l'`
- Inferência (não medição, declarada como tal): o estado tem 12,8 MB com 7 863 posts e 2 190 DMs; se houvesse anexos grandes em base64 dentro do estado, o JSON seria muito maior. O que resta é mídia em ficheiros no volume `/data` (3,6 GB), onde a diferença é de 33% de bytes por anexo (base64 vs binário).

## D.3 Custo de leitura de mídia e cache — **não medido**

- Cache em RAM: `RECENT_LIMIT = 96 * 1024 * 1024` (`preview/server/local-store.mjs:114`).
- **Não existe contador de hits/misses** no código (`grep hits|misses|stats` em `local-store.mjs` → vazio) ⇒ cache hit rate é **não medido** e só se mede instrumentando (mexer em código → fora do escopo).
- Custo de leitura não cacheada de um ficheiro grande: não medido (não há um ficheiro de mídia conhecido na VPS acessível por leitura; o artifact não traz tamanhos de `/data` de mídia).

## D.4 Métricas de utilização — **não medidas**

- DAU / utilizadores simultâneos: **não existe métrica** no sistema (nenhuma telemetria/RUM instalada; RUM com consentimento LGPD é decisão do operador → proposta, não execução).
- Pedidos/min reais por utilizador em produção: não medido (seria preciso log de acesso do Caddy, que não está no workflow).

## D.5 Evidência

- `_logs/UTAC041.1_MEDICAO.md` e `.../UTAC041.1-ETNIAS/_logs/medicao-vps_run50398340140.txt` (linhas 168-369: SQLite; 46-100: `.env`, `/data`).
- `preview/server/local-store.mjs:98-134`, `:114`; `scripts/opy-media-binarize.mjs:1-25`.
