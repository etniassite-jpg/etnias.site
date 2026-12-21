# UTAC 042.7.5 — SEG-1: medição das 14 rotas e divergência do /conexao/

- **Data:** 2026-12-20. **Base:** `origin/main` = `73575b73` (a spec dizia `861bd2bd`; entraram os PRs #38 e #40, que não tocam em JS de rota). Produção `/api/health` = `73575b73`.
- **Worktree:** `wt-utac042.7.5`, branch `utac042.7.5/conexao-boot-race`. **Servidor local:** `:8205`, cópia dos dados sintéticos do 042.7.3b (199 perfis elegíveis). Produção não foi usada para medir com sessão.
- **Ferramenta:** `C:\Users\Moltbot\utac042\u04275\rotas.mjs` (Chrome headless, 1280×900). Brutos em `…\u04275\out\f0-*.json`.
- Sem `browser_vision` e sem POST em produção.

## 1. Tabela das 14 rotas

Tempos em ms, do clique no ícone do menu até ao conteúdo desenhado (não o esqueleto). CPU 4x, n=5 por célula, ordem aleatória, 2 processos em paralelo. «1.ª visita» = scripts comuns em cache (o service worker faz isto) e módulo da rota frio.

| rota | módulo | quem arranca | se o módulo chega depois do snapshot | 1.ª visita p50/p95 | 2.ª visita p50/p95 | esqueleto p50 (1.ª) | travou |
|---|---|---|---|---|---|---|---|
| `/` | — | preview.js desenha o feed no render() | não se aplica | 1574 / 1624 | 1847 / 2463 | 899 | 0/10 |
| `/grupos/` | communities.js | self-init: if(ws)wireWorkspace() → render() | recompõe-se | 469 / 934 | 521 / 929 | 1 | 0/10 |
| `/paginas/` | pages.js | self-init: readyState/DOMContentLoaded → mount() | recompõe-se | 894 / 1741 | 734 / 898 | 180 | 0/10 |
| `/blogs/` | blogs.js | self-init: renderRoute() no fim do ficheiro | recompõe-se | 733 / 1222 | 926 / 1386 | 250 | 0/10 |
| `/mercado/` | market.js | **nenhum**; renderArea() do preview.js chama OpyMarket?. | **lista antiga, para sempre** | 551 / 927 | 878 / 957 | 250 | 0/10 |
| `/eventos/` | events.js | **nenhum**; renderArea() → OpyEvents?. | **lista antiga, para sempre** | 1019 / 1366 | 1001 / 1250 | 508 | 0/10 |
| `/filmes/` | — | preview.js (renderArea) | não se aplica | 636 / 1081 | 962 / 1408 | 230 | 0/10 |
| `/empregos/` | jobs.js | **nenhum**; renderArea() → OpyJobs?. | **lista antiga, para sempre** | 829 / 1194 | 929 / 1350 | 346 | 0/10 |
| `/coletas/` | coleta.js | **nenhum**; renderArea() → OpyColeta?. | **lista antiga, para sempre** | 875 / 1237 | 913 / 1500 | 444 | 0/10 |
| `/jogos/` | jogos.js | HTML estático + IIFE | HTML fica; render() rebenta (liveUi) | 572 / 587 | 550 / 771 | 1 | 0/10 |
| `/conexao/` | conexao.js | **nenhum**; render() → OpyConexao?.mount?.() | **esqueleto para sempre (P1)** | 821 / 1047 | 1144 / 2067 | 526 | 0/10 |
| `/sobre/` | — | HTML estático | não se aplica | 387 / 524 | 364 / 451 | 1 | 0/10 |
| `/chat/` | chat.js | self-init: refresh() próprio + opyEvery | recompõe-se | 887 / 1259 | 893 / 1071 | 538 | 0/10 |
| `/guardiao/` | guardiao.js | self-init: reload() no fim do ficheiro | recompõe-se | 1212 / 2072 | 817 / 1185 | 849 | 0/10 |

- Com n=5, o p95 é o máximo da amostra. Na 1.ª visita ao `/` há só 4 amostras: numa delas o conteúdo apareceu (3825 ms após o início da navegação), mas ficou sem a marca do clique. As diferenças de ±200 ms entre rotas são ruído (o p50 da mesma rota varia isso entre processos).
- O Chat abre-se por navegação direta: no desktop, o ícone abre o painel de conversas em vez de mudar de página.
- `/chat/` e `/mercado/` estão vazios nos dados sintéticos; o `/conexao/` desenha 80 cartões.
- Consola: 0 erros em todas, exceto 404 de ficheiros ausentes do build local em `/jogos/` e `/guardiao/`.
- **Em condições normais o servidor local não trava** (0/140): a rede é instantânea. A corrida só aparece quando o módulo demora, e por isso foi forçada (§2).

## 2. Quem se recompõe quando perde a corrida

Sonda: CPU normal, cache vazia, atraso de 600 ms **só** no módulo da rota (1500 ms para confirmar o mercado e o jogos).

| rota | resultado com o módulo atrasado |
|---|---|
| `/grupos/`, `/paginas/`, `/blogs/`, `/chat/`, `/guardiao/` | desenham o ecrã certo assim que o módulo chega |
| `/conexao/` | **«Carregando Conexão…» para sempre**; 0 pedidos `view=conexao`; 0 erros na consola (3/3) |
| `/eventos/`, `/empregos/`, `/coletas/`, `/mercado/` | **lista antiga do Etnias 1.0** («Oportunidades de trabalho · 0 itens recuperados»), para sempre e sem erro |
| `/jogos/` | o HTML estático fica, mas o `render()` rebenta: `ReferenceError: liveUi is not defined` |

## 3. Divergência

1. **Todas** as rotas com módulo próprio carregam-no **depois** do `preview.js`. A ordem dos scripts não distingue o `/conexao/`.
2. O que distingue é **quem arranca**: grupos, páginas, blogs, chat e guardião arrancam sozinhos no fim do próprio ficheiro. O Conexão, o mercado, os eventos, os empregos e a coleta esperam que o `preview.js` os chame, com `?.`, que falha em silêncio.
3. Ninguém volta a chamar: o `refresh()` sai no 304 antes do `render()`. Nas 4 áreas há ainda `root.dataset.key=key` gravado **antes** de se saber se o módulo existe (`preview.js`, `renderArea`), o que bloqueia todas as tentativas seguintes.
4. No `render()`, `liveUi(liveMode)` vem antes de `OpyConexao?.mount?.()`. Se o `live.js` também chegar tarde, o `render()` rebenta antes de lá chegar.

## 4. Fix proposto

- **A, com guarda:** no fim do `conexao.js`, `if(S.state)mount();`. **Não** a forma literal `if($('#conexao-app'))mount();`: hoje o `mount()` só corre com o snapshot carregado, e no telemóvel a faixa de stories (`buildStoriesStrip`) lê `S.state`. Montar antes do snapshot desenhava a faixa vazia e nada a repintava: seria uma corrida nova. Com a guarda monta sempre quem chega em segundo.
- **D:** detetor de paragem aos 8 s, com «Tentar novamente» e `console.error`.
- **B:** não aplicada (R18-2).
- **Riscos vistos:** pedido duplicado (impossível: `mount()` marca `state.loading` de forma síncrona; medido 1 pedido); outras páginas que carregam o `conexao.js` (perfil, configurações) não têm `#conexao-app`, logo não arrancam nada.

## 5. R18 (respondidas com a recomendação da própria spec)

| R18 | resposta |
|---|---|
| 1 e 7 — outras rotas divergentes | registar como achado; este UTAC só corrige o `/conexao/` |
| 2 — opção B | não; A + D |
| 3 — validador | 2 rondas |
| 4 — deploy | aprovação via API depois do CI verde e do validador |
| 5 — tetos | `preview.js` intocado (394 852 B); o gate não tem teto para o `conexao.js` (77 521 → 79 869 B na versão final; os 54 984 B da spec estavam desatualizados) |
| 6 — suíte | parar se houver falhas além das de ambiente conhecidas |
| 8 — conflito de deploy | esperar pelo deploy do 042.7.4, se estiver a decorrer |

## 6. Achados separados (candidatos ao 042.7.5b)

| # | sev. | achado | sugestão |
|---|---|---|---|
| A1 | **P1** | `/mercado/`, `/eventos/`, `/empregos/`, `/coletas/` mostram a lista antiga, com «0 itens», quando o módulo chega tarde. É a mesma causa com outro sintoma, e pior num ponto: parece que não há conteúdo | em `renderArea`, não gravar `dataset.key` nem cair na lista antiga enquanto o módulo da rota não tiver carregado; self-init nos 4 módulos |
| A2 | **P1/P2** | `liveUi` é chamado sem `?.` no `render()`: com o `live.js` atrasado, qualquer rota mostra «Falha ao desenhar a tela · recarregue a página» | chamar só se existir |
| A3 | P2 | se o próprio `conexao.js` não descarregar (404, rede cai), o detetor D não existe e o esqueleto fica | detetor genérico no `preview.js` (opção B) |
| A4 | P2 | 80 de 199 perfis, sem paginação (já conhecido) | 042.7.5b |
