# UTAC 036.3 — SEG-2: atualização das dependências (Frente B) — 2026-12-21

## 1. O que mudou (2 ficheiros, `preview/`)

`preview/package.json` (+4 linhas):

```json
  "overrides": {
    "cross-spawn": "7.1.1",
    "zod": "4.6.7"
  }
```

`preview/package-lock.json` (12 linhas): só os dois nós mudam —

| pacote | antes | depois |
|---|---|---|
| cross-spawn | 7.0.6 | **7.1.1** |
| zod | 4.1.11 | **4.6.7** |

Nada mais na árvore: `@vercel/blob` fica em **2.8.2** (direta, não foi mexida) e `undici` em 6.29.1.
`@vercel/oidc@3.8.10`, `@vercel/cli-config@0.3.1`, `@vercel/cli-exec@1.0.1` e `execa@5.1.1` ficam nas
mesmas versões. O que muda para o `cross-spawn` é o que corre dentro deles (o `execa` passa a usar o
7.1.1). Para o `zod` **não**: o `@vercel/cli-config` traz um zod 4.1.11 embutido no próprio ficheiro e
não faz `require('zod')` — o `zod@4.6.7` instalado pelo override nunca é carregado (ressalva 2 do
validador). O override tira o pacote vulnerável da árvore e cala o `npm audit`; não remove a cópia
vulnerável de dentro do `cli-config`.

**Decisão (R18-2, recomendação seguida):** `overrides` para as transitivas, sem bump de major.
`zod` está **pinado em exato** (`"4.1.11"`) pelo `@vercel/cli-config@0.3.1`, por isso não há range a
satisfazer — o override é a única via sem trocar de major. A alternativa que o `npm audit fix --force`
propõe (`@vercel/blob@3.0.1`) **fecharia** o problema — o 3.0.1 pede `@vercel/oidc@^6.0.4`, fora das
faixas vulneráveis (oidc 3.6.0–4.0.5, cli-config ≤0.3.5), e é a via para remover o zod embutido de
verdade (ressalva 3 do validador) — mas é um major numa dependência **usada em produção**
(`preview/server/store.mjs`, `deploy/opy/backup/blob.mjs`). Fica para UTAC próprio: ver SEG-5 §5.

## 2. Resultado

```
$ cd preview && npm install --no-audit --no-fund
removed 1 package, and changed 2 packages in 7s

$ npm audit --omit=dev --audit-level=high
found 0 vulnerabilities
exit 0
```

`npm ls` depois:

```
etnias-opy-homologacao@ preview
└─┬ @vercel/blob@2.8.2
  ├─┬ @vercel/oidc@3.8.10
  │ ├─┬ @vercel/cli-config@0.3.1
  │ │ └── zod@4.6.7 overridden
  │ └─┬ @vercel/cli-exec@1.0.1
  │   └─┬ execa@5.1.1
  │     └── cross-spawn@7.1.1 overridden
  └── undici@6.29.1
```

O caminho do CI também foi corrido localmente: `npm ci --omit=dev --ignore-scripts` (o que o job
`unit` faz) reinstala a partir do lock novo e o `npm audit` continua **0 vulnerabilidades**.

## 3. Por que o risco é baixo (medido — e corrigido pelo validador)

- `zod` e `cross-spawn` **não são importados por código do projeto**: `grep` em `preview/server/*.mjs`
  por `from 'zod'` e `cross-spawn` → 0 ocorrências. O que é importado é `@vercel/blob`
  (`preview/server/store.mjs:3` e `deploy/opy/backup/blob.mjs:3`), e essa versão (2.8.2) não mudou.
- **Mas o `cross-spawn` é carregado no arranque** (cadeia estática `store.mjs` → blob → oidc →
  cli-exec → execa → cross-spawn), por isso um `cross-spawn` partido impediria a app de arrancar.
  Verificado pelo validador: `import` do `store.mjs` OK e `execa` executou um comando com o 7.1.1.
- O `zod@4.6.7` nunca é carregado (o `cli-config` usa a cópia embutida): risco de API nula desse lado.
- Os dois pacotes subiram dentro do mesmo major (`zod` 4.x, `cross-spawn` 7.x); `execa@5.1.1` pede
  `cross-spawn ^7.0.3`, que 7.1.1 satisfaz.
- `npm install` não reportou `EBADENGINE`/peer conflicts.

## 4. Critério da Frente B

Cumprido: `npm audit --omit=dev --audit-level=high` → **0 vulnerabilidades, exit 0**; `npm ls` mostra
7.1.1 e 4.6.7 (`overridden`).
