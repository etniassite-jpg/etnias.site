# UTAC 036 — SEG4 VALIDADOR ADVERSARIAL (2026-12-17)

Commit sob validação: `14b2290196d604761fe3e9f6ecb788d0091b1a3c` (pai `41037673`). Worktree isolado `C:/Users/viros/tmp-utac036-val/wt`.
Nada foi escrito no repositório principal. Não houve commit, push, PR, deploy nem acesso à VPS.

## Veredito: **APROVADO COM RESSALVAS**

Tentei refutar escopo, workflow, /api/health, publicar.sh, LF e testes. **Nenhuma regressão** em código ou testes.
Há **1 achado ⚠️**: o job `playwright` falha sempre, porque nenhum servidor é iniciado. Ele não está nos checks
obrigatórios, então não bloqueia merge, mas o portão entregue não funciona. Os outros achados são ℹ️.

## Achados

### ⚠️1 — O job `playwright` falha em toda execução (nenhum servidor é iniciado)
O job instala o Playwright e roda `for f in tests/opy/*.cjs; do node "$f"; done`. Os 30 `.cjs` esperam um servidor já
no ar em portas fixas diferentes: 8101, 8117, 8097, 8098, 8140, 8191. O job não sobe nenhum deles.
O primeiro arquivo em ordem alfabética é `accounts-browser.cjs` (porta 8101): cai com ECONNREFUSED e o `bash -e` para
o passo. `session.cjs` é um helper, não um teste.
- Evidência: varri as portas com um regex nos `.cjs`, por exemplo `browser.cjs: 127.0.0.1:8097`,
  `chat-browser.cjs: 127.0.0.1:8117`, `accounts-browser.cjs: 127.0.0.1:8101`, `mercado-browser.cjs: 127.0.0.1:8191`.
  Nenhum usa `child_process`/`spawn`.
- Reprodução: `$env:OPY_API_URL='http://127.0.0.1:18799'; node tests/opy/live-api.cjs` → erro de conexão (`address: '127.0.0.1', port: 18799`), **exit=1**.
- Impacto: check vermelho em todo PR e push na main, ao lado do `audit`, que fica vermelho por decisão (R18-d).
  Isso acostuma a ignorar check vermelho. Também entram scripts de medição (`audit-screens.cjs`, `header-measure.cjs`).
- Correção sugerida (fica para um UTAC futuro): subir `node scripts/opy-preview-server.mjs` em segundo plano por porta
  ou suíte, com `OPY_LOCAL_DATA_DIR` temporário, esperar o `/api/health` e rodar uma lista explícita de suítes.
  Outra saída é marcar o job como experimental até isso existir.
  O log SEG0-3 só apontou os scripts de medição e não percebeu a falta de servidor.

### ℹ️2 — `/api/health` devolve em público o conteúdo de qualquer arquivo apontado por `COMMIT_NO_AR`
O código faz `readFile(process.env.COMMIT_NO_AR)` e devolve o conteúdo inteiro, sem validar, no endpoint público
(o teste de fumaça usa `${SITE}/api/health`).
- Reprodução: `COMMIT_NO_AR=<tmp>/fakesecret.txt` → `{"ok":true,"commit":"SEGREDO_FALSO=123\nlinha2"}`. Com `/api/health/` o resultado é o mesmo.
- Quem controla a variável: só quem altera o ambiente do container, ou seja root na VPS (`.env` ou shell do deploy).
  O `publicar.sh` passa `git rev-parse --short HEAD`, que é hex. **Um atacante externo não consegue explorar isso.**
  O risco é de configuração errada: um valor como `/proc/self/environ` ou `/data/community.json` publicaria segredos
  ou dados pessoais (LGPD).
- O comportamento "valor ou caminho" foi pedido no escopo. Mesmo assim recomendo endurecer: aceitar só
  `^[0-9a-f]{7,40}$`, tanto do env quanto do arquivo lido, e devolver `null` no resto.
- O resto está ok. `Content-Type: application/json` e `Cache-Control: no-store` em todos os casos. Não houve exceção
  nem travamento: ENOENT e EISDIR caem no `catch` e devolvem o próprio valor. Um valor só de espaços vira `null`.
  `JSON.stringify` escapa o conteúdo. `readFile` e `resolve` já estavam importados (L4-5).

