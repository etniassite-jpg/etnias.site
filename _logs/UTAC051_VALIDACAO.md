# UTAC 051 · Frente E · Validação adversarial (24/12/2026)

## Veredicto: APROVADO COM RESSALVAS

A ordem do plano (0 → 1 → 2 → 3) e a Fase 0 resistiram. **Três conclusões foram refutadas** (achados 1, 2 e 6), a
do banner só vale em parte dos ecrãs (3), e a Fase 1, como está escrita, apaga conteúdo de uma página (4). As
correções ⚠️ são condição para publicar.

**Como se testou.** App, cópia dos dados, certificado e proxy próprios, noutras portas. Diferença principal para o
arnês original: o certificado é aceite pela sua chave (`--ignore-certificate-errors-spki-list`), por isso a cache HTTP
e o service worker (SW) funcionam como em produção. Casos em `validador/*.json`, arnês em `validador/val.cjs`. A saída
das primeiras séries não ficou em ficheiro: os valores usados estão aqui e os ensaios podem repetir-se. As do tratamento
estão em `validador/out/`.

## Achados que obrigam a corrigir (⚠️)

| N.º | Afirmação atacada | Prova | Correção exigida |
|---|---|---|---|
| 1 ⚠️ | «3G, segunda visita com SW: sem feed em 3 de 3; recarregar não resolve» (PROJECAO §3, D-051-1) | Artefacto do certificado inválido: sem cache HTTP, o `staleWhileRevalidate` do `sw.js` volta a descarregar tudo. A/B só com o certificado trocado (`B.json`): inválido falha 2/2 e gasta 562 KB; aceite mostra o feed em **6/6 recargas em 3G**, 0,9–1,5 s, 18–49 KB | PROJECAO §3: trocar a linha por «Home, recarga em 3G com a cache a funcionar: feed em 6 de 6, 0,9–1,5 s, 18–49 KB». D-051-1: apagar «3G na segunda visita com service worker 3/3» e trocar «Não recupera sozinho e recarregar não resolve» por «Não recupera sozinho; recarregar resolve, e tocar numa aba do feed também» |
| 2 ⚠️ | «Segunda visita em Slow 4G: 3,3 s, sem descarregar CSS nem JS» e «Quem volta não ganha quase nada com menos peso» (PROJECAO §3) | O túnel contou **592 KB** nessa visita (a página não vê o tráfego do SW). Com certificado aceite: **1,3 s** (2/2), 18–49 KB | Trocar 3,3 s por «1,3 s, 18–49 KB» e o ponto «Quem volta…» por «Quem volta já está bem servido (1,3 s em Slow 4G). Reduzir peso serve a primeira visita e a primeira depois de cada deploy». Na nota de método, descartar também as duas linhas com SW |
| 3 ⚠️ | «O LCP é o texto da primeira publicação, não o banner RUM» (CENARIOS §2, PLANO §1, TRADEOFFS linha 4, PROJECAO §1, spec) | Em 360×640, feed realista, CPU 8x e banner por responder, o LCP é `p#opy-rum-aviso-texto` em **4/4** (2 com a tela de abertura, 2 sem; `D.json`). No próprio `b1.json`, caso 5, é `p.opy-welcome-sub` em 3/3. Em 390×844 e desktop é a publicação (4/4) | CENARIOS §2, ponto 1: «Em 390×844, tablet e desktop o LCP é a primeira publicação. Em 360×640 é o banner RUM enquanto não há resposta, e o texto de boas-vindas depois». PLANO §1: «O banner pinta sempre antes do feed: mexer nele baixa o LCP, não a espera». **Retirar a fase mantém-se, por esta razão** |
| 4 ⚠️ | Fase 1: adiar `payments-ui` e `shipping-ui` | Com a lista exata do plano, `/configuracoes/` perde «Meus pagamentos», «Total pago confirmado», «Disponível a receber» e as entregas; 8 s depois continuam ausentes, **sem erro na consola** (`G.json`, `conf.cjs`). `preview.js:1610` e `:1617` usam `if(window.OpyPayments?.…)` e não voltam a desenhar | PLANO, Fase 1: tirar `payments-ui` e `shipping-ui` da lista (17,6 KB) ou não os adiar em `/configuracoes/`. Acrescentar à saída: «texto visível igual ao da base em todas as rotas, 8 s depois do `load`» |
| 5 ⚠️ | «Chamadas recebidas tocam mais tarde» (PLANO, Fase 1) | Leitura de código, não reproduzido: com o tempo real ligado, `calls.js:206-216` não consulta chamadas pendentes, e `realtime.js` não guarda eventos sem escuta | «Uma chamada que chegue antes do `calls.js` pode **não tocar**. Ou não se adia `calls`, ou ele consulta as pendentes ao arrancar» |
| 6 ⚠️ | «No telemóvel antigo só o toque melhora: 608 → 472 e 416 → 248 ms» (PROJECAO §2); paragem com «toque pior em mais de 50 ms» (PLANO §3) | Ruído: a **mesma base** deu 496 e 192 ms em `b1.json`, tão bom como «tudo» em `b4.json`. Pesquisa: base 224–488, tudo 224–392. O portão de 50 ms é menor do que o ruído | PROJECAO: «O toque também não tem ganho demonstrado: a mesma base deu 496/192 ms numa série e 608/416 noutra». PLANO: «toque pior do que o dobro da diferença A/A, com dez toques por caso e sem contar o primeiro» |
| 7 ⚠️ | «Uma fase só conta como bem-sucedida se cumprir a meta do cenário» (CENARIOS §5) | Pela PROJECAO §2, nenhuma fase cumpre a meta em Slow 4G, 3G ou telemóvel antigo: todas falhariam por definição. Contradiz as saídas do PLANO §4 | «Cada fase conta se tiver zero cargas sem feed e cumprir a sua saída no PLANO §4. As metas são o alvo do conjunto, com a Fase 4» |
| 8 ⚠️ | «Ganho medido» das fases 2 (−0,3 a −0,6 s) e 3 (−0,4 s) (TRADEOFFS §2) | O PLANO §3 exige mais do que o dobro da diferença A/A: 2 × 240 = 480 ms. Em conteúdo foram 260 e 389 ms | Acrescentar às duas células: «abaixo do critério do PLANO §3 (480 ms): por confirmar» |
| 9 ⚠️ | CSS por rota só com vantagem de peso (TRADEOFFS §3, PLANO Fase 2) | `estatico.json`, zstd: home 69,6 + chat 71,8 = **141 KB, contra 109 KB hoje**. Quem abre duas rotas descarrega mais | TRADEOFFS §3: «A partir da segunda rota descarrega-se mais do que hoje (141 contra 109 KB)». PLANO: «um ficheiro comum mais a diferença por rota»; saída: «home + chat ≤ 109 KB» |
| 10 ⚠️ | Vigia só tem de mudar na Fase 3 | `vigia-producao.sh:77` compara só o `preview.css`. Depois da Fase 2 a home usa outro ficheiro: a vigia diria ALINHADO sem olhar para o CSS servido | PLANO, Fase 2: «a vigia passa a comparar também cada ficheiro por rota, no mesmo PR» |
| 11 ⚠️ | «O maior salto foi de 161 KB, em `4f896929`» (AUTOPSIA §1) | `git cat-file -s`: esse commit passou de 363 814 para 385 742 B (**+22 KB**). Os 161 KB comparam vizinhos de ramos paralelos no log | «O maior salto contra o commit pai foi de 42 KB, em `54d9fdf5` (29/11)» |

