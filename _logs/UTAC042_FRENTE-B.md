# UTAC 042 — Frente B: rede e polling

## B.1 Inventário estático dos temporizadores (preview/*.js)

| # | ficheiro:linha | intervalo | o que chama | condição / freio |
|---|---|---|---|---|
| 1 | `preview/preview.js:3776` | **20 s** (4 s em `/chat/`) | `refresh()` (estado inteiro pelo `GET /api/community`) | **só se `OpyRealtime` não estiver ligado**; pára em `hidden`, com story/live abertos ou `busy`; exclui `/entrar/`, `/chat/`, `/admin/` |
| 2 | `preview/chat.js:1499` (chamada; `opyEvery` definido em `:1498`) | **4 s** | `refresh()` do chat | **só sem realtime** (`isConnected()` → só ressincroniza subscrição); `hidden` sai; backoff por inatividade: ×2 após 60 s, ×4 após 5 min, ×2 no modo "poupar dados" |
| 3 | `preview/calls.js:210-213` | **3 s** visível / **8 s** `hidden` / **1 s** (a tocar) ou **2 s** (em chamada) | `poll()` → `GET /api/community?view=calls` | **só sem realtime**; com WS ligado o timer passa a **15 s sem pedido** (`calls.js:210`) |
| 4 | `preview/calls.js:319` e `:344` | 5 s (10 s `hidden`, 1,5 s em chamada); 3 s em `/chat/` | `gpoll()` (chamada de grupo) | só com chamada de grupo / rota messages |
| 5 | `preview/calls.js:361` | **800 ms** | `gpoll()` | só em `/chat/` |
| 6 | `preview/calls.js:333` | 8 s | `gcall_beat` | só com chamada de grupo ativa |
| 7 | `preview/panels.js:6,91` (`opyEvery`) | **15 s** | `load()` da lista de notificações/conversas do painel | **não verifica realtime**; para em `hidden`; backoff ×2/×4 + poupar dados |
| 8 | `preview/panels.js:232` (`opyEvery`) | **5 s** | `load()` da conversa aberta no painel | **não verifica realtime**; backoff igual |
| 9 | `preview/admin.js:1358` | 60 s | `load(false)` | só na área admin, `hidden` sai, pausa em diálogos |
| 10 | `preview/live.js:104,280` | `LIVE_POLL_MS = 2000`, `LIVE_BEAT_MS = 15000` (`live.js:7`) | `liveApi({action:'live_watch'})` etc. | só com live aberta |
| 11 | `preview/guardiao.js:963` | 1 s | `refreshMetrics` (só UI, local) | só a rastrear |

Tabela gerada por varrimento de `setInterval(`/`setTimeout(` em `preview/*.js` filtrando chamadas de rede (39 linhas), lido uma a uma.

## B.2 Sessão headless de 5 min (aba ativa, `/`, com sessão)

Browser headless, 300 s de janela depois de 5 s de aquecimento (a carga inicial não conta), `document.visibilityState = visible`, **sem WebSocket** (o servidor local não tem Pusher configurado: `GET /api/community?view=realtime_config` → `{"enabled":false,"provider":"null"}`; é o **mesmo modo de fallback** de um utilizador cujo WS falhe). Base de dados sintética com 1 conta. Saída: `C:/Users/Moltbot/utac042/out/polling-feed.json`.

| endpoint | intervalo esperado | chamadas em 5 min | /min | /h (projeção) | KB |
|---|---|---|---|---|---|
| `GET /api/community?view=calls` | 3 s | **100** | 20,0 | **1 200** | < 1 |
| `GET /api/community` (refresh do estado) | 20 s | **15** | 3,0 | **180** | < 1 |
| **total** | — | **115** | **23,0** | **1 380** | — |

- `wsAttempts = 0`, `sseAttempts = 0` → **não há WebSocket nem SSE** neste modo; tudo por `fetch` polling.
- O número do AUD-18 (**~1.200 pedidos/h/aba**) **é reproduzido exatamente** — e a conta é: `calls` a 3 s = 1.200/h + refresh a 20 s = 180/h.
- O intervalo real medido bate com o código: 100 chamadas em 300 s = 3,0 s; 15 em 300 s = 20,0 s.

## B.3 Produção: com ou sem WebSocket? (INFERÊNCIA, não medição)

O polling do item 1/2/3 **desliga-se** quando `window.OpyRealtime.isConnected()` é verdadeiro (`preview.js:3776`, `chat.js:1498`, `calls.js:209`). Em produção, o cliente recebe `enabled:true` se `PusherBroadcaster.isConfigured()` (`preview/server/realtime/pusher-provider.mjs:52-67`), o que depende das chaves `PUSHER_*` — e o artifact da 041.1 mostra, no `.env` da VPS, `PUSHER_APP_ID`, `PUSHER_APP_KEY`, `PUSHER_APP_SECRET`, `PUSHER_HOST`, `PUSHER_PORT`, `PUSHER_PUBLIC_HOST`, `PUSHER_PUBLIC_PORT`, `PUSHER_PUBLIC_TLS`, e `OPY_REALTIME_PROVIDER=pusher`, com `casa-opy-soketi-1` e `casa-opy-redis-1` `Up 2 weeks`.
⇒ **Indícios de WebSocket em produção** (Pusher/soketi): o CSP de produção devolve `connect-src … wss://etnias.site wss://etnias.site:443` (curl hoje) e `isConfigured()` (`preview/server/realtime/pusher-provider.mjs:41-43`) exige APP_ID+KEY+SECRET+CLUSTER, todos presentes por nome no `.env`. Logo o caso normal é **não** ter os 1.200/h. **Não foi possível confirmar com sessão própria em produção** (sem credenciais de conta; criar conta na VPS não é permitido neste UTAC) — a conclusão apoia-se nos nomes das chaves e nos containers.
⇒ **O que sobra de polling mesmo com WS:** itens 7 e 8 (`panels.js`, 15 s e 5 s) **não** consultam `isConnected()`; só correm quando o painel de notificações/conversa está aberto, com backoff por inatividade. E o item 9 (admin, 60 s).

## B.4 Candidatos a WebSocket/SSE ou a intervalo maior

| candidato | hoje | proposta | porquê |
|---|---|---|---|
| `calls` poll (3 s) | 1.200 pedidos/h/aba **sempre que o WS falha** | manter WS como único caminho; se cair, 15 s (não 3 s) e avisar "reconectando" | é o maior consumidor; e um WS em baixo transforma cada aba num gerador de 1.200 req/h |
| refresh de estado (20 s, `/`) | 180/h | SSE/WS "estado mudou" (já existe Pusher) e, no fallback, 30–60 s | o payload é o snapshot inteiro (ver Frente C) |
| `panels.js` 5 s / 15 s | 720/h e 240/h com painel aberto | evento Pusher (já há canal de notificações) | não verifica `isConnected()` hoje |
| `admin.js` 60 s | 60/h | 120 s + botão "atualizar" | aceitável, mas ainda é polling |

## B.5 Evidência

- Código: as linhas da tabela B.1.
- Medição: `out/polling-feed.json` (115 pedidos / 300 s; 100 em `view=calls`, 15 em `/api/community`).
- Realtime: `preview/realtime.js:149` (`isConnected`), `preview/realtime.js:166-174` (carrega `/assets/vendor/pusher.min.js`), `preview/server/realtime/pusher-provider.mjs:52-67`, `preview/server/community.mjs:939-949` (`view=realtime_config`).
- `.env` da VPS (só nomes): `_logs/UTAC041.1_MEDICAO.md`, tabela "Nomes das chaves do `.env`".
