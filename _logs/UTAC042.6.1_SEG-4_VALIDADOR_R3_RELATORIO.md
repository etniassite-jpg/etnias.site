# UTAC042.6.1 — Validador adversarial, ronda 3 (PR #30, 1648be81)

- **Alvo:** `origin/utac042.6/rum` HEAD `1648be81` (= local; anterior validado `d178882d` na R2; base `1de30fac`). `origin/main` (`2e6f5844`) está contido no HEAD; o `sw.js` é igual ao da main (`v64`, diff 0 linhas).
- **Setup:** criei um worktree próprio, `wt-utac042.6.1-val3`, detached em 1648be81. Copiei os node_modules (preview e scripts/gerar-entrar-bundle) com `robocopy /E /XJ`: 1561 + 123 ficheiros e 0 reparse points criados. O único reparse point era o link versionado `tests/node_modules` (um symlink de ficheiro para `../preview/node_modules`). Tirei só o link, com `[System.IO.File]::Delete`. O `[System.IO.Directory]::Delete` recusou, porque o link não é de diretório. Depois corri `git worktree remove --force`. O node_modules real ficou intacto (1561 ficheiros).
- **Dist:** exportado com `php scripts/export-opy-preview.php` (PHP 8.2 em `C:\tools\php`), como faz o CI.
- **Servidores:** um fresco por caso, cada um com pasta `dados-N` nova e vazia, porta própria entre 8171 e 8193, `OPY_STORAGE_ENGINE=sqlite` e segredo aleatório passado só por env. Usei só dados sintéticos (`@example.invalid`, 203.0.113.x, 2001:db8::/32, 192.0.2.x). O único caso que reinicia sobre a mesma pasta é o 4 (cota). Os servidores estão todos parados: nada escuta em 8160–8199, e não sobra nenhum `node` do validador nem nenhum Chrome headless. Não toquei em produção, na VPS nem no GitHub, e não fiz commits no branch.
- **Ambiente:** Windows 11, Node 24.14.1 (o CI usa Node 22), Chrome com puppeteer-core 26.3 a 412×915 isMobile.
- **Evidência em bruto nesta pasta:**
  - testes: `suite-rum.tap`, `suite-full.tap`, `suite-full-com-patches.tap`, `suites-resumo.txt`, `suite-full-sem-dist.txt`, `gates.txt`
  - navegador: `browser-retirar.txt`, `browser-rotulo.txt`, `browser-config.txt`, `browser-regressao.txt`, `browser-com-patch08.txt`, `patch08-vermelho-antes.txt`
  - sondas: `sondas-http.txt`, `sondas-cota.txt`, `sondas-unidade.txt`, `sondas-remanencia*.txt`, `purga-timer.txt`
  - backup: `backup-restauro.txt`, `busybox-fonte.txt`
  - mutantes: `mutantes.txt`, `mutantes-com-patches-08-09.txt`
  - scripts: `sondas-cota.mjs`, `sondas-unidade.mjs`, `sondas-remanencia.mjs`, `backup-restauro.mjs`, `purga-timer.mjs`, `mutar3.mjs`, `sondas-http-r1.mjs` (cópia da R1 sem alterações), `..\tools\u04261v3-rodape.mjs` e `..\tools\u04261v3-browser.mjs` (cópia do script da R2 com viewport 412×915).

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | MENOR | **O estado mostrado nos controlos fica desatualizado depois de uma escolha no aviso.** Toquei «Permitir» no aviso, na mesma página. O consentimento ficou gravado (`opy-rum=sim:rum-v1`) e a página envia ao sair. Mesmo assim, o rodapé do /entrar/ continua a dizer «Medição de desempenho: **desligada (ligar)**» e o interruptor de Configurações continua desmarcado (`browser-rotulo.txt` 2, `browser-config.txt` 2). Tocar no rodapé que diz «(ligar)» **desliga** (`browser-rotulo.txt` 3). Quem muda de ideias logo a seguir lê «desligada» e não retira. Recarregar a página corrige o estado. É uma falha de L6 (o texto da interface é falso), não uma fuga: nada sai sem «Permitir». | `08` |
| 2 | MENOR | **«(ligar)» no rodapé dá o consentimento sozinho, sem o aviso informativo.** Depois de «Agora não», um toque em «Medição de desempenho: desligada (ligar)» grava `sim:rum-v1` (`browser-rotulo.txt` 5). Antes de consentir, a pessoa só vê `© 2026 Etnias · etnias.site · Privacidade · Termos · Medição de desempenho: desligada (ligar)`: não vê o que se mede nem o prazo. A /privacidade/ descreve dois caminhos para consentir («Permitir» no aviso, ou ligar em Configurações), e este é um 3.º caminho não descrito (L6). Para chegar a «nao», a pessoa já tinha visto o aviso, e na 1.ª visita o aviso cobre o rodapé (achado 8). Por isso fica em MENOR. | `08` (`«(ligar)»` volta a mostrar o aviso, com o foco nele; só «Permitir» consente; o texto aprovado fica verdadeiro sem mudar) |
| 3 | MENOR | **Testes: 8 mutantes reais sobrevivem à suíte do autor.** Os mutantes estão na tabela abaixo:<br>**P04:** rótulos trocados. O teste usa `/ligada/`, que também casa com «des*ligada*».<br>**P05:** o rótulo não se atualiza depois do toque.<br>**P09:** «nao» aparece como «ligada».<br>**P13:** o controlo fica `hidden`.<br>**P11/T02:** o nome «Medição de desempenho» que a /privacidade/ cita não está ligado ao rótulo do botão.<br>**B07:** um `--exclude` a mais que tire o `community.sqlite` passa, porque o teste só corre o 1.º padrão.<br>**Q07:** o Retry-After do teto global não é verificado. O impacto é nulo, porque o sendBeacon ignora este cabeçalho. | `08` (P04/P05/P09/P11/P13/T02), `09` (B07, Q07) |
| 4 | INFO | **Restos após a purga.** O `PRAGMA secure_delete` está a 0. Uma linha de 91 dias apagada pela purga continua nos bytes do `rum.sqlite` **depois do checkpoint**: o dia `2026-09-20` ainda se encontra (`sondas-remanencia.txt`). No banco, «apagados em 90 dias» é verdade, e as linhas não têm identificador. Com `secure_delete=ON` os bytes saem no checkpoint (`sondas-remanencia-com-patch10.txt`: `false`). | `10` (opcional) |
| 5 | INFO | O `deploy/opy/README.md` (linha 99, «Dados e backup») ainda documenta o tar **manual** sem a exclusão. O README da secção automática e o `opy-backup.sh` já foram corrigidos. Um tar manual feito por esta linha fica no anfitrião onde corre (a VPS), mas leva o `rum.sqlite` para fora da purga de 90 dias. | `10` (opcional) |
| 6 | INFO | **O busybox não foi executado.** Não há docker, WSL nem busybox.exe nesta máquina, por isso a exclusão no alpine está **verificada pela fonte**: config do Alpine (busybox 1.38.0, `FEATURE_TAR_FROM=y`, `TAR_LONG_OPTIONS=y`) e `exclude_file()` em `archival/tar.c`, que testa o padrão no início e depois de cada «/» (`busybox-fonte.txt`). Se um alpine futuro não tivesse `--exclude`, o resultado seria `fail "tar"` e um alerta do monitor, ou seja, fica sem backup e nunca com um backup que leve o rum.sqlite. A imagem `alpine` não tem versão fixa. | — |
| 7 | INFO | **Mais nenhum caminho leva o conteúdo do rum.sqlite para fora:**<br>• `publicar.sh` copia só `community.json` e `community.sqlite`, que ficam na VPS.<br>• `restore-to-vercel.sh` e `blob.mjs restore` só leem `community.json` e `media-*`.<br>• `Dockerfile.dockerignore` é uma lista de permissão e não inclui dados.<br>• `medir-vps.yml` põe num artifact do GitHub (1 dia) os nomes e tamanhos de `/data`: o `rum.sqlite` aparece só como nome e tamanho, sem números.<br>• A reserva na Vercel não tem `/api/rum` (`preview/api/` não tem rum; o middleware não o cria).<br>• O `opy-monitor.sh` envia só contagens.<br>Não encontrei CDN nem proxy de terceiros em `deploy/` nem nos workflows: o Caddy corre na VPS. | — |
| 8 | INFO | Enquanto o aviso não tem resposta, em 412×915 ele cobre o controlo do rodapé (aviso de 730 a 907 px, rodapé de 852 a 874 px; `elementFromPoint` devolve o DIV do aviso). A escolha está no próprio aviso, por isso não bloqueia nada. | — |
| 9 | INFO | Num clone limpo **sem** o export do PHP, a suíte completa dá +2 falhas de ambiente: `lgpd.mjs` (/privacidade/ 404) e `security.mjs` (sw.js sem `Cache-Control`). Com o export, como no CI, só falha o conjunto conhecido (`suite-full-sem-dist.txt`). | — |
| 10 | INFO | Vem da R2 e não mudou (texto aprovado): a /privacidade/ não diz «se é celular» (coluna `movel`) nem o total de pedidos de mídia (`midia_pedidos`). | — |

