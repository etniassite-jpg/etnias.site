# UTAC 038 — SEG4 (validador adversarial)

Regra: validador é agente SEPARADO, contexto próprio, read-only, instruído a REFUTAR.

## Ronda 1 — VEREDICTO: REFUTADO (4 bloqueadores, 5 não-bloqueadores)

Base OK: 19/19 testes (4 antigos + 15 novos), `node --check` OK, escopo sagrado respeitado.

### Bloqueadores encontrados
1. **[B1] Volume de vegetação/comentários: 19,99 MB medidos** (100 veg × 120 comentários × 2000 chars; limites eram por contagem: 100 veg/pág × 100 comentários).
2. **[B1] Denúncias não eram paginadas** em lado nenhum (view e todas as respostas de POST devolviam até 2.000 denúncias; 15,82 MB medido), e `guardiao_denuncia_create` não tinha quota por conta.
3. **[B1] Cliente truncado sem UI**: a paginação cortava listas (20 de 200 trilhas) sem botão "carregar mais" (0 ocorrências de `paginacao`/`hasMore` em guardiao.js).
4. **[C2] GIF passava sem limpeza** (allowlist incluía image/gif; `stripImageMetadata` devolvia os bytes na íntegra) e o fallback era fail-open.

### Não-bloqueadores
5. [A2] teto de 1.000 do audit não era teto (crescia indefinidamente com entradas protegidas — 1.502 medido).
6. [A1] `removedIds` de terceiros era serializado na resposta ao chamador.
7. [A1] sem quota por conta em denúncias, uma conta deslocava pendentes alheias.
8. [C1] arredondamento só na escrita; registos antigos (6 casas) continuavam crus na view.
9. [C3] `dirSizeBytes` lia os ficheiros inteiros (`readFile`) em vez de `stat`.

### O que resistiu à refutação (1.ª ronda)
A1 (teto pré-push, `incoming=1`, só um sítio corta, verificadas/aprovadas sobrevivem), A2 (intenção),
tetos por conta de pontos/trilhas/vegetação/comentários (authorId sempre de `account.id`, 80%/429),
C2 JPEG/PNG/WebP (APP1/APP12/APP13/COM; tEXt/zTXt/iTXt/eXIf; EXIF/XMP + bits VP8X + RIFF size),
C6 (purge/export não tocam terceiros; anonimização correta), C4/C5.

## Correções aplicadas após a ronda 1
- Limites da view: `vegetacaoPorPagina` 25 (máx 50), `comentariosPorVegetacao` 20; `denunciasPorPagina` 50 (máx 100), `minhasPendentesPorPagina` 50 (máx 100), `todasDenunciasPorPagina` 100 (máx 200).
- `guardiaoView` pagina `denuncias`, `myPending` e `allDenuncias`; `paginacao` passa a ter as 3 chaves; `stats.denunciasPublicas/denunciasVerificadas` passam a contar a lista completa e `stats.denunciasPendentesAcessiveis` alimenta o painel admin.
- Quota por conta de 200 denúncias (`GUARDIAO_LIMITES.denunciasPorConta`), com aviso aos 80% e 429 acima.
- `guardiao.js`: `loadMore()` + botão "Carregar mais (...)" quando `hasMorePages()` (pede as páginas seguintes por `denunciasPagina/pendentesPagina/trilhasPagina/pontosPagina/vegetacaoPagina` e junta sem duplicar por id).
- `stripImageMetadata`: `fail-closed` (tipo não reconhecido → 400); GIF removido da allowlist do `guardiaoPrepareUpload` (JPG/PNG/WebP).
- `auditTrimPreservandoVerificadas`: teto duro `auditTetoDuro = 2000` (corta as mais antigas mesmo protegidas).
- `community.mjs`: não serializa `removedIds` na resposta ao cliente do Guardião (continua a recolher para limpeza de mídia no transact).
- Arredondamento também na leitura (view): pontos/vegetação a 2 casas, pontos de trilha a 3 casas.
- `dirSizeBytes` usa `stat()`.

### Medições depois das correções (sondas sintéticas)
| cenário | bytes | ms |
|---|---|---|
| 200 trilhas × 1.250 pts | 403.429 (~394 KB) | 19 |
| 100 vegetações × 120 comentários × 2000 chars | 1.101.225 (~1,05 MB) | 6 |
| 2.000 denúncias verificadas × 5000 chars | 280.205 (~274 KB) | 3 |
(antes: 22.261.368 bytes / 169 ms para as trilhas; 19,99 MB para vegetação; 15,82 MB para denúncias)

### Mutações da ronda 2 (todas morderam)
| Mutação | Teste que falhou |
|---|---|
| limites de vegetação/comentários de volta a 100/100 | B1 ronda 2 (volume) |
| `denunciasPage` sem paginação | B1 ronda 2 (2.000 denúncias) |
| `auditTetoDuro` → 1e9 | A2 ronda 2 (teto duro) |
| fallback `return buf` (fail-open) | C2 ronda 2 (fail-closed) |
| allowlist com image/gif | C2 (upload rejeita GIF) |
| `community.mjs` volta a serializar removedIds | A1 ronda 2 (removedIds) |

