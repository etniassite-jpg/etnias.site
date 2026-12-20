# UTAC042.7.4 — SEG-2 · Fases 1 e 2: testes de mutação #31–#34 (+ #36/#37) e frase da /privacidade/

Data: 2026-12-20, 23:38–23:55Z · base 7107c47a · worktree `wt-utac042.7.4`.

## Decisões do operador (R18, respondidas às 23:45Z — registadas aqui, no relatório e na memória)

| R18 | decisão |
|---|---|
| R18-1 regressão | O defeito do #37 (criação de comunidade sem foto/capa, SEG-1 adenda) **não para este UTAC**: abre-se o **042.7.4b** (fix em `community.mjs:2458` + teste de mutação + validador + deploy). Aqui o teste desse caminho fica `todo` com a descrição do defeito. |
| R18-2 escopo | Testes de #31–#34 + caminhos de servidor de #36/#37. #35/#38 só marcação/CSS: sem teste. |
| R18-3 frase | Redação **precisa** (opção 1). Sem a cláusula de tela bloqueada: é comportamento geral dos avisos, coberto pela frase sobre o serviço do navegador. |
| R18-4 validador | **2 rondas aprovadas antes do merge** (resposta do operador sobre o deploy). |
| R18-5 deploy | O operador aprova na UI o run 50694430496 (#38). Só depois disso: merge do 042.7.4 e aprovação via API **só** do run do 042.7.4. O health final = SHA do merge do 042.7.4 (inclui o #38). |
| R18-6/7/8 | Valores por omissão do enunciado: parar se preview.js > 400 000 B; parar se houver falhas de suíte fora das de ambiente; numeração 042.7.4 (este), 042.7.4b (fix #37), 042.7.5 (/conexao/ P1), 042.7.5b (/conexao/ P2, se for preciso). |

## Ficheiros novos

- `tests/opy/utac04274-karuan.mjs` — 11 testes (node:test): push.mjs, calls.mjs, sw.js e stories.js num vm com DOM mínimo, mais a guarda do texto da /privacidade/.
- `tests/opy/utac04274-karuan2.mjs` — handler real de `/api/community` com o store em memória (o mesmo arnês do comment-media.mjs). O `sendPush` é trocado por um gravador via `registerHooks`; o resto do push.mjs é o real. Mais 1 `todo` (defeito do #37).

## Caminhos cobertos

| PR | caminho | teste |
|---|---|---|
| #34 | `sendPush`: `ttl` numérico (incluindo 0) → `TTL`; `urgency` só se vier; sem eles, 86400 e nenhuma urgency | karuan · push |
| #34 | `call_start`: `notify=[quem recebe]`; payload com o nome, `ttl:45`, `urgency:'high'`, `tag call-<id>`, `href /chat/?call=<id>` | karuan · call_start |
| #34 | `call_end`: «Chamada perdida» só quando o autor desiste enquanto toca; mesma tag do toque; sem ttl (1 dia); (voz)/(vídeo) | karuan · call_end ×2 |
| #34 | recusar, ou encerrar uma chamada atendida, não gera aviso | karuan · call_end |
| #34 | handler: `callResult.notify` → `pushNotice` → `sendPush` (toque, perdida, recusa sem aviso) | karuan2 |
| #34 | sw.js `push`: chamada → `requireInteraction`, `vibrate`, ação «Atender», `data.kind`; os outros avisos sem nada disto | karuan · sw ×1 |
| #34 | sw.js `notificationclick`: «Atender» só abre `/chat/?call=<id>` (= tocar no aviso); com aba aberta, navega + focus | karuan · sw ×1 |
| #31 | stories: 202 → até **15** novas tentativas de **2,5 s** com «Otimizando vídeo… (N%)»; à 16.ª, erro «HTTP 202» + «Tentar novamente»; a sonda pede `Range: bytes=0-1`, `no-store`, `same-origin` | karuan · stories |
| #31 | fechar o visualizador ou trocar de story corta o ciclo (sem vídeo novo, sem sonda nova) | karuan · stories |
| #32 | sem 202: erro imediato com `HTTP <status> · mídia <code>`; falha de rede mostra a mensagem | karuan · stories |
| #32 | `canplay` tira o `is-loading` | karuan · stories |
| #33 | foto de comentário gravada como **objeto** é servida (200) a quem vê a publicação; numa publicação privada dá 404 | karuan2 |
| #33 | a mídia do story é resolvida **antes** da varredura de publicações: com uma publicação de `comments` não iterável, o story continua a dar 200 | karuan2 |
| #36 | `viewerProfiles` só para o autor (o não-autor recebe `[]`); mais recente primeiro; leva `avatar`; no máximo 20 (com 24 views) | karuan2 |
| #37 | `community_create` guarda `avatarId` UUID e descarta `coverId` que não é UUID; capa de comunidade alheia → 403; capa do dono → `mediaId` na resposta e gravada | karuan2 |
| #37 | **`todo`**: `community_media` sem `communityId` devolve `mediaId` — **falha hoje** (defeito, 042.7.4b) | karuan2 |
| lgpd | `pushSubscriptions` apagadas na exclusão (`lgpd.mjs:188`) — **já coberto** por `tests/opy/lgpd.mjs:40`; a mutação L1 confirma | lgpd |
| Fase 2 | a frase da /privacidade/ existe e continua verdadeira (nome no toque; «Chamada perdida» com o nome) | karuan · privacidade |

**Fora (declarado):**
- `creator.js` `framedFile` com dimensões 0 (#31);
- `calls.js` `?call=` → `poll()` imediato (#34);
- `ready()` sem a guarda `loading` (#32): equivalente observável, porque `is-loading` já saiu;
- `page.php` / `?v=` / `VERSION` do sw.js: só cache-busting.

## Mutação — 44 mutantes, 43 mortos, 1 equivalente

Corredor `C:\Users\Moltbot\utac042\u04274\mutar.py`. Cada mutante:
1. aplica cada edição, exigindo exatamente 1 ocorrência (com fallback para CRLF);
2. corre o teste e exige `exit≠0`;
3. repõe o ficheiro e confere o md5 contra o original. Os md5 ficaram iguais em todos os 44.

Listas: `mutantes*.json`. Resultados: `resultado-r0*.json`.

| grupo | mutantes | mortos |
|---|---|---|
| push.mjs (P1–P4: ignorar ttl, tirar urgency, aceitar ttl texto, inventar urgency) | 4 | 4 |
| calls.mjs (C1–C9: título sem nome, ttl, urgency, sem aviso no start, sem `wasRinging`, sem `fromKey===mine`, título perdida, tag diferente, voz/vídeo trocados) | 9 | 9 |
| handler (W1: `callResult.notify` não vira `pushNotice`) | 1 | 1 |
| /api/media (M1 reverter #33 → 503 `TypeError`; M2 ignorar objeto → 404; M3 ordem antiga → 503 «object is not iterable»; M4 tirar o story) | 4 | 4 |
| /api/media M5 (`state.posts || []` → `state.posts`) | 1 | **0 — equivalente** |
| #36 (V1 vaza para não-autor; V2 ordem; V3 sem avatar; V4 limite 10) | 4 | 4 (V4 sobreviveu à 1.ª passagem; morto depois do teste de 24 views) |
| #37 servidor (K1 coverId sem UUID; K2 sem 403; K3 capa não gravada) | 3 | 3 |
| sw.js (S1–S5: sem requireInteraction, sem ação, sem kind, `isCall` para todos, vibrate) | 5 | 5 |
| stories.js (T1–T11: 14/16 tentativas, retry em qualquer status, 1000 ms, sem guarda, sem %, sem HTTP, sem canplay, sem Range, sem msg de rede, sem código da mídia) | 11 | 11 |
| lgpd.mjs (L1: tirar `pushSubscriptions` da limpeza) — teste existente | 1 | 1 |
| legal.php (LP1: tirar a frase) | 1 | 1 |

**M5 equivalente:**
- No handler, `postsWithMedia(state, id)` corre antes do `commentMedia` e lê `state.posts.length`.
- Com `state.posts` indefinido, a chamada rebenta antes de chegar ao `|| []`. O `|| []` do #33 é defensivo e inalcançável pela rota `/api/media`.
- `commentMedia` não é exportado.

**Controlos:** os 2 ficheiros novos, sem mutação, saem `exit=0`; `lgpd.mjs --test-name-pattern="exclusão definitiva"` também sai `exit=0`.

## Fase 2 — /privacidade/

`preview/legal.php`, no item «Avisos no aparelho» (secção «Com quem os dados passam»), acrescenta-se 1 frase:

> O aviso de chamada mostra o nome de quem liga e se a chamada é de voz ou de vídeo; se a pessoa desligar antes de você
> atender, chega um aviso de «Chamada perdida» com o nome dela.

Esta frase descreve o que o código faz (ver `calls.mjs:126-144` e `:166-181`):
- o toque leva o nome e o tipo;
- a «perdida» só sai se quem liga cancelar enquanto toca;
- a chamada que expira sozinha aos 45 s (`settleCalls`) não gera aviso.

Outros factos:
- O bundle do /entrar/ não inclui o `legal.php` (`scripts/gerar-entrar-bundle.mjs` sem referência), por isso nada foi regenerado.
- `preview.js` não foi tocado: `git diff --quiet`, e o tamanho é 394 852 B, com folga de 5 148 B intacta.

## Suíte completa local (Windows, Node 24, sem PHP)

`node --test tests/opy/*.mjs`: **406 testes, 390 pass, 6 fail, 9 todo**. A saída está em `C:\Users\Moltbot\utac042\u04274\suite.out`.

As 6 falhas são todas de ambiente:
- **4 EPERM no Windows:** `fotogravos`, `multistore-full-e2e`, `payments-v2` e `shipping-multistore`. A remoção de `Temp\opy-*` falha com EPERM; o ffmpeg sai com 3199971767.
- **2 sem o export PHP:** `lgpd.mjs:90` («páginas legais») e `security.mjs:99` («sw.js sem cache»). O `lgpd.mjs:90` já falhava às 23:49Z, antes da edição do `legal.php`.

É o mesmo conjunto de 6 do 042.6.1/042.7.1 (4 de Windows + 2 de PHP). O enunciado falava em 5; o desvio fica declarado.

**Nenhuma falha vem dos ficheiros novos.** O CI (Linux, PHP 8.2) é a prova que decide.
