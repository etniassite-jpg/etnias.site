# UTAC 041 — SEG-1: base reconferida e inventário — 2026-12-22

Dívida do UTAC 039.2 que não escreve em produção (D-040-1, D-040-2, D-040-15 do `_logs/DIVIDA.md`),
mais a contagem (só leitura) dos pares assimétricos que a decisão R18-2 deixou para decidir depois.

## 1. Base, medida antes de mexer

| item | medido | esperado | |
|---|---|---|---|
| `origin/main` | `13d4bb95` (PR #78, docs do 040) | `13d4bb95` | ✅ |
| produção | `GET https://etnias.site/api/health` → `{"ok":true,"commit":"2f6cc5e5"}` | `2f6cc5e5` | ✅ |
| ruleset 29784472 (`main-protection`, active) | aprovações `0`; checks `lint, build, unit, gate-baseline, audit`; `strict=true` | 0 aprovações; os 5 checks | ✅ |
| environment `production` | `required_reviewers` (RamonBaretec, etniassite-jpg) + `branch_policy` (só main) | só main, com revisor | ✅ |
| SSH local | não existe (sem chave em `~/.ssh` para a VPS) | — | confirmado |
| worktree do 041 | `CODIGO/wt-utac041`, ramo `utac041/divida-039.2`, sobre `13d4bb95` | worktree próprio | ✅ |

Worktrees no momento do arranque (`git worktree list`): `etnias.site` (main local, vazio), `wt-pr74`,
`wt-utac039.2`, `wt-utac040`, `wt-utac040-blo3`, `wt-utac040-docs`, **`wt-utac042` (ramo
`utac042/fase2-readcore`, criado 18:30 — é o Opus a trabalhar; não se toca)** e `wt-utac041`.
O `wt-utac042` é worktree do repositório `CODIGO/etnias.site` (o `.git` dele vive lá dentro), por isso a
Frente C (reclonar) **não pode** apagar `CODIGO/etnias.site` enquanto o 042 estiver a correr — ver SEG-2 §5.

## 2. Estado conhecido, reconfirmado no código (file:line)

| dívida | onde | o que estava |
|---|---|---|
| **D-040-1** | `preview/server/community.mjs:2380-2382` (caso `friend`) | `if (myFriends.includes(key)) { remove dos dois lados }` **antes** de `else if (incoming.includes(key)) { aceita }` — aceitar um pedido de quem já é amigo removia a amizade dos dois lados; o ramo de aceite nunca era alcançado nesse estado |
| **D-040-2** | `scripts/opy-import-legacy.mjs:129-135` | `la.push(b); lb.push(a);` sem teto nenhum: um legado com mais de 200 amizades mútuas gravava `friends` acima de 200 (não importava `caps.mjs`) |
| **D-040-15** | `CODIGO/etnias.site` | `main` em `f80971aa`, 456 commits atrás, 16 776 linhas `D ` no index e 0 ficheiros em disco |

`preview/server/caps.mjs` já tinha `FRIENDS_MAX = 200` e `capFriends(state, keys, { log })` simétrico
(039.2) — o import era o único sítio que escrevia `friends` sem passar por ele.

## 3. Causa de raiz do `CODIGO/etnias.site` vazio (achado novo)

Reproduzido no clone da Frente C: `git clone` do remoto falha o checkout com

```
error: unable to create file public_html/assets/libraries/authorize/vendor/authorizenet/authorizenet/lib/net/authorize/api/contract/v1/TransactionResponseType/SplitTenderPaymentsAType/SplitTenderPaymentAType.php: Filename too long
```

(caminho com mais de 260 caracteres no Windows e **`core.longpaths` não ligado**). O checkout aborta
com o index já escrito ⇒ o `git status` fica com as 17 201 entradas como `D ` e o disco vazio: é
exatamente o estado do `CODIGO/etnias.site`. Com `git config core.longpaths true` o checkout completa e
o clone fica limpo (`git status --short` = 0 linhas). É a explicação do D-040-15, não só o sintoma.

## 4. Decisões (R18 já dadas pelo operador)

| | decisão |
|---|---|
| R18-1 | Frente C: **reclonar** (não `reset --hard`) |
| R18-2 | Frente D: **só contar** (leitura); reparação em UTAC próprio, se for preciso |
| R18-3 | Validador adversarial: **sim** |
| R18-4 | **Sem deploy** (nada aqui escreve em produção) |
| R18-5 | **PR único** (tema único) |

## 5. Desvios declarados neste SEG (não bloqueiam)

- **Δ1 — `preview/preview.js` (1 linha) e o bundle do `/entrar/`.** A dívida D-040-1 pede que "mandar
  pedido repetido a quem já é amigo não desfaça nada". O handler `friend` é **o mesmo** para: pedir,
  aceitar, cancelar pedido e **desfazer** amizade — o pill «Amigos ✓» do perfil (`preview.js:1666`) é a
  única porta de remoção de amizade da app. Tornar o pedido simples idempotente sem mais nada tornaria
  esse pill inerte (perder-se-ia a função). Foi seguido o precedente do próprio ficheiro (`follow`):
  o aparelho manda o estado que quer (`body.friends` booleano). A app passa a mandá-lo nesse único
  botão: `friends: !['friends','outgoing'].includes(person.friendStatus)` — «Amigos ✓» e «Solicitação
  enviada» mandam `false` (desfaz / cancela), o resto manda `true` (pedir / aceitar, idempotente).
  Como `scripts/gate-baseline.sh` amarra o sha de `preview/preview.js` ao cabeçalho do bundle do
  `/entrar/`, o bundle foi **regenerado** (`node scripts/gerar-entrar-bundle.mjs`): diferem só as
  cabeçalhos de `preview/entrar.js` e `preview/entrar.css` (o sha de `preview.js`), corpo idêntico.
- **Δ2 — `scripts/opy-contar-amizades-assimetricas.mjs` (novo) e um passo em
  `.github/workflows/medir-vps.yml`.** Não há chave SSH nem token de Blob nesta máquina: o único
  caminho de leitura da produção é o pipeline `workflow_dispatch` já existente (`medir-vps`), que abre
  `/data/community.sqlite` com `node:sqlite` em `readOnly`. O passo novo vai no mesmo padrão (comandos
  fixos, script por stdin, nada gravado na VPS, saída sem PII). O `workflow_dispatch` usa o ficheiro
  que está na `main` ⇒ a contagem só corre **depois** do merge do PR; por isso o PR leva SEG-1..SEG-3 e
  o SEG-4/SEG-5 (com os números) entram num segundo PR só de docs. PR único na intenção (R18-5),
  dois em prática por causa da regra do GitHub — declarado.
- **Δ3 — Frente C adiada para o fecho.** O clone novo já existe e está verificado em
  `CODIGO/etnias.site.reclone` (`main` = `13d4bb95`, `git status` limpo, `core.longpaths=true`, sem
  worktrees pendurados). A troca de pastas parte os `.git` de **todos** os worktrees que apontam para
  `CODIGO/etnias.site/.git/worktrees/…`, incluindo o `wt-utac042` do Opus: só se faz quando o 042
  acabar (ou pelo operador). Não se toca no trabalho de outro agente.
