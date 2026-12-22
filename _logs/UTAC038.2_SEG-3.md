# UTAC 038.2 — SEG-3: testes e mutação

| prova | resultado |
|---|---|
| `tests/opy/utac0382-grupos.mjs` | 18 de 18 |
| os 17 primeiros no código anterior | 16 falham; passa o da conversa a dois, que é o controlo |
| mutações | 15 de 15 apanhadas, com o controlo verde |
| suíte completa no Windows (antes do 18.º teste) | 468 testes, 6 falhas; os mesmos 6 falham em `1c2eec80` |
| CI do PR #59 | lint, build, unit e gate-baseline verdes; `audit` vermelho (036.3) |

Casos: quem entrou depois, quem saiu e voltou, e fronteira apagada, cada um ao responder, reagir e editar. Também: mensagem ocultada, conta suspensa, conta desativada, autor em exclusão, saída da comunidade, grupo silenciado, grupo de 600 pessoas com 20 000 mensagens, e um E2E do pedido HTTP até ao provedor (simulado).

`chat-perf.mjs` falhou uma vez com a máquina carregada e passou 3 em 3 sozinho (37–47 ms).
