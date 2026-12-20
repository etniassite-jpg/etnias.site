# UTAC042.6.1 — SEG-4 / VALIDADOR ADVERSARIAL (2 rondas + 3.ª pendente) — ESTADO NO PONTO SEGURO

Data: 2026-12-20. Cada ronda correu num subagente Claude Code, em worktree próprio (node_modules por cópia, sem junctions), com servidor fresco por caso e só dados sintéticos. Os relatórios completos estão em `_logs/UTAC042.6.1_SEG-4_VALIDADOR_R1_RELATORIO.md` e `_R2_RELATORIO.md`; a evidência bruta em `C:\Users\Moltbot\utac042\u04261v1\` e `u04261v2\`.

## Ronda 1 (sobre `acc1c218`) — consentimento, opt-out e PII aguentaram
- **REFUTADOS, sem defeito:**
  - **A:** 0 observers, 0 beacons e 0 linhas antes do «Permitir».
  - **B:** o opt-out funciona.
  - **C:** 16 corpos hostis e nenhuma marca nos bytes do banco, WAL e SHM.
  - **D:** Origin estranha → 403.
  - **F:** CLS 0; CSP `style-src 'self'` sem violações.
- **MÉDIO 1:** o texto prometia anonimato. Os números são pseudónimos enquanto o registo técnico do servidor guardar IP e horário (L6).
- **MÉDIO 2:** sem teto global; IPv6 contado por endereço.
- **MENOR:** o `rum.js` não tinha testes; dos 27 mutantes, 10 sobreviviam.
- **Patches 01/02/03** aplicados sem alterações em `d178882d`, depois de aprovados pelo operador. O texto do 03 foi aprovado tal como estava. Resultado: 23/23.

## Ronda 2 (sobre `d178882d`) — REPROVADO (1 MÉDIO)
- **MÉDIO:** quem toca «Permitir» no /entrar/ sem conta não tem como retirar o consentimento. O texto promete «retirar a qualquer momento no mesmo lugar» (LGPD art. 8 §5).
- **MENOR:**
  - o interruptor ainda dizia «sem IP» e «pára»;
  - o teto global vivia só em memória (2 005 linhas numa hora depois de reiniciar);
  - 4 mutantes dos testes do 02 sobreviviam.
- **MENOR (decisão do operador, sem patch):** o `deploy/opy/backup/opy-backup.sh` faz o tar do `/data` inteiro, `rum.sqlite` incluído, e guarda-o cifrado no Vercel Blob durante 14 dias. A frase «só no servidor, sem terceiros, apagados em 90 dias» não é literal.
- **Sem regressão:** A–F continuam refutados. O controlo positivo do opt-out foi feito na própria rota /configuracoes/.
- **Mutantes:** 43 no total, 36 mortos pela suíte do autor e 2 equivalentes. Com o patch 07 ficam 0 vivos não equivalentes.
- **Número corrigido:** o `preview.js` tem **394 852 B** (folga **5 148 B** no teto 400 000). Não mudou desde `acc1c218`. Os 394 811 B são os do `1de30fac`.

## Aplicado no ponto seguro (commit deste SEG-4)
- **Patch 04:** interruptor no rodapé do /entrar/, para retirar o consentimento sem conta, e texto do interruptor corrigido.
- **Patch 06:** a cota parte do `COUNT(*)` da hora no banco, por isso sobrevive a reinícios.
- **Patch 07:** só testes.
- `tests/opy/rum*.mjs`: **28/28**. `gerar-entrar-bundle --verificar`: igual.

## Pendente (antes de deploy)
1. **Patch 05 (texto da /privacidade/: onde retirar sem conta).** Altera texto aprovado, por isso **precisa do OK do operador**.
2. **Backup com `rum.sqlite`.** O operador escolhe: tirar o `rum.sqlite` do tar, ou mudar o texto.
3. **Ronda 3 do validador** sobre o resultado. A regra do spec é não fechar com ressalva grave ou média aberta.
4. Depois disso: CI, merge, deploy (aprovação via API, R18-deploy), verificação pós-deploy, SEG-5/6 e o relatório no Desktop.

**Produção continua em `1de30fac`.** Não houve merge nem deploy. O PR #30 continua aberto.

## Decisões do operador depois da R2 (2026-12-20) e aplicação
- **Patch 05: APROVADO como está.** A `/privacidade/#desempenho` passa a dizer «ou, sem conta, no rodapé da página de entrada («Medição de desempenho»)». Teste: `tests/opy/rum-retirar-texto.mjs`.
- **Backup: TIRAR o `rum.sqlite` do tar** (o texto não muda). Razão do operador: o Vercel Blob é terceiro; a exclusão mantém a promessa literal e os 90 dias exatos, sem 14 dias extra, e não acrescenta a Vercel como sub-processador do RUM. O RUM é descartável num restauro.
  - `deploy/opy/backup/opy-backup.sh`: `tar czf … --exclude='rum.sqlite*' -C /d .`, com comentário a explicar. O padrão apanha também o `-wal` e o `-shm`.
  - `deploy/opy/README.md` («O quê»): «exceto o `rum.sqlite`».
  - **Como chega à VPS:** o `publicar.sh:74` faz rsync de `deploy/opy/backup`, por isso entra com o deploy. O caminho exato que o cron chama (`/etc/cron.d/casa-opy-backup`) **não foi lido** nesta sessão.
  - **O tar da VPS é o busybox do `alpine`.** Foi conferido pela fonte, **não executado** (não há docker nesta máquina):
    - a config do aports (Busybox 1.38.0) tem `CONFIG_FEATURE_TAR_FROM=y`, `CONFIG_FEATURE_TAR_LONG_OPTIONS=y` e `CONFIG_FEATURE_TAR_CREATE=y`;
    - o `exclude_file()` do `archival/tar.c` casa um padrão relativo no início do nome e depois de cada «/», por isso apanha `./rum.sqlite*`.
  - **Teste `tests/opy/rum-backup.mjs`:**
    - confere a linha do script;
    - corre o mesmo padrão com o tar do sistema (GNU no CI, GNU do Git no Windows) sobre dados sintéticos. Saem o `rum.sqlite`, o `-wal` e o `-shm`; ficam `community.sqlite(-wal)`, `payments.sqlite` e `media/`;
    - morre nos 4 mutantes: sem exclusão, sem `*`, só `-wal`, e `*.sqlite*`, que tira tudo;
    - `sh -n` ok.
- **A `main` avançou durante a pausa.** Os PRs #31–#33 (stories) foram publicados por terceiros e `/api/health` = `2e6f5844`. A linha «Produção continua em `1de30fac`» acima valia no ponto seguro; agora a produção está em `2e6f5844`.
  - Merge `a87ceed7` (`origin/main` → ramo). O conflito ficou só na linha `<head>` do `page.php`: fica a da main, com as 2 tags do `rum.js`.
  - Bundle do /entrar/: `--verificar` igual.
- **Testes:**
  - `tests/opy/rum*.mjs`: **31/31**.
  - Suíte completa isolada: **372 · 358 pass · 5 fail**. As 5 estão no conjunto das 6 que já falham na base `1de30fac` (Fotógrafos, multistore-full-e2e, Pagamentos 2.0, shipping-multistore, vídeo leve). Nenhuma é nova.
