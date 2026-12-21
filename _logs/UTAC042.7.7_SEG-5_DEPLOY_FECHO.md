# UTAC 042.7.7 — SEG-5: deploy e fecho

**Estado: publicado.** Produção em `9ca0627e` desde 2026-12-21 (run [50739252787](https://github.com/etniassite-jpg/etnias.site/actions/runs/50739252787), tentativa 1), com o #49. O código do site é o mesmo do `0f3b2a06`: só mudaram o `deploy.yml`, um teste e os logs.

## 1. Prova da guarda em runs reais

Depois do deploy, o #50 (documentação) avançou a `main` para `0e31dcb6` e o run do próprio 042.7.7 ficou ultrapassado. Foi relançado de duas formas; tinha o mesmo commit que estava no ar, por isso o teste não podia recuar a produção.

| tentativa | o que se relançou | resultado |
|---|---|---|
| 1 | deploy normal da ponta | guarda passa no `ci` e no `deploy`; publicado |
| 2 | só o job `deploy`, **aprovado** | recusado na guarda; segredos e `publicar.sh` não correram |
| 3 | o run inteiro | recusado no `ci` em 8 s; não chegou a pedir aprovação |

Mensagem: «O commit 9ca0627e não é a ponta da main (0e31dcb6); recusado para evitar um rollback.» O `/api/health` ficou em `9ca0627e` do princípio ao fim. O run aparece como falhado na lista: é o resultado esperado da prova.

## 2. Verificação pós-deploy (só leituras)

| verificação | resultado |
|---|---|
| `/api/health` | `9ca0627e` |
| `/`, `/entrar/`, `/privacidade/` | 200 |
| `/conexao/`, `/chat/`, `/mercado/`, `/grupos/` sem sessão | 307 para `/entrar/` |
| `/privacidade/` | a frase dos avisos de chamada está lá |
| `/api/rum`, GET e OPTIONS | 405 |
| `/entrar/` no Chrome | 0 erros na consola, 16 pedidos, todos GET 200 |
| fila do `deploy.yml` | vazia |

**Não medido:** os tempos do `/conexao/` com sessão.

## 3. Como publicar a partir de agora

- Aprovar só o run do commit que é a ponta da `main`. Se a `main` avançou, mesmo que só com documentação, usar *Run workflow*.
- Para voltar atrás de propósito: `revert` na `main`.
- A guarda vale para runs criados a partir do #49.

## 4. Adenda (21/12, depois do fecho)

- **Balanço:** 4 relançamentos, 2 recuos reais (#41 e #43). O #34 **não** foi recuo (correção ao enunciado).
- **Risco residual:** os runs 1 a 39 do `deploy.yml` nasceram antes da guarda e não a têm. Podem ser relançados até 30 dias depois de criados (o último até cerca de 20/01/2027). Não relançar nenhum «para testar».
- **Mitigação escolhida pelo operador (opção A):** rotação dos segredos `DEPLOY_SSH_*` e `TS_OAUTH_*`, no UTAC 042.7.7b. Os workflows passam a usar nomes novos e os antigos são apagados: um run antigo falha antes de chegar à VPS. Os `OPY_VAPID_*` não mudam. Os runs antigos **não** se apagam: os logs são a prova dos relançamentos.
- **Testes intermitentes:** o `unit` do #51 (só documentação) falhou 2 vezes e passou à 3.ª. Não é regressão. Corrigir no 042.6.2:
  - `tests/opy/lgpd.mjs:86` procura a linha de log antes de ela chegar; a conta é apagada na mesma.
  - `tests/opy/privacidade.mjs:129` falha se o relógio cruzar uma fronteira de 30 s entre dois códigos gerados. O servidor está certo.
- **Processo novo:** se a `main` avançar com um deploy pendente, esse run é recusado. Solução: *Run workflow* (`workflow_dispatch`) na `main`, com `confirm=DEPLOY`.
- **A seguir:** 042.7.7b (rotação), 042.7.4b, 042.7.5b, 042.6.2.
