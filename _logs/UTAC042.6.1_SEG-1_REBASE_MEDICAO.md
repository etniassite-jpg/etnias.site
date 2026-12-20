# UTAC042.6.1 — SEG-1 / Fase 0 — REBASE + RE-MEDIÇÃO A-3

Data: 2026-12-20. Executor: Claude Opus 5.5 (Claude Code). Tipo: lgpd + produto (RUM) + diagnóstico (re-medição).
Spec: `_logs/UTAC042.6.1.spec.yml`. Scripts e brutos fora do repo: `C:\Users\Moltbot\utac042\u04261\` (`out/`) e `C:\Users\Moltbot\utac042\tools\` (`*-04261.mjs`).

## -1.1 Estado do repo e produção
- `git fetch`: `origin/main` = `bf8a21e1` (docs SEG-5 do 042.7.1) sobre `1de30fac` (PR #29). O código da app é o de `1de30fac`. Igual ao baseline do enunciado.
- Produção: `curl https://etnias.site/api/health` → `{"ok":true,"commit":"1de30fac"}`.
- Verificação de sessão concorrente (branch, reflog, status, `gh pr list`): sem sinais de outra sessão; últimos PRs #29/#28/#27, todos fechados.
- Disco C:: 38 GB livres (> 5 GB).

## -1.2 Rebase (R18-rebase: sobre `1de30fac`, a recomendação)
- Cópia de segurança: branch local `utac042.6/rum-pre-rebase` = `57e336c6` (o estado do 042.6).
- `git rebase 1de30fac` → `6d7bd34c` (wip RUM) + **`28f2eaa1`** (docs SEG-1 do 042.6). HEAD final = `28f2eaa1`.
- **Conflitos:** só `preview/entrar.js` e `preview/entrar.css`, na 1.ª linha (cabeçalho de hashes do bundle gerado). Resolução: versão de `1de30fac` + `node scripts/gerar-entrar-bundle.mjs`. `--verificar` → «igual» nos dois. Mudam só dois hashes no cabeçalho: `preview.js=23d66f9efd06d407` (era `bd26b2cd7dea9535`) e `page.php#entrar=b18ea51649fe5f6e` (o `<script>` do rum.js no ramo do /entrar/). `corpo=992022476946dac3` não muda.
- `preview.js` aplicou limpo: diff contra `1de30fac` = **1 linha** (`window.OpyRum?.renderSettings?.(lgpd);` em `renderSettings`, `:1568`).
- **Os 6 fixes do 042.7.1 estão no HEAD** (`grep` em `preview/preview.js`): `commentPhotos=new Map()` (`:64`); `readCommentPhoto` no topo (`:194`); `function marketStatusLabel` (`:2276`); bind `dataset.inbox` (`:2463`); 2.º try «Falha ao desenhar a tela» (`:3076`); `/data/` no `.gitignore` (`:27`).
- **Gate-baseline (tamanho dos blobs, `git cat-file -s`):** `preview.js` 394 852 B (+41 B face a `1de30fac`; folga 5 148 B no teto 400 000) · `preview.css` 528 625 (=) · `entrar.js` 32 648 (=) · `entrar.css` 54 208 (=) · `rum.js` 6 595 (novo, fora do gate). ⚠️ O `wc -c` da cópia de trabalho dá 398 970 B para o `preview.js` porque o Windows tem `core.autocrlf=true` (CRLF). O gate mede o blob.

## -1.3 Sonda de fim de render (A-3) com controlo positivo
O A-3 do 042.7 diz que as 4 rotas com sessão foram medidas com o `render()` a abortar. Lição do 042.7: «sem erros na consola» não vê isto. Por isso a sonda conta o que foi desenhado.
- **Instrumento:** `tools/sonda-render-04261.mjs`, `tools/sonda-texto-04261.mjs`, e uma sonda por ciclo dentro do `tools/measure-04261.mjs`: `.preview-post`, nº de nós e texto de erro na tela.
- **Dois servidores locais, cada um com a sua cópia dos mesmos dados sintéticos** (`u0426/data`, 9 011 contas, já com os `fix-synth*` do 042.6):
  - `:8127` = HEAD rebaseado (`28f2eaa1`);
  - `:8128` = **controlo positivo** `aec83a62` (o código que o 042.6 mediu). Vem de `git archive aec83a62`, com o `node_modules` copiado (não é junction).

