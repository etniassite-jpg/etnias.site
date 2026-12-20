# UTAC042.6.1 — Validador adversarial, ronda 2 (PR #30, d178882d)

- Alvo: `origin/utac042.6/rum` HEAD `d178882d` (anterior `acc1c218`, base `1de30fac`). Worktree próprio `wt-utac042.6.1-val2`, detached. Os node_modules foram copiados (preview, tests, scripts/gerar-entrar-bundle), sem nenhuma junction (0 reparse points). O worktree já foi removido.
- Corri um servidor fresco por caso (pasta `dados-N` nova, porta 8161–8170, `OPY_STORAGE_ENGINE=sqlite`, segredo aleatório) e usei só dados sintéticos (`@example.invalid`). Não toquei em produção, na VPS nem no GitHub. Os servidores estão parados: nada escuta em 8160–8175.
- Evidência em bruto nesta pasta: `suite.txt`, `sondas-cota.txt`, `sondas-unidade.txt`, `browser.txt`, `browser-patch04.txt`, `sondas-http.txt`, `mutantes-final.txt`, `mutantes-com-patch07.txt`. Scripts: `sondas-cota.mjs`, `sondas-unidade.mjs`, `mutar2.mjs`, `mutar2-sub.mjs`, `..\tools\u04261v2-browser.mjs`, `..\tools\u04261v2-rodape.mjs`, e o `..\u04261v1\sondas-http.mjs` da R1, sem alterações.

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | **MÉDIO** | **Quem não tem conta não consegue retirar o consentimento.** O banner aparece também no /entrar/. Quem toca «Permitir» sem conta passa a enviar a partir do /entrar/ (controlo positivo: 1 linha). O único interruptor está em Configurações, e `/configuracoes/` sem sessão vai para `/entrar/?next=%2Fconfiguracoes%2F`, sem interruptor (`browser.txt`, linha «3 sem conta»). A /privacidade/ não carrega o rum.js, e o banner não volta porque `opy-rum` já está gravado. A única saída é apagar os dados do site no navegador. O texto aprovado diz «que você pode retirar a qualquer momento no mesmo lugar», e o código não o cumpre para esta classe de pessoas (regra L6; LGPD art. 8 § 5: revogação «por procedimento gratuito e facilitado»). | `04` (código), `05` (texto, precisa do OK do operador porque mexe em texto aprovado) |
| 2 | MENOR | O patch 03 só ficou aplicado em metade dos sítios. O aviso deixou de dizer «sem IP», mas o **interruptor de Configurações** continua a dizer «(sem conta, **sem IP**, apagado em 90 dias)». O pedido leva o IP ao registo técnico do servidor: o que não acontece é guardar o IP junto dos números. Tem também «Desligar **pára**» (em pt-BR é «para»). | `04` |
| 3 | MENOR | O teto global vive só em memória. Reiniciar o app (deploy ou queda) na mesma hora abre outra cota inteira: medi 2000 linhas, reiniciei, mandei mais 5 e ficaram **2005 linhas na mesma hora** (`sondas-cota.txt` 1b). Se o relógio recuar, o contador também zera. Quem está de fora não consegue provocar um reinício, por isso o impacto é baixo. | `06` (a cota parte da contagem do banco, `WHERE hora = ?`, que tem índice) |
| 4 | MENOR | Os testes do patch 02 deixavam vivos 4 mutantes reais: **N04** (a cota nunca reabre na hora seguinte, o que deixa o /api/rum mudo para sempre depois das primeiras 2000 linhas, até ao próximo reinício), **N06** (o teto 2000 não está fixado em teste), **N07** (`::ffff:IPv4` deixa de voltar a IPv4) e **N09** (o `::` não é expandido; o endereço canónico `2001:db8::N` dá uma chave por endereço dentro do mesmo /64, ou seja, o limite é contornado). | `07` (só testes) |
| 5 | MENOR | **Cópias de segurança.** O `deploy/opy/backup/opy-backup.sh` faz todos os dias o `tar` do volume `/data` inteiro, que inclui o `rum.sqlite` (`OPY_LOCAL_DATA_DIR: /data`), cifra-o (AES-256) e envia-o para o Vercel Blob, onde fica 14 dias. A frase «ficam só no servidor do Etnias, sem serviços de terceiros, e são apagados em 90 dias» não é literal: há uma cópia cifrada num terceiro e o prazo real é até 90 + 14 dias. A lacuna é geral (a /privacidade/ não fala de backups para nenhum dado), mas para o RUM o texto faz uma promessa explícita. | sem patch. O operador escolhe: `--exclude='./rum.sqlite*'` no tar, ou ajustar o texto |
| 6 | INFO | O mapa do throttle é limitado pelo número de /64 que o cliente controla numa janela de 10 min, e o `MAX_KEYS` não é teto para chaves vivas. Com 60 000 /64 (um /48) o custo por pedido subiu de 0,08 ms para 2,2–2,5 ms, porque o `note()` varre o mapa inteiro (`sondas-unidade.txt`). O código é pré-existente em `throttle.mjs` e os outros endpoints ainda usam o IPv6 completo. Fica fora do âmbito. | — |
| 7 | INFO | Casos-limite do `chaveIp`: `::ffff:0102:0304` (hex), `::1.2.3.4` e `g::1` colapsam em `0:0:0:0::/64`, o que é mais restritivo e não contorna o limite. `1.2.3.4:5678` vira `1:5678::/64`. `001.002.003.004` dá uma chave diferente de `1.2.3.4`, e `lixo` dá uma chave própria. Tudo isto só é alcançável com XFF forjado na porta direta (achado 6 da R1). | — |
| 8 | INFO | O `?v=20261220.2` está nos 2 ramos do page.php, mas o HTML servido não o usa. O exportador reescreve para um hash de conteúdo (`/assets/rum.js?v=8da9ddd38c` em /entrar/, / e /configuracoes/), e o rum.js servido é igual ao ficheiro novo (`true`). O `?v=` manual é cosmético. O mutante N16 (1.º ramo) só é apanhado pelo `gerar-entrar-bundle --verificar`; no 2.º ramo seria equivalente. | — |
| 9 | INFO | `preview.js` (blob git): **394 852 B** no HEAD, contra 394 811 em 1de30fac (+41 B do gancho `OpyRum.renderSettings`, sem alteração desde acc1c218). Folga ao gate de 400 000 B: **5 148 B**, e não 5 189. | — |
| 10 | INFO | Com ~67 IPv4 ou /64 esgota-se a cota de 2000/h. As métricas legítimas perdem-se no resto da hora e a poluição fica limitada. É o compromisso decidido pelo operador. O aviso («Só tempos de carregamento e de resposta») resume e deixa de fora rota, navegador/SO, contagens de mídia e a 1.ª do dia (estão em «Saiba mais»). A /privacidade/ não diz «se é celular» (coluna `movel`, derivada do UA). | — |

