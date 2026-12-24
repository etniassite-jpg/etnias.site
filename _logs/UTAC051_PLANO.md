# UTAC 051 · Frente D · Plano de execução (24/12/2026)

Plano para o UTAC 052 em diante. Cada fase é **um PR**, executável por quem não leu as outras. Nada disto está
implementado. Números: `UTAC051_TRADEOFFS.md` e `UTAC051_PROJECAO.md`.

## 1. O que mudou em relação ao enunciado

| Enunciado | Plano | Porquê (medido) |
|---|---|---|
| Começar por minificar e adiar JS | **Fase 0 antes de tudo:** corrigir a corrida do `liveUi` | Sem ela, adiar deixa a home sem feed em 4 de 4 cargas |
| Fase 3: otimizar o banner RUM | **Retirada** | O banner pinta sempre antes do feed: mexer nele baixa o LCP em ecrã pequeno, não a espera |
| Minificar primeiro, risco baixo | Minificar por **último**, risco médio | O ganho está por confirmar, e obriga a mudar a vigia de produção e a assinar |
| Meta: LCP < 2,5 s em todos os cenários | Meta por cenário | As três fases dão −13 a −24% no LCP e −7 a −25% no conteúdo, conforme a série; 2,5 s em Slow 4G pede partir o `preview.js` |
| Rollback B: CSS crítico inline | CSS crítico em **ficheiro** | A CSP bloqueia `<style>` |
| Critério: LCP | **Conteúdo visível + zero cargas sem feed** | O LCP «melhora» 1,4 s com a home em branco |

## 2. Ordem e dependências

`Fase 0 → Fase 1 → Fase 2 → Fase 3 → decisão sobre a Fase 4`. Em série: todas mexem em `page.php`, no exportador
ou no `preview.js`. A Fase 0 vale sozinha, mesmo que as outras nunca avancem.

## 3. Portões comuns a todas as fases

- **Entrada:** ramo novo a partir de `origin/main`; `app` a responder 200; túnel calibrado; dados com volume de
  produção; série de base com caso A/A **no mesmo dia e na mesma máquina**.
- **Medição:** base e variante intercaladas, cinco cargas por caso, nos cenários Slow 4G, 3G, escritório e
  telemóvel antigo. Ganho conta se for ≥ 300 ms **e** maior do que o dobro da diferença A/A.
- **Paragem imediata:** uma única carga da variante sem feed; CLS > 0,1; qualquer erro de JavaScript novo na consola;
  toque pior do que o dobro da diferença A/A (dez toques por caso, sem contar o primeiro).
- **Saída:** suíte verde; `gate-baseline` verde; bundle do `/entrar/` regenerado se uma fonte dele mudou;
  validador separado; PR com assinatura do operador quando tocar em `tests/**`, `deploy/**` ou workflows.
- **Depois do deploy:** vigia ALINHADO, `/api/health` com o commit certo e 24 h de observação antes da fase seguinte.
  Nem a vigia, nem o health, nem o RUM veem uma carga sem feed: abrir também a home com rede lenta simulada logo a seguir.
- **Rollback:** reverter o PR e publicar. Nenhuma fase muda dados, por isso não há migração a desfazer.

## 4. Fases

### Fase 0 · O feed desenha sempre (`wt-utac051-js`)
- **Contexto:** `render()` em `preview.js:2498` chama `liveUi`, declarado no `live.js`, que carrega depois. Se os
  dados chegam primeiro, dá `ReferenceError` e o feed não aparece, nem depois de 61 s. Recarregar resolve.
- **Fazer:** guarda `typeof liveUi === 'function'` no `render()` e o mesmo para `liveBlock` (linha 936); o `OpyVideos.grid` já
  a tem (linha 2685). **Quando os scripts seguintes chegarem, voltar a desenhar uma vez** e abrir então o story pedido no
  endereço (linha 3913). Só com a guarda, em 3G o desenho passou pelos cartões de jogo (30 vezes) e pelo
  story antes de o código deles chegar: as guardas que já existem escondem a falta, sem erro nenhum.
- **Limite:** só há 308 B livres no `preview.js`. A guarda mínima usa cerca de 30.
- **Teste:** carregar a home com o `live.js` retido e exigir publicações no ecrã; mais um teste estático que
  recuse símbolo de script posterior sem guarda. Mutação: tirar a guarda tem de dar vermelho. Reter também o
  `jogos.js` e o `stories.js` e exigir o cartão de jogo e o story depois de chegarem.
- **Saída:** zero falhas em 20 cargas, repartidas por 3G com CPU 1x (onde a base falha sempre) e escritório.

