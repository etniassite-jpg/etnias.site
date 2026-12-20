# UTAC 042.2 — SEG-3 Validação e deploy (Frente D)

Data: 2026-12-19 (local). `main` = `f1c91c14`.

## D.1 O que foi para produção

| commit | conteúdo |
|---|---|
| `3d1fb217` | 47 ficheiros `public_html/assets/opy/**.png.webp` (logo 6 568 B + 46 ícones, 273 186 B) |
| `9a5a7fc0` | `scripts/export-opy-preview.php`: copia `icons/*.png.webp` e `etnias-logo.png.webp` |
| `079e80c1` | `preview/preview.js` on-tap + `preview/preview.css` (splash CSS, CTA) |
| `f1c91c14` | `scripts/export-opy-preview.php`: copia os 2 mp4 de abertura |

Todos com `[skip actions]` ⇒ o push **não** disparou o pipeline; o deploy foi por
`workflow_dispatch` (`confirm=DEPLOY`), o mesmo workflow `deploy.yml` (backup 037 incluído).

## D.2 As três execuções do deploy (o que aconteceu, na ordem)

| # | run | resultado | o que se viu |
|---|---|---|---|
| 1 | `50437039765` 03:20:58Z | **failure** | backup 037 ok (`22M, integrity_check=ok, sha256 igual`, cópia `20261219-032220`); containers subiram; **o teste de fumaça falhou 5 min** e o **rollback do 037 atuou sozinho**: "Voltou para a versão anterior (banco restaurado da cópia de 20261219-032220)". Produção voltou, health passou a `commit:null` |
| 2 | `50437845028` 03:29:11Z | **success** | backup ok (`20261219-033001`); "Pronto: f1c91c14 no ar" às 03:30:15Z; sonda própria (59 amostras/5 min) viu `health=200 entrar=200 community=401` em todas, e **`commit:"f1c91c14"` já às 03:30:17Z** (1.ª amostra depois do deploy; não às 03:36Z) |
| — | (sem run) ~03:38–03:43Z | **deriva** | produção passou a servir outro `preview.js` (404 924 B, com `vid.autoplay=true`, sem CTA) e `/api/health` → `commit:null`. `medir-vps` (run `50439263192`, read-only, 03:44:03–03:44:55Z) mostrou `casa-opy-opy-1 Up About a minute`, `/srv/casa-opy/games` criado às 03:39 e `casa-opy-homolog` recriado. Corresponde ao commit `83b931c5` («feat(jogos): TURIAWARA»), tip de `origin/fix/dockerfile-docs-realtime` e **não ancestral de `f1c91c14`** (`git merge-base --is-ancestor` → NÃO). Prova aritmética: blob `83b931c5:preview/preview.js` = 400 624 B / 4 300 linhas → em checkout Windows (CRLF) 400 624 + 4 300 = **404 924 B**, exatamente o servido (o rsync do runner serve LF: 385 521 = blob) ⇒ a deriva não veio do pipeline |
| 3 | `50439887383` **03:50:42–03:51:57Z** | **success** | redeploy de `main`: "Pronto: f1c91c14 no ar" às 03:51:54Z; `/api/health` → `f1c91c14` às 03:53:04 e 03:53:27; `preview.js` 385 521 B com `cta=1`, `autoplay=0`. **A partir das 03:54:19Z o health volta a `commit:null`** (§D.7) |

**Prova do rollback em produção (pedida na Frente D):** a tentativa 1 falhou e o 037 restaurou
imagem e banco (`integrity_check=ok` no restauro) sem intervenção; o app voltou a responder
(`/api/health` 200, `/entrar/` 200, `/api/community` 401). Custo colateral declarado: o rollback
**restaura o banco da cópia** (perde-se o que foi escrito naqueles ~5 min) e **não repõe o
`COMMIT_NO_AR`** (health fica `null`).

**Causa da falha da tentativa 1: não determinada.** O log não diz qual dos 3 checks falhou e os
tempos são compatíveis com 24 iterações × ~13 s (um `curl` a bater nos 8 s de timeout por
iteração). A tentativa 2, mesmo commit e mesmo pipeline, passou em 5 s. Pendência declarada:
o teste de fumaça de `deploy/opy/publicar.sh` devia imprimir os três códigos quando falha.

## D.3 Produção depois do run `50439887383` (verificado por HTTP)

