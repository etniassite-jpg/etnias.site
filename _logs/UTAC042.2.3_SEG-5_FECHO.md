# UTAC 042.2.3 — SEG-5 (FECHO): portão SSH na chave da IA + restaurar a main

Data: 2026-12-19, 18:20–19:25Z. Executor: Hermes Agent. Validador: subagente separado, read-only (rondas 5, 6 e 7).

## Veredito
**FECHADO COM RESSALVAS DECLARADAS.** A IA do Karuan mantém o acesso SSH pela chave antiga, agora com
`restrict,command="/usr/local/bin/gate-deploy.sh"`: leitura de docker permitida, docker de escrita publica a
main pelo `publicar.sh` (backup 037 + smoke + volta), rsync/scp do cliente neutralizado num chroot, resto
negado. O pipeline passou para uma chave nova sem portão. A produção está na main e a deriva (issue #12) foi
corrigida e fechada.

## Checklist do enunciado
| item | estado | prova |
|---|---|---|
| Diagnóstico da VPS (usuários, chaves, docker group, sudo) | ✔ | `_logs/UTAC042.2.3_SEG-1.md` §2; runs `50522877264`, `50523708234` |
| Script de gate criado e testado | ✔ | `deploy/opy/gate-deploy.sh` (sha256 `0f28938a…`), `gate-deploy-main.sh` (`e5569f26…`); runs `50524857096`, `50525506365`, `50526785804`, `50528605638` |
| `command=` aplicado na chave da IA (com backup) | ✔ | 3 chaves antigas com `command=gate-deploy.sh,restrict`; backups `/root/.ssh/authorized_keys.bak-20261219-*`; run `50524722620` |
| (R18-2) OPA ou cosign | — | não feito por decisão R18-2 (fase 2) |
| Produção de volta na main | ✔ | deploy.yml run `50525244412`; gate runs `50525506365`/`50526785804`/`50528605638`; health `3d344964`; vigia `50528758389` ALINHADO |
| Gate testado (compose redireciona; arbitrário nega) | ✔ | runs acima: `docker compose up -d --build` → main; `id`/`cat /etc/shadow`/`docker inspect` negados; `docker ps`/`logs` permitidos |
| Pipeline intacto | ✔ | run `50525244412` (ci + deploy-production verdes com a chave nova) |
| 5.ª ronda do validador | ✔ (+6.ª e 7.ª) | `_logs/UTAC042.2.3_SEG-4_VALIDADOR.md` + `_R5`/`_R7` |
| Logs SEG-1..SEG-5 versionados | ✔ | este commit |
| Issue #12 fechada | ✔ | CLOSED/COMPLETED 18:49:14Z (a vigia fechou) |
| 042.2.3 FECHADO | ✔ com ressalvas | abaixo |

## Ressalvas e pendências declaradas
| ID | o quê |
|---|---|
| P-jail-mknod | dentro do chroot, `-a`/`-D` ainda permitem `mknod` para `jail/in` durante a sessão (BAIXA; `/in` 700, apagado antes/depois). Correção de 1 linha: `--no-devices --no-specials` nos args do chroot |
| P-jail-cluster | o cluster curto do rsync aceita qualquer letra; a contenção depende do chroot (BAIXA) |
| P-deploy-sem-ci | o caminho do portão corre o `publicar.sh` do commit atual da main sem o job `ci` nem aprovação do environment (não há token GitHub na VPS); a main é protegida pelo ruleset (lint/build/unit/gate-baseline) |
| P-churn | qualquer docker de escrita da chave portada (ex. `docker exec`, `compose down`) dispara uma publicação da main (sem efeito na produção; consome tempo/backups) |
| P-logs | `docker logs` permitido em qualquer contentor do host (inclui waha/homolog); decisão R18-3 declarada, risco de dados de terceiros em logs assumido pelo operador |
| P-chaves | a `gate_self` (`from=127.0.0.1,::1`, sem `command=`) e a chave nova do pipeline (só no secret) têm root pleno por desenho; se a IA/Karuan criar outra chave em `authorized_keys`, o portão não a apanha — monitorar |
| P-preview | `/srv/casa-opy/preview/preview.js` continua com os bytes do branch (não é usado pelo build nem servido — a vigia prova o servido); limpar num UTAC de saneamento |
| P-backups | `/root/.ssh/authorized_keys.bak-*` acumulam-se no VPS (600) |
| P-vigia-rede | um run da vigia (`50526930187`) deu DIVERGENTE por falha de rede runner→site e abriu a issue #13, fechada pelo run seguinte (`50527355134`); é a P-C5/P-rede já conhecida |
| P-gate_self | a chave local do publicar.sh vive em `/root/.ssh/gate_self` (600); se o `publicar.sh` do portão falhar por known_hosts, regenerar |

## O que ficou no repo (main)
- `deploy/opy/gate-deploy.sh`, `deploy/opy/gate-deploy-main.sh` (novos).
- `_logs/UTAC042.2.3_SEG-1.md`, `_SEG-2_EXECUCAO.md`, `_SEG-3_VALIDACAO.md`, `_SEG-4_VALIDADOR.md`,
  `_SEG-4_VALIDADOR_R5.md`, `_SEG-4_VALIDADOR_R7.md`, `_SEG-5_FECHO.md` (novos).
- Workflows de instalação/medição (`gate-karuan.yml`, `medir-vps-acessos.yml`) **removidos** da main
  (R4 do validador); o código fica no histórico do git.
- Ruleset 29784472 e environment `production`: não tocados (confirmado pelo validador: `updated_at` anterior
  ao UTAC).

## Estado final (19:17Z, run `50528758389`)
- `/api/health` = `{"ok":true,"commit":"3d344964"}`; vigia `VEREDITO=ALINHADO`; preview.js 385521 B `2ec3837e…`.
- `authorized_keys`: 5 linhas (3 com portão, pipeline nova, gate_self).
- Issues abertas: nenhuma.
- Produção em `3d344964` (ancestral de main `eb2b105e`; o resto são só logs/comandos `[skip actions]`).

## Próximos UTACs sugeridos (fora do escopo deste)
1. Saneamento: `--no-devices --no-specials` no chroot (P-jail-mknod), limpar `/srv/casa-opy/preview/preview.js`
   do branch, aparar backups de `authorized_keys`, decidir sobre a cópia `/srv/casa-opy-gate/main`.
2. 042.1 (bundle) retoma (R18 pendente).
3. Fase 2 do R18-2 (OPA Docker authz) se a IA passar a correr docker dentro da VPS.
