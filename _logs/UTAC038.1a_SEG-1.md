# UTAC 038.1a — SEG-1 (MEDIÇÃO E RETOMA) — 2026-12-19 (sessão 2)

Worktree: `C:\Users\Moltbot\etnias-site-review-v2\wt-utac038.1` — branch `feat/utac038.1-release`.

## Estado medido à entrada
- `HEAD` = `582788f6`; `MERGE_HEAD` = `8a14992f` (`release/2026-11-30`); 0 ficheiros por resolver (22 conflitos resolvidos no índice).
- `origin/main` (após `git fetch`) = `e8b44249` (UTAC 042.4) — **ainda não** mergeado na branch; base `abe6aed2` é ancestral.
- **Divergência encontrada**: a sessão anterior resolveu os conflitos no índice e depois alterou 15 ficheiros na working
  tree, em vários deles repondo a versão da main e **apagando símbolos do release** (ex.: `commentPhotos`/`OpyUI.richText`
  em `preview.js`, `upload` XHR em `chat.js`, `membroOculto` em `communities.mjs`).
- Consequência medida: erros de execução por símbolos em falta e chaves duplicadas — não incompatibilidade de desenho.

## Suite de entrada
- `node --test tests/opy/*.mjs` **não corre neste terminal** (sem tty → `stdin is not a tty`) e, lançado destacado via
  PowerShell, **pendura depois de `tests/opy/recovery.mjs`** (servidores abertos). Método adoptado: por ficheiro,
  4 em paralelo, `--test-timeout=60000`, kill a 120 s (`_logs/_mergetmp/perfile.ps1`), 71 ficheiros.
- 1.ª passagem (worktree herdado): **321 testes · 268 pass · 45 fail** (`_logs/UTAC038.1a_suite-triagem.txt`).
- Baseline pré-merge (HEAD `582788f6`): 226 testes · 209 pass · 10 fail (EBUSY/EPERM Windows, local-store, push, storage-tools).

## Falhas classificadas (1.ª passagem)
| categoria | exemplos |
|---|---|
| (b) merge-conflict | `ReferenceError: otherAcc is not defined` (chat.mjs), `naoOculto/comentarios` (community.mjs), `profileOwner` (community.mjs), `envAdmins` não importado (admin.mjs), bloco `if (body.action === 'dm')` duplicado, chaves `role:`/`admins:` duplicadas, TDZ `post` em `liveView`, `key:` perdido em `peopleCandidates` |
| (a) release-test-adaptation | stub de store sem `mediaFile/localDataDir/getStateVersion/flushState` (6 testes); `core-security` (2 asserções) contra o R18 A′ e o `extras.mjs` da main; `correcoes-gerencia` com `media` em lista |
| (c) environment | EBUSY/EPERM Windows (events, feed-bar-campaigns, fotogravos, jobs, multistore-full-e2e, payments-v2, security, shipping-multistore), ffmpeg ausente (transcode) |
