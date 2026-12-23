#!/usr/bin/env bash
# Ensaio da mudança 2 num runner descartável (root): instala os dois portões e fala com eles por rsync/scp, como um cliente.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'só corre num runner descartável do GitHub'; exit 2; }
S="$(cd "$(dirname "$0")" && pwd)"; G=/usr/local/bin/gate-deploy.sh; J=/srv/casa-opy-gate/jail; T=$(mktemp -d); export T
git config --global --add safe.directory "$(cd "$S/../.." && pwd)"
bash "$S/pacote.sh" "$T/p"; mkdir -p "$J/usr/bin"
cp /usr/bin/rsync "$J/usr/bin/"; ldd /usr/bin/rsync | grep -oE '/[^ ]+' | while read -r l; do install -D "$l" "$J$l"; done
install -m 755 "$T/p/portao-antes" $G
# Transporte: corre o portão instalado com o comando que o cliente pediu. Em sessão própria, como sob o sshd: o rsync cliente
# mata os seus filhos ao sair, e por SSH isso nunca chega ao portão.
cat > "$T/rsh" <<'RSH'
#!/usr/bin/env bash
shift; export SSH_ORIGINAL_COMMAND="$*" SSH_CONNECTION='203.0.113.1 1 127.0.0.1 22'; exec setsid -f -w "${PORTAO:-/usr/local/bin/gate-deploy.sh}"
RSH
chmod 755 "$T/rsh"
mkdir "$T/mau" "$T/bom"; mknod "$T/mau/dev" c 1 3; echo ok > "$T/mau/f"; head -c 3000000 /dev/urandom > "$T/bom/f"
quer() { [ "$1" = "$2" ] || { cat "$T/s" /root/utac046-runb/*.log /var/log/gate-deploy.log 2>/dev/null | tail -40; echo "ENSAIO FALHOU: $3 (esperava $2, veio $1)"; exit 1; }; }
corre() { bash "$T/p/2-portao.sh" "$1" > "$T/s" 2>&1 && rc=0 || rc=$?; cat "$T/s"; }
envia() { # limite  origem → rc e segundos
  local t0=$SECONDS; timeout -k 5 "$1" rsync -a -e "$T/rsh" "$T/$2/" vps:/srv/casa-opy/x/ > "$T/s" 2>&1 && rc=0 || rc=$?; seg=$((SECONDS-t0)); echo "  envio $2: rc=$rc em ${seg}s"; }
limpo() { for _ in 1 2 3 4 5 6; do [ -e "$J/in" ] || break; sleep 1; done; quer "$(pgrep -fc -- '/usr/bin/rsync --server' || true)" 0 'rsync do servidor ainda vivo'; [ ! -e "$J/in" ] || quer in apagado 'gaiola por limpar'; }

corre ver; quer "$(grep -c instalado=antes "$T/s")" 1 'ver antes'
envia 12 bom; quer $rc 0 'portão antigo aceita um envio normal'
envia 12 mau; quer $rc 124 'portão antigo pendura com um device'   # controlo: o defeito existe
pkill -f -- '/usr/bin/rsync --server' || true; sleep 1; rm -rf "$J/in" "$J/tmp"

corre aplicar; quer $rc 0 aplicar; corre aplicar; quer $rc 0 'aplicar outra vez'
envia 20 bom; quer $rc 0 'portão novo aceita um envio normal'; limpo
envia 100 mau; [ $rc != 0 ] && [ $rc != 124 ] && [ $seg -le 90 ] || quer "$rc/${seg}s" 'erro em ≤90s' 'portão novo corta a sessão pendurada'; limpo
tail -1 /var/log/gate-deploy.log | grep -q 'class=rsync decision=quarantine rc=[1-9]' || quer '' registo 'registo do corte'
# Limite de fora: o mesmo portão com 900 → 4 e sem o --timeout do rsync.
sed 's/timeout -k 10 900 chroot/timeout -k 10 4 chroot/; s/ --timeout=60 / /' $G > "$T/curto"; chmod 755 "$T/curto"; quer "$(diff $G "$T/curto" | grep -c '^>')" 2 'portão de ensaio'
PORTAO="$T/curto" envia 30 mau; [ $rc != 0 ] && [ $seg -le 15 ] || quer "$rc/${seg}s" 'erro em ≤15s' 'limite total'; limpo
tail -1 /var/log/gate-deploy.log | grep -q 'rc=124' || quer '' 'rc=124' 'registo do limite total'
# O resto do portão não mudou: comando estranho continua negado.
SSH_ORIGINAL_COMMAND='id' $G > "$T/s" 2>&1 && rc=0 || rc=$?; quer $rc 1 'comando fora da lista'

corre desfazer; quer $rc 0 desfazer; quer "$(sha256sum $G | cut -c1-8)" 03d702cf 'sha reposto'
echo '# outro' >> $G; corre aplicar; quer $rc 1 'recusa um portão desconhecido'; quer "$(tail -1 $G)" '# outro' 'não mexeu no desconhecido'
echo 'ENSAIO 2 OK'
