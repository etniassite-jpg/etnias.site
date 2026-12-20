# UTAC 038.1 — SEG-6 (FECHO) — 2026-12-19

**Fecho parcial e declarado: 038.1b FECHADO (em produção); 038.1a aberto com decisão do Ramon registada.**

## 038.1a — merge do release/2026-11-30 → ABERTO (R18)

- SEG-1 medido: origin/main 2347ed80, release 8a14992f, 62 ficheiros (+4445/-406), **22 ficheiros / 81 blocos
  de conflito** (47 triviais, 20 estruturais). Nenhum ficheiro do 042.4 no diff.
- Conflito semântico: `preview/server/events.mjs` add/add (main 1360 l. unificado vs release 102 l. MEGA-UTAC4).
- Decisão do Ramon (19/12): fica o da main; OpyUI/ModalConfirme do release preservado; eventos de membro do release
  portados em UTAC próprio; UTAC dividido em 038.1a (merge) e 038.1b (Frente B).
- Branch `feat/utac038.1-release` (worktree `wt-utac038.1`): só logs (`_logs/UTAC038.1_SEG-1.md`, `_logs/DIVIDA.md`).
  Merge abortado de propósito; retoma em `_logs/UTAC038.1_SEG-1.md` §7.
- **Por que não fechou aqui**: 20 blocos estruturais exigem leitura de função inteira dos dois lados; resolver
  no resto da janela seria inventar resolução (GATE 12 / R18).
- Dependência aberta: `areas.mjs` do release importa `eventList`/`eventDetail`; com o `events.mjs` da main,
  `areas.mjs` usa `allPageEvents` até existir o UTAC de portagem dos eventos de membro.

## 038.1b — os três slice(-N) → FECHADO

- Branch `fix/utac038.1b-tetos`, commit 90b0b35a, **PR #21**, merge squash `abe6aed2` na main (19/12 20:00).
- CI do PR: lint, build, unit, gate-baseline **pass**; audit **fail** (pré-existente, cross-spawn + @vercel/blob,
  UTAC 036.3). Sem bypass `--admin`: o merge foi feito pelo fluxo normal.
- CI na main depois do merge: unit/lint/build **success**, audit failure (mesma causa). Deploy: `ci` success +
  `deploy-production` aprovado no environment `production` (API, run 50551014879) → **success**.
- Correção: `preview/server/caps.mjs` (ADMIN_LOG_MAX 50000, FOLLOWS_MAX 10000, CONEXAO_LIKES_MAX 100000;
  `capList` com splice + log de cada descarte + aviso a 80% uma vez; `capAdminLog` para os 7 módulos).
  10 ficheiros passam a usar o teto único (7 do adminLog + account + community + conexao).
- Testes: `tests/opy/tetos-listas.mjs` 5/5. **GATE 7**: tetos antigos → 5/5 falham; restaurado → 5/5 pass.
- Validador adversarial (Frente E): **não aberto** — a mudança é mecânica, grep-verificável e o teste 5 do próprio
  ficheiro verifica a fonte dos 7 módulos; registo a ausência como desvio consciente, não como aprovação.

## Estado da main

`abe6aed2` — `fix(UTAC038.1b): os 3 slice(-N) que apagavam em silencio (adminLog 7 modulos, follows, conexaoLikes)
+ teste e mutacao (#21)`.

## Decisão em 3 lugares

1. `_logs/UTAC038.1_SEG-1.md` §7 (branch feat/utac038.1-release);
2. `_logs/DIVIDA.md` (idem);
3. `Desktop/UTAC038.1-RELATORIO.md`.
