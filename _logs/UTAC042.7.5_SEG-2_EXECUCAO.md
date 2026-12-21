# UTAC 042.7.5 — SEG-2: execução

## 1. O que mudou

- `preview/conexao.js` (+28 linhas minhas; +35/−2 com os patches do validador, §7): `watchStall()`, `retryStalled()` e a linha de arranque `if($('#conexao-app')){watchStall();if(S.state)mount();}`.
- `tests/opy/utac04275-conexao.mjs` (novo, 9 testes meus e 5 do validador): corre o `conexao.js` real em `vm` e a chamada de `mount()` extraída do `render()` real.
- `preview.js`, `page.php`, export e bundle `/entrar/`: intocados. O `conexao.js` não é fonte do bundle; o `gate-baseline` confirma os sha.

## 2. Prova no Chrome: módulo atrasado na rede

A = código antigo (`:8203`; `conexao.js` servido com o mesmo sha256 do da `main`). B = fix (`:8205`).

| atraso no `conexao.js` | A | B |
|---|---|---|
| 400 ms | esqueleto, 0 pedidos | 80 cartões, 1 pedido `view=conexao` |
| 600 ms | esqueleto, 0 pedidos | 80 cartões, 1 pedido |
| 1500 ms | esqueleto, 0 pedidos | 80 cartões, 1 pedido |

## 3. Detetor de paragem no Chrome (1.º pedido pendurado de propósito)

Desktop e telemóvel: o aviso aparece aos ~8,7 s da navegação (8 s depois de o módulo correr), sem `aria-busy` e sem overflow horizontal. «Tentar novamente» desenha o ecrã (80 cartões na grelha; 1 cartão no modo de deslizar), com 2 pedidos no total. A consola tem só a mensagem `[Opy] Conexão: só o esqueleto ao fim de 8 s`.

## 4. Mutantes

17 mutantes, 17 mortos (`u04275/mutar.py`, md5 confirmado a cada passo). O M01 (reverter o self-init) faz falhar 6 testes. O M03 (a Opção A à letra, sem a guarda) faz falhar 3. O M13 estava vivo na 1.ª passagem; o teste foi reforçado.

## 5. Fase 2: tempos (ms, clique → conteúdo, CPU 4x, n=5, A e B em simultâneo)

| rota | A 1.ª p50/p95 | B 1.ª p50/p95 | A 2.ª p50/p95 | B 2.ª p50/p95 |
|---|---|---|---|---|
| `/conexao/` | 878 / 1266 | **821 / 1111** | 692 / 951 | **674 / 887** |
| `/chat/` | 690 / 1321 | 780 / 2102 | 835 / 999 | 723 / 776 |
| `/mercado/` | 753 / 1119 | 665 / 1210 | 596 / 724 | 640 / 807 |
| `/eventos/` | 740 / 1134 | 562 / 946 | 667 / 717 | 633 / 711 |
| `/` | 1538 / 1673 | 1585 / 1891 | 1237 / 1615 | 1226 / 1689 |

- Com o fix, `/conexao/` contra `/chat/`: +5% na 1.ª visita e −7% na 2.ª. Contra `/`: −48% e −45%.
- Contra `/mercado/`: **+23% na 1.ª visita (fora da meta de 20%)** e +5% na 2.ª. O mercado local não tem produtos e o Conexão desenha 80 cartões; com n=5, a diferença (156 ms) está dentro do ruído.
- Esqueleto do `/conexao/`: p50 501 ms na 1.ª visita e 316 ms na 2.ª (meta: < 1 s).
- O fix não acelera o caso normal, nem devia: elimina o caso em que o ecrã nunca abria.

## 6. Suíte e CI

- **Suíte local (Windows, antes do patch da ronda 1):** 415 testes, 400 pass, 5 fail. Quatro são as de sempre por EPERM (`fotogravos`, `multistore-full-e2e`, `payments-v2`, `shipping-multistore`). A quinta, `video-pipeline`, não estava na lista do 042.7.4: falhou com `ready vs undefined` sob carga, passou isolada 2 em 2, e o UTAC042.2 (SEG-3) já a dá como intermitente.
- **CI (Linux):** `lint`, `build`, `unit` (415 testes, 0 falhas) e `gate-baseline` verdes. O `audit` está vermelho desde o 036.3.

## 7. Patches do validador

O detetor de paragem trouxe um defeito que eu não vi: cada «Tentar novamente» abria um pedido novo e deitava fora a resposta do anterior. Foram precisas três correções, todas numa linha do `fetchDiscovery` (medições no SEG-4):

1. **Ronda 1 (`db444c3f`):** sem dados, serve a primeira resposta a chegar. Aceitei a premissa de que `state.data` vazio equivale a ecrã por desenhar. **Estava incompleta:** com raio preferido diferente de 50 km, a 1.ª resposta preenche o `state.data` e o pedido refaz-se sem desenhar nada.
2. **Ronda 2 (`c9fd4ebc`):** a guarda passa a olhar para o que está desenhado (`.cx-main`) e a exigir que a resposta seja do raio atual. O `renderConexao` desenha sempre essa secção, e o ecrã de erro só substitui o conteúdo quando não há dados.
3. **Ronda 3 (`3a722b77`):** uma resposta antiga só serve se trouxer perfis. Se a ligação cair a meio do corpo, o `apiGet()` devolve `{}` em vez de falhar, e lia-se «Nenhum perfil neste recorte» por cima da resposta boa que vinha a caminho.

Os 17 mutantes do construtor continuam mortos com o código final.