## Achados menores (ℹ️)

| N.º | Onde | Problema e valor certo |
|---|---|---|
| 12 ℹ️ | AUTOPSIA §3 | Em `c8d9976c` o `live.js` não existia. A corrida nasceu em **`502f737e`**, no mesmo dia 08/11/2026 |
| 13 ℹ️ | AUTOPSIA §3, D-051-1 | A falha depende da CPU: em 3G com CPU 1x falhou 9/9; com CPU 4x, 2/3 em `b1`, **0/3 em `b4` (omitido)** e 0/2 aqui. Em Slow 4G falhou 4/9 com SW ligado e 2/28 com SW bloqueado: indício de que o arnês original, com SW bloqueado, a subestima |
| 14 ℹ️ | CENARIOS §2 | CLS «0 em todos» é a mediana. Houve 0,027–0,029 em três cargas **com** feed |
| 15 ℹ️ | CENARIOS §3, D-051-5 | «Quase todo o tempo é layout (270 de 278 ms)»: 278 é só o script de um toque de 456 ms. O certo é **55–64%** do toque: «mais de metade» |
| 16 ℹ️ | CENARIOS, TRADEOFFS, PROJECAO | 575, 665, 507, 470 e 414 «KB» são KiB (`medir2.cjs` divide por 1024); 612, 22, 445 e 59 são KB de 1000 B |
| 17 ℹ️ | TRADEOFFS §1 | Com quatro cargas a ferramenta mostra o 3.º valor, não a mediana. Conteúdo mediano: base 4 526, correção 4 498, adiar 3 659, tudo 3 352 ms. As percentagens mantêm-se |
| 18 ℹ️ | TRADEOFFS §1 | A variante «adiar» também adiou o `rum.js`, que o plano proíbe. Repetido com a lista exata: −0,6 a −0,8 s com duas cargas, mas só −0,45 s com cinco (ver 26) |
| 19 ℹ️ | PLANO, Fase 3 | «≤ 510 KB» vem da variante sem CSS por rota. Nesta ordem esperam-se 470: usar **«≤ 480 KB»** |
| 20 ℹ️ | PLANO §3 | As 24 h de observação não veem cargas sem feed (D-051-4). Acrescentar: «abrir a home com rede lenta simulada logo a seguir ao deploy» |
| 21 ℹ️ | spec, portão de saída | Pede «o ficheiro que produziu cada número»: só a AUTOPSIA §1 o cita. Pôr a fonte (`b1` a `b4`) em cada tabela |
| 22 ℹ️ | CENARIOS §1 | «Conteúdo» mede a presença no DOM, não a visibilidade: com a abertura por cima o feed está tapado. Definir como «publicação visível no ecrã» |
| 23 ℹ️ | CENARIOS §6 | As publicações sintéticas não têm fotos nem vídeos (0 de 30 na API). Em produção o LCP pode ser uma imagem: acrescentar aos limites |
| 24 ℹ️ | AUTOPSIA §6 | O caminho local mostra o nome do utilizador do PC. Trocar por «pasta local de trabalho» |

