# UTAC042.6.1 — SEG-4 / VALIDADOR ADVERSARIAL (2 rondas + 3.ª pendente) — ESTADO NO PONTO SEGURO

Data: 2026-12-20. Cada ronda correu num subagente Claude Code, em worktree próprio (node_modules por cópia, sem junctions), com servidor fresco por caso e só dados sintéticos. Os relatórios completos estão em `_logs/UTAC042.6.1_SEG-4_VALIDADOR_R1_RELATORIO.md` e `_R2_RELATORIO.md`; a evidência bruta em `C:\Users\Moltbot\utac042\u04261v1\` e `u04261v2\`.

## Ronda 1 (sobre `acc1c218`) — consentimento, opt-out e PII aguentaram
- **REFUTADOS, sem defeito:**
  - **A:** 0 observers, 0 beacons e 0 linhas antes do «Permitir».
  - **B:** o opt-out funciona.
  - **C:** 16 corpos hostis e nenhuma marca nos bytes do banco, WAL e SHM.
  - **D:** Origin estranha → 403.
  - **F:** CLS 0; CSP `style-src 'self'` sem violações.
- **MÉDIO 1:** o texto prometia anonimato. Os números são pseudónimos enquanto o registo técnico do servidor guardar IP e horário (L6).
- **MÉDIO 2:** sem teto global; IPv6 contado por endereço.
- **MENOR:** o `rum.js` não tinha testes; dos 27 mutantes, 10 sobreviviam.
- **Patches 01/02/03** aplicados sem alterações em `d178882d`, depois de aprovados pelo operador. O texto do 03 foi aprovado tal como estava. Resultado: 23/23.

## Ronda 2 (sobre `d178882d`) — REPROVADO (1 MÉDIO)
- **MÉDIO:** quem toca «Permitir» no /entrar/ sem conta não tem como retirar o consentimento. O texto promete «retirar a qualquer momento no mesmo lugar» (LGPD art. 8 §5).
- **MENOR:**
  - o interruptor ainda dizia «sem IP» e «pára»;
  - o teto global vivia só em memória (2 005 linhas numa hora depois de reiniciar);
  - 4 mutantes dos testes do 02 sobreviviam.
- **MENOR (decisão do operador, sem patch):** o `deploy/opy/backup/opy-backup.sh` faz o tar do `/data` inteiro, `rum.sqlite` incluído, e guarda-o cifrado no Vercel Blob durante 14 dias. A frase «só no servidor, sem terceiros, apagados em 90 dias» não é literal.
- **Sem regressão:** A–F continuam refutados. O controlo positivo do opt-out foi feito na própria rota /configuracoes/.
- **Mutantes:** 43 no total, 36 mortos pela suíte do autor e 2 equivalentes. Com o patch 07 ficam 0 vivos não equivalentes.
- **Número corrigido:** o `preview.js` tem **394 852 B** (folga **5 148 B** no teto 400 000). Não mudou desde `acc1c218`. Os 394 811 B são os do `1de30fac`.

## Aplicado no ponto seguro (commit deste SEG-4)
- **Patch 04:** interruptor no rodapé do /entrar/, para retirar o consentimento sem conta, e texto do interruptor corrigido.
- **Patch 06:** a cota parte do `COUNT(*)` da hora no banco, por isso sobrevive a reinícios.
- **Patch 07:** só testes.
- `tests/opy/rum*.mjs`: **28/28**. `gerar-entrar-bundle --verificar`: igual.

## Pendente (antes de deploy)
1. **Patch 05 (texto da /privacidade/: onde retirar sem conta).** Altera texto aprovado, por isso **precisa do OK do operador**.
2. **Backup com `rum.sqlite`.** O operador escolhe: tirar o `rum.sqlite` do tar, ou mudar o texto.
3. **Ronda 3 do validador** sobre o resultado. A regra do spec é não fechar com ressalva grave ou média aberta.
4. Depois disso: CI, merge, deploy (aprovação via API, R18-deploy), verificação pós-deploy, SEG-5/6 e o relatório no Desktop.

**Produção continua em `1de30fac`.** Não houve merge nem deploy. O PR #30 continua aberto.

## Decisões do operador depois da R2 (2026-12-20) e aplicação
- **Patch 05: APROVADO como está.** A `/privacidade/#desempenho` passa a dizer «ou, sem conta, no rodapé da página de entrada («Medição de desempenho»)». Teste: `tests/opy/rum-retirar-texto.mjs`.
- **Backup: TIRAR o `rum.sqlite` do tar** (o texto não muda). Razão do operador: o Vercel Blob é terceiro; a exclusão mantém a promessa literal e os 90 dias exatos, sem 14 dias extra, e não acrescenta a Vercel como sub-processador do RUM. O RUM é descartável num restauro.
  - `deploy/opy/backup/opy-backup.sh`: `tar czf … --exclude='rum.sqlite*' -C /d .`, com comentário a explicar. O padrão apanha também o `-wal` e o `-shm`.
  - `deploy/opy/README.md` («O quê»): «exceto o `rum.sqlite`».
  - **Como chega à VPS:** o `publicar.sh:74` faz rsync de `deploy/opy/backup`, por isso entra com o deploy. O caminho exato que o cron chama (`/etc/cron.d/casa-opy-backup`) **não foi lido** nesta sessão.
  - **O tar da VPS é o busybox do `alpine`.** Foi conferido pela fonte, **não executado** (não há docker nesta máquina):
    - a config do aports (Busybox 1.38.0) tem `CONFIG_FEATURE_TAR_FROM=y`, `CONFIG_FEATURE_TAR_LONG_OPTIONS=y` e `CONFIG_FEATURE_TAR_CREATE=y`;
    - o `exclude_file()` do `archival/tar.c` casa um padrão relativo no início do nome e depois de cada «/», por isso apanha `./rum.sqlite*`.
  - **Teste `tests/opy/rum-backup.mjs`:**
    - confere a linha do script;
    - corre o mesmo padrão com o tar do sistema (GNU no CI, GNU do Git no Windows) sobre dados sintéticos. Saem o `rum.sqlite`, o `-wal` e o `-shm`; ficam `community.sqlite(-wal)`, `payments.sqlite` e `media/`;
    - morre nos 4 mutantes: sem exclusão, sem `*`, só `-wal`, e `*.sqlite*`, que tira tudo;
    - `sh -n` ok.