| rota | `aec83a62` (controlo) | `28f2eaa1` (rebase) |
|---|---|---|
| / | 0 posts, 826 nós, toast «root.querySelector is not a function» + «Conexão indisponível · tente atualizar» | **30 posts**, 2 185 nós, sem erro |
| /chat/ | 525 nós, mesmos 2 toasts de erro | 590 nós, sem erro |
| /guardiao/ | 672 nós, mesmos 2 toasts de erro | 737 nós, sem erro |
| /mercado/ | 381 nós, mesmos 2 toasts de erro | 446 nós, sem erro |
| /entrar/ | 282 nós, sem erro | 289 nós, sem erro |

- `pageerror` = 0 nos dois builds, porque o `refresh()` apanha a exceção. É a cegueira descrita no 042.7. A sonda distingue os dois builds. **O A-3 confirma-se: o `aec83a62` quebra o render nas 4 rotas com sessão.**
- ⚠️ **Achado F-2 (dados sintéticos):** no `/chat/` e no `/mercado/` o conteúdo visível é o **mesmo estado vazio nos dois builds**: «Nenhuma conversa ainda» e «Nenhum produto encontrado». A conta sintética não tem conversas, e o `marketProducts` sintético é `[]` (o `{}`→`[]` do `fix-synth2`). A diferença entre os builds nessas rotas é o erro e o que o `render()` deixava por desenhar (65 nós), não uma lista cheia. As medições do `/chat/` e do `/mercado/` são de **UI vazia**, no 042.6 e aqui.

## -1.4 Re-medição — método do 042.6, sem alterações
Chrome/159.0.8154.108 headless, `puppeteer-core` 26.3.0, viewport 412x915 `isMobile`, contexto novo por ciclo, cache desligada, `opy-opening=off`. Cliques e teclas reais (CDP `Input.dispatch*`). INP pelo trace `EventTiming`, com a ET API (limiar 16 ms) a conferir. CLS = maior janela de sessão. CSS = CDP RuleUsage + CSSOM como denominador. 2 passagens × (2 ciclos 4x + 1 ciclo 1x) = **4 ciclos a 4x + 2 a 1x por rota**. Brutos: `out/fase0-a.json`, `out/fase0-b.json`, `out/fase0-04261-consolidado.json`. Passos ausentes: 0 em todos os ciclos. Sonda de render em todos os 24 ciclos: `/` 30 posts; nenhum erro na tela.

| rota | CPU | n (ciclos) | INP p50 | INP p95 | INP máx | ET API máx | CLS de carga | CSS bytes % / regras % (total) | ferramenta |
|---|---|---|---|---|---|---|---|---|---|
| / | 4x | 36 (4) | 67,2 | 180,6 | 197,8 | 200 | 0 | 8,6 / 8,1 de 4 930 | trace EventTiming + ET API; CDP CSS + CSSOM |
| / | 1x | 18 (2) | 21,3 | 39,5 | 39,5 | 40 | 0 | — | idem |
| /chat/ | 4x | 44 (4) | 45,8 | 102,9 | 127,4 | 128 | 0 | 6,3 / 5,7 de 4 930 | idem |
| /chat/ | 1x | 22 (2) | 16,5 | 28,5 | 33,8 | 32 | 0 | — | idem |
| /guardiao/ | 4x | 32 (4) | **262,5** | **447,3** | **656,2** | 656 | 0,0016 | 7,9 / 7,1 de 4 930 | idem |
| /guardiao/ | 1x | 16 (2) | 67,9 | 121,1 | 121,1 | 120 | 0 | — | idem |
| /mercado/ | 4x | 48 (4) | 35,3 | 95,9 | 141,3 | 144 | 0 | 4,4 / 4,5 de 4 930 | idem |
| /mercado/ | 1x | 24 (2) | 18,3 | 35,1 | 35,3 | 32 | 0 | — | idem |

Notas da tabela:
- O CLS da sessão é igual ao CLS de carga em todas as linhas.
- As 2 medições de CSS por rota deram valores idênticos.
- Piores passos (mediana, 4x):
  - `/`: «Explorar» 163 ms, «Textos» 161 ms, «Seguindo» 131 ms;
  - /chat/: «Grupos» 57 ms;
  - /guardiao/: «Denunciar» 394 ms, «Mapa vivo» 317 ms, «Pontos» 306 ms;
  - /mercado/: toggles 48–51 ms.

