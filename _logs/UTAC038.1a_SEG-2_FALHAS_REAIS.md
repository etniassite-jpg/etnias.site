# UTAC 038.1a — FRENTE C: as 10 falhas reais, classificadas e fechadas — 2026-12-20

Regra: `release-test-adaptation` (o teste do release assume uma regra que a main mudou) · `merge-conflict`
(código do release perdido no merge) · `env` (ambiente, fica no baseline). Sem `test.todo` sem justificação; sem
alargar escopo.

| # | ficheiro:teste | erro medido | causa | classificação | correcção |
|---|---|---|---|---|---|
| 1 | `homologacao.mjs` evento nasce pendente | `404 {"error":"Evento não encontrado."}` em `event_save` | `event_save` na main é «guardar evento» (bookmark); o «evento de membro» do release (pendente/`event_review`) **não entrou no merge** — decisão do Ramon (R18, `_logs/DIVIDA.md`): fica o OPY Eventos unificado | release-test-adaptation (módulo não mergeado) | `test.todo` com a razão no nome e o comentário a apontar `DIVIDA.md` + `tests/opy/events.mjs` (fluxo da main, já coberto) |
| 2 | `homologacao.mjs` webhook de pagamento | `TypeError: Cannot read properties of undefined (reading 'id')` | fixture criava anúncio com `photos: []`; a main exige ≥1 foto (`mercado.mjs:247` «Adicione pelo menos 1 fotografia ou vídeo do produto.») | release-test-adaptation | fixture com `photos: [PNG]` + asserção do 200 |
| 3 | `mega-utac4.mjs` mercado … «sem teto global» | `409 'O Mercado atingiu o limite de anúncios deste servidor.'` | a main mantém `MAX_LISTINGS = 2000` por servidor; o release tinha-o removido no seu `mercado.mjs`, que é uma versão reduzida (‑250 linhas: variações, estoque, Páginas) | release-test-adaptation | teste reescrito para provar o teto da main (409 + mensagem), que sem servidor cheio a conta anuncia, e o limite por conta (100 guardados) com sementes próprias |
| 4 | `mega-utac4.mjs` eventos (membro cria pendente…) | `404 !== 200` | mesma causa de #1 | release-test-adaptation (módulo não mergeado) | `test.todo` justificado |
| 5 | `mega-utac4.mjs` pagamentos Pix/cartão | `TypeError … reading 'id'` | mesma causa de #2 (fixture sem foto) | release-test-adaptation | fixture com `photos: [png]` + `assert.ok(listing?.id)` |
| 6-7 | `ronda3.mjs` F5 | `403 !== 200` | portão de aprovação de comunidade da main (§17) | merge-conflict (semântico) | **decisão do operador, opção A** — ver `_logs/UTAC038.1a_SEG-1_FRENTE-B_F5_DECISAO.md` |
| 8 | `ronda3.mjs` F4b | `200 !== 404` (foto de perfil de conta em exclusão continuava servida) | o fix F5 do release filtrou `profileOwner` mas **`conexaoMedia()`** (`preview/server/conexao.mjs:350`) servia qualquer `avatarId`/`coverId`/`profilePhotos` de qualquer conta, sem o conjunto `hidden` | merge-conflict (fix incompleto) | `conexaoMedia(state, id, hidden)` com `!hidden?.has('id:'+a.id)` e chamada em `community.mjs:1157` a passar `hidden` (vazio para admin/moderação ⇒ a equipa continua a ver) |
| 9 | `uxfix.mjs` A2 (Ronda 2b) admins | `TypeError … reading 'admins'` | teste lia a comunidade como terceiro sem passar o portão da main (agora inexistente para não-membros) | release-test-adaptation | aprovação via staff (`staff.ux` + `opy_comm_approve`) antes de ler como terceiro |
| 10 | `uxfix.mjs` A2 (Ronda 2b) roster do chat | `TypeError … reading 'id'` **e** depois `buscaDepois` ainda encontrava a conta | duas coisas: (a) o mesmo portão no setup; (b) `preview/server/chat.mjs` filtrava `a.deactivatedAt` mas **não** `deletionRequestedAt` na busca (`findOnly` e a busca da vista completa) | (a) release-test-adaptation; (b) merge-conflict | (a) setup com aprovação; (b) `oculto(a)` (que cobre os dois) nas duas buscas — `chat.mjs:383` e `:428` |
| 11 | `uxfix.mjs` A1/P1-2 canais da meta | `o JS não separa os canais da meta` | `preview.js` do merge ficou com o lado da main e **perdeu** o bloco do release que lê `<meta name="opy-support">` e monta um link por canal | merge-conflict (regressão do release) | bloco reposto em `syncRecChannel` (`preview.js`): `split('|')`, filtro `mailto:`/`tel:`/`wa.me`, rótulos «Fale com a equipe por e-mail» / «… pelo WhatsApp», fallback ao texto antigo |
| 12-13 | `uxfix.mjs` C4/P2-8 (2 testes) | `paintUnread não encontrado` | `preview.js` do merge perdeu a função `paintUnread` (balão `aria-hidden` + «sem ler» no `aria-label`) | merge-conflict | `paintUnread` reposta e usada no link de Mensagens; testes passam (inclui o exercício com DOM falso: 1, 99+, 0) |

(Os números 6-7 e 12-13 contam 2 asserções cada porque a tabela do SEG-5 listava «ronda3 2» e «uxfix 5» = 5
testes: A1, C4×2, A2 admins, A2 roster. As 5 de `uxfix` estão nas linhas 9-13.)

## Fechos por ficheiro (depois do fix)

    tests/opy/ronda3.mjs        8 pass · 0 fail   (antes 7 · 1, e pendurava)
    tests/opy/homologacao.mjs 11 pass · 1 todo   (antes 10 · 2)
    tests/opy/mega-utac4.mjs   4 pass · 1 todo   (antes 2 · 3)
    tests/opy/uxfix.mjs       24 pass · 0 fail   (antes 19 · 5)

## Suite completa (runner conjunto, `node --test tests/opy/*.mjs`)

**333 testes · 316 pass · 8 fail · 8 todo · 1 skip · 281 s** (`/tmp/suite_full.log`; saída guardada nesta sessão).
Nenhum dos 8 `fail` é lógica: 4 são `EPERM` de limpeza de temporários no Windows (`fotogravos`, `payments-v2`,
`multistore-full-e2e`, `shipping-multistore`), 1 é `ffmpeg` ausente (`transcode`: 8988158 vs 8988158) e 3 são
flokes de **tempo** por contenção local a 8 ficheiros em paralelo em 8 núcleos/6 GB — todos passam isolados
(`chat-perf` 32 ms > 25 ms com isolado 3,68 ms; `lgpd` «carência vencida» 12,7 s com isolado 1,7 s; `uxfix`
A2/P2-9 `ECONNREFUSED` com isolado 24/24). Classificação: **ambiente/local**, não regressão.

Os 2 `test.todo` novos (eventos de membro, nos dois ficheiros) estão justificados em `_logs/DIVIDA.md`.

## Bónus (fora das 10, dentro de `tests/opy/` autorizado)

`tests/opy/helpers-server.mjs` `stop()`: espera pelo `exit` do filho antes de apagar o diretório e repete a
remoção (12×100 ms). Era a origem da classe `EBUSY/EPERM` de limpeza de temporários; `homologacao.mjs` passou de
«10 pass + 1 fail EBUSY» a **11 pass + 1 todo + 0 fail**.
