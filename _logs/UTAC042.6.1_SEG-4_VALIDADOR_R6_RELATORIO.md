# UTAC042.6.1 — Validador adversarial, ronda 6 (curta; PR #30, c6b5ecd4)

- **Alvo:** `origin/utac042.6/rum` HEAD `c6b5ecd4` (fetch no início: `c6b5ecd4`; main `f842df8c`). `git apply --check -R` dos diffs 13 e 14 da R5 passa contra c6b5ecd4: foram aplicados **sem alterações**. Âmbito fechado: só o código dos patches 13 (`preview/rum.js`) e 14 (`purgeRum` em `preview/server/rum.mjs`), mais os gates. Não reabri o que a R5 aprovou.
- **Setup:** worktree `wt-utac042.6.1-val6` detached em c6b5ecd4. `preview/node_modules` (1561 ficheiros) e `scripts/gerar-entrar-bundle/node_modules` (123) copiados com `robocopy /E /XJ`: 0 reparse points. Export com `C:\tools\php\php.exe scripts/export-opy-preview.php`, como no CI (33 páginas; o aviso `copy(.../assets/)` é o de sempre). O `dist` serve `rum.js?v=6dab4726bc`, que é igual a `preview/rum.js` (diff sem CR; contém `preventScroll: !teclado`).
- **Servidores:** um servidor fresco por caso, com pasta `dados-N` nova e vazia, portas 8171–8177, `OPY_STORAGE_ENGINE=sqlite` e segredo aleatório só no env. Todos parados por PID (`SIGTERM`); no fim nada escuta em 8160–8199. Dados sintéticos. Não toquei em produção, VPS nem GitHub, e não fiz commits.
- **Ambiente:** Windows 11, Node 24, Chrome + puppeteer-core a 412×915 com isMobile/hasTouch.
- **Evidência nesta pasta:**
  - navegador: `browser-teclado.txt` e `browser-rato.txt` (sonda da R5 `..\tools\u04261v5-foco.mjs`, sem mudanças); `browser-teclado-longe.txt`, `browser-misto.txt`, `browser-misto2.txt` e `browser-quebra-fv.txt` (sonda nova `..\tools\u04261v6-foco.mjs`);
  - patch 14: `sondas-wal.txt` (`..\u04261v5\sondas-r5-wal.mjs`), `sonda-purga-http-leitor.txt` (`..\u04261v5\sonda-purga-http.mjs`), `custo-truncate.{mjs,txt}`;
  - gates e testes: `gates.txt`, `suite-rum.tap`;
  - mutação: `mutar6.mjs`, `mutantes.txt`.

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | MENOR | **Defeito real, raro, só com modalidade mista: resíduo do R5 #1.** A sequência é: reabrir o aviso pelo rodapé **com teclado**, subir a página, e depois **clicar ou tocar no mesmo botão** que já tinha o foco do teclado («Agora não», onde o foco cai ao reabrir). Como o foco não muda, o Chrome mantém `:focus-visible` nesse botão. Por isso `teclado` dá true e a página salta para o rodapé: `browser-misto2.txt` X4 (clique) `scrollY` 0 → 2127; `browser-misto.txt` X2 (toque) 0 → 2127. O consentimento fica certo (`nao`), o rodapé fica sincronizado e o CLS é 0. Não há salto nos outros casos: clicar no **outro** botão (X1: 0 → 0), só toque (M3: 0 → 0; X5: 0 → 0) e só rato (M4: 96 → 96). Para o 042.6.2, a correção sugerida é usar o `event.detail === 0` do `click` (ativação por teclado) como sinal de modalidade, com o `:focus-visible` como recurso. | 13 |
| 2 | MENOR | **Lacuna de testes; não é defeito no HEAD.** O mutante **A08** sobrevive: `catch { teclado = true; }`, ou seja, num navegador sem `:focus-visible` o toque volta a saltar. O teste «navegador sem :focus-visible… não rebenta» não verifica o `preventScroll`. No Chrome, com `matches(':focus-visible')` a lançar, o HEAD comporta-se como se espera (`browser-quebra-fv.txt`: Q0/Q1/Q3 `scrollY` 0 → 0, escolha gravada, rodapé sincronizado, `lancou` 1–3, 0 pageerror). Para o 042.6.2: juntar a esse teste `assert.deepEqual(focos.at(-1), { preventScroll: true })`. | 13 |
| 3 | INFO | **Não medi a purga horária seguinte pelo temporizador real do servidor** (`setInterval` de 3600 s: seriam mais de 1 h). A remanência na purga seguinte foi medida chamando o mesmo `purgeRum` que o temporizador chama (veredito 2, W2). Na sonda HTTP com leitor (purga real aos 150 s), a marca saiu também do -wal (`wal:false`). Isto foi o tempo: 572 envios fizeram o WAL dar a volta depois de o leitor sair. **Não é efeito do 14**: na R5 a mesma sonda deu `wal:true`. | 14 |
| 4 | INFO | INFO conhecido (R5 #3), registado pelo operador para o SEG-5. Um leitor aberto no instante da purga adia o TRUNCATE. Com o 14, a purga seguinte trunca **mesmo com n=0**. A remanência máxima passa a ser cerca de 1 h mais a duração do leitor. | 14 |
| 5 | INFO | **Custo do 14: desprezável.** Medi `purgeRum` com n=0 e -wal vazio: mediana 0,14 ms, p95 0,23 ms (o `DELETE` sozinho dá 0,014 ms). Com o -wal de um envio novo: mediana 2,2 ms, p95 4,7 ms, máx. 9,1 ms. Corre uma vez por hora. Efeito colateral esperado: a cada hora o -wal volta a 0 B e cresce de novo no envio seguinte. | 14 |
| 6 | INFO | **Herdados e fora do âmbito, sem mudança.** O único `console.error` vem da CSP a bloquear o `<style>` inline do `legal.php` na /privacidade/ (R4 #7). `cspRum` é `[]` em todos os passos e há 0 pageerror. Com o servidor parado por SIGTERM, o `rum.sqlite-wal` fica no disco, mas sem bytes purgados (marca `db:false`). | — |

## Vereditos 1–4

**1. Patch 13 no Chrome real (412×915 isMobile): CUMPRE** (com o achado 1, só em modalidade mista).
```
M3  toque «(ligar)» → sobe ao topo → toque «Agora não»: scrollY 0 → 0 (R5: 0 → 2127), ls nao, rodapé «desligada (ligar)», foco rodapé (focusVisible false)
M2  toque «(ligar)» → toque «Permitir»: 2127 → 2127, foco rodapé, 1 beacon, 1 linha · M1n/M1s 1.º aviso: 0→0 / 700→700, foco BODY
M4  foco no campo + clique sem foco em «Permitir»: foco fica em #login-username, 96 → 96, ls sim:rum-v1
X3  foco no campo POR TECLADO (focus-visible) + clique sem foco em «Permitir»: foco fica em #login-username, 0 → 0
R1  teclado: (ligar) Enter → sobe ao topo (rodapé fora da vista) → Enter «Agora não»: scrollY 0 → 2127, rodapé visível, foco rodapé focusVisible TRUE, 0 linhas
R2  idem com Tab → Enter «Permitir»: 0 → 2127, rodapé visível, focusVisible TRUE, ls sim:rum-v1, 1 linha nova
K1a/K2b/K3 (sonda R5) foco no rodapé focusVisible true; K3 1 beacon, 1 linha; K0n/K0s 1.º aviso: foco BODY, 2127→2127 (inalterado)
X1  teclado reabre → sobe → CLIQUE no OUTRO botão («Permitir»): 0 → 0, foco rodapé focusVisible false
X2/X4 teclado reabre → sobe → toque/clique no MESMO botão focado: 0 → 2127  ← achado 1
Q0–Q3 matches(':focus-visible') lança: escolha gravada, rodapé sincronizado, scrollY 0 → 0, sem exceção  ← try/catch
CLS atribuível ao aviso/rodapé (clsRum) 0 em todos os 31 passos (o único cls ≠ 0 é 0,00037 no 1.º load, fora do aviso/rodapé)
cspRum [] · pageerror 0 · erros do servidor: nenhum
```

**2. Patch 14: CUMPRE.**
```
sondas-wal.txt (purgeRum real, sem checkpoint da sonda)
  W1 purga h / h+1: marca A e B → db false, wal false, -wal 0 B (controlo +: B vivo db true wal true antes)
  W2 leitor noutro processo, purga: 60 apagadas, erro null, 2,07 ms; TRUNCATE {"busy":1}; 5 envios 204 com o leitor aberto
     leitor sai → marca ainda no db (controlo +) → purga seguinte n=0 → db false, wal false, 0 B   ← o 14
  W3 purga sem rum.sqlite → [0, []] (nada criado) · purga sem nada a apagar: -wal 24752 → 0 B · pastas apagadas sem EBUSY
sonda-purga-http-leitor.txt (servidor real, purga do temporizador aos 150 s, leitor 138→162 s + rum-analise ×72 ok/0 falhas)
  204 ×572, 0 outro status · linhas novas 572 = 572 (0 envios perdidos) · velhas 0 · stderr nenhum (sem «ERRO 503 limpeza RUM»)
custo-truncate.txt: purgeRum n=0 -wal vazio med 0,14 ms / p95 0,23 ms · com -wal de 1 envio med 2,18 / p95 4,74 / máx 9,06 ms
```

**3. Gates: todos verdes** (`gates.txt`).
```
gerar-entrar-bundle --verificar      igual preview/entrar.js · igual preview/entrar.css · exit 0
bash scripts/gate-baseline.sh        (o que corre o gate-baseline.yml) 23/23 ok, «tudo dentro dos limites», exit 0
node --check                         rum.js, server/rum.mjs, rum-validador-r5.mjs, rum-validador-r5-leitor.mjs, entrar.js: ok
preview.js blob                      394 852 B ≤ 400 000 → folga 5 148 B (inalterado 0fe862c6 → c6b5ecd4)
page.php                             rum.js?v=20261220.5 ×2
rum*.mjs (16 ficheiros)              53 tests · 53 pass · 0 fail
```
Não voltei a correr a suíte completa: o âmbito não o pedia, e não mudei nem encontrei nada que o justificasse.

**4. Mutantes** (`mutantes.txt`): 19, só no código do 13, do 14 e no `?v=`. Cada um correu contra os 16 `tests/opy/rum*.mjs`; no `page.php`, também contra o gate do bundle. Os bytes originais foram restaurados e verificados depois de cada mutante; `git status` limpo no fim.

| ID | Mutante | Resultado |
|---|---|---|
| A01 | `preventScroll: false` | morto |
| A02 | `preventScroll: true` | morto |
| A03 | `focus()` sem opções (= 0fe862c6) | morto |
| A04 | `preventScroll: teclado` (invertido) | morto (2 testes) |
| A05 | `:focus-visible` lido depois do `remove()` | morto |
| A06 | sem try/catch | morto |
| A07 | `:focus` em vez de `:focus-visible` | morto |
| A08 | `catch { teclado = true }` | **vivo** (lacuna de teste, achado 2) |
| A09 | lê o `:focus-visible` do rodapé (`invocador`) | morto |
| A10 | teclado nunca detetado | morto |
| B01 | TRUNCATE → PASSIVE | morto |
| B02 | volta a `if (n > 0)` (= 0fe862c6) | morto |
| B03 | sem checkpoint | morto (3 testes) |
| B04 | TRUNCATE → RESTART | morto |
| B05 | TRUNCATE → FULL | morto |
| B06 | checkpoint antes do DELETE (o de depois removido) | morto |
| B07 | `if (n === 0)` | morto (2 testes) |
| B08 | `.get()` → `.run()` | equivalente (o PRAGMA corre igual; como o W08 da R5) |
| P01 | `?v=.4` no 1.º ramo do page.php | morto (gate do bundle exit 1) |

**Resultado: 17 mortos (16 pela suíte e 1 pelo gate do bundle), 1 vivo (A08, lacuna de teste) e 1 equivalente (B08).**

## Patches

Nenhum. Os 2 MENOR seguem para o 042.6.2, conforme a regra de saída do operador, com a correção descrita em cada linha da tabela. Não escrevi diffs nem apliquei nada no ramo.

**Pesquisa de cookies e segredos nesta pasta** (51 ficheiros, incluindo os binários dos `dados-N`; `grep -a`):
- hex de 64 caracteres: **0**
- cookie `id.13d.uuid.64hex`: **0**
- `OPY_SESSION_SECRET=<valor>`: **0**
- `set-cookie`/`opy_*=<valor>`: **0**
- ficheiros `*secret*`: **0**

**Total de valores reais: 0.**

## Veredito global: **APROVADO** (0 GRAVE, 0 MÉDIO)

O patch 13 elimina o salto do R5 #1 com toque e com rato (M3: 0 → 0), mantém o teclado (o rodapé volta à vista com `focus-visible`), não rouba o foco e resiste a um `:focus-visible` que lança. O patch 14 trunca na purga seguinte mesmo com n=0, sem exceções, sem 5xx, sem envios perdidos e com custo desprezável. Os gates estão verdes.

Ficam 2 MENOR para o 042.6.2:
- **#1** é um defeito real e raro: só em modalidade mista (teclado e depois clique ou toque no mesmo botão), a página salta.
- **#2** é só uma lacuna de teste: o mutante A08.

## Limpeza
- Antes da remoção, `git status` estava limpo. O único reparse point era o link de ficheiro `tests/node_modules` (`SymbolicLink`, `PSIsContainer=False`); apaguei-o com `[System.IO.File]::Delete`, sem apagar nada recursivamente através de um link.
- Depois: `git worktree remove --force` e `prune`. O worktree já não existe e não aparece na lista.
- Os node_modules reais estão intactos (preview 1561/1561, bundle 123/123) e o link `tests/node_modules` do repo principal continua lá.
- Nada escuta em 8160–8199.
