# UTAC 046-AUTO — SEG-3: validador adversarial (22/12/2026)

Subagente separado, só de leitura, instruído a refutar.

| objeto | veredicto |
|---|---|
| #101 | APROVADO |
| #102 (`b6f7533b`) | APROVADO COM RESSALVAS |
| documentos | APROVADO COM RESSALVAS |
| script do ruleset (lido, não corrido) | APROVADO COM RESSALVAS |

## O que resistiu
- Comparação com a árvore sintática nos 134 ficheiros de `tests/`: 4613 asserts contra 4613, sem diferenças.
- Os 24 casos do #92 estão idênticos em todas as versões.
- #79, #89 e #91 passam nos 4 guardiões; #98 só reprova no `guarda`; #95 só em `criticos`.
- Runs, hashes, issues e PRs do SEG-2 conferem. As 3 reversões voltam à árvore de partida e têm 0 runs.
- `guardiao-guarda.yml`: sem injeção nem escalada de permissões.

## Ressalvas

| | gravidade | estado |
|---|---|---|
| Push e PR no mesmo commit davam checks com o mesmo nome | alta | **corrigida** no #102 |
| Alcance do `guarda` descrito por defeito; outros workflows de CI fora dele | média | declarada em D-046-10 |
| Texto imprudente para um repositório público | média | **corrigida** nos documentos |
| Condição de um `skip` existente alterada não é detetada | média | declarada em D-046-3 |
| Script do ruleset: «antes» podia ser substituído; confirmação final incompleta | baixa | **corrigida** |
| Faltavam casos para `chat.mjs`, `store.mjs` e ramo novo | baixa | **corrigida**: 3 mutantes novos mortos |
| `criticos` aceita qualquer ficheiro em `tests/` | baixa | é a regra escrita |
| PRs antigos do dependabot (#72, #73) precisam de atualizar o ramo quando os checks forem obrigatórios | baixa | nota no SEG-4 |

## Não verificado
- Comportamento real do PUT do ruleset, e do GitHub com dois checks do mesmo nome.
- `testes` e `palavras` a reprovar num PR real: só se viu vermelho em push.
- Reversão pelo `guarda` de um push de outra conta: só há teste local.
