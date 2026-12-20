# UTAC 038.1 — SEG-1 (MEDIÇÃO) — 2026-12-19

Worktree: `C:\Users\Moltbot\etnias-site-review-v2\wt-utac038.1` (branch `feat/utac038.1-release`)
Motivo do worktree isolado: o UTAC 042.4 corre noutra sessão sobre o worktree principal — não foi tocado.

## 1. Baseline medido (SEG-1)

- `git fetch origin --prune` → sem novidades.
- `origin/main` HEAD real: **2347ed8037c88b7cc8fd1c9b20d61afcc46f8731** (2026-12-19 19:21:46 -0300)
  `docs(UTAC042.2.4): SEG-4 com 2.a ronda do validador + correcao da frase do spec.yml; SEG-5 sem sha efemero [skip actions]`
- `release/2026-11-30` local: **8a14992fe66cf0c7fd0bb51e765e5b79ee4e9cad** (2026-11-30 17:30:32 -0300) — existe no repo, não foi preciso pedir clone.
  Nota: `origin/release/2026-11-30` é **c98afa09** (30/11 06:08), 5 commits atrás do local. O release validado (8a14992f) só existe local; a branch remota está desatualizada.
- merge-base: **059d5315cbdd10a397785e2a36cf5731d7d08deb**
- Commits só no release: 26 · commits só na main: 263
- `git diff --stat origin/main...release/2026-11-30`: **62 ficheiros, +4445/-406**
- Ficheiros de 042.4 no diff do merge: **nenhum** (`grep -Ei 'panels|gate-baseline|_logs'` → vazio). Autorizado a prosseguir nesta frente.
- `git worktree add -b feat/utac038.1-release ../wt-utac038.1 origin/main` → criado.

## 2. Conflitos reais (merge-tree + merge efémero com --no-commit)

Estimativa do spec: ~21 ficheiros. **Medido: 22 ficheiros com conflito, 81 blocos de conflito.**

| ficheiro | blocos | linhas | notas |
|---|---|---|---|
| preview/preview.js | 18 | 4297 | OpyUI/ModalConfirme do release vs código da main |
| preview/server/community.mjs | 18 | 2509 | hooks Guardião + LGPD + moderação dos dois lados |
| preview/server/mercado.mjs | 7 | 390 | 10 fotos/expiração (release) vs variações/limites (main) |
| preview/chat.js | 7 | 1614 | 4 blocos estruturais (>88 linhas por lado) |
| preview/server/chat.mjs | 6 | 748 | `findOnly`, projecção de mídia, DMs |
| preview/server/admin.mjs | 2 | 686 | busca de pessoas, `reason` |
| preview/page.php | 2 | 64 | rota /entrar/ (ambos reescreveram a mesma linha) |
| preview/server/areas.mjs | 2 | 62 | importa `eventList` (release) vs `allPageEvents` (main) |
| preview/preview.css | 2 | 5484 | bloco 2: **3241 linhas (main) vs 5 (release)** |
| preview/server/lgpd.mjs | 2 | 372 | bloco 2: 32 (main) vs **114** (release) |
| preview/server/live.mjs | 2 | 330 | |
| preview/server/communities.mjs | 2 | 1319 | `roleOf` / `actualRole` |
| preview/pages.js | 2 | 1149 | bloco 2: 168 (main) vs 81 (release) — render da área |
| scripts/opy-preview-server.mjs | 1 | 424 | imports de community.mjs |
| preview/calls.js | 1 | 418 | |
| preview/server/extras.mjs | 1 | 312 | |
| preview/server/post-media.mjs | 1 | 27 | `ownMediaIds` / `commentMediaIds` |
| public_html/assets/includes/phpMailer_config.php | 1 | 19 | |
| tests/opy/saberes-mercado.mjs | 1 | 155 | MAX_MARKET_PHOTOS (main) vs 11 (release) |
| preview/server/events.mjs | 1 | 1464 | **add/add: 1359 (main) vs 101 (release)** |
| scripts/export-opy-preview.php | 1 | 128 | |
| preview/chat.php | 1 | 120 | |

Classificação por tamanho: 47 blocos triviais (lado menor ≤3 linhas), 20 estruturais (lado maior >20 linhas).

## 3. Conflito semântico — R18 (PARA e escala)

### 3.1 `preview/server/events.mjs` — add/add, dois módulos incompatíveis no mesmo caminho
- **main**: `Modulo Eventos unificado` (047c9024, 2026-11-27) + `Etnias Pagamentos 2.0` (b23ffa7e, 2026-12-05) — 1360 linhas;
  exports `eventActions`, `eventsPrepareUpload`, `canManageEvent`, `eventMedia`, `eventsForPage`, `deleteEventsOfPage`, `activeEventsForConexao`, `createEventEnvelope`...
  consumido por 6 módulos da main: `community.mjs:70`, `conexao.mjs:8`, `opy-pages-admin.mjs:7`, `pages.mjs:26`, `realtime/index.mjs:7`, `realtime/worker.mjs:8`.
- **release**: `MEGA-UTAC4` (8f09850a, 2026-11-30) — 102 linhas; exports `eventActions` (só 3 acções), `EVENT_STATUS`, `canShareEvent`, `eventList`, `eventDetail`, `eventAction`.
  consumido por `areas.mjs:7` e `community.mjs:35` do release; `scripts/schema.sql` do release descreve "Eventos de membro (events.mjs)".
