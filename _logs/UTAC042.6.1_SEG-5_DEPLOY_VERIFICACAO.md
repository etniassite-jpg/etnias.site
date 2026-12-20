# UTAC 042.6.1 — SEG-5: merge, deploy e verificação pós-deploy

**Estado: NO AR.** `GET https://etnias.site/api/health` → `{"ok":true,"commit":"1f0de48c"}` = SHA do merge do PR #30.

## 1. Ordem acordada com o operador (Ramon)

1. O **PR #34** (Web Push de chamadas) foi mergeado por terceiros às 15:11Z (`f842df8c`). O deploy dele (run 50642105314) ficou à espera de aprovação desde as 15:13Z.
2. O operador aprovou o #34 pela UI do environment. O deploy acabou às **19:07:06Z** (success), e o health passou a `f842df8c`.
3. Só então fiz o **merge squash do PR #30** → `1f0de48c` (19:08Z). Sem `[skip actions]`, sem `--admin`, com `--match-head-commit 54910756`.
   - A árvore do squash é igual à do HEAD do ramo: `git diff 54910756 1f0de48c` vazio.
4. **O #34 foi incluído no deploy do #30.** O deploy publica a main inteira, e o #34 (`f842df8c`) já estava nela. Como o #34 tinha sido publicado antes, o deploy do #30 não trouxe nada de novo além do 042.6.1. O health final é o SHA do merge do #30 (`1f0de48c`), não `f842df8c`.

## 2. Deploy (R18-3)

