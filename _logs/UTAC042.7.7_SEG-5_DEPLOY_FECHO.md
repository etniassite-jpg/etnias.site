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