## Vereditos 1–5

**1. Patch 02: CUMPRE, com as ressalvas 3, 4 e 6.**
```
1 corpos inválidos antes (não contam no teto)   {"400":60}
1 2000 válidos (100 IPv4 × 20)                  {"204":2000}     linhas 2000
1 2001.ª linha, IP novo                         {"s":429,"ra":"3600"}   2002.ª IPv6 novo → 429/3600   linhas (esperado 2000) 2000
1 inválido depois do teto (continua 400)        {"s":400}
1b após reiniciar, mesma hora: 5 envios         {"204":5}        linhas na mesma hora 2005   ← achado 3
2 30 envios de 7 notações do mesmo /64          {"204":30}  (curta, longa, MAIÚSCULAS, zeros à esquerda, [colchetes], %eth0, "lixo, <ip>")
2 31.º do mesmo /64 (outra notação)             {"s":429,"ra":"600"}    outro /64 → 204
2 15× ::ffff:203.0.113.7 + 15× 203.0.113.7      {"204":30}   31.º (::FFFF:…) → 429/600   IPv4 vizinho 203.0.113.8 → 204
em processo: teto 3/h → [204,204,204,429, fim de h 429, h+1 204]
```
O teto conta só as linhas válidas: 400/403/413 e o 429 por IP não contam. O `cota.n++` vem antes do INSERT, por isso um INSERT que falhe conta à mesma, o que é conservador. O relógio usado é o do servidor e o cliente não o escolhe. Com a sonda R1 C2, 40 IPv6 do mesmo /64 dão **30/40** aceites (antes 40/40).

**2. Patch 03: CUMPRE no aviso e na /privacidade/ servida; FALHA no interruptor (achado 2) e na retirada sem conta (achado 1).** O HTML servido de `/privacidade/#desempenho` traz o texto aprovado: «pseudônimos (e não anônimos)», «dia e a hora cheia», 90 dias, base legal art. 7 I, sem IP/conta/identificador nas linhas (colunas: `id,dia,hora,rota,navegador,so,movel,lcp,fcp,inp,cls,ttfb,nav,primeira_do_dia,midia_pedidos,midia_cache,consentimento`). Não sobra nenhuma frase de anonimato: o único «anonimiz» é o direito do art. 18. O aviso servido diz «sem conta e sem guardar IP ou identificador. Apagamos em 90 dias.» A promessa sobre terceiros e o prazo de 90 dias está no achado 5.

