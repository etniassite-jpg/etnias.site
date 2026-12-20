# UTAC042.6.1 — SEG-2 / Fase 1 — EXECUÇÃO (itens 1–3)

Data: 2026-12-20. Base: `28f2eaa1` (rebase sobre `1de30fac`). Brutos em `C:\Users\Moltbot\utac042\u04261\out\`.

## 1. Testes destravados (causa real: `nav` duplicado — SEG-1 §-1.6)
- **`preview/server/rum.mjs`:**
  - A coluna da família do navegador passa a **`navegador`** (R18-F1). `resumoUA()` devolve `{ navegador, so, movel }`. A métrica de navegação continua a chamar-se `nav`.
  - O `rumDb()` fecha o `DatabaseSync` se o DDL falhar (`try { exec } catch { close; throw }`). Era essa a origem do EBUSY.
- **`preview/server/rum-analise.mjs`:** `navegadores: conta('navegador')`. Antes contava os valores da métrica `nav`.
- **Desvio face ao que foi proposto na R18-F1** (dentro das duas opções que o enunciado dá: «no arranque, ou no 1.º insert»).
  - Pus o `rumDb()` no arranque do servidor. A suíte completa mostrou 2 falhas novas no Windows: `legacy-media.mjs` e `limite-envios.mjs`, com `EBUSY unlink …\data\rum.sqlite(-shm)`. Esses testes matam o servidor filho e apagam a pasta logo a seguir.
  - Na base `1de30fac` os mesmos ficheiros passam (`out/suite-5-base.txt`); no ramo falharam (`out/suite-5-ramo.txt`).
  - **Decisão: o banco nasce no 1.º envio com consentimento.** O `purgeRum()` devolve 0 sem criar o ficheiro quando o `rum.sqlite` não existe. O `opy-preview-server.mjs` fica igual ao do WIP. Um servidor sem consentimentos não chega a ter `rum.sqlite`.
- **`tests/opy/rum.mjs`** (7 casos):
  - «sem ficheiro = nada gravado»; a leitura do teste é `readOnly` e nunca cria o banco;
  - `navegador === 'chrome'` junto com `nav === 950` (prova que as duas colunas coexistem);
  - **bytes do `rum.sqlite` + WAL** sem `203.0.113` (IP), `example.invalid`, `id:123`, `segredo`, `Mozilla`;
  - a purga não cria o banco numa pasta vazia.
- Resultado: **7/7** (`node --test tests/opy/rum.mjs`).

## 2. E2E do banner (Chrome 159 headless, servidor local fresco, dados sintéticos)
Script `C:\Users\Moltbot\utac042\tools\e2e-banner-04261.mjs`; bruto `out/e2e-banner.json`.
- **Sonda:** o `sendBeacon` foi embrulhado (continua a enviar) e conta cada chamada a `/api/rum` em `localStorage`.
- **Verdade do lado do servidor:** as linhas do `rum.sqlite`.

**15/15:**
- **A1** banner no 1.º acesso a `/` (com sessão).
- **A2** nenhum layout-shift atribuído ao banner (CLS 0 do banner).
- **A3** sem consentimento, 0 chamadas a `sendBeacon('/api/rum')` em 4 páginas mais um `visibilitychange`.
- **A4** sem consentimento, 0 linhas.
- **B1** banner no `/entrar/` sem sessão.
- **C1** «Agora não» fecha o banner e grava `nao`.
- **C2** depois da recusa, o banner não volta e há 0 envios.
- **D1** «Permitir» grava `sim:rum-v1`.
- **D2** 1 envio ao sair de `/` e 1 linha `home`, com `navegador=chrome`.
- **D3** a linha e o corpo não têm cookie, IP nem UA cru. As chaves do corpo são só `consentimento, rota, primeiraDoDia, metricas, midia`.
- **D4** a `nav` é medida na 2.ª página (270,6 ms) e há só 1 «1.º envio do dia».
- **E1** o interruptor em /configuracoes/ existe e está marcado.
- **E2** desligá-lo grava `nao` e apaga a marca do dia.
- **E3** depois de desligar, 0 envios e 0 linhas novas (nem o da própria página de Configurações).

**1.ª execução: 12/14.** O E2/E3 falhou porque o meu clicador não rolava até ao interruptor, que estava abaixo da dobra. A sonda foi corrigida (1.º elemento visível + `scrollIntoView`); o produto não mudou.

**INP (sonda `tools/sonda-inp-04261.mjs`):**
- Com o consentimento dado antes da carga, o beacon traz `inp` = 160 ms (1x) e 208 ms (4x). São os mesmos valores do observer de referência (limiar 16 ms + `first-input`).
- Na página onde se clica «Permitir», o `inp` pode sair `null`. O clique de consentimento acontece antes de a medição começar, o que está certo: nada se mede antes do consentimento. Os cliques seguintes ficaram abaixo do limiar de 40 ms.
- Isto é registado; não é defeito.

## 3. Suíte completa (HI1 do 042.6) e folgas
**Base `1de30fac`**, corrida agora, na mesma máquina, numa árvore isolada criada com `git archive`:
- 341 testes · 326 pass · **6 fail** · 1 skip · 8 todo (`out/suite-base-1de30fac.txt`).
- Os 6 são de ambiente: EPERM em temp (`fotogravos`, `payments-v2`, `multistore`), CEP, realtime, ffmpeg (`transcode`/`video-pipeline`, instáveis).

**Ramo:**
- **1.ª corrida:** 7 fail. Ver o desvio do item 1: o EBUSY das 2 que eram minhas e o `lgpd.mjs` sob carga do E2E em paralelo, que passa isolado.
- **2.ª corrida, isolada** (`out/suite-completa-2.txt`): **348 testes · 335 pass · 4 fail** · 1 skip · 8 todo. **Os 4 estão todos no conjunto que já falha na base. Nenhuma falha nova** (R18-suíte cumprida).

**Gate e bundle:**
- `preview.js` 394 852 B (folga 5 148); `preview.css` igual.
- `node scripts/gerar-entrar-bundle.mjs --verificar` → igual.
- O lint do CI é `node --check` em `preview/ scripts/ tests/`; o mesmo é corrido antes do PR.
