# UTAC042.6 — SEG-1 / MEDIÇÃO — Fase 0 (LAB) FECHADA · Fase 1 (RUM) → 042.6.1 PENDENTE

Data: 2026-12-20 (UTC). Executor: Claude Opus 5.5 (Claude Code). Tipo: diagnóstico (Fase 0) + feat (Fase 1, não concluída).
Decisão do operador no fecho: **opção (a)** — fechar a Fase 0 e declarar a Fase 1 como **042.6.1** (regra do enunciado para estouro do HI5/contexto).

## -1.1 Estado do repo e produção
- `origin/main` = `dace9c84` (após `git fetch`). O enunciado dizia `aec83a62`: o desvio são só commits de docs e workflow (`f473468d` 038.1a, `b835a441`/`08c76309`/`9bee045f` medir-vps do 042.5, `dace9c84` logs do 042.5). O código do app é o de `aec83a62`.
- Produção: `curl https://etnias.site/api/health` → `{"ok":true,"commit":"aec83a62"}` (2026-12-20T06:32:39Z). **Nada foi publicado por este UTAC.**
- Worktree `C:/Users/Moltbot/etnias-site-review-v2/wt-utac042.6`, branch `utac042.6/rum`, base `dace9c84`. Junctions (não versionadas): `preview/node_modules` e `scripts/gerar-entrar-bundle/node_modules` → árvore principal (`etnias.site`); `tests/node_modules` é o symlink versionado. **Antes de `git worktree remove`: `cmd //c rmdir` das 2 junctions.**
- Disco: C: 37 GB livres (> 5 GB).
- Folgas do gate-baseline (blobs de `origin/main`): `preview.js` 393 594 B, teto 400 000 (folga 6 406 B); `preview.css` 528 625 B, teto 530 000 (folga 1 375 B); `entrar.js` 32 648 B, teto 40 000; `entrar.css` 54 208 B, teto 85 000. Isto conta para o 042.6.1.
- Pré-existente (não é deste UTAC): `php scripts/export-opy-preview.php` avisa `copy(.../preview//assets/)` e `copy(.../preview//preview/)` (entradas `'/preview/'` e `'/assets/'` na lista do `:60`) e termina com «Exported 33 static preview pages».
- HI1: a suíte completa (`node --test tests/opy/*.mjs`) **não foi corrida** nesta sessão. Não há afirmação sobre ela.

## -1.2 Método da Fase 0 (instrumento)
- **Build:** PHP 8.2.36 (`C:\tools\php\php.exe scripts/export-opy-preview.php`). **Servidor:** `scripts/opy-preview-server.mjs`, `OPY_STORAGE_ENGINE=sqlite`, porta 8126.
- **Dados:** cópia do estado sintético do 042 (`utac042/synth`: 9 011 contas, 7 863 posts…) em `C:\Users\Moltbot\utac042\u0426\data`. Os dados sintéticos tinham 2 defeitos de forma, já vistos no 042 («o estado sintético não passou no snapshot»). Corrigi-os **só nos dados, fora do repo**: 77 comunidades sem `admins` → `[]`, e 7 chaves `{}` vazias → `[]` (`blogArticles, blogNotices, communityNotices, marketProducts, opyBlogs, pageNotices, trilhas`). Scripts: `fix-synth.mjs` e `fix-synth2.mjs`. 1 conta sintética `@example.invalid` (`setup.mjs`).
- **Browser:** Chrome/159.0.8154.108 headless, `puppeteer-core` 26.3.0 (`utac042/tools`), 412x915 `isMobile`, contexto novo por ciclo, cache desligada, abertura do feed desligada (`opy-opening=off`).
- **INP:** cliques (`page.mouse.click` = CDP `Input.dispatchMouseEvent`, isTrusted) e teclas reais. Duas fontes:
  1. o trace do Chrome (`devtools.timeline`, pares b/e de `EventTiming`), que vê também as interações < 16 ms;
  2. a Event Timing API (`PerformanceObserver` 'event' com `durationThreshold` 16 + 'first-input'), como conferência.

  Interação = máximo por `interactionId`. INP da rota = pior interação (n < 50); p50/p95 = sobre as interações.
