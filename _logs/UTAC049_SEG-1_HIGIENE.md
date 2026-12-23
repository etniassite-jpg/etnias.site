# UTAC 049 · SEG-1 · Ruleset e deploy trancados (23/12/2026)

**Estado:** fechado com a integração deste documento na `main`. Nada mudou no código da aplicação e não houve deploy: produção = `42fc0c67`.

## Decisão do operador

O plano inicial era passar o repositório para uma organização. Foi adiado (D-046-17). O repositório fica onde está, a conta `etniassite-jpg` continua admin, e a proteção faz-se no ruleset e no ambiente de deploy.

## O que mudou

| Onde | Antes | Depois |
|---|---|---|
| Ruleset 29784472: checks obrigatórios | 9 | 10, com `guardiao-assinatura` |
| Ruleset: origem de `lint` e `build` | qualquer app | só GitHub Actions |
| Ruleset: formas de merge | merge, squash, rebase | só merge commit |
| Ruleset: bypass do operador | sempre | só através de PR |
| Ambiente `production`: aprovadores | `RamonBaretec`, `etniassite-jpg` | só `RamonBaretec` |
| Ambiente `production`: bypass de admin | ligado | desligado |

Sem alterações: só a `main` publica, e os 7 segredos do ambiente continuam lá. O ruleset foi relido depois de aplicado e é igual ao proposto.

Há ainda uma cópia privada do código e dos ramos fora desta conta, feita em 23/12/2026 e sincronizada à mão. Não inclui issues, PRs, segredos nem definições.

## Validação (PR #120, fechado sem merge)

| Prova | Resultado |
|---|---|
| Mudança em `.github/workflows/testes.yml` sem assinatura (`84dc431b`) | `BLOCKED`: 9 checks verdes, `guardiao-assinatura` vermelho |
| O mesmo PR com o commit de aprovação assinado pelo operador (`3f4027e8`) | `CLEAN`: 10 checks verdes |
| `etniassite-jpg` não aprova deploys | confirmado pela lista de aprovadores do ambiente |

**Não provado:** não se tentou uma aprovação real de deploy com a `etniassite-jpg`, a reposição do estado anterior não foi ensaiada, e não houve validador adversarial separado.

## Efeitos no dia a dia

- Um PR que altere ou apague ficheiros em `tests/`, ou que mexa em `deploy/`, `.github/workflows/` ou `scripts/guardiao-ci.mjs`, precisa da assinatura do operador. Testes novos não precisam.
- Os PRs abertos #53 e #72 estão neste caso.
- Um PR que mexa nos próprios guardiões reprova no `guardiao-guarda` mesmo assinado; só entra com o bypass do operador.

## Limites aceites

Isto trava descuidos e atalhos; não substitui a separação de contas. Ver D-046-2, D-046-4, D-046-6, D-046-9, D-046-12 e D-046-17 em `DIVIDA.md`.
