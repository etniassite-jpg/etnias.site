# UTAC 042.2.3 — SEG-4 (VALIDADOR ADVERSARIAL): 3 rondas separadas (5.ª, 6.ª e 7.ª)

Validador SEPARADO (subagente com contexto próprio, read-only, instruído a REFUTAR; nunca auto-verificação).
Relatórios completos: `_logs/UTAC042.2.3_SEG-4_VALIDADOR_R5.md` e `_logs/UTAC042.2.3_SEG-4_VALIDADOR_R7.md`.

## Ronda 5 (estado após a Frente D, antes de qualquer correção)
**APROVADO COM RESSALVAS.** As 7 afirmações (A1..A7) confirmadas com prova de run/ficheiro. Ressalvas:
| ID | grav. | achado |
|---|---|---|
| R1 | GRAVE | quarentena rsync/scp era só reescrita de caminho: symlink para `/usr/local/bin` + segundo `rsync -aK` escreveria fora de `/srv/casa-opy-gate/upload` |
| R2 | ALTA | leitura permitia `docker inspect`/`docker compose config` (expõem o ambiente dos contentores: segredos) e `docker logs` de outros contentores (waha etc.) |
| R3 | MÉDIA | qualquer comando com `docker` publicava a main (`docker ps; id` publicou); sem job `ci` nem aprovação no caminho do portão |
| R4 | MÉDIA | workflows de instalação/medição (com capacidade root) ficavam na main |
| R5 | BAIXA/MÉDIA | `/srv/casa-opy/preview/preview.js` (não usado pelo build) continuava com os bytes do branch |
| R6 | BAIXA | comentário do workflow dizia host mascarado; o artifact mostra `srv2135798` |
| R7 | BAIXA | higiene: `cd` de leitura aceitava `..`; `git status` redundante; backups de authorized_keys acumulam |

## Ronda 6 (refuta o FIX `2f1aac83`: pasta temporária + `--no-links`, inspect/config negados, `cd ..`, compostos)
**APROVADO COM RESSALVAS.** R1 fechado no mecanismo essencial, **mas** o fix deixou um buraco MÉDIO: as opções
do cliente no `rsync --server` (cluster `-[A-Za-z0-9.]+` e opções longas) permitiam `-e`, `iconv`,
`setup_protocol` e afins; a proteção dependia de `--no-links` acrescentado depois. (A ronda terminou no limite
de iterações antes de escrever o relatório; o achado está no resumo da ronda e no cabeçalho desta série.)

## Ronda 7 (refuta o FIX `3d344964`: chroot)
**APROVADO COM RESSALVAS** — *o buraco MÉDIO da ronda 6 está FECHADO*: R1/FIX **FECHADO** (código + runs).
- ordem chroot→exec, destino do cliente descartado e substituído por `/in/`;
- opções do cliente só passam allowlist estrita; `--sender`, `--temp-dir`, `--link-dest`, `--files-from`,
  `--rsh`, `-e` etc. negados; `-e`/shell_cmd é inerte no servidor (fonte: `main.c`);
- gaiola só com rsync + libs + `/etc/passwd` (root→/bin/false) + `/etc/group` + `/dev/null` + `/in`, `/tmp`
  (700, apagados antes e depois); sem `/proc`, sem shell, sem sshd; `rsync version 3.5.2 protocol version 33`
  corre dentro (run `50528482417`) e o upload de teste deu `rc=0` (run `50528605638`).
Ressalvas restantes (todas BAIXA):
| ID | achado | tratamento |
|---|---|---|
| R-A | `-a`/`-D` ainda permitem `mknod` para dentro de `jail/in` durante a sessão (prática baixa: `/in` 700, `rm -rf` antes/depois, rsync 3.5.2 sem write-through) | **declarado** (P-jail-mknod; correção de 1 linha: `--no-devices --no-specials` nos args do chroot) |
| R-B | cluster curto aceita qualquer letra (`-D -K -l -X …`); a contenção depende do chroot | declarado |
| R-C | `pipeline-nova` sem `command=` (existe só no secret do GitHub) e `gate_self` sem `command=` mas `from="127.0.0.1,::1",restrict` | por desenho (R18-1) |
| R-D | `scp` não passa por chroot (destino fixo em `jail/in/<base>` validado) | declarado |
Não provado (declarado pelo validador): nada foi executado na VPS (ronda read-only); o `mknod`/`-D` não foi
tentado ao vivo; `gate-deploy-main.sh` e `publicar.sh` ficaram fora do escopo dessa ronda.

## Veredicto final da execução
**FECHAR COM RESSALVAS DECLARADAS.** O portão intercepta a chave da IA (provado com a própria chave antiga, run
`50524857096`, e com chave de teste, runs `50525506365`/`50526785804`/`50528605638`), redireciona docker de
escrita para o `publicar.sh` da main (backup 037 + smoke + volta), mantém o pipeline (chave nova, run
`50525244412`), a produção está na main (vigia ALINHADO `50528758389`), issue #12 fechada. As ressalvas que
sobram são de defesa-em-profundidade (BAIXA) ou limites declarados (R3/R5/P-*), não buracos da quarentena.
