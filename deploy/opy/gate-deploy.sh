#!/usr/bin/env bash
# UTAC 042.2.3 — gate-deploy.sh: portão SSH da chave da IA do Karuan (instalado como command= em authorized_keys).
#
# Recebe o comando pedido em SSH_ORIGINAL_COMMAND e NUNCA o executa através de um shell.
#   1. docker de ESCRITA (compose up/down/build/restart, run, create, start, rm, build, exec, ...)
#      -> não é executado: publica a main em produção pelo publicar.sh canónico (backup 037, teste de
#         fumaça, health check e volta automática).
#   2. docker de LEITURA (ps, logs, inspect, images, version, info, stats, top, port, diff, image ls,
#      container ls, compose ps/logs/config/ls/images/top) -> corre o comando pedido, com os argumentos
#      validados um a um (sem shell, sem glob, sem caracteres de controlo).
#   3. rsync/scp do cliente para /srv/casa-opy -> aceite e guardado em quarentena
#      (/srv/casa-opy-gate/upload/...), nunca em /srv/casa-opy.
#   4. Qualquer outro comando -> negado com mensagem genérica.
# Registo: /var/log/gate-deploy.log (600) — data, IP do cliente, classe e decisão (nunca o comando nem segredos).
set -uo pipefail
export LC_ALL=C
set -f

UPLOAD=/srv/casa-opy-gate/upload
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
  READ_RE='^[[:space:]]*(cd[[:space:]]+/srv/casa-opy(/[A-Za-z0-9._/-]*)?[[:space:]]*&&[[:space:]]*)?docker[[:space:]]+(compose[[:space:]]+(ps|logs|config|ls|images|top)|ps|logs|inspect|images|version|info|stats|top|port|diff|image[[:space:]]+ls|container[[:space:]]+ls)([[:space:]]+[A-Za-z0-9._/@:=+,-]+)*[[:space:]]*$'
  if [[ "$CMD" =~ $READ_RE ]]; then
    dir=; rest="$CMD"
    CD_RE='^[[:space:]]*cd[[:space:]]+(/srv/casa-opy[^[:space:];&|]*)[[:space:]]*&&[[:space:]]*(docker[[:space:]].*)$'
    if [[ "$CMD" =~ $CD_RE ]]; then
      dir="${BASH_REMATCH[1]}"; rest="${BASH_REMATCH[2]}"
    fi
    read -r -a argv <<< "$rest"
    [ "${argv[0]:-}" = docker ] || deny others
    if [ -n "$dir" ]; then cd -- "$dir" || deny others; fi
    log docker-read allow 0
    exec "${argv[@]}"
  fi
  # Leitura com argumentos que não passam a lista fechada (aspas, formatos, pipes): negar, não publicar.
  READHINT_RE='(^|[^A-Za-z0-9_.-])docker[[:space:]]+((compose[[:space:]]+(ps|logs|config|ls|images|top))|(image[[:space:]]+ls)|(container[[:space:]]+ls)|(ps|logs|inspect|images|version|info|stats|top|port|diff))([[:space:]]|$)'
  if printf '%s' "$CMD" | grep -qE "$READHINT_RE"; then
    deny others
  fi
  # Escrita (ou docker não reconhecido): publica a main pelo caminho seguro.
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
  new="$UPLOAD${dest#/srv/casa-opy}"
  case "$dest" in
    */) mkdir -p -- "$new" || deny others;;
    *) mkdir -p -- "$(dirname -- "$new")" || deny others;;
  esac
  a[$((n-1))]="$new"
  log rsync quarantine 0
  exec rsync "${a[@]}"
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
  new="$UPLOAD${dest#/srv/casa-opy}"
  case "$dest" in
    */) mkdir -p -- "$new" || deny others;;
    *) mkdir -p -- "$(dirname -- "$new")" || deny others;;
  esac
  a[$((n-1))]="$new"
  log scp quarantine 0
  exec "${a[@]}"
fi

# ---------------------------------------------------------------- 4) resto
deny others
