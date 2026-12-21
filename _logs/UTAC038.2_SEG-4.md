# UTAC 038.2 — SEG-4: validador adversarial

**APROVADO COM RESSALVAS**, sobre `c2c145d7`. O commit integrado (`c08c0281`) só acrescenta o teste pedido em R1; não houve segunda ronda, por decisão do Ramon.

- Diferencial aleatório contra `chatSnapshot`: 5 910 estados, 7 712 entregas e 7 331 negações; 0 fugas, 0 faltas, 0 duplicados, 0 texto no canal do grupo.
- Controlo no código anterior: texto no canal partilhado em 824 de 824 emissões.
- Handlers reais do cliente com DOM simulado: sem mensagem duplicada nem não lidas a dobrar.
- Cerca de 108–129 ms por reação com 9 011 contas, 1 000 membros e 90 000 mensagens.

| # | severidade | achado | destino |
|---|---|---|---|
| R1 | média (teste) | faltava o caso da conta desativada | **fechado**: teste acrescentado; a mutação que sobrevivia é apanhada |
| R2, R3 | baixa | anteriores a este UTAC | pendências no SEG-5 |
| R4, R5 | info | diferenças de uso | SEG-5 |
| R6 | info | no segundo separador de quem envia, a própria mensagem podia contar como não lida | anterior; atenuado |

O validador não testou: soketi e browser reais, reenvio do outbox, entrega de web push, figurinhas e menções, apps móveis.
