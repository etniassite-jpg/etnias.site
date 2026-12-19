# UTAC 042.2.2 — SEG-1 Abertura: medição, conflitos com o enunciado, decisões do operador

Data: 2026-12-19, 05:25Z. Executor: Claude Code + Opus 5.5.
Tipo: execução com deploy e configuração do repositório. Frentes A → B → C → deploy → D → E.
Neste segmento não se alterou nada: nenhum ficheiro do repo, nenhuma chamada `gh api` de escrita, nenhum deploy.

## 1. Baseline (reconfirmada)

| Item | Enunciado | Medido | Como |
|---|---|---|---|
| `main` = `origin/main` | `904e20cf` | `904e20cf` (com fetch) | `git fetch; git rev-parse HEAD origin/main` |
| `/api/health` | `8cb5e806` | `{"ok":true,"commit":"8cb5e806"}` | `curl` 05:2xZ |
| `preview.js` servido | `?v=079df35555v1` | `?v=079df35555v1` | `curl /entrar/` |
| Environment `production` | id 31108779405, com revisores | igual: revisores `etniassite-jpg` + `RamonBaretec`, `prevent_self_review=false`, `can_admins_bypass=true` | `gh api .../environments/production` |
| Untracked | `UTAC042.3_SEG-1/4.md` | só esses dois | `git status --short` |
| Disco | — | 46 GB livres | `df -h /c` |
| Docker / PHP locais | — | **nenhum dos dois** (`command not found`) | `docker version`, `php --version` |

## 2. O que já existe no GitHub (a Frente C parte de um estado que não é zero)

**Ruleset `main-protection`** (id 29784472, ativo desde 17/12, alterado pela última vez a 18/12 21:19 -03):
- `pull_request`: 1 aprovação, `dismiss_stale_reviews_on_push=true`, `require_code_owner_review=false`.
- `required_status_checks`: `lint`, `build` e `unit`, com `strict=true`. O `audit` não é obrigatório, o que já cumpre o R18-3.
- `deletion` e `non_fast_forward` (bloqueia force push).
- Bypass: `current_user_can_bypass: "always"` para `RamonBaretec`. A lista `bypass_actors` **não se vê**, porque a conta não é admin. Já era assim no UTAC037 SEG5.

**Environment `production`:** `deployment_branch_policy` com `custom_branch_policies=true` e uma política só,
`{name: main, type: branch}` (id 71367438). **O C.2 já está feito.** Faltam o `prevent_self_review` e o `can_admins_bypass`.

**CODEOWNERS:** não existe (`.github/` tem `dependabot.yml` e `workflows/`).

**`deploy.yml`:** um único job (`deploy-production`), **sem CI antes**. O C.4 tem de ser feito.

## 3. ⚠️ Conflitos com o enunciado (não os resolvo sozinho: GATE 12)

### C-1. A conta do agente não tem permissão para fazer as Frentes C.1 a C.3 na API (bloqueante)
`gh api repos/etniassite-jpg/etnias.site` devolve `permissions.admin=false` para `RamonBaretec`, que só tem `write`.
Só um admin altera rulesets e environments. Os colaboradores são:

| Conta | Papel |
|---|---|
| `etniassite-jpg` | admin (único) |
| `RamonBaretec` | write |
| `rooseveltsa` | write |
| `larissamato` | write |

Não tentei nenhuma escrita: a permissão medida já responde.

### C-2. O Karuan publica com a conta admin, a mesma que aprova os deploys (premissa da blindagem)
Fonte: `gh api repos/.../activity`.
- **As 10 pushes de `fix/dockerfile-docs-realtime`** (03:59Z a 04:38Z de 19/12) foram feitas pela conta `etniassite-jpg`. Os commits têm o autor `Etnias <etnias.site@gmail.com>`.
- **Os pushes diretos do Guardião na `main`** (16/12) também saíram da conta `etniassite-jpg`. Foram antes de o ruleset existir.
- **As aprovações dos deploys de produção** `50445087706` e `50445999888` foram dadas por `etniassite-jpg` (`gh api .../runs/<id>/approvals`).

Consequência: um admin pode editar ou desligar o ruleset, mudar o environment e aprovar os próprios deploys.
Com `can_admins_bypass=true`, também passa por cima das regras do environment. **Enquanto o Karuan usar a conta
admin, nenhuma configuração do GitHub garante que «nada do que ele faça chega à main ou à produção».** O que se
consegue é isto:
- travar acidentes, porque um push direto ou um merge sem CI passam a ser recusados;
- deixar rasto, porque desligar o ruleset é um ato deliberado e fica registado;
- detetar a deriva, com o health honesto (Frente A) e a vigia diária (C.5).