Testes: `tests/opy/guardiao.mjs` (4) + `tests/opy/utac038-guardiao.mjs` (22) = **26/26 pass**.

## Ronda 2 — VEREDICTO: REFUTADO (2 bloqueadores)

Base OK: 26/26 testes, lint OK, escopo respeitado, stats/purge/export validados.

### Bloqueadores
1. **[B1] Moderação admin truncada em 100 denúncias sem forma de avançar**: `guardiaoAdminView` não expunha `paginacao`; `admin.mjs:396` não passava `opts`; `guardiao.js` não tinha `todasDenunciasPagina` (botão aparecia e não carregava nada); `admin-guardiao.js` usava `ga.denuncias` como lista completa.
2. **[B1] Orçamento de 2 MB ainda excedido**: default 1,63 MB ASCII / 2,87 MB com acento; todas as listas no máximo 3,41 MB; sem orçamento agregado (limites por contagem).

### Residuais apontados
Audit: teto duro sem registo/aviso e proteção só `verificado` (não `aprovado`); quota de denúncias contornável com ~10 contas; JPEG com APP1 depois do EOI; WebP sem validação de magic; `removedIds` só filtrado no HTTP; UI "carregar mais" só na aba mapa; paginação por offset; upload antes do 429 deixa mídia órfã; purge em cascata de comentários de terceiros; documentação divergente.

## Correções aplicadas após a ronda 2
- Limites finais da view: denúncias 10/pág (máx 15), minhas pendentes 10 (máx 15), curadoria 20 (máx 30), trilhas 10 (máx 20), pontos 50 (máx 50), vegetação 8 (máx 10), geometria da trilha 100 pontos, comentários 5 na view.
- `guardiaoAdminView`: expõe `paginacao` e `denunciasTotal`.
- `guardiao.js`: `loadMore` envia `todasDenunciasPagina` e funde `allDenuncias`; botão na tab de curadoria; label da tab usa o total real.
- `admin-guardiao.js`: botão "Carregar mais denúncias" (fetch `?view=guardiao_admin&todasDenunciasPagina=N`, merge, re-render) e label com `denunciasTotal`.
- Teste novo do pior caso (texto acentuado, todos os parâmetros no máximo) garante < 2 MB em bytes UTF-8.

## Ronda 3 — VEREDICTO: REFUTADO (2 bloqueadores)

Base OK: 28/28, lint OK, B2 do payload fechado (view admin 1,014 MB / user 0,771 MB / adminView 0,252 MB no pior caso medido pelo validador; default 0,743/0,581/0,171 MB), paginação admin p1..p3 com 60 ids únicos, parâmetros do cliente = prefixos do servidor, `removedIds` fora do HTTP, escopo OK.

### Bloqueadores
1. **[B1] "Carregar mais denúncias" da curadoria inerte no filtro por defeito**: `guardiao.js` filtra por status (`adminDenTab = 'pendente'`) sobre a página ordenada por data; se a página 1 não tem pendentes, mostra "Nenhuma denúncia..." e faz `return` antes do botão. 5 pendentes antigas ficavam inalcançáveis na tab.
2. **[B2] Comentários de vegetação truncados a 5, contagem falsa e sem paginação**: view devolvia últimos 5 e `comentariosTotal` não era usado em nenhum lugar; "Conversa (5)" para 120 comentários e 115 inacessíveis; "Marcações recentes (8)" com 100 marcações.

### Residuais da ronda 3
- `historico` de denúncia sem teto na view (15 denúncias × 2.100 entradas = 12,98 MB medido) — corrigido nesta ronda (últimas 30 + `historicoTotal`).
- Audit: teto duro silencioso (documentado).
- `removedIds` continua a sair de `guardiaoAction` (só o HTTP filtra).
- JPEG com APP1 depois do EOI; WebP sem magic check (declarados).
- Quota de denúncias contornável com ~10 contas (declarado).
- Purge LGPD em cascata de comentários de terceiros na vegetação do titular (declarado).

## Correções aplicadas após a ronda 3
- Curadoria (`guardiao.js`): quando o filtro não tem itens na página, mostra "Nenhuma denúncia nesta página para este filtro — carregue mais para continuar." e o botão "Carregar mais denúncias" antes do `return` (alcança as pendentes antigas).
- Novo endpoint `GET /api/community?view=guardiao_vegetacao_comentarios&vegetacaoId=<id>&comentariosPagina=N` (`guardiaoVegetacaoComentarios`): páginas de 20 (máx 50) contadas a partir do fim, ordem cronológica, `hasMore`, 404 se a marcação não existe.
- `guardiao.js`: rótulos de conversa usam `comentariosTotal`; botão "Ver mais comentários" (junta por id, ordena por `createdAt`); "Marcações recentes" usa `stats.vegetacaoTotal`; botão "Carregar mais marcações" na aba de vegetação.
- `projectDenuncia`: `historico` limitado a 30 entradas + `historicoTotal`; `admin-guardiao.js` mostra `historicoTotal`.
- Testes: 30/30 (4 antigos + 26 novos).

