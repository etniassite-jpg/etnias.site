# UTAC042.7.4 — Validador adversarial, ronda 1 (commit 5603e171, PR #39)

**VEREDITO: APROVADO COM RESSALVAS.** Os 2 ficheiros passam localmente e no CI. A1 e A2 devem ser fechados nesta UTAC.

## Achados
**A1 — MAIOR — falta o teste da guarda de privacidade do #36** (community.mjs:761, filtro `oculto` de `viewerIds` em :750)
- Mutante R13: `viewerProfiles: own ? Object.keys(item.views || {}).slice(-20)` (sem o filtro).
- Sobrevive ao karuan2 e a community-integration, correcoes-gerencia, uxfix e live.
- Não é equivalente: `ctx.accountsById` (:365) inclui todas as contas.
- Prova com uma sonda (karuan2 + `caio.deactivatedAt`):
  - código original: `viewerProfiles=["bia_guarani"]`
  - mutante: `["caio","bia_guarani"]` → assert falha.
- Ou seja: nome e foto de uma conta desativada ou em exclusão podem voltar sem que nenhum teste note.

**A2 — MAIOR — a frase da /privacidade/ é inexata para chamadas em grupo** (legal.php:30)
- groupcalls.mjs:54 envia o aviso com o título `${me.name} · ${g.name}` e o corpo «Chamada em grupo agora…». O tipo da chamada (voz ou vídeo) não aparece, mas o **nome do grupo** aparece.
- A frase diz «o aviso de chamada mostra … se é de voz ou de vídeo» e não menciona o nome do grupo.
- Para chamadas 1:1 a frase é exata (calls.mjs:136 e :175; a chamada que expira sozinha não gera aviso, :50 e :157).
- Proposta: acrescentar «na chamada em grupo, o aviso mostra o nome de quem começou e o nome do grupo». A redação foi aprovada pelo Ramon, por isso é ele que decide.

**A3 — MENOR — falta o teste do caso «toque expirou e só depois quem liga desliga»** (calls.mjs:111)
- R02 (remover `settleCalls` no início de `callAction`) sobrevive. Sem essa linha, um `call_end` depois de 45 s passaria a gerar «Chamada perdida».
- É exatamente o limite discutido com o Ramon.

**A4 — MENOR — #31/#32 stories.js: o DOM do vm só cobre o caminho feliz**
- R08 sobrevive: sem a guarda do handler de erro (:257), um vídeo antigo pode escrever no slot do story novo.
- R09 sobrevive: sem o `ready()` em `showRetry`, o «carregando» fica por cima da mensagem de erro.
- R11 sobrevive: «Tentar novamente» sem `onclick`.
- R12 sobrevive: qualquer resposta 2xx (não só 202) passa a ter novas tentativas.

**A5 — MENOR** — outros mutantes vivos:
- R06 (sw.js `renotify: isCall`): «Chamada perdida» substitui o aviso de toque sem voltar a alertar.
- R14 (`avatar: ''`): o teste só confere que a chave existe.
- R16 (communities.mjs:717 sem o filtro UUID do `avatarId`): o K1 só testa o `coverId`.
- R17 (administrador que não é dono deixa de poder trocar a foto).

**A6 — INFO**
- O M5 é mesmo equivalente: o mutante só tira `state.posts || []`, e `commentMedia` tem uma única chamada (:1155), dentro do `if (!named)`, depois de `postsWithMedia` (:1141), que lê `state.posts.length` e rebenta primeiro.
- Em #36, «mais recente primeiro» é na verdade a ordem de inserção das chaves de `views`. O teste não distingue as duas coisas.

**A7 — INFO — o teste `todo` falha pela razão certa e passa com uma correção correta**
- Hoje: status 200 e `mediaId` `undefined` (:166).
- Com a correção simulada na :2458 (`{ok:true, mediaId, url}` quando é `communityResult.silent`), aparece «✔ … # TODO», com exit=0.

**A8 — INFO — o CI corre os ficheiros novos**
- Run 50697634456, `unit` passou em Linux com Node 22: 406 testes, 0 falhas. No log aparecem `utac04274-karuan2: ok` e `not ok 340 … # TODO`.
- `registerHooks` já é usado em comment-media.mjs. Não há nada só-Windows nem só-Node-24.
- O `audit` vermelho já vinha de antes.

## Os meus mutantes (21)
| Estado | Mutantes |
|---|---|
| Mortos (6) | R03 (perdida avisa quem liga), R04 (`toName` no corpo), R05 (toque avisa também quem liga), R07 (`isCall` inclui `call_missed`), R20 (`open.focus()` sem `navigate`), R22 (voz com `other.name`) |
| Vivos, equivalentes (3) | R01 (`isInteger`), R10 (sem `Math.round`, com 40), R21 (urgency `normal` cai para o valor por omissão) |
| Vivos, lacunas reais (10) | R02, R06, R08, R09, R11, R12, R13, R14, R16, R17 |
| Mortos só pela suíte alargada (2) | R15 (ronda3/comment-media), R19 (community-integration) |

Corredor: `mutar.py` do autor, aplicado à cópia r1. A lista e os resultados estão em C:/Users/Moltbot/utac042/u04274v/work/ (meus.json, res-meus.json, res-meus2.json).

No fim: md5 da cópia igual ao do commit (descontado o CRLF), worktree sem alterações, junctions removidas com `rmdir` e o node_modules real intacto.

---

## Resposta do autor (00:2xZ, 21/12)

| achado | ação | prova |
|---|---|---|
| A1 MAIOR (#36 sem teste do filtro `oculto`) | teste: conta desativada sai de `viewerProfiles` | R13 MORTO |
| A2 MAIOR (frase inexata p/ grupo) | **R18-3b do operador**: «Acrescentar o grupo» → legal.php: «…se a chamada é de voz ou de vídeo (numa chamada em grupo, o nome de quem começou e o nome do grupo); se a pessoa desligar…»; guarda do texto + do título de `groupcalls.mjs:54` | teste privacidade verde |
| A3 MENOR (toque expirado e depois desliga) | teste `call_end` a 45 001 ms | R02 MORTO |
| A4 MENOR (stories: guarda do erro tardio, `ready()` no erro, «Tentar novamente», só 202) | 4 asserções novas | R08 R09 R11 R12 MORTOS |
| A5 MENOR (renotify, avatar vazio, avatarId sem UUID, admin não-dono) | renotify da perdida; avatar = `avatarUrl` da conta; 2.ª comunidade com `avatarId` inválido | R06 R14 R16 MORTOS; **R17 VIVO — declarado**: autorização pré-existente de `communities.mjs:657`, não é código do #37 → candidato do 042.7.4b |
| A6/A7/A8 INFO | sem ação | — |

Corredor `mutar.py` (md5 reposto a cada passo), lista `C:\Users\Moltbot\utac042\u04274\mutantes-r1.json`, resultado `resultado-r1.json`: **9/10 mortos**, 1 declarado.
Total do UTAC: 44 do autor (43 mortos + M5 equivalente) + 21 do validador (todos mortos, equivalentes ou declarados: R01/R10/R21 equivalentes, R17 declarado).
