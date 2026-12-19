# UTAC 042.2 — SEG-4 Validador adversarial, 4.ª ronda (fecho via UTAC 042.2.2, Frente D)

Data: 2026-12-19, ~07:15–07:40Z. Validador: subagente separado, só de leitura (Claude Code, Opus 5.5), instruído a
refutar. Não alterou código, não fez commit/push/deploy/dispatch nem `gh api` de escrita (só GET). Única escrita: este arquivo.
Objeto: `main` = `origin/main` = `f5109702` (diff `904e20cf..f5109702`, 8 arquivos). Decisões do operador do
`UTAC042.2.2_SEG-1.md` §4/§4b aceites como enunciado (sem CODEOWNERS, 0 aprovações, gate-baseline, bypass só
RamonBaretec, `prevent_self_review` OFF).

## Veredito: **APROVADO LIMPO**

Nenhum dos 6 pontos foi refutado. Não há ⚠️. Há 5 ℹ️ novos (abaixo), nenhum é defeito do que foi entregue; o único que
toca uma pendência (ℹ️N2) é uma precisão sobre o alcance da P-res já declarada no HANDOFF §3.

## 1. ⚠️1 da 3.ª ronda — RESOLVIDO

- Código: `scripts/opy-preview-server.mjs:158-160` — `GIT_COMMIT !== undefined` vem primeiro; definido e vazio → `null`
  sem cair no arquivo; fallback só sem a variável. `deploy/opy/Dockerfile`: `ARG GIT_COMMIT=""` + `ENV GIT_COMMIT=$GIT_COMMIT`
  (um build sem arg deixa a variável **definida e vazia**).
- Sonda local refeita pelo validador, servidor real, **um processo fresco por caso**:

| caso | esperado | medido |
|---|---|---|
| A `GIT_COMMIT=abc1234f` + arquivo `deadbee1` | abc1234f | `{"ok":true,"commit":"abc1234f"}` |
| B `GIT_COMMIT=` (vazio) + arquivo | null | `{"ok":true,"commit":null}` |
| C sem `GIT_COMMIT` + arquivo (fallback) | deadbee1 | `{"ok":true,"commit":"deadbee1"}` |
| D `GIT_COMMIT="   "` | null | `{"ok":true,"commit":null}` |
| E `GIT_COMMIT=../etc/passwd` | null | `{"ok":true,"commit":null}` |
| F `GIT_COMMIT=abc1234f`, sem `COMMIT_NO_AR` | abc1234f | `{"ok":true,"commit":"abc1234f"}` |

- Actions run `50453612875` (`--log`): P1 pipeline → `abc1234f`; P2 recriação externa → `abc1234f`;
  **K1 `up -d --build` externo sem `--build-arg` → `{"ok":true,"commit":null}` (esperado null)**; O1 imagem sem
  `GIT_COMMIT` + compose de main → `deadbee1` (resíduo P-res, declarado).

## 2. Produção — CONFIRMADO

- `curl -s https://etnias.site/api/health` (~07:20Z) → `{"ok":true,"commit":"f5109702"}`.
- Run `50456760299`: `headSha f5109702`, `success`, `workflow_dispatch`, `main`. Log:
  `community.sqlite guardado: 22M, integrity_check=ok, sha256 igual`; `GIT_COMMIT gravado na imagem do opy: f5109702`;
  `códigos por tentativa (…esperado 200/200/401/f5109702): 1:200/200/401/f5109702`; `Pronto: f5109702 no ar`.

## 3. P-3 no `publicar.sh` — CONFIRMADO

- `[ -f ]`: `deploy/opy/publicar.sh:88`. Pasta no caminho → `: >` falha sob `set -e` remoto e o script local
  (`set -euo pipefail`) para **antes** do build.
- Build com arg separado do up: `:89-90`; o compose (`compose.yaml:4,7`) só tem `build:` no `opy`; os outros serviços
  usam `image: casa-opy:local`, sem `pull_policy`, então o `up -d` usa a imagem recém-construída.
- Teste de fumaça exige o commit: `:123-128`. Códigos certos + commit diferente → `ok=2` → `:131-135` sai 1 **sem
  volta**; códigos errados na última tentativa → `ok=0` → volta. A sonda real (`:109-114`) foi corrida pelo validador
  contra o servidor real: `GIT_COMMIT=abc1234f` → campo commit `abc1234f`; vazio → `null`; porta fechada →
  `000e7 000e7 000e7 null`. (Localmente `/entrar/`=404 e `/api/community`=503 por falta de `dist`/segredo: ambiente,
  não código; os códigos 200/200/401 estão provados no run `50456760299`.)
- Sondas na VPS pelo Caddy: `:106-107` (`--resolve <host>:443:127.0.0.1` só para `https://`), `:117`
  (`bash -s -- '<site>' '<resolve>'`; `$resolve` sem aspas de propósito para partir em 2 argumentos). Quoting correto:
  o `SONDA` está num heredoc `'SH'` (sem expansão local) e entra por stdin do SSH.
- Diagnóstico sem PII/segredos: `:142-149` só imprime estado/health/memória/`free`; o log do app vai para
  `deploys/<stamp>/opy-falhou.log` com `umask 077`. O `remote_ip` (`:142`) é o IP público do site, já presente no
  default de `:10` no repo público.

## 4. C.2 e C.4 — CONFIRMADO

- Run `50453721675`, branch `utac042.2.2/prova-imagem`: `ci (lint + gate-baseline + build + unit)=success`,
  `deploy-production=failure`; anotação do check-run: «Branch "utac042.2.2/prova-imagem" is not allowed to deploy to
  production due to environment protection rules.»
