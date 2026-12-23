#!/usr/bin/env bash
# RUN B, mudança 3: apaga /root/gate-deploy.sh.antes-04224, só se for cópia exata do portão que está no git (03d702cf…).
# Uso: 3-limpeza.sh ver|aplicar|desfazer
. "$(dirname "$0")/comum.sh"
SHA_ANTES=03d702cf35d52f009e1726509840373fab1e688d1340139474ec24e1e8f2e9fc
R=/root/gate-deploy.sh.antes-04224
[ "$(sha "$AQUI/portao-antes")" = "$SHA_ANTES" ] || falha 'o pacote não traz o portão esperado'
if [ -L "$R" ] || { [ -e "$R" ] && [ ! -f "$R" ]; }; then qual=estranho; elif [ ! -e "$R" ]; then qual=ausente; elif [ "$(sha "$R")" = "$SHA_ANTES" ]; then qual=igual-ao-git; else qual=diferente; fi

case "${1:-}" in
ver) diz "limpeza: resíduo=$qual";;
aplicar)
  [ $qual != ausente ] || { diz 'limpeza: já não existe'; exit 0; }
  [ $qual = igual-ao-git ] || falha "o resíduo está $qual; nada foi apagado"
  rm -f -- /root/gate-deploy.sh.antes-04224 && [ ! -e "$R" ] || falha 'não consegui apagar'
  diz 'limpeza: apagado'
  ;;
desfazer)
  [ $qual != igual-ao-git ] || { diz 'limpeza: o ficheiro já lá está'; exit 0; }
  [ $qual = ausente ] || falha "está lá um ficheiro $qual; nada foi alterado"
  install -o root -g root -m 755 "$AQUI/portao-antes" "$R" && [ "$(sha "$R")" = "$SHA_ANTES" ] || falha 'não consegui repor'
  diz 'limpeza: reposto a partir do git'
  ;;
*) falha 'uso: ver|aplicar|desfazer';;
esac
