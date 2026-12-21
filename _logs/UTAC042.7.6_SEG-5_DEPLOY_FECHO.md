# UTAC 042.7.6 + 042.7.6b — SEG-5: deploy e fecho

**Estado: publicado.** A produção está em `0f3b2a06` desde 2026-12-21, 04:49Z (run 50730386247). Um só deploy com o #46 (barra lateral) e o #47 (lentidão).

## 1. Linha do tempo (UTC, 21/12)

| hora | o que aconteceu |
|---|---|
| 03:13:30 | a conta `etniassite-jpg` relança o run antigo do #43 (50705912986, 3.ª tentativa) e aprova-o |
| 03:26:57 | a produção **recua** de `e779a52a` para `2cfb7ba8` (00:26 na hora local), sem o #42 e o #44 |
| 03:39–03:40 | screenshots do operador, já sobre `2cfb7ba8` |
| 04:06:31 | run de `e779a52a` (50714256691) relançado, com autorização do operador |
| 04:10:11 | `/api/health` = `e779a52a`: #42 e #44 de volta |
| 04:46:08 | #47 integrado (`fcb753b3`, `[skip actions]`) e logo a seguir o #46 (`0f3b2a06`) |
| 04:48:05 | deploy aprovado via API, com CI verde e o commit igual à ponta da `main` |
| 04:49:19 | deploy concluído; `/api/health` = `0f3b2a06` |

## 2. Lentidão do /conexao/ (042.7.6b)

- **Sintoma** (operador): «está muito lento especificamente o Conexão quando clicamos nele».
- **Causa raiz:** o `conexaoDiscoveryView()` chamava `canMessage()` para cada conta, e o `canMessage()` procurava essa conta outra vez na lista inteira. O custo crescia com o quadrado do número de contas: com ~9 mil, 8 a 15 s de processador por abertura. O Node atende um pedido de cada vez, por isso o site inteiro esperava. O `relationOf()` somava uma passagem por todas as mensagens diretas, também por conta.
- **Fix:** `account.mjs` (4.º parâmetro opcional) e `conexao.mjs` (passa a conta; `relationOf()` só para os 80 perfis da resposta). A resposta é igual byte a byte.
- **Severidade:** P1. **Desde:** `ba047717`, 26/11/2026.

| 9011 contas sintéticas, neste PC | antes | depois |
|---|---|---|
| clique → cartões | 10–16 s | 0,4–0,7 s |
| pior espera de outro visitante | 9,8–11,2 s | 0,1–0,2 s |

Só era lento às vezes porque a resposta fica em cache até alguém escrever no site.

### Achado de processo: porque não apareceu antes

1. **Dados pequenos.** O 042.7.5 e as suas 3 rondas mediram o `/conexao/` com 199 perfis, onde a função custa ~6 ms.
2. **Produção não medida.** A rota exige sessão. O SEG-5 do 042.7.5 registou «não medido em produção» e ninguém o seguiu.
3. **CPU em repouso.** O 042.5 mediu 0,13%, sem ninguém a abrir o Conexão.
4. **A cache escondia-o** na segunda abertura.
5. **Só o chat tinha teste à escala real** (`chat-perf.mjs`, 8800 contas).

**Regra proposta:** medir rotas e correr o validador com o número de contas da produção (hoje ~9 mil).

## 3. Verificação pós-deploy (só leituras)

| verificação | resultado |
|---|---|
| `/api/health` | `0f3b2a06` |
| `preview.css`, `opy.css`, `tokens.css`, `entrar.css`, `conexao.js` e mais 10 ficheiros servidos | iguais aos blobs do commit |
| regra dos 1240 px no CSS servido | ausente |
| `/conexao/`, `/chat/`, `/mercado/` sem sessão | 307 para `/entrar/`, 121–140 ms |
| `/privacidade/` | a frase dos avisos de chamada está lá |
| `/api/rum`, GET e OPTIONS | 405 |
| `/entrar/` | 0 erros, 0 POSTs |
| `sw.js` | `v70` |

**Largura:** medida no Chrome com o mesmo CSS que a produção serve: barra lateral e limites do conteúdo do `/conexao/` com 0% de diferença face a `/`, a 1366 e 1708 px.

**Não medido:** os tempos do `/conexao/` em produção (a frio < 3 s, a quente < 1 s), porque exigem sessão. Os da secção 2 são deste PC.

## 4. Por abrir

- **042.7.7 (urgente):** o `deploy.yml` deve recusar um commit que não seja a ponta da `main`. A conta `etniassite-jpg` já relançou runs antigos 4 vezes (2 do #41, 2 do #43) e em 2 delas a produção recuou.
- **042.7.5b:** com o `live.js` tardio, o `render()` rebenta e mostra «Falha ao desenhar a tela». O validador viu-o sem atrasos forçados: 3 em 16 aberturas do `/conexao/` na base, em servidor local.
- `/guardiao/` e `/fotografos/` têm um teto próprio de 1420 px (−1,4%).
- `feedContext()` é calculado para a vista do Conexão e não é usado (custo não medido).
