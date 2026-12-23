#!/usr/bin/env bash
# Ensaio da mudança 3 num runner descartável (root).
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'só corre num runner descartável do GitHub'; exit 2; }
S="$(cd "$(dirname "$0")" && pwd)"; R=/root/gate-deploy.sh.antes-04224; T=$(mktemp -d)
git config --global --add safe.directory "$(cd "$S/../.." && pwd)"
bash "$S/pacote.sh" "$T/p"; echo fica > /root/gate-deploy.sh.outro
passo() { # ação  rc  texto
  bash "$T/p/3-limpeza.sh" "$1" > "$T/s" 2>&1 && rc=0 || rc=$?; cat "$T/s"
  [ $rc = "$2" ] && grep -q -- "$3" "$T/s" || { tail /root/utac046-runb/*.log; echo "ENSAIO FALHOU: $1 esperava rc=$2 «$3»"; exit 1; }; }
install -m 755 "$T/p/portao-antes" $R; passo ver 0 igual-ao-git; [ -e $R ]
passo aplicar 0 apagado; [ ! -e $R ]; [ -e /root/gate-deploy.sh.outro ]; passo aplicar 0 'já não existe'
passo desfazer 0 reposto; cmp $R "$T/p/portao-antes"; [ "$(stat -c %a:%u $R)" = 755:0 ]; passo desfazer 0 'já lá está'
echo '# mudado' >> $R; passo aplicar 1 'nada foi apagado'; [ "$(tail -1 $R)" = '# mudado' ]; passo desfazer 1 'nada foi alterado'
rm $R; ln -s /etc/hostname $R; passo aplicar 1 estranho; [ -L $R ]
echo 'ENSAIO 3 OK'
