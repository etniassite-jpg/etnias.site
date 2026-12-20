# Dívida técnica registada

## UTAC 038.1a — merge do release/2026-11-30 (aberto, 19/12)

- **O que falta**: resolver 22 ficheiros / 81 blocos de conflito entre `origin/main` (2347ed80) e
  `release/2026-11-30` (8a14992f) e abrir o PR. Branch `feat/utac038.1-release` (só com o log do SEG-1).
- **Decisão do Ramon (R18, 19/12)**: em `preview/server/events.mjs` fica o da main (OPY Eventos unificado);
  OpyUI/ModalConfirme do release fica (aditivo); conflitos de UI resolvem «manter ambos».
- **Dívida derivada**: o módulo de «eventos de membro» do release (102 linhas, `eventList`/`eventDetail`/
  `eventAction`, estados pendente/aprovado/recusado) tem de ser portado para o modelo unificado num UTAC próprio.
- **Não é regressão**: a main nunca teve esse módulo.

## UTAC 038.1b — feito

- Os três `slice(-N)` (adminLog ×7, follows, conexaoLikes) corrigidos em `fix/utac038.1b-tetos`, PR #21.
- Fica para o 039/039.2: tabela própria do adminLog e teto por pessoa.

## Auditoria pré-existente

- `tests/opy/lgpd.mjs` › «páginas legais são públicas…» falha em `origin/main` sem `preview/dist` exportado.
