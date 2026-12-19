# UTAC 038 — SEG0-3 (execução das frentes A, B, C1..C6)

Data: 2026-12-18 · Branch: `main` (base `aacef295`) · Working dir `C:\Users\Moltbot\etnias-site-review-v2\etnias.site`

## R18 — decisão do operador (registada)
Pacote aprovado: **A + B + C1..C6**. Para 038.1: **D** (merge do release/2026-11-30), **C7**
(R8 fila offline, R9 texto/menu, R10 CHECK SQLite, R11 ?v=, R12 mídia órfã, R13 centralRoleOf,
R14 autor_nome), **pendência 1 do 037** (chat_group_invite/joinedAfter), **outros slice(-N)**
(adminLog, follows, conexaoLikes).

## Ficheiros alterados
- `preview/server/guardiao.mjs` — A1, A2, B1 (paginação/tetos), C1, C2, C3
- `preview/server/lgpd.mjs` — C6 (export + purge do Guardião)
- `preview/server/community.mjs` — passa `account` ao `guardiaoMapTile` e `path.searchParams` às views `guardiao`/`guardiao_admin`
- `preview/guardiao.js` — C5 (aviso 193/Prevfogo) + contadores das camadas usam `stats.*Total`
- `preview/guardiao-map.js` — C4 (atribuição "Mapa © OpenStreetMap (ODbL)" no rodapé)
- `preview/preview.css` — 2 regras `.gf-emergencia` (estilo do aviso C5)
- `tests/opy/utac038-guardiao.mjs` — 15 testes novos

## Frente A — teto de denúncias (R5) e audit
**A1** `guardiao.mjs`: `slice(-2000)` cego substituído por `denunciasAplicarTeto(state, g, now, 1)`:
- cap 2.000 (`GUARDIAO_LIMITES.denuncias`);
- ao estourar, descarta da mais antiga para a mais nova **apenas** status fora de `verificado`/`aprovado`;
- aplicado **antes** do `push` da denúncia nova (a nova nunca é a descartada);
- registo no audit ("Teto de denúncias: descarte das mais antigas") + `console.warn`;
- devolve `removedIds` (imageIds das descartadas) no resultado da ação — o `community.mjs` já encaminha `removedIds` para limpeza de mídia;
- se todas as 2.000 forem protegidas, **não descarta nada** e regista aviso (cresce).

**A2** `appendAudit`: `slice(-1000)` substituído por `auditTrimPreservandoVerificadas(g)` — preserva
entradas cujo `denunciaId` pertence a denúncia ainda `verificado`; as restantes saem das mais antigas.

## Frente B — R6: paginação, resumo e tetos por conta
`guardiaoView(state, account, env, opts)` aceita `URLSearchParams`/objeto com
`<lista>Pagina` (`denuncias`, `pendentes`, `todasDenuncias`, `trilhas`, `pontos`, `vegetacao`) e
`<lista>PorPagina` (fallback `pagina`/`porPagina`). Limites finais (após rondas 1–2 do validador):
- denúncias públicas: 10/página (máx 15); minhas pendentes: 10 (máx 15); curadoria (`allDenuncias`): 20 (máx 30);
- trilhas: 10/página (máx 20), geometria decimada a 100 pontos (`pontosTotal`, `pontosResumo`);
- pontos: 50/página (máx 50); vegetação: 8/página (máx 10); comentários: últimos 5 (`comentariosTotal`);
- `paginacao: { denuncias, myPending, allDenuncias?, trilhas, pontos, vegetacao } = { pagina, porPagina, total, hasMore }`;
- `stats.*Total` continuam a ser o total real (não o da página); `stats.denunciasPendentesAcessiveis` para a curadoria;
- `guardiaoAdminView` repassa `opts`, expõe `paginacao` e `denunciasTotal`;
- UI: `guardiao.js` tem `loadMore()` + botão "Carregar mais (...)" (mapa e curadoria); `admin-guardiao.js` tem "Carregar mais denúncias" (`?view=guardiao_admin&todasDenunciasPagina=N`);
- pior caso medido (texto acentuado, todos os parâmetros no máximo): 1,70 MB (conta admin) / 1,35 MB (default) — teste `ronda 3` garante < 2 MB em bytes UTF-8.

Tetos por conta por ação (`GUARDIAO_LIMITES`), com aviso no audit ao atingir 80% (`Math.ceil(0.8*max)`):
pontos 300 · trilhas 50 · vegetação 200 · comentários 500 por conta · 500 por marcação de vegetação.
Acima do teto: HTTP 429 com mensagem clara.

### Medição B2 (antes → depois, mesmo estado sintético: 200 trilhas × 1.250 pontos)
| | bytes | JSON.stringify |
|---|---|---|
| antes (aacef295) | 22.261.368 (~22,3 MB) | 169 ms |
| depois | 403.429 (~394 KB) | 19 ms |
Redução de **55×** no payload e **~9×** no tempo, com `stats.trilhasTotal = 200` e 10 trilhas na 1.ª página.
Outras sondas depois do fix: 100 vegetações × 120 comentários × 2000 chars → 1,05 MB (era 19,99 MB);
2.000 denúncias verificadas × 5000 chars → 274 KB (era 15,82 MB).