- **CLS:** maior janela de sessão (1 s/5 s), sem `hadRecentInput`. «CLS de carga» = shifts antes da 1.ª interação.
- **CSS:** CDP `CSS.startRuleUsageTracking` → `stopRuleUsageTracking`. ⚠️ O Chrome 159 devolve **só as regras usadas**, por isso o «% de regras» calculado só com `ruleUsage` dá sempre 100 % (provável causa do «não fiável» do 042). O denominador passou a ser o **CSSOM** (`CSSStyleRule`, recursivo em @media/@supports/@layer). Os bytes são a união dos intervalos usados sobre o tamanho da folha, como no separador Coverage.
- **Ciclos:** por rota, 4 ciclos com CPU 4x (2 passagens × 2) e 2 com CPU 1x. Rede sem throttle (loopback).
- **Scripts e brutos** (fora do repo): `C:\Users\Moltbot\utac042\u0426\` → `measure-0426.mjs`, `nav-0426.mjs`, `resumir.mjs`, `cpu-ref.mjs`, `controle/`; `out/fase0.json`, `out/fase0-b.json`, `out/fase0-consolidado.json`, `out/fase0-cls-todas.json`, `out/fase0-cls-sintese.txt`, `out/fase0-entrar-cls.txt`, `out/fase0-nav.json`, `out/cpu-ref.txt`.

## -1.3 Controlos positivos (o medidor distingue)
- **INP:** página estática `controle/controle.html`.
  - O botão com 200 ms de trabalho síncrono mede **203–234 ms** (trace: 214,1/223,3/234,3 a 4x; 203,1/217/218,1 a 1x).
  - O botão barato mede **7,5–25,6 ms**.
  - A 1x, a API com limiar de 16 ms viu só 3 das 5 interações. O trace viu as 5, o que justifica a fonte principal.
- **CSS:** folha com 4 regras (`.usada`; `.nunca`; `@media (min-width:2000px){.usada}`; `.depois`, aplicada só após clique) → CSSOM 4, usadas **exatamente 2** (`.usada { color: red; }`, `.depois { color: pink; }`) = 50 %.
- **CPU no destino das navegações:** laço de 50 ms dá 218 948 iterações a 1x e 45 019 a 4x (`cpu-ref.mjs`). As páginas de destino deram 44 316–66 264, logo o throttle está aplicado (~3,3–4,9x).

## -1.4 Resultados — Fase 0 (LAB), 2026-12-20

### Tabela principal (5 rotas do enunciado)
| rota | CPU | n (ciclos) | INP p50 | INP p95 | INP máx | CLS de carga | CSS bytes % / regras % | ferramenta |
|---|---|---|---|---|---|---|---|---|
| /entrar/ | 4x | 44 (4) | 46,4 | 244,8 | 446,1 | 0 (⚠️ intermitente: 0,26–0,33, ver achado 3) | 46,2 / 44,3 de 420 | trace EventTiming + ET API; CDP CSS + CSSOM |
| /entrar/ | 1x | 22 (2) | 16,6 | 47,9 | 49,6 | 0 | — | idem |
| / (feed) | 4x | 36 (4) | 65,4 | 197,7 | 198,2 | 0,0475 | 5,2 / 5,4 de 4 930 | idem |
| / (feed) | 1x | 18 (2) | 49,6 | 65,1 | 65,1 | 0 | — | idem |
| /chat/ | 4x | 44 (4) | 31,6 | 55,2 | 57,2 | 0,0544 | 6,4 / 5,8 de 4 930 | idem |
| /chat/ | 1x | 22 (2) | 14,9 | 24,4 | 27,5 | 0 | — | idem |
| /guardiao/ | 4x | 32 (4) | **265,6** | **431,3** | **580,9** | 0,0557 | 7,9 / 7,2 de 4 930 | idem |
| /guardiao/ | 1x | 16 (2) | 81,4 | 110,4 | 110,4 | 0,0557 | — | idem |
| /mercado/ | 4x | 48 (4) | 39,5 | 73,7 | 85,9 | 0,0123 | 4,3 / 4,4 de 4 930 | idem |
| /mercado/ | 1x | 24 (2) | 13,5 | 27,7 | 31,2 | 0 | — | idem |

Notas da tabela:
- O INP está em ms. A API (limiar 16 ms) confirma o máximo de cada linha com ±4 ms (ex.: /guardiao/ 4x, trace 580,9 vs API 584).
- O CLS da sessão (carga + interações) é igual ao CLS de carga em todas as linhas: **todos os shifts aconteceram antes da 1.ª interação.**
- A cobertura CSS foi medida após carga e interações, a CPU 4x. As 2 medições por rota deram valores idênticos.

Piores passos (mediana, CPU 4x):
- /guardiao/: aba «Denunciar» 366 ms, «Mapa vivo» 271 ms, camada «Terras» 266 ms. **Todas** as abas e camadas custam 238–366 ms.
- /entrar/: aba «Criar conta» 191 ms.
- / (feed): 65–67 ms. A 1x continua em ~50–65 ms, ou seja, o custo do feed não escala com a CPU. Hipótese não verificada: render/apresentação.

### Cobertura CSS por folha (CPU 4x, após interações)
| rota | preview.css (533 610 B, 4 423 regras) | opy.css (48 538 B) | components.css | jogos.css | entrar.css (54 984 B) |
|---|---|---|---|---|---|
| /entrar/ | não carregada | não carregada | 4,1 % | não carregada | 51,1 % (180/347 regras) |
| / | 2,8 % (141 regras) | 29,1 % | 0 % | 0 % | — |
| /chat/ | 4,2 % (165) | 27,8 % | 0 % | 0 % | — |
| /guardiao/ | 6,0 % (235) | 27,2 % | 2,7 % | 0 % | — |
| /mercado/ | 1,9 % (97) | 28,3 % | 0 % | 0 % | — |

Só carga, sem interações, nas 36 rotas exportadas (`out/fase0-cls-sintese.txt`): 0,8 % (/privacidade/, /termos/) a 6,9 % (/guardiao/) do CSS total, e 35,4 % no /entrar/.

### CLS em todas as rotas exportadas (36; só carga; 1 ciclo a 4x + 1 a 1x)
- **33 de 36 rotas com CLS > 0 a 4x**, entre 0,0084 e 0,0617. Máximos: /grupos/ 0,0617, /fotografos/ 0,0614, /chat/ 0,0577, /guardiao/ 0,0557.
- A 1x: CLS 0 em todas, exceto /admin/ (0,0116) e o /guardiao/ das passagens interativas (0,0557).
- **O «CLS 0 em todas as rotas» do 042 não se reproduz a CPU 4x.** Todos os valores ficam abaixo de 0,1 («bom»), **exceto o /entrar/ (achado 3).**
- /sobre-a-previa/ redireciona para /sobre/ (301, esperado).

### Navegação entre páginas (pedido do operador a meio do UTAC)
Método: clique trusted num link da página A até a página B pintar. `t0` = `performance.timeOrigin + now()` em A; em B: timeOrigin, Navigation Timing, FCP e LCP. Cache ligada (A visitada antes), CPU 4x provado no destino, n = 3 por par, valores = medianas em ms.

| par | via | saída | TTFB | FCP | LCP (máx) | DCL | load | KiB |
|---|---|---|---|---|---|---|---|---|
| / → /chat/ | clique | 45 | 60 | 501 | **917 (1 073)** | 743 | 779 | 39 |
| /chat/ → /mercado/ | assign* | 5 | 16 | 285 | 569 (674) | 393 | 446 | 25 |
| /mercado/ → /guardiao/ | assign* | 5 | 17 | 293 | 477 (493) | 434 | 460 | 25 |
| /guardiao/ → / | clique | 23 | 37 | 431 | 783 (795) | 683 | 727 | 52 |
| / → /perfil/ | assign | 10 | 23 | 326 | 690 (723) | 515 | 626 | 29 |
| /perfil/ → /configuracoes/ | assign* | 6 | 17 | 354 | 538 (747) | 417 | 462 | 29 |

Notas:
- «assign*» = o clique não navegou em 8 s (o link encontrado estava coberto ou fora do ecrã) e usou-se `location.assign`. Nessas linhas a «saída» não inclui o clique.
- «assign» = não havia link visível para o destino.
- Síntese: saída 5–45 ms, FCP 0,29–0,50 s, LCP 0,48–0,92 s (pior mediana: / → /chat/ 917 ms).
- ⚠️ **Correção ao meu resumo anterior ao operador:** eu tinha escrito «pior caso /guardiao/ → /, LCP ~0,8 s». A pior mediana medida é / → /chat/, com 917 ms.
- **Slow 4G: n/d.** Com a emulação de rede ligada, o TTFB continuou em 16–42 ms (impossível sob 150 ms de latência).
  - Causa provável: o `sw.js:88` responde às navegações com `pageNetworkFirst`, e o fetch do service worker não passa pela emulação da página.
  - A 1.ª tentativa, com `cdp.send` direto, também não aplicava a emulação no destino e foi descartada (`out/fase0-nav.txt` é a 2.ª).
  - O tempo real com rede lenta vai ser medido no campo, com a métrica `nav` do RUM (042.6.1).

## -1.5 Achados (não corrigidos; fora do escopo «não otimiza nada»)
1. **/guardiao/** é o único problema de INP: p95 431 ms e máx 581 ms a 4x («precisa melhorar», 200–500 ms); p95 110 ms a 1x. Abrange todas as abas e camadas do mapa. Candidato a UTAC próprio.
2. **O CLS 0 do 042 não se reproduz:** 33/36 rotas com 0,008–0,062 a 4x, todos na carga. Dentro de «bom».
3. **/entrar/ tem um deslocamento intermitente de 0,26–0,33 aos 400–800 ms**, em 3 de 7 amostras só de carga a 4x (0,3219 · 0,262 · 0,328).
   - O Chrome marcou 2 desses shifts com `hadRecentInput=true` sem ter havido input (provável artefacto do headless), e por isso o CLS calculado deu 0. Num utilizador real contariam: CLS «ruim» (> 0,25), intermitente.
   - Causa não investigada.
4. **preview.css** (533 KB crus, ~108 KB zstd em produção, medido no 042): só **1,9–6,0 %** dos bytes é usado por rota.
5. **Feed:** ~50–65 ms por interação também a 1x. O custo não escala com a CPU (hipótese de render, não verificada).
6. **Instrumento do 042:** sem o denominador do CSSOM, o «% de regras» CSS sai sempre 100 %.

## -1.6 Conflitos e decisões do operador (R18, respondidas em 2026-12-20 pelo AskUserQuestion)
- **C1 (enunciado × medido):** o enunciado pede «/api/health continua aec83a62 após o deploy». Mas o health mostra o `GIT_COMMIT` da imagem, logo qualquer deploy da Fase 1 mostra o SHA do merge. **R18-C1: health = SHA do merge.** A prova de «app principal inalterado» faz-se por outro meio: o diff (só ficheiros do RUM + ganchos) e o `/api/rum` + health a responder.
- **R18-1 · consentimento:** opt-in obrigatório, com banner no 1.º acesso + interruptor em Configurações > Seus dados e privacidade.
- **R18-1b · alcance:** banner e medição também no **/entrar/**.
- **R18-2 · armazenamento:** **rum.sqlite** novo (não toca no community.sqlite).
- **R18-3 · retenção:** **90 dias**, purga automática de hora em hora no próprio servidor.
- **R18-4/5 · país e IP:** **sem país e sem IP.** Não há base GeoIP no repo, e o IP truncado /16 não serve sem país. O IP só existe em memória, para o rate-limit.
- **R18-4b · DAU:** pela marca **«1.º envio do dia»** (localStorage guarda só a data, sem ID). Conta navegadores com consentimento, não pessoas.
- **R18-4c · hit rate de mídia:** só 2 contagens por pageview (pedidos, vindos da cache); **nunca URLs** (o id da mídia é a chave de acesso).
- **R18-6 · análise:** script node local, sem dashboard nem terceiros.
- **R18-7 · política:** **parágrafo novo na /privacidade/** (o que se mede, base legal = consentimento, retenção, como retirar).
- **R18-8 · erros de JS:** fora desta fase.
- **R18-9 · titular:** export/purga por titular **dispensados** (sem PII nem identificador). Retirar o consentimento para o envio na hora e apaga a preferência local. «Anonimizado» só depois de o validador confirmar (L6).
- **R18-10 · testes:** só dados sintéticos.
- **Pedido extra do operador (a meio do UTAC):** medir também o tempo de navegação entre páginas. Foi feito na Fase 0 (tabela acima), e foi acrescentada a métrica de campo `nav` ao código do RUM (042.6.1).

## -1.7 Veredito
- **UTAC042.6 = Fase 0 FECHADA** (INP, CLS, CSS e navegação medidos, com controlos positivos).
- **UTAC042.6.1 = Fase 1 PENDENTE.** O UTAC042.6 **não** se declara fechado como um todo.

## 042.6.1 — o que existe e o que falta
**Existe** (branch local `utac042.6/rum`, commit WIP sem push, sem PR, **não é entrega**):
- código: `preview/server/rum.mjs` (POST /api/rum: Origin, 2 KiB, 30/10 min por IP em memória, só campos conhecidos, UA resumido no servidor, hora arredondada, `purgeRum`), `preview/server/rum-analise.mjs` e `preview/rum.js` (banner opt-in, CSSOM, sendBeacon, `nav` via sessionStorage, `OpyRum.renderSettings`);
- ligações: rota e purga horária em `scripts/opy-preview-server.mjs`, `<script>` nos 2 ramos do `preview/page.php`, `rum.js` no `export-opy-preview.php`, gancho de 1 linha no card da LGPD do `preview.js`;
- texto e bundle: parágrafo `#desempenho` no `legal.php`; `entrar.js`/`entrar.css` regenerados (só muda a linha de sha256; `--verificar` = igual);
- testes: `tests/opy/rum.mjs` (7 casos).

