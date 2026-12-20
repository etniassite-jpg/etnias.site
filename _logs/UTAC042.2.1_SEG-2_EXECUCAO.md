# UTAC 042.2.1 — SEG-2 Execução (Frentes A, B, C)

Commits, todos `[skip actions]`, pushados de `b6474bb7` para `8cb5e806` (o push não dispara o pipeline):

| commit | frente | ficheiro |
|---|---|---|
| `ad30601b` | A | `deploy/opy/compose.yaml` (+4/−1) |
| `c673d9dc` | B | `deploy/opy/publicar.sh` (+29/−6) |
| `8cb5e806` | C (D-2) | `.github/workflows/verify-health-robustness.yml` (novo, temporário) |

## A. `compose.yaml`: env com default + mount `:ro` (decisão D-1)

```yaml
      COMMIT_NO_AR: ${COMMIT_NO_AR:-/srv/casa-opy/COMMIT_NO_AR}
    volumes:
      - opy-data:/data
      - /srv/casa-opy/COMMIT_NO_AR:/srv/casa-opy/COMMIT_NO_AR:ro
```

**Prova:** `docker compose config` v5.8.1, binário oficial com o sha256 conferido contra o `.sha256`
da release, `.env` falso, sem daemon:

| caso | env `COMMIT_NO_AR` no `opy` | mount do arquivo |
|---|---|---|
| novo, sem `COMMIT_NO_AR`, com o overlay da VPS (é o `up -d` externo) | `/srv/casa-opy/COMMIT_NO_AR` | **presente**, `ro`. O overlay `compose.vps-caddy.yaml` redefine `volumes`, mas o merge é por destino e o mount sobrevive |
| novo, `COMMIT_NO_AR=abc1234` (o `publicar.sh`) | `abc1234` | presente |
| novo, só com o `compose.yaml` | o caminho | presente |
| **controlo negativo**: `compose.yaml` de `b6474bb7` | `''` | **ausente** |

O publicar.sh continua a gravar `/srv/casa-opy/COMMIT_NO_AR`. Mudou só a ordem (ver B), e a linha
passou do `:79` para o `:85`.

## B. `publicar.sh`: 8.2 + 8.3 + ordem da escrita

- **8.2.**
  - Os três checks (`/api/health` 200, `/entrar/` 200, `/api/community` 401) correm **em paralelo** em
    cada tentativa, por isso a tentativa não fica mais lenta.
  - O log traz `i:health/entrar/community` de todas as tentativas.
  - Se falhar, a mensagem diz o que caiu na última: por exemplo `/api/community=200`, ou
    `/api/health=000 …`.
  - `000` = sem status HTTP (timeout de 8 s, conexão recusada ou erro TLS).
- **8.3.**
  - O passo 2 guarda `COMMIT_NO_AR` em `deploys/<stamp>/`.
  - O rollback reescreve-o *no mesmo arquivo*. É esse inode que está montado; um `cat >` não troca o
    inode.
  - O rollback passa também o valor por env, porque o `compose.yaml` restaurado pode ser o de antes do
    mount, como acontece no primeiro deploy deste UTAC.
  - Sem cópia, o arquivo fica **vazio** (health `null`). Nunca fica com o commit que falhou.
- **Ordem (achado §3.1 do SEG-1).**
  - Antes do `up`: `[ -e …/COMMIT_NO_AR ] || : > …/COMMIT_NO_AR`, para o docker não criar uma pasta no
    lugar.
  - O commit novo só é escrito **depois** de o `up -d --build` dar certo.

**Prova: arnês local** (`utac042/tools/u04221/harness/`).
- Montagem do arnês:
  - corre o `publicar.sh` inteiro, com `ssh` trocado por `bash -c` e o `APP` numa pasta temporária;
  - `docker` e `rsync` são stubs que registam a env;
  - o site local devolve os códigos pedidos;
  - um `sed` que não case aborta o arnês.
- O `publicar.sh` do commit `b6474bb7` é o **controlo**.

