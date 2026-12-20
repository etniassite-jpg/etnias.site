# UTAC042.6 — SEG-1 — ADENDO (re-medição A-3, feita no UTAC042.6.1)

Data: 2026-12-20. **Não reescreve** o `_logs/UTAC042.6_SEG-1_MEDICAO.md` (HARD GATE 15). Só diz que números dele mudaram e porquê.

**Porquê.** O achado A-3 do UTAC042.7: o SEG-1 do 042.6 mediu as 4 rotas com sessão no código `aec83a62`, e nesse código o `render()` lança (`paintUnread(chatHeaderLink,…)`). Prova do 042.6.1 (`_logs/UTAC042.6.1_SEG-1_REBASE_MEDICAO.md` §-1.3): no `aec83a62` as 4 rotas mostram «root.querySelector is not a function» + «Conexão indisponível», e o `/` tem 0 posts. No rebase (`28f2eaa1` = `1de30fac` + RUM) não há erro, e o `/` desenha 30 posts.
Método, dados sintéticos e Chrome são os mesmos do 042.6; os controlos positivos reproduzem (§-1.5 do 042.6.1).

## Antes (042.6, `aec83a62`) → depois (042.6.1, `28f2eaa1`)
INP em ms (trace EventTiming); CLS = CLS de carga; CSS = bytes % / regras % do total.

| rota | CPU | INP p50 | INP p95 | INP máx | CLS de carga | CSS bytes / regras |
|---|---|---|---|---|---|---|
| / | 4x | 65,4 → 67,2 | 197,7 → 180,6 | 198,2 → 197,8 | 0,0475 → **0** | 5,2/5,4 → **8,6/8,1** |
| / | 1x | 49,6 → **21,3** | 65,1 → **39,5** | 65,1 → 39,5 | 0 → 0 | — |
| /chat/ | 4x | 31,6 → **45,8** | 55,2 → **102,9** | 57,2 → **127,4** | 0,0544 → **0** | 6,4/5,8 → 6,3/5,7 |
| /chat/ | 1x | 14,9 → 16,5 | 24,4 → 28,5 | 27,5 → 33,8 | 0 → 0 | — |
| /guardiao/ | 4x | 265,6 → 262,5 | 431,3 → 447,3 | 580,9 → 656,2 | 0,0557 → 0,0016 | 7,9/7,2 → 7,9/7,1 |
| /guardiao/ | 1x | 81,4 → 67,9 | 110,4 → 121,1 | 110,4 → 121,1 | 0,0557 → 0 | — |
| /mercado/ | 4x | 39,5 → 35,3 | 73,7 → **95,9** | 85,9 → **141,3** | 0,0123 → **0** | 4,3/4,4 → 4,4/4,5 |
| /mercado/ | 1x | 13,5 → 18,3 | 27,7 → 35,1 | 31,2 → 35,3 | 0 → 0 | — |

Navegação (4x, mediana do LCP, ms):
- / → /chat/: 917 → 905
- /chat/ → /mercado/: 569 → 519
- /mercado/ → /guardiao/: 477 → 646
- **/guardiao/ → /: 783 → 1 842**
- / → /perfil/: 690 → 966
- /perfil/ → /configuracoes/: 538 → 824

## O que muda nas conclusões do SEG-1 do 042.6
1. **Achado 1 (/guardiao/):** mantém-se. p95 447 ms a 4x. Era o único caminho válido, porque o mapa tem caminho próprio.
2. **Achado 2 (CLS):** nas 4 rotas com sessão, o CLS de carga passa de 0,012–0,056 para **0–0,0016**. Os shifts medidos no 042.6 nessas rotas vinham do build com render partido. A causa exata (toast de erro, render parcial) não foi investigada.
   - As outras 32 rotas não foram re-medidas: o 042.6.1 só re-mede as 4 do A-3. Os números delas no 042.6 mantêm-se, com a mesma ressalva, porque também carregam o `preview.js` do `aec83a62`.
3. **Achado 4 (CSS):** o `/` sobe para 6,3 % dos bytes do preview.css (era 2,8 %). Continua «quase tudo por usar».
4. **Achado 5 (feed não escala com a CPU):** **refutado.** A 1x, o feed mede agora p50 21 ms e p95 40 ms; não são os 50–65 ms de antes. O custo constante do 042.6 era do build partido.
5. **Navegação:** a pior mediana passa a ser **/guardiao/ → /, com 1,84 s** (antes / → /chat/, 917 ms). O destino `/` desenha agora 30 posts.
6. **/chat/ e /mercado/:** o INP sobe (p95 103 e 96 ms; antes 55 e 74), mas continua «bom» (< 200 ms).
   - ⚠️ Nos dados sintéticos as duas rotas estão **vazias** (nenhuma conversa, nenhum produto) nos dois builds. Os números são de UI vazia.

**/entrar/ e os controlos positivos do 042.6 continuam válidos.** O /entrar/ não passa pelo `render()` com sessão.

## Correções registadas no fecho do 042.6.1 (pedido do operador)
1. **Causa real dos testes vermelhos do RUM.** O §«042.6.1 — o que falta» do SEG-1 do 042.6 fala em «2 testes vermelhos, a tabela só é criada no 1.º insert».
   - Eram **5 vermelhos de 7**.
   - A causa era o `CREATE TABLE rum_events` com a coluna **`nav` declarada duas vezes**: a família do navegador (TEXT) e a métrica de navegação (REAL). O SQLite recusa com «duplicate column name: nav».
   - Daí vinham os sintomas: 400 (catch global do servidor), «no such table» e EBUSY (handle aberto).
   - Em `linhaRum`, a mesma chave apagaria em silêncio a família do navegador.
   - Corrigido em `acc1c218`: a coluna passa a chamar-se `navegador`.
2. **Onde nasce o `rum.sqlite`.** Ao operador, no SEG-1 do 042.6.1 (§-1.7, item 9), disse «a tabela nasce no arranque». **Não é assim.**
   - O banco nasce no **1.º envio com consentimento**. É a outra opção que o enunciado previa.
   - O `purgeRum()` não o cria.
   - Motivo: criá-lo no arranque deixava o `rum.sqlite` aberto em todos os servidores de teste, e `legacy-media.mjs` e `limite-envios.mjs` falhavam no Windows com EBUSY. Ver `_logs/UTAC042.6.1_SEG-2_EXECUCAO.md` §1.
