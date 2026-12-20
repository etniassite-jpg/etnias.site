# UTAC 042.6.1 — SEG-6: fecho

**Estado: FECHADO.** O RUM com consentimento LGPD está no ar em `1f0de48c` (PR #30, deploy run 50667533948; ver o SEG-5). Não fica nenhuma ressalva GRAVE nem MÉDIA aberta. Os MENOR e INFO restantes passam para o **042.6.2** (§6).

## 1. Honestidade de prazo

- **HI5 ultrapassado.** O HI5 era de 120 min. Comecei por volta das 10:05Z (07:05 BRT, logo a seguir ao fecho do 042.7.1), e o deploy terminou às 19:11:42Z.
- **O que o fez estourar:**
  - o rebase e a re-medição com controlo positivo (A-3);
  - 6 rondas do validador (R1–R6), cada uma com servidor fresco por caso e mutação;
  - duas entradas da main a meio (PRs #31–#33 e #34), cada uma com novo merge;
  - as esperas pelas decisões do operador (patch 05, backup, R5) e pela aprovação do deploy do #34 (15:13Z → 19:07Z). As rondas R4–R6 correram durante essa espera.
- **A regra do spec não foi aplicada à letra.** O spec mandava fechar a Fase 0 e declarar o resto 042.6.2 se o HI5 estourasse. O operador mandou continuar até ao deploy («Opção 1»), com rondas extra e teto na R6.

## 2. Registos pedidos pelo operador

- **Causa real dos testes vermelhos:** eram 5, não 2. O `CREATE TABLE` declarava a coluna `nav` duas vezes («duplicate column name»). Está no adendo `UTAC042.6_SEG-1-ADENDO.md`, §«Correções registadas no fecho do 042.6.1».
- **`rum.sqlite`:** nasce no **1.º envio com consentimento**, não no arranque do servidor (adendo, mesmo §). Em produção confirmou-se pelo 204 do R4b (SEG-5).
- **`preview.js`:** **394 852 B**, folga de **5 148 B** no teto de 400 000. O fix do DDL foi no `rum.mjs` e não toca no `preview.js`. Os +41 B sobre o `1de30fac` (394 811) são o gancho `window.OpyRum?.renderSettings?.(lgpd)`. O valor servido em produção é igual (SEG-5, P1).
- **/guardiao/:** INP p95 **447 ms** a 4x CPU (p50 262, máx 656; 1x: p95 121). É um **achado separado (R18-5)**, não corrigido aqui; vai para o UTAC de performance.
- **Limitação:** nos dados sintéticos, /chat/ e /mercado/ estão **vazios** (sem conversas nem produtos), por isso o INP medido aí é de UI vazia (R18-F2).
- **Backup:** o **`rum.sqlite` foi tirado do tar** do `deploy/opy/backup/opy-backup.sh` (`--exclude='rum.sqlite*'`, que tira também `-wal` e `-shm`). É uma decisão LGPD do operador: o Vercel Blob é terceiro, e assim a promessa «só no servidor do Etnias, sem serviços de terceiros, apagados em 90 dias» fica literal. O README foi corrigido nos 2 sítios. A prova real é o 1.º backup depois do deploy (SEG-5 §4).
- **INFO do WAL:** um leitor aberto na hora da purga atrasa o TRUNCATE até à purga seguinte (SEG-5 §5). Fica como INFO conhecido.

## 3. Validador adversarial: 6 rondas (detalhe no SEG-4 e nos 6 relatórios)

| ronda | alvo | veredito | achados | patches |
|---|---|---|---|---|
| R1 | `acc1c218` | aprovado com ressalvas | 2 MÉDIO (texto prometia anonimato, L6; sem teto global / IPv6 por endereço) + 1 MENOR (`rum.js` sem testes) | 01/02/03 |
| R2 | `d178882d` | **REPROVADO** | 1 MÉDIO (sem retirada do consentimento sem conta, LGPD art. 8 §5); MENOR: texto do interruptor, teto só em memória, 4 mutantes, backup com `rum.sqlite`; 43 mutantes | 04/06/07; 05 com o OK do operador; backup por decisão do operador |
| R3 | `1648be81` | APROVADO | 3 MENOR (rodapé desatualizado; «(ligar)» consentia sem aviso; 8 mutantes) | 08/09/10 |
| R4 | `8256b9aa` / `46bdbb63` | APROVADO | 2 MENOR (foco perdido, WCAG 2.4.3; 8 mutantes) | 11/12 |
| R5 | `0fe862c6` | APROVADO | 2 MENOR (salto de scroll no toque, introduzido pelo 11; 4 mutantes) | 13/14 |
| R6 (curta, com teto) | `c6b5ecd4` | **APROVADO** | 2 MENOR + 4 INFO → 042.6.2 | — |

## 4. Suítes e CI (final)

- `tests/opy/rum*.mjs`: **53/53**.
- Suíte completa local isolada (`c6b5ecd4`): 394 testes · 381 pass · 4 fail. As 4 são do conjunto que já falha na base `1de30fac` (Fotógrafos, multistore-full-e2e, Pagamentos 2.0, shipping-multistore). **Nenhuma falha nova.**
- CI do PR (`54910756`): lint, build, gate-baseline e unit verdes. O `audit` falha, como antes (036.3).
- CI do deploy (`1f0de48c`): job `ci` success.

## 5. Fora do âmbito (pré-existente)

- **CSP na /privacidade/:** o `<style>` inline do `legal.php` é bloqueado pela CSP `style-src 'self'` (1 erro de consola por visita). Já existia em `2e6f5844`, antes do RUM. Vai para a fila (ops/036.x).
- **Horário do backup:** o README diz 03:30 BRT e o `docs/ETNIAS_SERVIDOR.md` diz 06:30.

## 6. Para o 042.6.2 (MENOR/INFO, nada bloqueante)

1. **R6 MENOR 1 (defeito real, raro):** ao misturar teclado com toque ou rato (reabrir o aviso pelo rodapé com o teclado, subir a página e tocar no botão que já tinha o foco), o `:focus-visible` mantém-se e a página salta para o rodapé. O consentimento fica certo. Correção sugerida: `event.detail === 0` como sinal de teclado, com o `:focus-visible` como recurso.
2. **R6 MENOR 2 (lacuna de teste):** o mutante A08 (`catch { teclado = true }`) sobrevive.
3. A /privacidade/ não diz `movel` nem `midia_pedidos` (R2 #10).
4. A imagem `alpine` do backup não tem versão fixa, e o busybox não foi executado (R3 #6). A prova é o 1.º backup.
5. A /privacidade/ e os /termos/ não carregam o `rum.js` (mede-se menos do que se diz, nunca mais) (R4 #6).
6. O mapa do throttle e o `MAX_KEYS` sob muitos /64 (R2 #6, INFO).
7. Ler o `rum.sqlite` de produção pelo `medir-vps.yml` (contagem de linhas, sem conteúdo), se o operador o autorizar.

## 7. Fila depois deste UTAC

**039 → 036.2 → 036.3 → performance (inclui /guardiao/ INP 447 ms) → ops.**

## 8. Higiene

- Worktree `wt-utac042.6`: removido depois de apagar as junctions com `[System.IO.Directory]::Delete` (ver o relatório do Desktop).
- Os 6 worktrees dos validadores foram removidos por eles, sem junctions.
- Provas: `C:\Users\Moltbot\utac042\u04261\` (out/, ferramentas em `utac042\tools\*-04261.mjs`, `pos-deploy-04261.mjs`) e `u04261v1` … `u04261v6`.