| cenário | novo (`c673d9dc`) | controlo (`b6474bb7`) |
|---|---|---|
| tudo ok | rc 0. Log `1:200/200/401`. Arquivo = commit novo. Ponto de volta guarda o anterior | — |
| `/api/community`=200 | rc 1. 24 tentativas no log. Mensagem `(na última tentativa: /api/community=200)`. Arquivo **reposto** para o anterior. `up` do rollback com `COMMIT_NO_AR=<anterior>` | mensagem sem códigos. Arquivo fica com o **commit que falhou**. `up` do rollback sem env |
| conexão recusada | rc 1. `000/000/000` × 24. O `set -e` **não** aborta antes do rollback. Arquivo reposto | idem ao controlo acima |
| sem arquivo anterior | rc 1. Ponto de volta `<sem cópia>`. Arquivo **vazio**. `up` com `COMMIT_NO_AR=` | — |
| build falha no passo 4 | rc 1. Arquivo **continua** com o anterior | arquivo passa ao **commit novo**, que não subiu |
| tempo de uma tentativa com os 3 pendurados | **9 s** (em paralelo) | mutação sequencial: **24 s** |

Também verificados:
- `bash -n` no blob;
- `node --test tests/opy/publicar-rollback-sqlite.mjs`: **7/7 pass**, porque as guardas do 037
  continuam intactas.

**Sem teste de regressão versionado para 8.2/8.3.** A prova é o arnês, e acrescentar um teste ao
`tests/opy` ficou fora do escopo autorizado. Fica como pendência.

## C. Deploy pelo pipeline + prova de robustez

### C.1 Estado antes do deploy: 2.ª deriva

- **04:22:36Z.** `/entrar/` com `preview.js?v=079df35555v1`, o de `main`. Health `null`.
- **04:47Z.** Produção a servir de novo o branch `fix/dockerfile-docs-realtime`:
  - `preview.js?v=27e9e8291e`: 404 935 B, 4 300 CR, `Ver a abertura` = 0, `vid.autoplay=true` = 1;
  - `preview.css`: 538 623 B = blob do branch (533 091) + 5 532 CR.
  - Health `null`.
  - Cópias em `utac042/out/u04221/prod-preview.{js,css}` e em `prod-entrar.html`.
- **Origem.** Publicação por fora do pipeline, a mesma classe da 1.ª deriva (03:38–03:43Z). Fora do
  escopo; é a pendência de processo (opção a).

### C.2 Deploy `50445087706` (`workflow_dispatch`, `confirm=DEPLOY`, `main` = `8cb5e806`)

- Disparado às 04:46:13Z e à espera da aprovação do ambiente `production` até 04:54:45Z (início do job). **Aprovado
  pelo operador**; o executor não aprova. Terminou **success** às 04:55:31Z (fim do job, `gh api …/jobs`).
- Log do run em `utac042/out/u04221/run50445087706.log`:
  - `ponto de volta: 20261219-045509`;
  - **backup 037:** `community.sqlite guardado: 22M, integrity_check=ok, sha256 igual`;
  - `casa-opy-opy-1 Recreate → Started`. O contentor arrancou com o mount novo, o que prova
    `read_only: true` + bind de um ficheiro na VPS;
  - **8.2 em produção:** `códigos por tentativa (health/entrar/community, esperado 200/200/401): 1:200/200/401`;
  - `Pronto: 8cb5e806 no ar.`
- Sonda própria (`utac042/out/u04221/deploy-sonda.log`, ~12 s). As horas da sonda são do **relógio local**, que vai
  **~5–6 s adiantado** em relação ao `Date` do servidor (05:09:16 local = 05:09:11 servidor). Achado ⚠️2 da 3.ª ronda.
  As horas dos runs são as do runner:
  - até 04:55:26Z: `commit:null` + `preview.js?v=27e9e8291e`, o branch;
  - **04:55:39Z:** `{"ok":true,"commit":"8cb5e806"}` + `preview.js?v=079df35555v1`;
  - `entrar` 200 e `community` 401 em todas as amostras;
  - 04:56:20Z: igual.

### C.3 Prova de robustez a um `up -d` externo: run `50445999888` (decisão D-2)

`verify-health-robustness.yml`, `confirm=RECRIAR`, `main` = `8cb5e806`. Disparado às 04:56:17Z e
**aprovado pelo operador**. O job correu de 04:57:34Z a 04:57:57Z e terminou **success** (`gh api …/jobs`). Log do run em
`utac042/out/u04221/run50445999888.log`.