| verificação | resultado |
|---|---|
| `GET /api/health` | `{"ok":true,"commit":"f1c91c14"}` |
| `preview.js` servido (`?v=079df35555v1`) | 385 521 B · `Ver a abertura` = 1 · `vid.autoplay=true` = 0 |
| `GET /assets/opy/etnias-logo.png` com `Accept: image/webp` | `200 image/webp` **6 568 B** |
| idem sem `Accept` | `200 image/png` **41 321 B** (fallback continua) |
| `GET /assets/opy/icons/blogs.png.webp` | `200 image/webp` **6 994 B** |
| `GET /assets/opy/opening-etnias.mp4` (Range) | `206 video/mp4` |
| `/entrar/` (Chrome headless, produção) | 13 pedidos · 302 KiB (Slow 4G) / 317 KiB (sem throttle) · LCP 3 636 ms · CLS 0 |
| build limpo (worktree `tmp-utac0422-clean` em `f1c91c14`, dist apagado e regerado) | 47 `.png.webp` (273 186 B) + 2 mp4 recriados pelo export |

## D.4 Validador adversarial — 1.ª ronda (GATE 9)

Subagente separado, read-only, instruído a refutar (`deleg_44888f05`, 50 chamadas, 618 s).
Transcrição: `.../cache/delegation/live/deleg_44888f05/task-0.log`; sumário:
`.../cache/delegation/subagent-summary-0-20261219_004852_439262.txt`.

**Veredicto: REPROVADO** — com o próprio validador a dizer que "as Frentes A/B/C e os números
resistiram; o que falha é a verificação de estado final em produção e a exatidão de um valor".

| # | Achado | Tratamento |
|---|---|---|
| ⚠️1 | `/api/health` devolvia `commit:null` e o `preview.js` servido era o do branch `fix/dockerfile-docs-realtime` (autoplay) | **Verdadeiro no momento.** Causa: deploy concorrente fora do pipeline (§D.2). Redeploy de `main` feito (run `50439887383`, 03:50:42–03:51:57Z): `f1c91c14`, `cta=1`, `autoplay=0` — **mas o health voltou a `null` às 03:54:19Z** (§D.7) ⇒ o critério "health com commit novo" **não** se mantém no estado final, por causa do `up -d` externo |
| ⚠️2 | `mulher: 3 369 156 B` é errado; o ficheiro tem 5 170 516 B | **Corrigido.** O número era a captura parcial do stream; SEG-2 §C.3 passa a dar o tamanho do ficheiro (5 170 516) e a marcar o medido como parcial |
| ⚠️3 | O total do mp4 não é determinístico (o validador re-mediu 5 171 390) | **Corrigido** em §C.3 ("o total transferido depende da janela") — o que é determinístico: 0 B antes do clique, URL certa, readyState 4, 720×1280, currentTime avança |
| ⚠️4 | "worktree limpo" e suíte no worktree | **Corrigido** em §C.5: a suíte só corre no repo principal (falta `node_modules` na raiz do worktree) |
| ⚠️5 | `6 198 053 B` de mp4 é o tamanho da requisição, não do ficheiro (6 197 179) | **Corrigido** em §C.1 e §C.3 |
| ⚠️6 | O Δ de −1,0 KiB em `/entrar/` compara bases diferentes (o `prod-assets.json` do 042 foi corrigido nesta UTAC: 15 entradas) | **Corrigido** em §C.2: a prova de "sem regressão" é a contagem (13) e a faixa de produção (302–317 KiB), não o Δ |
| ⚠️7 | "video-pipeline passa isolada" não é reproduzível no worktree | **Corrigido** em §C.5 (só no repo principal) |
| ℹ️8 | `preview.js` de produção era do branch TURIAWARA (mtime 03:35:36Z) | Confirmou a deriva; resolvido com o redeploy |
| ℹ️9–12 | Núcleos A/B/C/H confirmados; 47 `.png.webp` = 273 186 B; negociador `:329-337`; logo/blogs/PNG ok; números do feed batem ao dígito | Aceite |

## D.7 Segunda observação de `commit:null` (desde 03:54:19Z, pós-redeploy)

Depois do redeploy verde (`50439887383`, health `f1c91c14` às 03:53:04 e 03:53:27), **a partir das
03:54:19Z** (header `Date` da resposta, medido pelo validador da 2.ª ronda) o `/api/health` voltou a
`{"ok":true,"commit":null}` **com o `preview.js` certo a ser servido** (385 521 B, `cta=1`,
`autoplay=0`; sonda das 03:55:08/03:55:31/03:55:53 e 03:59:15). Ou seja: os ficheiros de `main`
estão lá, mas o contentor `opy` foi recriado por fora **sem `COMMIT_NO_AR`** (o compose usa
`${COMMIT_NO_AR:-}`; só o `publicar.sh` o passa). Só um `docker compose up -d` externo a
`deploy/opy` explica isto — o mesmo tipo de ação que às 03:38–03:43Z trouxe o branch dos jogos
(a trilha concorrente continuou a mover-se durante a revisão: `origin/fix/dockerfile-docs-realtime`
`225b8df1` → `9de81a14` → `9e2248b6` → `21412952` em ~6 min).