Os deploys por SSH (as duas derivas de 19/12) não passam pelo GitHub e nenhuma frente C os bloqueia. O enunciado
já o diz, mas o critério «nada chega à produção sem passar pelo funil» não se cumpre só com GitHub.

### C-3. Bypass vazio, 1 aprovação e o agente a ser RamonBaretec criam um impasse de aprovação
- O autor de um PR nunca o aprova. Com o bypass vazio, cada PR do `RamonBaretec`, incluindo os commits de logs
  dos UTACs (hoje vão diretos com `[skip actions]`), precisa da aprovação de outra conta com write. As candidatas são
  `etniassite-jpg` (a conta do C-2), `rooseveltsa` e `larissamato`.
- Se o CODEOWNERS tiver um único dono e esse dono for o autor do PR, um PR que toque nos ficheiros de deploy fica
  **sem ninguém que o possa aprovar**.

### C-4. P-1: o desenho do enunciado não corre tal como está escrito
1. **`docker compose up --build` não aceita `--build-arg`.** Há duas maneiras de passar o arg:
   - pelo `build.args` no `compose.yaml`, que não está na lista de autorizados;
   - por `compose build --build-arg … opy` seguido de `up -d`, só no `publicar.sh`.

   Vou usar a segunda, porque fica dentro do que está autorizado. O `up -d` recria o opy e o video-worker
   porque a imagem mudou, que é o mesmo efeito do `up --build` de hoje.
2. **SHA curto ou completo.** O enunciado escreve `$(git rev-parse HEAD)`, que dá 40 caracteres, mas o critério
   é «health = 8cb5e806», que tem 8. Vou usar o `${COMMIT}` que o script já calcula, o curto. Assim o health, o
   arquivo, o `verify-health-robustness` e a vigia C.5 continuam a comparar o mesmo formato. Se preferir os 40,
   é uma linha a trocar.
3. **Resíduo do fallback de transição.** O enunciado manda que, com `GIT_COMMIT` *não definido* (imagem antiga),
   o health caia para o mount. Isso inclui qualquer imagem feita com um Dockerfile sem o ARG, como o do branch
   `fix/dockerfile-docs-realtime`. Se essa imagem correr com o `compose.yaml` de `main`, que tem o mount, o health
   volta a mostrar o arquivo, ou seja, a mentira do ⚠️1, só que num caso mais estreito.
   - O fallback é necessário enquanto o ponto de volta do `publicar.sh` for uma imagem anterior a este UTAC.
   - Depois de mais um deploy com o ARG, o fallback e o mount podem sair. Isso fica para um UTAC futuro.
   - Declaro o resíduo. Não o resolvo, porque o fallback vem pedido.
4. **Sem Docker local.** A prova da imagem nos 3 casos (`--build-arg` / sem arg / Dockerfile antigo) só pode ser
   feita no GitHub Actions. Proponho um branch de teste `utac042.2.2/prova-imagem`, com um workflow que corre por
   `push` nesse branch, sem segredos e sem environment, e que nunca vai para `main`. A lógica do health também se
   prova localmente com o servidor real, um processo por caso, como no `probe-health.sh` do 042.2.1.

### C-5. A P-3 do enunciado não é a P-3 que o validador deixou
- **O enunciado (Frente B) pede 3 confirmações:**
  - o build-arg é passado;
  - a escrita do COMMIT_NO_AR vem depois do up;
  - os 3 códigos aparecem no log.
- **A P-3 do `UTAC042.2_SEG-5_FECHO.md` §4 tem 4 itens concretos:**
  - (a) `[ -e ]` passa a `[ -f ]`;
  - (b) a falha parcial do up;
  - (c) o teste de fumaça confere `health.commit == COMMIT`;
  - (d) um teste de regressão versionado.

Se fizer só as confirmações, a 4.ª ronda pode voltar a levantar a ressalva em (a) e (c). Com a P-1, o (b)
deixa de ter efeito, porque o health passa a ler a imagem.

### C-6. C.4 com `needs: ci`: o `testes.yml` não está autorizado
- **Opção recomendada:** pôr um job `ci` no `deploy.yml`, que é o ficheiro autorizado, com os mesmos passos de
  lint, build e unit do `testes.yml`, e o `deploy` com `needs: ci`. O custo é duplicar o código. Deixo um
  comentário a apontar para o `testes.yml`.
