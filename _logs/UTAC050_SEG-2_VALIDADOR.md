# UTAC 050 · SEG-2 · Validador adversarial (23/12/2026)

Validador separado, contexto próprio, instruído a **refutar** — não a confirmar. Três rondas.
Nenhuma alteração ao repositório foi feita pelo validador (só GET/HEAD e ficheiros em `%TEMP%`).

## Ronda 1 — relatório inicial

**Veredicto:** APROVADO COM RESSALVAS.

Refutações aceites e corrigidas:

1. «6 folhas de estilo, 19 scripts `defer`, 53 714 B» era falso: 5 folhas, 18 `defer` de 19 (o
   `theme.js` é síncrono), 53 637 B. Corrigido; a contagem saiu do texto e ficou descrita.
2. `/` e `/entrar/` são o **mesmo documento** (17 071 B, `ETag W/"17071-1798068113000"`). Passou a
   estar dito: é uma página só, medida duas vezes.
3. Auto-contradição no §4: declarar os números locais «teto pessimista» e logo sentenciar «não
   cumpre». Resolvida — ver ronda 2, onde a causa apareceu.
4. «8 tentativas de NO_NAVSTART» não era verificável; `medir-local.sh` reescreve o mesmo ficheiro.
   Passou a dizer-se só o que existe em disco: 4 artefactos falhados.
5. «TTFB» medido com `curl` não é TTFB: `time_starttransfer` inclui TCP+TLS (connect ~0,13 s).
   Reetiquetado; o TTFB do servidor é o do Lighthouse (123–125 ms).

Ressalvas aceites: CPU do host não declarada (`benchmarkIndex` 929,5–1750,5 local contra 2254–2752
produção; `runWarning` em `local-home.json`); uma corrida por página, sem mediana (o validador
correu a sua e deu 98 perf / 133 ms TBT, contra 100 / 4 ms); «INP» é proxy de INP; `/sobre/` com
0 KB e LCP incoerentes; cache só cumpre com `?v=`; artefactos do harness não gravados; faltava a
frase explícita «nada medido em telemóvel físico».

## Ronda 2 — depois das correções e do achado do `preview.css`

**Veredicto:** REPROVADO, por um número central falso.

- **Refutado com prova:** «produção serve o `preview.css` em 20 819 B com zstd». A medição em
  ficheiro dá **identity 527 871 B · gzip 108 471 B · zstd 111 923 B** (109,3 KiB). O 20 819 vinha
  de um `curl --compressed -o /dev/null` que reporta tamanho falso em resposta `chunked`. Corrigido
  em §2, §3c, §3d/§3e, §4, D-050-1, D-050-6 e no DIVIDA (o relatório conserva a nota de retratação).
- **Refutado:** «inflado em ~500 KiB» → **~412 KiB**; «o mais próximo é 4,6 s» → o abort do CSS dá
  3 664 ms (`/`) e 1 344 ms (`/guardiao/`), com CLS 0,715 e 2,054 (layout quebrado). Corrigido:
  deixou de se afirmar que o LCP autenticado está acima da meta; passa a **inconclusivo em produção**.
- **Refutado:** a 1.ª série do harness e a 1.ª série da atribuição não estavam em disco. Corrigido:
  correram-se mais duas séries e ficaram as três gravadas (`vitals-serie-A.txt`,
  `vitals-serie-B.txt`, `vitals-fresco-saida.txt`); a atribuição passou a citar só os ficheiros.
- **Refutado:** «CLS 0 em todas as corridas» — há 0,015 numa corrida com CPU 1x. Corrigido.
- **Refutado:** «o LCP segue a rede e não o CPU» — sem estrangulamento de rede, CPU 1x desce de
  1 188 para 440 ms (2,7×). Corrigido: o peso domina, o CPU também conta.
- **Refutado:** «a corrida desktop morreu uma vez» — contagem não verificável. Substituído pelo que
  existe: só fechou na segunda execução, artefacto válido `base-home-desktop.json`.

Confirmado pelo validador na ronda 2 (resistiu e não mudou): mecanismo dos 512 KiB
(`STATIC_CACHE_MAX_FILE_BYTES`), todos os números de Lighthouse nos JSONs, `/` = `/entrar/`, os 307,
`/api/health` = `998ce75e`, UTAC 044 fechado, reprodutibilidade do harness (a sua corrida deu
6 500 ms e 920 KB/51 pedidos, igual ao reportado).

## Ronda 3 — sobre a correção

**Veredicto:** APROVADO COM RESSALVAS. O erro central fechou (o validador rebaixou o
`preview.css` por conta própria e obteve os mesmos 527 871 / 108 471 / 111 923 B).

Ainda refutado e corrido nesta mesma data:

1. A aritmética do peso estimado dava duas derivações incompatíveis (473 vs 549 KiB). Corrigido:
   o relatório passa a dar o **intervalo 473–549 KiB** e explica a diferença (3 pedidos a menos na
   corrida com abort).
2. `CLS` do `/sobre/` na série A é 0,002, não 0; os pedidos são 39 nas três séries, não «39–40».
   Corrigido na tabela e no §4.
3. `DIVIDA.md`: D-050-2 ainda tinha 648–1 008 / 40–48 / 144–152 ms e D-050-4 dizia «numa das
   corridas» e «580 ms». Corrigidos para os valores dos ficheiros (600–1 008 / 48–80 / 144–184 ms;
   632–888 ms; 404 nas três séries).
4. A constante `STATIC_CACHE_MAX_FILE_BYTES` vive em `scripts/opy-preview-server.mjs:25` e não em
   `preview/server/files.mjs` (onde está o `createReadStream`). Corrigido.

Não houve 4.ª ronda: as correções da ronda 3 são substituições de números pelos valores que o
próprio validador mediu, uma a uma, e ficam verificáveis nos ficheiros citados.
