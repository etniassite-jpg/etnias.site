# UTAC 052 — validação adversarial

Veredito: **APROVADO COM RESSALVAS** (0 GRAVE, 3 MENOR, 6 INFO). Ramo `utac052/feed-abertura`, HEAD 1ae19c69, contra a main (8152).
Scripts próprios nesta pasta: `a.cjs` a `e.cjs` (Chrome real), `mut.py` (mutações). Dados sintéticos locais.

| Tentativa | O que medi | Resultado |
|---|---|---|
| a) Telemóvel antigo | sintaxe das linhas novas; Slow 4G com CPU 8x (n=3) | não refutado: sem os operadores recentes que procurei; 3/3 com feed. Não testei aparelho nem navegador antigo |
| b) Anónimo, bloqueado, cheio | localStorage que lança erro ao ler e ao gravar | não refutado: feed com 30, sem erros; a abertura não abre |
| c) Limpar, relógio, 2 abas, religar | Chrome real | limpar: volta 1 vez; dia futuro guardado: abre 1 vez e corrige-se; 2 abas juntas: abre nas duas; religar no mesmo dia: não abre se já abriu |
| c) Meia-noite, fuso | leitura e teste do ramo | compara o dia local por igualdade: mudar de dia ou de fuso mostra no máximo mais uma vez por mudança |
| d) live.js 404 ou pendurado, home | 4,5 s de espera | main: 0 publicações e erro; fix: 30 |
| d) Script pendurado, outras rotas | /mercado/, /perfil/, /configuracoes/, /salvos/, /notificacoes/ | **MENOR-1** |
| d) Script com 404, outras rotas | as mesmas | igual à main, ou melhor (live.js) |
| d) 304 e 401 | refresh repetido; sem sessão | iguais à main |
| d) Separador antes dos scripts | following, news, text | fix desenha; main dá erro |
| d) Voltar atrás com scripts lentos | posição 2500 | fix mantém 2500; main perde o feed |
| d) Comentário a meio | jogo, live e patrocinado, scripts soltos a meio da escrita | não refutado: o texto e o foco ficam (o campo vive num diálogo fora do feed) |
| d) `#post-`, `?story=`, `#criar`, `#criar-story`, `#criar-live` | scripts atrasados | todas abrem no fix; na main só `#criar`. Story injetado na resposta; `#story-` não testado |
| e) 15 rotas, com e sem atraso | tamanho do texto e erros de consola | sem atraso iguais (1 carácter a mais em /configuracoes/, onde o rótulo da abertura mudou); com atraso a main dá erro em todas e o fix em nenhuma |
| f) Sondagem do renderFeedCard | leitura parcial de jogos.js; jogo no cartão, no patrocinado e no fixado | 1 placar em cada caso, sem duplicados. Campanhas não testadas (não há nos dados) |
| g) /entrar/ sem sessão | formulários, botões, consola; `--verificar` | igual à main, sem erros; bundle em dia |
| h) Mutações | 14 mutações minhas | 10 apanhadas, 4 não: **MENOR-3** |
| i) 3G CPU 1x | base 5, fix 10 (5+5) | base 2/5, fix 10/10 |
| i) LCP, fix, CPU 4x, n=3 | 3G; Slow 4G | 1.ª visita 5,34 s e 3,44 s; 2.ª visita 1,68 s e 0,69 s |
| j) Escopo e segurança | diff | nenhum segredo ou dado pessoal encontrado por busca de padrões; nada fora do pedido |

## Achados

**MENOR-1 (regressão, caso raro).** `preview/preview.js:3164`: fora da home, o desenho espera pelo DOMContentLoaded sem limite de tempo.
Se um script posterior ao live.js ficar pendurado, a página fica sem conteúdo enquanto durar; a main desenhava.
Medido com videos.js pendurado, caracteres de texto main → fix: /configuracoes/ 7975 → 18, /perfil/ 223 → 18, /mercado/ 256 → 20.
Com 404 não acontece. Com o live.js pendurado a main também falhava. Reproduzir: `node a.cjs`.
Sugestão: `Promise.race` com um limite (por exemplo 10 s). O preview.js só tem 83 B de folga.

**MENOR-2 (regressão, caso raro).** `preview/preview.js:755` e `:761`: se o videos.js falhar (404) e a API chegar antes dos scripts, o vídeo fica com
uma capa cujo toque não faz nada (`OpyVideos?.`). Na main, com a API depois dos scripts, aparece o leitor nativo; com a API antes, a main nem desenha o feed.
Reproduzir: `b.cjs` (caso videos.js 404: capa=1, player=0) e `e.cjs` (main: capa=0, player=1).

**MENOR-3 (testes).** Passam sem nenhum teste falhar: `completo` nunca ligado; `videoBlock` sem `!completo`; ligações `#`/`?story` antes dos scripts
(`refresh()` sem `.then(()=>pronto)`); «Não mostrar novamente» que não fecha. O defeito principal é apanhado: a home a esperar cancela 3 testes por tempo (saída 1).

**INFO-1.** Folga do limite: preview.js com 399917 B de 400000. A próxima alteração quase de certeza bate no limite.
**INFO-2.** Religar a abertura em Configurações não a mostra no mesmo dia se já apareceu. O rótulo diz «uma vez por dia»: coerente.
**INFO-3.** Duas abas abertas ao mesmo tempo mostram a abertura nas duas. Sem impacto prático.
**INFO-4.** O LCP da 2.ª visita não é estável: em Slow 4G o elemento medido foi um ícone da barra (0,69 s), não o feed. A 1.ª publicação apareceu a 1,59 s
(Slow 4G) e 1,71 s (3G). Ao publicar «cerca de 1,8 s», dizer que elemento é, ou usar a 1.ª publicação.
**INFO-5.** O LCP da 1.ª visita em 3G deu 5,34 s (5,23 a 5,54; n=3), acima dos «cerca de 5,0 s». A meta de 3,5 s em 3G não é cumprida; o rascunho da medição já o diz.
**INFO-6.** `preview/preview.js:3940`: o ramo `'messages'?4000` continua inalcançável. Já existia na main.

## Limites
Não refiz a série do escritório (1/4 a 3/10) nem o INP. Só Chrome atual no Windows, com telemóvel emulado. Séries curtas (n=3 a 10).

## Tratamento dos achados (pelo executor, depois do veredito)

As correções abaixo **não voltaram ao validador**: foram provadas pelo executor, com testes, mutações e Chrome.

| Achado | O que se fez | Prova |
|---|---|---|
| MENOR-1 | A espera das outras rotas tem um limite de 5 s | `videos.js` pendurado, aos 8,5 s: /configuracoes/ com 8190 caracteres, /perfil/ 565, /mercado/ 861, /salvos/ 726. Até aos 5 s a página continua por preencher, e na main não ficava |
| MENOR-2 | Se o `videos.js` falhar, os cartões de vídeo refazem-se com o leitor nativo | `videos.js` com 404: capa=1, leitor=0 antes; capa=0, leitor=1 depois |
| MENOR-3 | Quatro testes novos | as 4 mutações que escapavam, mais 2 das correções, dão vermelho |
| INFO-1 | Folga atual: 18 B | D-052-1 |
| INFO-4 e INFO-5 | A medição passa a indicar as duas séries e o elemento do LCP | `UTAC052_MEDICAO.md` §2 |
| INFO-2, 3 e 6 | Sem alteração | comportamento aceite, ou anterior a este UTAC |

Depois das correções, 3G com CPU 1x: 10 de 10 na primeira visita e 10 de 10 ao recarregar.
