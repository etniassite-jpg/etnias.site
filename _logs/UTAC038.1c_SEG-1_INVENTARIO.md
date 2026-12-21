# UTAC 038.1 (retoma, «038.1c») — SEG-1 (inventário) — 2026-12-21

Base medida: `main` = `f89e2107`, produção = `9ca0627e` (`/api/health` ok).

## O enunciado estava desatualizado

O pedido descreve como abertos dois itens que já estão em produção:

| item do enunciado | estado medido | prova |
|---|---|---|
| três `slice(-N)` cegos (adminLog, follows, conexaoLikes) | fechado em 19/12 (038.1b) | PR #21, `abe6aed2`, ancestral de `9ca0627e` |
| merge do `release/2026-11-30` (21 conflitos, 207 commits) | fechado em 20/12 (038.1a) | PR #24, `aec83a62`, ancestral de `9ca0627e`; `git rev-list main...release` = 390 / **0** |
| `joinedAfter` | **aberto** | `chat_group_invite` gravava só `joinedAt`; teste em `todo` desde o UTAC 037 |
| C7 | **parcial** | ver abaixo |

`joinedAfter` e C7 nunca fizeram parte do release: vêm da pendência 1 do UTAC 037 e dos achados R8–R14 do UTAC 034.

## Os três tetos (`preview/server/caps.mjs`)

| coleção | teto antigo | teto atual | alvo | escritores | aviso 80% / descarte no log |
|---|---|---|---|---|---|
| adminLog | 2 000 | 50 000 | global | 7 módulos, por `capAdminLog` | sim / sim |
| follows | 2 000 | 10 000 | por pessoa | `account.mjs`, `community.mjs` | sim / sim |
| conexaoLikes | 20 000 | 100 000 | global | `conexao.mjs` | sim / sim |

- **R18-1:** ficam os valores do 038.1b. 10 000 por pessoa cobre as 9 011 contas medidas em 18/12; subir para 50 000 não protegia mais nada hoje.
- **R18-2:** `list.length = teto` **não serve** aqui. Estas listas crescem por `push`, e cortar o comprimento apaga as entradas mais **novas**. O `splice(0, excesso)` do 038.1b já corta no lugar e apaga as mais antigas.

## C7 (R8–R14 do UTAC 034)

| item | estado na main | destino |
|---|---|---|
| R8 fila offline | aberto | Guardião: fora do escopo deste UTAC |
| R9 menu / nomenclatura | parcial: nome corrigido (`a2a10d6a`); a Biblioteca continua sem entrada | decisão de produto |
| R10 CHECK do SQLite (payments) | aberto | muda esquema: 039.1 |
| R11 `?v=` do CSS | resolvido | o export põe o hash do conteúdo (036/042.1) |
| R12 mídia órfã | parcial: o descarte por teto já devolve `removedIds`; falta o caso da ação que falha | Guardião: fora do escopo deste UTAC |
| R13 argumentos de `centralRoleOf` | resolvido; faltava teste | teste acrescentado no PR #56 |
| R14 `autor_nome` | aberto | Guardião: fora do escopo deste UTAC |

O enunciado pede C7 e, ao mesmo tempo, proíbe tocar no Guardião. Prevaleceu a proibição.

## Outros cortes sem log em coleções persistidas (declarados, não alterados)

| grupo | onde (teto) |
|---|---|
| Dados da pessoa | `friends` e `friendRequests` (200, `community.mjs`), `conexaoFavorites` (300, `conexao.mjs`), listas do Mercado por pessoa (200, `market-admin.mjs:629`), `mutes` e `chatBlocks` (500, `account.mjs`), `ev.comments` (500, `events.mjs`) |
| Auditoria | `blogAudit`, `communityAudit`, `coletaAdminLog` (2 000), `marketAudit` (1 500), `fotogravos.audit` (600), `coletaPaymentAudit`, `eventsAdminLog`, `jobsAdminLog`, `jobAtsLogs`, `momentosLog`, `org.auditLog`, `c.modLog` (500), `sounds.auditLog` (400) |
| Denúncias | `eventReports`, `jobReports`, `pageReports` (500) |
| Avisos e históricos curtos | `*Notices` (400–3 000), `history`, `securityLog`, `sessions`, `knownDevices` e afins: janela curta por desenho |

Prioridade sugerida para o 039.2: primeiro `friends` (o corte é de um lado só e desfaz a amizade sem aviso), depois auditoria e denúncias.
