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

## UTAC 039.2 — dívida declarada no fecho (21/12/2026, aberta)

- **a) Amizades já partidas pelo corte antigo não são reparadas; aceitar pedido de quem já é amigo
  desfaz dos dois lados.** O corte antigo (`.slice(-200)`) era só de um lado: em produção há pares em
  que `A` tem `B` na lista e `B` não tem `A`, e o 039.2 não os repara (o `capFriends` só age em cortes
  novos). Além disso, em `preview/server/community.mjs` (caso `friend`, aceite) o teste é
  `myFriends.includes(key)` **antes** de `incoming.includes(key)`: aceitar um pedido de quem já consta
  como amigo entra no ramo do aceite e **remove dos dois lados** (efeito de alternador), apagando uma
  amizade válida. É anterior a este UTAC e simétrico, por isso não bloqueia o fecho.
  *A fazer:* contar os pares assimétricos em produção (só leitura) e decidir se o aceite passa a ser
  idempotente; reparar em UTAC próprio. Origem: SEG-4 ronda 1, achados 3 e 6; SEG-5 §5.1.
- **b) `scripts/opy-import-legacy.mjs` sem teto em `friends`.** O import escreve `friends` dos dois
  lados, mas não chama `capFriends`: pode gravar listas acima de 200. *A fazer:* chamar `capFriends` no
  fecho do import, com teste de mutação. Origem: SEG-4 ronda 1, achado 5; SEG-5 §5.2.
- **c) `CODIGO/etnias.site` (worktree local da `main`) vazio com 16 776 remoções indexadas.** Medido em
  21/12: HEAD `f80971aa` (456 commits atrás de `origin/main`), `git status --porcelain` = 16 776 linhas
  `D ` (16 776 ficheiros, 2 876 863 linhas removidas no index) e **0 ficheiros em disco**. É index
  local — nada foi empurrado. *A fazer:* decidir entre **reclonar** (mais simples e seguro) ou
  consertar (`git reset --hard`, depois de confirmar que não há trabalho local), em UTAC próprio, antes
  de reutilizar a pasta. Até lá, usar o worktree `wt-utac039.2`. Origem: SEG-5 §5.3.

## Auditoria pré-existente

- `tests/opy/lgpd.mjs` › «páginas legais são públicas…» falha em `origin/main` sem `preview/dist` exportado.
