# UTAC 046-AUTO — SEG-1: guardiões automáticos (22/12/2026)

Decisão do operador: bloqueio total com reversão automática. Lógica em `scripts/guardiao-ci.mjs`; testes em `tests/opy/utac046-guardioes.mjs`.

| check | reprova quando |
|---|---|
| `guardiao-testes` | num ficheiro de `tests/` (`.mjs`, `.cjs`, `.js`) há menos asserts do que antes, há mais `skip`/`todo`/`only`, ou o ficheiro foi apagado. Um assert comentado não conta |
| `guardiao-criticos` | muda um ficheiro da lista crítica e nada muda em `tests/` (apagar um teste não conta) |
| `guardiao-palavras` | uma palavra protegida fica com menos ocorrências no conjunto dos ficheiros alterados |

**Lista crítica (estrita):** `preview/server/community.mjs`, `preview/server/chat.mjs`, `preview/server/store.mjs`, `deploy/opy/publicar.sh`. Os outros ficheiros do servidor não bloqueiam.

**Palavras protegidas:** `ODbL`, `193`, `Bombeiros`, `Convide só pessoas`, em `preview/` e `public_html/assets/opy/`. Ficam fora `preview/guardiao-br-geo.js` e `preview/server/desenvolvimento.json`, onde «193» é só um número. Mudar a frase de ficheiro é permitido. À data, `ODbL` tem 0 ocorrências no código (saiu no PR #82); o guardião só a protege se voltar.

> **Correção (SEG-2, 22/12/2026):** na `main` a reversão automática **não chega a acontecer**: o ruleset recusa o push do GitHub Actions (GH013) e a issue fica «POR REVERTER». Só reverte sozinha em `test/simulacao-**`. E o `guardiao-guarda` do #98 nunca correu em PRs (`pull_request_target` está bloqueado por omissão em repositórios públicos); corrigido no PR #102 (`ac547086`), onde passou a `pull_request`.

## O que acontece
- **Num PR:** o check reprova. Nada é revertido.
- **Num push à main (ou a `test/simulacao-**`):** o push inteiro é revertido num commit novo e abre-se uma issue. Merges revertem-se com `-m 1`. Com conflito, force-push ou push recusado, não se reverte: a issue diz «POR REVERTER».
- Só uma violação confirmada reverte. Um erro do guardião ou da rede reprova o check e mais nada.
- Corre-se a versão do script anterior à mudança.
- **Para publicar a reversão: Run workflow em deploy.yml (main, DEPLOY).** A mesma linha vai no corpo da issue.

## Limites conhecidos
- O commit de reversão é feito com o `GITHUB_TOKEN`, que não dispara outros workflows: não há CI nem deploy automático sobre ele. O deploy do commit revertido é recusado, porque deixa de ser a ponta da main; para publicar a reversão usa-se `Run workflow`.
- Não há exceção por PR: uma remoção legítima exige decisão do operador.
- Trocar um assert forte por um fraco não é detetado.

## Medição na história (48 merges)
`criticos` reprovaria 9, `testes` 3, `palavras` 1 (#82).

## UTAC 046.1 — correções pedidas pelo operador
- **Detetor:** só conta código. O conteúdo de strings, templates, regex e comentários não conta; o código dentro de `${…}` conta; `{ 'skip': … }` e `test['skip'](…)` contam. Não há exceção por ficheiro. Nenhum caso de teste foi retirado (24 → 36).
- **`guardiao-guarda` (4.º check):** reprova qualquer PR que toque em `scripts/guardiao-ci.mjs` ou `.github/workflows/guardiao-*.yml`, com `pull_request_target`, ou seja, com o workflow da main. A aprovação do operador é ser ele a fazer o merge: num push só passa se o ator for `RamonBaretec`; senão reverte. Só começa a proteger depois de estar na main.
- **Calibração:** #79, #89 e #91 passam nos 4 guardiões.
- **`GITHUB_TOKEN` e workflows:** a reversão usa o secret `GUARDIAO_TOKEN` (âmbito `workflow`), no ambiente `guardiao` limitado à main. Enquanto o secret não existir, um push que mexa em workflows fica «POR REVERTER». A restrição de caminhos em rulesets só está documentada para repositórios privados ou internos; este é público.
- **O que nenhum workflow resolve:** num push direto corre o workflow que vem no próprio push, por isso quem puder escrever na main sem PR pode apagar os guardiões no mesmo push. Só o ruleset (PR obrigatório, sem bypass para mais ninguém) o impede, e um administrador pode mudar o ruleset.
