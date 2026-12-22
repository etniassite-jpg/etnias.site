# UTAC 038.2 — SEG-5: deploy e fecho — 2026-12-21

**Estado: 038.2 FECHADO FORMALMENTE.** Produção em `d61f5f89`, run `50885748428`. O Ramon autorizou na sessão o PR, o merge e a aprovação do deploy; o agente registou a aprovação em nome dele. Entre o push (19:53:56 UTC) e o fim do deploy (até 19:58:43) passaram menos de 5 minutos.

## Verificação pós-deploy

| verificação | resultado |
|---|---|
| `/api/health` | `{"ok":true,"commit":"d61f5f89"}` |
| backup 037 | `community.sqlite` 23M, `integrity_check=ok`, sha256 igual; ponto de volta `20261221-195756`. Restauro não ensaiado |
| smoke test na VPS | 200/200/401/`d61f5f89` à primeira |
| vigia C.5 | ALINHADO, localmente e no GitHub (run `50886515984`) |
| `/entrar/` no Chrome | 16 pedidos, 0 falhas, 0 erros na consola; 124 246 B comprimidos, igual ao fecho do 038.1 |
| feed | `chat.js`, `realtime.js`, `preview.js`, `preview.css` e `panels.js` servidos são iguais aos de `0f01897e`. O total de 538,1 KiB **não foi medido em produção** (não há conta sintética) |
| soketi | responde |

**Não verificado em produção:** a entrega a contas reais num grupo. A prova é por testes, E2E local e validador. Eventos que estivessem na fila no momento da troca (validade de 5 minutos) podiam ainda sair no formato antigo.

## Diferenças de uso

- **Som:** na página do chat, uma mensagem de grupo passa a tocar mesmo com outra conversa aberta. Grupos silenciados não tocam.
- **Grupo silenciado e aberto:** a mensagem nova aparece com um pequeno atraso, porque o chat a vai buscar à API.

## Pendências (anteriores a este UTAC)

- O aviso push de mensagem nova não exclui membros com conta suspensa ou desativada.
- Uma mensagem apagada logo após o envio ainda pode aparecer no resumo da conversa, só a quem já a podia ler.
- A seguir: `friends` (039.2). `audit` vermelho: 036.3.

## Nota sobre a vigia

No fecho do 038.1, a corrida agendada das 19:15 UTC não conseguiu abrir o site a partir do GitHub (issue #58, fechada pela corrida seguinte). Causa não apurada.
