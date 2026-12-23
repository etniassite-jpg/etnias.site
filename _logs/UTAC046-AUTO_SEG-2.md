# UTAC 046-AUTO — SEG-2: execução e provas no GitHub (22/12/2026)

## Resultado
Os três guardiões do #92 funcionam em PRs. A prova no GitHub mostrou duas coisas que os testes locais não mostravam:

1. **O `guardiao-guarda` do #98 nunca correu num PR.** O GitHub bloqueia por omissão `pull_request_target` em repositórios públicos; os runs 51227338186 e 51227344265 acabaram em `startup_failure`. O PR #102 passa-o a `pull_request`.
2. **Na `main` a reversão automática falha sempre** (GH013: o ruleset exige PR). Aconteceu a sério com o PR #95 (run 51225419652, issue #100). Na `main` o guardião avisa, não reverte.

## Os 4 guardiões

| check | reprova quando | em PRs |
|---|---|---|
| `guardiao-testes` | menos asserts, mais `skip`/`todo`/`only`, ou teste apagado (com o #102, também teste movido para fora de `tests/opy/*.mjs`) | ativo |
| `guardiao-criticos` | ficheiro crítico alterado sem mexer em `tests/` | ativo |
| `guardiao-palavras` | menos ocorrências de uma palavra protegida | ativo |
| `guardiao-guarda` | o PR toca em `scripts/guardiao-ci.mjs` ou `guardiao-*.yml` | **só depois do merge do #102** |

- **CRITICOS:** `preview/server/community.mjs`, `preview/server/chat.mjs`, `preview/server/store.mjs`, `deploy/opy/publicar.sh`.
- **PALAVRAS:** `ODbL`, `193`, `Bombeiros`, `Convide só pessoas`, em `preview` e `public_html/assets/opy`.
- **FORA:** `preview/guardiao-br-geo.js`, `preview/server/desenvolvimento.json`.

## Código
- **#98** mergeado: `4f197c89`. Nesse push o `guardiao-guarda` ficou vermelho uma vez (run 51226255438): correu a versão anterior do script, que ainda não conhecia «guarda». Saiu com erro 2, que nunca reverte.
- **#101** mergeado: `74aecc36` (commit `df447695`). Exemplos por extenso. 36 casos, os 24 do #92 todos presentes com o mesmo resultado esperado; 47/47 testes; 15/15 mutantes mortos; `guardiao-testes` verde no próprio commit (run 51227338079).
- **#102** (`7bdf7ca2`), aberto: guarda em `pull_request`, teste movido para fora do CI, e nome próprio para os checks de push. 40 casos, 52/52 testes, 21/21 mutantes mortos. A asserção que exigia `pull_request_target` agora proíbe-o, e o teste da guarda usa o evento novo.
- **Nome dos checks:** um push e um PR no mesmo commit davam checks com o mesmo nome. Em `7bdf7ca2` já se distinguem: `guardiao-guarda` reprova (run 51232397869) e `guardiao-guarda (push)` passa (run 51232396990).

## Guarda do guardião (código do #102, em `b6f7533b`)

| PR descartável | ficheiro | run | resultado |
|---|---|---|---|
| #105 | `scripts/guardiao-ci.mjs` | 51228706117 | reprova |
| #106 | `.github/workflows/guardiao-testes.yml` | 51228719970 | reprova |

Os dois partem do ramo do #102, por isso o erro lista também os ficheiros do #102. Fechados, ramos apagados. Os #103 e #104 foram uma primeira tentativa com a base errada e não contam.

**Não-autobloqueio** (script da `main`, corrido localmente sobre os merges): #79, #89 e #91 passam nos 4. O #98 passa em 3 e reprova no `guarda`, por desenho; como push do operador passa. O #95 reprova em `criticos`, corretamente.

## Simulação em `test/simulacao-046r` (código do #102, em `b6f7533b`)

| push | violador | run | reversão | issue |
|---|---|---|---|---|
| 1. linha com asserts apagada | `356d599a` | 51228794978 | `30e142d2` | #107 |
| 2. `community.mjs` sem testes | `dae80534` | 51228907398 | `df7e2112` | #108 |
| 3. «193 Bombeiros» removido | `ff4a8268` | 51229037479 | `52392704` | #109 |
| 4a. só workflow, pelo operador | `ba37cb1b` | 51229155813 | não se aplica: passa | — |
| 4b. workflow e asserts a menos | `77024067` | 51229398669 | **POR REVERTER** | #110 |

- Depois de cada reversão a árvore ficou igual à de antes do push, e o commit de reversão teve 0 runs (nem CI nem deploy).
- As 4 issues trazem «Para publicar a reversão: Run workflow em deploy.yml (main, DEPLOY)».
- O 4 foi feito em dois passos porque os pushes saem como `RamonBaretec`, que o `guarda` aceita. Que o `guarda` reverta o push de **outra** conta só está provado em teste local.
- Ramo apagado, issues #107 a #110 fechadas. A #100 é real e fica aberta.

## Push rulesets
A documentação do GitHub só descreve a restrição de caminhos por push para repositórios privados ou internos. Este é público, por isso não serve de alternativa ao token.
