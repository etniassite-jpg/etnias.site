#!/usr/bin/env bash
# UTAC 042.2.3 — gate-deploy.sh: portão SSH da chave da IA do Karuan (instalado como command= em authorized_keys).
#
# Recebe o comando pedido em SSH_ORIGINAL_COMMAND e NUNCA o executa através de um shell.
#   1. docker de ESCRITA (compose up/down/build/restart, run, create, start, rm, build, exec, ...)
#      -> não é executado: publica a main em produção pelo publicar.sh canónico (backup 037, teste de
#         fumaça, health check e volta automática).
#   2. docker de LEITURA (ps, logs, images, version, info, stats, top, port, diff, image ls,
#      container ls, compose ps/logs/ls/images/top) -> corre o comando pedido, com os argumentos
#      validados um a um (sem shell, sem glob, sem caracteres de controlo). `docker inspect` e
#      `docker compose config` ficam de fora (mostram o ambiente/segredos dos contentores): negados.
#   3. rsync/scp do cliente para /srv/casa-opy -> aceite mas neutralizado: o rsync --server corre
#      dentro de uma gaiola chroot (/srv/casa-opy-gate/jail: só rsync + bibliotecas + /in e /tmp
#      vazios) e o scp escreve em /srv/casa-opy-gate/jail/in; o conteúdo é apagado no fim de cada
#      ligação. Nada toca /srv/casa-opy e nenhum caminho/opção do cliente sai da gaiola.
#   4. Qualquer outro comando (ou docker com metacaracteres de shell) -> negado com mensagem genérica.
# Registo: /var/log/gate-deploy.log (600) — data, IP do cliente, classe, decisão e rc (nunca o comando).
set -uo pipefail
export LC_ALL=C
set -f

BASE=/srv/casa-opy-gate
JAIL=/srv/casa-opy-gate/jail
MAIN=/usr/local/bin/gate-deploy-main.sh
LOG=/var/log/gate-deploy.log

CMD="${SSH_ORIGINAL_COMMAND-}"
CLIENT_IP="${SSH_CONNECTION:-}"
CLIENT_IP="${CLIENT_IP%% *}"
[ -n "$CLIENT_IP" ] || CLIENT_IP=-

log() {
  printf '%s ip=%s class=%s decision=%s rc=%s\n' \
    "$(date -u +%FT%TZ)" "$CLIENT_IP" "$1" "$2" "${3:-}" >> "$LOG" 2>/dev/null || true
}

deny() {
  log "${1:-others}" deny 1
  printf 'Operação não permitida neste acesso.\n' >&2
  exit 1
}

# ---------------------------------------------------------------- 1/2) docker
if printf '%s' "$CMD" | grep -qE '(^|[^A-Za-z0-9_.-])docker(-compose)?([[:space:]]|$)'; then
  # Leitura: só o comando inteiro contra a lista fechada, sem ; | & $ ( ) < > ` nem globs.
  READ_RE='^[[:space:]]*(cd[[:space:]]+/srv/casa-opy(/[A-Za-z0-9._/-]*)?[[:space:]]*&&[[:space:]]*)?docker[[:space:]]+(compose[[:space:]]+(ps|logs|ls|images|top)|ps|logs|images|version|info|stats|top|port|diff|image[[:space:]]+ls|container[[:space:]]+ls)([[:space:]]+[A-Za-z0-9._/@:=+,-]+)*[[:space:]]*$'
  if [[ "$CMD" =~ $READ_RE ]]; then
    dir=; rest="$CMD"
    CD_RE='^[[:space:]]*cd[[:space:]]+(/srv/casa-opy[^[:space:];&|]*)[[:space:]]*&&[[:space:]]*(docker[[:space:]].*)$'
    if [[ "$CMD" =~ $CD_RE ]]; then
      dir="${BASH_REMATCH[1]}"; rest="${BASH_REMATCH[2]}"
    fi
    read -r -a argv <<< "$rest"
    [ "${argv[0]:-}" = docker ] || deny others
    if [ -n "$dir" ]; then
      case "$dir" in *..*) deny others;; esac
      cd -- "$dir" || deny others
    fi
    log docker-read allow 0
    exec "${argv[@]}"
  fi
  # Leitura com argumentos fora da lista fechada (aspas, formatos, pipes) ou inspect/config: negar.
  if printf '%s' "$CMD" | grep -qE '(^|[^A-Za-z0-9_.-])docker[[:space:]]+((compose[[:space:]]+(ps|logs|config|ls|images|top))|(image[[:space:]]+ls)|(container[[:space:]]+ls)|(ps|logs|inspect|images|version|info|stats|top|port|diff))([[:space:]]|$)'; then
    deny others
  fi
  # Comandos compostos (metacaracteres de shell) não são "docker de escrita": negar.
  if printf '%s' "$CMD" | grep -qE '[;&|`$()<>]'; then
    deny others
  fi
  # Escrita: publica a main pelo caminho seguro.
  log docker-write redirect pending
  "$MAIN"; rc=$?
  log docker-write redirect "$rc"
  exit "$rc"
