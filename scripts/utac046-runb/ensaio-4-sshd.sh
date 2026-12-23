#!/usr/bin/env bash
# Ensaio da mudança 4 num runner descartável (root), com o sshd e o systemd reais e os ficheiros como os da VPS.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'só corre num runner do GitHub: troca a configuração do sshd da máquina'; exit 2; }
S="$(cd "$(dirname "$0")" && pwd)"; T=$(mktemp -d); F=/etc/ssh/sshd_config; I=/etc/ssh/sshd_config.d/50-cloud-init.conf
H=/etc/ssh/sshd_config.d/00-casa-opy-hardening.conf
cp "$S"/*.sh "$T/"; mv /etc/ssh/sshd_config.d "$T/sshd_config.d.runner"; mkdir -m 755 /etc/ssh/sshd_config.d
sed -i '/^[[:space:]]*PermitRootLogin/d; /^[[:space:]]*Match/,$d' "$F"
grep -q '^Include /etc/ssh/sshd_config.d/' "$F" || sed -i '1i Include /etc/ssh/sshd_config.d/*.conf' "$F"
printf 'PermitRootLogin yes\n' >> "$F"
printf '# endurecimento\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nPermitRootLogin prohibit-password\nMaxAuthTries 3\n' > "$H"
printf 'PasswordAuthentication yes\n' > "$I"; chmod 600 "$I"; printf 'PasswordAuthentication no\n' > /etc/ssh/sshd_config.d/60-cloudimg-settings.conf
mkdir -p /root/.ssh; chmod 700 /root/.ssh; ssh-keygen -q -t ed25519 -N '' -f /root/.ssh/gate_self
cat /root/.ssh/gate_self.pub >> /root/.ssh/authorized_keys; chmod 600 /root/.ssh/authorized_keys
systemctl restart ssh.service; sleep 1
ssh-keyscan -t ed25519 127.0.0.1 > /root/.ssh/known_hosts 2>/dev/null
foto() { { cat "$F" /etc/ssh/sshd_config.d/*; stat -c '%n %a %U:%G' "$F" /etc/ssh/sshd_config.d/*; } | sha256sum; }
diario() { tail -n 40 /root/utac046-runb/*.log; journalctl -u ssh -n 20 --no-pager; }
trap 'echo "ENSAIO FALHOU na linha $LINENO"; diario' ERR
passo() { # ação  rc  texto
  local rc=0; bash "$T/4-sshd.sh" "$1" > "$T/s" 2>&1 || rc=$?; cat "$T/s"
  if [ "$rc" != "$2" ] || ! grep -q -- "$3" "$T/s"; then echo "ENSAIO FALHOU: $1 esperava rc=$2 «$3», veio rc=$rc"; diario; exit 1; fi; }
entra() { ssh -n -i /root/.ssh/gate_self -o BatchMode=yes root@127.0.0.1 true; }
agendada() { systemctl is-active utac046-sshd-volta.timer || true; }
antes=$(foto); pid=$(systemctl show -p MainPID --value ssh.service); [ "$pid" != 0 ]

passo ver 0 'estado=por-mudar sintaxe=ok valores_em_vigor=certos'; passo confirmar 1 'não há mudança'; [ "$(foto)" = "$antes" ]
# Uma sessão aberta antes tem de sobreviver ao reload.
ssh -n -i /root/.ssh/gate_self -o BatchMode=yes root@127.0.0.1 'sleep 6; echo viva' > "$T/sessao" & sess=$!
sleep 1; passo aplicar 0 'volta automática em 10 min'; [ ! -e "$I" ]; [ "$(agendada)" = active ]; entra
[ "$(systemctl show -p MainPID --value ssh.service)" = "$pid" ]   # reload, não restart
wait $sess; [ "$(cat "$T/sessao")" = viva ]
passo confirmar 0 'cancelada'; [ "$(agendada)" != active ]; entra; passo aplicar 0 'já está mudado'; passo ver 0 'estado=mudado'
passo desfazer 0 'desfeito'; [ "$(foto)" = "$antes" ]; entra; passo desfazer 0 'já está como antes'
# Ninguém confirma: a volta automática repõe sozinha (aqui em 4 s em vez de 10 min).
sed 's/--on-active=10min/--on-active=4s/; s/AccuracySec=5s/AccuracySec=100ms/' "$S/4-sshd.sh" > "$T/4-sshd.sh"
passo aplicar 0 'aplicado'; [ "$(foto)" != "$antes" ]
for _ in $(seq 15); do if [ "$(foto)" = "$antes" ]; then break; fi; sleep 1; done
[ "$(foto)" = "$antes" ]; sleep 1; entra; passo confirmar 1 'não há mudança'
# Se o 00- deixasse de mandar, os valores em vigor mudavam: recusa à entrada e, sem essa defesa, repõe logo.
cp "$S/4-sshd.sh" "$T/"; sed -i 's/^PasswordAuthentication/#&/' "$H"; a2=$(foto)
passo aplicar 1 'nada foi alterado'; [ "$(foto)" = "$a2" ]
sed -i 's/ && servico && seguro / \&\& servico /' "$T/4-sshd.sh"
passo aplicar 1 'os valores em vigor mudavam; reposto como estava'; [ "$(foto)" = "$a2" ]; [ "$(agendada)" != active ]; entra
echo 'ENSAIO 4 OK'
