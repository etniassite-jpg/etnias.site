# UTAC 042.2 — SEG-1 (verificação do pré-requisito) → **PARAGEM**

Tipo: execução com deploy (A → B → C → D). Tentativa de abertura: 2026-12-18 (hora local).
Estado: **NÃO ABERTO**. O pré-requisito declarado no enunciado falhou e o enunciado manda
PARAR e reportar — não abrir o 042.2 sobre diagnóstico não assinado.

Nenhum ficheiro de código tocado, nenhum commit, nenhum deploy, nenhum ficheiro de produção alterado.
`git diff HEAD` = 0; `git status --porcelain` = só os 8 logs do 042 (untracked, como já estavam).

## 1. Baseline (reconfirmado, SEG-1)

| Item | Esperado | Medido | Como |
|---|---|---|---|
| Repo / working dir | `.../etnias-site-review-v2/etnias.site` | igual | `pwd` |
| `origin/main` | `108d3f22` | `108d3f22` (fetch feito, sem novidade) | `git fetch origin && git log --oneline -1 origin/main` |
| Produção | commit `108d3f22` | coerente com o 042 (não re-medido: nenhum deploy houve) | — |
| Árvore de trabalho | limpa | 8 logs `_logs/UTAC042_*.md` untracked; `git diff HEAD` = 0 | `git status --porcelain` |

## 2. Pré-requisito do enunciado — item a item

> "UTAC 042 fechado formalmente (7 R18 respondidas + 8 logs `_logs/UTAC042_*.md` commitados com
> `[skip actions]` + run 50428449176 aprovada). Se o 042 ainda não estiver fechado, PARAR e reportar."

| # | Requisito | Estado medido | Evidência |
|---|---|---|---|
| P1 | 8 logs `_logs/UTAC042_*.md` | **existem** os 8 (SEG-1, SEG-2_MEDICAO, SEG-3_PLANO, SEG4_VALIDADOR, FRENTE-A..D) | `ls _logs/ utac042*` |
| P2 | …**commitados** com `[skip actions]` | **NÃO**. `git ls-files _logs/ \| grep -i 042` → **vazio**; os 8 estão `??` (untracked) | `git status --porcelain` |
| P3 | 7 R18 do 042 respondidas | **NÃO**. As 7 perguntas estão abertas em `_logs/UTAC042_SEG-3_PLANO.md` §E.5 (alvos; `medir-vps.yml`/PR 042.0; ferramentas; ordem dos derivados; RUM/analytics; vídeo de abertura; aprovação da run). Nenhuma resposta registada em disco. | `grep -n R18 _logs/UTAC042_SEG-3_PLANO.md` |
| P4 | Run `50428449176` aprovada | **NÃO**. `gh run view` → `status: waiting`, `conclusion: ""`, evento `workflow_dispatch`, commit `108d3f22` (à espera de aprovação do ambiente `production`) | `gh run view 50428449176 --json status,conclusion,event,headSha` |
| P5 | SEG-5 / SEG-6 (fecho) do 042 | **NÃO existem** — não há `_logs/UTAC042_SEG5*` nem `_logs/UTAC042_SEG6*`; nenhum commit com "042" no histórico (`git log --all --grep=042` → vazio) | `ls _logs/ \| grep -i 042` |
| P6 | Relatório do 042 no Desktop | **existe**: `C:\Users\Moltbot\Desktop\RELATORIO-UTAC042-PERFORMANCE.txt` (22 155 B, 18/12 23:25) | `ls -la Desktop` |
| P7 | Validador adversarial do 042 | **feito**, veredicto APROVADO COM RESSALVAS (8 achados ⚠️ tratados) | `_logs/UTAC042_SEG4_VALIDADOR.md` |

Conclusão: o 042 tem diagnóstico **assinado pelo validador** e relatório entregue, mas **não está
fechado formalmente** — faltam P2 (commit dos 8 logs), P3 (7 R18), P4 (aprovação da run) e P5 (SEG5/SEG6).

## 3. Desvios / observações desta verificação

1. O enunciado do 042.2 diz "8 logs commitados" e o `git status` mostra 8 untracked ⇒ o número
   confere; o que não sucedeu foi o commit.
2. `assets/opy/*.webp`: **0 ficheiros no disco e 0 em `git ls-files`**. Confirma o achado do validador
   do 042 (os `.webp` vivem só na VPS) e confirma que a Frente A não pode ser feita "a partir do
   repo local" — terá de ser inventariada por outra via (VPS/artefacto) quando o UTAC abrir.
3. Nada foi medido neste UTAC (Frentes C/D não correram): não há "antes" novo; o "antes" válido é o
   do 042 (feed 6 614 KiB; `/entrar/` 316,7 KiB).

## 4. R18 do 042.2 — NÃO abertas

As 7 perguntas do 042.2 (R18-1..R18-7: vídeo ao clique vs Wi-Fi; poster; webm; pasta dos .webp;
deploy; `[skip actions]`; Playwright/Lighthouse) ficam **por formular**, porque formular R18 é o
SEG-1 de um UTAC aberto e este não abriu. Nota: R18-1 (vídeo) e R18-7 (ferramentas) **sobrepõem-se
às perguntas 6 e 3 do R18 do 042**, que continuam sem resposta — respondê-las no fecho do 042
resolve as duas de uma vez.

## 5. O que falta para poder abrir o 042.2 (3 itens + 1 confirmação)

1. **Responder as 7 R18 do 042** (pelo menos a 3 e a 6, que o 042.2 herda). A 3 e a 6 são decisões
   de produto/ferramenta: sem elas o 042.2 não tem R18-1 nem R18-7 válidos.
