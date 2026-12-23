# UTAC 046-AUTO — SEG-5: Frente K, assinatura do operador (23/12/2026)

**Estado: implementada no PR #114, por integrar e por ativar.** O merge é do operador. O check não é obrigatório.

## O que faz
`guardiao-assinatura` reprova qualquer commit novo que mexa em `tests/**` (alterado ou apagado), `.github/workflows/**`, `scripts/guardiao-ci.mjs` ou `deploy/**`, a menos que:
1. esteja assinado pela chave fixada em `deploy/allowed-signers`; ou
2. seja antepassado de um commit de aprovação assinado por ela: `git commit -S --allow-empty -m "Aprovo a mudança" -m "Aprovo: $(git rev-parse HEAD)"`.

- A chave e a lógica leem-se da base, nunca do PR.
- Um teste novo, ficheiro normal em `tests/opy/*.mjs`, não pede assinatura.
- Um merge é isento só se for igual ao automático, refeito sem renomeações nem `.gitattributes`.
- Assinaturas e aprovações valem 30 dias (decisão de implementação, a confirmar pelo operador).
- Nunca reverte: reprova e avisa.

## Commits do #114
`394ef3d0` implementação · `26d9b4ae` correções da ronda 1 · `d78f17ce` correção da ronda 2

## Provas
- 33/33 testes da assinatura; os 52 dos outros guardiões passaram na versão inicial e correm no `unit` do CI.
- Mutações: 19 de 19 apanhadas. Duas escaparam na primeira série (commit raiz, pastas trocadas por symlink) e levaram a testes novos.
- 24 dos últimos 25 merges da `main` são iguais ao automático. O outro, `b855f266`, foi feito dentro de um ramo.
- No #114, `guardiao-assinatura` e `guardiao-guarda` reprovam. É o arranque: a base ainda não tem a chave nem a regra, e mexer nos guardiões reprova sempre.

## Validador adversarial (subagente separado, só de leitura)
| ronda | commit | veredicto | principal |
|---|---|---|---|
| 1 | `394ef3d0` | **REPROVADO** | alta: uma renomeação, com a base do merge escolhida, levava uma edição sem assinatura a um caminho privilegiado |
| 2 | `26d9b4ae` | **APROVADO COM RESSALVAS** | média: só se verificava a ponta do PR, não o merge de teste |

- As duas foram corrigidas, cada uma com o ataque como teste. A correção da ronda 2 (`d78f17ce`) não voltou ao validador.
- Baixas corrigidas: push que recua o histórico, data no futuro, quebra de linha no nome de um ficheiro.
- Na ronda 2, 213 merges gerados ao acaso, com várias bases, não alteraram `deploy/`. É evidência, não prova.

## Condições antes de tornar obrigatório
1. Chave de reserva fixada e testada (D-046-6).
2. O check não correr a partir do próprio PR (D-046-12).
3. Retirar `squash` e `rebase` do ruleset (D-046-13).

## A saber
- Fazer merge commit do #114, nunca squash.
- Depois do #114 na `main`, os PRs que mexam em `deploy/` ou em workflows ficam vermelhos até terem a aprovação.
- Nenhum deploy, ruleset ou conta foi alterado.
