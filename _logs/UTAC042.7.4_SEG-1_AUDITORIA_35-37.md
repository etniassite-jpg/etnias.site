# UTAC042.7.4 — SEG-1 · Fase 0: auditoria #35–#38 (read-only)

Data: 2026-12-20, 23:29–23:45Z · Executor: Claude (Opus 5.5) · Worktree `wt-utac042.7.4` (branch `utac042.7.4/karuan-tests` de `origin/main`).
Nada foi alterado nesta fase. Só leitura de git/gh e GET em produção (nenhum POST).

## -1.1 Estado do repo e desvio do baseline

| item | enunciado | medido (23:29Z) | comando |
|---|---|---|---|
| origin/main | 861bd2bd | **7107c47a** (PR #38, merge 23:24:38Z) | `git fetch origin; git rev-parse origin/main` |
| produção | 861bd2bd | 861bd2bd | `curl https://etnias.site/api/health` → `{"ok":true,"commit":"861bd2bd"}` |
| deploy de 7107c47a | — | run **50694430496 `waiting`** (environment production 31108779405, aprovação pendente) | `gh run list`; `gh api .../runs/50694430496/pending_deployments` |
| CI de 7107c47a | — | lint ✅ build ✅ unit ✅ gate-baseline ✅; audit ❌ (pré-existente 036.3, igual a 861bd2bd) | `gh run view 50694430552 --json jobs` |
| disco C: | ≥ 5 GB | 34 GB livres | `df -h /c` |

**Desvio:** a `main` andou mais um PR do Karuan (#38) entre o enunciado e o arranque. Executa-se a intenção do enunciado
(auditar tudo o que entrou depois de 1f0de48c): **a Fase 0 cobre #35–#38**. O nome do ficheiro mantém «35-37» porque é o
que o enunciado pede como entregável.

Sessão concorrente: nenhum branch/PR `042.7.4` (`git branch -a`, `gh pr list`). O `wt-utac042.7.3` (042.7.3b, conexão) está
em 861bd2bd com só `_logs/UTAC042.7.3_SEG-1_DIAGNOSTICO.md` não versionado — não foi tocado.

## -1.2 PRs #35–#38

Todos da conta `etniassite-jpg`, branch `fix/dockerfile-docs-realtime`, **0 revisões** (`gh api .../pulls/N/reviews`).

| PR | merge (UTC) | SHA merge | +/− | ficheiros | o que faz |
|---|---|---|---|---|---|
| #35 | 21:02:18 | 6e535f71 | +2/−1 | page.php, views/sidebar.php | atalho «Maloca dos Caciques» (`/admin/`) na barra lateral e no menu da conta, `hidden` + `data-opy-admin-link` |
| #36 | 22:08:51 | 623bf8ab | +35/−6 | server/community.mjs, stories.js, components.css, page.php (?v), sw.js v66 | `viewerProfiles` (até 20, com avatar) na lista de quem viu o story; avatares empilhados no botão «Visto por» |
| #37 | 22:45:23 | 861bd2bd | +85/−5 | communities.js, components.css, page.php (?v), sw.js v67 | foto e capa na criação da comunidade e no topo (dono/admin) |
| #38 | 23:24:38 | 7107c47a | +7/−6 | components.css, page.php (?v), sw.js v68 | só CSS: botões de foto/capa/ações mais visíveis |

Diff total 1f0de48c..7107c47a (`git diff --stat`): 9 ficheiros, +253/−10 (inclui os 2 logs do 042.6.1 em `abc0390a`).

## -1.3 preview.js e os 6 fixes do 042.7.1

`git diff --quiet 1f0de48c 7107c47a -- preview/preview.js` → **idêntico**. Tamanho `git cat-file -s HEAD:preview/preview.js` = **394 852 B**
(folga 5 148 B no teto 400 000). Os 6 fixes estão nas linhas do enunciado, sem deslocamento:

| fix | linha em 7107c47a | prova |
|---|---|---|
| A-5 `function marketStatusLabel` | :2276 | `grep -n "function marketStatusLabel"` |
| A-6 `commentPhotos=new Map()` | :64 | `sed -n 64p` |
| A-7 `readCommentPhoto` no topo do IIFE | :194 | `grep -n` |
| A-2 bind do inbox com `dataset.inbox` | :2463 | `grep -n "dataset.inbox"` |
| A-1/A-8 `try` do render + «Falha ao desenhar a tela» | :3076 | `grep -n` |
| `/data/` ancorado | .gitignore:27 | `sed -n 27p .gitignore` |

## -1.4 Outras rotas suscetíveis (leitura dos diffs)

- **server/community.mjs (#36)** — `viewerProfiles` só quando `own` (igual a `viewers`); `{key:'id:…', name, avatar}`; contas
  inexistentes filtradas. Não abre dado novo a terceiros. INFO-1: passa de 10 nomes para 20 nomes+avatar, só para o autor.
- **stories.js (#36)** — `avatarNode`, `openProfile` vêm do `OpyShared` (stories.js:11); `closeViewer` existe (:220, :311).
  Varredura «identificador adicionado e não declarado» (lição do 042.7.1): nenhum.
- **communities.js (#37)** — `api` passou a ser desestruturado de `OpyShared`; está exportado (preview.js:4115). O servidor
  (`server/communities.mjs:654`, `community_media`) **já existia**: sem `communityId` devolve `{mediaId,url,silent:true}`; com
  `communityId` exige dono/admin/central (403). `community_create` só aceita `avatarId/coverId` UUID (:714-715). `c.canManage`
  = `isAdminOrOwner` (:550). INFO-2: uma foto enviada no diálogo de criação que depois é cancelado fica como mídia órfã
  (comportamento do servidor pré-existente, agora alcançável pela UI).
- **sidebar.php / page.php (#35)** — o link nasce `hidden`; quem o mostra é o código pré-existente `preview.js:1236`
  (`m.hidden=!state?.me?.role`). `/admin/` mantém a sua própria autorização. Só UI.
- **sw.js** — só `VERSION` (v65→v66→v67→v68). Produção serve **v67** (`curl /sw.js`) = 861bd2bd. O handler `push`/
  `notificationclick` do #34 está intacto.
- **page.php** — só `?v=` (components.css 20261220v3, stories.js 20261220v3, communities.js 20261220v1) e o item do menu (#35).
  `rum.js?v=20261220.5` continua no `<head>`.

## -1.5 RUM do 042.6.1 em 7107c47a (read-only)

- Código: `preview.js:1568 window.OpyRum?.renderSettings?.(lgpd)`; `preview/rum.js`, `preview/server/rum.mjs`,
  `preview/server/rum-analise.mjs` presentes (`git ls-files | grep rum`); `<li id="desempenho">` na legal.php e na
  `/privacidade/` servida (1 ocorrência).
- Produção (23:36Z): `GET /api/rum` sem Origin → **405** `Allow: POST`; com Origin alheia → **405**; `OPTIONS` alheia → **405**.
  ⚠️ Desvio: o enunciado esperava 403/403 por GET. O 405 vem de `rum.mjs:78` (`req.method !== 'POST'`) — o handler está vivo.
  O 403 de origem (`rum.mjs:82`) só é alcançável por POST, que este UTAC proíbe: **não medido em produção**; coberto pelos
  testes locais `tests/opy/rum*.mjs` (Fase 1, suíte completa).
- `/privacidade/` 200, `/entrar/` 200, `stories.js?v=20261220v3` 200, `communities.js?v=20261220v1` 200.

## -1.6 Caminhos novos de #35–#38 para a Fase 1 (R18-escopo-testes)

1. **#36 servidor** — `viewerProfiles`: só para o autor; não-autor recebe `[]`; até 20, mais recente primeiro; conta apagada sai.
2. **#37 contrato do servidor que a UI nova usa** — `community_media` sem `communityId` → `mediaId` + `silent`; com
   `communityId` de terceiro → 403; `community_create` guarda `avatarId/coverId` só se UUID.
3. #35 e #38: só marcação/CSS — sem teste (declarado).

## -1.7 Veredito

**LIMPO — SEGUIR para a Fase 1.** #35–#38 não introduziram regressão: preview.js intacto (os 6 fixes nas linhas esperadas),
RUM presente e vivo, nenhum identificador novo sem declaração, servidor de comunidades e de stories sem mudança de
contrato fora do `viewerProfiles` (só para o autor). CI do 7107c47a: os 4 checks obrigatórios verdes.

## ⚠️ Conflitos entre o enunciado e o medido (AU3 — não resolvidos pelo executor)

1. **#38 e o deploy pendente.** A `main` = 7107c47a; o run 50694430496 do #38 está `waiting`. O merge do 042.7.4 vai em cima
   do #38, logo **aprovar o deploy do 042.7.4 publica também o #38** (CSS, auditado limpo acima). O enunciado diz «aprovar só
   o run deste PR; se houver run de outro PR pendente, esperar ou pedir ao operador». O run do #38 não termina sozinho →
   **pergunta ao operador antes da Fase 3** (R18-deploy).
2. **GET /api/rum dá 405, não 403** (ver -1.5). Sem POST, o 403 não se mede em produção; fica provado só pelos testes locais.
3. **Texto da frase (R18-3).** A leitura do código mostra que o aviso «Chamada perdida» só sai quando **quem liga desliga
   enquanto ainda toca** (`server/calls.mjs:166`, `call_end` do autor com `wasRinging`). Quando a chamada expira sozinha
   (45 s, `settleCalls` → `missed`, `calls.mjs:50`) **não há aviso**. A frase proposta («se a chamada não for atendida, existe
   uma notificação de 'Chamada perdida'») promete mais do que o código faz → proposta de redação na pergunta ao operador.

---

## Adenda (23:44Z) — achado do arnês da Fase 1: o #37 tem um caminho partido

Ao escrever o teste de contrato do #37 (`tests/opy/utac04274-karuan2.mjs`, handler real com store em memória):

- `POST {action:'community_media', kind:'avatar', media:{…}}` **sem** `communityId` → `200 {"ok":true}` — **sem `mediaId`**.
  Causa: `communities.mjs:664` devolve `{ mediaId, url, silent: !body.communityId }` e `community.mjs:2458` responde
  `res.end('{"ok":true}')` sempre que `communityResult?.silent`. O `mediaId` perde-se.
- O cliente do #37 (`communities.js:161-180`, `mkCreatePick`, `if (r?.mediaId)` em :172) faz `if (r?.mediaId) {…}`: com `{ok:true}` **nada acontece**
  — sem pré-visualização, sem toast, o `avatarId/coverId` da criação fica vazio, e o botão **fica preso em «Enviando…»**
  (o texto original só é reposto no `catch`). O ficheiro enviado **fica gravado como mídia órfã**.
- Antes do #37 nenhum cliente usava o `community_media` sem `communityId` (`git grep` em 1f0de48c: só `communities.js:589`,
  com `communityId`). O caminho do servidor era código morto; o #37 ligou-o à UI e ele não devolve o que a UI precisa.
- O caminho do topo da comunidade (com `communityId`, `change()`) **funciona**: `silent:false` → `Object.assign(out, …)` (:2544).
- Medido só localmente (handler real). Em produção não se mede sem criar conta/comunidade (proibido).

**Classificação:** defeito P2 numa funcionalidade NOVA (foto/capa na criação da comunidade nunca funcionou); **não é
regressão** de caminho que funcionava. preview.js, RUM, chamadas e stories continuam limpos.

**Veredito revisto: PARAR e perguntar (R18-regressao).** A base para os testes de #31–#34 está sã (os 10 testes unitários e as
partes #33/#34/#36 do arnês passam), mas o enunciado manda parar perante defeito de #35–#37 e o fix sai do âmbito autorizado
(Fase 1 só autoriza mexer em código para mutação temporária).
