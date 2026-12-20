# UTAC042.6.1 — Validador adversarial, ronda 1 (RUM com consentimento)

- Alvo: `origin/utac042.6/rum` (PR #30) HEAD `acc1c218`, base `1de30fac`. Worktree próprio `wt-utac042.6.1-val1` (detached), node_modules **copiado** (sem junction), `tests/node_modules` reposto com `git checkout` antes dos diffs.
- Servidores locais frescos por caso (pasta de dados nova, porta nova, `OPY_STORAGE_ENGINE=sqlite`, segredo aleatório), só dados sintéticos (`@example.invalid`). Nada em produção, na VPS ou no GitHub.
- Evidência em bruto nesta pasta: `suite.txt`, `browser.txt`, `sondas-http.txt`, `mutantes.txt`, `mutantes-2.txt`, `suite-com-patches.txt`. Scripts: `mutar.mjs`, `sondas-http.mjs`, `..\tools\u04261v1-browser.mjs`.

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | **MÉDIO** | Texto promete anonimato que o código não entrega (regra L6). A /privacidade/ diz «por isso esses números não se ligam a você» e o aviso diz «sem identificar você». Mas cada `POST /api/rum` passa pelo registo técnico do servidor (IP + horário + página, poucos dias; o próprio item anterior da /privacidade/ o declara), e a linha guarda `dia` + `hora` cheia + `rota` + `navegador` + `so` + `movel` + `id` monotónico (ordem de inserção). Enquanto esse registo existir, o n-ésimo POST da hora H no registo ↔ n-ésima linha com `hora=H` (e, com pouco tráfego, basta hora+navegador+SO). **Veredito E: pseudónimo, não anonimizado.** O texto também não diz que dia e hora ficam guardados. | `03-rum-texto-pseudonimo.diff` |
| 2 | **MÉDIO** | Endpoint público sem teto global, e limite por endereço IPv6 completo. 40 endereços do mesmo /64 → 40/40 aceites (`sondas-http.txt` C2). Uma ligação IPv6 recebe um /64 (2^64 endereços), por isso um só aparelho escreve sem limite: o disco do rum.sqlite cresce sem teto (90 dias de retenção) e o mapa do throttle também (o `MAX_KEYS` só despeja chaves expiradas). | `02-rum-cota-ipv6.diff` |
| 3 | MENOR | Suíte do autor não cobre o `rum.js`: os 6 mutantes do cliente (enviar sem consentimento, medir sem consentimento, «nao» conta como sim, recusa não gravada, marcas não apagadas) e mais 3 do servidor (purga não agendada, `primeiraDoDia` truthy, corpo chunked > 2 KiB) **sobreviviam**. | `01-rum-testes-mutantes.diff` |
| 4 | MENOR | Corpo só com `{"consentimento":"rum-v1"}` grava uma linha com todas as métricas a null (lixo infla `n`/`eventos`). Sugestão: exigir pelo menos 1 métrica não nula. | — |
| 5 | INFO | O que foi dito ao operador («a tabela nasce no arranque do servidor») não bate com o código nem com a medição: `rum.sqlite` **não** existe após o arranque (C1 = false). Nasce no 1.º envio. O comentário em `purgeRum` está certo. O comportamento é aceitável; o relato não estava certo. | — |
| 6 | INFO | XFF forjado contorna o limite **só** com acesso direto à porta do app (local: 40/40). Na VPS o app não tem porta pública (`compose.vps-caddy.yaml`: `ports: !reset []`), e o Caddy v2 por omissão não confia no XFF do cliente. O Caddyfile não está no repo, por isso isto fica INCONCLUSIVO para produção. | — |
| 7 | INFO | Host forjado + Origin forjado → 204. Só um cliente que não é navegador consegue forjar o Host, e o mesmo cliente poderia forjar qualquer coisa. O impacto é poluir métricas, e o achado 2 limita-o. | — |
| 8 | INFO | O clique em «Permitir» entra no INP da própria página (observer `buffered`, `durationThreshold: 40`); o `inp` guardado é o máximo, não o p98. O dia do DAU é local no cliente e Brasília no servidor. Com CGNAT móvel, 30 envios/10 min por IP podem descartar dados legítimos. | — |
| 9 | INFO | `rum.js` não carrega em /privacidade/ e /termos/ (nem antes nem agora), por isso `privacidade`/`termos` em `RUM_ROTAS` nunca chegam. A violação de CSP `style-src-elem inline` em /privacidade/ é **pré-existente** (`<style>` no legal.php em 1de30fac) e não é do RUM. | — |
| 10 | INFO | O patch 03 muda o texto do `rum.js`: subir `?v=20261220.1` no page.php ao aplicar. O exportador avisa `copy(.../preview//assets/)` (linha 60). Visto também neste build; a base não foi verificada. | — |

## Vereditos A–H

**A. Sem consentimento nada é medido nem enviado: REFUTADO (não há defeito).** Chrome headless real, sonda injetada antes de qualquer script (conta `PerformanceObserver` criados pelo rum.js pela pilha e embrulha o `sendBeacon`):
```
A /entrar/ sem escolha        {"obsRum":0,"beacons":[],"csp":[],"cls":0,"ls":{"rum":null,"dia":null},"banner":true}
A pedidos de rede a /api/rum sem escolha   []      A linhas no rum.sqlite  0
+ após «Permitir» (na página) {"obsRum":5,...}     + envio ao sair do /entrar/  {"linhas":1}   ← controlo positivo
```
No servidor: sem consentimento, versão errada, `consentimento` objeto e JSON inválido dão 400, sem linha (suíte do autor + `sondas-http.txt` C1).

**B. Opt-out: REFUTADO (não há defeito).** «Agora não» → `opy-rum=nao`, 0 linhas ao navegar. Em Configurações (conta sintética, interruptor marcado = consentiu), desligar na própria página e depois sair → `linhasNovas: 0`, `opy-rum-dia` = null. A remoção das marcas `opy-rum-dia`/`opy-rum-saida` e o «outro separador retirou» ficam provados em vm pelos testes do patch 01. Limitação: o controlo positivo do envio foi no /entrar/, não repetido no /configuracoes/.

**C. PII: REFUTADO quanto ao que é gravado; CONFIRMADO-defeito quanto ao limite (achado 2).** 16 corpos hostis: campos extra (e-mail, userId, username, ip, cookie, url de mídia), rota `/perfil/MARCA…`, rota objeto, strings/arrays/objetos/booleanos nas métricas, 1e308, -0, 1e-300, 1e21, 2^53, `__proto__` em 3 níveis, JSON com 900 níveis, 4 content-types e sem content-type, UA com e-mail. Resultado: 14 linhas, só as 17 colunas previstas, rotas só `home`/`outra`. Procurar `MARCA`, `example.invalid`, `198.51.100`, `192.0.2`, `127.0.0.1`, `Mozilla`, `SM-A146M`, `perfil`, `opy_visitor` e `api/media` nos bytes de `rum.sqlite`+`-wal`+`-shm` → `[]`. XFF: achado 6. Mapa do throttle: achado 2.

**D. Origin: REFUTADO para navegadores.** Outro site, sem Origin, `null` e `host.atacante` → 403. Host+Origin forjados → 204 (achado 7, INFO).

**E. Retenção: REFUTADO quanto ao código; CONFIRMADO-defeito quanto ao texto (achado 1).** Num servidor a correr, semeadas 1 linha de 91 dias e 1 de 89: 2 linhas → **1** aos 156 s, sem erro. O `setInterval(purgeMedicao, 3600_000)` existe e o patch 01 testa-o. A fronteira 90 d ± 1 h está certa. «90 dias», «sem conta» e «como retirar» batem com o código. **Palavra a usar: «pseudônimo» (pt-BR) / «pseudónimo», nunca «anonimizado».** O «anonimizado» só seria defensável se o `/api/rum` saísse do registo de acesso do Caddy (`skip_log`, do lado do operador) e o `id` deixasse de seguir a ordem de envio. Mesmo assim, com pouco tráfego, hora+rota+navegador+SO continua a ser quase-identificador.

**F. CLS/CSP/peso: REFUTADO (não há defeito).** CSP real da resposta: `style-src 'self'`. O banner tem os estilos aplicados por CSSOM (`position: fixed`, `bg rgb(43,35,32)`, 8 px do fundo, 177 px de altura), 0 violações de CSP vindas do banner e CLS 0 no /entrar/ e no /privacidade/. Sem consentimento, o rum.js cria 0 observers; só regista 2 listeners e o banner.

**G. Mutantes: 27 (21 no servidor, 6 no cliente). Na 1.ª ronda o S19 não casou por CRLF; a 2.ª ronda aplicou os 27.** Suíte do autor: 17 mortos, **10 sobreviventes** (S10, S11, S16, S20, C01–C06). Com os testes do patch 01: 26 mortos e 1 sobrevivente, o **S10** (teto pelo Content-Length desligado). O S10 é **equivalente**: o teto em streaming dá o mesmo 413. Detalhe em `mutantes-2.txt` (a 1.ª ronda está em `mutantes.txt`).

**H. Suíte:** `node --test tests/opy/rum.mjs` → 7/7 verdes (`suite.txt`). Com os 3 patches: 23/23 verdes (`suite-com-patches.txt`). Sem os fixes, os 4 testes novos dos patches 02/03 ficam **vermelhos** (4/4).

## Patches (aplicam com `git apply` sobre acc1c218, independentes entre si)

- `01-rum-testes-mutantes.diff`: só testes, `tests/opy/rum-cliente.mjs` (o rum.js real num vm com DOM mínimo, 7 testes) e `tests/opy/rum-validador.mjs` (5 testes). Verdes sobre acc1c218; matam C01–C06, S11, S16 e S20.
- `02-rum-cota-ipv6.diff`: em `rum.mjs`, `chaveIp()` agrupa IPv6 por /64 (forma curta e longa, `::ffff:` → IPv4) e há um teto global `RUM_MAX_POR_HORA = 2000` linhas/hora (→ 429, `Retry-After: 3600`; o operador calibra o número), com `maxPorHora` injetável. Traz `tests/opy/rum-cota.mjs` (2 testes, vermelhos antes e verdes depois).
- `03-rum-texto-pseudonimo.diff`: muda o texto da /privacidade/#desempenho (diz que guarda dia e hora cheia, chama os números de «pseudônimos (e não anônimos)» enquanto os registos técnicos existirem e diz que não se cruzam) e o do aviso («sem conta e sem guardar IP ou identificador»). Traz `tests/opy/rum-texto.mjs` (2 testes, vermelhos antes e verdes depois). O texto exato é uma proposta, e o operador decide (L6).
