# UTAC 042.7.6 — SEG-1: porque é que o /conexao/ aparece mais estreito

- **Data:** 2026-12-21. **Base:** `origin/main` = `221f0460`.
- **Onde se mediu:** servidor local com dados sintéticos (199 perfis), Chrome headless. Sem sessão, a produção redireciona (307) para `/entrar/`, por isso lá não há medição com sessão. O `preview.css` e o `opy.css` da produção são iguais aos da base (mesmo sha256, sem CR), logo a geometria é a mesma.
- **Larguras:** 1366×768 (zoom 100%), 1708×960 (1366 com zoom de 80%, o caso mais próximo dos screenshots do operador) e 390×844.

## 1. Medidas antes do fix (px, `x + largura`)

| janela | rota | contentor | barra lateral | item do menu | ícone / letra | conteúdo (até à margem direita) |
|---|---|---|---|---|---|---|
| 1708 | `/`, `/grupos/`, `/mercado/` | 134 + 1440 | 162 + 263 | 229 | 32 / 14 | 425 → 1546 |
| 1708 | **`/conexao/`** | **234 + 1240** | **262 + 225** | **191** | 32 / 14 | **487 → 1446** |
| 1366 | `/`, `/grupos/`, `/mercado/` | 0 + 1366 | 28 + 248,9 | 214,9 | 32 / 14 | 277 → 1338 |
| 1366 | **`/conexao/`** | **63 + 1240** | **91 + 225** | **191** | 32 / 14 | **316 → 1275** |
| 390 | todas | 0 + 390 | (escondida) | — | — | igual |

Em todas: `zoom` 1, `transform` nenhum, `html` 16 px, `body` 14,5 px, a mesma meta viewport. **Os ícones e a letra não encolhem**: encolhe a caixa (barra −14%, item −17%), o menu começa 100 px mais à direita e textos longos partem em duas linhas («Maloca dos Caciques»).

## 2. Causa

`preview/preview.css:2627` — `body[data-preview-route=conexao] main{max-width:1240px!important}`.

As outras rotas usam `opy.css:140`, `width:min(1440px,100%)`. A barra lateral é 19% do contentor, por isso encolhe com ele. Só se nota acima de 1240 px de janela.

- **Categoria:** (a) CSS da rota. Não há JS a mexer no `body`, nem classe, meta ou zoom diferentes.
- **Desde quando:** `ba047717`, 26/11/2026, o commit que criou o módulo Conexão. Presente em `1de30fac`, `861bd2bd`, `e779a52a` e `221f0460`. **O 042.7.5 não tem culpa** (não tocou em CSS) e nenhum dos PRs #31 a #44 a introduziu.
- **Severidade:** P2 visual.

## 3. Fix

1. **Apagar a regra** (−66 B). O contentor passa a ser o comum.
2. **Mínimo do cartão de 220 para 260 px**, com 2 colunas fixas até 1199 px (era até 1100). Sem isto, o espaço ganho cabia 3 cartões de 234 a 254 px, mais estreitos do que os 309 px de antes, e o «Conversar» caía para uma segunda linha.
3. Regenerar o bundle do `/entrar/` (o `preview.css` é uma das fontes).

| janela | cartões antes | só com o passo 1 | final |
|---|---|---|---|
| 1101 / 1150 / 1199 | 2 × 226 / 245 / 263 | igual | igual |
| 1200 / 1280 | 2 × 292 / 309 | 2 × 292 / 325 | 2 × 292 / 325 |
| 1366 | 2 × 309 | 3 × 234 | **2 × 360** |
| 1440 e 1920 | 2 × 309 | 3 × 254 | **2 × 390** |

- **Risco:** baixo, só CSS do `/conexao/`. **Rollback:** reverter o commit.
- **Achado fora do âmbito:** `/guardiao/` e `/fotografos/` têm um teto próprio de 1420 px (−1,4%, dentro da tolerância). Não se mexeu.

## 4. R18

Escopo: só `/conexao/`. Causa: corrigir na regra, não por cima. Culpa: dívida antiga, não regressão dos PRs recentes. Telemóvel: incluído. Validador: 2 rondas. Deploy: aprovação via API. Teto: o `preview.css` desce. Fila: cancelar runs antigos pendentes antes de aprovar.
