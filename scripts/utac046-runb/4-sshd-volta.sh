#!/usr/bin/env bash
# Repõe a configuração do sshd de antes da mudança 4. Corre sozinho ao fim de 10 min se ninguém confirmar, ou pelo desfazer.
# É copiado para /root/utac046-runb e não depende de mais nada.
set -uo pipefail
B=/root/utac046-runb/ssh
cp -a "$B/sshd_config" /etc/ssh/sshd_config && cp -a "$B/50-cloud-init.conf" /etc/ssh/sshd_config.d/50-cloud-init.conf || exit 1
sshd -t && systemctl reload ssh.service || exit 1
date -u +%FT%TZ > "$B/reposto"
