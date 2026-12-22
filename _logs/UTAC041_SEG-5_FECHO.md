# UTAC 041 — SEG-5: medição de produção e fecho — 2026-12-22

## 1. Merge

- PR #79: `889fabd0` (correções da ronda 1), branch atualizado com a main (`00af7985`), 5/5 checks verdes nessa junção,
  merge `d5e7472e` sem bypass. A árvore fundida (`e1b0b099`) é a mesma que o validador testou.
- Suíte local (Windows, sem PHP), antes da junção: 491 pass, 7 fail. As 7 falham também em `13d4bb95`, sem as alterações.

## 2. Número de produção

`medir-vps.yml`, run 51194691532, commit `d5e7472e`, 2026-12-22 23:12 UTC, só leitura:

```
RESUMO assimetria friends: pares_assimetricos=1170 pares_sem_conta=0 contas_assimetricas=803 contas_acima_200=0
excesso=0 pedidos_para_ja_amigos=1 duplicados=0 linhas_invalidas=0
```

| medida | valor |
|---|---|
| contas conhecidas / com lista de amigos | 9062 / 1635 |
| pares mútuos | 3301 |
| **pares assimétricos** | **1170** (26% dos 4471 pares) |
| contas com pelo menos um amigo que não as tem | 803 |
| contas acima de 200 / maior lista | 0 / 200 |
| pedidos pendentes / para quem já é amigo | 161 / **1** |

- Consistência: 2 × 3301 + 1170 = 7772 = `amizadesDirecionadas`. Condições do validador cumpridas: listas e contas
  lidas, 0 linhas inválidas, 0 duplicados.
- A contagem diz quantos pares estão pela metade, **não porquê**. O corte antigo de um lado só é a causa conhecida, mas não
  foi provado que explique os 1170. Apurar antes de reparar (D-041-1).
- O pedido para quem já é amigo é o caso que o código antigo transforma em remoção: só fica protegido com o deploy.

## 3. Estado de produção: a correção ainda NÃO está no ar

- Na medição, `/api/health` respondia `0c205aa4` (PR #83), anterior ao merge do #79. Este UTAC não autoriza deploy.
- Este PR de docs avança a main com `[skip actions]`. Se o deploy de `d5e7472e` não tiver sido aprovado antes, o guard
  «Só a ponta da main» recusa-o: publicar com **Run workflow** em `deploy.yml` (main, `DEPLOY`).

## 4. Dívida

- Fechadas: **D-040-1** (aceite idempotente e contagem feita; a reparação passa a D-041-1) e **D-040-2**.
- **D-040-15** continua aberta: causa provável `core.longpaths`; clone limpo pronto em `CODIGO/etnias.site.reclone`. A troca
  espera o fecho do `wt-utac042`, porque aquela pasta é o gitdir de todos os worktrees.
- Novas: D-041-1 a D-041-4.

## 5. Desvios declarados

- `preview/server/community.mjs` foi editado além do achado 6, para completar o achado 3 (SEG-4 §1).
- O baseline tinha mudado: main em `0c205aa4` (PRs #80–#83) em vez de `13d4bb95`.

**UTAC 041: FECHADO**, com a Frente C (reclonar) adiada por decisão do operador e o deploy por fazer.