Nota de método: o evento `request` do puppeteer não vê o `sendBeacon` disparado ao descarregar a página (`rede: []` mesmo com a linha gravada). Por isso a prova é a **linha no rum.sqlite**, sempre com controlo positivo. A sonda `sair()` (visibilitychange+pagehide na própria página) também tem controlo positivo: dá 1 beacon com consentimento (`browser-retirar.txt` 6).

## Vereditos 1–7

**1. Patch 04, retirar o consentimento sem conta: CUMPRE.** Vale com os achados 1 e 2 (`browser-retirar.txt`, servidor fresco `dados-2`).
```
1 nunca perguntado            {"rodape":"Medição de desempenho: desligada (ligar)","ls":null,"banner":true,"cls":0,"csp":[]}
1 a11y                         {"role":"button","name":"Medição de desempenho: desligada (ligar)"}  BUTTON type=button tabIndex 0, P.landing-footer
2 «Permitir» no aviso          {"rodape":"…desligada (ligar)","ls":"sim:rum-v1"}          ← achado 1
+ CONTROLO POSITIVO            sair do /entrar/ → linhas 1 (rota entrar 1)
3 /entrar/ com consentimento   {"rodape":"Medição de desempenho: ligada (desligar)","banner":false}
3 teclado                      19 Tabs até ao controlo; foco visível (outline 3px solid, :focus-visible); contraste 6,15:1 sobre #f6f0e8; 278×22 px (alvo em linha, exceção da 2.5.8)
4 Enter no rodapé              {"rodape":"…desligada (ligar)","ls":"nao","dia":null,"cls":0,"csp":[]}  beacons ao sair da página: 0
5 recarregar /entrar/          {"ls":"nao","banner":false}  beacons 0 · pedidos novos [] · linhas novas 0
6 religar pelo rodapé          {"ls":"sim:rum-v1"} · controlo positivo da sonda sair(): 1 · linhas novas ao sair: 1
```
O estado no carregamento está certo nos 3 casos (sim / nao / nunca perguntado). O aviso não volta depois de retirar. O CLS fica em 0 e a CSP (`style-src 'self'`) não regista violações em nenhum passo. As afirmações do controlo («ligada (desligar)» / «desligada (ligar)») são verdadeiras ao carregar e falsas a seguir a uma escolha no aviso (achado 1).

