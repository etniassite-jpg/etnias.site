# UTAC 036 — SEG4 VALIDADOR ADVERSARIAL, 2ª RONDA (2026-12-17)

Commit sob validação: `2c5389af3a4068c10050ba5de06d07fae4df0434` (pai `14b22901`). Worktree isolado
`C:/Users/viros/tmp-utac036-val/wt`, em detached HEAD. Nada foi escrito no repositório principal. Não houve commit,
push, PR, deploy nem acesso à VPS.

## Veredito: **APROVADO**

As decisões R18-e e R18-f estão aplicadas, com escopo mínimo e sem regressão. Não encontrei bypass da regex. Sobram
só notas ℹ️, nenhuma bloqueante.

## Verificações

### 1. Escopo
- `git show 2c5389af --stat` → só `.github/workflows/testes.yml` (+2/−27) e `scripts/opy-preview-server.mjs` (+2/−1).
- O acumulado `git diff --name-only 41037673 2c5389af` continua com os mesmos 5 arquivos da 1ª ronda.
- `git diff --check 14b22901 2c5389af` → exit 0.

### 2. testes.yml
- `yaml.safe_load` → jobs `['unit','audit','lint','build']`. Gatilhos: PR→main e push→main. `permissions: {}` no topo.
  Nenhum job tem `needs`.
- `actionlint` → exit 0.
- O diff tem um único hunk (a partir da L80): remove o bloco `playwright` e acrescenta 2 linhas de comentário. Os jobs
  `unit`, `audit`, `lint` e `build` ficaram byte a byte iguais aos de 14b22901.
- A única menção a playwright que sobrou é esse comentário (L83). Não há `needs` órfão.

### 3. /api/health (`HOST=127.0.0.1`, portas 18801-18815, `OPY_LOCAL_DATA_DIR` temporário)
Todos os casos responderam **200** com `Cache-Control: no-store`.

| COMMIT_NO_AR | `commit` devolvido | esperado? |
|---|---|---|
| `abc1234` | `"abc1234"` | ✅ |
| 40 hex (`2c5389af…0434`) | o SHA | ✅ |
| caminho de arquivo com texto (`SEGREDO_FALSO=123\nlinha2`) | `null` | ✅ (o vazamento da R1 foi fechado) |
| caminho de arquivo com SHA válido + `\n` | o SHA | ✅ aceitável: é o uso previsto do modo "caminho" |
| caminho de arquivo `abc1234\nSEGREDO=1` | `null` | ✅ |
| caminho de arquivo com hex de 32 chars (estilo md5 ou chave) | `"d41d8cd9…427e"` | ℹ️1 |
| `ABC1234` (maiúsculo) | `"ABC1234"` | ℹ️2 |
| `123456` (6 chars) | `null` | ✅ |
| 41 hex | `null` | ✅ |
| `abc1234 def5678` (espaço no meio) | `null` | ✅ |
| `  abc1234  ` (espaço nas bordas) | `"abc1234"` (por causa do `trim()`) | ✅ |
| `abc1234\ndef5678` (LF no meio) | `null` | ✅ |
| `abc1234\n` (LF no fim) | `"abc1234"` (por causa do `trim()`) | ✅ |
| `abc1234\r\nxyz` (CRLF no meio) | `null` | ✅ |
| ausente | `null` | ✅ |

**Bypass da regex**: não encontrei. A regex é `/^[0-9a-f]{7,40}$/i`, sem a flag `m`. Em JS, sem `m`, o `$` só casa no
fim da string, ao contrário de PCRE/Python, onde casa também antes de um `\n` final.
Testei direto no node e todos deram `false`:
- `"abc1234\n"`, `"abc1234\nSEGREDO"`, `"SEGREDO\nabc1234"`
- `"àbc1234"`, `"abc1234\u2028x"`, dígitos fullwidth, `"abc1234\0"`
- `null`, via `commit || ''`

A saída continua passando por `JSON.stringify`.

### 4. Testes unitários (mesmo procedimento: export PHP → `npm ci` → junção `mklink /J` → `node --test tests/opy/*.mjs`)

| commit | tests | pass | fail | skipped | cancelled |
|---|---|---|---|---|---|
| 41037673 (main) | 179 | 145 | 29 | 5 | 0 |
| 14b22901 | 179 | 145 | 29 | 5 | 0 |
| **2c5389af** | 179 | 145 | 29 | 5 | 0 |

`Compare-Object` entre as 32 linhas `✖` únicas de 41037673 e de 2c5389af não mostrou diferença: são os **mesmos nomes
de falha**. As falhas continuam sendo de ambiente Windows (EBUSY/EPERM, ffmpeg).
Saída completa em `C:/Users/viros/tmp-utac036-val/test-2c5389a.txt`.

### 5. LF
Blobs de 2c5389af: `testes.yml` CR=0, `opy-preview-server.mjs` CR=0.

## Achados (todos ℹ️, nenhum ⚠️)
- **ℹ️1 — Resíduo do modo "caminho".** Se `COMMIT_NO_AR` apontar por engano para um arquivo cujo conteúdo inteiro seja
  hex de 7 a 40 chars (um md5, um token hex de 32 ou 40), esse conteúdo sai no health. Exige erro de configuração por
  root e o formato é indistinguível de um SHA. Risco residual baixo e aceitável dentro de R18-f. Para fechar de vez,
  bastaria aceitar só env com valor, sem leitura de caminho.
- **ℹ️2 — A flag `/i` aceita maiúsculas** (`ABC1234`). O `git rev-parse` sempre gera minúsculas. É inofensivo: continua
  sendo só hex. Se quiserem rigor estrito, tirem o `/i`.
- **ℹ️3 — Doc desatualizado.** `_logs/contexto-PROJETO.md` L53-54 ainda diz "job `playwright` do CI depende de `unit` e
  `build`", e esse job não existe mais. A baseline do mesmo arquivo (126/45) também não bate com o medido aqui
  (145/29/5). Vale corrigir as duas coisas num próximo commit de doc.
- **ℹ️4 — Continua sem teste unitário para o campo `commit` do health**, nem para a regex. A correção do R18-f não tem
  guarda automática contra regressão.
- **ℹ️5 — Os ℹ️3 a ℹ️5 da 1ª ronda continuam como estavam**: `commit:null` após `compose up` manual ou rollback,
  gatilhos só na main, `audit` vermelho por decisão R18-d.

## Estado final do worktree
- `git -C C:/Users/viros/tmp-utac036-val/wt rev-parse HEAD` → `2c5389af3a4068c10050ba5de06d07fae4df0434` (detached).
- `git status --porcelain` → vazio. Com `--ignored` aparecem só `preview/dist/` e `preview/node_modules/`.
- A junção `tests/node_modules` foi removida com `rmdir` e o symlink versionado foi restaurado com `git checkout`.
  Não sobrou `data/`.
