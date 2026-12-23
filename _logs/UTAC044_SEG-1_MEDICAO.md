# UTAC 044 · SEG-1 · Medição (23/12/2026)

Nada foi alterado neste segmento. Baseline `d2a70841` (= `origin/main`); produção `ba39540d` (`/api/health`), 50 commits atrás. Disco: 23 GB livres.

## Enunciado × medido

| # | Enunciado | Medido | Consequência |
|---|---|---|---|
| 1 | ruleset exige 5 checks | exige **9**: os 5 mais `guardiao-testes`, `-criticos`, `-palavras`, `-guarda` (alterado em 23/12 01:13 -03) | o PR tem de passar nos 9; D-046-8 está resolvida |
| 3 | alvo `preview/guardiao.css` | **não existe**; os estilos `gf-*`/`opy-gm-*` estão em `preview/preview.css` | sem ficheiro novo |
| 4 | comparar `mtime` do lock com o dos bundles | o git não guarda `mtime`: num checkout do CI todos os ficheiros têm a hora do clone; o gate lê blobs do commit, não o disco | intenção mantida, por **sha256** no cabeçalho do bundle, como as outras 7 fontes |
| 5 | `gh pr revert 95` ou testes | o #95 é funcionalidade válida (tira do feed os posts automáticos dos jogos, mantém a partilha manual) e não tem testes | R18-3: acrescentar testes |
| 6 | criar `apple-touch-icon.webp` e mudar o HTML | o servidor negoceia pelo nome `<ficheiro>.png.webp` (`scripts/opy-preview-server.mjs:340-348`); o ícone também é usado como `<img>` em `preview/preview.js:3948` e `:4028` | nome por decidir (pergunta 1) |
| 7 | A9: `fetch('/')` e `t.length` | mede só o HTML, em caracteres; os 538,1 KiB do 042.2 eram a página inteira com sessão | comando por decidir (pergunta 2) |

## INP do /guardiao/ (local, CPU 4x, 412×915, dados sintéticos)

Sonda sem profiler, 2 repetições, código da main. «Pinturas» = `putImageData` do globo nos 750 ms depois do clique.

| passo | INP p50 | INP máx | pinturas | layout p50 |
|---|---|---|---|---|
| Denunciar, 1.ª visita | 432 | 640 | 1 | 254 |
| Ver o mapa | 528 | 536 | 4 | 52 |
| Denunciar, 2.ª visita | 176 | 176 | 1 | 33 |
| Coletar, 1.ª visita | 368 | 408 | 0 | 279 |
| Ver o mapa | 512 | 648 | 4 | 44 |
| Coletar, 2.ª visita | 120 | 136 | 1 | 20 |
| Vegetação, 1.ª visita | 184 | 232 | 0 | 76 |
| Ver o mapa | 456 | 664 | 4 | 40 |
| Vegetação, 2.ª visita | 120 | 144 | 1 | 32 |

Todas (n=18): p50 368, p95 664. **Ruído:** com o mesmo código nos dois braços e 1 repetição, «Ver o mapa» deu 848 e 544.

- **Causa 1, provada:** ao recriar o mapa, as texturas já estão em memória e cada uma pinta o globo por sua conta (`preview/guardiao-map.js:1073-1084`), sem passar pelo `pendingRaf`. O profiler mostra 3 pinturas na mesma interação: `drawBase` 158 ms, relevo 113 ms, mundo 109 ms. A 4.ª não foi identificada.
- **Causa 2, só localizada:** o layout caro de «Denunciar» e «Coletar» acontece na 1.ª visita e quase desaparece na 2.ª. O elemento responsável não foi isolado.
- Só com o profiler, que soma custo: `−` 919 ms, botão «Mapa» 702 ms, «Terras» 1146 ms. Uma única pintura em resolução total chegou a 331 ms («Mapa»). Acabar com as repetidas pode não bastar para < 200 ms.

## Outras frentes
- **B:** o gate já confere o sha256 de 7 fontes no cabeçalho dos bundles; o lock não está na lista (`FONTES` no gerador, `FONTES_ENTRAR` no gate).
- **C:** o `Vary: Accept` só é posto dentro do ramo que serve WebP (linha 348).
- **F:** nenhum ficheiro de `tests/` menciona `tupan_announce` nem `turiawara_*`; `preview/server/community.mjs` e `preview/jogos.js` não mudaram na main depois do #95.

## Perguntas ao operador
1. Ícone: `apple-touch-icon.png.webp` (o servidor já o serve a quem aceita WebP, com o PNG como recurso) ou `apple-touch-icon.webp` com HTML novo?
2. A9: medir a página inteira ou só o HTML?
3. A frente A precisa de subir o `?v=` em `preview/page.php` e a versão em `preview/sw.js`, que não estão na lista de autorizações. Pode?

## Veredito: AJUSTAR
SEG0 não começou. Nenhum código foi alterado.