## As quatro perguntas do operador

1. **Minificar quebra os source maps e dificulta o debug?** Hoje não há source maps nem fazem falta: o erro do §3 leu-se
   direto. Minificado, passa a ilegível. *Mitigação:* mapa externo guardado por commit, fora do site. Usar `esbuild`
   **sem** `format`: com `format:'iife'` as globais partilhadas pelos 19 scripts desaparecem (testado).
2. **`requestIdleCallback` pode atrasar algo crítico?** Sim, e por isso o plano faz bem em usar o evento `load`. O tempo real
   não é adiado, mas as chamadas são (achado 5). *Mitigação:* não adiar `calls`, ou consultar as pendentes ao arrancar.
3. **CSS por rota complica a manutenção?** Sim, moderadamente: a fonte continua única, mas a purga tem de conhecer as classes
   criadas em JS. *Mitigação:* ficheiro comum mais diferença por rota, teste visual e vigia alargada (achados 9 e 10).
4. **Otimizar o banner RUM viola a LGPD?** Não por si: o `rum.js` só envia com `sim:rum-v1` (linha 29). Violaria se recolhesse
   antes da resposta ou desse menos destaque ao «não». *Mitigação:* não mexer; não traz o feed mais cedo.

## O que resistiu

- **O D-051-1 é real.** Direto à app, sem proxy nem rede simulada, reter só o `live.js` 2,5 s deixa a home sem feed (2/2); reter
  o `stories.js`, que vem depois, não (`retem.cjs`). Não depende do certificado nem do SW. A conta não conta: `render()` chama
  sempre `liveUi` (leitura). Uma notificação de outra conta não o recuperou (1 ensaio).
- **A guarda da Fase 0 funciona** onde a base falha: escritório 2/2 e 3G 2/2 com feed.
- Adiar sem a guarda esvazia a home. As três fases juntas não chegam a 2,5 s em Slow 4G; os −24% não se repetiram (26).
- Fase 1 com a lista exata: dez outras rotas com o mesmo texto e sem erros novos. **Este teste não bastava** (ver 25).
- Tabelas de CENARIOS §2 e TRADEOFFS §1 iguais à saída da ferramenta; pesos estáticos, 5 de 30 cargas sem feed, limites do
  `gate-baseline`, CSP, 190 commits e zero diferenças para produção: conferem.
- **Fugas:** sem segredos, senhas, IP, e-mails ou dados pessoais. O D-051-1 não ajuda um atacante.

## Limites desta validação

Um só PC, 1 a 9 cargas por caso, Chrome sem janela. Safari, aparelho físico e produção não foram testados.

## Achados novos, feitos durante o tratamento