## Ronda 4 — VEREDICTO: REFUTADO (1 bloqueador de payload; curadoria e comentários confirmados corrigidos)

Base OK: 30/30, lint OK, escopo OK, paginação da curadoria alcança pendentes (p1..p3), endpoint de comentários validado (6 páginas de 20, 120 únicos), 4 mutações mordidas.

### Bloqueador
- **[B1] Orçamento > 2 MB com conteúdo máximo por denúncia**: 15 denúncias com descricao 5000 + cosmovisao 2000 + histórico (≈48 KB cada), somadas as cópias de `denuncias` + `allDenuncias` + `myPending`, davam 2,64 MB (2.767.772 bytes) na view admin. O teste de pior caso anterior usava textos curtos e nenhum histórico.

### Residuais da ronda 4
`loadMore()` substitui `data.paginacao` (listas já esgotadas podem mostrar hasMore de novo); contadores do filtro da curadoria contam só a página; `removedIds` sai de `guardiaoAction` (filtrado no HTTP); `guardiaoVegetacaoComentarios` aceita alias `pagina` e páginas > fim (vazio); audit com teto duro silencioso; quota contornável com várias contas; purge em cascata; JPEG APP1 após EOI / WebP sem magic.

## Correções aplicadas após a ronda 4 (ronda 5)
- `projectDenuncia(d, priv, full=false)`: na lista trunca `descricao` a 1200 chars (`descricaoTruncada`), `cosmovisao` a 600 (`cosmovisaoTruncada`) e `historico` às últimas 10 (`historicoTotal`).
- Nova view `GET /api/community?view=guardiao_denuncia&id=<id>` (`guardiaoDenunciaDetalhe`): texto completo; público (aprovado/verificado) OU autor OU `canAccessDenuncia`; 404 se não existe; 403 sem permissão.
- `guardiao.js` e `admin-guardiao.js`: botão "Ler texto completo" quando há truncagem (fetch da view nova, atualiza o objeto e re-renderiza).
- Pior caso remedido: 2.000 denúncias com conteúdo máximo + histórico, todos os `*PorPagina=9999` → **241.512 bytes (admin) / 164.181 bytes (default)**.
- Testes: 31/31 (4 antigos + 27 novos).

## Ronda 5 — VEREDICTO: APROVADO (0 bloqueadores)

- `node --test tests/opy/guardiao.mjs tests/opy/utac038-guardiao.mjs` → 31/31 (no momento; 32/32 depois de acrescentar 4 asserts sugeridos); 4 antigos intactos; `node --check` OK nos 6 ficheiros.
- Payload remedido pelo validador (todos os `*PorPagina=9999`): 2000 denúncias com conteúdo máximo + histórico → **0,250 MB (admin)** / **0,753 MB (utilizador)**; default 0,169 / 0,544 MB; cenário realista com quota 0,249 / 0,246 MB. Caps confirmados: descricao ≤1201, cosmovisao ≤601, historico 10 (histórico completo 26 KB no detalhe).
- Permissões do detalhe validadas: autora 200 com `own`, admin 200, moderador inativo 403, liderança de outro povo 403, liderança ativa do povo 200, território restrito 403, id inexistente/ausente 404, pública 200 para qualquer conta, anónima sem autor, sem conta → 401 no handler.
- Mutações: `slice(-10)`, truncagem de descrição, cosmovisão, checagem de permissão, `full=false`, `historicoTotal` — todas MORTA. Quatro mutações residuais sobrevivem por lacuna de teste (autora 200, pública por terceiro, ordem das 10, registo da view no handler) → acrescentados 4 asserts + 1 teste (registro em community.mjs); agora 32/32.
- Escopo: 7 ficheiros modificados + teste novo + `_logs/`; sem SQL/schema; `adminLog`/`follows`/`conexaoLikes` intocados; só 2 `console.warn` com contagens, sem PII/segredos.

### Residuais aceites (ronda 5)
- `guardiaoDenunciaDetalhe` sem teto próprio no histórico completo (1 denúncia com 2.100 entradas ≈ 630 KB, medi e cabe < 2 MB; cresce só por ação de curadoria).
- O `denuncia` devolvido por `guardiaoAdminAction` vem truncado (1201) — coerente com a lista; a UI tem "Ler texto completo".
- Detalhe de pública expõe `historico`/`moderacaoNota` como a lista já fazia (10 últimas).
- `account=null` na função pura devolve 200 para pública (inalcançável via HTTP: 401 no handler).
