# UTAC 039.2 — SEG-1: inventário dos cortes de `friends` — 2026-12-21

**Baseline confirmado com `git fetch`:** `origin/main` = `1c2eec80` (docs do 038.1c).
**Produção medida:** `GET https://etnias.site/api/health` → `{"ok":true,"commit":"0f01897e"}` — o 038.2 ainda não está em produção.
**Worktree:** `CODIGO/wt-utac039.2`, ramo `utac039.2/simetria-friends`, criado de `origin/main`.

## 0. Antes de começar: o checkout antigo estava vazio

O `CODIGO/etnias.site` (worktree da `main` local) estava **sem ficheiros na árvore e com 16 776 remoções
indexadas** (`git status --porcelain`: 16 776 linhas, todas `D `, 0 `??`, 0 stash). O `.git` estava intacto
(85 M) e `git fetch` funcionou. Nada de trabalho não commitado existia (não havia `??`). Não toquei nesse
checkout: criei o worktree do UTAC a partir de `origin/main`. Fica registado para o operador decidir se o
reclona (não é parte deste UTAC).

## 1. Escritores de `state.friends`

| onde | o que faz | bilateral? |
|---|---|---|
| `preview/server/community.mjs:2340-2342` | desfazer amizade (qualquer um dos dois) | sim |
| `preview/server/community.mjs:2345-2346` | aceitar pedido: acrescenta e corta com `.slice(-200)` | **NÃO — cortava só do lado de quem aceitava** |
| `preview/server/account.mjs:409-411` | bloquear: desfaz amizade nos dois sentidos | sim |
| `preview/server/lgpd.mjs:203-207` | purga de conta: tira a pessoa de todas as listas | sim |
| `scripts/opy-import-legacy.mjs:131-133` | importação do legado: `push` nos dois lados | sim (script de importação, sem teto) |
| `preview/server/store.mjs` / `sqlite-store.mjs` (`ROW_MAPS`) | persistência (mapa de listas) | não corta |

Nenhum outro módulo escreve em `state.friends` (procura em `preview/server/*.mjs`: só os acima).

## 2. Cortes que apagam em silêncio (tabela pedida na Frente A)

| # | file:line | lista | teto | alvo | quem escreve | simétrico? |
|---|---|---|---|---|---|---|
| 1 | `preview/server/community.mjs:2345` | `friends[myKey]` | 200 | amizades de quem aceita | `case 'friend'` (aceite) | **não** (só um lado) |
| 2 | `preview/server/community.mjs:2346` | `friends[key]` | 200 | amizades de quem pediu | `case 'friend'` (aceite) | **não** (só um lado) |
| 3 | `preview/server/community.mjs:2351` | `friendRequests[key]` | 200 | pedidos pendentes de amizade | `case 'friend'` (pedir) | n/a (pedido, é de um lado por desenho) — corte cego |

Fora do âmbito (não são `friends`, ficam registados para um UTAC próprio): `account.mjs:396` (`mutes`, 500),
`account.mjs:417` (`chatBlocks`, 500), `push.mjs:28` (`pushSubscriptions`, 5).

## 3. Critério da Frente A

- **Confirmado:** o único corte assimétrico de `friends` são as duas linhas 2345-2346
  (`.slice(-200)` por lado) — a tabela #1/#2. O corte de `friendRequests` (#3) é do mesmo bloco e também
  apagava em silêncio.
- Precedente do 038.1b (`caps.mjs`, `tests/opy/tetos-listas.mjs`): teto explícito, aviso a 80% (uma vez por
  processo) e cada descarte no log.

## 4. Decisões do operador aplicadas (R18)

- **R18-1:** teto **mantido em 200**, simétrico (recomendação seguida). O valor vive em `FRIENDS_MAX` (`caps.mjs`).
- **R18-2:** PR separado; merge só depois do 038.2 em produção.
- **R18-3:** o deploy espera o 038.2 (a fila de produção é única).

## 5. Medição antes da correção (sonda, `tests/opy/_probe-assimetria.mjs`, apagada depois)

`ana` com 200 amigos (a mais antiga é `antiga`); `bia` pede amizade; `ana` aceita:

```
status do aceite: 200
ana tem 200 amigos; antiga na lista da ana? false
a antiga ainda tem a ana como amiga? true
lista da antiga: ["id:3ebfc6af-...", "id:outra-pessoa"]
AssertionError: SIMETRIA: a amizade cortada saiu também da lista da outra pessoa
```

A amizade ficou pela metade: `ana` não via `antiga`, e `antiga` continuava a ver `ana`. **Assimetria reproduzida.**
