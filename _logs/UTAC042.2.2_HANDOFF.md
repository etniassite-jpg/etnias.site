# UTAC 042.2.2 — HANDOFF (estado em 2026-12-19, ~07:05Z)

Para continuar numa sessão nova. Skill: UTAC (`Desktop/01_PROJETOS/DesafioGUT Oficial/desafio-gut/frontend/skills/utac/SKILL.md`).
Repo: `C:\Users\Moltbot\etnias-site-review-v2\etnias.site`, remoto `etniassite-jpg/etnias.site`. Conta do gh: `RamonBaretec` (write + bypass).
Ler primeiro: `_logs/UTAC042.2.2_SEG-1.md`, com a medição, os conflitos C-1..C-12 e as decisões R18 das 2 rondas (§4 e §4b).

## 1. Feito e provado

| Item | Commit / run | Prova |
|---|---|---|
| A · P-1: commit na imagem (`ARG/ENV GIT_COMMIT`); o health lê `GIT_COMMIT` primeiro (vazio dá null); o fallback de transição só corre sem a variável | `1133e3ca` | sonda local com servidor real, 9/9 casos; mutação com o código antigo: 6/9 falham (`utac042/out/u04222/probe-*.txt`). Prova no Actions com Dockerfile e compose reais, run `50453612875`: P1 pipeline=`abc1234f`, P2 recriação externa=`abc1234f`, **K1 `up -d --build` externo sem arg = null** (antes `deadbee1`), O1 imagem antiga = arquivo (resíduo declarado) |
| B · P-3a `[ -f ]` + P-3c: o teste de fumaça exige `health.commit == COMMIT` (se só o commit diverge, falha sem volta) | `cf91a6f6` | arnês `utac042/tools/u04222/harness`: 6 cenários certos; o script antigo deixava passar stale/null (`out/u04222/harness-*.txt`) |
| C · `gate-baseline` (decisão do operador, §4b) | `fec2ace1` | `scripts/gate-baseline.sh`: base passa; 7 mutações falham, cada uma no check certo; o branch `fix/dockerfile-docs-realtime` falha 5/6 (`out/u04222/gate-baseline-testes.txt`) |
| C.4 · `deploy.yml`: job `ci` (lint + gate-baseline + build + unit) e `deploy` com `needs: ci` | `9a81b508` | `ci` verde nos runs `50453721675`, `50453944767`, `50455525234` e `50456760299` |
| C.5 · vigia diária (`vigia-producao.yml` + `scripts/vigia-producao.sh`) | `a5477571` | produção real ALINHADO; 5 cenários de deriva dão DIVERGENTE, incluindo V4: health mente + preview.js do branch (`out/u04222/vigia-testes.txt`) |
| C.2 · o environment só aceita `main` (já existia, id 71367438) | — | dispatch a partir de `utac042.2.2/prova-imagem`, run `50453721675`: `ci` ✓ e depois «Branch … is not allowed to deploy to production due to environment protection rules» |
| Diagnóstico da falha no publicar.sh | `04484487` | código de erro do curl (`000e28`…), health direto no contentor, estado e memória; o log do app fica só na VPS (`deploys/<stamp>/opy-falhou.log`, 600) |
| Teste de fumaça na VPS pelo Caddy (`--resolve etnias.site:443:127.0.0.1`) | `f5109702` | arnês: ok/stale/community200/refused certos |
| **Deploy #14 VERDE** | run `50456760299`, `main`=`f5109702` | backup 037 `22M integrity_check=ok sha256 igual`; `GIT_COMMIT gravado na imagem do opy: f5109702`; teste de fumaça `1:200/200/401/f5109702`; `/api/health` = `{"ok":true,"commit":"f5109702"}`; vigia local ALINHADO (preview.js sha256 `2ec3837e…` = blob) |

### Deploys falhados no caminho (BOULDER LOOP: 3 iterações, a 3.ª verde)
1. `50453944767` (a5477571): 24 tentativas `000/000/000`, todas em timeout de 8 s, e volta automática. A causa não ficou determinada nesse run (não havia diagnóstico).
2. `50455525234` (04484487): o diagnóstico provou que **o app estava são** (healthy, 0 reinícios, health direto = `04484487`, 73 MiB, host com 14 GB livres) e que **o runner não abria TCP** para `etnias.site:443` (dns 0,2 s, conexão=0, `000e28`). A volta automática foi um falso negativo.
3. `50456760299` (f5109702): verde, com as sondas na VPS.

**Custo:** as duas voltas automáticas restauraram o banco da cópia (P-5). Perderam-se as escritas feitas entre 06:24:54 e 06:30:56 e a partir de 06:41:36, até à volta. Com o app inacessível de fora, devem ter sido poucas. **Não foi medido.**
**Achado:** às ~07:03Z, uma vigia corrida desta máquina também não conseguiu ligar ao site (health e `/entrar/` falharam 3×), e um minuto depois passou. **A ligação até ao IP público é intermitente, e não só a partir do runner.** A causa (rede/firewall/fornecedor) não foi medida.

## 2. Falta (por ordem)