| passo | valor |
|---|---|
| run do `deploy.yml` | **50667533948** (push, headSha `1f0de48c`) |
| job `ci` (lint + gate-baseline + build + unit) | success, 19:08:28Z → 19:10:07Z |
| aprovação do environment `production` (id 31108779405) via API | 19:10:37Z. `POST …/actions/runs/50667533948/pending_deployments`, state=approved, comentário «UTAC042.6.1 R18-3: deploy do merge 1f0de48c (PR #30) aprovado pelo operador; o #34 (f842df8c) já estava no ar e vai incluído». Só este run foi aprovado. |
| `deploy-production` | success, 19:10:41Z → 19:11:42Z |
| `/api/health` | `{"ok":true,"commit":"1f0de48c"}` ✅ |

## 3. Verificação pós-deploy (`utac042/tools/pos-deploy-04261.mjs`)

O script foi calibrado antes contra `2e6f5844` (sem RUM): a comparação servido = blob funciona. Os passos de RUM falharam nessa calibração, como deviam.

| # | verificação | resultado |
|---|---|---|
| H1 | `/api/health` = SHA do merge | ✅ `1f0de48c` |
| E1 | `/entrar/` 200 com `rum.js` e `entrar.js` | ✅ `rum.js?v=c600e06324`, `entrar.js?v=bde24c6b19` (o export troca o `?v=` por hash de conteúdo) |
| E2 | `rum.js` servido = blob `1f0de48c:preview/rum.js` | ✅ 9 489 B, sha256[:16] `29e2bce889ab6266` |
| E3 | `entrar.js` servido = blob | ✅ 32 648 B, `49618a4d240f8ad4`; cabeçalho `preview.js=23d66f9efd06d407` |
| P1 | `preview.js` servido = blob, ≤ 400 000 B | ✅ **394 852 B**, `23d66f9efd06d407`, folga **5 148 B**; gancho `OpyRum?.renderSettings` 1× |
| S1 | `sw.js` servido = blob | ✅ `VERSION = 'v65'` (a do #34), `6fb9e656f15c2953` |
| L1 | `/privacidade/#desempenho` com o texto do patch 05 e «pseudônimos» | ✅ |
| R1 | `/api/rum` sem Origin | ✅ 403 |
| R2 | `/api/rum` com Origin alheia | ✅ 403 |
| R3 | `/api/rum` sem consentimento válido | ✅ 400 |
| R4b | `/api/rum` com envio sintético válido | ✅ **204**, `Cache-Control: no-store` (hora 2026-12-20T19 UTC) |
| B1 | banner na 1.ª visita (perfil novo, sem sessão, 412×915) | ✅ rodapé «Medição de desempenho: desligada (ligar)» |
| B2 | sem escolha: 0 `sendBeacon(/api/rum)` ao sair | ✅ 0 |
| B3 | «Permitir» fecha o banner e grava `sim:rum-v1` | ✅ rodapé sincronizado: «ligada (desligar)» (patch 08) |
| B4 | com consentimento: 1 envio ao sair do /entrar/ | ✅ **1 beacon** enviado. A resposta não é observável: o puppeteer não mostra a resposta de um `sendBeacon` em `pagehide`. Ver o R4b. |
| B5 | rodapé do /entrar/ retira o consentimento sem conta | ✅ `nao`, «desligada (ligar)» |
| B6 | depois de retirar: 0 envios novos | ✅ |
| B6b | «(ligar)» reabre o aviso e **não** consente sozinho (patch 08) | ✅ banner visível, `nao` mantido |
| B6c | «Agora não» no aviso reaberto mantém a recusa | ✅ |
| B7 | sem erros de JS novos | ✅ 0 novos. Na /privacidade/, a violação CSP `style-src` pré-existente aparece 1× por visita (3); é do `<style>` inline do `legal.php`, já presente em `2e6f5844`, sem RUM. |

**Desvio da sonda, não do produto:** o 1.º R4 deu 400 porque o corpo sintético levava `consentimento: 'sim:rum-v1'`, que é o valor guardado no `localStorage`; o `rum.js` envia `'rum-v1'`. A validação recusou bem. Repetido com o corpo certo (R4b): 204.

**Dados no `rum.sqlite`:** o 204 só sai depois do `INSERT` síncrono (`preview/server/rum.mjs`: `prepare(INSERT…).run()` e depois `fim(204)`). Logo, o `rum.sqlite` de produção existe e tem a linha. **Não o li diretamente:** isso exigia o `medir-vps.yml` (aprovação de environment), que este UTAC não autoriza.

**Linhas sintéticas escritas em produção:** no máximo 2, ambas na hora 2026-12-20T19 UTC: 1 do R4b e no máximo 1 do beacon do B4. Os números são de teste (`lcp` 1111, `fcp` 999, `ttfb` 111 no R4b), sem PII. Saem na purga dos 90 dias; quem analisar pode ignorar essa hora.

Brutos: `C:\Users\Moltbot\utac042\u04261\out\pos-deploy-1f0de48c.json`, `pos-deploy-R4b.json`, `pos-deploy-calibracao.json`.

## 4. Não medido (declarado)

- **Leitura direta do `rum.sqlite` na VPS:** ver acima.
- **O backup sem o `rum.sqlite`:** a exclusão foi verificada pela fonte do busybox e com GNU tar/bsdtar; o busybox não foi executado. O `publicar.sh` faz rsync de `deploy/opy/backup`, por isso o script novo está na VPS. A prova real é o 1.º backup diário depois do deploy (03:30 BRT segundo o `deploy/opy/README.md`; o `docs/ETNIAS_SERVIDOR.md` diz 06:30, divergência pré-existente). Se a opção faltasse, o backup falhava com aviso do monitor, nunca levava o `rum.sqlite`. Também não li o caminho exato que o cron chama (`/etc/cron.d/casa-opy-backup`).
- **Produção com sessão:** o /configuracoes/ e o interruptor de Configurações não foram verificados em produção, porque não há sessão de produção e criar conta seria escrever dados pessoais. Foram verificados em local pelas rondas R1–R6.

## 5. INFO conhecido (operador: regista, não bloqueia)

- **WAL com leitor aberto na hora da purga:** um leitor aberto no instante da purga (por exemplo, um `rum-analise.mjs` a meio) faz o `wal_checkpoint(TRUNCATE)` devolver `busy`, sem exceção e sem bloquear. Os bytes das linhas purgadas ficam no `rum.sqlite-wal` até à purga horária seguinte, que trunca mesmo sem linhas a apagar (patch 14). A remanência máxima é de cerca de 1 h mais a duração do leitor.
