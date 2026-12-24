# UTAC 051 · Frente F · Projeção de impacto (24/12/2026)

As fases foram simuladas, não estimadas. As percentagens comparam variantes da mesma série; os valores
absolutos são os da matriz de cenários com essa percentagem aplicada. Tudo local, nada em produção.

## 1. Por fase, em Slow 4G (CPU 4x)

| Até à fase | Variação medida | LCP projetado | Enunciado previa |
|---|---|---|---|
| Hoje | — | 3,9 s | 3,8 s |
| 0 · corrida do `liveUi` | 0% no tempo; feed em 100% das cargas | 3,9 s | não existia |
| 1 · adiar scripts, lista segura do plano | −3%, dentro do ruído | 3,8 s | 2,8 s |
| 2 e 3 · CSS por rota e minificar | −13 a −24% no total, conforme a série (conteúdo: −7 a −25%) | **3,0 a 3,4 s** | 2,3 s |
| Banner RUM | 0% no conteúdo; baixa o LCP só em ecrã pequeno | — | 2,0 s |

Fontes: `out/b3.json` (−24%, com 13 scripts adiados) e `validador/out/H.txt` e `I.txt` (repetição, com a lista segura).

**A meta de 2,5 s não é atingida em Slow 4G.** O toque também não chega a 0,7 s vindo de 1,2 s: em uso normal
já está em 112–216 ms, e o que falta é layout forçado no menu (`opy.js`), fora destas fases.

## 2. Por cenário, com as fases 0 a 3

| Cenário | Hoje | Projetado | Base da projeção | Cumpre a meta? |
|---|---|---|---|---|
| Fibra desktop | 0,5 s | 0,5 s | não simulado; não se espera ganho | sim, já hoje |
| iPad em fibra | 0,8 s | 0,8 s | não simulado; não se espera ganho | sim, já hoje |
| Escritório com proxy | 1,0–1,5 s, **feed falha em 2/3** | feed sempre visível | fase 0, 2 de 2 cargas na validação | sim, com a fase 0 |
| 4G urbano | 1,8 s | ≤ 1,8 s | não simulado | sim, já hoje |
| Slow 4G | 3,9 s | 3,0–3,4 s | medido, −13 a −24% | **não** (meta 2,5 s) |
| 3G rural | 4,7–5,1 s; feed falha em 2/3 numa série e 0/3 noutra | 4,2–4,4 s | medido com a lista original, −17% | **não** (meta 4,0 s) |
| Telemóvel antigo em 4G | 3,5–4,1 s | sem ganho mensurável | medido com a lista original, 4 132 → 3 956 ms | **não** (meta 3,0 s) |

No telemóvel antigo o toque também não tem ganho demonstrado: a mesma base, sem nenhuma fase, deu 496 ms no menu e 192 na
pesquisa numa série, e bem mais noutra (`out/b1.json`, `out/b4.json`). A variação é maior do que o ganho.

## 3. Cache e navegação

| Situação | Medido |
|---|---|
| Home, segunda visita (cache HTTP) | 612 KB na primeira, **22 KB** na segunda |
| Depois, `/guardiao/` | 445 KB novos (sobretudo do mapa) |
| Depois, `/chat/` | 59 KB novos |
| Home, recarga em Slow 4G com a cache a funcionar | feed em **1,3 s** (2 de 2), 18–49 KB |
| Home, recarga em 3G com a cache a funcionar | **feed em 6 de 6**, 0,9–1,5 s, 18–49 KB |
| `/guardiao/` com cache vazia, Slow 4G | LCP 4,4 s, 920 KiB |
| `/chat/` com cache vazia, Slow 4G | LCP 3,5 s, 557 KiB |

Fontes: `tools/cache.cjs` (três primeiras linhas), `validador/B.json` (recargas) e `out/b2.json` (últimas duas).

- A cache de um ano funciona e as rotas reaproveitam os ficheiros comuns.
- **Quem volta já está bem servido**: 1,3 s em Slow 4G. Reduzir peso serve a primeira visita e a primeira depois de cada
  deploy, quando os ficheiros mudados voltam a descarregar.

*Nota de método:* a cache HTTP foi medida por HTTP simples. Com o certificado local do proxy o Chrome não
guarda cache, e o service worker volta a descarregar tudo por trás (592 KB contados no túnel). Todas as linhas medidas assim
foram descartadas; as duas recargas acima vêm da validação, com um certificado aceite.

## 4. O que pode falhar nesta projeção

Conta nova, sem histórico; três a cinco cargas por caso; CPU simulada sobre um PC; a variante com todas as fases
usa uma purga automática de CSS que não passou por comparação visual. São ordens de grandeza para decidir a
ordem do trabalho, não promessas de resultado em produção.