**2. Patch 05, texto contra comportamento (L6): CUMPRE.** Li o HTML servido por um servidor fresco (`browser-regressao.txt` «2 /privacidade/#desempenho servido») e confrontei cada afirmação:

| Afirmação servida | Verificação |
|---|---|
| «só números de velocidade (…), o nome da seção, o tipo de navegador e de sistema, quantas mídias vieram da memória, se é a primeira visita do dia» | O corpo leva `consentimento, rota, primeiraDoDia, metricas{lcp,fcp,inp,cls,ttfb,nav}, midia{pedidos,cache}`. Navegador, sistema e `movel` saem do UA no servidor. A rota fora da lista vira «outra» (rotas distintas: `home, outra`). `movel` e `midia_pedidos` não são ditos (INFO 10). |
| «não guardamos IP, conta, nome, e-mail nem identificador do aparelho» | Há 17 colunas e nenhuma é de identificação. A varredura em bruto do banco, do WAL e do SHM, com o servidor vivo e parado, dá **[]** para `203.0.113`, `2001:db8`, `example.invalid`, `Mozilla`, `Android 14`, `SM-A146M` e `AppleWebKit`, mesmo com e-mail, IP e nome no corpo. O controlo positivo encontra `rum-v1, chrome, android, home, outra` (`sondas-cota.txt`). |
| «guardamos o dia e a hora cheia» | `dia` (Brasília) e `hora = floor(now/1h)` (mutantes S03 e S15 mortos). |
| «pseudônimos (e não anônimos)… não conseguimos localizar, exportar ou apagar» | Não há id. O registo técnico do servidor tem o IP (por exemplo, `AUTH_FALHA ip=…`). |
| «retirar … no mesmo lugar ou, sem conta, no rodapé da página de entrada («Medição de desempenho»): o envio para na hora» | Configurações: 0 linhas e 0 pedidos depois de desligar (`browser-regressao.txt` B). Rodapé: 0 beacons na própria página e 0 linhas depois (veredito 1). O nome «Medição de desempenho» bate com o rótulo, mas nenhum teste os liga (achado 3). |
| «só no servidor do Etnias, sem serviços de terceiros» | O backup exclui o rum.sqlite (veredito 3). Não há outro caminho (INFO 7). |
| «apagados em 90 dias» | A purga corre de hora em hora (R1 E: 91 dias sai, 89 fica, aos 156 s) e o backup já não guarda 14 dias a mais. Os bytes ficam nas páginas livres (INFO 4). |

O aviso servido diz «sem conta e sem guardar IP ou identificador. Apagamos em 90 dias.» O interruptor servido diz «(sem conta e sem guardar IP ou identificador; apagado em 90 dias). Desligar para o envio na hora.» Já não aparece «sem IP» nem «pára». No HTML só resta «anonimiz», que é o direito do art. 18.

**3. Exclusão do backup: CUMPRE.** O busybox está verificado pela fonte, e o GNU tar e o bsdtar foram **executados** (`backup-restauro.txt`, `busybox-fonte.txt`).
```
linha  docker run … alpine tar czf "/o/opy-$DAY.tgz" --exclude='rum.sqlite*' -C /d . || fail "tar"
GNU tar 1.35   criar/listar [0,0]   membros ^rum.sqlite: nenhum   faltas (além de rum.sqlite*): []
bsdtar 3.8.9   criar/listar [0,0]   membros ^rum.sqlite: nenhum   faltas: []
(origem: community.sqlite(-wal,-shm), media-*.bin/.type, video-jobs/_metrics.json, isca forum.sqlite → ficam; rum.sqlite, -wal, -shm, rum.sqlite.isca → saem)
restauro (GNU): extração 0, rum.sqlite* presentes [] → /api/health 200 · login da conta sintética 200 (senha errada 401) · rum.sqlite antes de envio: false · 1.º envio com consentimento 204 → criado, 1 linha
purga sem banco: purgeRum → 0, ficheiro criado false · 400/403 não criam o banco · servidor fresco 165 s (purga aos 150 s): ficheiros rum* [] → 1.º envio 204 cria
```
O `restore-to-vercel.sh` não lê o rum.sqlite, porque o `blob restore` só lê `community.json` e `media-*`. O app tolera a falta do rum.sqlite. Tanto a semântica de `./rum.sqlite`, `./rum.sqlite-wal` e `./rum.sqlite-shm` no busybox como o facto de nada mais ser excluído estão demonstrados no `busybox-fonte.txt` (ponto 3). Os mutantes do backup B01–B06 morrem e o B07 vive (achado 3; o 09 mata-o).

**4. Patch 06, teto contado no banco: CUMPRE.** HTTP real num servidor fresco, reiniciado sobre a **mesma** pasta e na mesma hora (`sondas-cota.txt`):
```
0 rum.sqlite após arranque false · só inválidos: {"400":40,"403":10,"413":10} → ficheiro ainda não existe
1 corpo 2048 B → 204 · 2049 B → 413
2 1999 válidos (50 IPv4 + 50 /64, 20 cada; 1 em cada 10 com e-mail/IP/nome no corpo) {"204":1999} → 2000 linhas
2 2001.ª IPv4 novo {"s":429,"ra":"3600"} · 2002.ª IPv6 novo {"s":429,"ra":"3600"} · inválido depois do teto 400 · linhas 2000
3 reinício (mesma pasta, mesma hora: true): 5 envios de IPs novos {"429/RA3600":5} · linhas 2000   (R2: 2005)
```
Em processo, com o relógio controlado (`sondas-unidade.txt`):
```
teto 3   [204,204,204,429]
reinício na mesma hora   429
hora seguinte   [204,204]
reinício na hora h+1 (2 já gravadas)   [204,429]
relógio recua para h   429
```
Os inválidos não contam (mutante Q09 morto). Não fica IP nenhum no rum.sqlite nem no -wal (veredito 2).

**5. Regressão A–F e merge com a main: sem regressão.** Fontes: `browser-regressao.txt`, `sondas-http.txt` (script da R1 sem alterações) e `gates.txt`.
```
A /entrar/ sem escolha  obsRum 0, beacons [], linhas 0, banner true · /privacidade/ e / sem escolha: rede [], linhas 0
B «Agora não» obsRum 0, linhas 0 · Configurações desligado: rede [], linhasSetting 0, linhasNovas 0, banner false
+ «Permitir» → 1 linha · controlo positivo em /configuracoes/ 1 linha
C1 16 corpos hostis: 14 linhas, 17 colunas, marcas nos bytes [] · C2 /64: 30/40 · D Origin outro/sem/null/sufixo 403 (Host+Origin forjados 204, INFO R1) · E 91 d + 89 d → 1 linha aos 156 s
2 KiB: 2048 B 204, 2049 B 413, chunked > 2 KiB 413 (suíte) · F CSP style-src 'self', aviso fixed bottom 8, CLS 0, 0 violações do aviso (style-src-elem inline na /privacidade/ é pré-existente)
merge: 2 tags rum.js no page.php (ramo entrar e ramo app; servido com hash de conteúdo, rum.js servido = ficheiro) · gerar-entrar-bundle --verificar: igual/igual (exit 0)
preview.js (blob git HEAD) 394 852 B; base 1de30fac 394 811 B; folga ao teto de 400 000 = 5 148 B · sw.js VERSION 'v64', diff contra origin/main 0 linhas
```

**6. Mutantes:** 75 contra o HEAD (32 novos dos patches 04/05/06 e do backup, mais os 43 da R2) e 13 contra o HEAD com os patches 08+09. Cada mutante corre contra os 10 ficheiros `tests/opy/rum*.mjs`, e o ficheiro é restaurado a seguir. O `git status` ficou limpo no fim (`mutantes.txt`).

| ID | Mutante | Resultado |
|---|---|---|
| P01 | o rodapé nunca é montado | morto |
| P02 | o rodapé só liga, não retira | morto |
| P03 | tocar no rodapé não muda nada | morto |
| P04 | rótulos trocados (diz «desligada» quando envia) | **vivo** → morto com 08 (V01) |
| P05 | o rótulo não se atualiza depois do toque | **vivo** → morto com 08 (V02) |
| P06 | seletor errado (na página real não há rodapé) | morto |
| P07 | `<span>` em vez de `<button>` | morto |
| P08 | retirar não marca `enviado` | equivalente: `consentiu()` já é falso; só muda desligar e religar na mesma página |
| P09 | «nao» aparece como «ligada» | **vivo** → morto com 08 (V04) |
| P10 | o interruptor volta a «sem IP» / «pára» | morto |
| P11 | o rótulo deixa de dizer «Medição de desempenho» | **vivo** → morto com 08 (V05) |
| P12 | sem guarda contra um 2.º botão | equivalente: `rodape()` corre 1 vez |
| P13 | controlo `hidden` | **vivo** → morto com 08 (V07) |
| T01 | tira «sem conta, no rodapé…» | morto |
| T02 | o nome no texto deixa de ser o do rótulo | **vivo** → morto com 08 (V06) |
| T03 | aponta para «página inicial» | morto |
| Q01 | reverte o patch 06 (cota só em memória) | morto |
| Q02 | COUNT com a hora em unidades erradas | morto |
| Q03 | COUNT com `>=` | equivalente: só difere com linhas «do futuro» |
| Q04 | COUNT com `<=` (soma as horas anteriores) | morto |
| Q05 | recontar no banco a cada pedido | equivalente: muda só o desempenho |
| Q06 | o contador não sobe no processo | morto |
| Q07 | Retry-After do teto global = 600 | **vivo** → morto com 09 (V12) |
| Q08 | a purga cria o rum.sqlite sem envio | morto |
| Q09 | corpos inválidos contam no teto | morto |
| B01 | sem `--exclude` | morto |
| B02 | `rum.sqlite` sem `*` (o -wal e o -shm vão) | morto |
| B03 | `*.sqlite*` (o community também sai) | morto |
| B04 | `./rum.sqlite*` | morto (o teste é estrito; no busybox e no GNU o efeito é igual) |
| B05 | `--exclude` depois do operando | morto |
| B06 | `--exclude 'rum.sqlite*'` em 2 argumentos | morto (o teste é estrito; o efeito é igual) |
| B07 | `--exclude='community.sqlite*'` a mais | **vivo** → morto com 09 (V13) |
| 43 da R2 | S01–S21, C01–C06, N01–N16 (N04 adaptado ao patch 06) | 40 mortos; S10 e N10 equivalentes (como na R2); N16 vivo na suíte e morto pelo gate do bundle («DIFERENTE») |

Totais contra o HEAD:
- **61 mortos**: 60 pela suíte e 1 (N16) pelo gate do bundle.
- **6 equivalentes**: P08, P12, Q03, Q05, S10 e N10.
- **8 vivos**: P04, P05, P09, P11, P13, T02, Q07 e B07.

Com os patches 08+09 aplicados, os 13 mutantes V01–V13 sobre o código novo ficam **13 mortos e 0 vivos** (`mutantes-com-patches-08-09.txt`). Entre eles estão «(ligar) consente sem aviso» (V08), «escolher() não sincroniza» (V02) e «Configurações não sincroniza» (V09).

**7. Suítes:** só corri o node, isolado, sem servidores nem mutantes a correr ao mesmo tempo.
- `node --test --test-reporter=tap tests/opy/rum*.mjs`: **31/31** verdes (`suite-rum.tap`).
- Suíte completa no HEAD, depois do export: **372 testes · 359 pass · 4 fail · 8 todo · 1 skip** (`suite-full.tap`). As 4 falhas são Fotógrafos, multistore-full-e2e, Pagamentos 2.0 e shipping-multistore, todas do conjunto conhecido, e **nenhuma está fora dele**. O autor teve 358 pass e 5 fail. Aqui passaram «vídeo publicado é trocado pela versão leve» e o «E2E upload fragmentado», que são instáveis no ambiente.
- Com os patches 08+09+10: **380 · 367 pass · 4 fail**, com as mesmas 4 (`suite-full-com-patches.tap`).

## Patches (sobre 1648be81; aplicam sozinhos e juntos: `git apply --check` ok)

| Patch | Ficheiros | Vermelho antes | Verde depois |
|---|---|---|---|
| `08-rum-rodape-estado-e-ligar.diff` | `preview/rum.js`: `sincronizar()` atualiza o rótulo do rodapé e o interruptor de Configurações em cada `escolher()`; «(ligar)» no rodapé chama `banner(true)` e põe o foco no aviso, e só «Permitir» consente; desligar continua direto. Inclui `tests/opy/rum-rodape-estado.mjs` (5 testes) | 3/5 vermelhos no HEAD (`patch08-vermelho-antes.txt`); os outros 2 fixam os mutantes P04/P09/P13/T02 | rum*.mjs 36/36. Bundle: igual. Chrome real (`browser-com-patch08.txt`): depois de «Permitir» o rótulo é coerente (`true`); Enter em «(ligar)» mostra o aviso, `ls` continua `nao` e o foco vai para «Agora não»; «Permitir» dá «ligada (desligar)» e 1 linha; retirar dá 0 beacons e 0 linhas; o interruptor de Configurações fica marcado depois de «Permitir»; CLS 0 e 0 violações de CSP |
| `09-rum-testes-r3.diff` | só testes: `tests/opy/rum-validador-r3.mjs` (há um único tar e as opções são exatamente `--exclude='rum.sqlite*'`; o tar com todas as opções da linha mantém community, payments, shipping e mídia; o 429 global tem Retry-After 3600) | verde no HEAD | mata B07 e Q07 |
| `10-opcional-info-remanencia-readme.diff` | **opcional (INFO 4 e 5)**: `PRAGMA secure_delete=ON` no `rumDb`, e o `--exclude` também no tar manual do README | — | restos: `false` depois do checkpoint; suíte verde |

Nota: o 08 mexe no `rum.js`. O URL servido muda sozinho (hash de conteúdo, INFO 8 da R2). Se quiserem manter a convenção do `?v=` manual, sobem-no nos 2 ramos do page.php e regeneram o bundle.

**Pesquisa de cookies e segredos nesta pasta:** procurei valores de cookie (`uuid.13d.uuid.64hex`, também dentro dos binários), `opy_session=`, `Set-Cookie`, `OPY_SESSION_SECRET=` e hex de 64 nos ficheiros de texto. Resultado: **0 valores**. O único `Set-Cookie` que aparece é um comentário em `backup-restauro.mjs`. O cookie precisa do HMAC feito com o segredo do env, que não foi gravado.

## Veredito global: **APROVADO** (nenhum GRAVE nem MÉDIO aberto)

Os patches 04, 05 e 06 e a exclusão do backup cumprem o que prometem, e A–F não regrediram com o merge da main. Ficam 3 MENOR: o estado desatualizado dos controlos, «(ligar)» sem o aviso e 8 mutantes vivos. Os patches 08 e 09 fecham-nos: são pequenos e foram verificados no Chrome e por mutação. O 10 é opcional.
