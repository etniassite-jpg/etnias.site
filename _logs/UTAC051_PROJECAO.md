# UTAC 051 · Frente F · Projeção de impacto (24/12/2026)

As fases foram simuladas, não estimadas. As percentagens comparam variantes da mesma série; os valores
absolutos são os da matriz de cenários com essa percentagem aplicada. Tudo local, nada em produção.

## 1. Por fase, em Slow 4G (CPU 4x)

| Até à fase | Variação medida | LCP projetado | Enunciado previa |
|---|---|---|---|
| Hoje | — | 3,9 s | 3,8 s |
| 0 · corrida do `liveUi` | 0% no tempo; feed em 100% das cargas | 3,9 s | não existia |
| 1 · adiar scripts | −16% | 3,3 s | 2,8 s |
| 2 e 3 · CSS por rota e minificar | −24% no total | **3,0 s** | 2,3 s |
| Banner RUM | 0% | — | 2,0 s |

**A meta de 2,5 s não é atingida em Slow 4G.** O toque também não chega a 0,7 s vindo de 1,2 s: em uso normal
já está em 112–216 ms, e o que falta é layout forçado no menu (`opy.js`), fora destas fases.

## 2. Por cenário, com as fases 0 a 3

| Cenário | Hoje | Projetado | Base da projeção | Cumpre a meta? |
|---|---|---|---|---|
| Fibra desktop | 0,5 s | 0,5 s | não simulado; não se espera ganho | sim, já hoje |
| iPad em fibra | 0,8 s | 0,8 s | não simulado; não se espera ganho | sim, já hoje |
| Escritório com proxy | 1,0–1,5 s, **feed falha em 2/3** | feed sempre visível | fase 0 | sim, com a fase 0 |
| 4G urbano | 1,8 s | ≤ 1,8 s | não simulado | sim, já hoje |
| Slow 4G | 3,9 s | 3,0 s | medido, −24% | **não** (meta 2,5 s) |
| 3G rural | 4,7–5,1 s, feed falha | 4,2–4,4 s | medido, −17% | **quase** (meta 4,0 s) |
| Telemóvel antigo em 4G | 3,5–4,1 s | sem ganho mensurável | medido, 4 132 → 3 956 ms | **não** (meta 3,0 s) |

No telemóvel antigo só o toque melhora: menu de 608 para 472 ms e pesquisa de 416 para 248 ms.

## 3. Cache e navegação

| Situação | Medido |
|---|---|
| Home, segunda visita (cache HTTP) | 612 KB na primeira, **22 KB** na segunda |
| Depois, `/guardiao/` | 445 KB novos (sobretudo do mapa) |
| Depois, `/chat/` | 59 KB novos |
| Home, segunda visita com service worker, Slow 4G | conteúdo em **3,3 s**, sem descarregar CSS nem JS |
| Home, segunda visita com service worker, 3G | **sem feed em 3 de 3**: recarregar não resolve |
| `/guardiao/` com cache vazia, Slow 4G | LCP 4,4 s, 920 KB |
| `/chat/` com cache vazia, Slow 4G | LCP 3,5 s, 557 KB |

- A cache de um ano funciona e as rotas reaproveitam os ficheiros comuns.
- **Quem volta não ganha quase nada com menos peso.** Com tudo em cache o feed ainda leva 3,3 s, gastos a
  executar JavaScript e à espera da API. Reduzir peso serve a primeira visita; servir quem volta pede partir
  o `preview.js` (fase 4 do plano).

*Nota de método:* a cache HTTP foi medida por HTTP simples. Com o certificado local do proxy o Chrome não guarda
cache, e as duas linhas medidas assim foram descartadas.

## 4. O que pode falhar nesta projeção

Conta nova, sem histórico; três a quatro cargas por caso; CPU simulada sobre um PC; a variante com todas as fases
usa uma purga automática de CSS que não passou por comparação visual. São ordens de grandeza para decidir a
ordem do trabalho, não promessas de resultado em produção.
