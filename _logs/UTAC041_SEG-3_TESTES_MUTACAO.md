# UTAC 041 — SEG-3: testes e mutação — 2026-12-22

Ambiente local: Node v24.14.1 (Windows), `preview/node_modules` instalado por `npm ci --omit=dev
--ignore-scripts`. Todas as execuções em foreground, com `</dev/null`.

## 1. Frente A — `tests/opy/amizade-idempotente.mjs` (8 testes, handler real, estado em memória)

Mesmo arranjo de `tests/opy/amizade-teto-simetrico.mjs` (`globalThis.opyIntegrationStore` +
`registerHooks` a substituir `./store.mjs`), portanto exercita o **código de produção** do handler.

| teste | o que exige |
|---|---|
| aceitar pedido normal cria a amizade dos dois lados | pedido pendente em quem recebe; quem pediu ainda não é amigo; depois do aceite os dois têm-se e o pedido sai |
| aceitar pedido de quem já é amigo mantém a amizade dos dois lados (não remove) | amigos dos dois lados + pedido pendente do mesmo par → aceitar **não** remove; o pedido é limpo; repetir o aceite também não remove |
| aceite reafirma o lado que faltava (amizade assimétrica do corte antigo) | só `ana` tem `bia` + pedido pendente → o aceite cria o lado que faltava (`bia` passa a ter `ana`) |
| pedido repetido a quem já é amigo não desfaz nada (idempotente sem campo `friends`) | amigos dos dois lados → `friend` sem campo **e** com `friends: true` são no-op (não removem, não criam pedidos) |
| pedido repetido com pedido já pendente não duplica nem cancela | três pedidos seguidos → um só pedido na lista (nem duplica nem cancela) |
| `friends: false` desfaz a amizade dos dois lados (pill «Amigos ✓») e repetir é no-op | desfaz dos dois lados; repetir continua sem amizade (idempotente) e com status 200 |
| `friends: false` cancela o pedido enviado e não cria amizade | `outgoing` sai da lista de quem recebeu; ninguém fica amigo |
| `friends: false` também limpa o pedido pendente do par que se desfaz | desfazer com pedido pendente limpa os dois |

```
node --test tests/opy/amizade-idempotente.mjs
ℹ tests 8  ℹ pass 8  ℹ fail 0
```

### Mutação A1 — código de antes do fix (`git show HEAD:preview/server/community.mjs`)

```
--- MUTACAO A1: codigo pre-fix (HEAD) ---
✔ aceitar pedido normal cria a amizade dos dois lados
✖ aceitar pedido de quem já é amigo mantém a amizade dos dois lados (não remove)
✖ aceite reafirma o lado que faltava (amizade assimétrica do corte antigo)
✖ pedido repetido a quem já é amigo não desfaz nada (idempotente sem campo friends)
✖ pedido repetido com pedido já pendente não duplica nem cancela
✔ friends: false desfaz a amizade dos dois lados (pill «Amigos ✓») e repetir é no-op
✖ friends: false cancela o pedido enviado e não cria amizade
✖ friends: false também limpa o pedido pendente do par que se desfaz
ℹ tests 8  ℹ pass 2  ℹ fail 6
```

**Mutação morta.** O teste que passa é o de regressão do alternador (o código antigo desfazia por
qualquer `friend`); os 6 que discriminam o fix morrem todos.

### Mutação A2 — só a ordem (`if (!quer || myFriends.includes(key))`, o `myFriends` antes do `incoming`)

```
✔ aceitar pedido normal cria a amizade dos dois lados
✖ aceitar pedido de quem já é amigo mantém a amizade dos dois lados (não remove)
✖ aceite reafirma o lado que faltava (amizade assimétrica do corte antigo)
✖ pedido repetido a quem já é amigo não desfaz nada (idempotente sem campo friends)
✔ pedido repetido com pedido já pendente não duplica nem cancela
✔ friends: false desfaz …   ✔ friends: false cancela …   ✔ friends: false também limpa …
ℹ tests 8  ℹ pass 5  ℹ fail 3
```

**Mutação morta.** É a ordem que o teste morde, não só a presença do campo novo.

## 2. Frente B — `tests/opy/import-legacy-teto.mjs` (1 teste)

Monta 230 contas com amizade mútua (follow nos dois sentidos) com a conta central, chama `mergeLegacy`
e exige: `state.friends[central].length === 200`; nenhuma amizade pela metade (toda a gente que ficou
na lista da central tem a central na sua); as 29 cortadas (230 − 1 − 200) perderam a central **dos dois
lados**; log `[friends] teto de 200 atingido: 29`, `corte simétrico` e `UTAC 039.2`.

```
node --test tests/opy/import-legacy-teto.mjs
✔ import com mais de 200 amizades mútuas fecha em 200 dos dois lados e loga o corte
ℹ tests 1  ℹ pass 1  ℹ fail 0
```

### Mutação B — import de antes do fix (`git show HEAD:scripts/opy-import-legacy.mjs`, sem `capFriends`)

```
--- MUTACAO B: import sem capFriends (HEAD) ---
✖ import com mais de 200 amizades mútuas fecha em 200 dos dois lados e loga o corte
ℹ tests 1  ℹ pass 0  ℹ fail 1
```

**Mutação morta.** `tests/opy/import-legacy.mjs` (os 3 testes que já existiam) continua verde com e sem
o fix — o teto não parte a mesclagem nem a idempotência.

## 3. Frente D — `tests/opy/contar-amizades-assimetricas.mjs` (4 testes)

| teste | o que exige |
|---|---|
| pares assimétricos, contas acima de 200, duplicados e pedidos para já amigos | num estado montado à mão: 1 par mútuo, 2 assimétricos, 2 contas assimétricas, 1 duplicado, 1 auto-amizade, 1 pedido para quem já é amigo, 1 pedido de si próprio; a amostra são **só fingerprints** de 12 hex e `JSON.stringify(saída)` não contém nenhum id |
| lista acima de 200 é contada com o excesso somado | 230 amigos ⇒ `contasAcimaDoTeto=1`, `maiorLista=230`, `excesso=30`, conta em fingerprint |
| `lerDoSqlite` lê `map_entries` em readOnly e não cria nem altera ficheiros | banco temporário com o esquema real (`map_entries`, `list_items`, `kv_root`, WAL): lê `friends`/`friendRequests`/`accounts`; a lista de ficheiros do diretório é **idêntica** antes e depois |
| `lerDoSqlite` sem `-wal`/`-shm` recusa abrir | lança `sem -wal/-shm` — a trava que impede criar ficheiros em `/data` |

```
node --test tests/opy/contar-amizades-assimetricas.mjs
ℹ tests 4  ℹ pass 4  ℹ fail 0
```

### Mutação D — `const reciproco = true` (nunca vê assimetria)

```
✖ 3 de 4 testes (os três que contam); ✔ só o da trava -wal/-shm
ℹ tests 4  ℹ pass 1  ℹ fail 3
```

**Mutação morta.** O contador não passa com a reciprocidade cega.

## 4. Suíte completa

```
node --test tests/opy/*.mjs
ℹ tests 499  ℹ pass 482  ℹ fail 8  ℹ skipped 1  ℹ todo 8
```

Os 8 `fail` são os mesmos do `main` puro medidos no mesmo ambiente (SEG-2 §5) — nenhum em `friends`.
