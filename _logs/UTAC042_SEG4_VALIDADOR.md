# UTAC 042 — SEG-4: validador adversarial

**Agente separado, contexto próprio, read-only, instruído a REFUTAR** (não a confirmar). Correu 2026-12-18 23:14→23:21 (403 s, 42 chamadas de API). Não editou ficheiros, não fez commit.
Transcrição completa: `C:\Users\Moltbot\AppData\Local\hermes\cache\delegation\live\deleg_b5c481c5\task-0.log`; sumário: `...\subagent-summary-0-20261218_232107_529804.txt`.

## Veredicto

**APROVADO COM RESSALVAS.** Núcleo confirmado: 302 KiB / 13 pedidos em `/entrar/`, 225,4/301,7 = 74,7% → 75%, polling 115/300 s → 23/min → 1 380/h (100 em `view=calls` a 3,0 s, 15 no refresh a 20,0 s), refutação do `transact`, todo o artifact da 041.1, todas as referências `file:line`, e repo intacto (`git status` só com os 7 `_logs/UTAC042_*.md`; `git diff HEAD` = 0).

## Achados ⚠️ e tratamento

| # | Achado do validador | Tratamento |
|---|---|---|
| ⚠️1 | A tabela de `/entrar/` somava 348 KiB e o total dito era 302: os valores vinham de `curl` **sem** `Accept: image/webp`, e o Chrome em produção recebe WebP | **Corrigido.** Re-medido com Chrome em produção (headers de browser): `out/entrar-prod-itens.json` — 13 pedidos, 324 255 B = 316,7 KiB (reprodução: 324 280 B) (2.ª medição; a 1.ª 308 927 B = 301,7 KiB). Tabela reescrita e agora soma: 117,2+108,5+14,4+13,3+11,7+11,6+10,5+10,5+6,5+6,1+3,2+1,9+1,3 = 316,7 KiB. `i18n+theme` = 4,5 KiB (era "~11"). |
| ⚠️2 | "o logo está fora da negociação WebP em produção" — **falso**: com `Accept: image/webp` o logo sai `image/webp` 6 568 B | **Corrigido** (FRENTE-A A.2 e relatório §2.3): logo = 6,5 KiB WebP; PNG (41 321 B) só sem `Accept` webp. |
| ⚠️3 | "20 ícones PNG = 361 KiB no feed" é número de **dev**: em produção os 20 pedidos = ~110–113 KiB (WebP) | **Corrigido.** Soma própria (curl com `Accept: image/webp` aos 20 URLs do feed): **112 978 B = 110,3 KiB** (validador: 115 940 B). Feed real ≈ 6 614 KiB; vídeo = 91,5% (redigido 92%); "sem vídeo" 813 → **~538 KiB**. Causa: os `.webp` existem na VPS e **não no git**. |
| ⚠️4 | Os "KB crus" por script eram offsets de cobertura V8 (~2,9× o ficheiro); "405 KB de JS" no `/admin/` era irreal | **Corrigido.** Secção A.3 reescrita com bytes reais em disco: entrar 388,5 · feed 712,4 · perfil 921,2 · chat 797,7 · guardiao 921,6 · admin 1 291,1 (31 scripts) · mercado 844,9 · conexao 789,8 KiB; aviso explícito para não usar os offsets como tamanho. |
| ⚠️5 | §4.3 não reproduzia o artefacto guardado: `out/bench-store.json` tem follow 1,4/3,2; post 1,8/3,1 (max 24,6); dm 0,5/0,7; comment max 8,2; guardião 0,5/0,6 (max 7,4) | **Corrigido.** Tabela de FRENTE-C, SEG-2, §4.3 do relatório e "p95 ≤ 3,2 ms" passaram a citar a corrida arquivada. A conclusão mantém-se (p95 máx 3,2 ms). |
| ⚠️6 | "Produção tem WebSocket" era inferência apresentada como facto | **Corrigido.** Resumo, §3.3, §7, SEG-2 e §B.3 passaram a dizer "indícios / inferência"; acrescentada a prova que faltava citar: CSP de produção com `connect-src … wss://etnias.site wss://etnias.site:443` e `isConfigured()` (`pusher-provider.mjs:41-43`). |
| ⚠️7 | "sobram ~77 KB (logo 40,4 + fontes 34,5 + ícones 20 + HTML 6,2)" — os componentes somam 101 | **Corrigido.** Resto = ~75–91 KiB, com os componentes certos (fontes 33,8 + apple-touch 13,3 + icon-192 14,4 + opy.css 10,5 + logo 6,5 + HTML 6,1 + i18n/theme 4,5 + fetch 1,9). A conclusão ("50 KiB só com página dedicada") mantém-se. |
| ⚠️8 | `calls.js:319` não tem "3 s em /chat/" (é `:344`); timer de 15 s é `:210`; `chat.js:1498` é a definição de `opyEvery` (chamada `:1499`) | **Corrigido** no relatório §3.2, FRENTE-B B.1 e FRENTE-A. |

