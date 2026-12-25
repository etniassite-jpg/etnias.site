# UTAC 059 — SEG-1: avisos do Guardião e vacinas de velocidade

Data: 25/12/2026. Ramo `utac059/avisos-e-performance`, sobre a main `6857c927`. PR #145 → merge `628481be`, no ar em 25/12/2026
(run 51840985901; `/api/health` responde `628481be`).

## Avisos: o que passa a valer

| Item | Comportamento | Onde | Teste |
|---|---|---|---|
| D-059-1 | O aviso geral de ponto, trilha ou vegetação sai depois da curadoria, quando o registro é aprovado | `guardiao.mjs` | «D-059-1: o aviso de um registro de campo só sai depois da curadoria» |
| D-059-2 | O aviso de ocorrência aprovada tem texto fixo («Nova ocorrência registrada no Guardião», link `/guardiao/`) e vai só para a curadoria dela, no push e no sino | `guardiao.mjs`, `community.mjs` | «D-059-2: o aviso de ocorrência aprovada é genérico…» |
| D-059-3 | O aviso sai do sino quando o registro deixa de estar aprovado ou é excluído, e quando a conta de quem registrou é excluída | `guardiao.mjs` | «D-059-3: o aviso sai quando o registro deixa de estar aprovado» |

A regra confere-se também na leitura do sino, por isso vale para avisos gravados antes. O push do Guardião passou a enviar `href`, o campo
que o `sw.js` lê ao tocar no aviso.

Testes em `tests/opy/utac059-vacinas.cjs`, carregados por `utac059-vacinas.mjs` (check `unit`). O `guardiao-feed-notificacao-geral.mjs`
(PR #143) foi ajustado à regra nova, sem baixar o número de asserts.

## Vacinas de velocidade (P-1 a P-5)

`.github/workflows/performance.yml` corre `tests/opy/utac059-performance.cjs` em cada PR: mede a main e o PR na mesma máquina, em voltas
alternadas (10 por lado; 20 se houver excesso). Reprova quando a mediana piora mais de 20% e mais de 16 ms (um quadro) e o 1.º quartil
também piora mais de 10%. O CLS reprova acima de 0,1.

| Medida | Local, main → PR | GitHub (PR #145), main → PR |
|---|---|---|
| P-1 abrir o menu, INP | 132 → 132 ms | 48 → 60 ms |
| P-2 curtir, INP | 132 → 132 ms | 56 → 64 ms |
| P-3 voltar ao Início | 598 → 601 ms | 303 → 287 ms |
| P-4 abrir a Conexão | 480 → 486 ms | 274 → 279 ms |
| P-5 LCP da 1.ª visita ao Início | 1422 → 1404 ms | 850 → 852 ms |
| P-5 CLS | 0 → 0 | 0 → 0 |

O PR não altera nada do que o navegador carrega: as diferenças da tabela são variação de medição. A comparação é sempre com a main medida
ao lado, porque o mesmo código variou entre 916 e 1350 ms em dias diferentes (UTAC 053).

Por fazer fora do repositório: acrescentar `performance` aos checks obrigatórios do ruleset da main, mantendo os 10 que já lá estão.

## Validação

| Verificação | Resultado |
|---|---|
| `utac059-vacinas`, `guardiao-feed-notificacao-geral` | 3/3, 3/3 |
| `utac058-vacinas`, `utac058-projecao` | 15/15, 6/6 |
| `utac053-abertura`, `utac053-sw`, `uxfix`, `utac04274-karuan`, `utac04275-conexao` | 11/11, 10/10, 24/24, 11/11, 14/14 |
| Mutações das regras de aviso | 11 de 11 reprovadas |
| Chrome (ponto aprovado, ocorrência, rejeição) | os 3 cenários passam; na consola, só 404 de 2 imagens ausentes no build local |
| Gate-baseline | 23/23; `preview.js` 399 738 B, `preview.css` 529 343 B, sem alteração |
| Suíte completa, no Windows | 691 testes, 7 falhas: 6 que já falhavam na main e `video-pipeline.mjs`, que também falhou na main. No CI (Linux) o `unit` passou |
| Checks do PR #145 | 11/11 verdes |
