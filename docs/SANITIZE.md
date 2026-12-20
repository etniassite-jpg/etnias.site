# Sanitização de texto (entrada) — UTAC1.1

## Os dois contextos

`preview/server/sanitize.mjs` tem duas réguas, porque o mesmo texto chega a lugares diferentes:

| Chamada | Onde vale | Régua |
|---|---|---|
| `sanitizeText(v)` | **atributo/HTML** — é o que `sanitizeBody` aplica hoje em todo POST | tags saem, `<` colado a letra vira `< ` mesmo sem `>` de fecho (é o que impede `<img src=x` de abrir tag num innerHTML); entidades codificadas são decodificadas quando revelam marcação |
| `sanitizeText(v, 'text')` | **texto puro de pessoa** (renderizado com `textContent`) | segue o tokenizador do navegador: só é markup uma sequência com `<` + letra/`!`/`?` **e** `>` de fecho. `x<y`, `a < b`, `x<3`, `2 < 3 < 4`, `Tom & Jerry` e `JavaScript: a linguagem` passam **intactos** |

`data:` binário (base64) nunca é sanitizado — limpar bytes corrompe o anexo. Ver `isBinaryBlob` e `SKIP_KEYS`
(cada chave tem o motivo escrito ao lado; `media.name` e `media.caption` **não** estão lá: nome de arquivo vira alt
text e legenda é texto de pessoa).

## Ligar o contexto texto puro no hook (pendente de decisão)

`sanitizeBody(body)` continua a limpar tudo em modo atributo. O modo texto puro é **opt-in**:

```js
const TEXT_KEYS = new Set(['text', 'bio', 'name', 'title', 'description', 'synopsis', 'caption']);
sanitizeBody(body, 0, TEXT_KEYS);
```

Deliberadamente **não** foi ligado no `community.mjs` neste UTAC: `body.text` é usado por post, comentário **e** mensagem
direta (chat), e mudar a régua do hook inteiro toca a zona de colisão dos 4 MEGA-UTACs. A decisão de ligar é do operador,
com o merge (UTAC5) à vista.

## Migração dos dados históricos

```bash
# 1. backup do community.json (produção: Vercel Blob, opy-v2/community.json)
# 2. dry-run: mede, não escreve
node scripts/opy-sanitize-historico.mjs --input comunidade.json --output comunidade-sanitizada.json --report rel.txt
# 3. aplicar (só depois de ler o relatório)
node scripts/opy-sanitize-historico.mjs --input comunidade.json --output comunidade-sanitizada.json --apply
```

Campos tratados (texto puro): `posts[].text`, `posts[].comments[].text`, `dms[].text`, `accounts[].name`,
`accounts[].bio`. **Não** são tocados: usernames (validação própria em `usernameCheck`), mídia em base64 e URLs.

Rodar **manualmente antes do UTAC5, com backup prévio**. Em produção vive no blob `opy-v2/community.json`; o arquivo de
entrada nunca é sobrescrito pelo script (a saída é sempre um arquivo novo).
