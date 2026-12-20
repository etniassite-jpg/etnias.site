# UTAC042.7.1 — SEG-4 · VALIDADOR ADVERSARIAL (1 ronda)

- **Commit sob teste:** `cf76f603947ae33a4b6543a2caec53ffcecea55c` (branch `utac042.7.1/residuos`, PR #29), base `origin/main` = `64dd4cad`
- **Worktree do validador:** `C:\Users\Moltbot\etnias-site-review-v2\wt-utac042.7.1-val` (detached em `cf76f603`)
- **Produção (só leitura):** `curl https://etnias.site/api/health` → `{"ok":true,"commit":"1b23c9c1"}` HTTP 200. Nada foi mexido em produção, em `etnias.site/pre`, no banco nem nos worktrees `wt-utac042.7.1`/`wt-utac042.6`.
- **Data:** 2026-12-20

## VEREDITO: **APROVADO COM RESSALVAS**

O código dos 5 fixes está correto: não achei defeito em `preview.js`. Os símbolos que faltavam (`marketStatusLabel`, `commentPhotos`, `readCommentPhoto`) deixaram de ser globais não declarados, o corpo movido é idêntico byte a byte, o bundle `/entrar/` está coerente e a suíte local bate com o que o construtor reportou (com o build da prévia).

As ressalvas são **buracos do teste novo**: **3 mutantes meus sobreviveram** (V-1, V-2, V-3). Por esses caminhos o defeito pode voltar com a suíte verde. Um deles (V-1) é exactamente o padrão que gerou o A-7: uma função declarada em coluna 0 dentro de outra função. Deixo abaixo um patch do teste já verificado: o original continua 5/5 e os 3 mutantes passam a morrer.

---

## Tabela de casos

| # | Caso | O que corri | Prova (saída) | Resultado | Controlo positivo |
|---|---|---|---|---|---|
| 1a | Bundle `/entrar/` | `node scripts/gerar-entrar-bundle.mjs --verificar` | `igual preview/entrar.js` · `igual preview/entrar.css` · exit=0 | OK | — |
| 1b | Só o cabeçalho mudou | `git diff -U0 64dd4cad cf76f603 -- preview/entrar.js preview/entrar.css` | `2 files changed, 2 insertions(+), 2 deletions(-)`, ambos `@@ -1 +1 @@`, muda só `preview.js=4b5fd89b638af91f`→`bd26b2cd7dea9535` | OK | `corpo=992022476946dac3` inalterado |
| 1c | Hash do cabeçalho = sha256[:16] do `preview.js` com LF | node: sha256 raw vs normalizado LF | raw (CRLF) `fb4604da28100969` · **LF `bd26b2cd7dea9535`** · blob git `bd26b2cd7dea9535`; `preview.css` LF `a4807a068525b71d` e `opy.css` LF `32ce3e8e73499a89` também batem | OK | o raw CRLF **não** bate (era o esperado) |
| 2a | A-5: função reposta igual ao release | `git show 8a14992f:preview/preview.js` :1600 vs `cf76f603` :2275 | md5 da linha `f534acf1c06964a4626a23ac0585723b` nos dois → **LINHA IDENTICA** | OK | — |
| 2b | A-5: outros símbolos inexistentes | análise de escopo (acorn, `tools/globals.mjs`) em 5 revisões | `64dd4cad`/`1b23c9c1`: `commentPhotos@947 readCommentPhoto@955 marketStatusLabel@2333` + base; **`cf76f603`: só `liveBlock OpyUI openLiveViewer liveUi`**, o mesmo conjunto de `8a14992f` e `c98afa09` | OK (sem regressão nova) | a ferramenta encontra os 3 símbolos na base, logo detecta o defeito |
| 2c | A-5: uso real `member:true` ativo/vendido/expirado/sem `expiresAt` | teste A-5 (expressão real de `areaDetail` em vm) + mutante V-M1 | `ok 1` · V-M1 (`'Expirado'`→`'Expirada'`) **MORTO** em A-5 | OK | V-M1 mostra que o rótulo é verificado |
| 3 | A-6: `commentPhotos` | grep + escopo + teste A-6 + V-M2 | só `:64` (decl) e `:948` (`.has`). Nunca há `.set` (Map sempre vazio). Sem colisão (deixou de ser global). V-M2 (Map pré-carregado com `p1`) **MORTO** em A-6 | OK (ver V-5) | — |
| 4 | A-7: corpo movido igual, sem closure | `tools/a7.mjs` (escopo nas 2 revisões) | base e head: len 2348, sha `e2ecb077379651ef`, **identico=true**; closure-externo: **(nenhum)**; `typedDataUrl` resolve a topo; usos `:428 openCommentsSheet` e `:956 renderPost` → **top** nos dois | OK | `openCommentsSheet` continua a resolver `readCommentPhoto` (escopo). **Folha de comentários em browser: não medido** |
| 5 | A-2: bind do inbox | leitura `:610-634`, `:2462`, `page.php:13`, `preview.css`, teste A-2 + V-M5/V-M6 | guarda `!inboxLink.dataset.inbox` → liga uma vez só (V-M5 **MORTO**); seletor verificado (V-M6 **MORTO**); link vem do `page.php` (servidor) e `paintUnread`/`opy.js enhanceHeader` só mexem em badge/atributos, portanto o bind não se perde no `render()`; `.opy-inbox`: 30 regras em `preview.css` | OK por leitura e vm | **Não medido em browser** (abrir/fechar, celular→`/chat/`) |
| 6 | A-1: `refresh()` em dois `try` | leitura do diff + teste A-1 + V-M3/V-M4/V-M7 | rede → «Conexão indisponível» + `return` (V-M3 **MORTO**); mensagem de código no ramo de rede (V-M4 **MORTO**); **401 não testado (V-M7 SOBREVIVEU)** | OK no código; buraco no teste | — |
| 7 | Higiene `/data/` | `git check-ignore -v --no-index` | `data/payments.sqlite`, `data/shipping.sqlite`, `data/x.sqlite-wal`, `data/sub/y.db` → `.gitignore:27:/data/`; `iara/kit/data/config.json` e `preview/server/data/x.json` → **NÃO ignorados**; `git ls-files data/` = 0; `iara/kit/data/config.json` continua versionado | OK | a suíte criou de facto `data/payments.sqlite`, `shipping.sqlite`, `private-receipts/` na raiz e ficaram ignorados |
| 8a | Teste novo | `node --test --test-reporter=tap tests/opy/utac04271-residuos.mjs` | `# tests 5 # pass 5 # fail 0` | OK | — |
| 8b | Mutantes meus (9) | `tools/mutantes.mjs` (aplica, corre o teste, restaura e verifica o md5 a cada mutante) | 6 MORTOS / **3 SOBREVIVERAM** (tabela abaixo); md5 final `9a9bb0b0…` = original | **Ressalva** | — |
| 8c | Patch do teste (V-1..V-3) | `tools/patch-teste.mjs` (aplica o patch, corre o original + 3 sobreviventes, restaura) | original `pass=5 fail=0`; V-M7 → cai A-1; V-M8 → cai A-5; V-M9 → cai A-2; md5 teste e preview.js == originais | patch fecha os 3 | — |
| 9a | Servidor local `:8131` | `curl http://127.0.0.1:8131/api/health` | `{"ok":true,"commit":null}` HTTP 200; PID 27128 `start.mjs …\wt-utac042.7.1 …\u04271\data 8131`; `preview.js` do construtor e do `dist` dele: md5 `9a9bb0b0…` = o meu | OK | — |
| 9b | Detalhe do anúncio | `tools/detalhe.mjs` (cookie lido do ficheiro, não impresso) | HTTP 200, `item: {member:true, status:"ativo", expiresAt:1800347577805, sold:false, price:"R$ 10"}` | OK | **sem cookie → HTTP 401** |
| 9c | Página `/mercado/?id=…` | GET HTML com cookie | HTTP 200, `data-preview-route=products`, carrega `assets/preview.js`, `<li class="messages-notification-container"><a href="/chat/" …>` presente | HTML OK | «Ativo até …» renderizado e `data-inbox="1"` no DOM: **não medido em browser** |
| 10a | Suíte, sem build | `node --test tests/opy/*.mjs < /dev/null` | 341 / 326 pass / **6 fail** (as 4 do construtor + `lgpd.mjs:90` `/privacidade/` 404 + `security.mjs:99` `sw.js` cache-control null) | ambiente (V-6) | — |
| 10b | As 2 falhas extra isoladas | `php scripts/export-opy-preview.php` (PHP 8.2.36) e depois cada teste | `lgpd` 6/6 · `security` 9/9 | ambiente confirmado | sem build reproduz a falha (1/6, 1/9) |
| 10c | Suíte com build | `node --test tests/opy/*.mjs < /dev/null` | **341 / 328 pass / 4 fail** = construtor: fotogravos, multistore-full-e2e, payments-v2, shipping-multistore, todos `EPERM rmSync` no `%TEMP%`; 8 todo, 1 skip | OK | `git diff --stat 64dd4cad cf76f603 -- preview/server scripts tests/opy/helpers-server.mjs` vazio: o commit não toca no servidor |

### Mutantes do validador (todos diferentes de M1..M6 do construtor)

| Mutante | pass/fail | Caiu | Veredito |
|---|---|---|---|
| V-M1 rótulo `'Expirado'`→`'Expirada'` | 4/1 | A-5 | MORTO |
| V-M2 `commentPhotos.has` devolve true (`commentPhotos.set('p1',1)` na const) | 4/1 | A-6 | MORTO |
| V-M3 tira o `return` do catch de rede do `refresh()` | 4/1 | A-1 | MORTO |
| V-M4 mensagem de erro de código no ramo de rede | 4/1 | A-1 | MORTO |
| V-M5 `dataset.inbox='1'`→`dataset.inbx='1'` (liga 2×) | 4/1 | A-2 | MORTO |
| V-M6 seletor do `chatHeaderLink` trocado | 4/1 | A-2 | MORTO |
| **V-M7** 401 do `refresh()` deixa de redirecionar (`e.status===4010`) | **5/0** | — | **SOBREVIVEU** → V-3 |
| **V-M8** `marketStatusLabel` aninhada (coluna 0) dentro de `openInboxPopover` | **5/0** | — | **SOBREVIVEU** → V-1 (a análise de escopo do ficheiro mutado volta a dar `marketStatusLabel` global, ou seja, o ReferenceError de produção volta) |
| **V-M9** bind do inbox tirado do `render()` (código morto em `openInboxPopover`) | **5/0** | — | **SOBREVIVEU** → V-2 |

Restauro: o md5 do `preview.js` foi verificado após cada mutante (`restaurado=true` ×9) e no fim: `9a9bb0b090b061140eb365dd8817298f` = original.

---

## Achados

### V-1 — Teste A-5 não verifica o escopo de `marketStatusLabel` · **Média (ressalva)**
O teste procura `^function marketStatusLabel` em qualquer sítio e corre-a isolada em vm. Se a função for parar em coluna 0 **dentro de outra função**, que é o mesmo padrão que causou o A-7 (`readCommentPhoto` estava em coluna 0 dentro de `openCommentsSheet`), o teste passa 5/5 e o ReferenceError volta ao `/mercado/?id=…` (V-M8: a análise de escopo do ficheiro mutado confirma `marketStatusLabel` global). **Patch:** P1 abaixo.

### V-2 — Teste A-2 não verifica que o bind é executado pelo `render()` · **Média (ressalva)**
O teste extrai a linha do bind por regex e corre-a em vm. Não prova que ela está no corpo do `render()`. Mover o bind para código morto deixa o teste verde e o painel nunca abre (V-M9). Foi exactamente assim que o bind se perdeu no merge 038.1a. **Patch:** P2.

### V-3 — O refactor moveu o ramo 401 do `refresh()` e nenhum teste o cobre · **Média (ressalva)**
O ramo `e.status===401 → location.replace('/entrar/?next=…')` foi movido para o 1.º catch, e o teste A-1 só cobre «erro de código» e «rede». Desligar o redirect passa 5/5 (V-M7). Por leitura, o comportamento atual está certo: um 401 só nasce em `apiRaw`/`postWithProgress` (assíncrono) e o `render()` é síncrono e não faz `await`, logo nenhum 401 se perde no 2.º catch. **Patch:** P3 (caso C).

### V-4 — `profundidade[n]` no teste A-7 está desfasado de uma linha · **Baixa (nit)**
`profundidade` é indexado a 0: `d[ln]` = profundidade no início da linha `ln+1`. O teste usa `profundidade[decl.n]` com `n` 1-based, ou seja, lê a linha **seguinte**. Funciona por acaso porque `readCommentPhoto` e `render` abrem chaveta e continuam na linha de baixo. Numa função de uma linha (como `marketStatusLabel`) dá falso negativo: medi isto quando a minha primeira versão de P1/P2 com `[n]` falhou no código original (`pass=3 fail=2`). P1/P2 usam `[n - 1]`. Recomenda-se corrigir também o A-7 para `[n - 1]`.

### V-5 — `commentPhotos` é um Map que nunca é escrito · **Informativo**
Só existe `commentPhotos.has(post.id)` (`:948`); não há `.set` em parte nenhuma. O fix elimina o ReferenceError, mas a expressão equivale a `!input.value.trim()`. Mudança visível (por leitura): antes, ao apagar o texto, o listener lançava antes de atribuir e o botão «Enviar» ficava aceso com o campo vazio (o `input.required=true` bloqueava o envio). Agora apaga corretamente. Não é defeito. É resíduo do merge, a remover ou a ligar ao fluxo de foto noutro UTAC.

### V-6 — A suíte local depende de `preview/dist` (build PHP) e isso não está declarado · **Informativo (ambiente)**
Sem `php scripts/export-opy-preview.php`, `lgpd.mjs:90` e `security.mjs:99` falham (o servidor de teste serve `preview/dist/public`), o que dá 6 falhas em vez de 4. Com o build fica 341/328/4, igual ao construtor. Não é defeito do commit. O SEG-2 devia registar a pré-condição.

### V-7 — `openInboxPopover` faz `preventDefault` em Ctrl/Cmd+clique (≥1024 px) · **Baixa (pré-existente, por leitura)**
Reintroduzido tal como estava em `c98afa09`: não dá para abrir `/chat/` noutra aba com Ctrl/Cmd+clique em ecrã largo. O clique do meio (`auxclick`) não é afetado. **Não medido em browser.**

### Notas de leitura sobre o A-1 (sem achado)
- `feedGen`/`notModified`: inalterado, dentro do 1.º `try`, com `return`.
- Rota `entrar`: o 1.º catch é idêntico. No 2.º `try`, um erro em `safeNext`/`location.replace` passa a mostrar o banner em vez de sair calado. É um caso-limite e não o considero defeito.
- `restoreFeedFromSession` tem `try/catch` próprio. `mustChangePassword` fica no 2.º `try`.
- «Erro de rede dentro do `render()`» não acontece de forma síncrona. O que se perde é só o texto do erro no banner: fica a mensagem genérica, e o stack vai para `console.error`. Aceitável.
- O banner `#community-error` continua a aparecer: os dois ramos usam `showError`. Risco pré-existente: se `.middlecol` não existir, `showError` lança.
- O `refresh()` continua a nunca rejeitar (salvo no caso pré-existente de `showError`).

---

## Patch exacto que fecha V-1, V-2 e V-3 (verificado: original 5/5; V-M7, V-M8 e V-M9 passam a morrer)

Ficheiros: `C:\Users\Moltbot\utac042\u04271v\patch-teste-V1-V3.diff` e a versão já corrigida `utac04271-residuos.corrigido.mjs` (LF). Saída: `patch-teste-saida.txt`.

```diff
--- a/tests/opy/utac04271-residuos.mjs
+++ b/tests/opy/utac04271-residuos.mjs
@@ -66,6 +66,8 @@
 test('UTAC0427.1 A-5: marketStatusLabel existe e areaDetail (uso real) resolve o rótulo do anúncio de membro', () => {
   const decl = linhaQue(/^function marketStatusLabel\(x\)\{/);
   const uso = linhaQue(/if\(type==='mercado'\)facts\.push\(/);
+  const rend5 = linhaQue(/^function render\(\)\{/);
+  assert.equal(profundidade[decl.n - 1], profundidade[rend5.n - 1], `marketStatusLabel (linha ${decl.n}) não é de topo`);
   assert.match(uso.txt, /x\.member\?marketStatusLabel\(x\)/, 'o uso em areaDetail mudou de forma: rever este teste');
@@ -126,6 +128,8 @@
 test('UTAC0427.1 A-2: o link de mensagens do cabeçalho recebe o bind do openInboxPopover (uma só vez)', () => {
   const bind = linhaQue(/inboxLink\.addEventListener\('click',openInboxPopover\)/);
   assert.match(bind.txt, /!inboxLink\.dataset\.inbox/, 'o bind tem de ter a guarda dataset.inbox (render corre a cada estado)');
+  const rend2 = linhaQue(/^function render\(\)\{/), ri = intervalo('render'), pb = js.indexOf(bind.txt);
+  assert.ok(pb > ri.ini && pb < ri.fim && profundidade[bind.n - 1] === profundidade[rend2.n - 1] + 1, `o bind (linha ${bind.n}) não está no corpo de render()`);
   const declLink = linhaQue(/^const chatHeaderLink=\(\)=>/);
@@ -179,4 +183,12 @@
   await vm.runInContext('refresh()', ctxRede);
   assert.match(conexao.textContent, /Conexão indisponível/, 'falha de rede tem de continuar a dizer «Conexão indisponível»');
   assert.match(chamadas.erro.at(-1) || '', /servidor/i);
+
+  // C: 401 — redirect para /entrar/?next=…, sem banner nem «Conexão indisponível».
+  conexao.textContent = ''; chamadas.erro.length = 0; const saiu = [];
+  const ctx401 = base({ api: async () => { throw Object.assign(Error('Sessão expirada'), { status: 401 }); }, render: () => { throw Error('não devia desenhar'); }, location: { pathname: '/mercado/', search: '?id=1', replace: (u) => saiu.push(u) } });
+  vm.runInContext('var state=null;' + fonte, ctx401);
+  await vm.runInContext('refresh()', ctx401);
+  assert.deepEqual(saiu, ['/entrar/?next=' + encodeURIComponent('/mercado/?id=1')], '401 não redirecionou para /entrar/');
+  assert.equal(chamadas.erro.length, 0); assert.equal(conexao.textContent, '');
 });
```

Saída verificada:
```
original  pass=5 fail=0 caiu=-
V-M7      pass=4 fail=1 caiu=A-1
V-M8      pass=4 fail=1 caiu=A-5
V-M9      pass=4 fail=1 caiu=A-2
md5 teste 2d10d5c523fe8448e18cccf13a6ca0f3 == orig true | md5 preview.js 9a9bb0b090b061140eb365dd8817298f == orig true
```

---

## O que NÃO medi

- **Browser: não medido.** Não verifiquei «Ativo até …» renderizado em `/mercado/?id=c80f4cac-…`, `data-inbox="1"` no DOM, abrir/fechar o painel `opy-inbox` em ≥1024 px, o celular a navegar para `/chat/`, o clique com `previewRoute==='messages'`, o Ctrl+clique (V-7) e a folha de comentários (`openCommentsSheet`) como controlo positivo. O Playwright-core 1.59.1 com chromium-1217 está disponível, mas o script não chegou a ser escrito/corrido nesta ronda.
- **A-1 no browser real**: o erro de código do `render()`, o 401 e a rede só foram medidos em vm (teste A-1 e mutantes) e por leitura.
- **CI do PR #29**: não reconsultei os checks (lint/build/unit/gate-baseline/audit). Fica a valer o que o construtor declarou.
- **As 4 falhas de ambiente na base `64dd4cad`**: não re-corri a suíte na base. Inferi que são de ambiente porque são `EPERM rmSync` em `%TEMP%` e porque o commit não toca no código de servidor (diff vazio).
- **`liveUi`** (global não declarado, presente igual no release `8a14992f`): a definição noutro script não foi confirmada (o grep foi interrompido). É pré-existente e fora do âmbito. `liveBlock`, `OpyUI` e `openLiveViewer` aparecem em `preview/live.js`/`ui.js`.

## Observação de procedimento
Numa inspeção do `account.json`, o valor do cookie `opy_visitor` apareceu **uma vez na saída da minha ferramenta** (fiz split por `=` e o campo já guarda só o valor). **Não foi escrito em nenhum ficheiro nem neste relatório.** Depois disso, o cookie só foi lido dentro de `tools/detalhe.mjs` a partir do ficheiro. Trata-se de uma sessão sintética local. Se quiserem, rodem a sessão.

## Ficheiros desta ronda (`C:\Users\Moltbot\utac042\u04271v\`)
- `SEG-4_VALIDADOR.md`: este relatório
- `suite.txt` (suíte sem build, 341/326/6) e `suite2.txt` (com build, 341/328/4)
- `residuos-tap.txt` (5/5), `mutantes-saida.txt` (9 mutantes), `patch-teste-saida.txt`, `patch-teste-V1-V3.diff`, `utac04271-residuos.corrigido.mjs`
- `md5-inicial.txt` e `md5-final.txt` (iguais)
- `tools/`: `scope.mjs` (cópia da do validador anterior, apontada para o acorn do meu worktree), `globals.mjs`, `a7.mjs`, `detalhe.mjs`, `mutantes.mjs`, `patch-teste.mjs`

## Estado do meu worktree (restaurado)
```
$ git rev-parse HEAD
cf76f603947ae33a4b6543a2caec53ffcecea55c
$ git status --porcelain --ignored
!! preview/node_modules/
!! scripts/gerar-entrar-bundle/node_modules/
$ git status --short
(vazio)
$ diff md5-inicial.txt md5-final.txt   → MD5 FINAL == INICIAL
9a9bb0b090b061140eb365dd8817298f *preview/preview.js
3ec6ad9b659753e47b63ef7efeb78c87 *preview/entrar.js
254464fcc510b01ec48ad65fb835b9c2 *preview/entrar.css
2d10d5c523fe8448e18cccf13a6ca0f3 *tests/opy/utac04271-residuos.mjs
eb639687dfa090ce76a0458c8cfeec82 *.gitignore
```
Apaguei `data/` (criado pela suíte) e `preview/dist/` (criado pelo meu build PHP), ambos ignorados. Ficaram só as junctions `node_modules`, que já existiam. Sem commits, push, merge nem deploy. O servidor `:8131` do construtor não foi parado e os dados sintéticos dele não foram alterados (só GETs).

---

## Aplicação pelo construtor (20/12, 06:52 SP)

- **Veredito aceite**: APROVADO COM RESSALVAS. O código dos 5 fixes não foi refutado; as 3 ressalvas (V-1, V-2, V-3) eram buracos do teste e foram fechadas.
- **Patch aplicado**: `tests/opy/utac04271-residuos.mjs` = `utac04271-residuos.corrigido.mjs` do validador, **mais** a correção do V-4 (índice `profundidade[n-1]` também no teste A-7, que ainda estava com `[n]`).
  - Original (antes do patch): 5/5.
  - Com o patch: **5/5**; V-M7 → cai A-1; V-M8 → cai A-5; V-M9 → cai A-2 (remedido pelo construtor com `u04271/probe/mutantes2.mjs`, md5 do `preview.js` reposto igual).
  - Os 6 mutantes do construtor continuam todos mortos com o teste novo (`mutantes.mjs` → `mut1.json`: M1..M4 e M5/M6, 4 pass / 1 fail cada).
- **V-5** (commentPhotos é um Map que nunca é escrito): registado; o `.has()` é hoje equivalente a «no text». Não se remove a const porque o uso existe e o merge 038.1a a apagou; limpar o resíduo (ou ligá-lo ao fluxo de foto do form inline) fica para UTAC próprio, com a folha de comentários a ser medida em browser.
- **V-6** (a suíte local depende do build PHP): declarado no SEG-2 §3 — sem `php scripts/export-opy-preview.php` a suíte local dá 6 falhas (2 extra: `lgpd.mjs:90`, `security.mjs:99`).
- **V-7** (Ctrl/Cmd+clique em ≥1024 px faz `preventDefault`): comportamento igual ao de `c98afa09`; não alterado neste UTAC.
- **Não medido pelo validador em browser** — o construtor mediu em browser local (:8131): detalhe `/mercado/?id=c80f4cac-…` com «Ativo até 19 de jan. de 2027», `data-inbox="1"` no link e `#opy-inbox` aberto ao clicar (SEG-3).
