# UTAC 053 · A — Linha de base e causas (24/12/2026)

Local, Chrome sem janela, 9 mil contas sintéticas, commit `46b0e791`, 5 cargas por caso (mediana). A rede é simulada por
baixo do TLS e o certificado entra pela chave, senão o Chrome não guarda cache e a 2.ª visita sai falsa. Nada foi medido em
produção.

- **Fibra** = computador, 100 Mbps, 10 ms, CPU sem limite.
- **4G** = telemóvel, 20 Mbps, 50 ms, CPU 4 vezes mais lenta. Os tempos de toque dependem da CPU, não da rede.

## 1. O que se mede hoje (ms)

| | Fibra | 4G | Meta (fibra / 4G) |
|---|---|---|---|
| 1.ª visita: primeira pintura | 284 | 676 | — |
| 1.ª visita: LCP | 616 | 2140 | 1000 / 2000 |
| 2.ª visita: primeira pintura | 156 | 572 | — |
| 2.ª visita: LCP | 384 | 1500 | 300 / 500 |
| `/` → `/guardiao/`, até pintar | 170 | 891 | 200 |
| `/guardiao/` → `/chat/`, até pintar | 149 | 349 | 200 |
| `/chat/` → `/`, até pintar | 157 | 281 | 200 |
| Abrir o menu | 88 | 304 | 100 / 150 |
| Fechar o menu | 40 | 248 | 100 / 150 |
| Curtir | 40 | 272 | 100 / 150 |
| Menu da publicação | 24 | 128 | 100 / 150 |
| Abrir a busca | — | 112 | 100 / 150 |

Sem flash de página sem estilo em nenhuma das 30 trocas, e na volta à home nada é pedido de novo à rede.

**O LCP da 1.ª visita engana:** na primeira vez do dia a abertura tapa o feed até 8 s e o Chrome conta a publicação que está
por baixo. O teste novo toca no centro da primeira publicação e falha na linha de base: quem apanha o toque é a abertura.

## 2. Causas (traço do Chrome, CPU 4x)

A home desenha 30 publicações e a pessoa vê uma ou duas. Quase todo o tempo perdido é o navegador a recalcular as outras:

| Momento | Medido | Quem força |
|---|---|---|
| Abrir o menu | estilo de 2269 elementos: 169 de 212 ms | `openDialog`, `opy.js:33` (`showModal` torna o resto da página inerte) |
| Sair da home | 321 ms antes de a página nova começar | `pagehide`, `preview.js:3146`: guarda a posição do feed e força estilo e layout de 2397 elementos |
| 2.ª visita | 205 ms (estilo 122, layout 83) antes de pintar o feed | `scan` do `fase3.js:206`, que mede a página inteira |

`/guardiao/` abre só com uma linha de texto, sem esqueleto.

## 3. O que se vai fazer

1. **Abertura → convite pequeno** no topo, uma vez por dia. O vídeo só abre com toque.
2. **`content-visibility: auto`** nas publicações: o que está fora da tela não é calculado. Ataca as três causas de uma vez.
   Risco conhecido: corta o que sai do cartão (menus), por isso é testado com cada menu aberto.
3. **Menu e saída da home**: o que sobrar depois do ponto 2.
4. **Página visitada abre da cópia** guardada no aparelho e atualiza-se por trás.

A meta de 500 ms para a 2.ª visita no telemóvel é incerta: a primeira pintura sozinha já leva 572 ms.

## 4. Como repetir

`tests/opy/utac053-velocidade.cjs` mede tempos no Chrome e fica fora do CI, porque depende da máquina. As instruções estão no
topo do ficheiro. Corre-se em série, um navegador de cada vez. `tests/opy/utac053-sw.mjs` corre no CI: na linha de base 7 dos
10 testes falham (a cópia não existe) e 3 passam (são guardas contra regressões).

Vídeo da linha de base: `antes.mp4`, fora do repositório; a comparação fica na Frente G.
