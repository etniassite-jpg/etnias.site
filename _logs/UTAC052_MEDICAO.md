# UTAC 052 · Medição antes e depois (24/12/2026)

Local, Chrome sem janela, 9 mil contas sintéticas, base (`f3d4dfe0`) e correção intercaladas na mesma série. A rede é
simulada por baixo do TLS. Nada foi medido em produção.

## 1. O feed aparece?

Cargas com o feed no ecrã e sem aviso de erro, na primeira visita (cache vazia).

| Rede | Antes | Depois | Depois, ao recarregar |
|---|---|---|---|
| 3G (1 Mbps, 300 ms), CPU 1x | 1 de 3 | **10 de 10** | 10 de 10 |
| 3G, CPU 4x | 1 de 5 | **5 de 5** | 5 de 5 |
| Slow 4G, CPU 4x | 2 de 5 (outra série: 4 de 5) | **5 de 5** | 5 de 5 |
| Escritório (HTTP/1.1, 10 Mbps, 80 ms) | 3 de 10 (outra série: 1 de 4) | **10 de 10** | 10 de 10 |
| 4G urbano (20 Mbps, 50 ms), CPU 4x | 4 de 4 | 4 de 4 | 4 de 4 |

## 2. Tempos (mediana, em ms)

O LCP de uma carga sem feed é o do aviso de erro ou da abertura, por isso o «antes» parece melhor do que era. A coluna
que se pode comparar é a primeira publicação, só nas cargas em que ela apareceu.

| Caso | LCP antes | LCP depois | 1.ª publicação antes | 1.ª publicação depois |
|---|---|---|---|---|
| 3G CPU 4x, 1.ª visita | 4852 (quase sempre sem feed) | 4984 | 5363 (n=1) | 5024 |
| 3G CPU 4x, 2.ª visita | 1884 | 1840 | 1885 | 1872 |
| Slow 4G CPU 4x, 1.ª visita | 3212 (3 de 5 sem feed) | 3532 | 3805 (n=2) | 3841 |
| Slow 4G CPU 4x, 2.ª visita | 1696 | 1772 | 1690 | 1775 |
| 4G urbano CPU 4x, 1.ª visita | 2192 | 2144 | 2184 | 2165 |
| Escritório, 1.ª visita | 1060 (3 de 4 sem feed) | 1096 | 1489 (n=1) | 1083 |

O validador mediu à parte, com n=3: 5,34 s de LCP na primeira visita em 3G e 3,44 s em Slow 4G. Na segunda visita o elemento
do LCP varia entre o texto da publicação e um ícone da barra: vale a coluna da publicação. Os tempos foram medidos antes das
correções finais do validador, que só atuam quando um script falha ou fica pendurado.

**Abertura.** Na segunda visita do dia, em Slow 4G, o feed só ficava destapado aos 10,5 s; agora fica aos 1,5 s. O LCP não
mostra esta diferença: o Chrome conta a publicação que está por baixo da abertura.

**Toque (CPU 4x, n=9):** abrir o menu 272 → 256 ms; abrir a busca 112 → 96 ms. Sem mudança mensurável.

## 3. Critérios do enunciado

| Critério | Resultado |
|---|---|
| 10 de 10 cargas em 3G com feed | cumprido |
| Abertura não aparece na segunda visita do dia | cumprido |
| LCP 2.ª visita < 2,5 s | cumprido: 1,8 s em 3G. Já era assim antes da correção |
| LCP 1.ª visita em 3G < 3,5 s | **não cumprido**: 5,0 a 5,3 s. Em Slow 4G, 3,4 a 3,5 s, no limite |
| Toque < 200 ms em todos os cenários | **não cumprido no menu**: 256 ms, igual ao de antes (D-051-5) |

A correção faz o feed aparecer, não o acelera: a primeira visita continua a descarregar 575 KB. Baixar disso pede partir o
`preview.js` (D-051-3), que este UTAC não faz.

## 4. O que se experimentou e ficou de fora

- **Só a guarda `typeof liveUi`:** o feed aparece, mas sem os cartões de jogo e de live, e sem erro nenhum que o denuncie.
- **Esperar sempre pelos scripts:** em 3G a primeira publicação chegava cerca de 1 s mais tarde (5321 contra 4367 ms).
  Ficou só para as outras rotas, em que o primeiro desenho fixa a página: na `main`, com o `market.js` atrasado, o
  `/mercado/` abria a lista antiga e ficava nela.
- **Refazer o feed inteiro quando os scripts chegam:** em 3G com CPU 4x o LCP ia a 7252 ms e o bloqueio a 2238 ms. Refazer só
  os cartões dependentes deu 4984 e 811 ms.

## 5. Como repetir

Ferramentas e dados em `C:\Users\Moltbot\utac052\` (fora do repo): `tools/medir3.cjs` (séries), `tools/prova.cjs` (scripts
retidos ou bloqueados, dias da abertura), `tools/mutar.py` (mutações), `out/` (resultados). Os túneis foram calibrados com o
`preview.css` antes de medir: 5,5 s em 3G e 3,3 s em Slow 4G, iguais dos dois lados.
