# UTAC 041.1 — Fecho

| Entrega | Estado |
|---|---|
| `.github/workflows/medir-vps.yml` (só workflow_dispatch, `permissions: {}` / `contents: read`) | ✅ PR #8, merge 8685a12e. O squash foi feito pelo operador com `--admin` e `[skip actions]`, e não houve run do deploy.yml |
| Comandos só de leitura e fixos; nenhum valor de secret | ✅ (ver os desvios abaixo) |
| Execução + artifact | ✅ run 50398340140, todos os passos verdes; aprovação do ambiente production dada na UI pelo operador |
| `_logs/UTAC041.1_MEDICAO.md` | ✅ |
| Plano do UTAC 041 atualizado | ✅ adendo no `Desktop/PLANO-MIGRACAO-BANCO-ETNIAS.pdf` (a versão anterior ficou guardada como `_v1_antes-041.1.pdf`) |
| Validador adversarial | ✅ APROVADO COM RESSALVAS (ver abaixo) |

## Desvios do enunciado (todos mais restritivos)
1. **printenv:** só nomes de chaves e valores de uma lista fechada. O `grep '^OPY_'` do enunciado imprimiria OPY_SESSION_SECRET, OPY_VAPID_PRIVATE_KEY e OPY_TURN_SECRET.
2. **.env:** `grep '^KEY='` + `sed` + `cut` + filtro `^[A-Z][A-Z0-9_]*$`. Com um `cut` simples, uma linha de comentário ou um valor multilinha sairia inteiro.
3. **compose:** sha256 e linhas selecionadas, em vez de `head -80`.
4. **/data:** só existe dentro do container (volume `casa-opy_opy-data`), por isso tudo passa por `docker exec`. As contagens usam `node:sqlite` com readOnly + `query_only`, porque o container não tem sqlite3.
5. **Saída:** vai para um artifact com 1 dia de retenção, e o host aparece como `<host>`. O repo é público.
6. **Ambiente:** o job usa `environment: production`, porque os secrets são do ambiente e não do repo.

## SEG4 (validador adversarial)
- ⚠️ **Corrigido.** Abrir em `readOnly` um WAL sem `-wal`/`-shm` cria esses dois arquivos. O script agora não abre a base nesse caso. Na VPS os dois arquivos existiam, por isso nada foi criado.
- ⚠️ **Corrigido.** O host do SSH aparecia nas mensagens de erro do ssh. Agora é trocado por `<host>`.
- ⚠️ **Tratado no merge.** O merge na main dispararia o deploy.yml. Usou-se `[skip actions]`.
- ℹ️ **Correu sem querer.** O validador executou localmente o passo «Medir» extraído. Parou em `DEPLOY_SSH_USER: unbound variable`, antes do ssh, e nada chegou à VPS.
- ℹ️ **Por SHA.** As actions estão fixadas por tag e não por SHA.
- ℹ️ **Chave root.** O workflow usa a chave root do deploy.
- ℹ️ **Sempre verde.** Com `continue-on-error`, o job fica verde mesmo que um passo falhe. Ler sempre o artifact.

## Dívida nova (vai para o UTAC 037 / 039)
- 🔴 **Rollback de dados ineficaz.** O backup e o restauro do publicar.sh tratam só o `community.json`, parado desde 04/12. O app lê `community.sqlite` (publicar.sh:32 e :62).
- 🟠 **Truncamento de followEvents.** Estão em 5000, que é o teto de `slice(-5000)`: o truncamento silencioso está ativo.
- 🟡 **Arquivos órfãos em /data.** Há um `community.json.<uuid>.tmp` de 3,6 MB (09/11) e dois `antes-importacao-*`.
- 🟡 **CI vermelho na main.** `unit` (19 falhas) e `audit` (crítico/alto) falham na main desde 1f3b6fb8. Foi isso que obrigou ao merge com `--admin`.
- 🟡 **Falso negativo no cron.** O grep do cron do medir-vps devolve rc=2 por causa de um glob vazio e escreve «(nenhum cron…)» logo depois de listar o arquivo.

## Tempo
O HI5 era de 15 min e passou. O tempo extra foi à espera do scope `workflow`, da decisão sobre o bypass e da aprovação na UI, tudo do lado do operador.
