# UTAC 044 · SEG-2 · Frente A: INP do /guardiao/ (23/12/2026)

Respostas do operador ao SEG-1: ícone `apple-touch-icon.png.webp`; A9 mede a página inteira; pode subir `?v=` e o `sw.js`; #95 leva testes; validador e deploy autorizados.

## Causas
1. **Pinturas repetidas do globo.** As texturas já em memória pintavam cada uma por sua conta. A 4.ª pintura, por identificar no SEG-1, é o `ResizeObserver`: dispara sempre ao começar a observar e pedia um `redrawAll` completo.
2. **Layout da 1.ª visita.** Não há um elemento culpado. Escondendo tudo e revelando bloco a bloco, o custo divide-se pela tela inteira (texto, ícones SVG, mapa). A hipótese da fonte de emoji foi testada e **refutada**: com a fonte declarada, os mínimos são iguais (251 e 254 ms).

## Correção
- `guardiao-map.js`: a pintura nítida (500 px) nunca corre dentro do toque. Sai logo uma leve (135 px) e a nítida vem 120 ms depois, uma só vez. As texturas já decodificadas entram na 1.ª pintura. Textura nova e redimensionamento pintam só o globo, juntos no mesmo quadro.
- `guardiao.js`: o cartão tocado acende já; a tela nova é montada depois dessa pintura.
- `page.php` (`?v=20261223v1`) e `sw.js` (v88): sem isto, quem tem o código em cache não recebia a correção.

## Medição do código final (A/B alternado, CPU 4x, 412×915, dados sintéticos, sem profiler)

| INP (ms) | antes | depois |
|---|---|---|
| Trocas de tela (n=15): p50 / p95 | 504 / 752 | 56 / **72** |
| Controlos do mapa (n=25): p50 / p95 | 208 / 656 | 120 / **344** |
| · «Terras»: p50 / máx | 616 / 760 | 48 / 64 |
| · «Mapa» (2 toques): p50 / máx | 192–208 / 336 | 96–104 / 152 |
| · `+`: p50 / máx | 128 / 184 | 152 / 344 |
| · `−`: p50 / máx | 208 / 360 | 192 / 400 |

CLS 0 nos dois braços. LCP p50: 280 → 312 numa corrida e 404 → 292 na outra, ou seja, ruído.

**O alvo de p95 < 200 ms é cumprido nas trocas de tela e NÃO nos controlos**, por causa de `+` e `−`: o custo é o layout do SVG a cada quadro da animação, que este UTAC não mudou. Pendência P-044-1.
Uma 1.ª medição, com 3 repetições, tinha dado 192 ms nos controlos. O validador mediu 320 e esta repetição 344: o 192 não se sustenta.

Do toque até à tela nova pintada (mediana de 4 repetições, código final):

| | antes | depois |
|---|---|---|
| Ver o mapa | 554 | **187** |
| Denunciar | 486 | 624 |
| Coletar | 459 | 419 |

**Ler com cuidado:** «Denunciar» responde logo ao toque, mas o conteúdo chega mais tarde do que antes nas três medições feitas (+50 ms, +138 ms e, na do validador, +414 ms com a máquina carregada). O ruído é grande, mas o sentido é sempre o mesmo.
Medido num PC com Windows, não num telemóvel. O validador confirmou por hash de píxeis que o globo assente é igual ao de antes, em 4 estados.

## Testes
`tests/opy/utac044-ux.mjs`: 6 testes desta frente, com o código verdadeiro e um DOM mínimo. Mutação RED em todos os mutantes corridos (6 antes do validador, 7 depois).
