# UTAC 042.2.1 — SEG-1 Abertura: medição, conflito com o enunciado, decisões do operador

Data: 2026-12-19 (UTC). Executor: Claude Code + Opus 5.5 (handoff do Hermes+DeepSeek, que executou o 042 e o 042.2).
Tipo: execução com deploy. Frentes A → B → C → D → E.

## 1. Baseline (reconfirmada antes de tocar)

| Item | Enunciado | Medido | Como |
|---|---|---|---|
| `main` = `origin/main` | `b6474bb7` | `b6474bb7` (fetch feito) | `git fetch origin && git log -1 origin/main` |
| Código em produção | `f1c91c14` | `preview.js?v=079df35555v1`, o do `f1c91c14` | `curl /entrar/` |
| `/api/health` | `{"ok":true,"commit":null}` | igual às 04:22:32Z e às 04:22:36Z | `curl` |
| `/entrar/` · `/api/community` | 200 · 401 | 200 · 401 | `curl -w %{http_code}` |
| Arquivo `/srv/casa-opy/COMMIT_NO_AR` na VPS | gravado pelo `publicar.sh:79` | existe, é um arquivo comum, 9 B, `-rw-r--r-- root`, com data de 19/12 03:30 | `medir-vps` run `50439263192`, artifact em `utac042/out/run50439263192/` |
| Trilha concorrente `fix/dockerfile-docs-realtime` | ativa | ativa: `225b8df1` → `1d2cbc5d`; `main` não é ancestral dela | `git fetch`, `git merge-base --is-ancestor` |

## 2. Conflito com o enunciado: a opção (b) de uma linha não funciona sozinha

O enunciado diz que `COMMIT_NO_AR: ${COMMIT_NO_AR:-/srv/casa-opy/COMMIT_NO_AR}` faz um `up -d` externo
«ler o ficheiro que o publicar.sh grava». **Não faz.** O arquivo está no **host** da VPS e o contentor
`opy` não o vê:

- `compose.yaml` e `compose.vps-caddy.yaml` não montam nada de `/srv/casa-opy` além de `legacy-media`.
- O `Dockerfile` não copia o arquivo para a imagem.
- `scripts/opy-preview-server.mjs:152-166` faz assim: com a env preenchida, faz `readFile(env)`, e se
  falhar usa o próprio valor; com a env vazia, tenta ler `/srv/casa-opy/COMMIT_NO_AR` e `/app/COMMIT_NO_AR`.
  Por fim, só um sha passa na regex. Ou seja, **o estado de produção desde 03:54:19Z já é o teste da
  opção (b) sem mount**: com a env vazia, o servidor tenta exatamente esse caminho dentro do contentor
  e devolve `null`.

**Prova com o servidor real** (`utac042/tools/u04221/probe-health.sh`, um processo novo por caso, sem mock):

| caso | `/api/health` |
|---|---|
| 1 · env ausente (estado de hoje) | `commit:null` |
| 2 · env = caminho, **sem** o arquivo (opção b só com a linha) | `commit:null` |
| 3 · env = caminho, **com** o arquivo (opção b + mount) | `commit:"deadbee1"` |
| 4 · env = sha (pipeline) | `commit:"deadbee1"` |
| 5 · env = caminho, arquivo com lixo | `commit:null` (a regex segura) |
| 6 · env = caminho, arquivo vazio | `commit:null` |

O caso 2 é a refutação: a linha sozinha dá o mesmo `null` de hoje. O caso 3 mostra o que falta, que é
o contentor ver o arquivo.

Veredito do SEG-1: **AJUSTAR**. Perguntei ao operador antes de mexer (§4).

## 3. Outros achados da medição (declarados, fora do escopo)

1. **Com o mount, a ordem do passo 4 do `publicar.sh` passa a importar.** Hoje o arquivo é escrito
   *antes* do `up -d --build`. Se o build falhar, o script sai (`set -e`) sem rollback e o arquivo fica
   com o commit novo. Até hoje ninguém o lia; com o mount, um contentor recriado por fora anunciaria
   um commit que não subiu. A correção mínima entra na Frente B: escrever depois do `up` e garantir
   antes que o arquivo existe (no short syntax, o docker cria uma **pasta** no lugar de um caminho
   que não existe).
2. **O `publicar.sh` do branch `fix/dockerfile-docs-realtime` não tem o backup sqlite do 037** (−35
   linhas no passo 2 e no rollback) e traz o `compose.yaml` antigo, com `${COMMIT_NO_AR:-}` e sem mount.
   Se essa trilha publicar com o script do branch, faz duas coisas ao mesmo tempo: sobrescreve o
   `compose.yaml` da VPS (perde-se a robustez até ao próximo deploy de `main`) e publica sem cópia do
   banco. Não mexo nisso (escopo sagrado). É pendência de processo, a opção (a).
3. O stack `casa-opy-homolog` existe na VPS (vem da trilha concorrente) e não usa este compose. Se um
   dia usar o `compose.yaml` de `main` com outro nome de projeto, montaria o `COMMIT_NO_AR` da produção.

## 4. Decisões do operador

| # | Pergunta | Decisão |
|---|---|---|
| D-1 | Frente A: a linha sozinha não resolve. O que fazer? | **Linha + mount `:ro`** só do arquivo `/srv/casa-opy/COMMIT_NO_AR` (nunca a pasta, onde estão o `.env` e as cópias do banco) |
| D-2 | Frente C: sem SSH local, como provar a robustez a um `up -d` externo? | **Workflow temporário `verify-health-robustness.yml`**: `workflow_dispatch`, o mesmo SSH do deploy, roda o comando de fora do pipeline sem `COMMIT_NO_AR` e compara o health antes e depois. Fallback, se não houver SSH: `medir-vps` + declarar «up -d real NÃO executado» |
| R18-1 | A (b) entra sozinha ou junto com 8.2/8.3? | **Juntos** (recomendação do enunciado, adotada) |
| R18-2 | Um deploy ou três? | **Um só deploy no fim** (adotada) |
| R18-3 | Validador da 3.ª ronda: só o gate do health? | **Só o gate do health** (adotada). A/B/C/E conferem-se pela leitura do diff |
| R18-4 | SEG-1 do 042.1 agora? | **Agora** (adotada) |

Critério da Frente C revisto pelo operador:
- health antes = commit novo;
- health depois do `up -d` externo = o **mesmo** commit;
- os dois valores ficam no log do workflow.
