# UTAC 051 · Frente C · Trade-offs (24/12/2026)

As fases foram **simuladas** com um proxy local que transforma as respostas em trânsito. Nenhum código do
repositório mudou. Slow 4G, CPU 4x, cache vazia, 4 cargas intercaladas por variante, volume de produção.

## 1. Resultado medido por variante

| Variante | LCP (ms) | Conteúdo (ms) | Peso | Feed apareceu |
|---|---|---|---|---|
| Base | 4 632 | 4 661 | 575 KiB | 4/4 |
| Base, repetida (ruído) | 4 392 | 4 424 | 575 KiB | 4/4 |
| Só a correção da corrida (`liveUi`) | 4 512 | 4 533 | 575 KiB | 4/4 |
| **Adiar scripts sem a correção** | **3 072** | **nunca** | 545 KiB | **0/4** |
| Correção + adiar scripts | 3 768 | 3 783 | 575 KiB | 4/4 |
| Correção + minificar (zstd) | 4 136 | 4 144 | 507 KiB | 4/4 |
| Correção + minificar + CSS por rota | 3 476 | 3 884 | 469 KiB | 4/4 |
| Tudo | **3 448** | **3 487** | 470 KiB | 4/4 |
| Tudo, com Brotli 11 | 3 432 | 3 443 | 414 KiB | 4/4 |

Só se comparam linhas desta tabela: a máquina estava mais lenta do que na série dos cenários. Fonte: `out/b3.json`. Cada
valor é o 3.º de quatro cargas, não a mediana (até 154 ms abaixo); as percentagens não mudam. «Adiar» incluiu 13 scripts,
entre eles o `rum.js`, que o plano não adia.

**Repetição na validação** (cinco cargas, mediana, base com A/A; `validador/out/H.txt` e `I.txt`):

| Variante, sempre com a correção | Conteúdo | LCP |
|---|---|---|
| Adiar os 12 scripts do plano original | −12% (−0,45 s) | −4% (−0,1 s) |
| Adiar só a lista segura (`live`, `creator`, `fase3`, `panels`) | −3% (−0,1 s) | −3% (−0,1 s) |
| Lista segura e, só na home, mais quatro scripts | −11% (−0,4 s) | −2% (−0,1 s) |
| Minificar + CSS por rota, sem adiar | −18% (−0,7 s) | −21% (−0,8 s) |
| Minificar + CSS por rota + lista segura | −7% (−0,3 s) | −13% (−0,5 s) |
| Minificar + CSS por rota + lista segura e mais quatro na home | −19% (−0,8 s) | −21% (−0,8 s) |

**O que decide o plano:**

- **Adiar scripts sem corrigir a corrida deixa a home sem feed em todas as cargas, e o LCP «melhora» 1,4 s.**
  O LCP sozinho aprovaria um site partido. O critério passa a ser o conteúdo visível.
- As três fases juntas deram **−24%** nesta série. Na repetição, com a lista segura, deram −13% no LCP e só **−7% no
  conteúdo**, com o A/A a variar 0,3 a 0,5 s. Em nenhuma chegam aos 2,5 s em Slow 4G.
- **O ganho vem de minificar e do CSS por rota.** Juntar o adiamento não acrescentou nada mensurável na repetição.
- Brotli 11 poupa mais 56 KiB sem ganho mensurável aqui. Não justifica mexer na compressão.
- O bloqueio da CPU (~1 s) não desce com nenhuma variante: vem de executar o `preview.js`.

## 2. Matriz de decisão

| # | Otimização | Ganho medido | O que quebra se correr mal | Risco | Rollback | Decisão |
|---|---|---|---|---|---|---|
| 0 | Corrigir a corrida do `liveUi` | Feed passa a desenhar em rede lenta | Pouco: uma guarda em `render()` | baixo | reverter o PR | **primeiro, obrigatória** |
| 1 | Adiar scripts não críticos | −0,7 s numa série, −0,45 s noutra; **−0,1 s com a lista segura** | Feed (sem a fase 0); blocos que o `preview.js` omite sem erro (cartão de jogo, vídeos, pagamentos, entregas, página no perfil); chamadas; botões que ainda não têm código | **médio-alto** | reverter o PR | só se o ganho chegar a 300 ms (PLANO, Fase 1) |
| 2 | CSS por rota | −0,3 a −0,6 s: abaixo do critério do PLANO §3 (480 ms). Com a 3, −0,7 s na repetição | Estilo em falta em classes criadas por JS; regra perdida não dá erro | **médio** | reverter o PR | sim, com teste visual |
| 3 | Minificar JS e CSS | −0,4 s: abaixo do mesmo critério. Com a 2, −0,7 s na repetição | A vigia de produção acusa DIVERGENTE; erros ilegíveis sem source map | **médio** | servir o original | sim, com a vigia adaptada |
| 4 | Banner RUM | baixa o LCP só em ecrã pequeno; **o feed não aparece mais cedo** | Consentimento LGPD | — | — | **não fazer** |
| 5 | Cache | já correto (1 ano, imutável, com `?v=`) | — | nenhum | — | nada a fazer |
| 6 | `theme.js` com `defer` | ~0 (1,4 KB) | Clarão claro no modo escuro | médio | — | **não fazer** |

## 3. Detalhe dos riscos que o enunciado dava como baixos

**Minificar.** O enunciado previa 265 → 150 KB. O medido é 265 → **214 KB** com a compressão de produção. E
`vigia-producao.sh` compara os bytes servidos com o blob do git: um ficheiro minificado no build dá alarme em
cada corrida. O mesmo PR tem de ensinar a vigia a comparar com o artefacto do build. O build corre em PHP,
sem Node, e `deploy/**` pede assinatura do operador. *Source maps:* gerar, mas não os servir ao público.

**CSS por rota.** Os 41 KB do enunciado eram só o `preview.css`, purgado e com Brotli 11, que a produção não
serve. Com zstd são **59 KB** na home, contra 109 hoje. A purga tem de ler também as classes montadas em
JavaScript, e a troca de rota passa a descarregar um ficheiro novo na primeira vez. **A partir da segunda rota
descarrega-se mais do que hoje**: home e chat somam 141 KB, contra 109 KB. Daí o plano pedir um ficheiro comum e só a
diferença por rota.

**Adiar scripts.** `requestIdleCallback` pode atrasar segundos com a CPU ocupada e não deve ser assumido no
Safari. Usar o evento `load`, com arranque antecipado no primeiro toque, e nunca adiar `realtime.js`,
`i18n.js`, `ui.js`, `calls.js`, `rum.js` nem o que o `preview.js` lê ao desenhar. No caso do `rum.js`, o aviso de consentimento tem de continuar a aparecer cedo.

**Inline crítico.** Bloqueado pela CSP. Só seria possível com um hash em `buildCsp`, o que alarga a política de
segurança para ganhar tempo de desenho. Não se recomenda.