**preview.css por rota (4x, após interações):** / 6,3 % dos bytes (264 de 4 423 regras) · /chat/ 4,2 % (163) · /guardiao/ 6,0 % (233) · /mercado/ 1,9 % (95). opy.css: 27–31 %.

### /guardiao/ (R18-guardiao)
**Confirmado.** INP p95 = 447 ms a 4x (no 042.6, 431 ms) e máx 656 ms (581). A 1x, p95 = 121 ms (110). Continua a ser o único problema de INP («precisa melhorar», 200–500 ms). Como o 042.6 supunha, o caminho do mapa é próprio: os números mudam pouco com o fix do render. Fica como achado para um UTAC de performance; não se corrige aqui.

### Navegação entre páginas (pares com sessão; CPU 4x; n = 3; medianas em ms)
Script `tools/nav-04261.mjs` (= `nav-0426.mjs`, só a condição cpu4x; o Slow 4G continua n/d por causa do SW, §-1.4 do 042.6). CPU no destino: 50 946–58 745 iterações em 50 ms, contra 218 948 a 1x no `cpu-ref` do 042.6, o que confirma ~3,7–4,3x. Bruto: `out/fase0-nav.json`.

| par | via | saída | TTFB | FCP | LCP (máx) | DCL | load | KiB |
|---|---|---|---|---|---|---|---|---|
| / → /chat/ | clique | 49 | 63 | 589 | 905 (947) | 894 | 941 | 39 |
| /chat/ → /mercado/ | assign* | 11 | 24 | 387 | 519 (687) | 562 | 643 | 25 |
| /mercado/ → /guardiao/ | assign* | 6 | 19 | 378 | 646 (658) | 595 | 625 | 25 |
| /guardiao/ → / | assign* | 7 | 20 | 610 | **1 842 (2 095)** | 1 075 | 1 137 | 52 |
| / → /perfil/ | clique | 54 | 69 | 666 | 966 (1 108) | 889 | 962 | 29 |
| /perfil/ → /configuracoes/ | assign* | 12 | 29 | 508 | 824 (838) | 737 | 830 | 32 |

`assign*` = o clique não navegou em 8 s e usou-se `location.assign`. No 042.6, o par /guardiao/ → / navegava por clique. Agora o link não navegou, e a causa não foi investigada.

## -1.5 Controlos positivos (o instrumento não regrediu)
Página estática `u0426/controle/` servida em `:8129` (cópia do `serve.mjs` com a porta mudada). Bruto: `out/controle-inp.json`.
- **INP:**
  - botão com 200 ms de trabalho: **206–231 ms** (trace: 221,0/230,8/222,2 e 221,6/227,0/225,0 a 4x; 209,4/206,3/213,7 a 1x). No 042.6 tinha dado 203–234;
  - botão barato: 9,9–31,8 ms (042.6: 7,5–25,6);
  - a 1x, a API viu 4 das 5 interações. O trace viu as 5, como no 042.6.
- **CSS:** `controle.css` com 4 regras no CSSOM → **exatamente 2 usadas** (`.usada { color: red; }`, `.depois { color: pink; }`), igual ao 042.6.
- **/entrar/:** mantêm-se os números do 042.6 (válidos; não depende do `render()` com sessão).

## -1.6 Os testes vermelhos após o rebase — a causa real é outra
- **Antes do rebase** (`57e336c6`, `out/rum-antes-rebase.txt`) e **depois do rebase sem fix** (`28f2eaa1`, `out/rum-pos-rebase-sem-fix.txt`) o resultado é o mesmo: **5 vermelhos de 7**, não 2.
  - «com consentimento» e «limite por IP»: `400 !== 204`;
  - «sem consentimento» e «outra origem»: `no such table: rum_events`;
  - «retenção»: `EBUSY … unlink rum.sqlite`.
- Logo, o rebase não causa nenhuma falha; todas são do código WIP.
- **A causa de raiz (desvio face ao SEG-1 do 042.6):** o `CREATE TABLE rum_events` declara a coluna **`nav` duas vezes**: `nav TEXT` é a família do navegador e `nav REAL` a métrica de navegação. O SQLite recusa com «duplicate column name: nav».
  - Prova: sonda `u04261/sonda-ddl.mjs`. O DDL com `nav` duplicado falha; o controlo sem duplicado passa; `rumDb()` do WIP → «duplicate column name: nav».