**Falta:**
1. **Destravar 2 testes.** A tabela `rum_events` só é criada no 1.º insert, e o teste lê o banco antes («no such table»): criar no arranque, ou o teste tolerar a ausência. Há também o EBUSY na limpeza no Windows (fechar o handle antes de `rm`, como o `helpers-server.mjs`).
2. **E2E do banner no browser:** opt-in, opt-out, nenhum POST antes do consentimento, interruptor nas Configurações, CLS 0 do banner.
3. **CI:** lint, build, unit e gate-baseline (o audit é pré-existente, 036.3). Conferir as folgas do gate (secção -1.1) e o `--verificar` do bundle.
4. **PR + merge** (`[skip actions]` se o merge não for para publicar).
5. **Validador adversarial em 2 rondas:** PII? consentimento? retenção? «anonimizado» vs «pseudónimo»? Servidor fresco por endpoint; o validador corrige no worktree dele.
6. **Deploy** via `deploy.yml` + aprovação do `pending_deployment`, se autorizada.
7. **Logs** SEG-2/4/5/6.
8. **Verificação pós-deploy:** `/api/rum` responde; o banner aparece no 1.º acesso; os dados chegam ao `rum.sqlite`; `/api/health` = **SHA do merge** (não `aec83a62`; C1 já decidido).

**Produção:** `aec83a62` mantém-se. Este UTAC não tocou na VPS, não fez deploy, não abriu PR e não fez push.