- As duas APIs não são compatíveis (nomes e modelo de estados diferentes: `status pendente/aprovado/recusado` vs modelo unificado com QR/check-in/agenda).
- **Não resolvido por mim** — GATE 12 / R18: é decisão de produto do Ramon.

### 3.2 Superfície de UI: release introduz `OpyUI`/`ModalConfirme` (preview/ui.js, tokens.css, components.css)
- `OpyUI` só existe no release (6 ficheiros usam); a main não tem `OpyUI` nem `ModalConfirme` — a main usa `confirm()` nativo.
- Em `preview.js` há 18 blocos onde o release troca `confirm()` por `OpyUI.confirm()` e badges por `OpyUI.cocar()`. Adoptar o release aqui é adoptar o design system inteiro — decisão de produto, não mecânica.

### 3.3 Blocos estruturais grandes que exigem leitura de função inteira
- `preview.css` bloco 2: 3241 linhas da main vs 5 do release (ambos acrescentaram ao fim do ficheiro — união possível em princípio, mas 3241 linhas exigem verificação de duplicação de tokens/regras).
- `preview/server/lgpd.mjs` bloco 2: release tem 114 linhas de apagamento (LGPD completa) vs 32 da main — precisa de leitura conjunta (mantém-se o modelo de dados da main?).
- `pages.js` bloco 2 (168 vs 81) e `chat.js` blocos 2/5/6/7 (124/141/88/120 vs 17/11/35/19): funções reescritas dos dois lados.

## 4. Frente B — medição (não executada)

- `adminLog` teto 2.000: 7 módulos confirmados — `admin.mjs:61`, `blogs-admin.mjs:147`, `communities-admin.mjs:275`, `guardiao.mjs:521`, `jobs-admin.mjs:151`, `opy-pages-admin.mjs:153`, `rbac.mjs:360`.
- `follows` teto 2.000: `account.mjs:204` (não 182) **e** `community.mjs:2017` (2.º local não previsto no spec).
- `conexaoLikes` teto 20.000: `conexao.mjs:755` (confirmado).
- Paragem: os três ficheiros-alvo ou estão em conflito com o release (`admin.mjs`, `community.mjs`) ou ficam a montante do merge — corrigir antes de fechar a Frente A criaria conflito novo no mesmo sítio.

## 5. Estado do worktree

Merge efémero **abortado** para não deixar `MERGE_HEAD` pendente; branch `feat/utac038.1-release` limpo em `origin/main` (2347ed80).
Retomar com: `cd ../wt-utac038.1 && git merge --no-ff --no-commit release/2026-11-30` (conflitos determinísticos, mesmos 22 ficheiros/81 blocos).

## 6. Decisão pedida ao Ramon (R18)

Pausa. Ver pergunta ao operador no relatório da sessão.

---

## 7. DECISÃO DO RAMON (R18, 19/12) — registada

1. **`preview/server/events.mjs`: fica o da main** (OPY Eventos unificado, 1360 linhas, consumido por 6 módulos
   + pagamentos). O do release (102 linhas, MEGA-UTAC4) é mais antigo e menor — substituí-lo seria regressão.
   O recurso «eventos de membro» do release é portado num **UTAC próprio, depois**, sem bloquear o merge.
   → No merge, `events.mjs` resolve por `--ours` (já aplicado e revertido com o abort; é o 1.º passo ao retomar).
2. **OpyUI/ModalConfirme do release: PRESERVAR** (adição — design system que a main não tem). Conflitos em
   `preview.js` / `preview.css` / `page.php` resolvem-se «manter ambos» (o que a main tem + o que o release traz).
3. **Divisão do UTAC**: `038.1a` = o merge (esta branch); `038.1b` = Frente B (os 3 `slice(-N)`), em branch próprio.
   HI5 estendido de 40 para 60–90 min no 038.1a.

### Estado desta branch (`feat/utac038.1-release`)
- Só o log do SEG-1 está commitado. O merge **não** está resolvido: 22 ficheiros / 81 blocos (20 estruturais).
- Não há PR aberto: falta a resolução dos conflitos e a verificação de não-regressão.

### Plano de retoma do 038.1a (medido, não estimado)
1. `git merge --no-ff --no-commit release/2026-11-30` → `git checkout --ours preview/server/events.mjs`.
2. Blocos triviais (47) — união direta; blocos estruturais (20), por ordem de risco:
   `preview.css` (3241 vs 5 linhas, união + conferir duplicação de tokens), `lgpd.mjs` (theirs 114 + bloco Guardião
   da main + `markStaffUsername`), `community.mjs` (18 blocos: hooks do Guardião + LGPD + moderação dos dois lados),
   `preview.js` (18 blocos: adoptar OpyUI do release mantendo o que a main tem), `chat.js` (4 estruturais),
   `pages.js` (2), `chat.mjs` (2), `mercado.mjs` (7), `areas.mjs` (importar `eventList` do release exige decidir
   se `eventos` de membro entra: **depende do UTAC de portagem** — se não entrar, `areas.mjs` fica com `allPageEvents`).
3. Testes: `node --test tests/opy/*.mjs` (precisa `php scripts/export-opy-preview.php` + `preview/node_modules`).
4. Não-regressão (Frente D) + validador adversarial (Frente E) antes do PR.