1. **C.1 ruleset**: o operador aplica com `etniassite-jpg`:
   `! gh auth login -h github.com` → `! bash C:/Users/Moltbot/utac042/tools/u04222/ruleset/aplicar-ruleset.sh` → `! gh auth switch -u RamonBaretec`.
   - O JSON está em `_logs/UTAC042.2.2_ruleset.json` e em `utac042/tools/u04222/ruleset/ruleset.json`:
     - 0 aprovações;
     - checks obrigatórios `lint`, `build`, `unit` e `gate-baseline` (integration 15368), com strict;
     - deletion + non_fast_forward;
     - bypass só `{User 353929779 RamonBaretec, always}`;
     - preserva o `require_extra_approval_for_unattributed_changes: true`.
   - O script guarda `ruleset-antes.json` (com os `bypass_actors` antigos) e `ruleset-depois.json` na mesma pasta.
   - **Verificar depois:** como RamonBaretec, `gh api repos/etniassite-jpg/etnias.site/rulesets/29784472` tem de mostrar 0 aprovações, os 4 checks e `current_user_can_bypass: always`.
   - Se a API recusar `actor_type: User` num repo pessoal: PARAR e perguntar.
2. **D · 4.ª ronda do validador** (subagente read-only). Foco:
   - o ⚠️1 foi resolvido (K1 = null)?
   - o health diz o commit da imagem?
   - o C.2 bloqueia um branch de feature (run 50453721675)?
   - o ruleset está aplicado como decidido (bypass só RamonBaretec, 0 aprovações, 4 checks)?
   - a mudança da sonda para a VPS está certa?
   - o fallback O1 e a cobertura da vigia V4.

   Regra do operador: o adversário corre cada caso num servidor fresco; quem corrige é o adversário, não o construtor. Pede-se APROVADO LIMPO; se houver ressalva, tratar ou declarar.
3. **E · logs**:
   - `_logs/UTAC042.2.2_SEG-2_EXECUCAO.md` (frentes A/B/C com as provas da §1);
   - `_logs/UTAC042.2.2_SEG-3_DEPLOY.md` (os 3 deploys, a causa medida e o custo P-5);
   - `_logs/UTAC042.2_SEG-4_VALIDADOR_R4.md`;
   - atualizar `_logs/UTAC042.2_SEG-5_FECHO.md` (042.2 fechado sem ressalvas, se a R4 o permitir).

   Commit dos logs com `[skip actions]`, incluindo este HANDOFF, o SEG-1 e o `_ruleset.json`. Os untracked `_logs/UTAC042.3_SEG-1.md` e `_SEG-4.md` são da sessão paralela: commitar junto ou declarar que ficam para o 042.3. Confirmar que o `_logs/UTAC042.1_SEG-1.md` está pronto (não abrir).
4. **Branch de teste** `utac042.2.2/prova-imagem`: tem 4 commits de prova e o workflow `prova-imagem.yml`, que só existe nele. O worktree está em `C:\Users\Moltbot\utac042\wt-prova`, sem junctions, por isso pode remover-se com `git worktree remove`. Apagar o branch remoto ou deixá-lo é decisão do operador; não foi apagado.

## 3. Pendências a declarar no fecho (não tocadas)

| ID | Pendência |
|---|---|
| P-C5 | **A vigia corre num runner do GitHub.** Os runners (e esta máquina) já falharam a ligação TCP ao IP público. A vigia já tenta 3 vezes com 10 s de intervalo, mas pode dar alarmes falsos (issue aberta e fechada no dia seguinte). Se acontecer, pôr mais tentativas ou correr a sonda na VPS |
| P-rede | Causa da ligação intermitente até `etnias.site:443` (runner e máquina local). Não foi medida. Também explica a P-6 (falha de 03:20) |
| P-5 | Uma volta automática restaura o banco e perde as escritas da janela. Com a sonda na VPS, os falsos negativos de rede deixam de a disparar |
| P-res | Resíduo do fallback: imagem sem `GIT_COMMIT` (Dockerfile antigo) + compose de main ⇒ o health mostra o arquivo. A vigia só o apanha **se o preview.js diferir** (V4; R4 ℹ️N2). Tirar o fallback e o mount num UTAC futuro, depois de mais 1 deploy (o ponto de volta já tem GIT_COMMIT) |
| P-3d | Teste de regressão versionado do publicar.sh (hoje a prova é o arnês fora do repo) |
| P-gates | `gate-e2e` (Playwright) e `gate-performance` só entram no ruleset quando existirem |
| P-app | A GitHub App `etnias-automerge` não existe (404). Entra no bypass quando for criada, com o id real |
| P-audit | O `audit` não é obrigatório até ao 036.3 |
| P-dup | `deploy.yml` › job `ci` duplica os passos de `testes.yml`: mudar os dois juntos |
| P-self | Qualquer PR pode editar o próprio gate ou workflow (sem CODEOWNERS, por decisão do operador). É uma limitação do modelo «CI é o gate» |
| P-admin | Enquanto o Karuan usar a conta dona `etniassite-jpg`, o funil trava acidentes e deixa rasto, mas não trava a conta admin (C-2). Ligar `prevent_self_review` é uma decisão separada |
| HI | O Dockerfile tem mojibake em 4 comentários, já no blob da main. Não é deste UTAC |

## 4. Atualização (~07:30Z)
Ruleset aplicado (07:09:50Z) e verificado como RamonBaretec. A 4.ª ronda deu **APROVADO LIMPO** (`_logs/UTAC042.2_SEG-4_VALIDADOR_R4.md`), com ℹ️N1–N5 em SEG-5 §7. O 042.2 está fechado sem ressalvas. Falta só: decidir o que fazer ao branch `utac042.2.2/prova-imagem` e ao worktree `C:\Users\Moltbot\utac042\wt-prova`.
