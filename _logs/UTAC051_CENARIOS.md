# UTAC 051 · Frente B · Cenários reais de uso e metas (24/12/2026)

Medição **local**, base `1f76178b`. Nada foi medido em produção nem em aparelho físico.

## 1. Como se mediu

- App local com volume de produção: 9 015 contas e 7 863 publicações sintéticas (estado do UTAC 044).
- Rede por túnel TCP (latência e banda por baixo do TLS), HTTP/2 e zstd 3, como o Caddy de produção.
  Calibração com um ficheiro de 533 KB: 2,7 s medidos contra 2,5 s teóricos (Slow 4G); 4,6 contra 4,3 (3G).
- CPU: fator de abrandamento do Chrome **sobre este PC** (Ryzen 5 7520U). É aproximação, não um aparelho real.
- Três cargas por caso, intercaladas, cache vazia, conta nova. Tabela: mediana e, entre parênteses, extremos.
- **Ruído (A/A):** o mesmo caso medido duas vezes deu 3 984 e 3 912 ms, com cargas de 3 384 a 4 192.
  Diferenças abaixo de 300 ms com três cargas não contam como ganho.
- **Conteúdo** = instante em que a primeira publicação está na página e o navegador volta a ficar livre. Vem até 0,5 s
  depois da pintura e não prova que ela esteja à vista: a abertura pode tapá-la. É a métrica principal, porque o LCP
  sozinho pode apontar para um aviso.

## 2. Resultados na home

| Cenário | Rede | CPU | LCP (ms) | Conteúdo (ms) | Bloqueio | Cargas sem feed |
|---|---|---|---|---|---|---|
| Primeira visita (abertura + banner) | Slow 4G 1,6 Mbps/150 ms | 4x | 3 860 (3 528–3 880) | 3 854 | 574 | 0/3 |
| Recorrente, com abertura | Slow 4G | 4x | 3 888 (3 068–3 960) | 3 954 | 560 | **1/3** |
| Recorrente, abertura desativada | Slow 4G | 4x | 3 984 (3 896–4 192) | 3 990 | 693 | 0/3 |
| 4G urbano | 20 Mbps/50 ms | 4x | **1 756** (1 644–2 268) | 1 762 | 545 | 0/3 |
| Telemóvel antigo em 4G | 20 Mbps/50 ms | 8x | 3 544 (3 072–3 792) | 3 564 | 1 569 | 0/3 |
| Desktop em fibra | 100 Mbps/10 ms | 1x | **488** (484–576) | 466 | 3 | 0/3 |
| iPad em fibra | 100 Mbps/10 ms | 2x | **804** (792–892) | 786 | 163 | 0/3 |
| Escritório com proxy (HTTP/1.1, gzip) | 10 Mbps/80 ms | 1x | 1 044 (1 028–1 488) | 1 468 | 0 | **2/3** |
| 3G rural ou satélite | 1 Mbps/300 ms | 4x | 4 672 (4 552–5 292) | 5 352 | 220 | **2/3** |

CLS (mediana): 0 em todos, menos 0,018 (escritório) e 0,055 (3G), nas cargas com a mensagem de erro. Três cargas com
feed tiveram 0,027 a 0,029. Peso da home: 575 KiB no telemóvel e 665 KiB no desktop, com imagens e fontes.
Fonte: `out/b1.json`, trinta cargas.

**Leitura:**

1. **Em 390×844, tablet e desktop o LCP é o texto da primeira publicação.** Em 360×640 é o banner RUM enquanto não há
   resposta (4 de 4 na validação) e o texto de boas-vindas depois (3 de 3). Otimizar o banner baixava o LCP nesses ecrãs,
   mas não a espera: o banner pinta sempre antes do feed.
2. **4G urbano, fibra, tablet e escritório já cumprem 2,5 s**, quando o feed desenha.
3. Falham a meta: Slow 4G (peso), telemóvel antigo (CPU) e 3G (peso e latência).
4. **O pior problema não é tempo, é ausência:** em 5 de 30 cargas o feed nunca apareceu
   (`UTAC051_AUTOPSIA.md` §3). Nesses casos o LCP mede a mensagem de erro.

## 3. Resposta ao toque

| Toque (home em repouso) | CPU 4x | CPU 8x |
|---|---|---|
| Abrir pesquisa | 112 ms | 192 ms |
| Abrir menu | **216 ms** | **496 ms** |

Os 1,2–2,3 s da sessão 1 vinham de tocar num botão tapado pela abertura. No menu, mais de metade do
toque é layout forçado dentro do `opy.js` (317 de 496 ms no caso CPU 8x), não execução de script. **Ruído:** a mesma base
deu, noutra série com CPU 8x, 416 ms na pesquisa e 608 ms no menu. Fontes: `out/b1.json` e `out/b4.json`.
O zoom do mapa do `/guardiao/` mantém os 344 ms de p95 do UTAC 044 (D-044-1). Toque numa publicação: **não
medido** (o seletor do arnês não encontrou o botão visível).

## 4. Cache e navegação

Ver a tabela em `UTAC051_PROJECAO.md` §3 (segunda visita, service worker e navegação profunda).

## 5. Metas por cenário

Cada fase conta se tiver zero cargas sem feed **e** cumprir a sua saída no `UTAC051_PLANO.md` §4. As metas abaixo são o
alvo do conjunto, com a Fase 4.

| Cenário | Conteúdo visível | Toque (p75) | CLS | Porquê |
|---|---|---|---|---|
| Qualquer cenário | **aparece em 100% das cargas** | — | — | sem feed não há produto |
| Fibra, tablet, escritório | ≤ 1,5 s | ≤ 200 ms | ≤ 0,1 | já cumprem: a meta impede regressão |
| 4G urbano | ≤ 2,0 s | ≤ 200 ms | ≤ 0,1 | já cumpre: a meta impede regressão |
| Slow 4G | ≤ 2,5 s | ≤ 200 ms | ≤ 0,1 | limite «bom» da Google |
| Telemóvel antigo | ≤ 3,0 s | ≤ 300 ms | ≤ 0,1 | limitado pela CPU, não pela rede |
| 3G rural ou satélite | ≤ 4,0 s | ≤ 200 ms | ≤ 0,1 | «precisa melhorar», mas com conteúdo |

## 6. Limites

Conta nova, com feed geral e sem histórico próprio. As publicações sintéticas não têm fotos nem vídeos: em produção o LCP
pode ser uma imagem. O service worker esteve bloqueado nas cargas frias; em produção está ligado. `requestIdleCallback` e
Safari não foram testados (o «iPad» é Chrome com ecrã de tablet). Proxy corporativo que inspeciona TLS não foi simulado. Os números servem
para comparar variantes entre si, não para prever o valor exato em produção.
