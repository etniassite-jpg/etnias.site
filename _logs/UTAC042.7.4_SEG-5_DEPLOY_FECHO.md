# UTAC042.7.4 — SEG-5 · Merge, deploy, verificação e fecho

**FECHADO.** PR #39 → squash `a8860b43` · deploy run 50701784022 · `/api/health` = `a8860b43` (21/12, 00:47:03Z).
Início 23:29Z, fim 00:55Z: ~85 min (HI5 120).

## Merge e deploy

| hora (Z) | facto |
|---|---|
| 23:41 | Deploy do #38 (run 50694430496) concluído |
| 00:13 | #40 (`73575b73`, `compose.yaml`) entra na `main` e vai para o ar: branch atualizado por merge, CI de novo |
| 00:32 | #41 (`97c1c8d4`, ícones do admin, `sw.js` v69) entra na `main`: branch atualizado outra vez (a regra exige) |
| 00:35 | #39 mergeado com os 4 checks obrigatórios verdes, preso ao SHA `bd9371a5`; testes e `legal.php` iguais aos da ronda 2 |
| 00:41–00:42 | Deploy do #41 (run 50701464758, tentativa 1) aprovado e **cancelado a meio do `publicar.sh`**, durante o `docker build`, antes do `up -d`. O container não foi trocado; produção continuou em `73575b73` |
| 00:43 | #41 lançado de novo (tentativa 2): ficou em fila **atrás** do 042.7.4. Aprovado depois, faria a produção recuar para `97c1c8d4` |
| 00:45:49 | **#41 repetido cancelado via API**, com autorização do operador (redundante: `a8860b43` inclui o #41) |
| 00:45:54 | Run 50701784022 aprovado via API, só esse, com autorização do operador |
| 00:47:03 | Concluído: cópia do banco `integrity_check=ok`; fumo à 1.ª tentativa 200/200/401/`a8860b43`; ponto de volta `20261221-004627` |

O deploy publicou o 042.7.4 e o #41 (o #38 e o #40 já estavam no ar).

## Verificação pós-deploy (só GET)

| verificação | resultado |
|---|---|
| `/api/health` | `a8860b43` |
| preview.js, stories.js, calls.js, communities.js, admin.js, sw.js (v69) servidos | sha256 igual ao do merge; preview.js 394 852 B (folga 5 148 B) |
| `/privacidade/` | 200, frase completa presente (1:1 e grupo); `#desempenho` presente |
| `/api/rum` | GET sem Origin, GET com Origin alheia e OPTIONS: **405** (`Allow: POST`). O 403 só se alcança por POST, proibido neste UTAC: não medido em produção; coberto por `tests/opy/rum*.mjs` no CI |
| `/entrar/` | 200, consola com 0 erros e 0 avisos (sem sessão; esta ferramenta não mostra violações de CSP) |
| `/`, `/termos/`, `/api/community` | 200, 200, 401 (sem sessão) |

**Não verificado:** aviso de chamada num aparelho real; páginas com sessão iniciada.

## Pendências

| item | destino |
|---|---|
| Defeito do #37: foto/capa na criação da comunidade (teste `todo`) | 042.7.4b |
| B1 (R2): comportamento pré-existente do servidor, detalhe só com o operador | 042.7.4b ou antes |
| B3, B4, R17: testes em falta (conta em exclusão, aviso de grupo, admin não-dono) | 042.7.4b |
| B2: «Chamada perdida» não existe em grupo; a frase pode sugerir que sim | decisão do operador |
| `creator.js` `framedFile` com dimensões 0 (#31) e `calls.js` `?call=` (#34) sem teste | por agendar |
| #40 e #41 sem auditoria formal (diffs lidos) | próxima auditoria |
| `audit` vermelho (vulnerabilidades npm) | 036.3 |