- **A `main` avançou durante a pausa.** Os PRs #31–#33 (stories) foram publicados por terceiros e `/api/health` = `2e6f5844`. A linha «Produção continua em `1de30fac`» acima valia no ponto seguro; agora a produção está em `2e6f5844`.
  - Merge `a87ceed7` (`origin/main` → ramo). O conflito ficou só na linha `<head>` do `page.php`: fica a da main, com as 2 tags do `rum.js`.
  - Bundle do /entrar/: `--verificar` igual.
- **Testes:**
  - `tests/opy/rum*.mjs`: **31/31**.
  - Suíte completa isolada: **372 · 358 pass · 5 fail**. As 5 estão no conjunto das 6 que já falham na base `1de30fac` (Fotógrafos, multistore-full-e2e, Pagamentos 2.0, shipping-multistore, vídeo leve). Nenhuma é nova.

## Ronda 3 (sobre `1648be81`) — APROVADO (0 GRAVE, 0 MÉDIO; 3 MENOR com patch)
Relatório completo: `UTAC042.6.1_SEG-4_VALIDADOR_R3_RELATORIO.md`. Evidência em bruto: `C:\Users\Moltbot\utac042\u04261v3\`.
- **Setup:** worktree próprio (`wt-utac042.6.1-val3`, destacado) com `node_modules` copiados e 0 junctions criadas. Um servidor fresco por caso (`dados-1`…`dados-11`), só dados sintéticos.
- **No fim:** servidores parados, worktree removido, 0 valores de cookie ou segredo na pasta de saída.
- **MENOR 1 (L6):** depois de «Permitir» no aviso, na mesma página, o rodapé do /entrar/ continuava a dizer «desligada (ligar)» e o interruptor de Configurações continuava desmarcado. Tocar «(ligar)» desligava. Não é fuga: sem «Permitir» nada sai.
- **MENOR 2 (consentimento informado):** depois de «Agora não», o «(ligar)» do rodapé gravava `sim:rum-v1` sem mostrar o aviso. A /privacidade/ só descreve o «Permitir» do aviso e as Configurações.
- **MENOR 3:** 8 mutantes reais sobreviviam: P04, P05, P09, P11, P13, T02, Q07, B07 (um `--exclude` a mais que tirasse o `community.sqlite` passava).
- **INFO:**
  - `secure_delete=0`: os bytes das linhas purgadas ficavam nas páginas livres;
  - o README §«Dados e backup» ainda mostrava o tar sem a exclusão;
  - o busybox foi verificado só pela fonte (não há docker, WSL nem busybox.exe); a imagem `alpine` não tem versão fixa. Se faltasse a opção, o backup falhava com aviso do monitor, nunca levava o `rum.sqlite`;
  - nenhum outro caminho leva o conteúdo do `rum.sqlite` para fora do host;
  - o aviso cobre o controlo do rodapé em 412×915 enquanto não tem resposta;
  - +2 falhas de ambiente sem o export PHP;
  - a /privacidade/ não diz `movel` nem `midia_pedidos` (já vinha da R2).
- **Sem regressão:**
  - patch 04: retirar por teclado, 0 beacons depois, religar +1 linha;
  - patch 05: cada afirmação da /privacidade/ bate com o código; a varredura em bruto do banco, do WAL e do SHM dá 0 PII;
  - backup: GNU tar 1.35 e bsdtar 3.8.9 com o padrão da própria linha; restauro sem `rum.sqlite`, que nasce no 1.º envio e a purga não cria;
  - patch 06: 2000, depois 429/3600; ao reiniciar na mesma hora, 5× 429 e ficam 2000;
  - A–F, as 2 tags do `rum.js`, bundle igual, `preview.js` 394 852 B, `sw.js` v64 = main.
- **Mutantes (75):** 61 mortos, 6 equivalentes, 8 vivos. Com os patches 08+09, os 13 sobre o código novo morrem (13/13).
- **Suítes do validador:** `rum*` 31/31. Completa isolada: 372 · 359 pass · 4 fail, todas do conjunto conhecido.

### Aplicado depois da R3 (construtor)
- **Patch 08:**
  - o `rum.js` sincroniza o rodapé e o interruptor de Configurações depois de qualquer escolha;
  - no rodapé, desligar continua direto; «(ligar)» reabre o aviso, com o foco nele, e só «Permitir» consente;
  - teste `rum-rodape-estado.mjs`.
  - O texto aprovado da /privacidade/ não muda e passa a ser literalmente verdadeiro.
- **Patch 09:** só testes (`rum-validador-r3.mjs`): um único `tar c`, com só `--exclude='rum.sqlite*'`, mais o Retry-After 3600 do teto global.
- **Patch 10:**
  - `PRAGMA secure_delete=ON` no `rum.sqlite`, para que a purga zere os bytes;
  - README §«Dados e backup» com a exclusão.
- **Versão e bundle:** `rum.js?v=20261220.3` (2×) no `page.php`; bundle do /entrar/ regenerado (só o cabeçalho) e `--verificar` igual.
- **Verificação:** `tests/opy/rum*.mjs` **39/39**; `node --check preview/rum.js` ok; `preview.js` inalterado (394 852 B).
- **A regra do operador** (corrigir e fazer a 4.ª ronda) aplica-se: a ronda 4 corre sobre o commit com 08+09+10.

## A main avançou outra vez (PR #34) — merge `46bdbb63`
- O PR #34 (Web Push de chamadas) entrou na main às 15:11 (`f842df8c`), o que deixou o PR #30 em conflito.
- **Com o PR em conflito, o GitHub não corre os workflows de `pull_request`:** o `8256b9aa` ficou sem CI.
- Merge `46bdbb63`: o conflito foi só na linha `<head>` do `page.php`, que ficou com o `calls.js` da main e as 2 tags do `rum.js`. Bundle igual. `rum*` 39/39.
- O deploy do #34 (run 50642105314) estava à espera de aprovação. **Decisão do operador:** ele aprova o #34 pela UI; eu faço o merge do #30 e aprovo só o deploy do #30, depois de o do #34 terminar (mesmo grupo de concorrência).

## Ronda 4 (sobre `8256b9aa`, e também a árvore de `46bdbb63`) — APROVADO (0 GRAVE, 0 MÉDIO; 2 MENOR com patch)
Relatório: `UTAC042.6.1_SEG-4_VALIDADOR_R4_RELATORIO.md`. Brutos: `C:\Users\Moltbot\utac042\u04261v4\`.
- **Setup e higiene:** worktree próprio com node_modules copiados e 0 junctions. Um servidor fresco por caso; servidores parados no fim e worktree removido. 0 valores de cookie ou segredo; só a isca sintética.
- **MENOR 1 (WCAG 2.4.3):** depois de uma escolha no aviso reaberto, o foco caía no `<body>`; quem usa teclado recomeçava do topo (19 Tabs).
- **MENOR 2:** 8 mutantes vivos no código dos patches 08 e 10:
  - toques repetidos davam 2 avisos;
  - sem foco no aviso, ou foco em «Permitir»;
  - `secure_delete` retirado, a OFF ou a FAST;
  - tar do README.
- **INFO:**
  - sem `aria-describedby` nos botões do aviso;
  - remanência no `-wal`: o checkpoint PASSIVE não trunca, e as cópias anteriores das páginas purgadas ficavam até o WAL dar a volta;
  - a /privacidade/ e os /termos/ não carregam o `rum.js` (mede-se menos do que se diz, nunca mais);
  - a violação CSP `style-src` da /privacidade/ é o `<style>` inline do `legal.php`, já presente na base e na main (pré-existente, fora do âmbito).
- **No Chrome real (412×915):**
  - o rodapé sincroniza depois de «Permitir»;
  - desligar dá 0 beacons e 0 linhas;
  - «(ligar)» reabre 1 só aviso, com o foco em «Agora não», e não grava;
  - as Configurações sincronizam;
  - CLS 0, 0 violações de CSP do `rum.js`, 0 `pageerror`.
- **Regressão R1–R3:** limpa.
- **Mutantes no HEAD (23):** 15 mortos, 8 vivos, 0 equivalentes. Com o patch 11, os 8 morrem.
- **Suítes:**
  - `rum*` 39/39;
  - árvore de `46bdbb63`: 380 · 367 · 4, todas do conjunto conhecido;
  - com 11+12: 388 · 374 · 5. A 5.ª é «vídeo leve», que passa sozinho.

### Aplicado depois da R4 (construtor, sobre `46bdbb63`)
- **Patch 11:**
  - o foco volta ao rodapé depois de uma escolha no aviso reaberto por ele; o 1.º aviso não puxa a página;
  - `aria-describedby` nos botões do aviso;
  - `tests/opy/rum-validador-r4.mjs`.
- **Patch 12 (opcional, aplicado):** `PRAGMA wal_checkpoint(TRUNCATE)` depois de uma purga que apagou linhas, para que «apagados em 90 dias» valha também no `-wal`; mais `tests/opy/rum-validador-r4-wal.mjs`.
- **Versão e bundle:** `rum.js?v=20261220.4` (2×); bundle regenerado (só o cabeçalho) e `--verificar` igual.
- **Verificação:** `rum*` **47/47**; `preview.js` inalterado (394 852 B, folga 5 148 B).
- **Regra do operador:** «se a ronda 4 encontrar algo: corrige → 5.ª ronda antes do merge».

## Ronda 5 (sobre `0fe862c6`) — APROVADO (0 GRAVE, 0 MÉDIO; 2 MENOR com patch)
Relatório: `UTAC042.6.1_SEG-4_VALIDADOR_R5_RELATORIO.md`. Brutos: `C:\Users\Moltbot\utac042\u04261v5\`.
- **Setup e higiene:** worktree próprio, node_modules copiados, 0 reparse points. Um servidor fresco por caso; servidores parados; worktree removido. 0 valores reais de cookie ou segredo.
- **MENOR 1, defeito real introduzido pelo patch 11:**
  - **Sequência:** reabrir o aviso pelo rodapé, subir na página com o aviso aberto (é fixo) e tocar numa opção.
  - **Efeito:** o `invocador.focus()` faz a página saltar para o fim (`scrollY` 0 → 2127). No toque, o Chrome dá foco ao botão.
  - **Alcance:** o consentimento fica certo e o teclado não é afetado. É raro.
- **MENOR 2, só lacuna de testes:** 4 mutantes vivos.
  - N02/N05: devolver o foco sem verificar `comFoco`.
  - W06: `n > 1`.
  - W07: checkpoint antes do DELETE.
- **INFO:**
  - com um leitor aberto no instante da purga, o TRUNCATE devolve `busy:1` (sem exceção, 2 ms); os bytes ficam até à purga seguinte que apague linhas;
  - no 1.º aviso escolhido por teclado, o foco vai para o `<body>` (desenho do 11);
  - depois de «Agora não» → «(ligar)» → «Permitir» na mesma página, essa página não envia e a seguinte envia: mede-se menos, nunca mais.
- **Cumpre:**
  - **teclado:** foco em «Agora não», depois volta ao rodapé com o rótulo novo; `aria-describedby` → `description` = texto do aviso; 0 beacons depois de «Agora não», 1 beacon e 1 linha depois de «Permitir»;
  - **CLS, CSP e erros:** CLS 0, 0 violações de CSP do `rum.js`, 0 `pageerror`;
  - **purgas:** ciclo real dá 0 bytes no banco e no `-wal`; o controlo sem o 12 mostra os bytes;
  - **temporizador do servidor com envios em paralelo:** 708/708 e 496/496 com leitor, 0 erros 5xx, 0 EBUSY;
  - **regressão R1–R4:** limpa; `sw.js` = `origin/main` (v65).
- **Mutantes (21):** 14 mortos, 4 vivos, 3 equivalentes. Com o 13 e o 14 morrem todos, incluindo os 7 novos.
- **Suítes:** `rum*` 47/47; completa isolada 388 · 375 · 4, todas do conjunto conhecido.

### Decisão do operador e aplicação (sobre `0fe862c6`)
- **Decisão:** aplicar o 13 e o 14 e fazer uma **ronda 6 curta com teto**. Se a 6 der só MENOR/INFO, faz-se o merge e esses achados ficam para o 042.6.2. Só GRAVE ou MÉDIO bloqueiam.
- **Patch 13:**
  - o `rum.js` lê `:focus-visible` antes de remover o aviso e devolve o foco com `focus({ preventScroll: !teclado })`;
  - `rum.js?v=20261220.5` (2×); bundle regenerado (só o cabeçalho), `--verificar` igual;
  - teste novo `tests/opy/rum-validador-r5.mjs`.
- **Patch 14:** o `purgeRum` faz o TRUNCATE em todas as purgas horárias; teste novo `tests/opy/rum-validador-r5-leitor.mjs`.
- **Verificação:** `rum*` **53/53**; `preview.js` inalterado (394 852 B).

## Ronda 6 (curta, sobre `c6b5ecd4`: só os patches 13 e 14 e os gates) — APROVADO (0 GRAVE, 0 MÉDIO; 2 MENOR, 4 INFO)
Relatório: `UTAC042.6.1_SEG-4_VALIDADOR_R6_RELATORIO.md`. Brutos: `C:\Users\Moltbot\utac042\u04261v6\`.
- **Setup e higiene:** worktree próprio e servidores frescos (8171–8177), todos parados; worktree removido. 0 valores de cookie ou segredo.
- **MENOR 1, defeito real raro, só ao misturar teclado com toque ou rato:**
  - **Sequência:** reabrir o aviso pelo rodapé com o teclado, subir a página e clicar ou tocar no botão que já tinha o foco do teclado.
  - **Efeito:** o `:focus-visible` mantém-se e a página salta para o rodapé (0 → 2127). O consentimento fica certo.
  - **Não salta:** só com toque, só com rato, ou ao clicar no outro botão.
  - **Correção sugerida para o 042.6.2:** `event.detail === 0` como sinal de teclado.
- **MENOR 2, lacuna de teste:** o mutante A08 (`catch { teclado = true }`) sobrevive. No Chrome, com o `matches` a lançar, o HEAD comporta-se bem.
- **INFO:**
  - a purga seguinte não foi medida pelo temporizador real (seria mais de 1 h); foi medida com o mesmo `purgeRum`;
  - **INFO do WAL (conhecido):** um leitor aberto no instante da purga adia o TRUNCATE para a purga seguinte, que agora trunca mesmo com n=0. Remanência máxima: cerca de 1 h mais a duração do leitor;
  - custo do TRUNCATE com n=0: mediana 0,14 a 2,2 ms, p95 4,7 ms, uma vez por hora;
  - violação CSP do `<style>` inline na /privacidade/: herdada, não vem do `rum.js`.
- **Cumpre:**
  - M3 da R5 0→0; o teclado traz o rodapé à vista com `focus-visible`; o foco no campo não é roubado; o 1.º aviso não mudou;
  - CLS 0, 0 violações de CSP do `rum.js`, 0 `pageerror`;
  - patch 14: purga n=0 depois de um leitor deixa 0 B no `-wal`; sem banco, devolve 0 e não cria nada; 572/572 envios 204 com leitor, 0 perdidos, 0 5xx.
- **Gates:** `--verificar` igual/igual; `scripts/gate-baseline.sh` 23/23; `node --check` ok; `preview.js` 394 852 B (folga 5 148 B); `rum.js?v=20261220.5` 2×; `rum*` 53/53.
- **Mutantes (19):** 17 mortos, 1 vivo (A08), 1 equivalente.
- **Regra de saída do operador:** só GRAVE ou MÉDIO bloqueiam, e os MENOR/INFO vão para o 042.6.2. **Resultado:** segue para merge e deploy, depois do deploy do #34.
