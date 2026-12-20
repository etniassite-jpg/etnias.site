# UTAC 038.1a — FRENTE B: F5, decisão do operador (R18 #2) — 2026-12-20

## O conflito, medido no worktree

| lado | regra | onde |
|---|---|---|
| release (`8a14992f`) | comunidade privada criada por um membro aceita logo `community_join` de terceiro → entra em `pendingRequests` | `tests/opy/ronda3.mjs:122` (F5) |
| main (`origin/main`) | `community_create` grava `status: 'aguardando_aprovacao'` (§17) quando `requireApproval`; `isCommunityPubliclyVisible()` só aceita `ativa`/`aprovada`, logo `community_join` de terceiro → **403** «Esta comunidade ainda aguarda aprovação para receber novos participantes» | `preview/server/communities.mjs:706` e `:860`; `communities-admin.mjs:225` |

O portão só se abre por `opy_comm_approve` (permissão `communities_approve`; o admin de ambiente `OPY_ADMIN_IDS` é
`superadmin` em `rbac.mjs:teamEntryOf`, logo tem a permissão). O objecto real do F5 é outro: **que o staff global
veja `members` e `pendingRequests` de uma comunidade privada** — o portão é só o cenário.

## Decisão do operador (recebida 20/12, 02:47 UTC) — OPÇÃO A

> «Adapta o teste ao portão da main — aprova a comunidade via staff global (`OPY_ADMIN_IDS`) antes do join; mantém
> a regra da main (§17: comunidade nasce 'aguardando_aprovacao', só `opy_comm_approve` passa a 'ativa'); prova o
> objecto real do F5. JUNTO com a A, aplica a higiene do teste: move o `t.after(() => s.stop())` para ANTES das
> asserções — porque a falha da linha 122 deixava o servidor filho órfão e era a CAUSA do hang do `node --test`.»

Opções apresentadas: **A** adaptar o teste (recomendada) · **B** abandonar o teste (todo) · **C** reverter o portão
no código. Escolhida a A. Consequência: `tests/opy/ronda3.mjs` F5 passa a 8/8; a regra da main fica intacta; nenhum
código de produção foi alterado para esta frente.

## O que mudou em `tests/opy/ronda3.mjs`

1. `t.after(() => s.stop().catch(() => {}))` na 2.ª linha do teste (antes de qualquer asserção) e `let s`.
2. Asserção de controlo do portão **antes** da aprovação: `community_join` do beto → **403** (sem isto, um 403
   passaria por «pedido pendente» e o teste ficava cego).
3. `s = await reiniciarComAdmin(s, 'staff.f5')` → `opy_comm_approve` com a conta `staff.f5` (agora `superadmin`)
   → 200.
4. `community_join` do beto → 200 (privada ⇒ `pendingRequests`).
5. Controlo positivo da administradora e, no fim, as duas asserções originais do F5 (staff global vê `['ana']` em
   membros e `['beto']` em pendentes).

## Prova

`node --test tests/opy/ronda3.mjs` → **8 / 8 pass**, `duration_ms 14815`, resumo impresso, exit 0.