### Fase 1 · Adiar o que não é preciso para o feed (`wt-utac051-js`)
- **Adiar para depois do `load`** (ou para o primeiro toque): `live` (só depois da Fase 0), `creator`, `fase3`, `panels`.
- **Não adiar, porque o `preview.js` os lê ao desenhar e omite o bloco sem dar erro:** `payments-ui` e `shipping-ui`
  (pagamentos e entregas em `/configuracoes/`), `jogos` (cartão em cada publicação), `videos` (vídeos do feed), `stories`
  (ligação para um story) e `pages` (perfil). O `video-uploader` também fica: sem ele o envio muda de modo sem avisar.
- **Nunca adiar:** `theme`, `i18n`, `realtime`, `ui`, `rum`, `preview`, `opy` e `calls`. Com o tempo real já ligado, o
  `calls.js` não consulta as chamadas pendentes ao arrancar (linhas 206–216): uma que chegasse antes dele podia não tocar.
- **Cuidado:** um toque num botão cujo código ainda não chegou tem de esperar por ele, não de falhar em silêncio.
- **Ganho medido com esta lista: −0,1 s, dentro do ruído.** Ver a decisão 4 do §5 antes de começar.
- **Saída:** conteúdo ≥ 300 ms mais cedo em Slow 4G (o mínimo do §3); nenhum símbolo ausente lido ao desenhar e o mesmo
  texto visível da base em todas as rotas, 8 s depois do `load`; percurso manual de stories, vídeos, live, loja e
  chamada. **Se o ganho não chegar, saltar a fase** e seguir para a Fase 2.
- **Se o toque piorar:** reverter e passar a carregar cada script só na rota que o usa.

### Fase 2 · CSS por rota (`wt-utac051-css`)
- **Fazer:** a partir do `preview.css`, gerar por script e versionar **um ficheiro comum e a diferença por rota**, como o
  `/entrar/` já faz. O `preview.css` continua a ser a única fonte editada à mão.
- **No mesmo PR:** a vigia passa a comparar também cada ficheiro gerado. Hoje só vê o `preview.css` e diria ALINHADO sem
  olhar para o CSS que a home passa a usar.
- **Teste:** comparação visual por rota (claro, escuro, telemóvel, desktop) e lista de classes criadas em JS.
- **Saída:** CSS próprio da home ≤ 75 KB em zstd (hoje 109); home e chat somados ≤ 109 KB; nenhuma diferença visual por
  explicar.
- **Se faltar estilo:** acrescentar a classe à lista de exceções; se passar de dez casos, reverter e dividir o
  CSS por módulo em vez de purgar.

### Fase 3 · Minificar no build (`wt-utac051-js`)
- **Fazer no mesmo PR:** passo de minificação no build, vigia a comparar com o artefacto desse build, e source
  maps guardados fora do site público.
- **Pede assinatura** (`deploy/**`). Se a vigia não ficar ALINHADO no primeiro deploy, reverter.
- **Saída:** peso da home ≤ 480 KiB (hoje 575; com a Fase 2 já feita). O ganho de tempo é pequeno: não prometer mais do
  que 0,4 s.

### Fase 4 · Decisão do operador: partir o `preview.js`
Em telemóvel antigo as fases 1 a 3 não dão ganho mensurável: o tempo está em executar o `preview.js`. Só
dividi-lo (feed primeiro, resto depois), ou enviar a primeira publicação já desenhada pelo servidor, aproxima
os 2,5 s. É mudança de arquitetura e pede um UTAC próprio, com protótipo medido antes de decidir.

## 5. Decisões em aberto para o operador
1. A Fase 0 corrige um defeito que está no ar. Avança já, sozinha?
2. A tela de abertura tapa o feed até 8 s em **cada** carregamento da home. Mostrar só uma vez por dia ou por
   sessão daria mais «fricção zero» do que qualquer fase acima. É decisão de produto.
3. O RUM não vê cargas sem feed. Acrescentar esse sinal muda o que se recolhe e pede revisão da /privacidade/.
4. Com a lista segura a Fase 1 não tem ganho mensurável. Adiar também `payments-ui`, `shipping-ui`, `video-uploader` e
   `pages` **só na home**, que não os lê ao desenhar, deu −0,4 s no conteúdo e −0,1 s na pintura. Aceita-se, ou salta-se a fase?
   **Recomendação: saltar.** Minificar e CSS por rota, sem adiar nada, deram −18% no conteúdo e −21% no LCP; juntar o
   adiamento não acrescentou ganho mensurável (`UTAC051_TRADEOFFS.md` §1).
