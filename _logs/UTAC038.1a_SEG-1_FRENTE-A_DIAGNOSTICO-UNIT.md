# UTAC 038.1a — FRENTE A: diagnóstico do `unit` que não fechava — 2026-12-20

Worktree `wt-utac038.1`, branch `feat/utac038.1-release`, HEAD de entrada `5cdc023c`.

## Conclusão (com evidência)

**A causa não é paralelismo, nem OOM, nem timeout do runner: é uma FUGA DO SERVIDOR FILHO no teste F5 de
`tests/opy/ronda3.mjs`.** A asserção da linha 122 (`community_join` → 200) falhava em 403 (portão de aprovação de
comunidade da main) **antes** de `t.after(() => s.stop())` (linha 130). Sem `stop()`, o `child.kill()` nunca
acontece, os pipes do processo filho continuam abertos e o processo do `node --test` nunca drena o event loop →
**não imprime o resumo e nunca sai** (no CI: job `unit` in_progress, sem `timeout-minutes` → teto de 360 min do
GitHub; às 03:18 UTC ia em 49 min).

Consequência de leitura: o relatório anterior dizia «por ficheiro 71/71 terminam». Medido agora: **não terminava**.
Em `_logs/UTAC038.1a_suite-triagem.txt` a linha do `ronda3.mjs` é `0 0 0` (zero testes no resumo) — o ficheiro era
morto pelo tempo-limite do laço externo e o laço seguia para o seguinte. O pendura era só do `ronda3.mjs`.

## Medições (comando → resultado)

| # | comando | resultado |
|---|---|---|
| 1 | `node --test tests/opy/ronda3.mjs` | 8 testes correm (7 ✔, 1 ✖ F5), **sem resumo**, pendura; teto de 180 s do terminal (exit 124) |
| 2 | `node --test --test-name-pattern="F5" tests/opy/ronda3.mjs` | `✖ F5` em 1,5 s, `duration_ms 150532` (o meu timeout), **sem `exit`** → fuga confirmada no F5 |
| 3 | idem, detalhe | `AssertionError: 403 !== 200` em `ronda3.mjs:122` (`community_join`) — antes do `t.after` da linha 130 |
| 4 | `node --test tests/opy/chat-perf.mjs` (RSS medido por PowerShell, `PeakWorkingSet64`) | 2/2 pass, **64 ms**, **pico RSS 70,6 MB** → 8.800 contas **não** são OOM |
| 5 | `node --test tests/opy/*.mjs` (após fix) | **termina**: 333 testes · 316 pass · 8 fail · 8 todo · 1 skip · 281 s (4m41s) |
| 6 | `.github/workflows/testes.yml` | job `unit` **sem `timeout-minutes`** (herdava 360 min); comando `node --test tests/opy/*.mjs`; sem `--test-concurrency` |

## Fix aplicado (mínimo, com causa)

1. `tests/opy/ronda3.mjs` (F5): `t.after(() => s.stop().catch(() => {}))` movido para **antes de qualquer
   asserção** (e `let s` para o servidor reiniciado continuar a ser o que o `after` fecha). Uma falha a meio deixa
   de deixar o filho órfão. Comentário no ficheiro explica a causa.
2. `tests/opy/helpers-server.mjs` (`stop`): espera pelo `exit` do filho (teto 5 s) antes de `rm`, e repete a
   remoção até 12×100 ms. Elimina a classe EBUSY/EPERM que aparecia no Windows e que, no Linux do CI, podia
   aparecer em máquinas lentas.
3. `.github/workflows/testes.yml`: **`timeout-minutes: 20`** no job `unit` (≈3× o tempo normal medido, 4m41s a 8
   núcleos). Não se usou `continue-on-error` e não se mexeu no comando (ver abaixo, porquê).

### Porque NÃO se pôs `--test-concurrency`

Medido: com 8 núcleos e 6 GB, a concorrência por omissão (8 ficheiros) provoca flokes de **tempo** (não de lógica)
em testes de limiar: `chat-perf` 32 ms > 25 ms (isolado: 3,68 ms), `lgpd` «carência vencida» 12,7 s (isolado: 1,7 s),
`uxfix` A2/P2-9 `ECONNREFUSED` porque o servidor não ficou pronto nos 10 s do `startServer` (isolado: 1,8 s e 24/24).
Todos passam isolados. Baixar a concorrência para 2 dobraria/quadruplicaria o tempo (≈18 min) e encostaria no
`timeout-minutes`; no CI (`ubuntu-latest`, 4 núcleos, 16 GB) a concorrência por omissão é 4 com o dobro da memória.
Fica registado como risco conhecido: se o `unit` do CI falhar num destes três testes, a acção é repetir com
`--test-concurrency=2` (não é regressão de código).

## Provas por ficheiro depois do fix

| ficheiro | antes | depois |
|---|---|---|
| `ronda3.mjs` | 7 pass · 1 fail (F5) · **sem resumo (pendura)** | **8/8**, resumo, 14,8 s |
| `homologacao.mjs` | 10 pass · 2 fail | **11 pass · 1 todo · 0 fail** |
| `mega-utac4.mjs` | 2 pass · 3 fail | **4 pass · 1 todo · 0 fail** |
| `uxfix.mjs` | 19 pass · 5 fail | **24/24** |
