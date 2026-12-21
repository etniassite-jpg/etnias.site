# UTAC 042.7.5 — SEG-5: deploy e fecho

**Estado: publicado.** A produção está em `e779a52a` desde 2026-12-21, 02:28:53Z (run 50714256691). O #42, o #43 e o #44 saíram num só deploy.

## 1. Linha do tempo (UTC, 21/12)

| hora | o que aconteceu |
|---|---|
| 00:46:57 | #39 publicado (`a8860b43`, run 50701784022). Já incluía o #41 |
| 00:49:05 | a conta `etniassite-jpg` relança o run do #41 (50701464758, `97c1c8d4`, 3.ª tentativa) |
| 00:53:37 | o run do #41 arranca, aprovado pela mesma conta. Às 00:54:30 a produção **recua** para `97c1c8d4` e a `/privacidade/` perde a frase sobre os avisos de chamada. O cancelamento, autorizado, chegou tarde (00:58) |
| 01:12:28 | #43 integrado na `main` (`2cfb7ba8`), com 0 revisões; o deploy fica à espera de aprovação |
| 01:49:22 | run do #43 (50705912986) cancelado, sem aprovações, para sair junto com o #44 |
| 02:19:41 | a conta `etniassite-jpg` relança o run do #43. Cancelado de novo às 02:23:44, sem aprovações |
| 02:22:31 | #44 integrado (`d72b0a5c`), com `[skip actions]` para não criar um deploy próprio |
| 02:26:13 | #42 integrado (`e779a52a`) |
| 02:27:53 | run do #42 aprovado via API, com a CI verde e o commit igual à ponta da `main` |
| 02:28:53 | deploy concluído; `/api/health` = `e779a52a` |

## 2. Verificação pós-deploy (só leituras)

| verificação | resultado |
|---|---|
| `/api/health` | `e779a52a` |
| `conexao.js`, `preview.js`, `calls.js` e mais 8 ficheiros servidos | iguais aos blobs do commit |
| `sw.js` | `v70` (do #43) |
| `/privacidade/` | a frase sobre os avisos de chamada voltou |
| `/api/rum`, GET e OPTIONS | 405 |
| `/conexao/`, `/chat/`, `/mercado/` sem sessão | 307 para `/entrar/` |
| `/entrar/` | 0 erros na consola, 0 POSTs |

A spec esperava 403 no `/api/rum`. O 405 é o comportamento certo para GET e OPTIONS (`preview/server/rum.mjs`); o 403 é a resposta a um POST de outra origem, que não se testa em produção.

## 3. O que não foi medido

- **80 cartões em produção** (a frio < 3 s, a quente < 1 s): exige uma conta com sessão iniciada. No build final local, com o módulo atrasado 600 ms, o `/conexao/` perdeu a corrida 3 vezes em 3 e abriu sempre.
- Safari, Firefox e telemóvel físico.

A meta de 20% contra as outras rotas falhou num ponto: +23% contra o `/mercado/` na 1.ª visita (SEG-2).

## 4. Achado operacional: relançar um run antigo recua a produção

Um run antigo do `deploy.yml`, relançado e aprovado, publica o commit antigo. Aconteceu com o #41 e esteve para acontecer com o #43. **Pedido: não relançar runs antigos.** Proposta para outro UTAC: o `deploy.yml` recusar um commit que não seja a ponta da `main`. É mais seguro do que desativar o workflow, que também travava os deploys normais.

## 5. Candidatos ao 042.7.5b

1. `/mercado/`, `/eventos/`, `/empregos/` e `/coletas/` perdem a mesma corrida: mostram a lista antiga com «0 itens» e não se recompõem.
2. Com o `live.js` atrasado, o `render()` rebenta em qualquer rota (`liveUi is not defined`).
3. Os blocos do Conexão em `/configuracoes/` e `/perfil/` somem na mesma corrida, até recarregar (SEG-4, A2).
4. Uma resposta cortada a meio fica guardada com o ETag no `preview.js`, e o falso vazio repete-se até recarregar (C3).
5. Com `/api/community` pendurado, «Tentar novamente» não chega a pedir o Conexão (A3).
6. Com raio diferente de 50 km, se a repetição falhar fica a lista de 50 km com um aviso de erro (B2).
7. Paginação do Conexão (80 de 199), já prevista.