2. **Commit dos 8 logs do 042 com `[skip actions]`** (precisa de autorização — GATE 10; lista de
   ficheiros nomeada um a um; nunca `git add -A`). Sugestão de mensagem:
   `docs(UTAC042): diagnóstico de performance — SEG-1..SEG4, frentes A-D, relatório [skip actions]`.
3. **Aprovar a run `50428449176`** (`production`) no GitHub, ou declarar que fica para o 042.0
   (pergunta 7 do R18 do 042) — nesse caso o pré-requisito tem de ser reescrito pelo operador.
4. **SEG5/SEG6 do 042** (verificação + fecho): 1 log curto por segmento, com o veredicto do validador
   e o saldo/custo, e o "MC/UTAC → histórico" se aplicável.

## 6. Custo

Não medido nesta paragem (nenhuma chamada de modelo de execução; só leitura de repo/gh).

---

## 7. ABERTURA — pré-requisito cumprido (2026-12-19)

O operador respondeu as 7 R18 do 042 e autorizou D1–D4. Executado:

| Item | Resultado |
|---|---|
| 7 R18 do 042 | ✅ registadas em `_logs/UTAC042_SEG-3_PLANO.md` §E.5.1 (commit `1e4a0db8`) |
| 8 logs commitados | ✅ `1e4a0db8` — 8 ficheiros nomeados, `[skip actions]` respeitado (nenhuma run nova) |
| SEG5 + SEG6 do 042 | ✅ `debb068e` (e `6b554221`, `99d0f094` com a reconfirmação da VPS) |
| Run 50428449176 | ✅ aprovada em `production` → `completed`/`success` 02:54:53Z; artifact 17287666399 lido |
| `.webp` fora do git | ✅ confirmado outra vez: 0 em disco, 0 em `git ls-files`; produção serve `image/webp` (logo 6 568 B / PNG 41 321 B; `/assets/opy/icons/maraca-like-color.png` → `image/webp` 2 446 B) |

**P1–P7 todos OK ⇒ 042.2 ABERTO.** Estado: `main` = `99d0f094` (só docs), produção = `108d3f22`.
Este ficheiro continua **untracked** até o 042.2 ser commitado (por decisão do operador).

### 7.1 O que o SEG-1 leu no código (para as perguntas abaixo)

`preview/preview.js:3941-3960` (`initOpeningVideo`):
- `vid.autoplay=true; vid.preload='auto'` → o download arranca no arranque, sem gesto.
- **Há dois vídeos:** `variant==='mulher' ? opening-etnias-mulher.mp4 : opening-etnias.mp4`
  (o variant vem de `openingVariantFor(state.me.pronouns)`). Um "on-tap" tem de cobrir os **dois**.
- Existe preferência `localStorage['opy-opening']='off'` e `?opening=1` (força). O botão
  «Desativar abertura» vive na própria splash e em Configurações > Aparência.
- A splash é `div.opy-opening-splash` (role=dialog) com barra de botões (som, preferência, pular).

### 7.2 R18 do 042.2 (numeradas) — as que faltam

**R18-1 (herdada do 042, R18-6): RESPONDIDA — vídeo AO TOQUE.** Não automático no 1.º acesso.
Wi-Fi auto + clique em 4G fica como refinamento opcional (não faço sem nova autorização).

**R18-2 — Poster.** O que aparece antes do clique?
- (a) **frame do próprio mp4** (1.º frame, um por variante: default e mulher) — precisa de extrair o
  frame (ffmpeg/Chrome) e commitar 2 imagens (~10–30 KiB cada em WebP);
- (b) **imagem dedicada** — não existe nenhuma no repo; teria de ser criada;
- (c) **sem imagem**: splash em CSS (gradiente/cor da marca) + botão «Ver a abertura» — 0 bytes.
  Recomendação: (c) se quiseres o menor peso; (a) se quiseres o rosto do vídeo como convite.

**R18-3 — webm.** Manter **só mp4** (o vídeo já deixa de ser descarregado na 1.ª visita: o ganho
de 92% não depende do formato) ou acrescentar webm como fallback (exige gerar/guardar mais um
ficheiro por variante e um `<source>`)? Recomendação: só mp4.

**R18-4 — Onde commitar os `.webp`.** `assets/opy/` e `assets/opy/icons/` **no sítio onde produção
os serve** (é o que o servidor procura como irmão do `.png`, `opy-preview-server.mjs:329-340`) ou
uma pasta nova? Recomendação: no sítio atual — pasta nova obrigaria a mexer no negociador.

**R18-5 — Deploy.** Autorizas deploy em `production` (pipeline normal, backup 037) depois das
Frentes A–C, com `/api/health` a confirmar o commit novo?

**R18-6 — `[skip actions]`.** Autorizas `[skip actions]` no(s) commit(s) intermediários (`.webp` em
commit dedicado; código do vídeo em commit próprio), deixando só o deploy final disparar o pipeline?

### 7.3 Método proposto para a Frente A (declarado, não é pergunta)

Os `.webp` não estão no repo nem há caminho de escrita na VPS por SSH local (só o workflow
read-only). Proposta, sem tocar na VPS: **buscar os bytes à produção** com
`curl -H 'Accept: image/webp'` a cada URL `.png` conhecido (o negociador devolve o `.webp` irmão
com `Content-Type: image/webp`), gravar como `<nome>.webp`, e confirmar tamanho/tipo (logo
6 568 B; `icons/maraca-like-color` 2 446 B; total dos 20 ícones ~110,3 KiB). Depois `git add` só
desses `.webp` (commit dedicado). O hash contra a VPS pode ser reconfirmado por um passo read-only
do workflow, se quiseres prova dupla.

