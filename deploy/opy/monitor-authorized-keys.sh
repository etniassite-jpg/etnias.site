#!/usr/bin/env bash
# UTAC 042.2.4 (Frente B) — monitor-authorized-keys.sh
# Corre como root NA VPS (cron, a cada 15 min: /etc/cron.d/monitor-authorized-keys).
#
# O que faz: qualquer chave em /root/.ssh/authorized_keys SEM `command=` e que nao esteja na allowlist
# (/etc/opy/monitor-allowlist.txt, so fingerprints SHA256) recebe
# `restrict,command="/usr/local/bin/gate-deploy.sh"` — o mesmo portao das chaves antigas da IA.
# Assim uma chave nova criada para root (pelo Karuan, pela IA ou por qualquer outro) nao abre um
# caminho sem portao: o acesso continua, mas passa a publicar a main pelo gate.
#
# Nao imprime nem regista material de chave: so fingerprints SHA256. Backup antes de cada edicao
# (/root/.ssh/authorized_keys.bak-monitor-<stamp>, 600) e, se `sshd -t` falhar, repoe o ficheiro.
# Alerta: /var/log/monitor-authorized-keys.log e, se existir, o webhook /root/.casa-opy/alert.url
# (o mesmo canal do opy-monitor.sh) + /var/log/casa-opy-alertas.log.
#
# Saida: linhas GATE_APLICADO=..., WARN=..., OK=...; exit 0 (nada a fazer ou feito), 1 (erro).
set -uo pipefail
LC_ALL=C

AK=/root/.ssh/authorized_keys
GATE=/usr/local/bin/gate-deploy.sh
ALLOW=/etc/opy/monitor-allowlist.txt
LOG=/var/log/monitor-authorized-keys.log
ALERT_LOG=/var/log/casa-opy-alertas.log
ALERT_URL=/root/.casa-opy/alert.url
LOCK=/run/monitor-authorized-keys.lock

mkdir -p /run /etc/opy 2>/dev/null || true
touch "$LOG" 2>/dev/null && chmod 600 "$LOG" 2>/dev/null || true
log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*" >> "$LOG" 2>/dev/null || true; }

exec 9>"$LOCK" || exit 0
flock -n 9 || { log "outra execucao em curso; sair"; exit 0; }

[ -f "$AK" ] || { log "ERRO: $AK nao existe"; echo "ERRO=authorized_keys ausente"; exit 1; }
[ -f "$ALLOW" ] || { log "ERRO: $ALLOW nao existe; nada foi alterado"; echo "ERRO=allowlist ausente"; exit 1; }
[ -x "$GATE" ] || { log "ERRO: $GATE nao existe ou nao e executavel"; echo "ERRO=gate ausente"; exit 1; }

alerta() { # mensagem (sem material de chave)
  local msg="$1"
  printf '%s %s\n' "$(date -u +%FT%TZ)" "$msg" >> "$ALERT_LOG" 2>/dev/null || true
  if [ -f "$ALERT_URL" ]; then
    curl -s -m 10 -d "Etnias ALERTA: $msg" "$(cat "$ALERT_URL")" >/dev/null 2>&1 || true
  fi
}

alteradas=0
novo="$(mktemp /root/.ssh/ak.XXXXXX)" || { log "ERRO: mktemp falhou"; exit 1; }
chmod 600 "$novo"

while IFS= read -r linha || [ -n "${linha:-}" ]; do
  case "$linha" in
    ''|\#*) printf '%s\n' "$linha" >> "$novo"; continue ;;
  esac
  fp="$(printf '%s\n' "$linha" | ssh-keygen -lf - 2>/dev/null | awk '{print $2}')"
  if [ -z "${fp:-}" ]; then
    printf '%s\n' "$linha" >> "$novo"          # linha que nao se le: nao se mexe
    log "LINHA_NAO_LIDA mantida"
    continue
  fi
  case "$linha" in
    *command=*)
      printf '%s\n' "$linha" >> "$novo" ;;     # ja tem portao (ou outro command=): nao se mexe
    *)
      if grep -qF -- "$fp" "$ALLOW"; then
        printf '%s\n' "$linha" >> "$novo"      # allowlist: pipeline / gate_self
      else
        printf 'restrict,command="%s" %s\n' "$GATE" "$linha" >> "$novo"
        alteradas=$((alteradas + 1))
        log "GATE_APLICADO fp=$fp"
        echo "GATE_APLICADO=$fp"
      fi ;;
  esac
done < "$AK"

# Outros authorized_keys (nao sao editados: so avisa).
outros=""
for f in /home/*/.ssh/authorized_keys; do
  [ -f "$f" ] || continue
  outros="$outros $f"
  echo "WARN=authorized_keys_fora_do_root:$f"
  log "WARN authorized_keys fora do root: $f"
done

if [ "$alteradas" -gt 0 ]; then
  stamp="$(date -u +%Y%m%d-%H%M%S)"
  cp -p "$AK" "/root/.ssh/authorized_keys.bak-monitor-$stamp" || { log "ERRO: backup falhou; nada alterado"; rm -f "$novo"; exit 1; }
  if install -m 600 -o root -g root "$novo" "$AK.tmp" && mv -f "$AK.tmp" "$AK"; then
    if sshd -t 2>>"$LOG"; then
      systemctl reload ssh 2>>"$LOG" || service ssh reload 2>>"$LOG" || true
      log "OK alteradas=$alteradas"
      echo "OK_ALTERADAS=$alteradas"
      alerta "chave SSH nova sem portao apanhada: portao aplicado em $alteradas chave(s) (fingerprints SHA256 e backup em /root/.ssh; ver /var/log/monitor-authorized-keys.log)"
    else
      cp -p "/root/.ssh/authorized_keys.bak-monitor-$stamp" "$AK"
      log "ERRO sshd -t falhou; authorized_keys reposto do backup $stamp"
      echo "ERRO=sshd_t"
      exit 1
    fi
  else
    cp -p "/root/.ssh/authorized_keys.bak-monitor-$stamp" "$AK" 2>/dev/null || true
    log "ERRO: falha ao instalar authorized_keys; reposto"
    echo "ERRO=install"
    exit 1
  fi
fi
rm -f "$novo"
echo "OK_SEM_ALTERACOES=$((alteradas == 0 ? 1 : 0))"
log "fim alteradas=$alteradas sem_portao_restantes=$(grep -cve '^[[:space:]]*$' -e '^#' "$AK" 2>/dev/null || echo '?')"
exit 0
