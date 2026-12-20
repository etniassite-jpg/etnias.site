# UTAC 038.1a — SEG-2 (EXECUÇÃO) — 2026-12-19

## Frente B — R18 A′ (admin por ID com fallback) — CONCLUÍDA
- `preview/server/rbac.mjs`: novo `envAdminIds()` (OPY_ADMIN_IDS, lowercase); `isEnvAdmin()` passou a ID-first:
  `account.id` em OPY_ADMIN_IDS → admin; senão `account.username` em OPY_ADMIN_USERNAMES (fallback) → admin; senão false.
  `teamView()` usa `isEnvAdmin(acc, env)` (o `envSet` por @ saiu).
- `preview/server/admin.mjs`: `envAdminIds` local removido; `roleOf()` continua a usar `rbac.isEnvAdmin`;
  removida a referência órfã a `envAdmins(env)` em `adminView` (era `ReferenceError`); chave `role:` duplicada corrigida;
  repostos `key/name/username/createdAt` em `peopleCandidates`.
- Prova: ad-hoc 16 asserções (5 casos do spec + maiúsculas + null) todas PASS; `tests/opy/extras.mjs` 6/6;
  `tests/opy/admin.mjs` 7/7; `tests/opy/core-security.mjs` 12/12.

## Frente A — correções de resolução (merge-conflict, categoria b)
| ficheiro | correção |
|---|---|
| `preview/server/chat.mjs` | reposto `const otherAcc = !t.group ? accByKey.get(key) : null;` em `chatSnapshot` |
| `preview/server/community.mjs` | repostos `naoOculto`/`comentarios` em `notificationItems`; `profileOwner` em `/api/media`; removido bloco `dm` duplicado; validação de `comment.media` recusa não-objetos com 400; `adminLog` com o rótulo da main (`Comentário excluído pela moderação`) |
| `preview/server/communities.mjs` | `admins`/`moderators` filtrados por `membroOculto` (chaves duplicadas) |
| `preview/server/live.mjs` | `const post` antes do teste `isInactive` (TDZ) |

## Frente A — adaptações de teste (release-test-adaptation, categoria a)
- Stub de store em 6 testes (+`mega-utac4`, `saberes-mercado`): acrescentados `mediaFile`, `localDataDir`,
  `getStateVersion`, `flushState` (o `community.mjs` da main importa-os).
- `tests/opy/core-security.mjs`: alinhado ao R18 A′ (ID-first com fallback documentado; sem USERNAMES o @ não dá admin)
  e ao `extras.mjs` da main (`&& !staff.includes(username)`).
- `tests/opy/correcoes-gerencia.mjs`: `comment.media` passou a lista (MEGA-UTAC3 A) — 2 asserções adaptadas.

## Frente C — commits
- `ee90d59b` merge de `8a14992f` (MERGE_HEAD consumido; 63 ficheiros staged; `extras.mjs` byte-a-byte main).
- `c2d755d8` merge de `origin/main` `e8b44249` (042.4): 2 conflitos reais, resolvidos semanticamente —
  `calls.js` (gpoll 30 s com WS / 10 s escondido / 5 s sem WS; fallback 15 s/30 s; sem 3 s/8 s) e
  `page.php` (estrutura do release + `?v=20261219v1`); `preview.js` auto-merge limpo.
- `394c2f51` bundle do `/entrar/` regenerado (`npm ci` ok, 5 pacotes).

## Frente D — verificações
- `bash scripts/gate-baseline.sh` → **23 ok / 0 FALHOU** (headers 14 do 042.1 + 9 do 042.4 preservados).
- `caps.mjs`: ADMIN_LOG_MAX=50000, FOLLOWS_MAX=10000, CONEXAO_LIKES_MAX=100000 (038.1b intacto).
- `phpMailer_config.php`: idêntico a `origin/main` (o único "base64" é o comentário que diz que o require foi removido).
- `slice(-2000)` remanescente apenas em `blogs-admin`, `coleta-admin`, `communities-admin`, `events-admin`, `i18n`
  — já existia na main (fora do escopo do 038.1b).
