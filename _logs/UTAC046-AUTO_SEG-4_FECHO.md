# UTAC 046-AUTO — SEG-4: fecho (23/12/2026)

**Estado: 046-AUTO FECHADO.** Os 4 guardiões estão na `main` e correm em todos os PRs. Ainda **não são obrigatórios**: isso depende do passo 1, que é do operador. Até lá, um PR com um guardião vermelho pode ser mergeado.

PRs: #92 `6b66ee5d`, #98 `4f197c89`, #101 `74aecc36`, #102 `ac547086`, e este (#111).

## Runbook do operador
1. **Ruleset:** `node UTAC046-AUTO_ruleset.mjs`, rever, e repetir com `--aplicar`. Não acrescenta bypass.
2. **PR #95** (D-046-10): decidir entre reverter e acrescentar testes, antes de publicar.
3. **Deploy:** cancelar os runs obsoletos e publicar com **Run workflow** em `deploy.yml` (main, DEPLOY).
4. **Chaves de assinatura:** gerar as duas e entregar só as públicas (D-046-6).
5. **Organização:** decidir e transferir, segundo a proposta (D-046-2, D-046-4).
6. **Mirror:** criar a cópia noutra conta do operador.

## A saber
- Qualquer mudança futura aos guardiões reprova no `guardiao-guarda` e pede o merge do operador com `--admin`. É intencional; foi assim que o #102 entrou.
- Os PRs abertos antes do #102 têm de atualizar o ramo para terem os checks novos.
- Se uma issue disser «POR REVERTER», a reversão é à mão, por PR.
- Fora deste UTAC: publicar o ramo `utac045/auditoria-karuan` e o GATE 9 do 045.
- Nenhum deploy, ruleset, conta ou chave foi alterado.
