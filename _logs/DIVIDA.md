# Dívida técnica registada

## UTAC 038.1a — merge do release/2026-11-30 (aberto, 19/12)

- **O que falta**: resolver 22 ficheiros / 81 blocos de conflito entre `origin/main` (2347ed80) e
  `release/2026-11-30` (8a14992f) e abrir o PR. Branch `feat/utac038.1-release` (só com o log do SEG-1).
- **Decisão do Ramon (R18, 19/12)**: em `preview/server/events.mjs` fica o da main (OPY Eventos unificado);
  OpyUI/ModalConfirme do release fica (aditivo); conflitos de UI resolvem «manter ambos».
- **Dívida derivada**: o módulo de «eventos de membro» do release (102 linhas, `eventList`/`eventDetail`/
  `eventAction`, estados pendente/aprovado/recusado) tem de ser portado para o modelo unificado num UTAC próprio.
- **Não é regressão**: a main nunca teve esse módulo.

## UTAC 038.1b — feito

- Os três `slice(-N)` (adminLog ×7, follows, conexaoLikes) corrigidos em `fix/utac038.1b-tetos`, PR #21.
- Fica para o 039/039.2: tabela própria do adminLog e teto por pessoa.

## UTAC 039.2 — dívida declarada no fecho (21/12/2026, aberta)

- **[fechada no UTAC 041] a) Amizades já partidas pelo corte antigo não são reparadas; aceitar pedido de quem já é amigo
  desfaz dos dois lados.** O corte antigo (`.slice(-200)`) era só de um lado: em produção há pares em
  que `A` tem `B` na lista e `B` não tem `A`, e o 039.2 não os repara (o `capFriends` só age em cortes
  novos). Além disso, em `preview/server/community.mjs` (caso `friend`, aceite) o teste é
  `myFriends.includes(key)` **antes** de `incoming.includes(key)`: aceitar um pedido de quem já consta
  como amigo entra no ramo do aceite e **remove dos dois lados** (efeito de alternador), apagando uma
  amizade válida. É anterior a este UTAC e simétrico, por isso não bloqueia o fecho.
  *A fazer:* contar os pares assimétricos em produção (só leitura) e decidir se o aceite passa a ser
  idempotente; reparar em UTAC próprio. Origem: SEG-4 ronda 1, achados 3 e 6; SEG-5 §5.1.
- **[fechada no UTAC 041] b) `scripts/opy-import-legacy.mjs` sem teto em `friends`.** O import escreve `friends` dos dois
  lados, mas não chama `capFriends`: pode gravar listas acima de 200. *A fazer:* chamar `capFriends` no
  fecho do import, com teste de mutação. Origem: SEG-4 ronda 1, achado 5; SEG-5 §5.2.
- **c) `CODIGO/etnias.site` (worktree local da `main`) vazio com 16 776 remoções indexadas.** Medido em
  21/12: HEAD `f80971aa` (456 commits atrás de `origin/main`), `git status --porcelain` = 16 776 linhas
  `D ` (16 776 ficheiros, 2 876 863 linhas removidas no index) e **0 ficheiros em disco**. É index
  local — nada foi empurrado. *A fazer:* decidir entre **reclonar** (mais simples e seguro) ou
  consertar (`git reset --hard`, depois de confirmar que não há trabalho local), em UTAC próprio, antes
  de reutilizar a pasta. Até lá, usar o worktree `wt-utac039.2`. Origem: SEG-5 §5.3.

## UTAC 040 — dívida consolidada (higiene, 22/12/2026; atualizada em 22/12/2026 20:15 UTC)

