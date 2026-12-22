# UTAC 041 — SEG-2: execução — 2026-12-22

## 1. Frente A — aceite de amizade idempotente (`preview/server/community.mjs`)

Caso `friend` (linha 2368). Depois do fix, a ordem é:

1. **`friends === false`** (só quando o aparelho o diz): desfaz a amizade dos dois lados e limpa
   pedidos pendentes do par; também cancela um pedido enviado (`outgoing`).
2. **`incoming.includes(key)`** — aceite, **idempotente**: tira o pedido da lista de quem recebeu; só
   acrescenta a cada lado o que faltar (`!myFriends.includes(key)`, `!theirFriends.includes(myKey)`);
   `capFriends(state, [myKey, key])` (teto 200 simétrico do 039.2, mantido); o aviso «Amizade aceita»
   só sai quando a amizade **mudou** (`nova`), para não notificar um aceite que não fez nada.
3. **Já é amigo (`myFriends.includes(key)`) ou o pedido já está pendente (`outgoing.includes(myKey)`)**:
   **no-op**. Pedir outra vez não remove nem duplica.
4. Caso contrário: pedido novo, com o `capList(...)` de 200 nos pedidos (039.2).

Sem o campo `friends`, o pedido significa «quero que sejamos amigos» (idempotente, nunca remove) —
o alternador antigo do ramo 3 era o bug.

`preview/preview.js:1666` (1 linha, Δ1 do SEG-1): o pill do perfil passa a mandar
`friends: !['friends','outgoing'].includes(person.friendStatus)`. Bundle do `/entrar/` regenerado
(`preview/entrar.js`, `preview/entrar.css` — só o sha de `preview.js` no cabeçalho).

## 2. Frente B — `opy-import-legacy.mjs` com teto

- `import { capFriends } from '../preview/server/caps.mjs'` (linha 10).
- No fecho do passo das amizades mútuas, cada conta tocada entra num `Set` (`tocadas`) e chama-se
  `capFriends(state, [...tocadas])` **uma vez** (linha 142). Nada mais mudou: o import continua a
  escrever dos dois lados e a somar `report.friends` como antes; só passa a respeitar o teto.
- O corte é o do 039.2 (simétrico, mais antigas primeiro, logado com `UTAC 039.2`).

## 3. Frente C — `CODIGO/etnias.site` (preparado, troca adiada — Δ3)

```
git clone https://github.com/etniassite-jpg/etnias.site.git CODIGO/etnias.site.reclone   # remoto conferido
```

| verificação | resultado |
|---|---|
| remoto | `https://github.com/etniassite-jpg/etnias.site.git` ✅ |
| ramo | `main` = `13d4bb95` (ponta de `origin/main`) ✅ |
| `git worktree list` | só ele próprio ✅ |
| `git status --short` | 0 linhas (depois de `core.longpaths true`) ✅ |
| `core.longpaths` | `true`, gravado no `.git/config` do clone ✅ |

A troca (`etnias.site` ↔ `etnias.site.reclone`) **não** foi feita: mover/apagar a pasta antiga parte os
`.git` de todos os worktrees pendurados nela, e há um worktree vivo de outro agente (`wt-utac042`,
Opus). Regra do operador nesta sessão: não colidir com o Opus. O que falta é um `mv` de duas linhas,
quando o 042 fechar (comando no SEG-5).

## 4. Frente D — contagem só de leitura (script + passo no pipeline)

`scripts/opy-contar-amizades-assimetricas.mjs` (novo):

- **Duas entradas**: `--db /data/community.sqlite` (produção, SQLite) ou `--estado <community.json>`.
- **Travas**: `DatabaseSync(dbPath, { readOnly: true })` + `PRAGMA query_only = 1`; só `SELECT`; se
  faltar `-wal`/`-shm` **recusa abrir** (abrir um WAL sem os sidecars criaria ficheiros em `/data`);
  não escreve nada; `docker exec -i … node --input-type=module -` (script por stdin, nada em disco).
- **Lê**: `map_entries` (`collection` `friends` e `friendRequests`) e `list_items` (`accounts`), com
  fallback para `kv_root` em bancos anteriores ao esquema por mapas.
- **Conta**: `paresAssimetricos` (A tem B, B não tem A), `contasAssimetricas`, `paresMutuos`,
  `amizadesDirecionadas`, `contasAcimaDoTeto`/`maiorLista`/`excessoAcimaDoTeto`, `duplicados`,
  `listasComDuplicados`, `autoAmizade`, `chavesDesconhecidas`, `pedidosTotal`,
  `pedidosParaJaAmigos` (o caso que o aceite antigo apagava), `pedidosDuplicados`,
  `pedidosDeContaInexistente`, `pedidosCruzados`, `pedidosDeSiProprio`.
- **Sem PII**: contas saem como fingerprint (`sha256(key)` → 12 hex); a amostra só tem fingerprints.
- **Passo novo** em `.github/workflows/medir-vps.yml` (Δ2): `Contar amizades assimétricas (SSH, só
  leitura)`, no mesmo padrão dos outros (sparse-checkout passa a incluir o script; SSH com
  `known_hosts` estrito; host/user mascarados no pipe; appended ao mesmo artifact `medicao-vps`).

**Nada foi escrito em produção.** O passo só corre quando o operador (ou o fecho deste UTAC) disparar
`medir-vps` na `main` — o resultado entra no SEG-5.

## 5. Regressão da suíte completa (local, Node v24.14.1)

```
node --test tests/opy/*.mjs
antes  (worktree wt-utac041-base, 13d4bb95 puro, mesmos 8 ficheiros que falham) → 78 testes, fail 8
depois (wt-utac041 com as mudanças)                                            → tests 499 · pass 482 · fail 8 · skipped 1 · todo 8
```

Os 8 `fail` são os mesmos antes e depois, todos de ambiente (Windows/sem build do export):
`fotogravos` e `payments-v2` (`EPERM` ao apagar diretório temporário), `lgpd` e `security` (precisam de
`public_html` gerado), `multistore-full-e2e`, `shipping-multistore`, `stickers`, e
`utac1-1` ("script histórico": `spawn` com o caminho `.../Projeto%20Etniais/...`). Nenhum toca em
`friends`. **Não se declara verde o que não correu**: o CI (Ubuntu, com o export PHP) é a prova final.

## 6. Ficheiros do PR

| ficheiro | o que é |
|---|---|
| `preview/server/community.mjs` | Frente A (caso `friend`) |
| `preview/preview.js` | 1 linha, Δ1 (intenção no pill) |
| `preview/entrar.js`, `preview/entrar.css` | bundle regenerado (só o sha no cabeçalho) |
| `scripts/opy-import-legacy.mjs` | Frente B (`capFriends` no fecho) |
| `scripts/opy-contar-amizades-assimetricas.mjs` | Frente D (novo, só leitura) |
| `.github/workflows/medir-vps.yml` | Frente D (passo novo, Δ2) |
| `tests/opy/amizade-idempotente.mjs` | 8 testes (A) |
| `tests/opy/import-legacy-teto.mjs` | 1 teste (B) |
| `tests/opy/contar-amizades-assimetricas.mjs` | 4 testes (D) |
| `_logs/UTAC041_SEG-1..3` | este registo |
