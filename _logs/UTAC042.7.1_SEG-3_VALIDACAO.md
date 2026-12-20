# UTAC 042.7.1 — SEG-3: validação do construtor (antes × depois)

- **Data:** 2026-12-20, ~09:20Z–10:15Z. **Commit:** `cf76f603` (branch `utac042.7.1/residuos`, PR #29).
- Servidor local `:8131` com dados sintéticos (`u04271/data` = cópia de `u0427/data`), anúncio de membro `c80f4cac-e759-4bd7-91cb-de65b2f3ea71` criado pela API (`market_save`) com 1 PNG sintético.
- Provas: `C:\Users\Moltbot\utac042\u04271\` (`probe/antes.json`, `probe/depois.json`, `probe/mutantes.mjs`, `suite-local.tap`).

| medida | ANTES (`1b23c9c1` + build local) | DEPOIS (`cf76f603`, build local) |
|---|---|---|
| `/mercado/?id=c80f4cac-…` (anúncio de membro) | «**Não foi possível abrir** · marketStatusLabel is not defined» | detalhe completo: «Anuncio sintetico UTAC04271», `document.title` = título do anúncio, factos «R$ 10 · Artesanato · **Ativo até 19 de jan. de 2027**» |
| VM: expressão real de `areaDetail` (:2337) | `ReferenceError: marketStatusLabel is not defined` | resolve o rótulo (`Ativo até …`, `Vendido`, `Expirado`, `Ativo`) |
| VM: listener real do comentário (:948) | `ReferenceError: commentPhotos is not defined` | campo vazio → botão desligado; com texto → aceso |
| VM: `readCommentPhoto` fora de `openCommentsSheet` | `ReferenceError: readCommentPhoto is not defined` | é de topo (mesma profundidade de `render`); corre: `null` → `null`, `.txt` → «Escolha uma foto válida» |
| link «Mensagens» do cabeçalho (1264 px) | 1 ocorrência de `openInboxPopover` (só a definição), sem `data-inbox` no link | link com `data-inbox="1"`; clicar abre `#opy-inbox` (`role=dialog`, «Mensagens recentes»), **sem navegar** (URL mantém-se `/mercado/?id=…`) |
| `refresh()` com `render()` a lançar TypeError | «Conexão indisponível · tente atualizar» + nada na consola | «Falha ao desenhar a tela · recarregue a página» + `console.error` |
| `refresh()` com `api()` a rejeitar | «Conexão indisponível · tente atualizar» | igual (comportamento de rede preservado) |
| `git check-ignore -v data/payments.sqlite` | (sem regra; ficheiro aparecia como `??` no `git status`) | `.gitignore:27:/data/` |

## Testes e mutação (local, mesmo worktree)

- `node --test --test-reporter=tap tests/opy/utac04271-residuos.mjs` → **5/5**.
- 6 mutantes (`probe/mutantes.mjs`), md5 do `preview.js` igual antes e depois (`9a9bb0b090b061140eb365dd8817298f`): M1..M4 matam A-5/A-6/A-7/A-2; M5 e M6 matam A-1 (M6 = o `console.error`, A-8). Todos 4 pass / 1 fail.
- Suíte completa local: 341 · 328 pass · 4 fail (ambiente: EPERM/ffmpeg) · 1 skip · 8 todo.
- `bash scripts/gate-baseline.sh` no commit: `preview.js` 394 811 B ≤ 400 000; `preview.css` 528 625 ≤ 530 000; `entrar.js`/`.css` com sha das fontes a bater (0); restantes 19 checks ok (`gate-baseline: tudo dentro dos limites`).
- `node scripts/gerar-entrar-bundle.mjs --verificar` → `igual` ×2, exit 0.

## CI do PR #29 (runs 50603680234 / 50603680231)

| check | resultado |
|---|---|
| lint | ✅ 18 s |
| build | ✅ 9 s |
| gate-baseline | ✅ 11 s |
| unit | ✅ 1 m 18 s — **341 testes: 326 pass, 0 fail, 7 skip, 8 todo** (042.7 tinha 336/321/0/7/8) |
| audit | ❌ 10 s — pré-existente (036.3), fora dos obrigatórios e já falhava em `1b23c9c1` |
