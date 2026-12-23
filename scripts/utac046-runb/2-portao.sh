#!/usr/bin/env bash
# RUN B, mudança 2: instala o gate-deploy.sh com limite de tempo no rsync da gaiola. Nunca o executa.
# Uso: 2-portao.sh ver|aplicar|desfazer
. "$(dirname "$0")/comum.sh"
G=/usr/local/bin/gate-deploy.sh; COPIA=$EST/portao.antes
SHA_ANTES=03d702cf35d52f009e1726509840373fab1e688d1340139474ec24e1e8f2e9fc
NOVO=$(sha "$AQUI/portao-novo")
instala() { # por troca de nome: uma sessão em curso continua a ler o ficheiro antigo até ao fim
  bash -n "$1" && install -o root -g root -m 755 "$1" "$G.runb" && mv -f "$G.runb" "$G" && [ "$(sha "$G")" = "$2" ] && [ "$(stat -c %a:%u:%g "$G")" = 755:0:0 ]
}
[ "$(sha "$AQUI/portao-antes")" = "$SHA_ANTES" ] && [ -n "$NOVO" ] && [ "$NOVO" != "$SHA_ANTES" ] || falha 'o pacote não traz os portões esperados'
atual=$(sha "$G")
case "$atual" in "$SHA_ANTES") qual=antes;; "$NOVO") qual=novo;; *) qual=desconhecido;; esac

case "${1:-}" in
ver) diz "portao: instalado=$qual sha=${atual:0:8} novo=${NOVO:0:8}";;
aplicar)
  [ $qual != novo ] || { diz 'portao: o novo já está instalado'; exit 0; }
  [ $qual = antes ] || falha "o portão instalado (${atual:0:8}) não é o esperado; nada foi alterado"
  [ "$(chroot /srv/casa-opy-gate/jail /usr/bin/rsync --timeout=60 --version | head -c 5)" = rsync ] || falha 'o rsync da gaiola não aceita --timeout; nada foi alterado'
  cp -a "$G" "$COPIA" && [ "$(sha "$COPIA")" = "$SHA_ANTES" ] || falha 'não consegui guardar o portão atual; nada foi alterado'
  if ! instala "$AQUI/portao-novo" "$NOVO"; then instala "$COPIA" "$SHA_ANTES"; falha "instalação falhou; portão agora: $(sha "$G" | cut -c1-8)"; fi
  diz "portao: aplicado, sha=${NOVO:0:8}"
  ;;
desfazer)
  [ $qual != antes ] || { diz 'portao: o de antes já está instalado'; exit 0; }
  [ $qual = novo ] || falha "o portão instalado (${atual:0:8}) não é o do RUN B; nada foi alterado"
  instala "$AQUI/portao-antes" "$SHA_ANTES" || falha "não consegui repor; portão agora: $(sha "$G" | cut -c1-8)"
  diz "portao: desfeito, sha=${SHA_ANTES:0:8}"
  ;;
*) falha 'uso: ver|aplicar|desfazer';;
esac
