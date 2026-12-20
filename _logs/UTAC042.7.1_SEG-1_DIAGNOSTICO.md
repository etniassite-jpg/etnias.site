# UTAC 042.7.1 — SEG-1: diagnóstico (Fase 0, read-only)

- **Data:** 2026-12-20, ~09:10Z–09:50Z.
- **Repo:** `etniassite-jpg/etnias.site`, worktree `C:\Users\Moltbot\etnias-site-review-v2\wt-utac042.7.1`, branch `utac042.7.1/residuos` a partir de `origin/main` = `64dd4cad` (contém o merge do P1 `1b23c9c1`).
- **Produção:** `curl https://etnias.site/api/health` → `{"ok":true,"commit":"1b23c9c1"}` ✅ igual ao baseline.
- **Provas:** `C:\Users\Moltbot\utac042\u04271\` (servidor local :8131, dados sintéticos copiados de `u0427\data`, anúncio sintético criado por API).

## 1. Varredura do merge 038.1a (`aec83a62`) — o passo central

Método (3 passagens, todas sobre `git diff aec83a62^1..aec83a62 -- 'preview/*.js'`, 871 linhas, 9 ficheiros):

1. **Símbolos REMOVIDOS** (regex `function X(`, `const|let|var X =` nas linhas `−`): 17 ocorrências, todas **locais** (`del`, `copy`, `rev`, `lc`, `fotos`, `paint`, `chatHeaderLink`, `badge`, `count`, `myRing`, `ring`, `tickets`, `paintPinned`, `el`, `reason`, `cache`, `response`). Cada uma foi redeclarada na mesma linha reescrita do merge (verificado por grep em `1b23c9c1`: `paintPinned` em `live.js:234`, `myRing` em `preview.js:2486`, `tickets` em `:2729`). **Zero referências penduradas** desse lado.
2. **Identificadores ADICIONADOS pelo merge e nunca declarados** (analisador de escopo heurístico próprio: comentários/strings/templates/regex mascarados, declarações `function|const|let|var` + destructuring + parâmetros + `catch`, cruzado com os identificadores das linhas `+`): **2 achados**, ambos conhecidos.
3. **Símbolo declarado mas fora de escopo** (cada `function` aninhada com o seu intervalo de chaves; referências fora do intervalo): **1 achado** — `readCommentPhoto`.

| símbolo | apagado em | ainda referenciado? | quebra? | sev. | fix |
|---|---|---|---|---|---|
| `marketStatusLabel` | nunca existiu em `aec83a62^1` (main); o merge **adicionou o uso** em `preview.js:2333` | sim, 1× (`areaDetail`, ramo `x.member`) | **sim**: ReferenceError → `.catch` do `renderArea` mostra «Não foi possível abrir» | **A-5 P2 produção** | restaurar `function marketStatusLabel(x){…}` de `8a14992f:1600` (1 linha) |
| `commentPhotos` | idem: uso **adicionado** pelo merge em `:947` | sim, 1× (listener `input`) | **sim**: ReferenceError a cada tecla no form de comentário do `renderPost` | **A-6 P3** | declarar `commentPhotos=new Map()` na const de `:64` (mesma linha do `replyTargets`) |
| `readCommentPhoto` | não apagado: ficou **aninhado** em `openCommentsSheet` (:393) | sim, 1× fora do escopo (`renderPost:955`) | **sim**: ReferenceError ao escolher foto no form do `renderPost` | **A-7 P3** | mover a `function` para o topo do IIFE (junto às outras, ex. antes de `openCommentsSheet`) |
| `openInboxPopover` | nunca ligado ao clique (existia o bind em `c98afa09:1647`, ausente em `aec83a62^(1,2)` e em `dace9c84`) | 1× (só a definição, `:609`) | não (função morta) | **A-2 P3 feature loss** | reintroduzir o bind: `const l=chatHeaderLink(); if(l&&!l.dataset.inbox){l.dataset.inbox='1';l.addEventListener('click',openInboxPopover);}` |
| `refresh()` catch | pré-existente | — | não é quebra: mostra «Conexão indisponível» e engole o stack para **qualquer** erro, incluindo TypeError/ReferenceError do `render()` | **A-1 P3 UX + A-8 cegueira de sonda** | separar o `try` do `api()` do `try` do `render()`; o 2.º mostra texto de erro de código + `console.error` |
| `data/*.sqlite` | higiene | — | não | **A-6b higiene** | `.gitignore`: `/data/` (raiz) |

**Nenhum item novo além dos 6 conhecidos → R18-4 não acionado.**

Ferramentas: `preview/node_modules/acorn` está disponível (usado pelo validador do 042.7 em `C:\Users\Moltbot\utac042\u0427v\tools\scope.mjs`); o analisador heurístico foi suficiente e é reproduzível sem dependências.

## 2. A-5 reproduzido em browser (servidor local :8131, dados sintéticos)

Anúncio criado pelo caminho normal da API (`POST /api/community {action:'market_save'}` com 1 PNG 8×8 e `Origin` do próprio host — o 1.º POST sem `Origin` deu 403 «Recarregue a página»; o CSRF é `origin === host`), id `c80f4cac-e759-4bd7-91cb-de65b2f3ea71`, `member:true`, `status:"ativo"`.

`GET /mercado/?id=c80f4cac-…?` com cookie de sessão sintética:

```
Não foi possível abrir
marketStatusLabel is not defined
[Voltar para Mercado]
```

(`preview.js?v=6a45ff3304`, o mesmo hash local do `1b23c9c1` — export Windows em CRLF.)

Stack (VM sobre o código real, `probe/repro.mjs` → `antes.json`):
```
ReferenceError: marketStatusLabel is not defined
  expr: :2333  x.member?marketStatusLabel(x):x.sold?'Vendido':''
```

## 3. A-6 e A-7 reproduzidos (VM com o código real; ver declarado §6)

| id | linha | resultado |
|---|---|---|
| A-6 | `947` | `input.addEventListener('input',()=>{submit.disabled=!input.value.trim()&&!commentPhotos.has(post.id);})` → invocar o handler: `ReferenceError: commentPhotos is not defined` |
| A-7 | uso `955`, decl `393` | `readCommentPhoto` está **dentro** de `openCommentsSheet`; avaliado fora: `ReferenceError: readCommentPhoto is not defined` |

`readCommentPhoto` não usa nenhuma variável do closure de `openCommentsSheet` (só `file`, `createImageBitmap`, `Image`, `URL`, `document.createElement('canvas')`, `File`, `FileReader`, `typedDataUrl` — este último é de topo, `:3305`). Logo movê-la para o topo do IIFE não muda comportamento.

Nota de alcance (confirmada em código): no feed, o botão «Comentar» abre o sheet (`openCommentsSheet`), e `openCommentForms` só recebe um id em `photoInput.onchange` (`:955`) e em `form.submit` (`:960`) — ou seja, o form inline do `renderPost` é caminho raramente alcançável, mas real (existe em cada cartão). O A-6 só lança quando o campo está **vazio** (com texto, o `&&` faz curto-circuito).

## 4. A-2 confirmado (bind perdido)

- `git show c98afa09:preview/preview.js | sed -n '1646,1647p'`:
  ```
  const chatHeaderLink=$('.messages-notification-container a');
  if(chatHeaderLink&&!chatHeaderLink.dataset.inbox){chatHeaderLink.dataset.inbox='1';chatHeaderLink.addEventListener('click',openInboxPopover);}
  ```
- Em `1b23c9c1` (HEAD): `openInboxPopover` aparece **1×** (a definição, `:609`); nenhum `addEventListener` o liga. O `openInboxPopover` continua a existir (popover completo, com `api(null,'?view=chat')`), e o `chatHeaderLink` de topo agora é `const chatHeaderLink=()=>$('.messages-notification-container a')` (`:633`).
- Junto ao `paintUnread(chatHeaderLink(),…)` (`:2455`) é o sítio natural do bind, com `if(!…dataset.inbox)` para não ligar duas vezes (o `render()` corre a cada estado).

## 5. A-1 lido

`preview.js:3060` (linha única):
```js
async function refresh(){try{ … api() … state=next; restoreFeedFromSession(); … render(); }
catch(e){ if(e.status===401 && route!=='entrar'){…} if(route==='entrar')return;
  showError(e.message); if($('#community-connection'))$('#community-connection').textContent='Conexão indisponível · tente atualizar'; }}
```
Qualquer exceção vira «Conexão indisponível» e o stack não é registado. `api()` já normaliza falhas de rede (`:73`: `auth` testa `e instanceof TypeError`/`failed to fetch` e lança `err.offline` com texto próprio) — por isso a distinção certa **não** é por classe da exceção, é **por origem**: `api()` no seu `try`, o `render()` no outro.

## 6. Declarado (o que NÃO foi feito)

- A-5 foi o único reproduzido em **browser**. A-6 e A-7 foram reproduzidos com o **código real em VM** (mesmas linhas, mesmo handler), não em browser: chegar ao form inline do `renderPost` exige-o aberto (`openCommentForms`) e o caminho de UI que o abre não existe no feed.
- A-2 foi verificado por git (`c98afa09` × `1b23c9c1`) e por grep; não há teste de interação ainda.
- A-1 lido no código; sem reprodução em browser (o efeito observável é a mensagem errada, não uma exceção).

## 7. Propostas (1 linha cada, dentro de `preview/preview.js` salvo indicação)

| item | patch | teste de mutação |
|---|---|---|
| A-5 | `+function marketStatusLabel(x){…}` (texto de `8a14992f:1600`, inalterado) | teste extrai a expressão de `:2333` + a função real e corre em VM: sem a função → ReferenceError (falha); com ela → «Ativo até dd/mm», «Vendido», «Expirado» |
| A-6 | `:64` passa a `…, replyTargets=new Map(), commentPhotos=new Map();` | teste corre o listener real de `:947` com `input.value=''` → sem a declaração ReferenceError; com ela `submit.disabled===true`, com texto `false` |
| A-7 | mover `async function readCommentPhoto(file){…}` (`:393-422`) para o topo do IIFE | teste de escopo: a declaração tem de estar no mesmo nível de `function render` (fora de `openCommentsSheet`); mutação = recolocá-la dentro → falha |
| A-2 | bind no `render()` a seguir ao `paintUnread(chatHeaderLink(),…)`, com guarda `dataset.inbox` | teste corre a instrução real em VM com link falso: handler ligado 1× = `openInboxPopover`; 2.ª chamada não volta a ligar |
| A-1 | dois `try`: `api()` (rede: mensagem atual + 401) e `state/render()` (código: «Não foi possível desenhar a tela · recarregue» + `console.error(e)`) | teste corre o `refresh()` real com `render()` que lança TypeError → mensagem de código, e com `api()` que rejeita → «Conexão indisponível» |
| higiene | `.gitignore` + `/data/` | `git check-ignore -v data/payments.sqlite` |

## 8. R18 propostas (recomendação do construtor)

1. **escopo:** PR único (a varredura não achou nada novo).
2. **deploy:** sim, após CI verde + 1 ronda de validador; aprovação do environment via API como no 042.7.
3. **A-1 texto:** «Falha ao desenhar a tela · recarregue a página» (erro de código) × «Conexão indisponível · tente atualizar» (rede).
4. **varredura:** não acionado (0 novos).
5. **A-2:** unitário com a instrução real (basta — não há teste E2E no repo; o smoke de browser fica no 036.2).
6. **higiene:** `/data/` (raiz). **Importante:** `data/` sem âncora é perigoso — há 40+ ficheiros versionados em `iara/kit/data/`.
7. **A-4:** fora, 036.2.
8. **A-9:** verificado — **não é defeito de código**: os 30 posts sintéticos do feed local têm `author: null`; o rótulo `'Abrir perfil de '+post.author` só aparece como «undefined» com esses dados. Não entra.