Registo único de dívida do projeto: é este ficheiro (`_logs/DIVIDA.md`), não um `_logs/DEBT.md` paralelo.
Cada linha diz o que falta, de onde vem e o que foi medido em 22/12/2026.

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-040-1 | ~~Aceitar pedido de quem já é amigo remove dos dois lados; pares partidos pelo corte antigo por contar~~ **RESOLVIDA**: aceite idempotente (PR #79, `d5e7472e`) e contagem de produção feita (1170 pares assimétricos em 803 contas, 22/12/2026). A reparação passa a D-041-1 | 039.2 SEG-4/SEG-5 · UTAC 041 | — | **fechada em 22/12/2026** no código; deploy por fazer à data do fecho (041 SEG-5 §3) |
| D-040-2 | ~~`scripts/opy-import-legacy.mjs` não chama `capFriends`~~ **RESOLVIDA**: o import respeita o teto de 200 dos dois lados e é idempotente acima dele (PR #79, `d5e7472e`) | 039.2 SEG-4 · UTAC 041 | — | **fechada em 22/12/2026** |
| D-040-3 | `deploy/opy/publicar.sh` só faz cópia consistente e restauro do `community.sqlite`; `payments.sqlite` e `shipping.sqlite` (também em `/data`) não têm backup nem rollback pelo script | 037 (backup/rollback) · 038.3 (unificação adiada) | alta | aberta — grep em `publicar.sh`: só `community.sqlite` |
| D-040-4 | ~~`@vercel/blob` 2.8.2~~ **RESOLVIDA**: `@vercel/blob` **3.0.0** em `preview/` (PR #74, squash `2f6cc5e5`, 22/12/2026). Teste funcional de `put`/`get`/`del` de `store.mjs` com MockAgent do undici: 10/10 em 3.0.0 **e** 10/10 em 2.8.2 (A/B pareado, mesmas chamadas e cabeçalhos) — script em `_logs/UTAC040_blob3-mock.mjs`; `npm audit` de `preview/` continua 0; `zod` 4.6.7 mantido pelo `overrides` | 036.3 · UTAC 040 · PR #74 | — | **fechada em 22/12/2026** (dependencia); deploy feito em 2f6cc5e5. **ATENCAO:** o `put`/`get`/`del` so foi provado contra MockAgent — falta validar com token real (ver D-040-20) |
| D-040-5 | OPA / Docker authz na VPS não instalado (fase 2 do R18-2) | 042.2.3 · 042.2.4 | média | aberta — decisão do operador |
| D-040-6 | `sshd` contraditório e não verificado: `sshd_config.d/50-cloud-init.conf` com `PasswordAuthentication yes` contra `00-casa-opy-hardening.conf` (`no`), `sshd_config:144` com `PermitRootLogin yes`; a ordem efetiva do `Include` nunca foi medida com `sshd -T` | 042.2.4 §pendências | alta | aberta — 043 |
| D-040-7 | Dono 501 (uid desconhecido, não root) em `/srv/casa-opy/preview` na VPS | 042.2.4 §pendências | baixa | aberta |
| D-040-8 | `mknod` ainda permitido dentro do chroot (`-a`/`-D` para `jail/in`); correção de 1 linha (`--no-devices --no-specials`), sem prova empírica (o teste pendurou no fifo) | 042.2.3 P-jail-mknod · 042.2.4 | baixa | aberta |
| D-040-9 | Resíduos V-5/V-6/V-7 do validador do 042.7.1 (baixa/informativo), registados no SEG-4 e não corrigidos | 042.7.1 SEG-4 | baixa | aberta |
| D-040-10 | Vigia das 19:15 UTC: no fecho do 038.1 a corrida agendada não conseguiu abrir o site a partir do GitHub (issue #58, fechada pela corrida seguinte). Causa não apurada | 038.2 SEG-5 §vigia | baixa | aberta |
| D-040-11 | UX residual do 038.2: som de grupo toca com outra conversa aberta; grupo silenciado mostra a mensagem nova com atraso. Mais 2 pendências antigas: o aviso push não exclui contas suspensas/desativadas; mensagem apagada logo após o envio ainda pode aparecer no resumo da conversa | 038.2 SEG-5 | baixa | aberta |
| D-040-12 | Dependências fora do CI: `public_html/nodejs` com **49 vulnerabilidades** (5 low · 7 moderate · 28 high · **9 critical**) e `games/tupan` com **1 high** (`zod`) — medido com `npm audit` em 22/12/2026. Não entram no CI enquanto estiverem vermelhas | UTAC 040 (Frente C, R18-2) | média | aberta — UTAC próprio |
| D-040-13 | Logs do UTAC 042.3 (`_logs/UTAC042.3_SEG-1.md`, `_SEG-4.md`) nunca foram commitados e **não existem** no repo, em nenhum worktree nem em nenhum branch (medido em 22/12/2026: `find` no Desktop e `git log --all -- '*UTAC042.3*'` vazios) | 038.2 handoff | baixa | aberta — se o texto existir noutro sítio, recuperar |
| D-040-14 | ~~`audit` fora dos required checks~~ **RESOLVIDA**: `audit` entrou nos required status checks do ruleset 29784472 em 22/12/2026 19:33 UTC (GET: lint, build, unit, gate-baseline, **audit**; `integration_id` 15368; aprovacoes 0; bypass 353929779/always; strict true). Aplicado com `_logs/UTAC036.3_aplicar-ruleset.sh` (guarda de estado passou: ruleset inalterado desde o 036.3). O `audit` corre em `testes.yml` e no job `ci` do `deploy.yml` (run 51156331726, ci success) | 036.3 · UTAC 040 | — | **fechada em 22/12/2026** |
| D-040-15 | Worktree principal `CODIGO/etnias.site` vazio com 16 776 remoções indexadas (HEAD `f80971aa`). **Causa de raiz (provável, UTAC 041):** `core.longpaths` desligado, o checkout no Windows morre com «Filename too long» (reproduzido num clone novo) e a pasta fica sem `.git/index`; o valor à data do clone original não ficou registado | 039.2 SEG-5 §5.3 · 041 SEG-1/SEG-4 §4 | média | aberta — clone limpo pronto em `CODIGO/etnias.site.reclone` (`core.longpaths=true`); a troca espera o fecho do `wt-utac042`, porque a pasta é o gitdir de todos os worktrees |
| D-040-16 | `web-push` 4.0.0 (PR dependabot #73) **quebra o import default**: `preview/server/push.mjs:1` faz `import webpush from 'web-push'` e em 4.0.0 o modulo nao tem export `default` (`SyntaxError: The requested module 'web-push' does not provide an export named 'default'`), derrubando os testes que carregam o servidor. O release tambem sobe `https-proxy-agent` 7.1.4→9.0.0 e mexe em jws/certificado | PR #73, run 51068825937 | media | aberta — PR nao mergeado; precisa UTAC proprio |
| D-040-17 | `node:22-alpine` → `node:26-alpine` na imagem `deploy/opy` (PR dependabot #72, 5 checks verdes em 22/12). Nao mergeado por decisao do operador: mudanca de imagem/runtime pede UTAC proprio de validacao | PR #72 | media | aberta — nao mergear agora |
| D-040-18 | PR #53 (secrets `_V2` em `deploy.yml`, `medir-vps.yml`, `monitor-authorized-keys.yml`, `verify-health-robustness.yml`): bloqueado a espera de o operador criar 6 secrets no GitHub — `TS_OAUTH_CLIENT_ID_V2`, `TS_OAUTH_SECRET_V2`, `DEPLOY_SSH_HOST_V2`, `DEPLOY_SSH_USER_V2`, `DEPLOY_SSH_KEY_V2`, `DEPLOY_SSH_KNOWN_HOSTS_V2`. O `audit` do PR falhou em 21/12 por causa do zod (5 vulnerabilidades), ja resolvido pelo override | PR #53 (042.7.7b) | alta | aberta — bloqueada no operador |
| D-040-19 | PR #2 (Jogo da Onca no menu, `public_html/assets/opy/bootstrap.php`): **CONFLITANTE/DIRTY** (aberto em 17/12, +10/-2, 1 ficheiro). O menu de main ja tem um item nativo `jogos` («Tupan, Papagaio, Caninde e jogos dos povos») entre Coleta e Sobre, e o PR apontava para um URL externo `https://tupi-guarani-play-hub.lovable.app/`. Provavelmente obsoleto | PR #2 | baixa | aberta — decidir com o operador (recomendacao: fechar como obsoleto) |
| D-040-20 | **`@vercel/blob` 3.0.0 sem validacao contra o Blob real.** O teste do 040 correu com `MockAgent` do undici (sem rede, token falso) porque nao ha `BLOB_READ_WRITE_TOKEN` nesta maquina; a suite do CI usa o modo local de `store.mjs` (`OPY_LOCAL_DATA_DIR`), por isso o caminho `put`/`get`/`del` com `access: 'private'` e `ifMatch` contra `https://vercel.com/api/blob` nunca correu em 3.0.0 com token a serio. *A fazer:* com um store de homolog (ou o de producao em leitura+escrita controlada), correr `saveMedia` -> `readMedia` -> `deleteMedia` e um `transact` (put condicional) e confirmar `etag`/`ifMatch`; se falhar, reverter para 2.8.2 (pin no `preview/package.json` + deploy). Ate la o 3.0.0 fica em producao (2f6cc5e5) com o A/B de cabecalhos como unica prova | PR #74 · UTAC 040 (pedido do operador, 22/12) | media | aberta — precisa `BLOB_READ_WRITE_TOKEN` (homolog ou Vercel CLI) |

## UTAC 041 — dívida declarada no fecho (22/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-041-1 | **1170 pares de amizade assimétricos em produção** (803 contas; 3301 pares mútuos; nenhuma conta acima de 200). Apurar a origem antes de reparar: o corte antigo é a causa conhecida, mas não está provado que explique todos. Decidir entre completar o lado em falta ou remover o que sobra | 041 SEG-5 §2 | média | aberta — decisão do operador e UTAC próprio |
| D-041-2 | `scripts/opy-contar-amizades-assimetricas.mjs` pode dar zero falso: `kv_root` inválido e valores que não são lista não entram em `linhas_invalidas`; o fallback não é por coleção. Não afetou a medição de 22/12 | 041 SEG-4 §3 | baixa | aberta |
| D-041-3 | 7 mutantes vivos nos testes do 041: par aceite no fim da lista do outro, destinatário e envio do aviso «Amizade aceita», `--amostra 0` no `medir-vps.yml`, `readOnly`, `query_only`, fallback `kv_root` | 041 SEG-4 §2 | baixa | aberta |
| D-041-4 | `capFriends` (`preview/server/caps.mjs`) com duplicados na lista pode deixar a amizade pela metade; anterior ao 041. Em produção há 0 duplicados (22/12) | 041 SEG-4 §3 | baixa | aberta |

## UTAC 042 — dívida declarada no fecho (22/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-042-1 | **`readCore` implementado, testado e com paridade confirmada, mas não ativado nas rotas**: é mais lento do que a memória nos volumes atuais (listas completas, medição local p50: contas 0,1 → 21 ms; posts 0,1 → 35 ms). Reavaliar apenas se o volume de dados crescer 10 vezes | 042 Fase 2, medição | baixa | aberta — não ativar (decisão do operador) |
| D-042-2 | **Ganho parcial na página inicial** (PR #89, merge `5e9b6419`): 36% em conta nova, mas 26–28% em conta muito ativa, abaixo da meta de 30%. p50 em PC local com dados sintéticos; não medido na VPS. A otimização está aplicada; o pior cenário requer reavaliação de arquitetura | 042 PR #89 | baixa | aberta |

## UTAC 046 — dívida declarada (22/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-046-1 | Um push que mexa em `.github/workflows/` não é revertido: o `GITHUB_TOKEN` não tem esse âmbito e a issue diz «POR REVERTER» (provado, issue #110). Token dedicado (`GUARDIAO_TOKEN`) adiado por decisão do operador | 046 SEG-2 | média | aberta |
| D-046-2 | Governança de contas: a restrição por identidade não é viável neste repositório. Mitigação em duas camadas: assinatura do operador fixada em caminhos privilegiados, e governança fora do alcance do admin do repositório. Detalhe fora do repositório, por ser público. **049 (23/12/2026):** a assinatura passou a obrigatória e o deploy exige aprovação no ambiente `production` (dois aprovadores; ver D-046-17); a governança por organização foi adiada (D-046-17) | 045 · 046 | alta | aberta — risco aceite pelo operador |
| D-046-3 | O `guardiao-testes` conta asserts e marcas; não avalia o que valem. Trocar um assert forte por um fraco, ou alterar a condição de um `skip` que já existia, não é detetado. Trava o descuido e o atalho comum; não substitui a revisão | 046 SEG-1/SEG-3 | baixa | aberta |
| D-046-4 | Quem administra o repositório pode alterar o ruleset enquanto não existir a camada de governança. A assinatura (D-046-2) está implementada no PR #114, por integrar e por ativar. **049 (23/12/2026):** a assinatura está integrada e ativa, mas não impede alterações às definições do repositório | 046, correção de rota | alta | aberta — risco aceite pelo operador |
| D-046-5 | Uma chave pública fixada dentro do repositório tem a proteção que o repositório tiver. Depende de D-046-4 | 046, correção de rota | média | aberta |
| D-046-6 | Sem plano de recuperação, perder a chave de assinatura bloqueia a escrita em caminhos privilegiados. Plano escrito (duas chaves, uma offline); não ativar antes de testar a de reserva. Em 23/12 há uma chave fixada; falta a de reserva. **049 (23/12/2026):** a assinatura passou a obrigatória ainda sem chave de reserva. Se a chave se perder, `tests/**` (alterados ou apagados), `deploy/**` e os workflows só mudam com o bypass do operador. **MITIGADA (23/12/2026):** o operador criou uma chave de reserva protegida por senha, e a parte pública está em `deploy/allowed-signers`. O guardião com duas chaves foi ensaiado localmente com chaves temporárias; a de reserva ainda não assinou nenhum PR real | 046, correção de rota | baixa | **mitigada em 23/12/2026** |
| D-046-7 | A assinatura fica limitada a `tests/**` (alterados ou apagados), `.github/workflows/**`, `scripts/guardiao-ci.mjs` e `deploy/**`. Os módulos do servidor ficam com `guardiao-criticos` e `guardiao-palavras`, sem assinatura. Reavaliar se houver nova regressão neles | 046, decisão do operador | baixa | aberta |
| D-046-8 | ~~Os checks `guardiao-*` ainda não são obrigatórios no ruleset 29784472~~ **RESOLVIDA**: o ruleset exige `guardiao-testes`, `-criticos`, `-palavras` e `-guarda` (lido em 23/12/2026) | 046 SEG-4 · 044 SEG-1 | — | **fechada em 23/12/2026** |
| D-046-9 | **Na `main` a reversão automática não acontece:** o ruleset recusa o push do GitHub Actions (GH013, issue #100). Na `main` o guardião só avisa. Dar-lhe bypass foi recusado pelo operador. **049 (23/12/2026):** sem alteração | 046 SEG-2 | média | aberta — risco aceite pelo operador |
| D-046-10 | ~~O PR #95 (`a5af0af8`) mudou `preview/server/community.mjs` sem testes~~ **RESOLVIDA**: 10 testes em `tests/opy/utac044-jogos-feed.mjs` (PR #118, `42fc0c67`), por decisão do operador. A issue #100 pode ser fechada | 046 SEG-2 · 044 SEG-4 | — | **fechada em 23/12/2026** |
| D-046-11 | O `guardiao-guarda` só cobre os ficheiros dos guardiões, não os outros workflows de CI, e em PRs os workflows correm na versão do próprio PR. Mudanças em `.github/workflows/` pedem revisão do operador | 046 SEG-3 | média | aberta |
| D-046-12 | O `guardiao-assinatura` corre com `pull_request`, ou seja, na versão do workflow que vem no PR. Só `pull_request_target`, que o dono do repositório tem de autorizar, resolve isto. Não tornar obrigatório antes. **049 (23/12/2026):** tornado obrigatório por decisão do operador, com esta limitação conhecida | 046 SEG-5 | alta | aberta — risco aceite pelo operador |
| D-046-13 | ~~O ruleset ainda permite `squash` e `rebase`, que perdem as assinaturas. Retirar ao ativar o `guardiao-assinatura`~~ **RESOLVIDA**: o ruleset só permite merge commit (049, relido em 23/12/2026) | 046 SEG-5 | — | **fechada em 23/12/2026** |
| D-046-14 | Uma aprovação abandonada pode ser reapresentada noutro PR durante 30 dias, só para o conteúdo aprovado | 046 SEG-5 | baixa | aceite |
| D-046-15 | Com `[skip ci]` na mensagem do commit, o check pode não correr em vez de reprovar (não testado). Deixa de importar quando for obrigatório | 046 SEG-5 | baixa | aberta |
| D-046-16 | Run B do UTAC 046 correu só em `ver`; `aplicar` nunca executado; scripts removidos pela higiene #117 (recuperáveis em `4bd256f9`). A VPS mantém donos 501, rsync sem timeout, sshd `50-cloud-init` e resíduo, medidos em 23/12/2026 antes do deploy de `42fc0c67`. Esse deploy já envia com `--chown=root:root`: contar de novo os donos antes de aplicar. Retomar via SSH direto ou novo UTAC. Ver D-040-6, D-040-7 e D-040-8 | 046 Run B · 044 SEG-5 | média | aberta — operador |

## UTAC 044 — dívida declarada no fecho (23/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-044-1 | Botões `+` e `−` do mapa do `/guardiao/` acima do alvo de 200 ms: INP p95 dos controlos de 344 ms (local, CPU 4x, dados sintéticos). Causa medida: o layout do SVG a cada quadro da animação do zoom, não as texturas | 044 SEG-2 | baixa | aberta |
| D-044-2 | A9 (tamanho da página inicial com sessão) não medido; comando corrigido disponível em `_logs/UTAC044_SEG-5_FECHO.md`; medir em sessão futura com Ctrl+Shift+R e sessão logada. Acima de 1 MiB, abrir otimização | 042.1 A9 · 044 SEG-5 | baixa | aberta — operador |
| D-044-3 | O conteúdo de «Denunciar» chega mais tarde do que antes (+50 a +414 ms, em três medições locais com ruído grande), embora o toque responda logo. Medir num telemóvel real | 044 SEG-2 e validador | baixa | aberta |
| D-044-4 | `turiawara_score_save` com um `matchId` já visto termina antes de olhar para `manualShare`: se o jogo gravar o recorde e depois partilhar com o mesmo `matchId`, a partilha não aparece. Falta confirmar com o código do jogo | 044 SEG-4 | baixa | aberta |

## UTAC 049 — dívida declarada no fecho (23/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-046-17 | Camada 2 completa (repositório numa organização cujo único dono é o operador) adiada por decisão do operador. A proteção atual é o ruleset com 10 checks, assinatura incluída, e o deploy passa por dois aprovadores no ambiente `production` — `RamonBaretec` (353929779) e `etniassite-jpg` (245704256), `prevent_self_review: false`, sem bypass de admin; a conta `etniassite-jpg` continua admin. O gate de deploy é humano por decisão, não barreira contra a conta dona do repositório; o controlo dirigido à IA é o `guardiao-assinatura`. Correção de 23/12/2026 (049 · 048): retirar `etniassite-jpg` dos aprovadores travava o humano e não a IA. Retomar se a relação de confiança mudar ou se as definições forem alteradas sem aviso | 049 SEG-1 · 048 | alta | aberta — adiada pelo operador |

## UTAC 050 — dívida declarada (23/12/2026, frente A: baseline)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-050-1 | **LCP autenticado acima de 2,5 s no local**: 5,7–6,4 s em `/`, 5,8–6,1 s em `/guardiao/`, 5,8–6,0 s em `/chat/` (Slow 4G 1,6 Mbps, CPU 4x, cache fria, 390×844, 3 séries). 521 KiB são o `/assets/preview.css` (533 362 B) que o servidor local não comprime e a produção serve em 111 923 B (zstd, 109,3 KiB). Com o CSS fora (peso ~364–473 KiB, layout quebrado) a home fica em 3,6–3,7 s e o `/guardiao/` em 1,3–1,4 s. Produção não medida (exige sessão; conta sintética em produção é proibida) | 050 SEG-1 §3 e §4 | alta | aberta — exige RUM ou sessão autorizada |
| D-050-2 | **Proxy de INP da home 600–1 008 ms** (local, CPU 4x, 3 séries), contra 48–80 ms no `/guardiao/` e 144–184 ms no `/chat/`. É máximo de `event.duration` de um toque, não INP. D-044-1 (controlos do mapa, 344 ms) segue aberta | 050 SEG-1 §3b | média | aberta |
| D-050-3 | Lighthouse não fecha `/`, `/sobre/` nem o desktop em local autenticado (`NO_NAVSTART`; 4 artefactos falhados guardados, número de tentativas não verificável); só `/guardiao/` fechou (perf 34, LCP 7,96 s, TBT 4 182 ms, em máquina ~1,8× mais lenta que o baseline de produção) | 050 SEG-1 §3a | baixa | aberta — método |
| D-050-4 | `/sobre/` local: 1 erro de consola `404` nas três séries, não reproduzido numa visita isolada, URL não capturado; a linha tem 0 KB e 632–888 ms de LCP (CLS 0 a 0,002), incoerentes entre si | 050 SEG-1 §3b | baixa | aberta |
| D-050-5 | D-044-2 (tamanho da página inicial com sessão, alvo 1 MiB) continua sem medição em produção; esta ronda mediu só local (961 KiB com o CSS não comprimido, 364 KiB sem ele) | 050 SEG-1 §5 | baixa | aberta |
| D-050-6 | O servidor local não comprime estáticos acima de 512 KiB (`STATIC_CACHE_MAX_FILE_BYTES` em `scripts/opy-preview-server.mjs:25`; saída por `createReadStream` em `preview/server/files.mjs`), ao contrário do proxy de produção. Medição local que inclua `preview.css` fica inflada em ~412 KiB | 050 SEG-1 §3c | baixa | aberta — ambiente de medição |

## UTAC 051 — dívida declarada (24/12/2026, só análise)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-051-1 | **O feed da home não desenha em rede lenta**: `ReferenceError: liveUi is not defined` em `render()` (`preview.js:2498`), porque o `live.js` carrega depois. Acontece na primeira visita (cache vazia) em rede lenta ou de escritório. Medido em local: 3G com CPU 1x 11/11, com CPU 4x 2/3 numa série e 0/3 noutra; escritório (HTTP/1.1) 3/5. Não recupera sozinho; com a cache feita, recarregar resolve (6/6 em 3G). No código desde 08/11/2026 (`502f737e`) | 051 AUTOPSIA §3 · PROJECAO §3 | **alta** | **resolvida no UTAC 052** (24/12/2026): 10 de 10 cargas com feed em 3G e em rede de escritório |
| D-051-2 | A tela de abertura cobre o feed até 8 s em cada carregamento da home, até a pessoa a desativar | 051 AUTOPSIA §4 | média | **resolvida no UTAC 052** (24/12/2026): uma vez por dia, com «Não mostrar novamente» |
| D-051-3 | As fases 1 a 3 não levam o Slow 4G a 2,5 s nem ajudam o telemóvel antigo: falta partir o `preview.js` | 051 PROJECAO §2 | média | aberta — UTAC de arquitetura |
| D-051-4 | O RUM não regista cargas em que o feed não aparece, e o LCP delas parece bom | 051 TRADEOFFS §1 | média | aberta — muda a recolha de dados (LGPD) |
| D-051-5 | Abrir o menu custa 216 ms (CPU 4x) e 496 ms (CPU 8x), mais de metade layout forçado no `opy.js` | 051 CENARIOS §3 | baixa | aberta |
| D-051-6 | Corrige D-050-2: os 600–1 008 ms da home vinham de tocar num botão tapado pela abertura | 051 CENARIOS §3 | baixa | aberta — substituir pela medição do 051 |

## UTAC 052 — dívida declarada (24/12/2026)

| ID | Descrição | Origem | Severidade | Estado |
|---|---|---|---|---|
| D-052-1 | O `preview.js` está a 18 B do limite de 400 000 B do `gate-baseline`: a próxima mudança tem de libertar bytes ou partir o ficheiro (D-051-3) | 052 SEG-0 | média | aberta |
| D-052-2 | Primeira visita em 3G com LCP de 5,0 s: o feed aparece sempre, mas não mais depressa | 052 MEDICAO §3 | média | aberta — depende da D-051-3 |

## UTAC 055, 057 e 058 — dívida fechada (25/12/2026)

Cada linha vale a partir do merge e do deploy do respetivo PR. Detalhe e testes: `_logs/UTAC058_SEG-1.md`.

| ID | Descrição | Origem | Estado |
|---|---|---|---|
| D-055-1 | Crédito do OpenStreetMap (ODbL) ausente do rodapé do mapa | 055 | fechada — PR #142 |
| D-057-1 | Projeção do histórico de denúncias | 057 | fechada — PR #141 (`3e4328cb`) |
| D-057-2 | Excluir um registro de campo não retirava a publicação dele | 057 | fechada — PR #142 |
| D-057-3 | Registro de campo publicado antes da curadoria | 057 | fechada — PR #142 |
| D-057-4 | Exportação e eliminação de conta não cobriam o Guardião nem os jogos | 057 | fechada — PR #142 |
| D-057-5 | Página do Guardião não seguia o cofre do painel de curadoria | 057 | fechada — PR #142 |
| D-057-6 | Script de medição de terceiros no Mercado sem consentimento | 057 | fechada — PR #142 |
| D-057-7 | Jogo noutro domínio aberto com dados da conta | 057 | fechada — PR #142 |
| D-057-8 | Jogos sem arquivo de licença | 057 | fechada — PR #142 |
| D-058-1 | Encaminhamento de ocorrências por território ainda não aprovado | 058 | fechada — PR #142 |
| D-058-2 | Alcance da liderança ao excluir registros e comentários | 058 | fechada — PR #142 |
| D-058-3 | Permissão exigida para remover território | 058 | fechada — PR #142 |
| D-058-4 | Campos servidos no mapa de territórios | 058 | fechada — PR #142 |
| D-058-5 | Campos servidos na lista de contas da liderança | 058 | fechada — PR #142 |

## UTAC 059 — dívida fechada (25/12/2026)

PR #145 → `628481be`, no ar. Detalhe e testes: `_logs/UTAC059_SEG-1.md`.

| ID | Descrição | Origem | Estado |
|---|---|---|---|
| D-059-1 | Aviso geral de registro de campo saía antes da curadoria | 059 | fechada — PR #145 |
| D-059-2 | Conteúdo e destinatários do aviso de ocorrência aprovada | 059 | fechada — PR #145 |
| D-059-3 | Aviso continuava visível depois de o registro deixar de estar aprovado | 059 | fechada — PR #145 |
| P-1 | Vacina: INP de abrir o menu | 053 | ativa no check `performance` — PR #145 |
| P-2 | Vacina: INP de curtir | 053 | ativa no check `performance` — PR #145 |
| P-3 | Vacina: tempo de voltar ao Início | 053 | ativa no check `performance` — PR #145 |
| P-4 | Vacina: tempo de abrir a Conexão | 053 | ativa no check `performance` — PR #145 |
| P-5 | Vacina: LCP e CLS da primeira visita ao Início | 053 | ativa no check `performance` — PR #145 |

O check `performance` ainda não consta dos obrigatórios da main.

## Auditoria pré-existente

- `tests/opy/lgpd.mjs` › «páginas legais são públicas…» falha em `origin/main` sem `preview/dist` exportado.