| item | valor |
|---|---|
| health ANTES (04:57:45Z) | `{"ok":true,"commit":"8cb5e806"}` |
| `compose.yaml` na VPS = no repo | `237a70ce…48d31c8` nos dois, igual ao blob de `8cb5e806`. O `b6474bb7` dá `e3030261…`, que é o valor que o `medir-vps` `50439263192` tinha medido |
| arquivo `/srv/casa-opy/COMMIT_NO_AR` | `8cb5e806` (regular file, 644) |
| linhas do `.env` que definem `COMMIT_NO_AR` | **0** (o teste é limpo: o compose não recebe o valor por lá) |
| contentor antes | id `6b8cc6d39c9c`, arranque 04:55:22Z (deploy), env `COMMIT_NO_AR=8cb5e806`, mount `…:rw=false` |
| comando | `unset COMMIT_NO_AR; docker compose -f compose.yaml -f compose.vps-caddy.yaml --env-file .env up -d --force-recreate opy` |
| contentor depois | id **`405f6e590494`** (foi recriado), arranque 04:57:47Z, env **`COMMIT_NO_AR=/srv/casa-opy/COMMIT_NO_AR`** (o default), mount `…:rw=false` |
| app de volta | tentativa 1: health 200, entrar 200, community 401 |
| health DEPOIS (04:57:54Z) | `{"ok":true,"commit":"8cb5e806"}` |
| **VEREDITO** do workflow | **APROVADO** (ANTES = DEPOIS = ARQUIVO = `8cb5e806`, env = caminho, contentor recriado) |

- **Indisponibilidade observada.** A sonda das 04:57:54Z viu `/entrar/` sem corpo e `/api/community`
  **502**, durante o arranque do contentor. Na amostra seguinte (04:58:06Z) estava tudo normal. É o custo
  declarado do teste: ~10 s.
- **Health depois do run:** 04:58:34Z, 04:58:38Z e 04:58:42Z → `8cb5e806`.
- **Estado em que produção fica.** O contentor ativo é o recriado pelo teste (env = caminho). O health
  passa a sair do arquivo montado, que o `publicar.sh` mantém. É o estado robusto.

**Critério da Frente C (revisto pelo operador): CUMPRIDO.**
- health antes = commit novo;
- health depois do `up -d` externo = o mesmo commit;
- os dois valores estão no log do workflow.

### C.4 Limitações declaradas (3.ª ronda do validador, achados ⚠️1 e ℹ️3–5)

1. **⚠️1. O health passou a dizer «o último commit que o `publicar.sh` gravou», não «o commit da imagem
   que está a correr».**
   - O teste C.3 prova só o caso da mesma imagem (`--force-recreate`, sem build).
   - **Caso A.** Um `up -d --build` feito por fora a partir de outras fontes, com o `compose.yaml` de
     `main` na VPS, serviria outro código e o health diria `8cb5e806`. Antes desta mudança dizia `null`,
     que era honesto.
   - **Caso B.** O rollback 8.3 para uma `casa-opy:antes-*` construída por fora reporia um sha que não é
     dessa imagem.
   - Se a outra trilha enviar também o compose dela (`${COMMIT_NO_AR:-}`, sem mount), volta a dar `null`.
     Não se sabe se envia.
   - **Consequência.** Enquanto houver publicação por fora do pipeline, o health não serve para detetar
     deriva de código. O que deteta deriva é comparar o `preview.js` servido com o blob de `main`, como
     se fez em C.1.
   - **Correção robusta (não feita, decisão do operador):** gravar o commit **na imagem** durante o build
     (arquivo em `/app` ou build-arg) e fazer o health preferi-lo.
2. **ℹ️3. Falha parcial do `up -d --build`.** Se o opy for recriado e outro serviço falhar, o `set -e`
   sai antes do `publicar.sh:85`. O contentor fica com o sha novo por env (verdadeiro) e o arquivo fica
   com o sha antigo. Um `up -d` externo a seguir mentiria.
3. **ℹ️4. Arquivo trocado por uma pasta.** Se o arquivo for apagado e houver um `up -d` externo, o docker
   cria uma pasta (sintaxe curta). O health dá `null`. No deploy seguinte, `[ -e ]` aceita a pasta e o
   `echo >` do `:85` falha **depois** do `up`, sem teste de fumaça nem rollback. Com `[ -f ]` falharia
   antes do `up`. É um caso raro.
4. **ℹ️5 (já vinha de antes).** Nenhum passo do pipeline confere `health.commit == COMMIT`. O teste de
   fumaça só olha para os códigos HTTP.
