# UTAC042.6.1 — Validador adversarial, ronda 4 (PR #30, 8256b9aa)

- **Alvo:** `origin/utac042.6/rum` HEAD `8256b9aa`, com os patches 08/09/10 da R3 já aplicados. Validado na R3: `1648be81`. Base: `1de30fac`. **Durante a R4 o alvo mudou:** o autor empurrou `46bdbb63`, um merge de `origin/main` `f842df8c` (PR #34: Web Push de chamadas, `sw.js` v65). Confirmei que a árvore de `46bdbb63` é **idêntica** à do meu ensaio de merge, que também validei (`ae0cdb60`, achado 5).
- **Setup:** criei o worktree `wt-utac042.6.1-val4`, detached em 8256b9aa. Copiei os node_modules com `robocopy /E /XJ`: 1561 + 123 ficheiros, 0 reparse points criados. Fiz o export com `php scripts/export-opy-preview.php` (PHP 8.2), como no CI. No fim apaguei só o link de ficheiro `tests/node_modules` com `[System.IO.File]::Delete` e corri `git worktree remove --force`. O node_modules real ficou intacto (1561 / 123), e o `git status` estava limpo antes da remoção.
- **Servidores:** usei um servidor fresco por caso, com pasta `dados-N`, `http*` ou `backup` nova e vazia. As portas foram 8171–8192, sempre com `OPY_STORAGE_ENGINE=sqlite` e o segredo aleatório só no env. Só a sonda da cota reinicia sobre a mesma pasta, como na R3. Usei só dados sintéticos (`@example.invalid`, 203.0.113.x, 2001:db8::, 10.x em processo). Os servidores estão todos parados por PID: nada escuta em 8160–8199 e não sobra nenhum `node` do validador nem nenhum Chrome headless. Não toquei em produção, na VPS nem no GitHub, e não fiz commits. O ensaio de merge foi `--no-commit` no worktree detached e terminou com `git merge --abort`.
- **Ambiente:** Windows 11, Node 24.14.1 (o CI usa Node 22), Chrome com puppeteer-core 26.3 a 412×915 isMobile/hasTouch.
- **Evidência nesta pasta:**
  - navegador: `browser-permitir.txt`, `browser-ligar.txt`, `browser-config.txt`, `browser-textos.txt`, `browser-*-com-patch11.txt`, `sonda-privacidade-envia.txt`. O `browser-ligar-tentativa1.txt` falhou por um erro do meu script, que carregou Enter em «Saiba mais»; mantenho-o por transparência.
  - sondas: `sondas-remanencia-r4*.txt`, `sondas-http*.txt`, `sondas-cota.txt`, `sondas-unidade.txt`, `purga-timer.txt`, `backup-restauro.txt`, `readme-tar.txt`, `sonda-429-ip.txt`, `sonda-truncate-leitor.txt`
  - gates e merge: `gates.txt`, `merge-ensaio.txt`, `patches-apply-check.txt`
  - mutantes: `mutantes.txt`, `mutantes-com-patch11.txt`
  - suítes: `suite-*.tap`, `suites-resumo.txt`
  - scripts: `mutar4.mjs`, `sondas-remanencia-r4.mjs`, as cópias da R3 sem alterações (`sondas-http-r1.mjs`, `sondas-cota.mjs`, `sondas-unidade.mjs`, `purga-timer.mjs`, `backup-restauro.mjs`), `..\tools\u04261v4-rodape.mjs` e `..\tools\u04261v4-dbg-priv.mjs`

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | MENOR | **Teclado: o foco perde-se a seguir a qualquer escolha no aviso.** O patch 08 leva o foco para «Agora não» quando o aviso é reaberto pelo rodapé (`browser-ligar.txt` C2), mas depois da escolha o aviso sai e o foco cai no `<body>` (C1, C4, C5: `"tag":"BODY"`). Quem usa teclado ou leitor de ecrã recomeça no topo da página: são precisos 19 Tabs para voltar ao rodapé, que acabou de mudar de estado. É uma falha de WCAG 2.4.3. O consentimento está certo; só o percurso do teclado fica mau. | `11` |
| 2 | MENOR | **Testes: 8 mutantes reais sobrevivem no código dos patches 08 e 10.** Estão na tabela abaixo:<br>**M05:** toques repetidos em «(ligar)» criam 2 avisos.<br>**M06:** sem foco no aviso reaberto.<br>**M07:** o foco vai para «Permitir» em vez de «Agora não».<br>**M20/M21:** `secure_delete` retirado ou a OFF.<br>**M22:** `secure_delete=FAST`, que deixa os bytes nas páginas da lista livre (`sondas-remanencia-r4-fast.txt` caso 3: `"db":true`).<br>**M23/M24:** a linha do tar manual do README perde a exclusão ou o `*`.<br>Nenhum teste fixa o patch 10. | `11` (mata os 8) |
| 3 | INFO | **Leitor de ecrã:** quando o aviso reabre, o foco chega a «Agora não» sem descrição (`description: null`, `browser-ligar.txt` C2). O texto do aviso, que diz o que se mede e o prazo, não é lido sem navegar para trás. | `11` (`aria-describedby`; Chrome: `description` = texto do aviso) |
| 4 | INFO | **Remanência no `-wal`.** Com `secure_delete=ON`, o **rum.sqlite** fica a zero depois do checkpoint, também nas páginas inteiras libertadas: `"db":false`, contra `"db":true` no controlo positivo com OFF. Mas o servidor só faz o checkpoint automático (PASSIVE), que não trunca o WAL. Por isso a cópia anterior da página com as linhas purgadas fica no **rum.sqlite-wal**: a purga da hora h reescreve a página, a de h+1 apaga as linhas, e a cópia feita em h continua lá. Fica até o WAL dar a volta: aqui bastaram 12 envios num WAL de 10 frames; em produção ~1 ciclo de ~1000 frames, conforme o tráfego. Também fica se o processo for morto sem fechar o banco (`sondas-cota.txt` 4: o -wal de 4,1 MB fica depois do SIGTERM no Windows). As linhas não têm identificador e o «apagados em 90 dias» é verdade no banco. | `12` (opcional) |
| 5 | INFO | **A main avançou e o alvo mudou durante a R4.**<br>• Em 8256b9aa, `sw.js` está em `v64`, que era a main anterior (`2e6f5844`). A `origin/main` `f842df8c` já tem `v65`, por isso o requisito «sw.js v64 = origin/main» já não vale para 8256b9aa.<br>• O `git merge-tree` dá **conflito** em `preview/page.php` (linha do ramo app): a main sobe `calls.js?v=20261219v1→20261220v1` e o PR sobe `rum.js?v=`.<br>• O autor resolveu com o merge `46bdbb63`, cuja árvore é igual à do meu ensaio (que junta os dois `?v=`).<br>• Nessa árvore: suíte completa 380 · 367 · 4 (só as conhecidas), rum 39/39, bundle «igual», `sw.js` v65 igual à main, preview.js 394 852 B. | — |
| 6 | INFO | A `/privacidade/` e a `/termos/` não carregam o `rum.js` (`OpyRum` ausente, 0 envios; `sonda-privacidade-envia.txt`). O texto diz «ao sair de cada página», mas nestas duas não se mede nada: mede-se menos do que se anuncia, nunca mais. | — |
| 7 | INFO | Os únicos `console.error` são a CSP a bloquear o `<style>` inline do `legal.php` na `/privacidade/` e na `/termos/`. Isto já existe na base `1de30fac` e na main, e não vem do rum.js: `cspRum: []` em todos os passos, e não houve `pageerror`. | — |
| 8 | INFO | Herdados sem mudança: o aviso resume «Só tempos…» (R2 #10); o aviso cobre o rodapé enquanto não tem resposta (R3 #8); `movel` e `midia_pedidos` não são ditos (R3 #10); o busybox está verificado pela fonte (R3 #6). | — |

Nota de método: tal como na R3, o evento `request` do puppeteer não vê o beacon do unload. A prova é a **linha no rum.sqlite**, sempre com um controlo positivo.

## Vereditos 1–5

**1. Patch 08 no Chrome real (412×915): CUMPRE** (com os achados 1 e 3). Corri 4 casos, cada um num servidor fresco.
```
permitir  A1 nunca perguntado {"rodape":"…desligada (ligar)","ls":null,"avisos":1,"cls":0,"clsRum":0,"cspRum":[]} · rum.sqlite antes de qualquer envio: false
          A2 «Permitir» no aviso → MESMA página {"rodape":"Medição de desempenho: ligada (desligar)","ls":"sim:rum-v1","avisos":0}
          A3 toque no rodapé (desligar) → {"rodape":"…desligada (ligar)","ls":"nao"} · beacons ao sair 0 · linhas 0 · rum.sqlite existe: false
          B+ CONTROLO POSITIVO «Permitir» + sair: beacons 1, linhas 1 (entrar)
          B1/B2 teclado: 19 Tabs até ao rodapé, Enter retira → "ls":"nao", foco no rodapé, beacons 0, linhas novas 0
ligar     C1 «Agora não» (Enter) → "ls":"nao" · C2 Enter em «(ligar)» → "avisos":1,"ls":"nao", foco {"texto":"Agora não","noAviso":true}
          C3 Enter de novo + 3 cliques em «(ligar)» → "avisos":1 · beacons ao sair com o aviso aberto e sem escolha: 0
          C4 «Agora não» no aviso reaberto → "ls":"nao", linhas 0 · C5 Tab→«Permitir» (1 Tab), Enter → "ls":"sim:rum-v1","rodape":"…ligada (desligar)"
          C1/C4/C5 foco depois da escolha: {"tag":"BODY"}  ← achado 1
          D «nao» ao carregar → «(ligar)» sem escolha: beacons 0 · «(ligar)»→«Permitir»: beacons 1, linha nova 1 (entrar)
config    E (conta sintética, /configuracoes/): «Permitir» no aviso → {"toggles":1,"checked":true} na mesma página; interruptor off/on/recarregar coerentes
          F: «Agora não» no aviso → {"checked":false,"ls":"nao"}; ligar pelo interruptor → "sim:rum-v1"; sempre 1 só #opy-rum-toggle
CLS 0 e clsRum 0 (layout-shift atribuído a aviso/rodapé) em todos os passos · cspRum [] · pageerror nenhum · servidor sem erros
```
**Confronto dos textos servidos com o comportamento (L6),** a partir de `browser-textos.txt`. O `rum.js` servido é igual ao ficheiro.

| Texto servido | Comportamento medido |
|---|---|
| Rodapé «Medição de desempenho: ligada (desligar)» | Desliga logo: `nao`, 0 beacons, 0 linhas (A3, B2). |
| Rodapé «…: desligada (ligar)» | Reabre o aviso sem gravar nada. Só «Permitir» liga (C2–C5, D). |
| /privacidade/ «tocar em «Permitir» no aviso de medição (ou ligar em Configurações > Seus dados e privacidade)» | São os 2 únicos caminhos para consentir. O título do cartão é «Seus dados e privacidade (LGPD)» (E). |
| /privacidade/ «retirar … no mesmo lugar ou, sem conta, no rodapé da página de entrada («Medição de desempenho»): o envio para na hora» | Rodapé: 0 beacons na própria página. Interruptor: igual. O nome no texto é o prefixo do rótulo. |
| /privacidade/ «ao sair de cada página» | Vale onde o rum.js carrega. A /privacidade/ e a /termos/ não o carregam (INFO 6). |
| Aviso «… Apagamos em 90 dias.» e interruptor «… apagado em 90 dias». | A purga corre de hora em hora (veredito 3, E). Os bytes saem do banco; no -wal ficam até o WAL dar a volta (INFO 4). |

**2. Patch 10 (`secure_delete=ON`): CUMPRE no rum.sqlite** (com o INFO 4 no -wal). As sondas correm em processo e comparam com o controlo positivo OFF (`sondas-remanencia-r4*.txt`).
```
                                               ON (HEAD)            OFF (controlo +)      FAST (M22)
1 linha 91 d, purga, checkpoint TRUNCATE      db false wal false    db TRUE               db false
2 purga h (A) + h+1 (B), checkpoint PASSIVE   db false wal TRUE     db TRUE  wal TRUE     db false wal TRUE   → sai do -wal após 12 envios
3 120 linhas velhas (3 páginas livres)         db false             db TRUE               db TRUE  ← FAST não é equivalente
com patch 12: caso 2 logo após a purga → db false, wal false, walBytes 0 · leitor concorrente em transação: purga ok, sem exceção
```
O resto do que o patch 10 podia ter afetado continua certo:
- **Banco criado só no 1.º envio:** sem envio não há ficheiro (A1, A3, `sondas-cota` 0/1, `purga-timer`: 165 s → `[]`, e o 1.º envio cria-o). `purgeRum` sem banco devolve `[0,false]` (`sondas-unidade` B).
- **Teto:** `{"204":1999}` mais 1 de 2048 B dão 2000 linhas. A 2001.ª e a 2002.ª dão `429/RA3600`. Depois de reiniciar na mesma hora, 5 envios dão `429/RA3600` e ficam 2000 linhas.
- **EBUSY no Windows:** não aparece. As pastas das suítes e das sondas foram apagadas.

**3. Patch 09 e regressão de tudo o que a R1–R3 verificou: sem regressão.**
```
consentimento obrigatório: semConsent 400, consentimentoObjeto 400 · opt-out: veredito 1 · PII nos bytes (banco+WAL+SHM): [] (C1, cota vivo e parado)
Origin outro/sem/null/sufixo 403 (Host+Origin forjados 204, INFO R1) · 2048 B 204 / 2049 B 413 · por IP: 30×204 + 429/RA600 (sonda corrida com 11+12 no worktree; o caminho do limite por IP não muda) · global 429/RA3600
purga 90 d: E 156 s → 1 linha (91 d sai, 89 d fica) · /64: 30/40
backup (opy-backup.sh, GNU tar 1.35 e bsdtar 3.8.9 executados): rum.sqlite* fora, nada mais em falta; restauro: health 200, login 200/401, rum.sqlite só no 1.º envio
README linha 99 (patch 10) com GNU tar: lista sem rum.sqlite*, com community/payments/shipping/mídia/session-secret/video-jobs
page.php: rum.js?v=20261220.3 ×2 · gerar-entrar-bundle --verificar: igual/igual (exit 0) · preview.js blob 394 852 B, folga 5 148 B (inalterado desde 1648be81)
sw.js: v64 em 8256b9aa (main anterior); origin/main v65 → ver achado 5; na árvore de 46bdbb63: v65 = main
```

**4. Mutantes:** corri 23 contra o HEAD, cada um contra os 12 ficheiros `tests/opy/rum*.mjs`. Para os do `page.php` corri também o gate do bundle. Restaurei o ficheiro depois de cada mutante e o `git status` ficou limpo (`mutantes.txt`). Com o patch 11 voltei a correr os 8 vivos, mais 5 mutantes do código novo e 3 de controlo (`mutantes-com-patch11.txt`).

| ID | Mutante | HEAD | com 11 |
|---|---|---|---|
| M01 | `escolher()` não chama `sincronizar()` | morto | — |
| M02 | rótulo invertido | morto | morto |
| M03 | «(ligar)» consente sozinho | morto | morto |
| M04 | `banner(true)` ignora `deNovo` | morto | — |
| M05 | sem guarda contra um 2.º aviso | **vivo** | morto |
| M06 | sem foco no aviso reaberto | **vivo** | morto |
| M07 | foco inicial em «Permitir» | **vivo** | morto |
| M08 | desligar no rodapé reabre o aviso | morto | — |
| M09 | Configurações não sincroniza | morto | morto |
| M10 | Configurações sincroniza invertido | morto | — |
| M11 | rodapé sem rótulo inicial | morto | — |
| M12 | «nao» aparece como «ligada» | morto | — |
| M13 | o aviso volta em todas as páginas | morto | — |
| M14 | «(ligar)» depois de «nao» desliga | morto | — |
| M15 | sincronização assíncrona | morto | — |
| M20 | sem `secure_delete` | **vivo** | morto |
| M21 | `secure_delete=OFF` | **vivo** | morto |
| M22 | `secure_delete=FAST` | **vivo** (não é equivalente: deixa bytes na lista livre) | morto |
| M23 | README sem `--exclude` | **vivo** | morto |
| M24 | README `rum.sqlite` sem `*` | **vivo** | morto |
| M25 | `?v=` antigo no ramo do /entrar/ | morto (gate do bundle «DIFERENTE»; o `gate-baseline.sh` do CI corre-o) | — |
| M26 | o backup exclui também o payments.sqlite | morto (teste do 09) | — |
| M27 | Retry-After global = 60 | morto (teste do 09) | — |
| R01 | [11] o foco não volta ao rodapé | — | morto |
| R02 | [11] o foco salta para o rodapé também no 1.º aviso | — | morto |
| R03 | [11] sem `aria-describedby` | — | morto |
| R04 | [11] o rodapé não fica como invocador | — | morto |
| R05 | [11] o invocador não é limpo | — | equivalente (o aviso só reabre pelo rodapé, que redefine o invocador) |

Contra o HEAD foram **23 mutantes**:
- **15 mortos**: 14 pela suíte e 1 pelo gate do bundle.
- **8 vivos**: M05, M06, M07, M20, M21, M22, M23 e M24.
- **0 equivalentes**.

Com o 11, os 8 vivos morrem. Dos 5 mutantes do código novo morrem 4, e o R05 é equivalente.

**5. Suítes:** corri tudo isolado, sem servidores nem navegadores meus a correr ao mesmo tempo, e sempre depois do export PHP (`suites-resumo.txt`).

| Âmbito | Resultado |
|---|---|
| `rum*.mjs` no HEAD | **39/39** |
| Suíte completa no HEAD | 380 testes · 366 pass · 5 fail · 8 todo · 1 skip |
| Árvore do merge (= 46bdbb63) | 380 · **367** · 4 |
| HEAD + patches 11+12 | 388 · 374 · 5, e rum 47/47 |

Na suíte completa no HEAD, 4 das falhas são o conjunto conhecido (Fotógrafos fluxo completo, multistore-full-e2e, Pagamentos 2.0 fluxo completo, shipping-multistore). A 5.ª é a instável conhecida «E2E upload fragmentado», que passa 4/4 quando corre sozinha.

Na árvore do merge falha só o conjunto conhecido.

Com os patches 11+12, a 5.ª falha é a instável conhecida «vídeo publicado é trocado pela versão leve» (`transcode.mjs`), que passa 2/2 quando corre sozinha.

**Não há nenhuma falha fora do conjunto conhecido.**

## Patches (sobre 8256b9aa; `git apply --check` ok sozinhos e juntos, em 8256b9aa e em 46bdbb63)

| Patch | Ficheiros | Vermelho antes | Verde depois |
|---|---|---|---|
| `11-rum-foco-aviso-e-testes-r4.diff` | `preview/rum.js`:<br>• o rodapé fica registado como **invocador** quando reabre o aviso;<br>• se o aviso sair com o foco dentro, o foco volta ao invocador, ou seja, ao rodapé, que já diz o estado novo. O 1.º aviso não puxa o foco nem a página: `scrollY` 0→0 no toque;<br>• `aria-describedby` nos 2 botões aponta para o texto do aviso.<br>Novo teste `tests/opy/rum-validador-r4.mjs` com 7 testes: 1 aviso com toques repetidos; foco em «Agora não»; o foco volta ao rodapé; o foco não salta no 1.º aviso; descrição; `secure_delete` com páginas libertadas; README. | 2/7 vermelhos no HEAD (`patch11-vermelho-antes.txt`). Os outros 5 fixam M05–M07 e M20–M24. | rum 46/46. Bundle «igual» (o rum.js não está no bundle).<br>Chrome (`browser-*-com-patch11.txt`): o foco fica no rodapé depois de «Agora não» e de «Permitir»; `description` = texto do aviso; CLS 0; CSP 0; 1 beacon e 1 linha depois de «Permitir»; 0 depois de retirar.<br>Não mexi no `?v=`, porque o export põe um hash de conteúdo (`rum.js?v=<hash>`). Se quiserem manter a convenção manual, subam `.3→.4` nos 2 ramos do page.php e regenerem o bundle. Em 46bdbb63 essa linha já tem `calls.js?v=20261220v1`. |
| `12-opcional-info-wal-truncate-na-purga.diff` | **opcional (INFO 4)**. `purgeRum`: depois de um DELETE que apagou linhas, faz `PRAGMA wal_checkpoint(TRUNCATE)`. Novo teste `tests/opy/rum-validador-r4-wal.mjs`, que faz a purga em 2 horas e o checkpoint PASSIVE. | vermelho no HEAD: «B no rum.sqlite-wal» (`patch12-vermelho-antes.txt`) | rum 47/47 com o 11. A purga do servidor aos 150 s continua certa (`sondas-http-com-patches-11-12.txt` E: 1). Com um leitor concorrente a meio de uma transação não há exceção (`sonda-truncate-leitor.txt`). |

**Pesquisa de cookies e segredos nesta pasta** (172 ficheiros, incluindo os binários dos `dados-N`; repetida depois de escrever este relatório):
- valores de cookie `id.13d.uuid.64hex`: **0**
- `OPY_SESSION_SECRET=<valor>`: **0**
- hex de 64 nos ficheiros de texto: **0**
- ficheiros `*secret*`: **0**

Há só 2 resultados, e nenhum é um valor: `opy_visitor=MARCACOOKIE`, uma isca sintética no corpo hostil do `sondas-http-r1.mjs`, e um comentário sobre `Set-Cookie` em `backup-restauro.mjs`. **Total de valores reais: 0.**

## Veredito global: **APROVADO** (nenhum GRAVE nem MÉDIO aberto)

Os patches 08, 09 e 10 cumprem no Chrome real, nas sondas e por mutação, e a regressão da R1–R3 está limpa. O merge com a main (`46bdbb63`, árvore validada) também passa. Ficam abertos 2 MENOR: o foco perde-se depois da escolha no aviso e há 8 mutantes vivos. O patch 11 fecha os dois e o INFO 3. O patch 12 é opcional e fecha o INFO 4.
