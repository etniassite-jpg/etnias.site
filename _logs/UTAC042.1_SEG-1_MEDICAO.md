# UTAC 042.1 — SEG-1 (MEDIÇÃO): bundle e code-splitting do `/entrar/`

Data: 2026-12-19, 16:35–17:40Z. Executor: Claude Code (Opus 5.5). Skill: UTAC (`skills/utac/SKILL.md`, segments/seg-1.md).
Spec: `_logs/UTAC042.1.spec.yml`. Parte do SEG-1 preparado em `_logs/UTAC042.1_SEG-1.md`, que **não** foi alterado.
**Nada do repo foi tocado.** Não houve commits nem deploy. As medições correram num clone LF fora do repo (`C:\Users\Moltbot\utac042\u0421\`).

**Veredito (§9): AJUSTAR.** Há 9 decisões R18 para o operador antes do SEG0. Uma delas (R18-7, deriva de produção)
condiciona a Frente E.

---

## -1.1 Estado do repo

| item | medido | baseline do enunciado | desvio |
|---|---|---|---|
| `HEAD` / `origin/main` | `4d4684ff` / `4d4684ff` | 4d4684ff | nenhum |
| `git status --short` | `?? _logs/UTAC042.3_SEG-1.md`, `?? _logs/UTAC042.3_SEG-4.md` | idem | nenhum (não commitar) |
| `origin/fix/dockerfile-docs-realtime` | avançou `39b57b9e..5761399f` (último commit 12:21Z, «fix(jogos): …turiawara…») | — | trilha concorrente ativa hoje |
| árvore de trabalho | `core.autocrlf=true`: `preview.js` 389 556 B e `preview.css` 529 829 B (CRLF) | blobs 385 521 / 524 363 | os bytes medem-se no clone LF `u0421/main-lf` (blobs iguais aos de `main`) |
| worktree `wt-prova` | `5de96fed`, limpo, 4 commits à frente de main; o remoto existe | — | ver HI-3 |

## -1.2 Caminhos nomeados

- Existem: `preview/preview.js`, `preview/preview.css`, `preview/page.php` (o template do `/entrar/` está nas linhas 15–22), `scripts/export-opy-preview.php`, `scripts/opy-preview-server.mjs`, `scripts/gate-baseline.sh`, `.github/workflows/{gate-baseline,deploy,vigia-producao}.yml`, `scripts/vigia-producao.sh`, `deploy/opy/{Dockerfile,publicar.sh}`, `C:/Users/Moltbot/utac042/tools/*.mjs`.
- **`_logs/DEBT.md` não existe** neste repo. A skill manda lê-lo; declara-se a ausência e não se cria.
- `preview/dist/` não existe na árvore (está no `.gitignore`). Foi construído no clone LF com `C:/tools/php/php.exe scripts/export-opy-preview.php` (PHP 8.2.36): «Exported 32 static preview pages».

## -1.3 Fontes: o que o `/entrar/` carrega e como

`preview/page.php:15` (ramo `entrar`) carrega 2 CSS que bloqueiam a renderização e 3 scripts:
- CSS: `opy.css`, `preview.css`;
- scripts: `theme.js` (síncrono, ~1,3 KB), `i18n.js` (defer) e `preview.js` (defer).

Pedidos que o browser faz por conta própria:
- logo `etnias-logo.png` (sem `?v=`);
- 3 woff2 (`font-display:swap`);
- `icon-192.png` e `apple-touch-icon.png`;
- `GET /api/community?view=auth_branding`.

O LCP é o `<h1>` (texto), com FCP = LCP. Portanto o LCP depende do CSS que bloqueia e do TTFB.

O `preview.js` é um único IIFE: 316 statements de topo, 4 035 linhas. Na rota `entrar` executa:
- `bindWelcome()` (`:3757`);
- `syncThemeButtons` (`:2106`);
- `offerInstall()` (`:3922`), com o `navigator.serviceWorker.register('/sw.js')`;
- o *press binding* (`:3923`);
- `labelBottomBar()` (`:3940`);
- `initOpeningVideo` (`:3941`): só mostra a splash com `?opening=1`, porque o `/entrar/` não está em `['home','feed','']`;
- `swapRecursosIcon` (`:4016`).

O resto da app (feed, realtime, polling) está atrás de `route!=='entrar'`.

O login sai da página com `location.replace(safeNext(next))`, uma navegação completa para `/`, cujo HTML carrega o `preview.js` normalmente.
Por isso **o "resto da app depois do login" não precisa de `import()` nenhum**: chega na navegação seguinte.

O servidor serve `entrar/index.html` também em `/` a visitantes sem sessão (`opy-preview-server.mjs:307-317`). O split beneficia as duas URLs.

O export em produção corre no `publicar.sh:26` com `docker run … php:8.2-cli php scripts/export-opy-preview.php`, **só PHP, sem Node**. A imagem `deploy/opy/Dockerfile` copia `preview/dist/public` já pronto.

## -1.4 Medições

### 1. ⚠️ Produção NÃO está em `main` (deriva)

| sonda (16:36Z) | medido | `main` (`4d4684ff`) |
|---|---|---|
| `/api/health` | `{"ok":true,"commit":null}` | esperado `{"commit":"f5109702"}` (deploy #14) |
| `preview.js` servido (`?v=7ff77c9395`) | **408 798 B**, 4 355 CR, sha256 `7ff77c93…` | blob 385 521 B, 0 CR, sha256 `2ec3837e…` |
| idem − CR | 404 443 B = **blob de `origin/fix/dockerfile-docs-realtime`** | — |
| `preview.css` servido | 539 691 B, 5 539 CR → 534 152 B = blob do branch | blob 524 363 B |
| CTA «Ver a abertura» / `vid.autoplay=true` no servido | **0 / 1** | 1 / 0 |
| vigia diária | run `50502584871` (15:05Z) **DIVERGENTE**; issue **#12** aberta | — |

**Leitura:**
- Entre o deploy #14 (~07:00Z) e as 15:05Z alguém publicou o branch concorrente por fora do pipeline, com CRLF e sem `--build-arg GIT_COMMIT`.
- O health a `null` e o `preview.js` do branch denunciam-no, como a vigia previa (V4 do 042.2.2).
- **O on-tap do 042.2 está regredido em produção agora:** o servido tem o autoplay e não tem o CTA.
- A hora exata não foi medida (sem SSH). O último commit do branch é das 12:21Z.

### 2. `/entrar/` em produção, código em deriva (3 voltas × 2 modos)
Ferramenta: `u0421/tools/measure-entrar.mjs` (= método do `measure-prod.mjs` do 042, com detalhe por ficheiro e cobertura). Dados: `u0421/out/prod-entrar-deriva-1.json`.

| modo | pedidos | bytes | TTFB | FCP = LCP |
|---|---|---|---|---|
| Slow 4G + CPU 4× | 13 | 310,7–325,2 KiB | 429–1 652 ms | **2 820 / 3 188 / 4 124 ms** (mín/mediana/máx) |
| sem throttle | 13 | 325,1 KiB | 555–636 ms | 1 116–1 272 ms |

Por ficheiro (volta 2, sem throttle, `encodedDataLength`, zstd do Caddy):

| ficheiro | B | | ficheiro | B |
|---|---|---|---|---|
| `/entrar/` | 6 229 | | `preview.js` (branch) | **126 547** |
| `opy.css` | 10 808 | | `preview.css` (branch) | **113 754** |
| `theme.js` | 733 | | `i18n.js` | 3 243 |
| `etnias-logo.png` (WebP) | 6 672 | | 3 × woff2 | 34 552 |
| `icon-192.png` | 14 776 | | `apple-touch-icon.png` | 13 597 |
| `auth_branding` | 2 002 | | **total** | **332 913 B = 325,1 KiB** |

Referência para o código de `main` em produção (medido antes da deriva):
- 042: 301,7–316,7 KiB, 13 pedidos, LCP 3 544 ms, TTFB 1 596 ms;
- 042.2 §D.3: 302/317 KiB, LCP 3 636 ms.

O "antes" oficial deste UTAC fica com estas duas fontes, declaradas. O de hoje mede o branch.

### 3. Local, `main` LF (`4d4684ff`), servidor Node atrás de um proxy zstd que imita o Caddy (`tools/zproxy.mjs`)
Os bytes zstd do proxy batem com o cálculo direto: `preview.css` 107 853 B.

| cobertura no carregamento (Chrome CDP, `out/local-main-entrar-cov.json`) | usado | total | % |
|---|---|---|---|
| `preview.js` (bytes executados, ranges de bloco) | 29 988 | 383 478 car. | **7,8%** |
| `preview.css` (regras usadas) | 19 530 | ~524 000 | **3,7%** |
| `opy.css` | 1 478 | 48 047 | 3,1% |

A cobertura subestima o que é preciso: os handlers de registo, 2FA e recuperação e o tema escuro só correm na interação.
Por isso a medida usada é **estática**:
- `tools/deps.mjs` (acorn) calcula o fecho de referências entre declarações de topo do IIFE;
- `tools/subset.mjs` (postcss) mantém as regras cujos seletores só usam classes/ids presentes no HTML do `/entrar/` ou em strings do JS do fecho, do `i18n.js` ou do `theme.js`.
  - Ignora o conteúdo de `:not/:is/:where/:has`; a 1.ª versão sem isto falhou no diff de estilo, ver §5.
  - Mantém a ordem da cascata `opy.css` → `preview.css`.

### 4. Mapa de bytes: login × resto

| ficheiro | hoje (zstd) | o login precisa (raw → zstd) | resto (adiável) |
|---|---|---|---|
| `preview.js` | 116 674 (`main`) | **fecho: 28 statements, 31 279 B (8,1%) → 11 056** | ~105,6 KB zstd |
| `preview.css` | 107 853 (`main`) | **subconjunto: 64 696 B (12,3%) → 19 582** | ~88,3 KB zstd |
| `opy.css` | 10 645 | subconjunto: 9 148 B → 3 287 | ~7,4 KB |
| HTML, `theme.js`, `i18n.js`, logo, fontes, ícones, `auth_branding` | 82 KB (produção) | 100% | — |

Fecho do JS (`out/fecho-entrar.json`), em bytes:

| statement | B |
|---|---|
| `bindWelcome` | 10 477 |
| `offerInstall` | 7 699 |
| `initOpeningVideo` | 3 960 |
| `applyAuthBranding` | 2 556 |
| `apiRaw` | 926 |
| *press binding* | 804 |
| `syncThemeButtons` | 796 |
| `postWithProgress` | 681 |
| `api` | 442 |
| `toast` | 331 |
| `hexLuminance` | 287 |
| `openingVariantFor` | 282 |
| `labelBottomBar` | 270 |
| `button` | 253 |
| `showError` | 216 |
| `syncOpeningVariant` | 210 |
| `applyTheme` | 205 |
| `safeNext` | 170 |
| `make` | 147 |
| `showWelcomeError` | 129 |
| mais 8 menores | — |

O `initOpeningVideo` entra para manter o `?opening=1` no `/entrar/`, com o CTA e sem autoplay.

### 5. PoC (fora do repo, `u0421/poc-root`): o bundle estimado funciona?
O `/entrar/` do `dist` foi trocado por:
- `entrar-poc.css`: o subconjunto do `opy.css` seguido do subconjunto do `preview.css`, 73 844 B → zstd 22 143;
- `entrar-poc.js`: o fecho mais a chamada `bindWelcome()` antes de `offerInstall()`, 31 279 B → zstd 11 056.

Servidor de `main-lf` com raiz estática própria (`tools/start-poc.mjs`).

**Iterações (BOULDER LOOP):**
1. CSS na ordem errada: a cascata invertida pôs os botões a terracota.
2. Sem a chamada `bindWelcome()`: as abas mortas, sem erro na consola.
3. Filtro de seletor estrito (`:not(.x)` descartado) mais as classes do `i18n.js` em falta: 33 elementos com estilo diferente.
4. **Corrigido.**

| verificação (`tools/func-check.mjs`, `tools/style-diff.mjs`) | `main` | PoC |
|---|---|---|
| abas Entrar/Criar conta, tema escuro, recuperação visíveis | ✓ | ✓ |
| registo de conta sintética → `/` ; logout → login → `/` com `window.OpyShared` (o `preview.js` carregou no feed) | ✓ / ✓ | ✓ / ✓ |
| senha errada → «Usuário ou senha não conferem.» | ✓ | ✓ |
| `/entrar/?opening=1` → splash, CTA «Ver a abertura», **0 `<video>`** | ✓ | ✓ |
| erros de consola | 1× 401 (`/api/community`, de quem ainda não entrou) | o mesmo 401 |
| `getComputedStyle` de todos os elementos, estados login/registo/recuperação | — | **0 elementos diferentes** nos 3 |
| diff de píxeis (limiar 16) login / registo / registo escuro / recuperação / abertura | — | 4 / 4 / 0 / 0 / 0 px (antialiasing) |

**A/B intercalado** (main, PoC, main, PoC…; 5 voltas; Slow 4G + CPU 4×; proxy zstd; `out/ab-{main,poc}-{1..5}.json`):

| braço | LCP mediana [mín–máx] | bytes | pedidos | TBT mediana |
|---|---|---|---|---|
| `main` | 2 236 ms [2 108–2 688] | 303,8 KiB | 14 | 244 ms |
| PoC | **1 200 ms** [1 136–1 376] | 105,7–120,8 KiB* | 12–13 | 203 ms |

\* A diferença é o `icon-192.png` (15,5 KB) entrar ou não na janela.

A queda é de −1 036 ms (−46%) e −65% de bytes.
O local tem TTFB de ~154 ms (emulado). Produção tem TTFB de 429–1 652 ms.

### 6. Estimativa para produção depois do split (fonte: §2 + §5)

332 913 − `preview.js` 126 547 − `preview.css` 113 754 − `opy.css` 10 808 + `entrar.css` (22 143 + ~150 de cabeçalhos) + `entrar.js` (11 056 + ~150)
= **115 303 B ≈ 112,6 KiB, 12 pedidos**, contra 325 KiB e 13 pedidos. **≤ 120 KiB com ~7 KiB de folga.**

- **LCP < 2 500 ms:** provável na mediana. Produção 3 188 ms − ~1 000 ms dá ~2,2 s.
  - **Não está garantido** na cauda: o TTFB de produção variou de 429 a 1 652 ms nesta medição.
  - O TTFB está fora do escopo deste UTAC: banco, servidor, rede (P-rede do 042.2.2).
- O feed e as outras rotas **não mudam por construção** no desenho (a1): o `preview.js` e o `preview.css` ficam intactos.
- Alavancas medidas para mais folga (fase 2 ou R18-4):
  - os 2 ícones PNG pedidos pelo browser somam **28,4 KB** (não têm irmão `.webp`; o `export` só copia `icons/*.png.webp`);
  - as 3 fontes somam 34,6 KB.

## -1.5 Disco
`df -h /c`: **45 GB livres** (> 5 GB).

---

## 7. Achados laterais (não resolvidos pelo executor)

- **V-1 `?v=` com sufixo colado:** a regex do export (`export-opy-preview.php:116`, `\?v=[0-9.]+`) troca só a parte numérica.
  - Resultado: `preview.css?v=16a8416c3ev3` no `/entrar/` e `?v=16a8416c3ev7` no `/`. É **o mesmo ficheiro com 2 URLs**.
  - O mesmo para o `preview.js` (`…v1` contra `…v10`).
  - Hoje, quem faz login baixa os ~225 KB outra vez ao chegar ao feed.
  - Com o split, isto deixa de afetar o `/entrar/`, mas continua latente. Ver R18-3.
- **V-2 assets referenciados de dentro do JS:** usam `?v=` manual, por exemplo `cocar-verificado.png?v=20261216v1` e os mp4 `?v=20261201a`.
  - São servidos com `immutable, max-age=31536000`. Se o ficheiro mudar sem o número mudar, o cache fica preso 1 ano.
  - O export não os reescreve. Fica como pendência, fora do 042.1.
- **V-3 a vigia depende do `/entrar/`:** `scripts/vigia-producao.sh:27-29` procura o `/assets/preview.js?v=` no HTML do `/entrar/`.
  - Depois do split, daria **DIVERGENTE todos os dias** («a página /entrar/ não referencia /assets/preview.js»).
  - O ficheiro não está na lista de autorizações. Ver R18-8.
- **HI-1:** não há `_logs/DEBT.md` (o registo único de dívida que a skill pressupõe).
- **HI-2:** `tests/node_modules` é uma **ligação simbólica versionada** (`git ls-files -s` → `120000`) para `../preview/node_modules`.
  - Existe em todo o checkout ou worktree deste repo.
  - Se o `preview/node_modules` real existir, um `git worktree remove` pode segui-la (lição da memória «worktree remove segue junction»).
- **HI-3:** o HANDOFF do 042.2.2 diz que o `wt-prova` está «sem junctions». **Tem 1**: `tests\node_modules` → `..\preview\node_modules`.
  - Está pendurada, porque o `wt-prova` não tem `preview/node_modules`.
  - Remover a ligação antes do `git worktree remove`.

## 8. Opções de desenho (R18-1)

| | desenho | esforço | risco | impacto estimado |
|---|---|---|---|---|
| **(a1)** | **Bundle de entrada gerado por script e versionado.** O `scripts/build-entrar.mjs` (Node + acorn + postcss, só de desenvolvimento) extrai do `preview.js`, `preview.css` e `opy.css` o fecho e o subconjunto de §4, como no PoC, e grava `preview/entrar.js` e `preview/entrar.css` no repo. O cabeçalho de cada bundle leva o sha256 das fontes. O export (PHP) só copia; o `page.php` (`entrar`) passa a referenciá-los. O `gate-baseline` (bash) confere tamanho, CTA/autoplay e **sincronização** (sha das fontes = blobs do commit), por isso um `preview.js` mudado sem regenerar falha o CI | ~0,5–1 d | baixo nas outras rotas (`preview.js`/`.css` intocados); médio no `/entrar/` (extração heurística, mitigada pelos testes da §5 versionados) | ~112,6 KiB, 12 pedidos; LCP local −46% |
| (a2) | Bundle escrito à mão (copiado uma vez) | ~0,5 d | **deriva:** duas cópias do código de login, e um fix no `preview.js` não chega ao `entrar.js`. O gate não consegue provar equivalência | o mesmo de (a1) no dia 1 |
| (a3) | Mover, não copiar: o código de login sai do `preview.js` para `entrar.js`, e os helpers partilhados vão para `base.js`, carregado por todas as páginas | 1–2 d | médio-alto: mexe no `preview.js` (escopo do IIFE, estado partilhado `state`/`openingPending`) e nos `<script>` das 32 páginas; tem de se re-medir o feed; o gate muda de ficheiro | ~110 KiB |
| (b) | ES modules nativos + `import()` | 2–4 d | alto: refatorar um IIFE de 4 000 linhas com estado mutável partilhado | semelhante |
| (c) | Vite/esbuild | 3–5 d | alto: exige (b) primeiro, e o bundler não remove CSS por rota (seria preciso um PurgeCSS); entra Node no export de produção, que hoje é só PHP | semelhante |

**Recomendação do executor:** (a1). Cumpre ≤ 120 KiB com folga, sem tocar no `preview.js`/`.css`, portanto sem risco para o feed, o on-tap, o WebP ou o `gate-baseline` atual. Não mexe no `publicar.sh`/Dockerfile, e a deriva entre fonte e bundle fica presa no CI.

**Custo a aceitar:** quem mudar o `preview.js`/`.css` em `main` tem de correr `node scripts/build-entrar.mjs`; se não correr, o gate falha com a instrução.

## 9. ⚠️ Conflitos entre o enunciado e o medido (AU3, não resolvidos pelo executor) e decisões R18

1. **R18-1, desenho:** (a1) / (a2) / (a3) / (b) / (c)? *Recomendação: (a1).*
2. **R18-2, PR ou commit direto:** *Recomendação: PR.* O split muda o próprio `gate-baseline` e o `page.php`; com PR, lint, build, unit e gate-baseline correm antes do merge (o ruleset já os exige). Merge como RamonBaretec; depois `workflow_dispatch` do deploy.
3. **R18-3, versionamento:** incluir o fix de 1 linha da regex do `?v=` (V-1: `[0-9A-Za-z.]+`, o hash substitui a versão inteira)?
   - *Recomendação: sim*, é barato.
   - Efeito colateral: todas as URLs de JS/CSS mudam uma vez, um único *cache miss* geral no deploy.
   - O V-2 (assets dentro do JS) fica como pendência.
4. **R18-4, alvos:** ≤ 120 KiB e LCP < 2 500 ms agora; a página dedicada (≤ 50 KiB) na fase 2? *Recomendação: sim.*
   - **Ressalva medida:** o LCP < 2 500 ms depende do TTFB de produção, que variou de 429 a 1 652 ms. O fecho declara a mediana e o pior caso, e não chama verde ao que for só a mediana.
   - Opcional para mais folga: irmãos `.webp` de `icon-192.png` e `apple-touch-icon.png` (−~20 KB; adiciona ficheiros, não apaga). Entra aqui ou na fase 2?
5. **R18-5, limpeza:** apagar o branch `utac042.2.2/prova-imagem` (local e remoto) e o worktree `wt-prova`?
   - *Recomendação: sim, já.* Primeiro remover a ligação `tests\node_modules` (HI-3), depois `git worktree remove`, `git branch -D` e `git push origin --delete`. O remoto apagado não volta.
6. **R18-6, o gate verifica o bundle de entrada?** *Recomendação: sim.* Novos checks:
   - `preview/entrar.js` ≤ 40 000 B (blob; mede 31 279) e `preview/entrar.css` ≤ 85 000 B (mede 73 844);
   - CTA ≥ 1 e `vid.autoplay=true` = 0 também no `entrar.js`;
   - o ramo `entrar` do `page.php` **não** referencia `preview.js`/`preview.css`;
   - sincronização sha256 fonte↔bundle.
   - Os 6 limites atuais ficam iguais.
   - O gate só vê blobs, não zstd. O alvo em KiB comprimidos prova-se na Frente D, em produção.
7. **R18-7, deriva de produção (bloqueia a Frente E):** a produção serve `fix/dockerfile-docs-realtime` (§1), com o on-tap regredido e a issue #12 aberta.
   - Publicar `main` neste UTAC **retira de produção o que esse branch publicou** (jogos turiawara, etc.).
   - Quem fala com o Karuan, e quando? O deploy da Frente E espera por essa conversa, ou publica `main` assim que o split estiver pronto?
   - Repor o on-tap já, antes do split, seria um deploy de `main` fora do 042.1; não está autorizado.
8. **R18-8, vigia:** autorizar a edição de `scripts/vigia-producao.sh` (V-3), que não está na lista de autorizações?
   - Proposta: a vigia passa a comparar o bundle de entrada referenciado pelo `/entrar/` com o blob, **e** o `/assets/preview.js` (pedido direto) com o blob.
   - Sem isto, a vigia dá falso DIVERGENTE todos os dias depois do deploy.
9. **R18-9, dependências do gerador (só se (a1)):** acorn 8.16.0 + postcss 8.5.12, fixados, num `package.json` + lock próprios do script (por exemplo `scripts/build-entrar/`).
   - Não entram no `preview/package.json` nem na imagem Docker. O CI não as instala: o gate é bash.
   - Aprovar esta instalação? É análoga ao «instalar Vite/esbuild se R18 aprovar».

## 10. Ferramentas e dados (fora do repo)

- `C:\Users\Moltbot\utac042\u0421\tools\`:
  - `measure-entrar.mjs` (Chrome, Slow 4G, bytes por ficheiro, cobertura);
  - `deps.mjs` (fecho estático);
  - `subset.mjs` (JS e CSS estimados);
  - `zproxy.mjs` (zstd tipo Caddy);
  - `start.mjs` / `start-poc.mjs`;
  - `func-check.mjs`, `style-diff.mjs`.
- `…\u0421\out\`: JSON das medições, capturas `shots-{main,poc}/`, `entrar-estimado.{js,-preview.css,-opy.css}`, `fecho-entrar.json`, `subset-final.json`.
- Clone LF: `…\u0421\main-lf` (`4d4684ff`). PoC: `…\u0421\poc-root`. Dados sintéticos: `…\u0421\data-81{31,32}` (contas `poc*@example.invalid`, só local).
