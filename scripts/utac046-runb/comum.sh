# UTAC 046 — RUN B: base comum dos scripts que corrigem a VPS. TEMPORÁRIO: sai da main no fecho.
# O repo e os logs do CI são públicos: só as linhas RUNB saem para fora; o resto fica na VPS em /root/utac046-runb (700).
set -uo pipefail
export LC_ALL=C
umask 077
trap '' PIPE   # se a ligação cair, o script acaba o que começou
[ "$(id -u)" = 0 ] || { echo 'RUNB FALHOU: precisa de root'; exit 1; }
AQUI="$(cd "$(dirname "$0")" && pwd)"
EST=/root/utac046-runb
C=casa-opy-opy-1
mkdir -p "$EST"; chmod 700 "$EST"
exec 3>&1 >>"$EST/$(basename "$0" .sh).log" 2>&1
diz() { printf 'RUNB %s\n' "$*" >&3; printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
falha() { diz "FALHOU: $*"; exit 1; }
sha() { sha256sum "$1" 2>/dev/null | cut -d' ' -f1; }
saude() { timeout 15 docker exec "$C" wget -qO- -T 8 http://127.0.0.1:8101/api/health; }   # {"ok":true,"commit":"…"}
