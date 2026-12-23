#!/usr/bin/env bash
# RUN B, mudança 1: em /srv/casa-opy, o que é de uid 501/1001 (não existem na VPS) passa a root:root. Mesmo efeito de um
# chown -R, mas só toca no que está errado e guarda o dono de cada entrada. Uso: 1-donos.sh ver|aplicar|desfazer
. "$(dirname "$0")/comum.sh"
APP=/srv/casa-opy; LISTA=$EST/donos.lst
ERRADOS=( '(' -uid 501 -o -uid 1001 -o -gid 501 -o -gid 1001 -o -gid 50 ')' )
errados() { nice find "$APP" -xdev "${ERRADOS[@]}" "$@" -printf x | wc -c; }
# Entradas que «outros» não leem: ao mudar o dono, um processo com o uid/gid antigo deixava de as ler.
fechados() { nice find "$APP" -xdev "${ERRADOS[@]}" '(' -type d ! -perm -o=rx -o -type f ! -perm -o=r ')' -printf x | wc -c; }
processos() { cat /proc/[0-9]*/status 2>/dev/null | awk '/^Pid:/{p=$2} /^(Uid|Gid|Groups):/{for(i=2;i<=NF;i++) if($i==501||$i==1001||($i==50&&$1!="Uid:")) v[p]=1} END{print length(v)}'; }
midia() { # as primeiras 20 mídias lidas de dentro do contentor, com o utilizador do app
  timeout 60 docker exec "$C" sh -c 'n=0; for f in $(find /legacy-media -type f ! -name "* *" | head -20); do head -c 1 "$f" >/dev/null || exit 1; n=$((n+1)); done; [ $n -gt 0 ]'; }

case "${1:-}" in
ver)
  diz "donos: errados=$(errados) sem_leitura_para_outros=$(fechados) processos_com_esses_donos=$(processos) setuid=$(errados -type f -perm /6000)"
  saude >/dev/null && diz 'donos: health ok' || diz 'donos: health FALHOU'
  midia && diz 'donos: mídia legível no contentor' || diz 'donos: mídia NÃO legível no contentor'
  ;;
aplicar)
  n=$(errados); [ "$n" -gt 0 ] || { diz 'donos: nada a corrigir'; exit 0; }
  h=$(saude) || falha 'o health já não respondia antes; nada foi alterado'
  midia || falha 'a mídia já não se lia antes; nada foi alterado'
  [ "$(errados -type f -perm /6000)" = 0 ] || falha 'há ficheiros setuid/setgid (o chown tirava-lhes o bit); nada foi alterado'
  if [ "$(fechados)" != 0 ] && [ "$(processos)" != 0 ]; then falha 'há processos com esses donos e ficheiros que só eles leem; nada foi alterado'; fi
  # Acrescenta: se uma tentativa anterior ficou a meio, os donos já guardados não se perdem.
  nice find "$APP" -xdev "${ERRADOS[@]}" -printf '%U:%G %p\0' >> "$LISTA" && sync "$LISTA" || falha 'não consegui guardar a lista de donos; nada foi alterado'
  [ "$(tr -cd '\0' < "$LISTA" | wc -c)" -ge "$n" ] || falha 'lista de donos incompleta; nada foi alterado'
  nice find "$APP" -xdev "${ERRADOS[@]}" -exec chown -h root:root {} + || falha 'o chown falhou a meio; repetir aplicar ou correr desfazer'
  r=$(errados); [ "$r" = 0 ] || falha "ainda há $r entradas por corrigir"
  midia || falha 'a mídia deixou de se ler no contentor: correr desfazer'
  [ "$(saude)" = "$h" ] || falha 'o health mudou: correr desfazer'
  diz "donos: aplicado, corrigidas=$n errados=0, mídia legível, health igual"
  ;;
desfazer)
  [ -s "$LISTA" ] || falha 'não há lista de donos guardada'
  ok=0; ausentes=0; mal=0
  while IFS= read -r -d '' l; do
    dono=${l%% *}; p=${l#* }
    [[ "$dono" =~ ^[0-9]+:[0-9]+$ && ( "$p" = "$APP" || "$p" = "$APP"/* ) ]] || { mal=$((mal+1)); continue; }
    [ -e "$p" ] || [ -L "$p" ] || { ausentes=$((ausentes+1)); continue; }
    chown -h "$dono" "$p" && ok=$((ok+1)) || mal=$((mal+1))
  done < "$LISTA"
  [ $mal = 0 ] || falha "repostas=$ok ausentes=$ausentes erros=$mal (a lista fica guardada)"
  mv "$LISTA" "$LISTA.desfeita-$(date -u +%Y%m%d-%H%M%S)"
  saude >/dev/null || falha "repostas=$ok, mas o health não responde"
  diz "donos: desfeito, repostas=$ok ausentes=$ausentes, health ok"
  ;;
*) falha 'uso: ver|aplicar|desfazer';;
esac
