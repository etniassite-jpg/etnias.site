# UTAC042.7 — SEG-1 (Fase 0): diagnóstico de `root.querySelector is not a function`

Data: 2026-12-20, de 06:20Z a 07:05Z. Só leitura: nenhum ficheiro versionado foi alterado. Worktree novo: `wt-utac042.7`, branch `utac042.7/stories`.
Spec: `_logs/UTAC042.7.spec.yml`. Provas fora do repo, em `C:\Users\Moltbot\utac042\u0427\out\`.

## -1.1 Estado do repo
- `git fetch` às 06:59Z: `origin/main` = `dace9c84`, como o baseline dizia, sem desvio.
- Ponto de partida do worktree: `origin/main`, ou seja `dace9c84`. O checkout local `etnias.site` está em `2347ed80`, atrasado, e não foi tocado.
- `wt-utac042.6` / `utac042.6/rum` foram só lidos (`57e336c6`, árvore limpa).
- Sessão concorrente: verificada às 06:59Z (branch, reflog, status, `gh pr list`). Sem sinais de outra sessão.

## -1.2 Produção e bytes servidos
| medida | valor | comando |
|---|---|---|
| `/api/health` | `{"ok":true,"commit":"aec83a62"}` | `curl https://etnias.site/api/health` |
| preview.js servido | 393 594 B, sha256 `8b28a68a…2119` | `curl …/assets/preview.js?v=27e9e8291e` |
| blob `aec83a62:preview/preview.js` | sha256 `8b28a68a…2119`, 393 594 B | `git show aec83a62:preview/preview.js \| sha256sum` |
| deploy de aec83a62 | run 50579296214, sucesso às **04:14:42Z** | `gh run list --workflow deploy.yml` |
| deploy anterior | `f93e6bd2`, às 02:48Z. NÃO contém o commit culpado | `git merge-base --is-ancestor 96726f20 f93e6bd2` → não |

O JS que está em produção é byte a byte o de `aec83a62`.

## -1.3 Reprodução (local, com o código de produção)
Montagem:
- Servidor fresco em `:8127`, com `wt-utac042.7` e o export PHP.
- Uma cópia nova dos dados sintéticos do 042.6. O `account.json` foi apagado e criou-se 1 conta `@example.invalid`.
- Chrome em contexto isolado `u0427`. O 8126 do 042.6 não estava a correr (`curl` exit 7).

Resultados:
- **Reprodutibilidade: 3/3 carregamentos de `/`.** Em cada um aparecem `#community-error` = «root.querySelector is not a function», `#story-list` = «Carregando stories…» e `#community-connection` = «Conexão indisponível · tente atualizar». O feed fica com **0 publicações**. Igual ao ecrã do operador.
- **Alcance: 10/10 rotas com sessão** dão o mesmo erro: `/ /grupos/ /perfil/ /chat/ /eventos/ /mercado/ /notificacoes/ /configuracoes/ /salvos/ /guardiao/`.
- **Stack trace.** O `refresh()` apanha a exceção e só mostra a `.message`, por isso o stack foi capturado com uma armadilha só de diagnóstico: um `Object.prototype.querySelector` que regista e volta a lançar, numa aba isolada (`out/trap.js`).
  ```
  at $          (/assets/preview.js:3:38)     const $ = (s, root=document) => root.querySelector(s);
  at paintUnread(/assets/preview.js:2443:13)  let badge=$('.opy-header-badge',link);
  at render     (/assets/preview.js:2455:2)   paintUnread(chatHeaderLink,'Mensagens',state.unreadChatCount||0);
  at refresh    (/assets/preview.js:3060:416)
  ```
  Tipo de `root`: `function`. Fonte: `()=>$('.messages-notification-container a')`.

## -1.4 Causa raiz
- **Ficheiro e linha:** `preview/preview.js:2455`, `paintUnread(chatHeaderLink, …)`.
  - `chatHeaderLink` é o getter de topo de `:633`, `const chatHeaderLink=()=>$('.messages-notification-container a');`, que existe desde 060108d3 (08/11). Ou seja, é uma **função**, não um elemento.
  - O `paintUnread` faz `if(!link)return;`. Uma função é truthy, por isso segue para `$('.opy-header-badge', link)` e chama `link.querySelector`, o que dá TypeError.
