# UTAC 046-AUTO — SEG-4: estado e ações do operador (23/12/2026)

**Estado: não fechado.** Falta o merge do #102 e o ruleset. Até lá o `guardiao-guarda` não protege os PRs e nenhum guardião é obrigatório.

## Ações do operador, por ordem
1. **Mergear o #102** com `RamonBaretec`: `gh pr merge 102 --admin --merge`. O `guardiao-guarda` está vermelho de propósito: o PR muda o guardião.
2. **Aplicar o ruleset**: `node UTAC046-AUTO_ruleset.mjs`, rever, e `node UTAC046-AUTO_ruleset.mjs --aplicar`. O script usa sozinho a conta `etniassite-jpg`; não é preciso trocar a conta ativa. Não acrescenta bypass.
3. **Decidir o PR #95** (D-046-9) antes de publicar: está na ponta da `main`.
4. **Cancelar os runs de deploy obsoletos** e publicar com **Run workflow** em `deploy.yml` (main, DEPLOY). Leva o 042 e tudo o que estiver na ponta.
5. **Governança e assinatura** (D-046-2, D-046-4 a D-046-6): decisões e comandos nos documentos do operador.
6. (Opcional) Publicar o ramo `utac045/auditoria-karuan` e cumprir o GATE 9 do 045.

## A saber
- Qualquer mudança futura aos guardiões reprova no `guardiao-guarda` e pede o merge do operador com `--admin`. É intencional.
- Depois do ruleset, os PRs #72 e #73 precisam de atualizar o ramo para terem os checks novos.
- Se uma issue disser «POR REVERTER», a reversão é à mão, por PR.
- Nada foi publicado, nenhum ruleset, conta ou chave foi alterado.