Não repito o deploy (entraria em ping-pong com a outra trilha). **Critério `health` com commit novo:
NÃO cumprido no estado final**, por causa desta recriação externa. O restante critério da Frente D
está cumprido: `preview.js` de `main` servido, WebP negociado (6 568 / 41 321 / 6 994, agora com
`Vary: Accept` confirmado no header), mp4 206, `/entrar/` 13 pedidos e 302–317 KiB, rollback 037
provado.

## D.9 Validador adversarial — 2.ª ronda (refutar o FIX)

Subagente novo, read-only (`deleg_5d681dee`, 42 chamadas, 365 s). Sumário:
`.../cache/delegation/subagent-summary-0-20261219_010024_921818.txt`.

**Veredicto: REPROVADO no gate de produção** — 3 achados ⚠️, todos de estado/datas, e o resto
confirmado sem refutação (código on-tap em produção, WebP 6 568/41 321/6 994, mp4 206 e `mulher`
5 170 516, 47 `.png.webp` = 273 186 B, feed 6 590,1 → 538,1 KiB, 15 entradas do mapa corrigidas,
`/entrar/` 13 pedidos 302/317 KiB, suíte 12/13, sem regressão de UX em `preview.js:3941-4015`).

| # | Achado | Tratamento |
|---|---|---|
| ⚠️1 | `health=f1c91c14` não se confirma (04:00Z: `commit:null`); a linha ⚠️1 de §D.4 dizia "resolvido" | **Corrigido**: §D.4 ⚠️1 agora diz que só durou ~2 min e §D.7 fixa o início às 03:54:19Z; critério marcado como NÃO cumprido no estado final |
| ⚠️2 | §D.2 dizia que `commit:"f1c91c14"` apareceu às 03:36Z; foi às **03:30:17Z** (1.ª amostra da sonda) | **Corrigido** |
| ⚠️3 | run `50439887383` é 03:50:42–03:51:57Z, não "03:44Z" (esse é o `medir-vps` 50439263192) | **Corrigido** |
| ℹ️4 | A deriva tem prova aritmética: 400 624 B / 4 300 linhas → 404 924 B com CRLF | **Acrescentado** em §D.2 |
| ℹ️5 | `Vary: Accept` já está em produção | **Registado** em §D.2/D.7; a pendência deixa de existir |
| ℹ️6 | Trilha concorrente continua ativa (branch a mover-se) | **Registado** em §D.7 |

## D.8 O que NÃO foi medido (declarado)

- **Feed em produção com sessão**: não há conta de produção nesta máquina; o número do feed é
  prod-equivalent (medido no local × tamanhos reais de produção), não uma medição no browser em
  `https://etnias.site`.
- **LCP do feed em produção**, INP, RUM/DAU — não existe telemetria (042.5, LGPD).
- **Impacto do deploy concorrente**: quantos minutos e que escritas se perderam no rollback da
  tentativa 1 e na deriva do branch — não há registo de escrita para contar.
- **A causa da falha da tentativa 1** (acima).
- ~~O `Vary: Accept` no negociador~~ — **conferido** pela 2.ª ronda: `curl -sSI -H 'Accept: image/webp'`
  a `/assets/opy/etnias-logo.png` devolve `Content-Type: image/webp` **e** `Vary: Accept` (cai a pendência).

## D.6 Pendências abertas (fora do escopo, declaradas)

1. `deploy/opy/publicar.sh`: o teste de fumaça devia registar os 3 códigos quando falha.
2. Rollback do 037 não repõe `COMMIT_NO_AR` (health fica `null` até novo deploy) e restaura o
   banco da cópia (perde escritas da janela) — comportamento a documentar/decidir.
3. **Deploy fora do pipeline compete com `main`**: outra trilha publicou `83b931c5`
   (`fix/dockerfile-docs-realtime`, não merged) em produção às 03:38–03:43Z, apagando a versão
   de `main`. Precisa de regra: só `main` publica; branch não se publica por SSH.
4. `preview.css` 530 KB acima do teto de compressão do servidor Node (`STATIC_CACHE_MAX_FILE_BYTES`
   512 KiB) — o FCP local de ~5 s vem daí; escopo do 042.1.