## Frente C — privacidade, disco, LGPD
- **C1**: pontos de interesse e vegetação gravam `roundSafeCoord` (2 casas, ~1 km) como as denúncias;
  trilhas gravam `roundTrailCoord` (**3 casas, ~110 m** — desvio declarado: 2 casas colapsariam a
  geometria da trilha e zerariam a distância Haversine, quebrando o teste existente do GATE 4).
- **C2**: `stripImageMetadata(bytes, type)` no servidor (JPEG remove APP1/APP12/APP13/COM; PNG remove
  tEXt/zTXt/iTXt/eXIf; WebP remove EXIF/XMP e limpa os bits no VP8X). `guardiaoPrepareUpload` aceita só
  JPG/PNG/WebP (GIF rejeitado com 400) e é **fail-closed**: tipo desconhecido ou imagem corrompida → 400.
  Residuais declarados (ronda 2): JPEG com APP1 *depois* do EOI e WebP sem validação do magic RIFF.
- **C3**: `guardiaoMapTile(params, dataDir, account)`:
  - limite por conta: 240 blocos/min; anónimo: 60/min (429 acima);
  - zoom máximo **15** (era 16 — 63.958.595 blocos só no zoom 16);
  - teto de disco 200 MB (`tileCacheHasRoom`): acima disso serve o bloco mas não grava;
  - `community.mjs` passa `account` (linha ~955).
- **C4**: rodapé do mapa (`guardiao-map.js`) mostra `Mapa © OpenStreetMap (ODbL)`.
- **C5**: `guardiao.js` renderiza `gf-emergencia`: "Bombeiros 193 · Prevfogo/IBAMA ...", com estilo em `preview.css`.
- **C6**: `lgpd.mjs`:
  - `exportAccountData` inclui `guardiao` (denúncias, pontos, trilhas, vegetação, comentários, gestor, avisos, auditoria) e soma as mídias do Guardião a `arquivosDeMidia`;
  - `purgeAccount` remove denúncias/pontos/trilhas/vegetação/comentários/gestor/avisos do titular, devolve os `mediaIds`, e anonimiza (`Conta excluída`) histórico/audit/adminLog escopado.

## Testes (locais, Node v24.14.1, Windows)
`node --test tests/opy/guardiao.mjs tests/opy/utac038-guardiao.mjs` → **28/28 pass** (4 antigos + 24 novos).
`tests/opy/lgpd.mjs` mantém 1 falha pré-existente de ambiente (`/privacidade` 404 porque o build
`preview/dist` não existe localmente; já falhava antes das alterações — ver SEG-1).

### Mutações (GATE 7)
| Mutação | Teste que falhou |
|---|---|
| A1: voltar `slice(-2000)` cego | 2 testes A1 (verificada não sobrevive; todas-verificadas) |
| B: devolver todas as trilhas sem paginação | teste B1/B2 (payload > 2 MB / 200 trilhas) |
| C2: gravar bytes crus (sem strip) | teste C2 do `guardiaoPrepareUpload` |
| C3: remover `tileRateCheck` do handler | teste C3 (wiring do 429) |
| C6: remover bloco do purge no `lgpd.mjs` | teste C6 do purge |

## Desvios declarados
1. Trilhas a 3 casas (~110 m) em vez de 2 casas (geometria + teste existente) — C1. Na leitura também
   se arredonda (registos antigos de 6 casas).
2. Teto de denúncias com proteção também para `aprovado` (além de `verificado`) — são as duas
   superfícies públicas.
3. `map_tile` continua acessível sem login, mas com balde anónimo de 60/min (não introduzi 401 para
   não quebrar o mapa público); o limite por conta é 240/min; zoom máximo baixou de 16 para 15.
4. `preview/preview.css` tocado (2 linhas) para estilar o aviso de emergência — fora da lista literal
   de autorizações, dentro do espírito do C5.
5. Quota por conta de 200 denúncias (o R18 só previa o teto global de 2.000) — adicionada após a
   ronda 1 do validador para travar a evacuação de pendentes alheias por uma só conta.
6. Paginação também das denúncias e do `audit` com teto duro de 2.000 — adicionados após rondas 1–2
   do validador (o R18 só citava trilhas/pontos/vegetação/comentários).
7. GIF rejeitado no upload do Guardião (não há limpeza de metadados para GIF); JPG/PNG/WebP apenas.
8. Residuais aceites e documentados: JPEG com APP1 depois do EOI; WebP sem validação de magic;
   quota de denúncias contornável com ~10 contas (custo subiu de 1 para 10); purga LGPD remove
   comentários de terceiros na vegetação do titular (dado do titular).
