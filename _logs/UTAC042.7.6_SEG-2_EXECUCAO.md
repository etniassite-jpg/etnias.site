# UTAC 042.7.6 — SEG-2: execução

- **042.7.6** (PR #46, só CSS): regra dos 1240 px removida, mínimo do cartão 220 → 260 px, 2 colunas fixas até 1199 px, bundle do `/entrar/` regenerado.
- **042.7.6b** (PR #47, só servidor): acrescentado pelo operador durante o UTAC («está muito lento especificamente o Conexão quando clicamos nele»). Autorizou a ida no mesmo deploy, com as mesmas 2 rondas de validador.

## 1. Geometria depois do fix (8 rotas × 3 larguras, base e fix lado a lado)

| janela | rota | barra lateral | conteúdo | cartão |
|---|---|---|---|---|
| 1708 | `/conexao/` | 225 → **263** (= `/`) | 487–1446 → **425–1546** (= `/`) | 309 → 390 |
| 1366 | `/conexao/` | 225 → **248,9** (= `/`) | 316–1275 → **277–1338** (= `/`) | 309 → 360 |
| 390 | `/conexao/` | escondida | sem mudança | sem mudança |
| todas | `/`, `/grupos/`, `/mercado/`, `/chat/`, `/guardiao/`, `/paginas/`, `/perfil/` | sem mudança | sem mudança | — |

Diferença de largura face a `/`: 0%. Sem scroll horizontal em nenhuma.

## 2. Testes

| teste | com o fix | sem o fix |
|---|---|---|
| `utac04276-conexao-largura.mjs` (5) | 5/5 | o 1.º falha com a regra antiga nas 7 larguras de desktop; o 5.º falha com o mínimo de 220 px |
| `utac04276b-conexao-lento.mjs` (4) | 4/4 | o 1.º falha: 100 contas → 100 procuras |

- **Suite local (Windows):** 415/433 e 416/431, com 8 e 5 falhas, a correr as duas em paralelo com o Chrome a medir. Repetidas à parte, as novas passaram (25/25 no 042.7.6b). No 042.7.6 ficou só o `transcode.mjs`, já registado como instável no Windows. O CI (Linux) passou nos dois PRs.
- **CI:** lint, build, unit e gate-baseline verdes. O `audit` está vermelho desde antes (036.3).
- **Gate:** `preview.css` 528 625 → 528 559 B (teto 530 000).
