# UTAC 038.1c — SEG-5: deploy e fecho — 2026-12-21

**Estado: 038.1 FECHADO FORMALMENTE.** Produção em `0f01897e`, run `50857237826`, tentativa 2. Aprovação do Ramon no environment `production`, dada na sessão e registada pelo agente em nome dele.

## 1. O que foi publicado

O run levou o #56 (este UTAC) e também o #54 (dispensar avisos) e o #55 (retirar o bloqueador de tela e a marca d'água do Guardião), que já estavam na `main`. O Ramon aprovou a inclusão do #55 como decisão de produto. Este UTAC não editou o Guardião.

## 2. Fila do deploy

| run | commit | o que aconteceu |
|---|---|---|
| `50846625682` (#54) | `04be29d7` | esperava aprovação e bloqueava a fila; cancelado com autorização do Ramon |
| `50848274932` (#55) | `f89e2107` | relançado pela conta `etniassite-jpg` às 17:55 UTC, o que cancelou o run do #56; recusado pela guarda do 042.7.7 |
| `50857237826` (#56) | `0f01897e` | relançado; CI verde; ponta da `main` confirmada antes de aprovar; publicado às 19:12 UTC |

## 3. Verificação pós-deploy

| verificação | resultado |
|---|---|
| `/api/health` | `{"ok":true,"commit":"0f01897e"}` |
| backup 037 (antes da troca) | `community.sqlite` 22M, `integrity_check=ok`, sha256 igual; ponto de volta `20261221-191115`. O restauro não foi ensaiado |
| smoke test na VPS | 200/200/401/`0f01897e` à primeira tentativa |
| vigia C.5 | `VEREDITO=ALINHADO`, exit 0 |
| `/`, `/entrar/`, `/privacidade/`, `/termos/` | 200 |
| `/conexao/`, `/chat/`, `/mercado/`, `/grupos/`, `/guardiao/` sem sessão | 307 para `/entrar/` |
| `/entrar/` no Chrome | 0 erros e 0 avisos na consola, 16 pedidos, nenhum falhado |

## 4. Pesos

**`/entrar/`: sem regressão.** Corpos comprimidos, medidos no Chrome em produção:

| conjunto | peso |
|---|---|
| todos os 16 pedidos | 121,3 KiB |
| sem os 2 ícones da app (28 211 B) | 93,8 KiB |
| sem os ícones e sem o `rum.js` (13 pedidos) | 89,8 KiB |

O 042.1 mediu 96,7 KiB em 13 pedidos, em ambiente local; a correspondência com a última linha é por número de pedidos, não uma repetição do mesmo ensaio. Entre `9ca0627e` e `0f01897e` só mudam `entrar.css` (−154 B) e `entrar.js` (−1 B), em zstd local.

**Feed (538,1 KiB): NÃO MEDIDO em produção.** Exige uma conta com sessão e não há conta sintética em produção. Medida indireta, em zstd local, entre os dois commits: `preview.js` +586 B, `preview.css` −201 B, `panels.js` +581 B, ou seja +966 B, vindos do #54 e do #55. O #56 não mexe em ficheiros do cliente.

## 5. Não verificado

- A correção do `joinedAfter` em produção com contas reais: está provada por testes e pelo validador, não por uso no ar.
- A suíte completa no Windows em `e9d24f4c`: correu no CI (Linux), verde.

## 6. Pendências declaradas

- C7: R8, R12 e R14 (Guardião), R10 (039.1), R9 (decisão de produto).
- Cortes sem log do SEG-1, a começar por `friends`: 039.2.
- `audit` vermelho: 036.3.
- `scripts/export-opy-preview.php:60` emite dois avisos de `copy()` com nome vazio. É anterior a este UTAC (já aparecia no deploy de `9ca0627e`) e não impede o export.
