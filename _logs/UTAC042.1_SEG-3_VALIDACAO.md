# UTAC 042.1 — SEG-3 (VALIDAÇÃO DO EXECUTOR) + Frente D (medição antes × depois)

Ambiente local: `C:\Users\Moltbot\utac042\u0421\`. Braço **main** = clone LF `main-lf` em 9b348c25, dist reconstruído
(`php scripts/export-opy-preview.php`), porta 8151. Braço **split** = `git archive 713d3f40` em `b/split-root`, dist pelo
mesmo export, porta 8152, mesmo código de servidor. Dados sintéticos novos por porta. Proxy zstd que imita o Caddy
(`tools/zproxy.mjs`) em 8161/8162. Chrome headless 412×915 `isMobile`. Servidores parados no fim (PIDs 20228, 5452, 5924, 10072).

## 1. Build (export PHP)
- Export do split: 32 páginas; `/entrar/` referencia `entrar.css?v=59096d0ca2`, `entrar.js?v=5678e9d750`, `i18n.js`, `theme.js`. Sem `preview.*`.
- `diff -r` dos dois `dist/public`: +2 ficheiros (`assets/entrar.{js,css}`); 32 HTML diferentes, **todos só no `?v=`**
  (com `?v=<hash>[sufixo]` normalizado: 0 páginas diferentes fora do `/entrar/`). `preview.js`, `preview.css` e restantes assets iguais.

## 2. Funcional, DOM e estilo
| verificação | main | split |
|---|---|---|
| `tools/func-check.mjs` (abas, registo → `/`, tema escuro, recuperação, logout/login → `/` com `preview.js`, senha errada, `?opening=1`) | 9/9 | **9/9**, valores iguais |
| `?opening=1` | splash, CTA «Ver a abertura», 0 `<video>` | **igual** |
| erros de consola | 1× 401 (`/api/community` de visitante) | o mesmo |
| `tools/dom-diff.mjs`: DOM (tag, atributos, texto) + **todas** as propriedades computadas (menos `--*` e `transition*`), de todos os elementos | — | **0 diferenças** em login, registo, recuperação, escuro, senha errada, pedido de instalação PWA, abertura |
| controlo positivo do dom-diff (cada estado × login, no main) | registo 4/55, recuperação 3/33, escuro 4/249, senha errada 1/8, instalação 228/176 (+4 elementos), abertura +8 elementos | — |
A instalação PWA só aparece em `etnias.site` (`isOfficialProd`): o Chrome mapeou `etnias.site` → 127.0.0.1 (`--host-resolver-rules`).

## 3. A/B intercalado local (Frente D) — `tools/measure-entrar.mjs`, Slow 4G (150 ms, 1,6 Mbps) + CPU 4×, 5 voltas main/split alternadas
| braço | LCP mediana [mín–máx] | FCP | TTFB | bytes | pedidos |
|---|---|---|---|---|---|
| main | 2 396 ms [2 136–2 764] | 2 396 | 154 | 303,8 KiB | 14 |
| split | **1 260 ms [1 184–1 388]** | 1 260 | 154 | **96,7 KiB** | 13 |
Δ LCP −1 136 ms (−47%); bytes −68%. Dados: `b/ab-{main,split}-{1..5}.json`.

## 4. Mutação do gate (GATE 7) — `b/mut.sh`, cada mutante é um commit sobre 713d3f40 no clone de rascunho
| mutante | vermelhos (medido) |
|---|---|
| 0 controlo | nenhum (rc 0) |
| M1 `preview.js` mudou sem regenerar | sha entrar.js [1], sha entrar.css [1] |
| M2 `vid.autoplay=true` à mão no entrar.js | autoplay [1], sha [1] |
| M3 CTA tirado do entrar.js | CTA [0], sha [1] |
| M4 ramo entrar volta a `preview.js` | preview.* [1], entrar.* [1], sha ×2 |
| M5 `entrar.css` apagado | tamanho [999999999], sha [99] |
| M6 entrar.js com 40 682 B | tamanho, sha |
| M7 `preview.css` / M9 `i18n.js` / M10 gerador mudou | sha ×2 |
| **M8 `page.php` mudou fora do ramo entrar** | **nenhum** (rc 0): o recorte do bloco é exato, sem atrito para o resto do `page.php` |
Volta: M1 + `node scripts/gerar-entrar-bundle.mjs` → gate verde. Gerador fechado: statement de topo novo (`document.title+="";`)
e declaração nova com efeito (`const novoTimer=setInterval(…)`) → exit 2 com a linha e a instrução. Gerador idempotente
(md5 igual em 2 corridas); `--verificar` rc 0; argumento desconhecido rc 2. `main-lf` voltou a 9b348c25 limpo.

## 5. Vigia antes do deploy
`bash scripts/vigia-producao.sh` (versão nova) contra produção 3d344964: o commit não tem `preview/entrar.js` (404) →
caminho antigo → `SERVIDO=/assets/preview.js?v=079df35555v1 385521 B` = blob → **VEREDITO=ALINHADO**.

## 6. Produção ANTES (3d344964), `measure-entrar.mjs`, 3 voltas
| volta | Slow 4G LCP / TTFB | sem throttle LCP / TTFB | bytes | pedidos |
|---|---|---|---|---|
| 1 | 3 500 / 1 612 | 1 432 / 862 | 316,6 KiB | 13 |
| 2 | 2 620 / 773 | 1 124 / 596 | 316,6 KiB | 13 |
| 3 | 2 320 / 609 | 1 056 / 551 | 316,6 KiB | 13 |
Por pedido (zstd): `preview.js` 120 274, `preview.css` 111 396, `opy.css` 10 771; resto 82,9 KiB.

## 7. Feed
Por construção: `preview.js`/`preview.css` e o HTML do feed iguais em bytes, só o `?v=` das URLs muda (§1). O harness de
browser do 042.2 (538,1 KiB, conta sintética) **não foi re-corrido** neste UTAC; em produção confere-se o `preview.js`/`.css`
servido = blob e o on-tap (SEG-5).
