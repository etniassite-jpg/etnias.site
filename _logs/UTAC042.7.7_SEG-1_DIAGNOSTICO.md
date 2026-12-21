# UTAC 042.7.7 — SEG-1: porque é que a produção recuava

- **Data:** 2026-12-21. **Base:** `origin/main` = `360f174b`. **Produção:** `0f3b2a06`.
- **Fontes:** `deploy.yml`, API do GitHub (runs, tentativas, jobs, aprovações, environment, ruleset) e a [documentação do re-run](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/re-run-workflows-and-jobs).

## 1. Mecanismo

1. Um run antigo do `deploy.yml` é relançado (*Re-run*). Não é `workflow_dispatch`: o evento continua a ser `push` e só o número da tentativa sobe.
2. O re-run usa sempre o `GITHUB_SHA` original. O `actions/checkout` não tem `ref`, logo traz esse commit, e o `publicar.sh` publica o `HEAD`.
3. O run é aprovado no environment `production` (revisores: `etniassite-jpg` e `RamonBaretec`; um basta, e pode aprovar o próprio run).
4. A regra de branch do environment não o impede: o run antigo também é da `main`. A `concurrency` só põe os runs em fila, não compara commits.

## 2. Os 4 relançamentos da conta `etniassite-jpg` (UTC, 21/12)

| run | PR / commit | tentativa | início → fim | lançou | resultado |
|---|---|---|---|---|---|
| [50701464758](https://github.com/etniassite-jpg/etnias.site/actions/runs/50701464758) | #41 `97c1c8d4` | 2 | 00:43:21 → 00:45:48 | `etniassite-jpg` | cancelado |
| [50701464758](https://github.com/etniassite-jpg/etnias.site/actions/runs/50701464758) | #41 `97c1c8d4` | 3 | 00:49:05 → 00:54:31 | `etniassite-jpg` | aprovado por `etniassite-jpg`; **recuou** de `a8860b43` |
| [50705912986](https://github.com/etniassite-jpg/etnias.site/actions/runs/50705912986) | #43 `2cfb7ba8` | 2 | 02:19:41 → 02:23:44 | `etniassite-jpg` | cancelado |
| [50705912986](https://github.com/etniassite-jpg/etnias.site/actions/runs/50705912986) | #43 `2cfb7ba8` | 3 | 03:13:30 → 03:26:57 | `etniassite-jpg` | aprovado por `etniassite-jpg`; **recuou** de `e779a52a` |

A API não diz se o relançamento foi feito pelo site ou pela API: **não medido**.

Houve um quinto, do `RamonBaretec`, para repor a produção (run 50714256691, `e779a52a`, 04:06). Com a guarda seria recusado, porque a ponta já era `221f0460` (documentação): a reposição passa a fazer-se com *Run workflow*.

**Correção ao enunciado:** o #34 (`f842df8c`, run 50642105314) não foi um recuo. Teve uma só tentativa, publicada às 19:07:07 de 20/12, e o `1f0de48c`, que vem depois dele, saiu às 19:11:43. São 4 relançamentos e **2** recuos.

## 3. Opções

| | opção | decisão |
|---|---|---|
| A | comparar o `HEAD` do run com a ponta da `main` | **escolhida** |
| B | condição com `github.event.workflow_run` | não se aplica: o evento é `push` |
| C | regra de branch no environment | já existe (`main`) e não chega |
| D | `if: github.ref == 'refs/heads/main'` | verdadeiro também num run antigo |

**Ajustes à opção A:**

- A ponta lê-se com `git ls-remote`, e não com `git rev-parse origin/main`: o checkout do run só traz o commit dele, e o `origin/main` local não serve de referência.
- A guarda fica **depois** do checkout (precisa do repositório), mas antes de qualquer segredo.
- Está em dois sítios: no início do `ci`, para um run ultrapassado falhar logo e não ficar à espera de aprovação a segurar a fila; e no `deploy`, depois da aprovação, que é a que decide. Relançar só o job `deploy` salta o `ci`, mas não esta.
- Se não conseguir ler a `main`, recusa.

**Alcance:** um run usa a versão do workflow do seu próprio commit. A guarda vale, portanto, para os runs criados a partir deste merge.

## 4. Consequência para quem publica

Se a `main` avançar, mesmo que só com documentação (`[skip actions]`), um run anterior deixa de poder publicar. Publica-se com o run do commit novo ou com *Run workflow*. Para voltar atrás de propósito: `revert` na `main`.

## 5. R18

1. Mecanismo: *re-run* de um run de `push`, mais aprovação pela mesma conta. 2. Opção A, com os ajustes acima. 3. Usa o commit do run. 4. Recusa tudo o que não seja a ponta da `main`. 5. Ver SEG-4. 6 e 7. Sim, como autorizado. 8. Título neutro.