### ℹ️3 — Em produção o `commit` só aparece enquanto o container for o do `publicar.sh`
- O fallback para arquivo não funciona no container: `/srv/casa-opy` não é montado e o `Dockerfile.dockerignore` não copia `COMMIT_NO_AR`.
  Na prática só o env conta.
- Os comandos manuais do `deploy/opy/README.md` (L21 `up -d --build`, L31 `... up -d opy`) não passam `COMMIT_NO_AR`.
  A interpolação fica vazia, o compose vê a config mudada, recria o `opy` e o health passa a dizer `commit:null`
  até o próximo `publicar.sh`.
- No rollback do `publicar.sh` (L63 `up -d --no-build --force-recreate opy turn`) a variável não é passada e o `compose.yaml` restaurado vem do backup.
  A imagem antiga sobe com `commit` nulo ou ausente. Isso não quebra nada: o rollback continua igual. Mas o arquivo do
  host `/srv/casa-opy/COMMIT_NO_AR` continua com o commit novo que falhou, inconsistência que já existia.

### ℹ️4 — `publicar.sh` L45: a linha nova está correta
- `${COMMIT}` e `${COMPOSE}` expandem localmente, dentro das aspas duplas. O remoto recebe
  `COMMIT_NO_AR=<sha> docker compose -f compose.yaml -f compose.vps-caddy.yaml --env-file .env up -d --build`.
  É uma atribuição de prefixo válida.
- No Compose, a variável do shell tem precedência sobre o `--env-file`. Só o serviço `opy` usa a variável
  (`compose.yaml` L58), então os outros serviços não são recriados por causa dela.
- Não consegui rodar `bash -n`, porque não há bash aqui. A análise é manual.

### ℹ️5 — Gatilhos: os pushes em outras branches deixam de rodar testes (mudança de política, intencional)
- Antes: `push: branches ['**']` e `pull_request:` sem filtro. Agora só PR→main e push→main. Push em branch de feature
  sem PR, ou PR para outra base (por exemplo `cursor/banco-etnias-recuperado` ou `development`), não roda mais nada.
- Está no escopo autorizado. A proteção da main exige os checks no PR, então a regressão real é pequena: perde-se o
  aviso cedo em branches sem PR.
- O job antigo `testes` foi renomeado. Nada depende dele (`protected: false`, segundo o SEG-1).

### ℹ️6 — O job `unit` roda os mesmos testes da main
Os passos são idênticos: export PHP 8.2, `npm ci --omit=dev --ignore-scripts`, `ln -s`, `node --test tests/opy/*.mjs`.
A única diferença é que o `npm audit` saiu do job e foi para o job `audit`, sem `continue-on-error`.
- Observação sobre a base: `tests/node_modules` **já é um symlink versionado** (modo 120000 → `../preview/node_modules`,
  igual em 41037673 e 14b22901). Com isso o `ln -s` do CI cria `preview/node_modules/node_modules` em vez de falhar,
  e passa como antes. Também por isso o job `playwright` resolve `require('playwright')` a partir de `tests/`.
- `npm audit --omit=dev --audit-level=high` funciona sem `npm ci`, lendo só o lockfile. Em uma cópia com só
  `package.json` e `package-lock.json`: "5 vulnerabilities (4 high, 1 critical)", **exit=1**. O job `audit` fica
  vermelho, como previsto em R18-d.

### ℹ️7 — Lint: nenhuma falha hoje
- `preview/package.json` não tem script `"lint"`, então o job cai no ramo `find | xargs -0 -n1 node --check`.
- Reproduzi o mesmo filtro em Python: `preview`, `scripts`, `tests`; `*.mjs`, `*.js`, `*.cjs`; excluindo `/node_modules/`, `/dist/` e `/vendor/`.
  Resultado: **228 arquivos, 0 falhas** no Node 26 local. O CI usa Node 22: uma sintaxe muito nova passaria aqui e
  falharia lá, mas não vi indício disso.
- O `build` não foi executado em PHP 8.2. Localmente, com PHP 8.4, `php scripts/export-opy-preview.php` →
  "Exported 32 static preview pages", e `preview/dist/public/index.html` e `assets/preview.css` são gerados.

### ℹ️8 — Nenhum teste cobre o campo `commit` do health
Só `tests/opy/security.mjs:30` (status 200) e `helpers-server.mjs:20` (espera ficar pronto) chamam `/api/health`.
A mudança passa no CI sem nenhuma asserção sobre ela.

