#!/usr/bin/env bash
# UTAC 043 — RUN A: diagnóstico da VPS. TEMPORÁRIO: sai da main no fecho do UTAC.
# Corre na VPS por stdin. Não altera configuração, donos, serviços nem containers. Não chama o gate-deploy.sh nem o
# publicar.sh. As únicas escritas são numa pasta própria em /tmp (cópia da gaiola para o teste do mknod), apagada no fim.
set -uo pipefail
export LC_ALL=C
APP=/srv/casa-opy; GATE=/srv/casa-opy-gate; JAIL=$GATE/jail; C=casa-opy-opy-1
sec() { printf '\n===== %s =====\n' "$1"; }
run() { echo "\$ $*"; timeout 60 "$@" 2>&1; local rc=$?; [ $rc -eq 0 ] || echo "[rc=$rc]"; }

sec 'sistema'
run date -u +%FT%TZ; run uname -r; run sh -c '. /etc/os-release; echo "$PRETTY_NAME"'; run df -h / /tmp
for x in at systemd-run rsync sshd sqlite3; do echo "$x: $(command -v $x || echo ausente)"; done

sec 'sshd: serviço'
for u in ssh.service sshd.service ssh.socket; do echo "$u active=$(systemctl is-active $u 2>&1) enabled=$(systemctl is-enabled $u 2>&1)"; done
sec 'sshd: sintaxe'
run sshd -t
sec 'sshd: valores efetivos'
CHAVES='^(permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|usepam|permitemptypasswords|authenticationmethods|allowusers|allowgroups) '
echo '# sshd -T'; sshd -T 2>&1 | grep -E "$CHAVES"
echo '# sshd -T -C user=root (endereço externo de exemplo)'; sshd -T -C user=root,host=exemplo,addr=203.0.113.1 2>&1 | grep -E "$CHAVES"
sec 'sshd: ficheiros'
run ls -la /etc/ssh/sshd_config.d/
for f in /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*; do
  [ -f "$f" ] && { echo "--- $f (sem comentários)"; grep -nEv '^[[:space:]]*(#|$)' "$f"; }
done
sec 'authorized_keys: contagem e impressões digitais (sem material de chave)'
echo "linhas=$(grep -cEv '^[[:space:]]*(#|$)' /root/.ssh/authorized_keys 2>/dev/null) com_portao=$(grep -c 'command="/usr/local/bin/gate-deploy.sh"' /root/.ssh/authorized_keys 2>/dev/null)"

sec 'donos em /srv/casa-opy'
for u in 501 1000 casa-opy node; do echo "utilizador $u: $(getent passwd "$u" || echo 'não existe')"; done
run stat -c '%n uid=%u gid=%g modo=%a' $APP $APP/preview $APP/deploy $APP/scripts $APP/legacy-media
echo '# ficheiros por uid:gid e pasta'
timeout 90 nice find $APP -xdev -printf '%U:%G %P\n' 2>/dev/null | awk '{split($2,p,"/"); n[$1" "(p[1]==""?".":p[1])]++} END{for(k in n) print n[k], k}' | sort -k2,2 -k1,1nr

sec 'resíduos'
run ls -la $JAIL $JAIL/in $JAIL/tmp
run sh -c 'ls -la /root/gate-deploy.sh* /root/.ssh/authorized_keys.bak* 2>&1'
run sh -c "ls -la $APP $APP/deploys"
sec 'portão instalado (só hash e opções; não é executado)'
run sha256sum /usr/local/bin/gate-deploy.sh /usr/local/bin/gate-deploy-main.sh
grep -n -- '--no-devices --no-specials /in/' /usr/local/bin/gate-deploy.sh 2>&1 || echo 'opções AUSENTES'

