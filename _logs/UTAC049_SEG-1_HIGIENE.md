# UTAC 049 · SEG-1 · Ruleset e deploy trancados (23/12/2026)

**Estado:** fechado com desvio de objetivo corrigido (23/12/2026). Nada mudou no código da aplicação pelo 049; produção = `fb6ae199` (main depois do UTAC 048, só diagnóstico).

## Decisão do operador

O plano inicial era passar o repositório para uma organização. Foi adiado (D-046-17). O repositório fica onde está, a conta `etniassite-jpg` continua admin, e a proteção faz-se no ruleset e no ambiente de deploy.

## O que mudou

| Onde | Antes | Depois |
|---|---|---|
| Ruleset 29784472: checks obrigatórios | 9 | 10, com `guardiao-assinatura` |
| Ruleset: origem de `lint` e `build` | qualquer app | só GitHub Actions |
| Ruleset: formas de merge | merge, squash, rebase | só merge commit |
| Ruleset: bypass do operador | sempre | só através de PR |
| Ambiente `production`: aprovadores | `RamonBaretec`, `etniassite-jpg` | `RamonBaretec` + `etniassite-jpg` (só `RamonBaretec` entre 10:16Z e a correção; ver «Desvio») |
| Ambiente `production`: bypass de admin | ligado | desligado |

Sem alterações: só a `main` publica, e os 7 segredos do ambiente continuam lá. O ruleset foi relido depois de aplicado e é igual ao proposto.

Há ainda uma cópia privada do código e dos ramos fora desta conta, feita em 23/12/2026 e sincronizada à mão. Não inclui issues, PRs, segredos nem definições.

## Desvio de objetivo e correção (23/12/2026)

Às 10:16Z deste dia, ainda neste UTAC, `etniassite-jpg` foi retirada dos aprovadores do ambiente
`production`, para impedir que a conta usada pela IA aprovasse um deploy. O UTAC 048 (diagnóstico,
integrado em `fb6ae199`) mostrou que a medida não atingia esse objetivo: **travava o humano, não a
IA**. `etniassite-jpg` é a conta dona do repositório (admin) e a lista de aprovadores é o gate
humano do deploy; tirar o dono da lista não restringe a IA e bloqueia quem aprova.

A conta foi reposta. Estado final de `production`, medido depois da correção:

| Item | Estado final |
|---|---|
| Aprovadores | `RamonBaretec` (353929779) + `etniassite-jpg` (245704256) |
| `prevent_self_review` | `false` |
| Bypass de admin (`can_admins_bypass`) | desligado |
| Ramos permitidos | só `main` (única branch policy) |
| Segredos do ambiente | 7, sem alteração |

**Lições:**
- Gate de deploy = humano; guardião de assinatura = IA. Nunca misturar.
- Restringir a IA não é o mesmo que restringir o dono do repositório.

## Validação (PR #120, fechado sem merge)

| Prova | Resultado |
|---|---|
| Mudança em `.github/workflows/testes.yml` sem assinatura (`84dc431b`) | `BLOCKED`: 9 checks verdes, `guardiao-assinatura` vermelho |
| O mesmo PR com o commit de aprovação assinado pelo operador (`3f4027e8`) | `CLEAN`: 10 checks verdes |
| ~~`etniassite-jpg` não aprova deploys~~ | **refutado em 23/12/2026**: a conta foi reposta nos aprovadores; ver «Desvio» |

**Não provado:** não se tentou uma aprovação real de deploy com a `etniassite-jpg`, a reposição do estado anterior não foi ensaiada, e não houve validador adversarial separado no 049.
A aprovação de deploy com dois aprovadores é um gate humano por decisão do operador, não uma barreira técnica contra a conta dona do repositório; o controlo dirigido à IA é o `guardiao-assinatura`.

## Efeitos no dia a dia

- Um PR que altere ou apague ficheiros em `tests/`, ou que mexa em `deploy/`, `.github/workflows/` ou `scripts/guardiao-ci.mjs`, precisa da assinatura do operador. Testes novos não precisam.
- Os PRs abertos #53 e #72 estão neste caso.
- Um PR que mexa nos próprios guardiões reprova no `guardiao-guarda` mesmo assinado; só entra com o bypass do operador.

## Limites aceites

Isto trava descuidos e atalhos; não substitui a separação de contas. Ver D-046-2, D-046-4, D-046-6, D-046-9, D-046-12 e D-046-17 em `DIVIDA.md`.
