# UTAC 058 — SEG-1: correções de projeção e controle de acesso no Guardião

Data: 25/12/2026. Ramo `utac058/vacinacao`, sobre a main `3e4328cb` (já com o PR #141, que fechou a D-057-1).
Cada item tem um teste próprio em `tests/opy/utac058-vacinas.mjs`, que corre no check obrigatório `unit`.

## Itens

| Item | O que passa a valer | Onde | Teste |
|---|---|---|---|
| D-057-2 | Excluir um registro de campo retira também a publicação, as partilhas e os arquivos dele | `guardiao.mjs` | «D-057-2: excluir um registro de campo…» |
| D-057-3 | Registro de campo entra no feed, no link direto e na página pública só depois da curadoria | `community.mjs`, `share.mjs`, `guardiao.mjs` | «D-057-3: registro de campo só entra no feed…» |
| D-057-4 | Exportação e eliminação de conta cobrem o Guardião e os jogos | `lgpd.mjs` | «D-057-4: eliminação e exportação…» |
| D-057-5 | A página do Guardião segue o mesmo cofre do painel de curadoria | `community.mjs`, `guardiao.js` | «D-057-5: a página do Guardião respeita o cofre…» |
| D-057-6 | O Mercado não carrega script de terceiros; a contagem própria da loja continua | `market.js` | «D-057-6: o Mercado não carrega…» |
| D-057-7 | Jogo noutro domínio abre sem dados da conta | `jogos.js` | «D-057-7: jogo noutro domínio…» |
| D-057-8 | Os dois jogos têm arquivo de licença | `games/*/LICENSE.txt` | «D-057-8: os jogos têm arquivo de licença» |
| D-058-1 | Só território aprovado encaminha ocorrências | `guardiao.mjs` | «D-058-1: só território aprovado…» |
| D-058-2 | Liderança só exclui registros e comentários do próprio território | `guardiao.mjs` | «D-058-2: liderança só exclui…» |
| D-058-3 | Remover território exige a permissão de demarcar | `guardiao.mjs` | «D-058-3: remover território…» |
| D-058-4 | O mapa de territórios serve só os campos públicos | `guardiao.mjs` | «D-058-4: o mapa de territórios…» |
| D-058-5 | A lista de contas da liderança traz só o necessário para escolher moderadores | `guardiao.mjs` | «D-058-5: lista de contas…» |
| D-055-1 | O rodapé do mapa mostra «Mapa © OpenStreetMap (ODbL)» | `guardiao-map.js` | «D-055-1: o rodapé do mapa…» |
| Achado 1 | Ponto, trilha e vegetação em curadoria aparecem no mapa só para quem registrou e para quem modera aquele território; anexos, comentários e contagens seguem a mesma regra | `guardiao.mjs`, `guardiao-map.js` | «achado 1: mapa não mostra…» |

Registros antigos sem estado gravado continuam públicos, como antes.

## Achado 1: porque a regra inclui quem modera

O pedido era «aprovado ou da própria conta». O painel de curadoria sai da mesma lista (`guardiaoAdminView` filtra o resultado de `guardiaoView`):
à letra, os pendentes desapareciam também para quem os aprova. A regra ficou «aprovado, ou da própria conta, ou de quem modera aquele território».

O teste falhou antes da correção e passou depois. Sete mutações, uma por parte da correção (três listas, anexos, comentários, fila de quem
modera, trava do mapa), reprovaram todas.

## Testes antigos ajustados (nenhum assert a menos)

- `guardiao.mjs`: esperava que outra conta visse um registro ainda em curadoria. Agora confirma que não vê, aprova, e confirma que passa a ver.
- `guardiao-isolamento-territorio.mjs`: aprova a demarcação antes de medir o alcance da liderança (D-058-1).
- `utac038-guardiao.mjs`: voltou a exigir o crédito do OpenStreetMap (D-055-1).

## Validação local

| Verificação | Resultado |
|---|---|
| `utac058-vacinas.mjs` | 15/15 (os 14 itens acima e a D-057-1) |
| `utac058-projecao.mjs` (do PR #141) | 6/6 |
| `utac053-abertura`, `utac053-sw`, `uxfix`, `utac04274-karuan`, `utac04275-conexao` | 11/11, 10/10, 24/24, 11/11, 14/14 |
| `preview.js` / `preview.css` | 399 641 B / 529 343 B, sem alteração |
| Suíte completa, no Windows | 9 falhas, as mesmas 9 na main limpa corrida ao lado; no CI (Linux) o `unit` é quem decide |

Na primeira corrida completa falharam mais dois: `guardiao.mjs`, ajustado acima, e `transcode.mjs`, que passou ao repetir com menos carga.

Os `?v=` do `page.php` não mudaram: em produção o valor é o hash do conteúdo, posto no build (conferido no `/entrar/` servido).
