# UTAC 042.2 — SEG-2 Execução (Frentes A, B, C)

Data: 2026-12-19 (local). Base: `main` = `99d0f094` (fecho do 042); produção `108d3f22`.
`_logs/UTAC042.2_SEG-1.md` = abertura + R18 (untracked, por decisão do operador).

## Frente A — versionar os `.webp` (1.º passo, feito antes de qualquer código)

### A.1 O nome real é `<nome>.png.webp` — a premissa do enunciado estava errada

O negociador procura o irmão com `const webpFile = targetFile + '.webp'`
(`scripts/opy-preview-server.mjs:329-340`): para `/assets/opy/icons/maraca-like-color.png`
o ficheiro é `maraca-like-color.png.webp`. Confirmado por HTTP:

| URL | Resultado |
|---|---|
| `/assets/opy/icons/maraca-like-color.png.webp` | `200 image/webp` |
| `/assets/opy/icons/maraca-like-color.webp` | `404` |
| `/assets/opy/etnias-logo.png` (com `Accept: image/webp`) | `image/webp` 6 568 B (sem `Accept`: `image/png` 41 321 B) |

⇒ Os ficheiros commitados chamam-se `*.png.webp` (não `*.webp`). É o que o código usa.

### A.2 Inventário (87 `.png` locais → 47 negociados)

Sonda a `https://etnias.site/assets/opy/<rel>` com `Accept: image/webp,*/*`
(`C:/Users/Moltbot/utac042/out/frenteA_probe.json`):

| conjunto | png locais | negociados (image/webp) | bytes |
|---|---|---|---|
| `assets/opy/*.png` | 4 | **1** (`etnias-logo.png`) | 6 568 B |
| `assets/opy/icons/*.png` | 47 | **46** | 266 618 B |
| `assets/opy/icons/emogismo/*.png` | 36 | 0 | — |
| **total** | 87 | **47** | **273 186 B (266,8 KiB)** |

Fora da leva (sem irmão `.webp`, continuam PNG): `apple-touch-icon.png`, `icon-192.png`,
`icon-512.png`, `icons/cocar-verificado.png` e os 36 `emogismo/*.png`.

### A.3 Commits da Frente A (ambos `[skip actions]`)

```
3d1fb217  assets(UTAC042.2): versiona os WebP negociados de assets/opy — logo + 46 icones (.png.webp, 273 186 B)
9a5a7fc0  build(UTAC042.2): export copia os .png.webp de assets/opy e icons para o dist (WebP sobrevive a deploy limpo)
```

- `3d1fb217`: 47 ficheiros nomeados um a um (nunca `git add -A`), todos `public_html/assets/opy/`.
- `9a5a7fc0`: `scripts/export-opy-preview.php` — `etnias-logo.png.webp` na lista fixa e um
  `glob('icons/*.png.webp')`. **Sem isto o build não copiava WebP nenhum** (só `*.png`), logo o
  deploy limpo continuaria a regredir para PNG mesmo com os ficheiros no repo.
- Verificação local: `php scripts/export-opy-preview.php` → 47 `.webp` em `preview/dist/public/assets/opy/`
  (logo 6 568 B, `icons/maraca-like-color.png.webp` 2 446 B).

### A.4 Achado da mesma classe (declarado como desvio)

Os **dois mp4 de abertura** estão no repo (`public_html/assets/opy/opening-etnias*.mp4`, tracked) e
em produção, mas **o export não os copiava** (não estava na lista fixa): num deploy limpo o vídeo
daria 404 — com autoplay o erro era silencioso; com on-tap o clique falharia. Corrigido em
`f1c91c14` (dois nomes na lista fixa do export). Fora do texto do enunciado, dentro da mesma
classe de defeito (ativo no repo que não viaja no build) e necessário ao critério "reprodução ao
clique funciona".

## Frente B — vídeo on-tap (`preview/preview.js` `initOpeningVideo`, ~3941-4010)

O que mudou (commit `079e80c1`):