**3. Regressão A–F: continuam REFUTADOS** (`browser.txt`, `sondas-http.txt`):
```
A /entrar/ sem escolha   {"obsRum":0,"beacons":[],"csp":[],"cls":0,...,"banner":true}   rede /api/rum [] · linhas 0
B «Agora não»            obsRum 0, rede [], linhas 0
+ «Permitir» no /entrar/ obsRum 5 → sair: linhas 1
+ controlo positivo NA MESMA ROTA: sair de /configuracoes/ ligado {"linhasSetting":1}
B desligar no interruptor em /configuracoes/ → sair → {"rede":[],"linhasSetting":0,"linhasNovas":0,"ls":{"rum":"nao","dia":null}}
C 16 corpos hostis: 14 linhas, só as 17 colunas; marcas nos bytes banco+WAL+SHM []
D outro Origin/sem/null/sufixo → 403; Host+Origin forjados → 204 (INFO da R1)
E 91 d + 89 d → 1 linha aos 156 s
F CSP style-src 'self'; banner fixed, 0 violações do banner, CLS 0 (a violação `style-src-elem inline` na /privacidade/ é pré-existente)
```

**4. Mutantes: 43 (os 27 da R1 + 16 novos). Suíte do autor (`rum*.mjs`): 36 mortos, 7 vivos.**
- O **S10** é equivalente (R1: o teto em streaming dá o mesmo 413).
- O **N10** (zona `%eth0` não é tirada) é equivalente: a zona vai sempre depois do último grupo e nunca entra nos 4 primeiros, por isso a chave /64 é a mesma.
- O **N16** (`?v=` antigo no 1.º ramo) é morto pelo gate do bundle («DIFERENTE»). No 2.º ramo seria equivalente (hash de conteúdo, achado 8).
- **N04, N06, N07 e N09 ficaram vivos**. Com o patch 07 ficam todos **mortos** (`mutantes-com-patch07.txt`).
- Total com o patch 07: 0 vivos não equivalentes.
- Os 16 novos: N01 teto desligado, N02 contador não sobe, N03 /64 → endereço inteiro, N05 ignora `maxPorHora`, N08 /64 → /128, N11 sem normalizar zeros, N12 off-by-one (2001), N13 aviso volta a «sem identificar você», N14 privacidade volta a «não se ligam a você», N15 deixa de dizer dia+hora (todos mortos), mais N04/N06/N07/N09/N10/N16 acima.

**5. Suíte:** `node --test tests/opy/rum*.mjs` dá **23/23** verdes. `node scripts/gerar-entrar-bundle.mjs --verificar` dá **igual** para `entrar.js` e `entrar.css` (exit 0). Com os patches 04, 05, 06 e 07 aplicados juntos a suíte dá **29/29** (`suite-com-patches.txt`; HEAD sem patches 23/23 no mesmo worktree com node_modules copiado).

## Patches (sobre d178882d; aplicam sozinhos e juntos com `git apply`)

| Patch | Ficheiros | Vermelho antes | Verde depois |
|---|---|---|---|
| `04-rum-retirar-sem-conta.diff` | `preview/rum.js`: botão no rodapé do /entrar/, «Medição de desempenho: ligada (desligar)» / «desligada (ligar)», que chama `escolher()`. Interruptor: «sem conta e sem guardar IP ou identificador; … para». Inclui `tests/opy/rum-retirar.mjs` | 2/2 vermelhos | 25/25. No Chrome real (`browser-patch04.txt`): controlo positivo 1 linha → tocar → `opy-rum=nao`, `dia=null`, CLS 0, 0 CSP → **0 linhas novas** |
| `05-rum-texto-retirar-sem-conta.diff` | `preview/legal.php`: «… no mesmo lugar ou, sem conta, no rodapé da página de entrada («Medição de desempenho»): …». Inclui `tests/opy/rum-retirar-texto.mjs`. **Muda o texto aprovado; precisa do OK do operador (L6).** | 1/1 vermelho | 24/24 |
| `06-rum-cota-sobrevive-reinicio.diff` | `preview/server/rum.mjs`: na mudança de hora, `cota.n = COUNT(*) WHERE hora = h`. Inclui `tests/opy/rum-cota-reinicio.mjs` | 1/1 vermelho | 24/24 |
| `07-rum-testes-cota-r2.diff` | só testes, `tests/opy/rum-cota-r2.mjs` | verde sobre d178882d | mata N04, N06, N07 e N09 |

Nota: o 04 mexe no `rum.js`. O URL servido muda sozinho (hash de conteúdo). Se o autor quiser manter a convenção do `?v=` manual, sobe-o nos 2 ramos e regenera o bundle do /entrar/.

## Veredito global: **REPROVADO** (1 MÉDIO: retirada do consentimento sem conta)

Os patches 02/03 da R1 cumprem o que prometem, e A–F não regrediram. Fecha o MÉDIO com o 04 (e o 05, se o operador aprovar o texto). Os MENOR 2–4 fecham com o 04, o 06 e o 07. O MENOR 5 (backup no Vercel Blob) é decisão do operador.