- **Origem: variável que deixou de ser sombreada.**
  - Em `96726f20` (UTAC038.1a, 20/12 00:59 -03, «repostos paintUnread … perdidos no merge»), a linha local `const chatHeaderLink=$('.messages-notification-container a');` do `render()` foi apagada e o `paintUnread(chatHeaderLink,…)` foi reposto.
  - No branch do release (`c98afa09:1646`) essa linha local existia e sombreava o getter. Sem ela, o nome passa a resolver para a função de topo.
- **Condição de disparo:** qualquer `render()` com `state`, ou seja, qualquer utilizador com sessão, em qualquer rota da app. **Não depende de dados nem de timing:** lança antes de qualquer ramo que dependa de dados. É determinístico.
- **Efeito:** o `render()` aborta em `:2455`. Tudo o que vem depois não corre: `paintRequests`, os badges de avisos, `paintCommunity`, `paintRail`, `paintAvailability`, `paintAnnouncements`, `renderCommunities`, os stories (`:2483`) e o feed.
- **«Conexão indisponível» é o MESMO erro.** O `catch` do `refresh()` (`:3060`) faz `showError(e.message)` e escreve «Conexão indisponível · tente atualizar» em `#community-connection` para QUALQUER exceção, incluindo um TypeError de render. Não é rede.

Hipóteses descartadas, com a prova:
- **042.6.1:** a linha `window.OpyRum?.renderSettings?.(lgpd)` está dentro de `renderSettings()` (Configurações, `f9c714d5:1567`) e não está em `dace9c84` nem em produção.
- **Dados sintéticos:** o caminho que falha não lê dados.
- **Servidor local:** o mesmo JS byte a byte está em produção.

## -1.5 Controlo positivo
- **Prova do sintoma corrigido.** A correção proposta foi aplicada **só ao `preview/dist/` (gitignored)**, com o servidor reiniciado e um reload sem cache (`out/depois-controlo-8127.png`).
  - Resultado: `#community-error` = null, stories desenhados («+ Seu story»), **30 publicações**, painel «Comunidades para você» preenchido e 0 erros na consola.
  - Confirmado que o browser correu o ficheiro corrigido (`fetch` do `script.src` contém `paintUnread(chatHeaderLink(),`).
  - O `dist` foi reposto com o export (`grep` → versão original) e o `git status` ficou vazio.
- **Prova do medidor.** O reload seguinte, normal, voltou a mostrar o erro, porque o SW `opy-shell-v62` serviu a cópia antiga com o mesmo `?v=`. Isto aconteceu porque o `dist` foi editado sem recalcular o hash.
  - No fix real, o `?v=` é o md5 do conteúdo (`export-opy-preview.php:120-132`) e muda sozinho.
  - As páginas são servidas *network-first* com 4 s de tolerância (`sw.js`). Com rede lenta (>4 s), o HTML antigo pode servir o JS antigo uma última vez.
- Antes, sem fix: `out/antes-8127.png`.

## -1.6 Proposta de fix mínimo (1 linha, +2 B)
```diff
- paintUnread(chatHeaderLink,'Mensagens',state.unreadChatCount||0);
+ paintUnread(chatHeaderLink(),'Mensagens',state.unreadChatCount||0);
```
- **Tamanho:** preview.js passa de 393 594 para 393 596 B LF, com folga de 6 404 B face ao teto de 400 000.
- **Bundle `/entrar/`:** o corpo não muda, porque `render` e `chatHeaderLink` não estão no bundle (`grep -c` = 0). Muda o cabeçalho, porque leva o sha16 de `preview/preview.js`. É preciso `node scripts/gerar-entrar-bundle.mjs` e depois `--verificar`, o que exige `npm ci --prefix scripts/gerar-entrar-bundle` ou uma junction. O gerador remove o CR, por isso pode correr no worktree.
- **Teste de regressão** (`tests/opy/uxfix.mjs` ou um ficheiro novo): verificar que o 1.º argumento do `paintUnread` em `render()` é um elemento e não uma função, usando a declaração REAL de `chatHeaderLink` e a expressão REAL da chamada em `vm`. Prova por mutação: com a linha antiga tem de ficar vermelho.
- **Porque o teste atual não apanhou:** `uxfix.mjs:657` exercita `paintUnread` com um link falso e um `$` falso que ignora o tipo de `root`. Partilha o defeito, porque nunca olha para o sítio que chama a função.