| antes | depois |
|---|---|
| `<video autoplay preload="auto" src=…>` criado no arranque; `vid.play()` imediato | **nenhum `<video>` no DOM antes do toque**; `src` só é atribuído no clique |
| splash = vídeo a tocar | splash = `.opy-opening-splash` com gradiente da marca em CSS + título «Abertura Etnias» + botão **«Ver a abertura»** (0 bytes de imagem, R18-2=c) |
| fecho: `ended`, `error`, «Pular», Esc, `setTimeout(close,14000)` | igual + **auto-fecho aos 8 s** se ninguém tocar; ao clicar, o timer passa a 14 s |
| `vid.play()` com fallback para mudo + botão «Ativar som» | mantido: se o `play()` do clique for rejeitado, tenta mudo e mostra o botão de som |
| variante por `state.me.pronouns` / `localStorage['opy-opening-variant']` | mantida, nas **duas** variantes (`opening-etnias.mp4` e `opening-etnias-mulher.mp4`) |
| `localStorage['opy-opening']='off'` e `?opening=1` | mantidos (`off` não mostra nada; `?opening=1` mostra a splash **on-tap**, sem autoplay) |
| vídeo a ecrã inteiro (filho direto da splash) | igual: no clique `wrap.replaceChildren(v, bar)` — o vídeo continua a ecrã inteiro, `object-fit:contain` |
| clique no fundo | agora fecha a splash (`e.target===wrap`) |

CSS novo em `preview/preview.css`: fundo com `radial-gradient` + `linear-gradient` da marca,
`.opy-opening-stage`, `.opy-opening-title`, `.opy-opening-cta`.

## Frente C — medição antes × depois

Ambiente: Chrome headless (`C:/Program Files/Google/Chrome/Application/chrome.exe`),
412×915 `isMobile`, contexto isolado por medição, cache desligada, cookie de conta sintética.
"Dois servidores": **antes** = worktree `C:/Users/Moltbot/tmp-utac0422-base` em `108d3f22`, porta
8124, `data-base` (cópia); **depois** = `etnias.site` com os commits, porta 8123.
Scripts: `tools/measure-0422.mjs` (depois), `tools/measure-antes.mjs` (antes),
`tools/prodbytes-0422.mjs` (converte para bytes de produção). Dados: `out/frenteC-0422*.json`.

### C.1 Peso do feed (1.ª visita, sem toque)

| métrica | antes (`108d3f22`) | depois | Δ |
|---|---|---|---|
| pedidos | 48 | 47 | −1 |
| bytes **prod-equivalentes** (cada asset ao tamanho que o Caddy serve: zstd + `Accept: image/webp`) | **6 590,1 KiB** | **538,1 KiB** | **−6 052,0 KiB = −91,8%** |
| bytes locais (servidor Node, sem zstd em >512 KiB) | 7 269,2 KiB | 917,6 KiB | −6 351,6 KiB |
| bytes de `.mp4` (requisição) | **6 198 053 B** (ficheiro: 6 197 179 B) | **0 B** | −6 198 053 B |
| `<video>` dentro da splash | 1 (autoplay) | **0** (só depois do clique) | — |
| WebP pedidos / bytes (local) | 0 / 0 (base não tem `.webp`) | 18 / 77 914 B | — |

Método do "prod-equivalent" = o da Frente A do 042 (`prod-assets.json`, zstd + Accept webp).
Ao converter, **15 entradas do mapa estavam com o tamanho do PNG** (curadas sem `Accept: image/webp`);
corrigidas por `curl` antes de comparar — sem isso o feed "depois" dava 812,8 KiB em vez de 538,1.
O `out/prod-assets.json` original do 042 ficou guardado em `out/prod-assets-042.bak.json`.

### C.2 `/entrar/` (regressão zero)

| | pedidos | prod-equivalent |
|---|---|---|
| 042 (referência) | 13 | 316,7 KiB |
| depois | 13 | **315,7 KiB** |