- **Alternativa descartada:** chamar o `testes.yml` por `workflow_call`. Obrigaria a editá-lo. Além disso, o
  `audit`, que está vermelho, entraria no `ci` e travaria todos os deploys. E os nomes dos checks dentro de um
  workflow chamado passam a `ci / unit`, que não é o contexto `unit` que o ruleset exige.

### C-7. Teste do C.2 a partir de um branch que não seja `main`
O enunciado manda disparar a partir do branch do Karuan. O `deploy.yml` desse branch é igual ao de `main`, mas o
`publicar.sh` dele não faz o backup 037.
- **O problema:** se o gate falhasse e alguém aprovasse, publicaria sem rede.
- **O que proponho:** disparar a partir do branch de teste, que é cópia de `main`. Prova a mesma política,
  porque qualquer branch diferente de `main` é recusado, e não corre o código dele.

## 4. Decisões do operador (R18), 1.ª ronda (05:3xZ)

| # | Pergunta | Decisão |
|---|---|---|
| R18-1 (P-2) | O `verify-health-robustness.yml` fica? | **Fica** em `main` como verificação manual |
| R18-2 (P-4) | Bypass | **Bypass só do RamonBaretec**: só esta conta faz push direto, mais nenhuma |
| R18-3 (P-4) | O `audit` é obrigatório? | **Não** (adotado: estado de §2), fica pendente para o 036.3 |
| R18-4 (C.5) | A vigia diária entra? | **Entra agora** |
| R18-5 (C.3) | CODEOWNERS | **NÃO se cria neste UTAC.** Nas palavras do operador: «o gate é CI verde + gates de regressão, não aprovação humana». O Karuan (`etniassite-jpg`) tem de poder abrir um PR e fazer o merge sozinho quando o CI passa, sem aprovação do Ramon. Pôr aprovação humana em ficheiros críticos é uma decisão à parte |
| C-1 | Quem aplica o ruleset/environment? | «Dar admin ao RamonBaretec» → ver **C-8** (não é possível) |
| C-5 | Âmbito da P-3 | **(a) + (c) do validador** entram. O (b) deixa de ter efeito com a P-1, e o (d) fica pendente |
| C-7 | Prova da imagem e teste do C.2 | **Branch de teste `utac042.2.2/prova-imagem`** no Actions, em vez do branch do Karuan |

### Conflitos novos que as respostas abriram (2.ª ronda de perguntas)

- **C-8. Não dá para pôr o RamonBaretec como admin.**
  - O dono do repo é uma **conta pessoal**: `gh api users/etniassite-jpg` devolve `"type":"User"`, e `orgs/etniassite-jpg` dá 404.
  - A documentação do GitHub diz: «A repository owned by a personal account has two permission levels: the repository owner and collaborators». E sobre o parâmetro `permission` do endpoint de colaboradores: «Only valid on organization-owned repositories».
  - Só o dono altera o ruleset e o environment. A única outra saída é transferir o repo para uma organização, o que não cabe neste UTAC.
- **C-9. «Bypass só do RamonBaretec».**
  - A REST de rulesets aceita `actor_type: User`. A página de interface só lista papéis, equipas e apps, e não diz se um utilizador individual funciona num repo pessoal.
  - Hoje há um bypass que cobre o RamonBaretec, mas não se sabe quem mais cobre: se for o papel `write`, cobre também o `rooseveltsa` e a `larissamato`. Só o dono consegue ler os `bypass_actors`.
- **C-10. «O Karuan faz o merge sozinho» não bate com o ruleset de hoje.**
  - O ruleset exige 1 aprovação, e o enunciado também a pedia.
  - Para que o Karuan faça o merge com o CI verde e sem aprovação, `required_approving_review_count` tem de passar a **0**, mantendo o PR, os checks obrigatórios, o bloqueio de force push e o de deleção.
- **C-11. Os gates citados não existem.**
  - Não há `gate-performance`, `gate-e2e` nem `gate-baseline` em nenhum workflow, job ou branch remoto (`git grep` em todos os refs de `origin`, mais `utac042/`). Também nunca correram como check em `main`.
  - Os únicos checks são `lint`, `build`, `unit` e `audit`. O E2E com Playwright foi adiado no UTAC 036 (R18-e, comentário no `testes.yml`).
  - Um check obrigatório que nunca reporta trava todos os PRs.
