# UTAC042.6.1 — Validador adversarial, ronda 5 (PR #30, 0fe862c6)

- **Alvo:** `origin/utac042.6/rum` HEAD `0fe862c6` (patches 11 e 12 da R4 + `rum.js?v=20261220.4` + bundle do /entrar/ regenerado). O ramo contém a `origin/main` `f842df8c` (PR #34) via o merge `46bdbb63`. `git apply --check -R` dos diffs 11+12 da R4 contra 0fe862c6 passa: foram aplicados **sem alterações**. O alvo não mudou durante a R5 (fetch no fim: `0fe862c6`; main `f842df8c`).
- **Setup:** worktree `wt-utac042.6.1-val5` detached em 0fe862c6. node_modules copiados com `robocopy /E /XJ` (1561 + 123 ficheiros, 0 reparse points). Export com `C:\tools\php\php.exe scripts/export-opy-preview.php` (PHP 8.2.36), como no CI. No fim: `git status` limpo → apaguei só o link de ficheiro `tests/node_modules` (`SymbolicLink`, `[System.IO.File]::Delete`) → `git worktree remove --force` → `prune`. node_modules real intacto (1561/1561, 123/123); 0 diretórios reparse point no worktree antes da remoção.
- **Servidores:** um servidor fresco por caso HTTP/Chrome, pasta `dados-N`/`http`/`backup` nova e vazia, portas 8171–8191, `OPY_STORAGE_ENGINE=sqlite`, segredo aleatório só no env. Só a sonda da cota reinicia sobre a mesma pasta (como na R3/R4). Dados sintéticos (`@example.invalid`, 203.0.113.x, 2001:db8::, 10.x em processo). Todos parados por PID (saídas com `SIGTERM`); no fim nada escuta em 8160–8199 e não sobra `node`/Chrome headless meu. Não toquei em produção, VPS nem GitHub; sem commits.
- **Ambiente:** Windows 11, Node 24.14.1 (CI: Node 22), Chrome + puppeteer-core 26.3 a 412×915 isMobile/hasTouch.
- **Evidência nesta pasta:** navegador `browser-teclado.txt`, `browser-rato.txt`, `browser-textos.txt`, `browser-*-com-patch13.txt`, `browser-rato-mutante-N02.txt` (`browser-teclado-tentativa1.txt`: 1.ª execução, contagem de linhas sem delta — substituída, mantida por transparência); patch 12 `sondas-r5-wal*.txt`, `sonda-purga-http-{sem,leitor}.txt`; regressão `sondas-http.txt`, `sondas-cota.txt`, `sonda-429-ip.txt`, `sondas-unidade.txt`, `purga-timer.txt`, `backup-restauro.txt`, `readme-tar.txt`, `gates.txt`; mutantes `mutantes.txt` (+`mutantes-w07.txt`), `mutantes-com-patch13.txt`, `mutantes-com-patch14.txt`; suítes `suite-*.tap`; scripts `mutar5.mjs`, `sondas-r5-wal.mjs`, `sonda-purga-http.mjs`, cópias da R4 sem alterações, `..\tools\u04261v5-foco.mjs`; controlos `raiz-46bd\` (rum.mjs de 46bdbb63, sem o 12) e `raiz-w07\` (mutante W07).

## Achados

| # | Sev. | Achado | Patch |
|---|------|--------|-------|
| 1 | MENOR | **Defeito real (toque/rato), introduzido pelo 11: a página salta para o fim.** Reabrir o aviso no rodapé, subir com o aviso aberto (é `position:fixed`) e tocar numa opção: o `invocador.focus()` faz scroll até ao rodapé — `browser-rato.txt` M3: `scrollY` **0 → 2127**. No toque o Chrome dá foco ao botão, por isso `comFoco` é true também sem teclado. O consentimento fica certo (`nao`, 0 linhas); só a posição salta. Exige a sequência reabrir → afastar-se → escolher; teclado não é afetado. | `13` |
| 2 | MENOR | **Só lacuna de testes (não é defeito no HEAD): 4 mutantes reais sobrevivem no código do 11 e do 12.** **N02/N05** (devolver o foco sem verificar se estava no aviso): no Chrome, com o foco no campo de utilizador e um clique que não dá foco (como o toque do Safari iOS), o foco é roubado para o rodapé e a página salta 96 → 2127 (`browser-rato-mutante-N02.txt` M4); no HEAD o foco fica no campo (M4). **W06** (`n > 1`: a purga de 1 linha não trunca). **W07** (checkpoint antes do DELETE): os bytes purgados ficam no **rum.sqlite** até ao checkpoint seguinte (`sondas-r5-wal-mutante-W07.txt` W1 `"db":true`) — o teste da R4 faz um PASSIVE depois da purga e esconde-o. | `13` (mata os 4) |
| 3 | INFO | **Leitor aberto no instante da purga.** Com um leitor noutro processo em transação de leitura (ex.: `rum-analise.mjs` a meio), o `TRUNCATE` devolve `busy:1` sem exceção e sem bloquear (2,1 ms; o `DatabaseSync` tem busy timeout 0). Os envios continuam 204. Mas os bytes purgados ficam no rum.sqlite/-wal até à próxima purga **que apague linhas** ou até ~1000 frames do WAL (`sondas-r5-wal.txt` W2: 482 envios; `sonda-purga-http-leitor.txt`: `"wal":true` depois da purga real dos 150 s). Sem leitor, o caminho real fica limpo (`sonda-purga-http-sem.txt`: `db false, wal false`). Janela rara (o leitor demora ms e só o operador o corre); o «apagados em 90 dias» vale no banco lógico. | `14` (opcional) |
| 4 | INFO | 1.º aviso escolhido por teclado: o foco vai para o `<body>` e o Tab seguinte leva a «Ir para o conteúdo» (K0n/K0s). É o desenho do 11: o aviso é o último na ordem de Tab, por isso é a volta natural. `scrollY` 2127 → 2127, sem salto. | — |
| 5 | INFO | «Agora não» → «(ligar)» → «Permitir» **na mesma página**: essa página não envia (`enviado=true` desde o «Agora não»; K2: 0 beacons, 0 linhas); a página seguinte envia (K3: 1 beacon, 1 linha). Mede-se menos, nunca mais (igual ao C5 da R4). | — |
| 6 | INFO | Herdados sem mudança: a /privacidade/ e a /termos/ não carregam o rum.js (R4 #6); o único `console.error` é a CSP a bloquear o `<style>` inline do `legal.php` na /privacidade/ (R4 #7, pré-existente; `cspRum: []`, 0 `pageerror`); R4 #8. O `dist` serve `rum.js?v=274d829006` (hash do export); o `?v=20261220.4` ×2 do page.php é a convenção da fonte. | — |

## Vereditos 1–5

**1. Patch 11 no Chrome real (412×915, só teclado): CUMPRE** (com o achado 1 no toque e o INFO 4). Servidor fresco por execução; linhas contadas por delta de cada caso.
```
K1  «nao»: 19 Tabs até ao rodapé → Enter → {"avisos":1,"ls":"nao"} · foco {"texto":"Agora não","noAviso":true,"focusVisible":true}
    aria-describedby dos 2 botões → "opy-rum-aviso-texto" (existe, dentro do aviso, id único)
    a11y «Agora não» {"role":"button","description":"Podemos medir a velocidade do Etnias neste aparelho? … Apagamos em 90 dias. Saiba mais"} · «Permitir» idem
K1a Enter «Agora não» → foco {"id":"opy-rum-rodape","texto":"Medição de desempenho: desligada (ligar)","focusVisible":true} · ls "nao" · scrollY 2127→2127 · beacons 0 · linhas novas 0
K2b página nova «nao»: (ligar) → 1 Tab → «Permitir» → foco no rodapé «…ligada (desligar)» · ls "sim:rum-v1"
K2c Enter no rodapé → «desligada (ligar)», ls "nao", foco fica · K2d Enter → aviso de novo, foco «Agora não» · K2e Tab+Enter → «ligada (desligar)», foco no rodapé
K3  página nova «nao»: (ligar) → Tab → «Permitir» → foco no rodapé · beacons ao sair 1 · linhas novas 1 (entrar)  ← controlo positivo
K0n/K0s 1.º aviso: 21/22 Tabs → Enter → ls nao / sim:rum-v1 · scrollY 2127→2127 · foco BODY (não o rodapé) · sem exceção
rato/toque (browser-rato.txt): M1n 1.º aviso, toque «Agora não» scrollY 0→0 · M1s toque «Permitir» a meio 700→700 · foco BODY
    M2 toque (ligar) → toque «Permitir»: foco no rodapé (focusVisible false), 2127→2127, 1 beacon, 1 linha
    M3 toque (ligar) → sobe ao topo → toque «Agora não»: scrollY 0 → 2127  ← achado 1
    M4 foco no campo + clique sem foco em «Permitir»: foco continua em #login-username, 96→96, ls sim:rum-v1
    M5 rato real (page.click): foco volta ao rodapé, 2127 (já estava lá)
CLS 0 e clsRum 0 em todos os passos · cspRum [] · pageerror nenhum · servidor sem erros
```
**Textos (L6), a partir de `browser-textos.txt`.** O rum.js servido é igual ao ficheiro.

| Texto servido | Comportamento medido |
|---|---|
| Rodapé «…: ligada (desligar)» | Desliga logo: `nao`, 0 beacons (K2c). Foco fica no rodapé. |
| Rodapé «…: desligada (ligar)» | Reabre o aviso sem gravar nada; o foco vai para «Agora não»; depois da escolha volta ao rodapé (K1a, K2b, K3). |
| Aviso «… sem conta e sem guardar IP ou identificador. Apagamos em 90 dias.» (agora também como descrição a11y dos botões) | Purga 90 d (E: 156 s → 1); com o 12 os bytes saem também do -wal (veredito 2), salvo o INFO 3. |
| /privacidade/ «tocar em «Permitir» no aviso de medição (ou ligar em Configurações…)» | São os únicos caminhos para consentir (K1–K3, M2). |
| /privacidade/ «retirar … no mesmo lugar ou, sem conta, no rodapé da página de entrada («Medição de desempenho»): o envio para na hora» | K1a/K2: 0 beacons na própria página. |
| /privacidade/ «ao sair de cada página» / «apagados em 90 dias» | Vale onde o rum.js carrega (INFO 6) / veredito 2 e INFO 3. |

**2. Patch 12 (`wal_checkpoint(TRUNCATE)` na purga): CUMPRE** (com o INFO 3).
```
sondas-r5-wal.txt, ciclo real sem nenhum checkpoint da sonda          HEAD 0fe862c6              controlo + 46bdbb63 (sem 12)
  W1 purga h (apaga A)                                                 db false wal false wal 0 B  db false wal TRUE
  W1 B vivo (controlo +)                                               db true  wal true          wal true
  W1 purga h+1 (apaga B), logo a seguir                                db false wal false wal 0 B  db false wal TRUE
  W2 leitor noutro processo, purga                                     60 apagadas, sem exceção, 2,1 ms; TRUNCATE {"busy":1,"log":5,"checkpointed":0}
     5 envios com o leitor aberto                                      204 ×5
     depois do leitor sair / purga n=0                                 db TRUE (até 482 envios → checkpoint automático)  ← INFO 3
  W3 purga sem rum.sqlite                                              [0, []] (nada criado) · purga sem nada a apagar: -wal 24752→24752 B
  pastas apagadas sem EBUSY                                            {"apagadas":true,"erro":null}
sonda-purga-http (servidor real, temporizador aos 150 s; 300 linhas de 95 d semeadas; envios 138→166 s)
  sem leitor:  204 ×708, 0 outro · linhas novas 708 = 708 · velhas 0 · marca: db false, wal false · stderr nenhum
  com leitor (transação 138→162 s, outro processo) + rum-analise.mjs ×63 (0 falhas):
               204 ×496, 0 5xx · linhas novas 496 = 496 · velhas 0 · marca: db false, wal TRUE · stderr nenhum (sem «ERRO 503 limpeza RUM»)
```
Criação preguiçosa intacta: `purga-timer.txt` (165 s → `[]`; o 1.º envio cria o rum.sqlite), `sondas-unidade.txt` B (`[0,false]`), `sondas-http.txt` C1 (`false` após o arranque).

**3. Regressão R1–R4: sem regressão.**
```
consentimento: semConsent 400, consentimentoObjeto 400 · PII nos bytes (banco+WAL+SHM): [] (C1; cota vivo e parado)
Origin outro/sem/null/sufixo 403; Host vazio 403 (Host+Origin forjados 204, INFO R1) · 2048 B 204 / 2049 B 413
por IP: 30×204 + 429/RA600 · /64: 30/40 · mesmo IP real 31× → 429 · teto: 1999+1 = 2000; 2001.ª e 2002.ª 429/RA3600; reinício na mesma hora 5× 429/RA3600, 2000 linhas
purga 90 d: E 156 s → 1 linha (91 d sai, 89 d fica)
backup (opy-backup.sh `--exclude='rum.sqlite*'`, GNU tar 1.35 e bsdtar 3.8.9 executados): membros com «rum.sqlite» só ["forum.sqlite"] (substring), nada mais em falta
  restauro: health 200, login 200 / senha errada 401, rum.sqlite só no 1.º envio [true,1]
README linha 99 (GNU tar 1.35, opções literais): ./community.sqlite(-wal) ./forum.sqlite ./payments.sqlite ./shipping.sqlite ./session-secret ./media-x.bin ./video-jobs/ — sem rum.sqlite*
page.php: rum.js?v=20261220.4 ×2 · gerar-entrar-bundle --verificar: igual/igual exit 0 · preview.js blob 394 852 B, folga 5 148 B (inalterado 46bdbb63→0fe862c6)
sw.js = origin/main (v65), IGUAL · origin/main f842df8c contido no HEAD
```

**4. Mutantes:** 21 contra o HEAD, cada um contra os 14 `tests/opy/rum*.mjs` (+ gate do bundle no do page.php). Ficheiro restaurado depois de cada um; `git status` limpo. Depois re-corri com o 13 e com 13+14.

| ID | Mutante | HEAD | com 13 | com 14 |
|---|---|---|---|---|
| N01 | rodapé não fica como invocador | morto | morto | — |
| N02 | foco devolvido sem verificar `comFoco` | **vivo** (real: rouba o foco no Chrome) | morto | — |
| N03 | invocador não é limpo | equivalente (só o rodapé reabre e redefine-o) | equivalente | — |
| N04 | `comFoco` calculado depois do `remove()` | morto | n/a (texto mudou) | — |
| N05 | `comFoco = !!b` | **vivo** (= N02) | morto | — |
| N06 | `aria-describedby` com id errado | morto | morto | — |
| N07 | sem `aria-describedby` | morto | morto | — |
| N08 | `<p>` sem id | morto | morto | — |
| N09 | só «Agora não» tem descrição | morto | morto | — |
| N10 | foco salta para o rodapé no 1.º aviso | morto | morto | — |
| N11 | invocador limpo antes do focus | morto | morto | — |
| N12 | sem devolução do foco | morto | morto | — |
| W01 | sem `wal_checkpoint` | morto | morto | morto |
| W02 | TRUNCATE → PASSIVE | morto | morto | morto |
| W03 | TRUNCATE → RESTART | morto | morto | morto |
| W04 | TRUNCATE → FULL | morto | morto | morto |
| W05 | TRUNCATE incondicional | equivalente (só custo; é o patch 14) | equivalente | — |
| W06 | `n > 1` (purga de 1 linha não trunca) | **vivo** | morto | n/a |
| W07 | checkpoint antes do DELETE | **vivo** (real: bytes no rum.sqlite) | morto | n/a |
| W08 | `.get()` → `.run()` | equivalente | equivalente | equivalente |
| P01 | `?v=` antigo no ramo do /entrar/ | morto (gate do bundle «DIFERENTE») | n/a | — |
| T01 | [13] `preventScroll: false` | — | morto | — |
| T02 | [13] `preventScroll: true` | — | morto | — |
| T03 | [13] `teclado` lido depois do `remove()` | — | morto | — |
| T04 | [13] sem try/catch no `:focus-visible` | — | morto | — |
| T05 | [13] `:focus` em vez de `:focus-visible` | — | morto | — |
| U01 | [14] volta a `if (n > 0)` | — | — | morto |
| U02 | [14] condição errada | — | — | morto |

**HEAD: 21 mutantes → 14 mortos (13 pela suíte, 1 pelo gate do bundle), 4 vivos reais (N02, N05, W06, W07), 3 equivalentes (N03, W05, W08).** Com o 13: os 4 vivos e os 5 novos (T01–T05) morrem; ficam só os 3 equivalentes. Com o 14: U01/U02 morrem.

**5. Suítes** (isoladas, depois do export PHP, sem nada meu a correr):

| Âmbito | Resultado |
|---|---|
| `rum*.mjs` no HEAD | **47/47** |
| Suíte completa no HEAD | 388 · **375** pass · 4 fail · 8 todo · 1 skip |
| HEAD + 13 (rum) | 52/52 |
| HEAD + 13 + 14 | rum **53/53** · completa 394 · 381 · 4 |

As 4 falhas são sempre o conjunto conhecido da base (Fotógrafos fluxo completo, multistore-full-e2e, Pagamentos 2.0 fluxo completo, shipping-multistore). A 5.ª que o autor viu («E2E upload fragmentado», instável) passou nesta execução. **Nenhuma falha fora do conjunto conhecido.**

## Patches (sobre 0fe862c6; `git apply --check` ok sozinhos e juntos) — NÃO aplicados

| Patch | Ficheiros | Vermelho antes | Verde depois |
|---|---|---|---|
| `13-rum-foco-sem-salto-e-testes-r5.diff` | `preview/rum.js` (+4/−1): lê `:focus-visible` antes de remover o aviso (com try/catch) e devolve o foco com `focus({ preventScroll: !teclado })`. Com teclado o rodapé vem para a vista; com rato/toque não há salto. `preview/page.php` `rum.js?v=.4→.5` ×2; `entrar.js`/`entrar.css`: só o cabeçalho regenerado (`--verificar` igual). Novo `tests/opy/rum-validador-r5.mjs`, 5 testes: sem salto com rato/toque; scroll com teclado; foco que saiu do aviso não é roubado; sem `:focus-visible` não rebenta; purga de 1 linha sem bytes no banco nem no -wal sem checkpoint do teste. | 2/5 (`patch13-vermelho-antes.txt`); os outros 3 fixam N02/N05/W06/W07 | rum 52/52. Chrome (`browser-*-com-patch13.txt`): M3 **0→0**; M2 2127→2127 com foco no rodapé; M4 foco fica no campo; teclado K1a/K2b/K3 com foco no rodapé (`focusVisible:true`); K3 1 beacon e 1 linha; CLS 0; CSP 0; 0 pageerror. |
| `14-opcional-info-truncate-em-todas-as-purgas.diff` | **opcional (INFO 3).** `purgeRum`: `wal_checkpoint(TRUNCATE)` em todas as purgas horárias, não só quando `n > 0`. Se um leitor bloqueou o da hora h, o da hora h+1 repete-o. Com o -wal vazio é quase grátis. Novo `tests/opy/rum-validador-r5-leitor.mjs`: leitor aberto na purga → a purga seguinte (n=0) limpa o banco e o -wal. | sim (`patch14-vermelho-antes.txt`: «bytes das linhas purgadas no rum.sqlite») | rum 53/53 (com o 13); `sondas-r5-wal-com-patch14.txt` W2: depois da purga n=0, `db false, wal false, 0 B`. Muda de propósito uma coisa: a purga sem linhas também trunca o -wal (W3: 24752→0 B). Suíte completa 394 · 381 · 4. |

**Pesquisa de cookies e segredos nesta pasta** (123 ficheiros, incluindo os binários dos `dados-N`; repetida depois de escrever o relatório):
- cookie `id.13d.uuid.64hex`: **0**
- `OPY_SESSION_SECRET=<valor>`: **0**
- hex de 64 em qualquer ficheiro: **0**. Havia 3 num campo `"hash"` do `community.sqlite-wal` da conta sintética do `backup-restauro`. Não eram valores de cookie, mas apaguei `backup/`; o resultado está em `backup-restauro.txt`.
- ficheiros `*secret*`: **0**

Há 1 só resultado de texto, e não é um valor: a isca sintética `opy_visitor=MARCACOOKIE` no `sondas-http-r1.mjs`. **Total de valores reais: 0.**

## Veredito global: **APROVADO** (nenhum GRAVE nem MÉDIO aberto)

Os patches 11 e 12 cumprem no Chrome real só com teclado (foco volta ao rodapé com o estado novo, descrição a11y = texto do aviso), nas sondas de remanência (controlo positivo sem o 12) e no caminho real do temporizador com envios e leitores concorrentes (0 exceções, 0 envios perdidos, 0 5xx). A regressão R1–R4 está limpa.

Ficam 2 MENOR:
- **#1** é um defeito real, mas raro, para toque/rato: salto de página depois de reabrir o aviso e afastar-se.
- **#2** é só uma lacuna de testes: 4 mutantes reais vivos.

O patch 13 fecha os dois. O patch 14 é opcional e fecha o INFO 3.