## Achados separados (fora do fix; para decisão)
- **A-1:** o `catch` do `refresh()` mostra qualquer erro de render como «Conexão indisponível». A mensagem engana: põe o operador à procura de um problema de rede.
- **A-2:** `openInboxPopover` (`:609`) nunca é ligado ao clique na `main`. Na `main` antes do merge (57284d37, e8b44249) também não era, por isso não é regressão. Só o release tinha a ligação (`c98afa09:1647`), e o merge não a trouxe.
- **A-3:** as medições de LAB do 042.6 Fase 0 em rotas com sessão (INP/CLS) foram feitas sobre este `render()` que abortava, com o feed sem publicações. O 042.6.1 deve voltar a medir as rotas com sessão depois do fix. O branch `utac042.6/rum` herda o bug (`f9c714d5` contém a linha).
- **A-4:** nem o CI do 038.1a (unit/E2E) nem o SEG-6 («29 checks OK») detetaram um `render()` que lança em todas as rotas. Falta um *smoke* de browser com sessão.
- **A-5:** o export PHP emite `copy(.../preview//assets/)` com um nome de ficheiro vazio. É ruído antigo, não investigado.
- **Os 2 × 404 vistos na consola** durante a sonda de rotas (iframes) não foram investigados e não aparecem no log do servidor.

## ⚠️ Conflitos e perguntas ao operador (R18, por responder)
1. **R18-1 Ambiente:** o bug está no **código de produção** (`aec83a62`, P1) e foi reproduzido localmente com o JS de produção byte a byte. No browser de produção não reproduzi, porque não tenho sessão e criar conta seria escrever em produção. Confirma pelo seu ecrã, ou abrindo o DevTools?
2. **R18-2:** autoriza o deploy depois de CI verde e do validador (1 ronda)? A alternativa de rollback para `f93e6bd2` desfaz 45 commits do release 038.1a e não é recomendada.
3. **R18-3:** o fix vai no branch novo `utac042.7/stories` → PR para a `main`. O `utac042.6/rum` faz rebase depois. Confirma?
4. **R18-4:** não se aplica, porque não é um problema de dados sintéticos.
5. **R18-5:** o «Conexão indisponível» é o mesmo erro e desaparece com o fix. O A-1 (catch que engana) fica como achado separado ou entra neste UTAC?
6. **R18-6:** não se aplica, porque são +2 B com folga de 6 404 B.
7. **R18-7:** o escopo fica só na linha 2455 mais o teste? Os A-1, A-2 e A-4 ficam fora?

## R18 — respostas do operador (20/12, depois do SEG-1)

- **R18-1 — ambiente:** é **produção**. O ecrã foi às 03:43 local (06:43Z), ~2h29 depois do deploy de aec83a62 (04:14:42Z), e o operador tem sessão em produção. Confirmado.
- **R18-2 — deploy:** autorizado depois de CI verde e de 1 ronda do validador. **NÃO** voltar a f93e6bd2, porque desfaria 45 commits do 038.1a.
- **R18-3 — branch:** branch novo `utac042.7/stories` com PR para a main. O `utac042.6/rum` faz rebase depois do merge do 042.7.
- **R18-4 — dados sintéticos:** n/a (não é problema de dados sintéticos).
- **R18-5/7 — escopo:** mínimo. Fica a linha 2455 e um teste de regressão com prova por mutação: com a linha 2455 mutada de volta, o teste novo tem de falhar. A-1, A-2 e A-4 ficam como achados separados, registados neste log.
- **R18-6 — teto do gate-baseline:** n/a (+2 B).
- **Acrescento à lista do 042.6.1** (consequência, não R18):
  - re-medir a Fase 0 do 042.6 nas 4 rotas com sessão (`/ /chat/ /guardiao/ /mercado/`) e na navegação entre páginas, depois do merge do 042.7 (A-3);
  - o `utac042.6/rum` faz rebase sobre o merge do 042.7 e volta a correr a suíte completa.

## -1.7 Veredito
**AJUSTAR → PARAR para R18.**
- A causa está provada: stack trace, `git log -S` e controlo positivo.
- É P1 em produção desde 04:14:42Z e afeta todas as rotas com sessão.
- A Fase 1 só começa com as R18-1, 2, 3, 5 e 7 respondidas.
