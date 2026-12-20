# UTAC042.7: validador adversarial, 1 ronda

- Commit sob teste: `a8272de0` (branch `utac042.7/stories`, PR #28), base `origin/main` `dace9c84`. Produção = `aec83a62`.
- Worktree do validador: `C:\Users\Moltbot\etnias-site-review-v2\wt-utac042.7-val` (detached em a8272de0, com junctions `preview\node_modules` e `scripts\gerar-entrar-bundle\node_modules`). **Não removi o worktree.** A limpeza fica com o construtor, sem `git worktree remove`, porque esse comando segue as junctions.
- Cada caso correu num servidor novo, com cópia própria de `u0426\data` e sem `account.json`: C1-fix :8150, C1-ctrl :8151, C3 :8152, C4 :8153. Parei os 4 pelo id da tarefa. Usei um contexto isolado novo do Chrome por caso.

## Veredito: **APROVADO COM RESSALVAS**

O fix (`paintUnread(chatHeaderLink(),…)`) corrige o P1. Com ele, o `render()` chega à última instrução nas 10 rotas com sessão. O mesmo instrumento, aplicado ao código de dace9c84, mostra o erro nas 10. Também não encontrei outro ponto do `render()` com o mesmo mecanismo: a análise estrutural foi feita com controlo positivo.

Ressalvas:
1. O teste novo deixava passar mutantes do contador na mesma linha 2455. Corrigi isso no `PATCH-validador.diff`.
2. Há dois identificadores **não declarados** introduzidos pelo merge 038.1a (`ee90d59b`), fora do escopo. Registei-os (A-5, A-6) e não os corrigi.
3. Primeiro carregamento com HTML do SW antigo em rede lenta: ver C5.

## Casos

| Caso | O que corri | Prova | Resultado | Controlo positivo |
|---|---|---|---|---|
| C1 | 10 rotas `/ /grupos/ /perfil/ /chat/ /eventos/ /mercado/ /notificacoes/ /configuracoes/ /salvos/ /guardiao/`, com sessão sintética, initScript com armadilha `Object.prototype.querySelector(All)`, contador de `document.querySelector('#organization-root')` (é a **última** instrução do `render()`, :2731, e esse seletor só existe aí) e listeners `error`/`unhandledrejection`/`console.error` | `C1-fix/resultado.json`, `C1-fix/home-fix-8150.png`; `tools/init.js`, `tools/probe.js` | 10/10: `#community-error` ausente, `#community-connection` vazio, armadilhas=0, erros JS=0, `renders.org`≥1 (render completo). Em `/`: 30 `article` no feed e `#story-list` desenhado («+ Seu story» + «Compartilhe o primeiro story…»). Único ruído: 2× 404 de imagem em `/guardiao/` (`guardiao-world.webp`, `guardiao-relief.webp`, que não estão no export local). Não é JS. | dace9c84 (`git checkout dace9c84 -- preview/preview.js` + re-export, servidor novo :8151): 10/10 com `#community-error`=«root.querySelector is not a function», «Conexão indisponível · tente atualizar», `renders.org`=0, 1 armadilha com stack `$ (3:38) ← paintUnread (2443:13) ← render (2455:2) ← refresh (3060:416)`. Em `/`: «Carregando stories…», 0 artigos, `aria-busy=true`. `C1-ctrl/resultado.json`, `C1-ctrl/home-ctrl-dace9c84-8151.png`. **Nota:** os listeners de erro dão `[]` também no controlo, porque o `refresh()` engole a exceção. O instrumento que discrimina é a armadilha junto com o contador. |
| C2 | Análise estrutural com acorn (resolvedor de escopo próprio, com blocos): (a) referências que numa revisão antiga resolviam para um binding **local** da mesma função e na HEAD resolvem para o topo/global; (b) interprocedural: parâmetros usados como elemento DOM (`$(s,p)`, `p.querySelector/append/setAttribute…`) e chamadas que lhes passam função/literal/objeto; (c) identificadores não declarados, HEAD contra os dois pais do merge. Revisões: c98afa09, 8a14992f, 582788f6, ee90d59b, c2d755d8, 35059944, 5cdc023c, 96726f20, aec83a62. Todos os `preview/*.js` versionados (exceto vendor). | `tools/scope.mjs`, `tools/c2-shadow.mjs`, `tools/c2-interproc.mjs`, `tools/c2-globals.mjs`, `tools/c2-roots.mjs`; `C2-shadow-todos.txt`, `C2-interproc-todos.txt`, `C2-globals-*.txt`, `C2-roots-todos.txt` | (a) O único local→topo é `chatHeaderLink`@render:2455, já corrigido. Há um falso positivo em `sw.js`: a heurística de "primeira função = IIFE" falha num ficheiro sem IIFE. (b) HEAD: 0 em `preview.js`. Em `ui.js`, `adopt(document)` é falso positivo, porque `document` é DOM. (c) **Novos na HEAD e ausentes nos dois pais: `commentPhotos`@947 e `marketStatusLabel`@2333**, ver A-5/A-6. Nenhum dos dois está no caminho síncrono do `render()`. | (a) detecta 2455 contra as 7 revisões anteriores; (b) em `dace9c84:preview/preview.js` dá exatamente 1 flag: `2455: paintUnread(chatHeaderLink,…) -> arg0=FUNCAO`. (c) sem controlo dedicado; os achados foram confirmados com `git show` (abaixo). |
| C3 | Duas contas sintéticas num servidor novo (:8152). B → A: `POST /api/community {action:'dm', toKey:'id:<A>', text}` → 200. Na API de A, `unreadChatCount`=1. Browser com a sessão de A em `/`. | `C3-fix/resultado.json`, `C3-fix/send.mjs`, `C3-fix/home-A-badge1-8152.png` | Balão `.messages-notification-container a .opy-header-badge`=«1», `aria-hidden="true"`, link `aria-label`=«Mensagens: 1 sem ler», armadilhas 0, erros 0, render completo, 30 artigos. | O C1-ctrl mostra que no código antigo o `render()` aborta precisamente nesta chamada. Não corri o C3 em dace9c84. |
| C4 | `node scripts/gerar-entrar-bundle.mjs --verificar`; browser sem sessão em `/` e `/entrar/` (:8153) | `C4-fix/resultado.json` | `igual`/`igual`, exit 0. O cabeçalho `preview.js=4b5fd89b638af91f` é o sha256[0:16] do preview.js **normalizado LF**: os bytes CRLF dariam `6183423f…`, portanto não depende do SO. As páginas carregam só `entrar.js?v=f8cdf30999` (sem `preview.js`), com formulário de login, separador de registo a abrir, armadilhas 0 e erros 0. | Adulterei a linha 4 de `entrar.js` → `DIFERENTE preview/entrar.js`, exit 1. Restaurei → exit 0 e `git status` limpo. |
| C5 | Hashes e curl público de leitura em produção (`/`, `/entrar/`, `/grupos/`, `/chat/`, `sw.js`, `/assets/preview.js?v=…`) | `C5-prod-sw.js`, `C5-prod-preview.js` | O `?v=` é `md5[0:10]` dos bytes do ficheiro. Em produção (Linux, LF): `entrar.js?v=aee3c866c2` = md5 do blob de aec83a62, o que confirma o hash LF. O `preview.js` atual em produção tem md5 `284901482a` (= blob de dace9c84/aec83a62) e contém 1× `paintUnread(chatHeaderLink,`. Com o fix, o blob LF dá `1a6e4ff385`, **diferente**. O export local no Windows dá `6a45ff3304` (fix) e `346a74f260` (dace9c84) porque o worktree está em CRLF: não compares local com produção, compara LF com LF. O `entrar.js` também muda (`aee3c866c2` → `6285628f84`), só pelo cabeçalho. Sem sessão, `/grupos/` e `/chat/` dão 307: não vi o `?v=` do `preview.js` no HTML de produção e inferi-o pelo hash LF. O `sw.js` de produção é igual ao do fix (VERSION v62). | — |
| C6 | `node --test --test-reporter=tap tests/opy/utac0427-render-badge.mjs`; 15 mutantes (`tools/mutantes.mjs`, cada replace com verificação, restauro com assert) | `C6-fix.tap`, `C6-mutantes.txt`, `C6-mutantes-depois-patch.txt`, `C6-mutantes-uxfix.txt`, `C6-teste-com-patch.tap` | Fix: 3/3. **Mortos:** M0 linha antiga 0/3; M1 `(chatHeaderLink)`; M2 ternário; M3 chamada movida para o `refresh()`; M4 chamada apagada; M8 `$` tolerante + linha antiga; M9 getter vira valor; M10 seletor errado; M12 `count>1`. **Sobreviviam:** **M5** (3.º arg `state.unreadNotifications`) e **M6** (3.º arg `0`), porque o teste só extraía o 1.º argumento e reconstruía o resto. **Com o PATCH: M5 e M6 mortos (2/3)**, fix 3/3, M0 0/3. Ainda sobrevivem: M11 (sem `aria-hidden` no balão), que o `uxfix.mjs` mata (22/24; medido); M13 (`render()` lança noutro ponto), que está fora do alcance de um teste de linha e só o C1 cobre. Falsos negativos (código **correto** que o teste rejeita): M14, que é a const local sombreando como no release (0/3), e M15, o getter como `function` (0/3). O teste falha fechado: é fragilidade, não buraco. O glob do CI `node --test tests/opy/*.mjs` (`.github/workflows/testes.yml:35`, Node 22, que tem `import.meta.dirname`) apanha o ficheiro. | M0 no `uxfix.mjs`: 24/24 (o teste antigo não via o defeito; medido) |

**C5: o utilizador com o SW antigo (v62) recebe o JS novo?** O `sw.js` não muda, por isso não há instalação nova.
- Navegação: o SW serve as páginas com `pageNetworkFirst`. Com cópia guardada, espera até 4 s pela rede.
- Rede normal (< 4 s): chega o HTML novo com `?v=1a6e4ff385`. É um URL novo, o `staleWhileRevalidate` não tem cópia e vai à rede. O utilizador recebe o JS novo **no primeiro carregamento**.
- Rede > 4 s ou offline: o SW serve o HTML antigo (`?v=284901482a`) e o JS antigo da cache, portanto **o defeito persiste nesse carregamento**. Entretanto o HTML novo é gravado em segundo plano, e o carregamento seguinte já o usa.
- O servidor ignora o `?v` (medi em produção: `?v=0000000000` devolve o mesmo md5). Mesmo assim, o URL antigo tem `Cache-Control: immutable, max-age=31536000`, e a revalidação do SW pode bater na cache HTTP. Não conto que o URL antigo se auto-corrija; o que corrige é o HTML novo.
- O APK Android não foi verificado (não corrido).

## Achados

| Id | Severidade | Achado | Corrigido? |
|---|---|---|---|
| V-1 | Média (qualidade do teste, dentro do escopo: linha 2455) | O teste reconstruía a chamada com `state.unreadChatCount\|\|0` próprio e só usava o 1.º argumento real. Contador trocado/fixo na linha 2455 passava 3/3 (M5, M6). | **Sim**: `PATCH-validador.diff` (só `tests/opy/utac0427-render-badge.mjs`) passa a executar a instrução inteira de `render()` com um chamariz `unreadNotifications:7`. Antes: M5/M6 3/3. Depois: 2/3. Fix 3/3, M0 0/3. |
| V-2 | Baixa | Fragilidade: o teste rejeita código correto (M14: const local no `render()`, que é o código do release; M15: `function chatHeaderLink`). Falha fechado. | Não (só registo) |
| A-5 | **P2, produção** (fora do escopo) | `marketStatusLabel` não está declarado em nenhum ficheiro. `function marketStatusLabel` existia em 8a14992f:1600 (release) e o merge `ee90d59b` apagou-a, mantendo o uso em `areaDetail` (:2333, `x.member?marketStatusLabel(x):…`). Leitura do código: o detalhe `/mercado/?id=…` de **todo o anúncio de membro** (`member:true`, `server/mercado.mjs:94/113`) cai no `.catch` do `renderArea` e mostra «Não foi possível abrir · marketStatusLabel is not defined». Não corrido em runtime: o `market_save` exige foto/vídeo e não fiz upload. | Não |
| A-6 | P2/P3 (fora do escopo) | `commentPhotos` não está declarado. Em 8a14992f:40 era `commentPhotos=new Map()`; o `ee90d59b` apagou a declaração e deixou o uso em `renderPost` (:947, listener `input` do formulário de comentário), que lança ReferenceError a cada tecla. Não alcancei o caminho: «Comentar» na home abre o sheet, não este formulário. Não corrido. | Não |
| A-7 | P3 (fora do escopo, pré-existente no lado 582788f6) | `readCommentPhoto` está aninhado em `openCommentsSheet` (:393) e é usado em `renderPost` (:955), fora desse escopo. Escolher foto nesse formulário dá ReferenceError. Não corrido. | Não |
| A-8 | Info | O `catch` do `refresh()` engole a exceção (os listeners de erro dão `[]` no controlo). Qualquer sonda «sem erros na consola» é cega para este tipo de defeito. Já está registado como achado do construtor. | Não |
| A-9 | Info | Na home, o `aria-label` do botão do autor diz «Abrir perfil de undefined» (dados sintéticos sem autor?). Não investigado. | Não |

Achado processual: no C1-fix, a 1.ª injeção do cookie devolveu o valor do `opy_visitor` no resultado da ferramenta, porque `document.cookie=…` devolve a string atribuída. É o cookie de uma conta sintética local (127.0.0.1:8150, servidor já parado e dados descartáveis). Corrigi o `mkcookie.mjs` para terminar em `"ok"`.

## Ficheiros
- Patch: `C:\Users\Moltbot\utac042\u0427v\PATCH-validador.diff` (aplicar no branch do construtor e voltar a correr o teste e a suíte).
- Não corrido: a suíte completa `node --test tests/opy/*.mjs` com o patch (corri só o teste novo e o `uxfix.mjs`); o C3 no código antigo; A-5, A-6 e A-7 em runtime.
- Provas: `C:\Users\Moltbot\utac042\u0427v\` (C1-fix, C1-ctrl, C3-fix, C4-fix, C2-*.txt, C5-*, C6-*, tools\).
- Estado do worktree do validador: `preview/preview.js` = a8272de0 (restaurado e verificado); só `tests/opy/utac0427-render-badge.mjs` está modificado (= patch). `preview/dist/` foi regenerado (ignorado pelo git).

---
## Aplicação pelo construtor (20/12, ~08:05Z)
- **Patch.** `PATCH-validador.diff` aplicado **sem alterações** (`git apply --check` e depois `git apply`). Só toca em `tests/opy/utac0427-render-badge.mjs`.
- **Prova de novo**, com `node --test --test-reporter=tap tests/opy/utac0427-render-badge.mjs`:
  - fix: **3/3**;
  - M0 (linha 2455 antiga): **0/3**;
  - M1 (`state.unreadNotifications||0`): **2/3**, apanhado;
  - M2 (`0` fixo): **2/3**, apanhado;
  - reposto: 3/3.
  - O `preview.js` continua igual a `a8272de0`: o `git diff` só mostra o teste.
- **Verificação independente do construtor (grep na HEAD):**
  - `marketStatusLabel`: 0 declarações, 1 uso (`areaDetail`, :2333, ramo `x.member`).
  - `commentPhotos`: 0 declarações, 1 uso (:947). No release `c98afa09` tinha 1 definição e 8 usos.
  - O :947 é `submit.disabled=!input.value.trim()&&!commentPhotos.has(post.id)`. Com texto no campo, o `&&` faz curto-circuito e não lança. Só lança quando o campo fica vazio, e aí o botão não volta a ficar desativado. P3.
- **Fora do escopo (R18-7):** A-5, A-6 e A-7 ficam como achados para um UTAC próprio, por decisão do operador. O A-5 é P2 em produção (detalhe dos anúncios de membro em /mercado/).
- **A suíte completa com o patch** corre no CI do PR, no job `unit` (= `node --test tests/opy/*.mjs`). O resultado fica no SEG-5.
