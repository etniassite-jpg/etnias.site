# UTAC 044 · SEG-5 · Validador adversarial (23/12/2026)

Subagente independente, worktree próprio. Veredicto: **APROVADO COM RESSALVAS**, sobre a versão anterior às correções abaixo.

| # | Grav. | Achado | Tratamento |
|---|---|---|---|
| 1 | MÉDIO | Globo desfocado sem recuperar, se a aba ficar escondida durante o carregamento: a pintura leve corria depois da nítida | corrigido: a nítida só se marca depois da leve; teste novo e 2 mutantes RED |
| 2 | MENOR | A navegação adiada do toque ganhava a uma mais recente | corrigido: a mais recente anula a que espera; teste novo e 2 mutantes RED |
| 3 | MENOR | 5 mutantes vivos na frente A | mortos os 2 que mexem no comportamento (nítida depois da leve, trazer a tela à vista). Ficam 3, que só mudam desempenho ou mosaico |
| 4 | MENOR | 5 mutantes vivos na frente F | mortos os 2 ligados ao #95 (`manualShare: false`, autor do placar). Ficam 3 fora do #95 |
| 5 | MENOR | p95 de 192 ms nos controlos não se reproduz | confirmado (344); SEG-2 corrigido, P-044-1 |
| 6 | INFO | A sonda conta como 0 os passos sem evento | registado; afeta os dois braços |
| 7 | INFO | «Mapa» e tela inteira passam por uma pintura leve de cerca de 120 ms | aceite: é o desenho escolhido |
| 8 | INFO | Uma frase do SEG-1 dispensável em repo público | retirada |

As correções foram testadas pelo executor e **não foram revalidadas** por uma 2.ª validação.

Suíte completa em Windows, antes das correções: 605 passam, 7 falham fora dos TODO. Cinco falham igual na main ou passam isoladas (`EPERM`/`EBUSY` a apagar pastas temporárias e um caso do tempo real); as outras duas (`stickers`, `utac1-1`) só falham pelo espaço no caminho da pasta e passam noutro sítio. O CI é quem decide.

## Pendências
- **P-044-1:** `+` e `−` do mapa acima de 200 ms (p95 dos controlos: 344).
- **P-044-2:** o conteúdo de «Denunciar» chega mais tarde do que antes. Medir num telemóvel real.
- **P-044-3 (A9):** tamanho da página inicial com sessão; falta o número do operador.
- **P-044-4:** `turiawara_score_save` com `matchId` repetido ignora a partilha manual; confirmar com o código do jogo.