- **C-12. `prevent_self_review` no environment.**
  - Se se ligar, um merge do Karuan, que é um push da conta `etniassite-jpg`, só sobe com a aprovação do `RamonBaretec`. Isso é aprovação humana do Ramon no deploy, o que contraria o R18-5.

## 4b. Decisões do operador, 2.ª ronda (05:4xZ)

| # | Pergunta | Decisão |
|---|---|---|
| C-8 | Quem aplica o C.1 | **O operador, como `etniassite-jpg`.** Eu preparo o JSON e um script com GET antes, PUT e GET depois; ele corre-o com a sessão do dono |
| C-10 | Aprovações | **0.** Ficam obrigatórios o PR, os checks e o strict, e o force push e a deleção continuam bloqueados |
| C-11 | Gates | **Criar já o `gate-baseline`** (detalhe abaixo). O `gate-e2e` e o `gate-performance` ficam como pendências declaradas e só entram no ruleset quando existirem |
| C-12 | `prevent_self_review` | **Não ligar.** O revisor do environment fica como travão extra: o clique de aprovação continua a existir, mas não é um gate (ver a limitação abaixo) |
| C-9 | Bypass | O operador pediu `[RamonBaretec] + GitHub App etnias-automerge`. A app **não existe** (`gh api apps/etnias-automerge` → 404), por isso **não entra**: fica como pendência e entra no bypass quando for criada, com o id real. O RamonBaretec entra como `actor_type: User` (id 353929779). Se a API recusar o `User` num repo pessoal, paro e pergunto |

**O `gate-baseline` tal como o operador o definiu.** Corre num PR, em cerca de 10 s, sem browser e sem servidor, e
valida **o código do checkout** (git), não a produção:

| Verificação | Limite | Hoje na `main` (medido) |
|---|---|---|
| Tamanho do blob `preview/preview.js` | ≤ 400 000 B | 385 521 B (0 CR) |
| Tamanho do blob `preview/preview.css` | ≤ 530 000 B | 524 363 B (0 CR) |
| `preview.js` contém `Ver a abertura` | ≥ 1 | 1 |
| `preview.js` contém `vid.autoplay=true` | = 0 | 0 |
| `public_html/assets/opy/**/*.png.webp` | ≥ 47 | 47 |
| `public_html/assets/opy/opening-etnias*.mp4` | ≥ 2 | 2 |

Fonte: `git cat-file -s`, `git show | grep -o | wc -l` e `git ls-tree -r`, todos sobre `origin/main` = `904e20cf`.

Porque é que o gate olha para o git e não para a produção: se a produção estiver em deriva, um gate de produção
falharia em todos os PRs, incluindo o PR que a corrige. O gate valida o código; a vigia C.5 valida a produção.

**Ruleset final:**
- `required_approving_review_count: 0`;
- checks obrigatórios `lint`, `build`, `unit` e `gate-baseline`, com `strict`;
- force push e deleção bloqueados;
- bypass só do `RamonBaretec`.

**Modelo de segurança do operador** (palavras dele, a declarar no fecho):
1. CI no merge do PR;
2. CI no deploy (`needs: ci`);
3. o environment só aceita `main`;
4. backup 037 antes de cada deploy.

**Limitação declarada:**
- O clique de aprovação do deploy continua a existir e funciona como travão, não como gate.
- Ligar `prevent_self_review` no futuro é uma decisão à parte e pode fazer-se sem quebrar nada.

**Execução:** o `deploy.yml` passa a correr `lint`, `build`, `unit` **e** o `gate-baseline` antes do deploy.
- O `gate-baseline.yml` é chamado por `workflow_call`, sem duplicar a lógica.
- O `lint`, o `build` e o `unit` ficam duplicados num job `ci`, porque o `testes.yml` não está autorizado (C-6).

## 5. Veredito do SEG-1

**1.ª leitura: AJUSTAR.** Com a conta `RamonBaretec`, a Frente C.1/C.3 não se aplica pela API (C-1). A premissa
«nada do que o Karuan faça chega à main» depende de quem controla a conta admin (C-2).

**Depois das duas rondas (§4 e §4b): SEGUIR**, com estas alterações ao enunciado:
- não se cria CODEOWNERS;
- 0 aprovações;
- o `gate-baseline` é novo;
- o C.1 é aplicado pelo dono;
- a app `etnias-automerge` fica pendente.

O C-2 fica declarado: enquanto o Karuan usar a conta dona, o funil trava acidentes e deixa rasto, mas não trava
a conta admin. O operador aceitou este modelo (§4b).
