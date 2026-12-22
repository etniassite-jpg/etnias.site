# UTAC 036.3 — SEG-1: baseline e inventário das dependências — 2026-12-21

## 1. Baseline reconferido (o que o envelope dava × o que se mediu)

| item | envelope | medido (21/12, 21:45 -03) |
|---|---|---|
| working dir | `C:\Users\Moltbot\etnias-site-review-v2\etnias.site` | **não existe como repo** (`fatal: not a git repository`). Usado o worktree `CODIGO/wt-utac039.2` (o worktree `CODIGO/etnias.site` da `main` local está vazio: dívida (c) do 039.2) |
| `main` | ponta atual | `e808da7f` (merge do #62, docs do 039.2) |
| produção | `aac70633` | `/api/health` = `{"ok":true,"commit":"aac70633"}` |
| vigia C.5 | ALINHADO | `VEREDITO=ALINHADO` (com `TMPDIR=C:/Users/Moltbot/AppData/Local/Temp`; ver SEG-5 do 039.2) |
| ruleset | 4 checks, 0 aprovações, bypass RamonBaretec | `id 29784472 "main-protection"`: `pull_request` 0 aprovações, `required_status_checks` = lint, build, unit(15368), gate-baseline(15368), `strict: true`, `deletion`, `non_fast_forward`; `current_user_can_bypass: always` |
| permissão da conta | RamonBaretec tem bypass, não é admin | `gh api repos/etniassite-jpg/etnias.site --jq .permissions` → `{"admin":false,"maintain":false,"pull":true,"push":true,"triage":true}` |
| `npm audit` (preview) | 5 (4 high, 1 critical) | **5 (4 high, 1 critical)**, `metadata.vulnerabilities = {high:4, critical:1, total:5}` |

Estado do ruleset guardado em `_logs/UTAC036.3_ruleset-antes.json`. O `GET` como RamonBaretec **não** traz
`bypass_actors` (só o dono vê); os `bypass_actors` do estado aplicado são os do 042.2.2:
`[{"actor_id":353929779,"actor_type":"User","bypass_mode":"always"}]`.

**Desvio declarado:** o working dir do envelope não existe; usei o worktree do 039.2, que é a mesma
`main` (`e808da7f`).

## 2. Inventário (Frente A) — `npm ls` em `preview/`

O `audit` do CI corre `npm audit --omit=dev --audit-level=high` **em `preview/`** (job `audit` do
`.github/workflows/testes.yml`), não na raiz: o repo não tem `package.json` na raiz.

```
preview@etnias-opy-homologacao
└─┬ @vercel/blob@2.8.2                       (direta)
  ├─┬ @vercel/oidc@3.8.10
  │ ├─┬ @vercel/cli-config@0.3.1
  │ │ └── zod@4.1.11                         (cli-config fixa zod "4.1.11", não é range)
  │ └─┬ @vercel/cli-exec@1.0.1
  │   └─┬ execa@5.1.1
  │     └── cross-spawn@7.0.6               (execa pede ^7.0.3)
  └── undici@6.29.1
```

| pacote | versão atual | direta/transitiva (quem puxa) | severidade | vulnerabilidade medida | versão corrigida |
|---|---|---|---|---|---|
| cross-spawn | 7.0.6 | transitiva (blob → oidc → cli-exec → execa → cross-spawn) | **critical** | 3 avisos: GHSA-ghv9-86vm-4v8m (injeção de comando no Windows ao lançar `.bat`/`.cmd`), GHSA-m6qr-m48x-3xhh (injeção de argumento no Windows via `\` antes de `"`), GHSA-w3gc-668g-rf8f (injeção de comando no Windows); faixa afetada 7.0.0–7.1.0 | **7.1.1** (o fix de `npm audit fix`) |
| zod | 4.1.11 | transitiva (blob → oidc → cli-config) | **high** | GHSA-mrhx-c7xc-m3w5 (memória excessiva ao validar coleções limitadas grandes), afeta `<4.6.6` | **4.6.6** (última 4.6.7) |
| @vercel/cli-config | 0.3.1 | transitiva (blob → oidc) | high (por cadeia) | via `zod` | — |
| @vercel/oidc | 3.8.10 | transitiva (blob) | high (por cadeia) | via `@vercel/cli-config` | — |
| @vercel/blob | 2.8.2 | **direta** | high (por cadeia) | `via: ["@vercel/oidc"]` — o `fixAvailable` do npm é `@vercel/blob@3.0.1` (major) | overrides nas de baixo |
| undici | 6.29.1 | transitiva (blob) | — | **não aparece no audit** | — |

**Correção ao enunciado do envelope (medido):** o envelope descrevia o achado do `@vercel/blob` como
"via `undici` (DoS por descompressão ilimitada)"; o `npm audit` mostra `@vercel/blob` `via @vercel/oidc`
e `undici@6.29.1` limpo. O `@vercel/blob` já está em 2.8.2 (≥ 2.0.1, que o envelope dava como corrigida).
A cadeia vulnerável é toda pelo `@vercel/oidc` que o blob 2.8.2 arrasta, e sai por `overrides` em `zod`
e `cross-spawn`; ir para `@vercel/blob@3.0.1` é major (e o 3.0.1 pede `@vercel/oidc@^6.0.4`).

**Quem importa o quê (corrigido pelo validador — ressalvas 1 e 2 do SEG-4):** `@vercel/blob` é importado
em **dois** sítios do repo: `preview/server/store.mjs:3` (`get`, `put`, `del`) e
`deploy/opy/backup/blob.mjs:3`. `zod` e `cross-spawn` **não** são importados diretamente por código do
projeto (`grep` em `preview/server/*.mjs` → 0), mas **são carregados no arranque**: a cadeia
`store.mjs` → `@vercel/blob/dist/…js` → `@vercel/oidc/dist/index.js` → `token-util.js` →
`@vercel/cli-exec/dist/exec.js` → `execa` → `cross-spawn` é estática (o validador seguiu-a). Logo o
7.1.1 tem de carregar (carrega: `import store.mjs` OK e `execa` executou um comando com ele).
E o `zod`: o `@vercel/cli-config/dist/index.js` traz o **zod 4.1.11 embutido** (não faz `require('zod')`),
por isso o `zod@4.6.7` instalado pelo override nunca é carregado — o override limpa o `npm audit` mas
**não remove** a cópia vulnerável.


## 3. Auditoria dos outros `package.json` do repo (fora do CI, informativo)

| pasta | vulnerabilidades (`--omit=dev`) | nota |
|---|---|---|
| `preview` | **5 (4 high, 1 critical)** | o que o job `audit` mede |
| `public_html/nodejs` | **43 (9 critical, 22 high, 7 moderate, 5 low)** | app legado (express 4, socket.io 2, sequelize 6, mysql2 2); o Dockerfile não o copia — só usa `public_html/` como origem de media. Pendência |
| `games/tupan` | 1 high | jogo estático; fora do CI |
| `tests/opy`, `scripts/gerar-entrar-bundle`, `apps/mobile` | 0 | limpos |

## 4. Critério da Frente A

Cumprido: tabela pacote × versão × direta/transitiva × severidade × aviso × versão corrigida.
