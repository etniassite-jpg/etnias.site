# UTAC 038.3 — SEG-5: deploy e fecho — 2026-12-21

**Estado: FECHADO (Fase 1).** Código no ar desde `55d8d5fe` (merge do PR #64; deploy
[50941135600](https://github.com/etniassite-jpg/etnias.site/actions/runs/50941135600), aprovado pelo operador, 2026-12-22T01:10Z).
Logo a seguir entrou o PR #65 (036.3, só `package.json` e `package-lock.json`): a produção mostra `169d5f94`, que inclui o 038.3.

## 1. Provas em produção

| verificação | resultado |
|---|---|
| CI do PR #64 (Linux, Node 22) | lint, build, unit e gate-baseline verdes; unit: 491 testes, 476 passam, 0 falham. `audit` falhava já na `main` |
| backup 037 | `community.sqlite` 23 MB, `integrity_check=ok`, sha256 igual; ponto de volta `20261222-011013` |
| smoke test | 200/200/401 e commit `55d8d5fe` à 1.ª tentativa |
| vigia | `ALINHADO` em `55d8d5fe` |
| sem sessão | `/entrar/` 200, `/` 200, `/feed/` e `/conexao/` 307 para a entrada, `/api/community` 401 |
| `medir-vps` [50942288566](https://github.com/etniassite-jpg/etnias.site/actions/runs/50942288566), 01:16Z, já em `169d5f94` | **`user_version=2`**, `quick_check=ok` |

Linhas na tabela / no JSON: accounts 9049/9049 · posts 8157/8157 · comments 3033/3033 · dms 2352/2352 · chat_groups 38/38.

**Não medido:** a duração da migração na VPS; o feed com sessão; o conteúdo linha a linha em produção (só contagens; a
igualdade de conteúdo foi provada em testes).

## 2. Custos aceites, a monitorar

- Banco: 13 → 23 MB no ensaio. **Em produção: 23 MB no backup de antes → 30,8 MB depois**, mais o `-wal`.
- Reagir a um post: p50 de 0,06 → 0,2–0,4 ms (ensaio local). Num post de 60 comentários, cerca de 1,5 ms.

## 3. Diferenças face ao enunciado

- `user_version`: o enunciado dizia 1. O código nunca o gravou, logo o esperado era 0; o valor anterior em produção não foi
  medido. A migração aceita 0 e 1 e leva a 2.
- O SQL está em `preview/server/migrations/` e não em `deploy/migrations/`: o deploy não envia essa pasta.
- «Leitura dupla»: `readCore` está pronto e testado, mas nenhuma rota o usa ainda.

## 4. Pendências

1. **039.1, unificar payments/shipping: adiada por decisão do operador (R18-1).** Condições, por esta ordem:
   (a) o `publicar.sh` deixa de poder restaurar o `community.sqlite` quando há dados financeiros na janela (restauro separado
   por arquivo, nunca junto com payments/shipping); (b) só depois unificar; (c) manter `synchronous=FULL` nos dados
   financeiros. Baixar essa durabilidade seria decisão de produto.
2. **Fase 2:** rotas a ler por `readCore`; resolver antes as diferenças listadas em `core-tables.mjs`; tabelas para membros
   de grupo, communities, follows, friends, followEvents, pages e market.
3. **Fase 3:** escrita direta nas tabelas, FK e `UNIQUE`, saída do JSON.
4. Se as contagens deixarem de bater, o app avisa no log e lê do JSON, mas **não reconstrói** as tabelas sozinho.
5. O `publicar.sh` não copia `payments.sqlite` nem `shipping.sqlite` antes do deploy; só o backup diário os inclui.

## 5. Checklist

- [x] A: inventário, esquema e fases · [x] B: migração, `user_version` 2, leitura dupla
- [x] C: não unificar, por decisão do operador, declarado acima
- [x] D: testes, validador (aprovado com ressalvas, corrigidas), deploy, health, backup, smoke, vigia, medição