- `.github/workflows/deploy.yml:66` `needs: ci`; o job `ci` (`:25-62`) corre lint, `bash scripts/gate-baseline.sh`,
  build e unit; **sem** `npm audit`. Ambos os jobs com o mesmo `if:` de confirmação `DEPLOY`.

## 5. Ruleset 29784472 — CONFIRMADO (GET como RamonBaretec)

- `enforcement=active`, `updated_at 2026-12-19T04:09:50-03:00` (07:09:50Z, depois do HANDOFF), alvo `refs/heads/main`.
- `pull_request`: `required_approving_review_count=0`, `require_code_owner_review=false`.
- `required_status_checks`: `lint`, `build`, `unit@15368`, `gate-baseline@15368`, `strict=true`.
- `deletion` + `non_fast_forward`. `current_user_can_bypass: "always"`.
- `bypass_actors` não é visível a não-admin (GET devolve `null`); o `ruleset-depois.json` gravado pelo script do dono
  (`utac042/tools/u04222/ruleset/`, mesmo `updated_at`) mostra só `{User 353929779, always}`. O `ruleset-antes.json`
  já tinha só esse ator: a dúvida C-9 («cobre o papel write?») fica respondida — nunca cobriu.
- O job `gate-baseline` tem `name: gate-baseline` (`gate-baseline.yml:17-18`), igual ao contexto exigido.

## 6. gate-baseline e vigia — sem falso verde nos cenários do enunciado; limites abaixo

- `gate-baseline.sh`: blob ausente → 999999999 (falha); `preview.js` ausente → CTA=0 (falha); medido não numérico → `[`
  falha → FALHOU. Sem falso verde estrutural.
- `vigia-producao.sh`: health null → DIVERGENTE; commit fora de main (`behind`/`diverged`/404) → DIVERGENTE;
  `preview.js` servido ≠ blob do commit → DIVERGENTE. `compare ${commit}...main` com `ahead|identical` é a semântica
  certa (main contém o commit).

## Achados novos (todos ℹ️, nenhum impede APROVADO LIMPO)

| # | Achado | Evidência |
|---|---|---|
| ℹ️N1 | `lint` e `build` são exigidos **sem `integration_id`** (só `unit`/`gate-baseline` estão presos ao app 15368). Qualquer conta com write pode satisfazê-los com um commit status `POST /statuses` de contexto `lint`/`build`. Vinha do ruleset de antes e foi mantido. O impacto no deploy é nulo, porque o `ci` do `deploy.yml` volta a correr o lint e o build. Sugestão: prender os dois a 15368 | GET ruleset: `"lint@","build@","unit@15368","gate-baseline@15368"`; `ruleset-antes.json` igual |
| ℹ️N2 | A vigia só compara o `preview.js`. Duas derivas passam com ALINHADO: o resíduo P-res (imagem sem `GIT_COMMIT` + compose de main) e um `OPY_DEPLOY_ALLOW_DIRTY=1` sobre um commit de main. Isso acontece quando a deriva só muda o código do servidor (`opy-preview-server.mjs`, `preview/server/*`), o `preview.css` ou outros arquivos. A frase do HANDOFF P-res «a vigia apanha-o pelo preview.js (V4)» só vale quando o `preview.js` difere. É uma precisão sobre uma pendência declarada, não um defeito | `scripts/vigia-producao.sh` (só `preview/preview.js` em `contents?ref=`) |
| ℹ️N3 | Os checks do `gate-baseline` são literais, como o operador os definiu. Passam sem ser apanhados `vid.autoplay = true`, `autoplay=!0` e `setAttribute('autoplay',…)`. Um «Ver a abertura» num comentário conta como CTA. Os `.png.webp` contam-se pelo nome, mesmo que o arquivo esteja vazio. É um limite de desenho | `scripts/gate-baseline.sh` (`grep -oF`, `ls-tree --name-only`) |
| ℹ️N4 | A fonte do falso negativo mudou de sítio. Antes era a ligação do runner ao site; agora é o SSH do runner à VPS. Se o SSH falhar nas 24 tentativas e voltar a tempo do comando de volta (`:151`), a volta restaura o banco de um app são. O risco é menor do que antes, e a consequência é a P-5, já declarada | `publicar.sh:117` (`000essh` → `ok=0`) |
| ℹ️N5 | Para a P-3d: o `SONDA` corrido com `bash -s < arquivo` (stdin com seek) entra em ciclo, a imprimir «h: command not found» repetido, porque os `&` partilham o offset do stdin. Pela stdin do SSH (um pipe) funciona, como prova o run `50456760299`. Um teste de regressão versionado tem de alimentar o script por pipe | reproduzido pelo validador no Git Bash; com `cat … \| bash -s` o mesmo script dá a saída certa |

Cosmético, sem severidade: com `GIT_COMMIT` definido e vazio, a linha `GIT_COMMIT gravado na imagem…` (`:92`) mostra
vazio e não `<não definida>`. Nesse caso o teste de fumaça falha de qualquer forma (`ok=2`).

## Pendências do HANDOFF §3: só confirmadas, nenhuma reaberta

P-C5, P-rede, P-5, P-res (com a precisão ℹ️N2), P-3d, P-gates, P-app, P-audit, P-dup, P-self, P-admin e HI continuam
declaradas e não são defeitos do que foi entregue.

Arquivos de trabalho do validador (temporários): `C:\Users\Moltbot\AppData\Local\Temp\claude\s\750148035688\scratchpad\r4\`.
