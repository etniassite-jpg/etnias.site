# UTAC 042 — SEG5 Verificação (diagnóstico entregue, R18 registadas, logs versionados)

Data: 2026-12-19 (hora local). Verificação feita com `git`, `gh` e `curl` — nada foi corrido na VPS,
nada foi alterado no app. O UTAC 042 é **só leitura**: o "verde" aqui é o do diagnóstico estar
completo, medido, validado e versionado — não há deploy nem código de produção a verificar.

## 5.1 Cadeia de custódia do diagnóstico

| Peça | Onde está | Estado |
|---|---|---|
| SEG-1 baseline/desvios/método | `_logs/UTAC042_SEG-1.md` | ✅ no commit `1e4a0db8` |
| SEG-2 medição consolidada (4 quadros) | `_logs/UTAC042_SEG-2_MEDICAO.md` | ✅ idem |
| SEG-3 plano priorizado + R18 (§E.5) | `_logs/UTAC042_SEG-3_PLANO.md` | ✅ idem — **com E.5.1, as 7 respostas do R18** |
| SEG-4 validador adversarial | `_logs/UTAC042_SEG4_VALIDADOR.md` | ✅ idem — veredicto **APROVADO COM RESSALVAS**, 8 achados ⚠️ tratados |
| Frentes A–D | `_logs/UTAC042_FRENTE-{A,B,C,D}.md` | ✅ idem |
| Relatório para o Desktop | `C:\Users\Moltbot\Desktop\RELATORIO-UTAC042-PERFORMANCE.txt` (22 155 B) | ✅ entregue 18/12 23:25 |
| Dados brutos (fora do repo) | `C:/Users/Moltbot/utac042/out/*.json` (96 MB a pasta toda) | ✅ no Moltbot |

## 5.2 Commit e versionamento

```
1e4a0db8  docs(UTAC042): diagnóstico de performance — SEG-1..SEG4, frentes A-D, relatório [skip actions]
8 files changed, 493 insertions(+)
```
- Ficheiros nomeados um a um (nunca `git add -A`): `UTAC042_SEG-1.md`, `UTAC042_SEG-2_MEDICAO.md`,
  `UTAC042_SEG-3_PLANO.md`, `UTAC042_SEG4_VALIDADOR.md`, `UTAC042_FRENTE-A.md` … `-D.md`.
- Push: `108d3f22..1e4a0db8  main -> main` (o remote avisou "3 of 3 required status checks are
  expected"; o push entrou e não disparou pipeline — `gh run list` **não** mostra run nova para
  `1e4a0db8`, logo `[skip actions]` funcionou).
- `_logs/UTAC042.2_SEG-1.md` **não** entrou neste commit (pertence ao 042.2, fica untracked).
- `git diff HEAD` no código de produção = 0: `108d3f22` continua a ser o commit de produção.

## 5.3 Produção (reconfirmada de fora, sem alterações)

| Verificação | Resultado |
|---|---|
| `GET /api/health` | `{"ok":true,"commit":"108d3f22"}` — inalterado (não houve deploy) |
| `GET /assets/opy/etnias-logo.png` sem `Accept` | `200 image/png 41 321 B` |
| `GET /assets/opy/etnias-logo.png` com `Accept: image/webp` | `200 image/webp 6 568 B` |
| Negociação WebP | ✅ confirmada (o achado do validador: o `.webp` vive só na VPS e não no git) |

## 5.4 Checklist de fecho (o que o enunciado do 042.2 exigia como pré-requisito)

| # | Item | Estado |
|---|---|---|
| 1 | 8 logs `_logs/UTAC042_*.md` existem | ✅ |
| 2 | 8 logs commitados com `[skip actions]` | ✅ commit `1e4a0db8`, sem run nova |
| 3 | 7 R18 respondidas | ✅ `SEG-3 §E.5.1` (1-7: alvos aprovados; PR 042.0 autorizado; Playwright/Lighthouse autorizados em `C:/Users/Moltbot/utac042`; ordem 042.2→042.1→042.3→042.0→042.4→042.5; RUM como proposta do 042.5; **vídeo ao toque**; run 50428449176 a aprovar) |
| 4 | Run `50428449176` aprovada | ✅ aprovada via API (`POST .../pending_deployments`, `state=approved`, environment `production` id 31108779405) → **`completed` / `success`** às 02:54:53Z (reconfirmação de WAL/env; não bloqueava) |
| 5 | Validador adversarial (GATE 9) | ✅ APROVADO COM RESSALVAS; 8 achados ⚠️ corrigidos e 1 achado novo acionável (`.webp` fora do git) → abriu a Frente A do 042.2 |
| 6 | SEG5 + SEG6 | ✅ este ficheiro + `UTAC042_SEG6_FECHO.md` |

## 5.5 O que NÃO foi medido (declarado no 042, mantido aqui)

DAU / utilizadores simultâneos (não existe métrica) · RUM / web-vitals reais (não há telemetria;
LGPD) · `docker stats` (CPU/RAM) e tempo de boot/restart do container (pedido no PR 042.0) ·
número de anexos em base64 (a contabilizar no 042.4) · hit-rate do cache de mídia · INP em
`/entrar/`, `/` e `/chat/` · cobertura de CSS · TTFB lado-servidor em loopback (só se vê de fora,
RTT ~380 ms) · `transact` ao nível HTTP com estado grande.

Nenhum destes foi estimado ou arredondado para "parecer medido".

## 5.7 Reconfirmação da VPS (run 50428449176, `success`, artifact 17287666399)

Aprovada em `production` e concluída às 02:54:53Z. Artifact descarregado para
`C:/Users/Moltbot/utac042/out/run50428449176/medicao-vps/medicao-vps.txt` (9 265 B). Confirma o que
o 041.1 dizia, sem nada de novo (não traz os comandos do PR 042.0):

| Item | Valor reconfirmado |
|---|---|
| `OPY_STORAGE_ENGINE` / `OPY_STORE_FLUSH_MS` | `sqlite` / `1500` (no container; **ausente das 30 chaves do `.env`** — vem do default do compose `:57`) |
| `OPY_REALTIME_PROVIDER` | **`pusher`** (valor do env do container) e `PUSHER_*` presentes no `.env` (9 chaves) |
| `NODE_ENV` / `PORT` / `OPY_BEHIND_PROXY` | `production` / `8101` / `1` |
| `journal_mode` / `quick_check` | **`wal`** / **`ok`** |
| `community.sqlite` / `-wal` | 24 035 328 B (22,9M) / 6 184 152 B (5,9M) |
| Linhas | accounts 9 013 · posts 7 875 · dms 2 240 · followEvents 5 029 · communities 77 · chatGroups 34 |
| `page_count` × `page_size` | 5 868 × 4 096 · `kv_root` 83 chaves |
| Imagens em produção | `casa-opy-opy-1` Up About an hour (healthy) · `casa-opy-soketi-1` + `redis` Up 2 weeks · `etnias-caddy-1` Up 2 weeks |

Nota: com `OPY_REALTIME_PROVIDER=pusher` lido no env do container (e não só na CSP), o
"há WebSocket em produção" deixa de ser só indício de configuração — o que continua **não** medido
é a taxa de ligações activas.

## 5.8 Custo

Não medido: a sessão do 042 correu noutra sessão e não há leitura de saldo no início dela.
Saldo DeepSeek lido agora: **USD 3,40** (topped_up 3,40 · granted 0,00). Delta fiável ⇒ não medido.