- Cada sintoma vem desta causa:
  - **400 em vez de 204:** o `rumDb()` lança e o catch global do servidor (`opy-preview-server.mjs:380`) responde 400.
  - **«no such table»:** a tabela nunca chega a existir (o «só é criada no 1.º insert» do 042.6 era sintoma).
  - **EBUSY:** o `DatabaseSync` fica aberto quando o `exec` lança. O `aberto` não chega a ser atribuído, por isso o `fecharRumDb()` não o fecha.
  - **Defeito escondido:** em `linhaRum` o objeto tinha a chave `nav` duas vezes. A família do navegador seria sobrescrita pela métrica (perda silenciosa) mesmo que o DDL passasse.

## -1.7 Conflitos e perguntas ao operador (R18 novas; as 8 do 042.6 não se re-perguntam)
1. **R18-rebase** — feito sobre `1de30fac`, a recomendação. Pede-se confirmação.
2. **R18-validador** — 2 rondas, cada uma em worktree próprio (recomendado).
3. **R18-deploy** — aprovação do environment via API depois de CI verde e das 2 rondas do validador (recomendado).
4. **R18-adendo** — os números mudaram (abaixo). Proposta: `_logs/UTAC042.6_SEG-1-ADENDO.md`, sem reescrever o SEG-1 do 042.6.
5. **R18-guardiao** — confirmado (p95 447 ms). Reportar como achado, candidato a UTAC próprio (recomendado).
6. **R18-teto** — `preview.js` = 394 852 B, abaixo do teto. Não se aplica por agora; continua de pé.
7. **R18-suíte** — a suíte completa ainda não foi corrida. Se houver falhas além das 6 do Windows: PARAR e reportar (recomendado).
8. **R18-junction** — `[System.IO.Directory]::Delete` nas 2 junctions antes de remover o `wt-utac042.6` (recomendado).
9. **NOVO R18-F1 (fix do DDL):** a coluna da família do navegador passa a chamar-se **`navegador`**; a métrica de navegação mantém o nome `nav`. A tabela nasce no arranque do servidor, e o `rumDb()` fecha o handle se o DDL falhar.
   - Está aplicado na cópia de trabalho, sem commit: 7/7 verdes em `out/rum-com-fix.txt`.
   - Os testes ganharam `navegador === 'chrome'` junto com `nav === 950` e uma verificação dos bytes do banco + WAL (sem IP, e-mail, UA cru).
   - É uma correção dentro dos ficheiros autorizados, não um conceito novo. Pede-se ciência.
10. **NOVO R18-F2 (dados sintéticos vazios):** o `/chat/` e o `/mercado/` estão vazios nos dados sintéticos.
    - Opção a: registar como limitação, e o RUM de campo mede o estado real.
    - Opção b: semear conversas e produtos sintéticos e re-medir. Estoura o HI5 da Fase 0.
    - Recomendado: a.

## -1.8 Veredito
**AJUSTAR → SEGUIR depois das respostas.** A Fase 0 está completa: rebase, bundle, re-medição das 4 rotas com sonda de render e controlo positivo, navegação, controlos do instrumento e estado dos testes. O SEG-1 do 042.6 tem números inválidos nas rotas com sessão (adendo). A causa dos testes vermelhos não era a registada. Faltam as respostas a 1–10 antes da Fase 1.

## -1.9 Respostas do operador (AskUserQuestion, 2026-12-20)
- **R18-rebase … R18-junction (1–8): todas na recomendação.** Rebase sobre `1de30fac`; validador em 2 rondas, cada uma em worktree próprio; deploy aprovado via API depois de CI verde + 2 rondas; adendo separado (`_logs/UTAC042.6_SEG-1-ADENDO.md`); /guardiao/ fica como achado; PARAR acima de 400 000 B; PARAR se a suíte tiver falhas além das 6 do Windows; `[System.IO.Directory]::Delete` nas junctions.
- **R18-F1: aceite.** A coluna da família do navegador passa a `navegador` e a métrica de navegação fica `nav`. A tabela nasce no arranque; o handle fecha se o DDL falhar.
- **R18-F2: registar como limitação.** O /chat/ e o /mercado/ sintéticos estão vazios. Os números são de UI vazia, e o RUM de campo mede o estado real.
- Veredito final do SEG-1: **SEGUIR** para a Fase 1.