| N.º | Onde | Problema e valor certo |
|---|---|---|
| 25 ⚠️ | PLANO, Fases 0 e 1 | O `preview.js` esconde a falta de um script com guardas (`?.`) e não volta a tentar. Com a lista original, leu símbolos ausentes ao desenhar: `OpyJogos` 30 vezes na home, `OpyStories` com `?story=`, `OpyPages` em `/perfil/` e `/conta/`, `OpyPayments` e `OpyShipping` em `/configuracoes/` (`leituras.cjs`; sem adiar, em fibra, nenhuma). O meu teste de texto não o viu, porque os dados sintéticos não têm jogos nem páginas. Em 3G acontece **já com a Fase 0 sozinha**: falta-lhe um redesenho |
| 26 ⚠️ | TRADEOFFS §1, PROJECAO §1 | O ganho de adiar não se repete: −0,7 s na série original; com cinco cargas, −0,45 s no conteúdo e −0,1 s na pintura. Com a lista segura, −0,1 s. O total passa de −24% para −13% no LCP e −7% no conteúdo (`out/H.txt`, `out/I.txt`) |
| 27 ℹ️ | AUTOPSIA §2 | O `OpyVideos.grid` já tem guarda (linha 2685). As dependências circulares são seis, não três |
| 28 ℹ️ | PLANO, Fase 2 | «Gerar no build, como o `/entrar/` já faz»: o `/entrar/` é gerado por script e versionado, não no build |
| 29 ℹ️ | CENARIOS §1 | «Conteúdo» não é a pintura: vem até 0,47 s depois dela, quando o navegador fica livre |

## Tratamento

Aplicado pelo próprio validador, a pedido do coordenador. Uma linha por achado:

- 1 · aplicado: PROJECAO §3, DIVIDA (D-051-1), AUTOPSIA §3, PLANO Fase 0.
- 2 · aplicado: PROJECAO §3 e nota de método.
- 3 · aplicado: CENARIOS §2, PLANO §1, TRADEOFFS §2, PROJECAO §1, spec.
- 4 · aplicado: PLANO Fase 1, lista e saída.
- 5 · aplicado: PLANO Fase 1 e TRADEOFFS §3. O `calls` deixa de ser adiado.
- 6 · aplicado: PROJECAO §2, PLANO §3, CENARIOS §3.
- 7 · aplicado: CENARIOS §5.
- 8 · aplicado: TRADEOFFS §2.
- 9 · aplicado: TRADEOFFS §3, PLANO Fase 2.
- 10 · aplicado: PLANO Fase 2.
- 11 · aplicado: AUTOPSIA §1.
- 12 · aplicado: AUTOPSIA §3, DIVIDA (D-051-1).
- 13 · aplicado: AUTOPSIA §3, DIVIDA (D-051-1), PLANO Fase 0, CENARIOS §6. O indício sobre o service worker fica só aqui.
- 14 · aplicado: CENARIOS §2.
- 15 · aplicado: CENARIOS §3, DIVIDA (D-051-5).
- 16 · aplicado: CENARIOS §2, TRADEOFFS §1, PROJECAO §3, PLANO Fase 3.
- 17 · aplicado como nota: TRADEOFFS §1. Os valores da tabela ficaram como estavam.
- 18 · aplicado como nota: TRADEOFFS §1.
- 19 · aplicado: PLANO Fase 3.
- 20 · aplicado: PLANO §3.
- 21 · aplicado: CENARIOS §2 e §3, TRADEOFFS §1, PROJECAO §1 a §3.
- 22 · aplicado: CENARIOS §1.
- 23 · aplicado: CENARIOS §6.
- 24 · aplicado por quem escreveu os documentos: AUTOPSIA §6.
- 25 · aplicado: PLANO Fases 0 e 1, AUTOPSIA §2, TRADEOFFS §2.
- 26 · aplicado: TRADEOFFS §1 e §2, PROJECAO §1 e §2, PLANO §1, Fase 1 e §5 (decisão 4, nova).
- 27 · aplicado: AUTOPSIA §2, PLANO Fase 0.
- 28 · aplicado: PLANO Fase 2.
- 29 · aplicado: CENARIOS §1.
- Conferência de quem escreveu os documentos: as medianas de `H` e `I`, recalculadas a partir das cargas em bruto, batem
  com os textos. Acrescentada ao PLANO §5 a recomendação de saltar a Fase 1. Não houve nova medição.

**Não re-validado por um terceiro.** Quem atacou foi quem corrigiu. Ninguém independente confirmou os textos novos, as séries
`H` e `I`, a lista segura da Fase 1 nem os achados 25 a 29. O achado 5 vem só de leitura de código.

**Por medir:** 3G e telemóvel antigo com a lista segura (os números desses cenários são da lista original), o CSS partido em
ficheiro comum mais diferença, e o redesenho da Fase 0.
