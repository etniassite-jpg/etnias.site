# UTAC 037 — SEG-1 Medição (nada foi alterado)

Data: 2026-12-18. Executor: Claude (sessão do Ramon). Skill: `desafio-gut/frontend/skills/utac` (tipo `infra`).

## -1.1 Estado do repo
- Branch local `utac037/rollback-followevents-unit` = `ea196e8b` = `origin/main` (merge do PR #9, docs UTAC 041.1). **Baseline confirmado, desvio 0.** Árvore limpa.
- O último run do CI na main é o de `1f3b6fb8` (50004648229). Os merges seguintes levaram `[skip actions]`. O run mais recente com o mesmo código é o do PR #9 (50404274266, head 06877310): lint ✅ build ✅ **unit ❌ (179 testes, 155 pass, 19 fail, 5 skipped)** audit ❌.

## -1.2 Caminhos nomeados
| Caminho | Existe | Nota |
|---|---|---|
| deploy/opy/publicar.sh | ✅ | backup :32 `docker cp …/community.json`; restauro :62 `cp /b/community.json` — **só JSON** (confirmado) |
| preview/server/account.mjs:183 | ✅ | `approveFollow`: `.slice(-5000)` (confirmado) |
| preview/server/community.mjs | ✅ | **2.º escritor: :2015** `state.followEvents = [...].slice(-5000)` (caminho «seguir» direto, sem aprovação) |
| tests/opy/ | ✅ | 58 ficheiros .mjs |
| _logs/ | ✅ | sem `DEBT.md` neste repo |

## -1.3 Inventário do followEvents
- Escritores: `account.mjs:183` (aprovar pedido de seguir) e **`community.mjs:2015` (seguir direto — o caminho mais comum)**. Os dois têm `slice(-5000)`.
- Leitor: `community.mjs:504`, que monta as notificações «começou a seguir você» (varre a lista inteira por pedido: O(N)).
- Apagador: `lgpd.mjs:123`, na exclusão de conta (filtro, correto).
- Persistência: `sqlite-store.mjs:10` (`ROW_LISTS`), `item_id = from|to|at` (:20). Uma atribuição nova marca a estrutura como suja e `syncListIncremental` (:408) compara por id.
- **O que se perde hoje:** o histórico de notificações de novo seguidor. A relação de seguir vive em `state.follows`, que é outro mapa com teto próprio de `slice(-2000)` por conta, fora do escopo.

## -1.4 Medições específicas
### Frente A — ferramentas de backup
- Imagem: `node:22-alpine` fixada por digest (Dockerfile:5). Só junta `ffmpeg` (:15). **Não há `sqlite3` CLI na imagem.** No host da VPS não foi medido: medir exige o `medir-vps.yml` com aprovação do Ramon.
- **Precedente no repo:** `payments-db.mjs:568-583` faz `VACUUM INTO` e depois `PRAGMA integrity_check` sobre a cópia, com `node:sqlite`.
- O `cp` dos 3 ficheiros com o app vivo **não é consistente**: o checkpoint do WAL pode correr a meio da cópia.
- No restauro, um `-wal`/`-shm` velho deixado em /data seria **reaplicado por cima** do .sqlite restaurado. Por isso o restauro tem de apagar os dois antes de copiar.
- O `opy-backup.sh` diário faz tar do volume inteiro: é outro mecanismo, não muda.

### Frente C — classificação das 19 falhas (log do CI 50404274266 + reprodução local, Node 24)
| # | Teste | Causa medida | Classe |
|---|---|---|---|
| 1-7 | ficheiros community-integration, correcoes-gerencia, privacidade, saberes-mercado, mentions-community-chat, pagina-publica, market-v11 | 6 falham porque o duplo de `./store.mjs` não exporta `localDataDir`/`mediaFile`, que o `community.mjs:6` importa. O market-v11 falha por outra razão (ver ⑥) | **expectativa antiga (duplo)** |
| ↳ | PoC com o duplo corrigido (worktree descartável) | 4 ficheiros ficam verdes. 3 revelam falhas que estavam escondidas: ① PNG de 3 MB agora aceite (413→200); ② página nova fica à espera de aprovação (`myPages` vazio); ③ produto exige foto | expectativa antiga |
| 8 | image-variants (FFmpeg real) | passa localmente; no CI `exitCode` é null porque o runner não tem ffmpeg | **ambiente** |
| 9 | market-products | `MAX_MARKET_PHOTOS` passou de 5 para 10 (mercado.mjs:17) | expectativa antiga |
| 10 | groupcalls (limite 6) | 13567d6a «up to 10 participants» | expectativa antiga |
| 11-13 | chat.mjs:82/94/174 (o convite tem de ser aceite) | 91d2e84d «immediate member formalization» | expectativa antiga |
| 14 | chat.mjs:120 (`:138` «convite de grupo só para contatos», 403) | o mesmo commit permite pôr quem não é contato num grupo, sem aceite | **decisão de produto/privacidade** |
| 15 | group-chat-access (página `aprovada`) | pages.mjs:434 `requireApproval` | expectativa antiga |
| 16-17 | coleta §§6-7 e §§8-21 (PIX `confirmado`) | f80971aa: o PIX fica `pendente` até confirmar | expectativa antiga (a confirmar) |
| 18 | chat-races (texto preservado) | o stub de DOM do teste não tem `headerBadge.querySelector` | expectativa antiga (stub) |
| 19 | realtime-flows | `message.created` não chega ao canal do DM logo a seguir ao `dm` (emitter.mjs:145 ainda o publica) | **possível bug real**, fora do escopo (realtime/) |

## -1.5 Disco
`df -h /c`: 47 GB livres. OK.

## ⚠️ Conflitos entre o enunciado e o medido (R20 — não os resolve o executor)
1. **Frente B tem um 2.º escritor.** O `community.mjs:2015` (seguir direto) também faz `slice(-5000)`. Corrigir só o `account.mjs:183` **não estanca** o apagamento. A autorização para o community.mjs é «só para os testes». → R18-B2
2. **Frente A:** não há `sqlite3` na imagem e no host não foi medido. O `cp` com o app vivo não é consistente. → R18-A (recomendado: `VACUUM INTO` via `docker exec … node`, como no payments-db.mjs)
3. **Frente C:** o «19» é um piso. Com o duplo corrigido aparecem pelo menos mais 3 falhas que estavam escondidas. Duas falhas não são «teste velho»: a regra de contatos nos grupos (privacidade) e o realtime-flows (possível bug em `realtime/`, fora do autorizado). → R18-C
4. **HI5 de 60 min:** o SEG-1 gastou cerca de 40 min. As 3 frentes com validador excedem o prazo. Fica declarado.

## -1.7 Veredito
**AJUSTAR.** Para antes do SEG0 até chegarem as respostas R18-B, R18-B2, R18-A e R18-C.

## R18 — decisões do operador (2026-12-18, respostas no AskUserQuestion)
- **R18-B:** teto de 50000 numa constante única. Aviso no log (`console.warn`) quando a lista cruza 80% (40000), uma vez por processo. Todo descarte no teto também é registado no log. O schema não muda.
- **R18-B2:** fica autorizado alterar `community.mjs:2015`. Os 2 escritores passam a usar a mesma função de account.mjs.
- **R18-A:** backup por `VACUUM INTO` via `docker exec casa-opy-opy-1 node`, seguido de `integrity_check`, para `deploys/<stamp>/community.sqlite`. O restauro para o opy, apaga o -wal e o -shm, copia, corre `integrity_check` e sobe.
- **R18-C:** os testes passam ao comportamento atual (incluindo o duplo e o stub). O image-variants salta se faltar o ffmpeg. A regra de contatos nos grupos e o realtime-flows ficam como `todo`, com a razão escrita, e são declarados pendência.
- **Veredito atualizado:** SEGUIR para o SEG0, pela ordem B → A → C.