Medição **em produção** (Chrome headless, `tools/measure-prod.mjs`, depois do deploy): 13 pedidos,
**302 KiB** com Slow 4G e **317 KiB** sem throttle — a mesma faixa do 042 (302–317 KiB).
⚠️ Correção pós-validador (⚠️6): o Δ de −1,0 KiB no prod-equivalent **não é comparação controlada**
— o mapa `prod-assets.json` do 042 foi corrigido nesta UTAC (15 entradas que estavam com tamanho de
PNG passaram a ter o do WebP), logo os dois lados não usam o mesmo mapa. O que sustenta "sem
regressão" é a contagem (13 pedidos) e a faixa de bytes em produção (302–317 KiB), não o Δ.

### C.3 O clique (as duas variantes)

⚠️ **Correção pós-validador (achados ⚠️2/⚠️3):** o número de bytes do `.mp4` é o que o CDP apanhou
na requisição até ao momento da medição — **não** é o tamanho do ficheiro, e varia com o quanto do
stream entra na janela. Tamanhos reais (`git ls-files -s` / `Content-Length` em produção):
`opening-etnias.mp4` = **6 197 179 B**; `opening-etnias-mulher.mp4` = **5 170 516 B**.

| variante | mp4 pedido | bytes na requisição (medido) | ficheiro | readyState | dimensões | duração | reproduz |
|---|---|---|---|---|---|---|---|
| default | `/assets/opy/opening-etnias.mp4?v=20261201a` | 6 198 053 | 6 197 179 B | 4 | 720×1280 | 10,0 s | ✅ `currentTime` a avançar, `paused=false` |
| mulher (`localStorage['opy-opening-variant']='mulher'`) | `/assets/opy/opening-etnias-mulher.mp4?v=20261201a` | **3 369 156 (parcial)** — o validador re-mediu 5 171 390 no mesmo harness | **5 170 516 B** | 4 | 720×1280 | 10 s | ✅ |

O que é determinístico e foi reconfirmado pelo validador: **antes do clique 0 B de mp4 nas duas**;
ao clique o pedido certo é feito (URL distinta por variante), `readyState 4`, 720×1280, `currentTime`
avança. O total transferido depende da janela de captura — não usar como tamanho de ficheiro.
`?opening=1`: splash sim, 0 `<video>`, 0 B de mp4.
`opy-opening='off'`: splash não aparece, 0 B de mp4.
Capturas: `C:/Users/Moltbot/utac042/out/shots/splash-antes-do-toque.png` e `video-depois-do-toque.png`
(vistas: gradiente + título + botão; depois vídeo a ecrã inteiro).

### C.4 Slow 4G + CPU 4× (local, mesmo harness nos dois lados)

| | FCP | LCP | CLS |
|---|---|---|---|
| antes | 5 284 ms | 6 680 ms | 0 |
| depois | 4 756 ms | 6 420 ms | 0 |

⚠️ **Estes valores não são comparáveis com os do 042** (que reportou FCP 304/532 ms e LCP 1 284 ms
no feed). Neste harness o FCP fica ~5 s nos **dois** lados, por causa do `preview.css` de 530 KB que
o servidor Node **não comprime** acima do teto `STATIC_CACHE_MAX_FILE_BYTES` (512 KiB) — condição
pré-existente, idêntica antes e depois, e do escopo do 042.1. Declarado, não escondido.

### C.5 Suíte unit

`node --test tests/opy/*.mjs`: **12 falhas na base `108d3f22`** e **13 no depois**. A 13.ª
(`video-pipeline.mjs` — «E2E upload fragmentado…», falha em `ready vs undefined`, ~20,6 s) passa
isolada **no repo principal** (`node --test tests/opy/video-pipeline.mjs` → 4/4 pass, 36 s): é
temporização do worker sob carga. ⚠️ Correção pós-validador (⚠️7): no worktree base a suíte não
corre (`ERR_MODULE_NOT_FOUND`: falta `node_modules` na raiz) — a prova "passa isolada" só é válida
no repo principal, onde `node_modules` existe. Nenhuma das 12 falhas base toca
`preview/preview.js`, `export-opy-preview.php` ou `.webp` (`grep` em `tests/opy/*.mjs` → vazio).
Logs: `out/unit-base.log`, `out/unit-depois.log`. O `data/` que a suíte cria no cwd foi apagado.
