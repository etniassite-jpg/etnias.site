# UTAC 038.1a — SEG-6 (FECHO) — 2026-12-19

## Estado: **NÃO FECHADO** (para na Frente E, no check obrigatório `unit`)

### Feito e verificado
- Merge do `release/2026-11-30` (`ee90d59b`), do `042.4` (`c2d755d8`), do PR #23 da main (`35059944`).
- R18 A′ implementado e provado (extras 6/6, admin 7/7, core-security 12/12, ad-hoc 16).
- Triagem 65 → 19 falhas (9 ambiente: EBUSY/EPERM + ffmpeg); 10 reais declaradas.
- gate-baseline **23/23** (testado em cada commit de merge).
- Bundle do `/entrar/` regenerado; caps 038.1b e phpMailer intactos.
- Validador adversarial: 1.ª ronda REFUTADO (item: duplicado em mercado.mjs) → fix `578549c0` →
  2.ª ronda **APROVADO**.
- PR #24 aberto; lint/build/gate-baseline verdes; audit vermelho (pré-existente 036.3).

### Bloqueio
`unit` (`node --test tests/opy/*.mjs`) não fecha:
- Local: em execução conjunta o processo morre a meio, sempre depois de `tests/opy/ronda3.mjs`
  (370 linhas, sem resumo nem EXIT), com ou sem `--test-timeout=60000`. Por ficheiro (71/71) todos terminam.
- CI: o passo fica `in_progress` por mais de 25 min (runs 50566319916 e 50568792639, job 156035648921).
- Não foi bypassado (proibido pelo UTAC) e o merge na main não foi feito.

### Para retomar
1. Diagnosticar a execução conjunta: suspeita de pressão de memória/paralelismo (chat-perf cria 8.800 contas)
   ou colisão de recursos entre ficheiros; tentar `--test-concurrency=2` localmente e comparar.
2. Com `unit` verde: merge do PR #24, monitorizar `deploy.yml`, aprovar `pending_deployment` se autorizado,
   confirmar `/api/health` = novo SHA.
3. Fechar as 10 falhas reais: `homologacao` (evento de membro + webhook), `mega-utac4` (mercado 10 fotos,
   eventos, pagamentos), `uxfix` (meta 2 canais, nomes acessíveis/paintUnread, admins/roster de conta em
   exclusão), `ronda3` F4b e F5 (F5 = conflito semântico com o portão de aprovação de comunidade da main —
   decisão do operador, R18 #4).
4. Karuan: `OPY_ADMIN_IDS` no `.env` da VPS e remover `OPY_ADMIN_USERNAMES` (AUD-04).