## Achados ℹ️ (notas) e tratamento

- **Unidades**: KB é KiB (÷1024) na rede, MB é decimal no estado/WAL. Corrigido nas tabelas revistas (KiB) e nota nos alvos.
- **"load"** é `loadMs` até `networkidle0`/`networkidle2`, não `loadEventEnd`. Explicitado em A.1.
- **Cobertura V8** é agregada da rota e sobrepõe intervalos. Já avisado em A.3; mantido como rácio.
- **`preview/dist`** (14 MB) é ignorado pelo git (`preview/.gitignore:1`) — removido no fecho.
- **Hashes de `/entrar/` mudaram durante a medição** (`?v=f88caa42d5v1` → `?v=df29b16731v1`), bytes idênticos. Consistente com "produção estável em bytes".
- **TTFB p95 ruidoso**: nova amostra do validador deu p50 385 / p95 538 (contra 388/926). Registado em §2.2 como ruidoso; o p50 é o que sustenta o RTT ~380 ms.
- **`feed < 800 KiB`** não se atinge só cortando o vídeo **no build local**; com os `.webp` de produção o feed sem vídeo fica em ~538 KiB. Alvo mantém-se, com a nota.
- **`sqlite-store.mjs:95`** é o `BEGIN IMMEDIATE` do `writeFullStateToDb`; o caminho incremental é `:526-567`. Já estava correcto em FRENTE-C.
- **SEG-3 E.2** tinha frase confusa ("1 380 → ≤ 540"): corrigida para "10 s+10 s = 720/h; proposta 15 s+30 s = 360/h".

## Achado novo, acionável (não estava no UTAC)

**Os `.webp` de `assets/opy` (logo e ícones) existem na VPS e não estão no git.** O ganho (logo 41 KiB → 6,5 KiB; 20 ícones 361 → ~110 KiB) depende de ficheiros fora do repo e **regride num deploy limpo**. Entra no 042.2 como primeiro passo: commitar os `.webp` + `srcset`, antes de qualquer conversão nova.

## Números reconfirmados pelo validador (recalculados)

302 KiB / 13 pedidos (308 927 B; 2.ª medição 306 306 B ≈ 299 KiB com Accept de browser) · preview.js 119 889 + preview.css 110 970 = 225 420 B = 225,4 KiB; 225,4/301,7 = 74,7% · 6 051,9 KiB de vídeo · 115/300,009 s; 100×`view=calls`; 15×refresh; 3,0 s e 20,0 s · 24 174 linhas / 13 406 280 B = 12,78 MB em `list_items` · `kv_root` 83 · sqlite 5 835×4 096, WAL 6 184 152 B · `OPY_STORE_FLUSH_MS=1500` no container e ausente das 30 chaves do `.env` · `STATIC_CACHE_MAX_FILE_BYTES` 524 288 < 529 000, `sendFile` → `files.mjs:18` `pipe` sem `compressEnd` · boot 570,9/132,2 ms, RSS 182,2 MB, stringify 36,9/38,9 ms, db 18 464 768 B, WAL 18 630 672 B · `git status` só com os logs novos; `git diff HEAD` = 0.
