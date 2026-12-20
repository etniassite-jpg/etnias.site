# UTAC 042.7.1 — SEG-2: execução (Fase 1, após R18)

R18 respondidas pelo operador em 20/12 ~09:55Z: **defaults aprovados** (PR único; deploy via API após CI verde + 1 ronda de validador).

## 1. Fixes (ficheiro único de produção: `preview/preview.js`, +53/−34 linhas efectivas)

| id | mudança | linha (nova) |
|---|---|---|
| A-6 | `commentPhotos=new Map()` juntou-se à const de topo `expandedComments/…/replyTargets` | 64 |
| A-7 | `async function readCommentPhoto(file){…}` movida de dentro de `openCommentsSheet` para o topo do IIFE (mesmo corpo, byte a byte) | 194–224 |
| A-5 | `function marketStatusLabel(x){…}` reposta igual à de `8a14992f:1600` | 2273 |
| A-2 | bind reintroduzido no `render()`, logo após o `paintUnread(chatHeaderLink(),…)`, com a guarda `dataset.inbox` (de `c98afa09:1647`) | 2462 |
| A-1 | `refresh()` passou a dois `try`: `api()` (rede/HTTP; mantém 401 e «Conexão indisponível») × `state`+`render()` (erro de código → `console.error` + «Falha ao desenhar a tela · recarregue a página») | 3069–3077 |
| higiene | `.gitignore`: comentário + `/data/` (raiz, ancorado — `iara/kit/data/` continua versionado) | 27 |

- `node --check preview/preview.js` → exit 0.
- **Bundle `/entrar/`**: `node scripts/gerar-entrar-bundle.mjs` → só o cabeçalho muda (`preview/preview.js=4b5fd89b638af91f` → `bd26b2cd7dea9535`); `--verificar` → `igual` ×2, exit 0.
- **Tetos**: blob LF de `preview/preview.js` = 394 811 B (teto 400 000, folga 5 189); `preview.css` intocado (528 625 / 530 000). `gate-baseline` antes do commit mede o HEAD antigo — reconfirmado depois do commit (§4).
- `node scripts/export-opy-preview.php` (PHP 8.2 local `C:\tools\php\php.exe`) → 33 páginas, para o servidor local do SEG-3.

## 2. Testes de regressão: `tests/opy/utac04271-residuos.mjs` (5 testes, código REAL em `vm`)

| teste | o que prova |
|---|---|
| A-5 | a `function marketStatusLabel` existe E a expressão real de `areaDetail` resolve o rótulo (`Ativo até …`, `Vendido`, `Expirado`, `Ativo`) |
| A-6 | corre a const de topo + o listener real de `input` com `input.value=''` → botão desligado; com texto → aceso |
| A-7 | profundidade de chavetas da declaração == a de `function render()` e a declaração está fora do intervalo de `openCommentsSheet`; corre a função real (null e ficheiro não-imagem) |
| A-2 | corre o bloco real do bind duas vezes (2 renders): 1 só handler, é o `openInboxPopover`, `dataset.inbox='1'` |
| A-1 | corre o `refresh()` real com `render()` que lança TypeError → «Falha ao desenhar a tela…» + consola; com `api()` a rejeitar → «Conexão indisponível» e o render não corre |

`node --test --test-reporter=tap tests/opy/utac04271-residuos.mjs` → **5/5**.

### Mutação (6 mutantes, `u04271/probe/mutantes.mjs`; md5 do `preview.js` igual antes e depois: `9a9bb0b090b061140eb365dd8817298f`)

| mutante | pass | fail | teste que caiu |
|---|---|---|---|
| M1 apaga `function marketStatusLabel` | 4 | 1 | A-5 |
| M2 tira `, commentPhotos=new Map()` | 4 | 1 | A-6 |
| M3 volta a aninhar `readCommentPhoto` em `openCommentsSheet` | 4 | 1 | A-7 |
| M4 tira o bind do `openInboxPopover` | 4 | 1 | A-2 |
| M5 `refresh()` volta ao `try/catch` único | 4 | 1 | A-1 |
| M6 tira o `console.error` do erro de código (A-8) | 4 | 1 | A-1 |

(1.ª versão do teste A-1 não fazia `await` da promessa: o mutante morria por *unhandledRejection* e não pelo subteste. Corrigido: o teste é `async` e falha no subteste, como os outros — foi a mutação que o mostrou.)

## 3. Suíte completa (`node --test tests/opy/*.mjs`, local Windows, `< /dev/null`)

341 testes · **328 pass** · 4 fail · 8 todo (UTAC037 pré-existentes) · 1 skip — saída em `u04271/suite-local.tap`.
As 4 falhas são as mesmas de ambiente já medidas no 042.7 (EPERM no tmp / ffmpeg): `fotogravos`, `multistore-full-e2e`, `payments-v2`, `shipping-multistore`. `video-pipeline` e `uxfix` (as outras 2 do 042.7) passaram nesta corrida — são as intermitentes já registadas. **Nenhuma falha nova.** 5 testes a mais que o 042.7 (336 → 341) = os 5 deste UTAC.

## 4. Higiene

A suíte voltou a criar `data/payments.sqlite`, `data/shipping.sqlite` e `data/private-receipts/` na raiz; `git status` fica limpo e `git check-ignore -v data/payments.sqlite` → `.gitignore:27:/data/`. `iara/kit/data/config.json` continua NÃO ignorado.
