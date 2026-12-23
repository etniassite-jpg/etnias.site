#!/usr/bin/env bash
# RUN B, mudança 4: tira o 50-cloud-init.conf e alinha a linha PermitRootLogin do sshd_config com o que já está em vigor
# (prohibit-password; nunca «no»: o pipeline entra como root por chave). Os valores efetivos têm de ficar iguais.
# A volta fica agendada ANTES de mexer; só o «confirmar», numa ligação nova, a cancela. Só reload, nunca restart.
# Uso: 4-sshd.sh ver|aplicar|confirmar|desfazer
. "$(dirname "$0")/comum.sh"
F=/etc/ssh/sshd_config; I=/etc/ssh/sshd_config.d/50-cloud-init.conf; B=$EST/ssh; U=utac046-sshd-volta
efetivo() { sshd -T && sshd -T -C user=root,host=exemplo,addr=203.0.113.1 && sshd -T -C user=root,host=localhost,addr=127.0.0.1; }
linha_root() { [ "$(grep -c '^PermitRootLogin ' "$F")" = 1 ] && grep -qx "PermitRootLogin $1" "$F"; }
por_mudar() { [ -f "$I" ] && [ ! -L "$I" ] && [ "$(grep -vE '^[[:space:]]*(#|$)' "$I")" = 'PasswordAuthentication yes' ] && linha_root yes; }
mudado() { [ ! -e "$I" ] && linha_root prohibit-password; }
seguro() {
  local e; e=$(sshd -T) || return 1
  grep -qxE 'permitrootlogin (prohibit-password|without-password)' <<<"$e" && grep -qx 'passwordauthentication no' <<<"$e" && grep -qx 'pubkeyauthentication yes' <<<"$e"
}
servico() { systemctl is-active -q ssh.service; }
gate_self() { timeout 20 ssh -n -i /root/.ssh/gate_self -o BatchMode=yes -o IdentitiesOnly=yes -o ConnectTimeout=10 root@127.0.0.1 true; }
sem_volta() { systemctl stop "$U.timer"; ! systemctl is-active -q "$U.timer"; }
estado() { if por_mudar; then echo por-mudar; elif mudado; then echo mudado; else echo desconhecido; fi; }
volta() {
  bash "$EST/sshd-volta.sh" && sem_volta && falha "$1; reposto como estava"
  falha "$1; a reposição imediata falhou, a volta agendada tenta outra vez"
}

case "${1:-}" in
ver)
  sshd -t && s=ok || s=ERRO; seguro && v=certos || v=ERRADOS; gate_self && g=ok || g=FALHOU
  n=$(grep -rhsE '^[[:space:]]*ssh_pwauth' /etc/cloud/cloud.cfg /etc/cloud/cloud.cfg.d | wc -l)
  diz "sshd: estado=$(estado) sintaxe=$s valores_em_vigor=$v servico=$(systemctl is-active ssh.service) volta_agendada=$(systemctl is-active "$U.timer") gate_self=$g ssh_pwauth_no_cloud_init=$n"
  ;;
aplicar)
  ! mudado || { diz 'sshd: já está mudado'; exit 0; }
  por_mudar || falha 'os ficheiros não estão como no diagnóstico; nada foi alterado'
  sshd -t && servico && seguro || falha 'o sshd não está são antes de começar; nada foi alterado'
  gate_self || falha 'a ligação local gate_self já não funcionava antes; nada foi alterado'
  [ ! -e "$B" ] || mv "$B" "$B.anterior-$(date -u +%Y%m%d-%H%M%S)" || falha 'cópia anterior por arrumar; nada foi alterado'
  mkdir "$B" && cp -a "$F" "$I" "$B/" && cmp "$F" "$B/sshd_config" && cmp "$I" "$B/50-cloud-init.conf" && efetivo > "$B/efetivo" \
    && cp "$AQUI/4-sshd-volta.sh" "$EST/sshd-volta.sh" || falha 'não consegui guardar o estado atual; nada foi alterado'
  systemctl reset-failed "$U.service"
  systemd-run --quiet --on-active=10min --timer-property=AccuracySec=5s --unit="$U" /bin/bash "$EST/sshd-volta.sh" && systemctl is-active -q "$U.timer" \
    || falha 'não consegui agendar a volta automática; nada foi alterado'
  sed -i 's/^PermitRootLogin yes$/PermitRootLogin prohibit-password/' "$F" && rm -f -- /etc/ssh/sshd_config.d/50-cloud-init.conf && mudado || volta 'a edição falhou'
  sshd -t || volta 'o sshd -t reprovou'
  [ "$(efetivo)" = "$(cat "$B/efetivo")" ] || volta 'os valores em vigor mudavam'
  systemctl reload ssh.service && sleep 1 && servico || volta 'o reload falhou'
  diz 'sshd: aplicado, valores em vigor iguais; volta automática em 10 min até confirmar'
  ;;
confirmar) # corre numa ligação nova: chegar aqui já prova que o pipeline entra
  mudado && [ -f "$B/efetivo" ] && [ ! -e "$B/reposto" ] || falha 'não há mudança por confirmar'
  sshd -t && [ "$(efetivo)" = "$(cat "$B/efetivo")" ] && seguro || falha 'os valores em vigor não batem; a volta automática fica agendada'
  gate_self || falha 'a ligação local gate_self falhou; a volta automática fica agendada'
  sem_volta && mudado && [ ! -e "$B/reposto" ] || falha 'não consegui cancelar a volta automática'
  diz 'sshd: confirmado em ligação nova, gate_self ok, volta automática cancelada'
  ;;
desfazer)
  [ -f "$B/efetivo" ] || falha 'não há cópia guardada'
  if por_mudar; then sem_volta; diz 'sshd: já está como antes'; exit 0; fi
  mudado || falha 'os ficheiros foram mexidos depois do RUN B; nada foi alterado'
  bash "$EST/sshd-volta.sh" && por_mudar && [ "$(efetivo)" = "$(cat "$B/efetivo")" ] || falha 'a reposição falhou'
  sem_volta; diz 'sshd: desfeito, valores em vigor iguais'
  ;;
*) falha 'uso: ver|aplicar|confirmar|desfazer';;
esac
