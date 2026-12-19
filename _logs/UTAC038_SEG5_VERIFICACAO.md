# UTAC 038 — SEG5 (verificação)

Data: 2026-12-18 · Branch de trabalho: `utac038/guardiao-teto-r6-privacidade` (a partir de `main` `aacef295`)

## Lint
`node --check` OK em: preview/server/guardiao.mjs, preview/server/lgpd.mjs, preview/server/community.mjs,
preview/guardiao.js, preview/guardiao-map.js, preview/admin-guardiao.js, tests/opy/utac038-guardiao.mjs.

## Testes (locais, Node v24.14.1, Windows)
- `node --test tests/opy/guardiao.mjs tests/opy/utac038-guardiao.mjs` → **32/32 pass** (4 antigos + 28 novos).
- Suíte completa local: **221 testes · 201 pass · 13 fail · 1 skip**.
  As 13 falhas são as mesmas do baseline sem alterações (base `aacef295` em worktree limpo: 193 · 173 pass · 13 fail):
  artefactos de ambiente Windows (EBUSY em sqlite temporário, ausência de `preview/dist`, ffmpeg/tempos).
  Registo: `_logs/UTAC038_unit_full_base.txt` e `_logs/UTAC038_unit_full_local.txt`.
- `node --test tests/opy/community-integration.mjs` → 1/1 pass (integração HTTP com o módulo tocado).

## Validador adversarial
5 rondas (agente separado, read-only): REFUTADO → REFUTADO → REFUTADO → REFUTADO → **APROVADO** (0 bloqueadores).
Detalhe em `_logs/UTAC038_SEG4_VALIDADOR.md`.

## Verificações por frente
- A1: 2.001 denúncias com 1 verificada antiga → verificada sobrevive; quota 200/conta → 429; descarte logado; `removedIds` usado para limpar mídia e não devolvido ao cliente.
- A2: audit preserva entradas de verificadas e tem teto duro 2.000 (teste com 2.100 ações).
- B1: paginação de denúncias/pendentes/curadoria/trilhas/pontos/vegetação; tetos por conta com aviso aos 80% e 429; UI com "Carregar mais" no mapa, na curadoria e no admin; endpoint paginado de comentários; texto completo por `guardiao_denuncia`.
- B2: 200 trilhas × 1.250 pts: 22.261.368 B / 169 ms → 403.429 B / 19 ms. Pior caso com conteúdo máximo: 250 KB (admin) / 753 KB (utilizador) em bytes UTF-8.
- C1: pontos/vegetação a 2 casas, trilhas a 3 casas, na escrita e na leitura.
- C2: EXIF/GPS removido no servidor (JPEG/PNG/WebP); GIF rejeitado; fail-closed.
- C3: `map_tile` 240/min por conta, 60/min anónimo, zoom ≤ 15, cache ≤ 200 MB.
- C4: atribuição OSM visível no rodapé do mapa.
- C5: aviso 193/PrevFogo-IBAMA visível no topo do Guardião.
- C6: LGPD exporta e elimina os dados do Guardião; anonimiza auditoria; devolve mídias.

## Escopo
Sem alteração de schema SQLite/migrações; `adminLog`/`follows`/`conexaoLikes` fora do Guardião intocados; sem deploy manual; sem segredos nos logs.