sec 'crons'
run ls -la /etc/cron.d
for f in /etc/cron.d/*; do grep -qE 'opy|authorized' "$f" 2>/dev/null && { echo "--- $f"; grep -vE '^#' "$f"; }; done
run sh -c 'tail -n 5 /var/log/monitor-authorized-keys.log; ls -la --time-style=full-iso /var/log/monitor-authorized-keys.log /var/log/casa-opy-monitor.log /var/log/casa-opy-status 2>&1'
sec 'bancos e backup diário (só tamanhos)'
run docker exec $C sh -c 'ls -la /data/*.sqlite* /data/community.json'
run sh -c 'ls -la /var/backups/casa-opy | tail -n 12; tail -n 3 /var/log/casa-opy-backup.log'

sec 'vigia 21/12 19:15 UTC'
CADDY=$(docker ps --format '{{.Names}}' 2>/dev/null | grep -i caddy | head -1)
echo "caddy=${CADDY:-nenhum}"
for x in $C $CADDY; do docker inspect -f '{{.Name}} StartedAt={{.State.StartedAt}} Restarts={{.RestartCount}}' "$x" 2>&1; done
if [ -n "${CADDY:-}" ]; then
  echo '# pedidos por minuto e classe de status, 19:05–19:30 (sem IP nem URI)'
  timeout 90 docker logs --timestamps --since 2026-12-21T19:05:00Z --until 2026-12-21T19:30:00Z "$CADDY" 2>&1 | awk '
    {m=substr($1,12,5); l[m]++} /handled request/ {a[m]++; if(match($0,/"status":[0-9]+/)) s[m" "substr($0,RSTART+9,1)"xx"]++; if($0~/curl\//) k[m]++}
    END{for(m in l) print m, "linhas="l[m], "pedidos="a[m]+0, "curl="k[m]+0; for(x in s) print x, s[x]}' | sort
fi
echo '# journal do sistema na janela (sem sshd)'
timeout 60 journalctl --since '2026-12-21 19:10:00 UTC' --until '2026-12-21 19:25:00 UTC' --no-pager -o short-iso 2>&1 | grep -v 'sshd' | tail -n 60
echo '# casa-opy-monitor.log do dia'
grep -h '2026-12-21T19' /var/log/casa-opy-monitor.log* 2>/dev/null | tail -n 20 || true

sec 'mknod no container do app (esperado: falha)'
docker exec $C sh -c 'id -u; mknod /tmp/u043-dev c 1 3; r=$?; rm -f /tmp/u043-dev; exit $r' 2>&1; rc=$?
echo "MKNOD_CONTAINER rc=$rc $([ $rc -eq 0 ] && echo PERMITIDO || echo RECUSADO)"

sec 'mknod na gaiola do rsync (cópia da gaiola em /tmp; mesmo comando que o portão monta)'
T=$(mktemp -d /tmp/utac043.XXXXXX) || exit 1
trap 'rm -rf -- "$T"' EXIT
mkdir -p "$T/jail" "$T/src" "$T/limpo"
tar -C "$JAIL" --exclude=./in --exclude=./tmp -cf - . | tar -C "$T/jail" -xf -
mknod "$T/src/dispositivo" c 1 3; echo ok > "$T/src/normal"; echo ok > "$T/limpo/normal"   # só um device; o fifo pendurou o teste do 042.2.4
cat > "$T/rsh" <<'RSH'
#!/usr/bin/env bash
# rsync chama: rsh <host> rsync --server <opções> . <destino>. Monta os argumentos como o gate-deploy.sh.
shift; a=("$@"); n=${#a[@]}
exec chroot "$U043_JAIL" /usr/bin/rsync --server "${a[@]:2:$((n-3))}" ${U043_EXTRA:-} /in/
RSH
chmod 700 "$T/rsh"
# device_criado=nao só é recusa se a sessão acabou e o ficheiro normal chegou; rc=124 é o rsync pendurado, não uma recusa.
prova() { # nome  opções-extra-do-servidor  origem  opções-do-cliente
  rm -rf -- "$T/jail/in" "$T/jail/tmp"; mkdir -p "$T/jail/in" "$T/jail/tmp"
  U043_JAIL="$T/jail" U043_EXTRA="$2" timeout 8 rsync $4 -e "$T/rsh" "$T/$3/" exemplo:/srv/casa-opy/x/ 2>&1
  local rc=$? d=nao f=nao
  [ -c "$T/jail/in/dispositivo" ] && d=sim; [ -f "$T/jail/in/normal" ] && f=sim
  echo "MKNOD_GAIOLA caso=$1 rc=$rc device_criado=$d ficheiro_normal=$f"
}
P='--no-devices --no-specials'
prova controlo_sem_opcoes '' src -a
prova portao_com_device "$P" src -a
prova portao_sem_device "$P" limpo -a
prova portao_cliente_sem_D "$P" src -rlptgo
echo "processos rsync da sonda ainda vivos: $(pgrep -fc -- "$T" || true)"
sec 'fim'
