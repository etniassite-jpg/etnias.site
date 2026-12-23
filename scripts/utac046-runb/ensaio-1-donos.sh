#!/usr/bin/env bash
# Ensaio da mudança 1 num runner descartável (root): árvore com os donos da VPS, contentor real a ler a mídia como uid 1000.
set -euo pipefail
[ "${GITHUB_ACTIONS:-}" = true ] || { echo 'só corre num runner descartável do GitHub'; exit 2; }
S="$(cd "$(dirname "$0")" && pwd)"; APP=/srv/casa-opy
mkdir -p $APP/{preview/server,legacy-media/fotos,deploy/opy,public_html} /tmp/www/api
echo '{"ok":true,"commit":"ensaio"}' > /tmp/www/api/health
echo a > "$APP/preview/com espaço.js"; echo b > $APP/preview/server/x.mjs; echo c > $APP/legacy-media/fotos/1.jpg
printf x > "$APP/preview/linha"$'\n'"nova"; echo r > $APP/public_html/de-root; ln -s /etc/passwd $APP/preview/atalho
chown -h 1001:1001 $APP/preview $APP/preview/* $APP/preview/server/x.mjs; chown -R 501:50 $APP/legacy-media
chmod -R o+rX $APP /tmp/www
foto() { find $APP -printf '%U:%G %m %p\0' | sort -z | sha256sum; }
passwd=$(stat -c %u:%g /etc/passwd); antes=$(foto)
docker run -d --name casa-opy-opy-1 --user 1000 -v $APP/legacy-media:/legacy-media:ro -v /tmp/www:/www:ro busybox httpd -f -p 8101 -h /www >/dev/null
sleep 1
quer() { grep -q -- "$1" /tmp/s || { cat /tmp/s; tail -20 /root/utac046-runb/*.log; echo "ENSAIO FALHOU: esperava «$1»"; exit 1; }; }
corre() { bash $S/1-donos.sh "$@" > /tmp/s 2>&1 && rc=0 || rc=$?; cat /tmp/s; }

corre ver; quer 'errados=9 '; [ "$(foto)" = "$antes" ]
# Recusa: um ficheiro só do dono, com processos desse uid vivos.
chmod 600 $APP/preview/server/x.mjs; setpriv --reuid=1001 --regid=1001 --clear-groups sleep 300 & sleep 1
corre aplicar; [ $rc != 0 ]; quer 'nada foi alterado'; chmod 644 $APP/preview/server/x.mjs; [ "$(foto)" = "$antes" ]
# Aplica: tudo root:root; o symlink muda, o alvo dele não.
corre aplicar; [ $rc = 0 ]; quer 'corrigidas=9 errados=0'
[ -z "$(find $APP ! -user root -o ! -group root)" ]; [ "$(stat -c %u:%g /etc/passwd)" = "$passwd" ]
corre aplicar; [ $rc = 0 ]; quer 'nada a corrigir'
# Desfaz: donos e modos exatamente como antes, com um ficheiro entretanto apagado e reposto.
corre desfazer; [ $rc = 0 ]; quer 'repostas=9 '; [ "$(foto)" = "$antes" ]
corre desfazer; [ $rc != 0 ]; quer 'não há lista'
# Tentativa interrompida a meio, depois completa, depois desfeita: volta ao início.
find $APP \( -uid 501 -o -uid 1001 \) -printf '%U:%G %p\0' > /root/utac046-runb/donos.lst; chown -hR root:root $APP/preview
corre aplicar; [ $rc = 0 ]; corre desfazer; [ $rc = 0 ]; [ "$(foto)" = "$antes" ]
# O envio do publicar.sh já não traz o dono do runner: as opções vêm do próprio script.
P="$S/../../deploy/opy/publicar.sh"; [ "$(grep -cE '^(if .*; then )?rsync .*--chown=root:root ' "$P")" = 2 ]
mkdir -p /tmp/o /tmp/d; echo x > /tmp/o/f; chown -R 1001:1001 /tmp/o; rsync -az --chown=root:root /tmp/o/ /tmp/d/; [ "$(stat -c %u:%g /tmp/d/f)" = 0:0 ]
echo 'ENSAIO 1 OK'