### ℹ️9 — A baseline declarada (126/45, bcryptjs/web-push) não se reproduz nesta máquina
Depois de `npm ci`, `bcryptjs` e `web-push` estão presentes em `preview/node_modules`. As falhas são de ambiente
Windows: EBUSY/EPERM ao apagar sqlite temporário e ffmpeg ausente. O mesmo conjunto aparece antes e depois do commit
(tabela abaixo). Recomendo atualizar o número no `contexto-PROJETO.md` com medição.
Os testes também deixam um `data/` não ignorado na raiz do repo (`payments.sqlite`, `shipping.sqlite`,
`private-receipts`). Isso já existia antes do commit e foi removido do wt.

### ℹ️10 — Escopo (GATE 3): ok
- `git diff --name-status 41037673 14b22901` mostra só 5 arquivos: M `testes.yml`, A `_logs/contexto-PROJETO.md`,
  M `compose.yaml`, M `publicar.sh`, M `opy-preview-server.mjs`.
- `deploy.yml` não está na árvore (`ls-tree .github/workflows` → só `testes.yml`). `page.php` e `public_html/**` não
  foram tocados (`git diff --stat` vazio). Nenhum PDF.
- A varredura das linhas `+` atrás de segredos (password, token, key, PRIVATE, ghp_, sk_live, AKIA, IP, gmail) só achou
  a frase de política do `contexto-PROJETO.md`.
- Nenhuma regra de negócio, auth ou LGPD foi alterada. O doc cita nomes de pessoas (Ramon, Karuan) e os remotos
  GitHub, sem dados sensíveis.
- `git diff --check` → exit 0.

### ℹ️11 — YAML, actionlint e LF: ok
- `yaml.safe_load` → jobs `['unit','audit','lint','build','playwright']`, `on` = PR e push na main. `permissions: {}` no topo e `contents: read` em cada job.
- `actionlint .github/workflows/testes.yml` → exit 0.
- Blobs commitados: **CR=0** nos 5 arquivos, tanto em 41037673 quanto em 14b22901.
- As actions estão fixadas por tag (`@v4`, `@v2`), não por SHA. Isso já era assim antes.

## Testes unitários (`node --test tests/opy/*.mjs`, mesmo procedimento do CI, Windows, Node 26, PHP 8.4)
Procedimento: export PHP → `npm ci --omit=dev --ignore-scripts` em `preview/` → `tests/node_modules` trocado por
junção (`mklink /J`) → `node --test`.

| commit | tests | pass | fail | skipped | cancelled |
|---|---|---|---|---|---|
| 41037673 (main) | 179 | 145 | 29 | 5 | 0 |
| 14b22901 (UTAC 036) | 179 | 145 | 29 | 5 | 0 |

`Compare-Object` entre os nomes das falhas (`✖ ...`) dos dois commits não mostrou diferença: o conjunto é idêntico.
**O commit não introduz falha nova.** Saídas completas em `C:/Users/viros/tmp-utac036-val/test-4103767.txt` e
`C:/Users/viros/tmp-utac036-val/test-14b2290.txt`.

## /api/health reproduzido (14b22901, `HOST=127.0.0.1`, portas 18731-18735, `OPY_LOCAL_DATA_DIR` temporário)
| COMMIT_NO_AR | resposta |
|---|---|
| `abc1234` | 200 `{"ok":true,"commit":"abc1234"}`, CT `application/json`, CC `no-store` |
| ausente | 200 `{"ok":true,"commit":null}` |
| `"   "` | 200 `{"ok":true,"commit":null}` |
| caminho inexistente | 200, devolve o próprio texto do caminho |
| caminho de arquivo existente | 200, devolve **o conteúdo do arquivo** (ℹ️2) |

## Estado final do worktree
- `git -C C:/Users/viros/tmp-utac036-val/wt rev-parse HEAD` → `14b2290196d604761fe3e9f6ecb788d0091b1a3c` (detached).
- `git status --porcelain` → vazio. Com `--ignored` aparecem só `preview/dist/` e `preview/node_modules/`.
- A junção `tests/node_modules` foi removida com `rmdir`, que não apaga o destino, e o symlink versionado foi
  restaurado com `git checkout -- tests/node_modules`. O `data/` criado pelos testes foi apagado.
