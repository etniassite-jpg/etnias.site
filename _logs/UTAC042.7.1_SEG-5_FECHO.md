# UTAC 042.7.1 — SEG-5: fecho

**Estado: FECHADO** (com a ressalva de browser em produção — ver §4).

## 1. Entrega

- **PR #29** squash-merged em `1de30fac` (`origin/main`), sem `[skip actions]`, sem `--admin`.
  - Commit 1 `cf76f603`: fix de A-5/A-6/A-7/A-2/A-1 + `/data/` no `.gitignore` + bundle `/entrar/` + teste (5) + logs SEG-1/SEG-2/spec.
  - Commit 2 `6af16e9b`: patch do validador (V-1/V-2/V-3) + V-4 no teste A-7 + SEG-3 + SEG-4.
- **CI do PR**: em `cf76f603` → lint ✅ build ✅ gate-baseline ✅ unit ✅ (341 testes: 326 pass, 0 fail, 7 skip, 8 todo); em `6af16e9b` → idem (runs 50609790635 / 50609790656). `audit` ❌ em ambos, pré-existente (036.3), fora dos obrigatórios.
- **Validador adversarial (1 ronda, Claude Code Opus, worktree próprio `wt-utac042.7.1-val`):** **APROVADO COM RESSALVAS** — nenhum defeito no código dos 5 fixes; 3 mutantes dele sobreviveram (todos buracos do TESTE: V-1 escopo do A-5, V-2 bind dentro do `render()`, V-3 401 do `refresh()`). Patch dele aplicado + V-4 (índice `profundidade[n-1]` também no A-7):
  - teste 5/5; V-M7 → cai A-1, V-M8 → cai A-5, V-M9 → cai A-2 (remedido pelo construtor, `u04271/probe/mutantes2.mjs`);
  - os 6 mutantes do construtor continuam mortos (`mutantes.mjs` → `mut1.json`, md5 do `preview.js` reposto igual).
  - Nota de procedimento do validador: o valor do cookie da sessão sintética local apareceu uma vez na saída de uma ferramenta dele; não ficou em ficheiro nem no relatório. Sessão sintética, descartável (servidor local parado no fecho).

## 2. Deploy (R18-2 / R18-2b)

| passo | valor |
|---|---|
| run do `deploy.yml` | 50610031905 (headSha `1de30fac`) |
| job `ci` (lint + gate-baseline + build + unit) | success, 1 m 16 s |
| aprovação do environment `production` (id 31108779405) via API | 09:54:50Z (R18-2b), comentário «UTAC042.7.1 R18-2: deploy aprovado (defaults R18)» |
| `deploy-production` | success, 1 m 4 s |
| `GET https://etnias.site/api/health` | `{"ok":true,"commit":"1de30fac"}` = SHA do merge ✅ |
| `/assets/preview.js` servido | HTTP 200 · 394 811 B · sha256[:16] **`bd26b2cd7dea9535`** = blob `1de30fac:preview/preview.js` (idêntico byte a byte) |
| marcadores no JS servido | `function marketStatusLabel(x)` 1× · `commentPhotos=new Map()` 1× · `inboxLink.addEventListener` 1× · `Falha ao desenhar a tela` 1× · `async function readCommentPhoto` na linha 194 **antes** de `function openCommentsSheet` na 225 |
| `/entrar/` servido | `entrar.js?v=b20f7ac432` (32 648 B, cabeçalho `preview/preview.js=bd26b2cd7dea9535`) e `entrar.css?v=0bbe28c30d` — o hash do cabeçalho é o sha256[:16] LF do `preview.js` de produção |
| `sw.js` de produção | `VERSION = 'v62'` (inalterado; não há instalação nova do SW) |
| diff `64dd4cad..1de30fac` | 10 ficheiros: `preview/preview.js` (+53/−34), `preview/entrar.js` e `.css` (só o cabeçalho), `.gitignore` (+3), `tests/opy/utac04271-residuos.mjs` (+194), 5 `_logs/` — **só fixes + teste + higiene + logs** |

## 3. Provas do construtor (antes × depois, servidor local :8131 com dados sintéticos)

Ver SEG-3: `/mercado/?id=c80f4cac-…` (anúncio de membro) dava «Não foi possível abrir · marketStatusLabel is not defined» e passou a abrir com «Ativo até 19 de jan. de 2027»; o link «Mensagens» (1264 px) ganhou `data-inbox="1"` e clicar abre `#opy-inbox` sem navegar; `refresh()` com `render()` a lançar mostra «Falha ao desenhar a tela · recarregue a página» + `console.error`; `data/*.sqlite` criados pela suíte ficam ignorados (`.gitignore:27:/data/`, `iara/kit/data/` continua versionado).

## 4. Não medido (declarado)

- **Produção com sessão**: não repeti em produção o `/mercado/?id=…` nem o painel de inbox (não há sessão de produção; criar conta seria escrever em produção). A prova indirecta é o JS servido ser byte a byte igual ao que, em local, deu 10/10 rotas sem erro e abriu o anúncio; fica para o operador confirmar no ecrã.
- **Browser do validador**: ele não correu browser (Playwright disponível mas o script não chegou a ser escrito); declarou «não medido». O construtor mediu em browser local (SEG-3).
- **Suíte na base `64dd4cad`**: não re-corrida pelo validador; as 4 falhas locais são `EPERM rmSync` no `%TEMP%` e o commit não toca no servidor (`git diff` vazio em `preview/server`, `scripts`, `tests/opy/helpers-server.mjs`).
- **V-5/V-6/V-7** (informativo/baixa): registados no SEG-4, não corrigidos aqui.

## 5. Higiene no fecho

- Servidor local `:8131` parado (sessão de terminal `proc_d78be40cb5be`).
- Worktree do validador `wt-utac042.7.1-val` removido **depois** de retirar as junctions (preview/node_modules e scripts/gerar-entrar-bundle/node_modules).
- `data/` (bancos da suíte) apagado do worktree do construtor; `preview/dist` foi deixado (ignorado).
- Mantém-se o `wt-utac042.7.1` (branch `utac042.7.1/residuos`, já mergeado) e o `wt-utac042.6` **não foi tocado**.
- Provas: `C:\Users\Moltbot\utac042\u04271\` (probe/, suite-local.tap, mut1.json, mut2.json, prod-preview.js, prod-entrar.js, prod-sw.js, appr.json) e `C:\Users\Moltbot\utac042\u04271v\` (SEG-4, tools/, suite.txt, suite2.txt, patch-teste-V1-V3.diff, utac04271-residuos.corrigido.mjs, md5-inicial/final).
- Fica para o operador: pedir ao validador (ou a outro) a 2.ª ronda se quiser; e a limpeza das tentativas falhadas deste UTAC (`u04271/probe/repro.mjs` queixa-se de A-5/A-6 com o código já corrigido — é uma sonda do ANTES, não um teste).

## 6. Para o UTAC seguinte

- A-4 (CI sem smoke de browser com sessão) continua em 036.2.
- 042.6.1 (RUM): `utac042.6/rum` faz rebase sobre `1de30fac` e re-mede a Fase 0 nas 4 rotas com sessão (A-3 do 042.6).
- V-5: `commentPhotos` é um `Map` que nunca é escrito (resíduo do merge); limpar ou ligar ao fluxo de foto do form inline, com a folha de comentários medida em browser.
- V-7: `openInboxPopover` faz `preventDefault` em Ctrl/Cmd+clique (≥1024 px) — igual ao `c98afa09`.
