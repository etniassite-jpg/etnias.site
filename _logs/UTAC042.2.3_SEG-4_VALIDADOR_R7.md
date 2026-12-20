# UTAC 042.2.3 — Ronda 7 (3.ª do validador, adversarial, READ-ONLY)

Escopo: refutar o FIX da quarentena (chroot) do portão SSH. Alvo: `deploy/opy/gate-deploy.sh` @ `eb2b105e`
(sha256 `0f28938a685cce34b3e64bc8bc785b7496aae77cd300a6b2b1069b980c2c9d96`), VPS = runs 50528482417 /
50528605638 / 50528758389, fonte do rsync 3.5.2 em `validador04223/r6`.

## (a) Veredicto

**APROVADO COM RESSALVAS** — o buraco MÉDIO da r6 está FECHADO; sobra uma ressalva BAIXA de defesa-em-profundidade
(mknod dentro da gaiola) e duas notas herdadas.

## (b) R1/FIX: **FECHADO** (com prova)

1. **Ordem chroot→exec, destino substituído.** `gate-deploy.sh:104-109`: exige `$JAIL/usr/bin/rsync` executável,
   apaga/recria `jail/in` e `jail/tmp` (700) e só depois `chroot "$JAIL" /usr/bin/rsync --server "${a[@]:2:$((n-3))}" /in/`.
   O destino do cliente (`a[n-1]`) é **descartado** e substituído por `/in/`; o `chroot` ocorre **antes** do `exec`,
   logo qualquer `chdir`/path do cliente resolve-se já dentro da nova raiz. Escrita fora do chroot: **não**.
2. **Opções do cliente: todas passam por allowlist estrita** (`-a[A-Za-z0-9.]+`, `.`, whitelist longa, `--exclude=|--include=`).
   Fora da lista → `ok=0` → `deny`. `--sender` (pull), `--daemon`, `--temp-dir`, `--backup-dir`, `--link-dest`,
   `--compare-dest`, `--copy-dest`, `--files-from`, `--log-file`, `--iconv`, `--rsh`, `--filter=`, `--chmod/--chown`,
   `--partial-dir`, `--confine-root`, `--insecure-links` → todos **negados**. Sem glob (`set -f`), sem shell,
   `CHARS_RE` proíbe aspas, `$ ; | & ( ) < > \`` e newline.
3. **`-e`/shell_cmd é INERTE no servidor** (provado na fonte): `shell_cmd` só é consumido em `main.c:1770 do_cmd(...)`
   (caminho de cliente) e em `main.c:1567/1601` (daemon_connection, modo daemon). `--server` não faz `execvp`/`system`
   em nada; só `fork()`. Sem `/bin/sh` na gaiola e `-e` sem argumento válido (o token seguinte não passaria a validação).
4. **Sem leitura do host:** a gaiola tem só rsync + libs do ldd + `/etc/passwd` (root→/bin/false) + `/etc/group` +
   `mknod /dev/null` + `/in` e `/tmp` vazios. Não há `/proc`, nem shell, nem sshd. Nada a exfiltrar; `/in` é
   apagado antes e depois (`rm -rf`), e o verificador do run 50528605638 mostra a gaiola vazia.
5. **A gaiola foi realmente exercitada:** run 50528482417 → `chroot "$JAIL" /usr/bin/rsync --version` →
   `rsync version 3.5.2 protocol version 33`. Run 50528605638: `docker ps/logs rc=0`, `inspect rc=1`, `id rc=1`,
   `cat /etc/shadow rc=1`, **`rsync rc=0`** com `class=rsync decision=quarantine rc=0`, `docker compose up -d --build`
   → `main=3d344964`, smoke 200/200/401, `Pronto`. 50528758389: vigia ALINHADO em 3d344964. Issues #12/#13 fechadas.
6. **scp:** destino reescrito para `$JAIL/in/<base>`, `base ^[A-Za-z0-9._-]+$` (fallback `arquivo`), resto das
   opções só `^-[A-Za-z]+$`. `-o`/`-S` com argumento colado falham (têm `=`/`/`), logo não há `ProxyCommand`.
   `base=".."` é impossível (o `case *..*` no destino nega antes). `scp -f` (pull) só leria `jail/in`, que está
   vazio porque é limpo antes de cada ligação → nada a ler.

## (c) Ressalvas restantes

- **R-A (BAIXA, defesa-em-profundidade):** o portão não acrescenta `--no-devices --no-specials` (ou `--drop-D`) nem
  `--confine-root=/in`. Como `-a` implica `-D` e o cliente pode enviar `-D` (regex `^-[A-Za-z0-9.]+$`), o receiver
  corre como root **dentro** do chroot e pode `mknod` para dentro de `jail/in` (`r6/generator.c:2460-2465` e `:2939`,
  `drop_devices=0`). A gaiola contém o caminho, mas não o `mknod`; um cliente que estacione o protocolo mantém o nó
  (ex.: `b 8:0`, modo 666) em `/srv/casa-opy-gate/jail/in` durante a sessão. Mitigações presentes: `/in` 700,
  `rm -rf` antes/depois, 3.5.2 usa `atomic_create` (cria via temporário+rename, não escreve através do nó) e
  `secure_relpath/O_NOFOLLOW`. Explorabilidade prática: baixa (exige outro processo privilegiado a abrir o nó).
  Correção de 1 linha: `args=(/usr/bin/rsync --server --no-devices --no-specials "${a[@]:2:$((n-3))}" /in/)`.
- **R-B (BAIXA, mesma raiz):** o cluster curto `-[A-Za-z0-9.]+` aceita qualquer letra (`-D -K -l -L -L -X -A …`), pelo
  que a contenção depende só do chroot, não do allowlist. Aceitável para paths, mas é o que habilita R-A.
- **R-C (nota herdada, não é buraco da quarentena):** `authorized_keys` (linhas=5 no run) tem 3 chaves
  `command=gate-deploy.sh,restrict`, 1 `pipeline-nova` **sem command=** (shell root; só existe no secret do GitHub)
  e 1 `gate_self` **sem command=** mas `from=127.0.0.1,restrict` (exige já ser root no host). A chave da IA está
  corretamente trancada; nada nelas permite alterar `authorized_keys` pelo portão.
- **R-D (nota):** `scp` não passa por chroot (corre no host como root), confinado só pelo destino reescrito.

## (d) O que NÃO provei

- Não executei nada na VPS (ronda read-only): não tentei `-D`/mknod ao vivo, `--inplace` escrevendo através de
  symlink/nó, nem sessão rsync estacionada. A conclusão sobre atomic_create/no-write-through vem da leitura de
  `r6/generator.c` (não li `atomic_create` inteiro nem `receiver.c`).
- Assumi que o rsync da VPS ("3.5.2 protocol 33") é o mesmo código-fonte de `r6`; não confirmei binário/build.
- Não auditei `gate-deploy-main.sh` (sha `e5569f26…`) nem o `publicar.sh` — fora do escopo desta ronda.
- Não testei se `scp -t` com `base="."` ou nome de ficheiro hostil do protocolo escapa de `jail/in` (o destino é
  `jail/in/.`); só verifiquei que `..` está bloqueado no destino.