fi

# ---------------------------------------------------------------- 3a) rsync --server
CHARS_RE='^[-A-Za-z0-9._@:=+,*/ ]+$'
if [[ "$CMD" =~ ^rsync[[:space:]]+--server[[:space:]]+ ]] && [[ "$CMD" =~ $CHARS_RE ]]; then
  read -r -a a <<< "$CMD"
  n=${#a[@]}
  [ "${a[0]}" = rsync ] && [ "$n" -ge 4 ] || deny others
  dest="${a[$((n-1))]}"
  [[ "$dest" =~ ^/srv/casa-opy(/[A-Za-z0-9._/-]*)?$ ]] || deny others
  case "$dest" in *..*) deny others;; esac
  ok=1
  for ((i=2; i<n-1; i++)); do
    t="${a[$i]}"
    if [ "$t" = "." ]; then continue; fi
    if [[ "$t" =~ ^-[A-Za-z0-9.]+$ ]]; then continue; fi
    case "$t" in
      --delete|--delete-before|--delete-during|--delete-after|--delete-delay|--delete-excluded|\
      --partial|--append|--append-verify|--inplace|--checksum|--whole-file|--numeric-ids|\
      --no-implied-dirs|--relative|--itemize-changes|--stats|--human-readable) continue;;
      --exclude=*|--include=*)
        [[ "$t" =~ ^--[-A-Za-z0-9._=*/+]+$ ]] && continue;;
    esac
    ok=0
  done
  [ "$ok" = 1 ] || deny others
  # Quarentena: rsync do cliente corre DENTRO de uma gaiola (chroot) só com o binário rsync e
  # as suas bibliotecas; o destino é /in (dentro da gaiola) e é apagado no fim. Nenhum caminho
  # do cliente (nem opções como --temp-dir/-e/--link-dest) sai da gaiola.
  [ -x "$JAIL/usr/bin/rsync" ] || deny others
  rm -rf -- "$JAIL/in" "$JAIL/tmp" 2>/dev/null
  mkdir -p "$JAIL/in" "$JAIL/tmp" || deny others
  chmod 700 "$JAIL/in" "$JAIL/tmp"
  # UTAC 042.2.4 (P-jail-mknod): o rsync do cliente pode pedir -D/-a (devices+specials) e, dentro da
  # gaiola, criava nodes de dispositivo como root. --no-devices --no-specials vem DEPOIS das opcoes do
  # cliente (a ultima ganha) e o rsync passa a ignorar esse pedido.
  # UTAC 046: um cliente que mande um device mesmo assim fica desalinhado com o servidor, e a sessao nunca
  # acabava. --timeout corta ao fim de 60 s sem trafego; o timeout de fora corta qualquer sessao aos 15 min.
  args=(/usr/bin/rsync --server "${a[@]:2:$((n-3))}" --no-devices --no-specials --timeout=60 /in/)
  timeout -k 10 900 chroot "$JAIL" "${args[@]}"; rc=$?
  rm -rf -- "$JAIL/in" "$JAIL/tmp" 2>/dev/null
  log rsync quarantine "$rc"
  exit "$rc"
fi

# ---------------------------------------------------------------- 3b) scp -t
if [[ "$CMD" =~ ^scp[[:space:]]+ ]] && [[ "$CMD" =~ $CHARS_RE ]]; then
  read -r -a a <<< "$CMD"
  n=${#a[@]}
  [ "${a[0]}" = scp ] && [ "$n" -ge 3 ] || deny others
  dest="${a[$((n-1))]}"
  [[ "$dest" =~ ^/srv/casa-opy(/[A-Za-z0-9._/-]*)?$ ]] || deny others
  case "$dest" in *..*) deny others;; esac
  for ((i=1; i<n-1; i++)); do
    [[ "${a[$i]}" =~ ^-[A-Za-z]+$ ]] || deny others
  done
  base="${dest##*/}"
  [[ "$base" =~ ^[A-Za-z0-9._-]+$ ]] || base=arquivo
  rm -rf -- "$JAIL/in" 2>/dev/null
  mkdir -p "$JAIL/in" || deny others
  chmod 700 "$JAIL/in"
  a[$((n-1))]="$JAIL/in/$base"
  "${a[@]}"; rc=$?
  rm -rf -- "$JAIL/in" 2>/dev/null
  log scp quarantine "$rc"
  exit "$rc"
fi

# ---------------------------------------------------------------- 4) resto
deny others
