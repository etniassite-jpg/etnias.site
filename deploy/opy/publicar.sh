#!/usr/bin/env bash
# Publica a Casa Opy na VPS: testes, páginas, cópia de segurança do que vai ser trocado, envio (sem --delete), containers,
# teste de fumaça (somente leitura) e volta automática se o app novo não responder.
# Uso, na raiz do repositório:  bash deploy/opy/publicar.sh
# Não lê nem envia segredos: o .env fica só na VPS.
#   OPY_DEPLOY_ALLOW_DIRTY=1  publica mesmo com alterações não salvas no git (não recomendado)
#   OPY_SKIP_TESTS=1          pula os testes automáticos locais
set -euo pipefail
cd "$(dirname "$0")/../.."
HOST="${OPY_VPS:-root@179.66.136.125}"
KEY="${OPY_SSH_KEY:-$HOME/.ssh/casa_opy_deploy}"
SITE="${OPY_SITE:-https://etnias.site}"
SSH=(ssh -i "${KEY}" -o BatchMode=yes "${HOST}")
APP=/srv/casa-opy

# S-15: só publica um commit conhecido (árvore limpa), para saber sempre o que está no ar.
if [ -n "$(git status --porcelain --untracked-files=no)" ] && [ "${OPY_DEPLOY_ALLOW_DIRTY:-0}" != 1 ]; then
  echo "Há alterações não salvas no git. Faça commit (ou use OPY_DEPLOY_ALLOW_DIRTY=1) e rode de novo." >&2; exit 1
fi
COMMIT="$(git rev-parse --short HEAD)"
if [ "${OPY_SKIP_TESTS:-0}" != 1 ]; then echo "0/5 Testes automáticos…"; node --test tests/opy/*.mjs >/dev/null || { echo "Os testes falharam; nada foi publicado." >&2; exit 1; }; fi

# Assinantes do Etnias 1.0: regenerados quando o banco recuperado está rodando neste computador (só leitura).
if docker ps --format "{{.Names}}" | grep -q "^etnias-recovery-db-1$"; then bash scripts/opy-legacy-plans.sh; python3 -I scripts/opy-legacy-areas.py; fi
echo "1/5 Gerando as páginas…"
docker run --rm -v "$PWD":/app -w /app php:8.2-cli php scripts/export-opy-preview.php

echo "2/5 Guardando o que vai ser trocado (imagem, compose e banco)…"
STAMP="$("${SSH[@]}" "set -e; S=\$(date +%Y%m%d-%H%M%S); D=${APP}/deploys/\$S; mkdir -p \$D; cd ${APP}/deploy/opy
for f in compose.yaml compose.vps-caddy.yaml Dockerfile mediamtx.yml turnserver.conf; do [ -f \$f ] && cp -a \$f \$D/; done
if [ -f ${APP}/COMMIT_NO_AR ]; then cp -a ${APP}/COMMIT_NO_AR \$D/COMMIT_NO_AR; fi
docker tag casa-opy:local casa-opy:antes-\$S
docker cp casa-opy-opy-1:/data/community.json \$D/community.json
chmod 600 \$D/community.json; ls -t ${APP}/deploys | tail -n +8 | while read old; do rm -rf ${APP}/deploys/\$old; done
echo \$S")"
echo "   ponto de volta: ${STAMP} (imagem casa-opy:antes-${STAMP})"
# UTAC 037: desde 04/12 o app lê o community.sqlite (UTAC 041.1); o community.json acima é cópia velha.
# Cópia consistente com VACUUM INTO (o mesmo método do payments-db.mjs) pelo node da própria imagem (não há sqlite3),
# conferida com integrity_check e sha256. Sem esta cópia não se publica. O /tmp do container é tmpfs: sai por cat, não docker cp.
SQLITE_JS="$(cat <<'JS'
// node - backup <origem> <destino>  |  node - check <arquivo>   (UTAC 037)
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const [mode, a, b] = process.argv.slice(2);
if (mode !== 'backup' && mode !== 'check') { console.error('modo desconhecido: ' + mode); process.exit(64); }
if (mode === 'backup') {
  if (!fs.existsSync(a)) { console.log('sem ' + a + ' (engine json): nada a copiar'); process.exit(0); }
  fs.rmSync(b, { force: true });
  const src = new DatabaseSync(a);
  try { src.exec('PRAGMA busy_timeout = 10000'); src.exec("VACUUM INTO '" + b.replace(/'/g, "''") + "'"); } finally { src.close(); }
}
const file = mode === 'backup' ? b : a;
let r;
// SEG4: abrir um caminho inexistente criaria um banco vazio com integrity_check=ok; ausente ou vazio é falha.
if (!fs.existsSync(file) || fs.statSync(file).size === 0) { console.log(file + ': integrity_check=ausente ou vazio'); process.exit(2); }
try { const db = new DatabaseSync(file); try { r = db.prepare('PRAGMA integrity_check').get().integrity_check; } finally { db.close(); } } catch (e) { r = 'erro: ' + e.message; }
console.log(file + ': integrity_check=' + r);
process.exit(r === 'ok' ? 0 : 2);
JS
)"
"${SSH[@]}" "set -e; D=${APP}/deploys/${STAMP}; T=/tmp/opy-rollback-${STAMP}.sqlite
if docker exec casa-opy-opy-1 test -f /data/community.sqlite; then
  docker exec -i casa-opy-opy-1 node --no-warnings - backup /data/community.sqlite \$T | grep ': integrity_check=ok\$'
  docker exec casa-opy-opy-1 test -s \$T
  (umask 077; docker exec casa-opy-opy-1 cat \$T > \$D/community.sqlite)
  H=\$(docker exec casa-opy-opy-1 sha256sum \$T | cut -d' ' -f1); docker exec casa-opy-opy-1 rm -f \$T
  [ \"\$H\" = \"\$(sha256sum \$D/community.sqlite | cut -d' ' -f1)\" ]
  echo \"   community.sqlite guardado: \$(du -h \$D/community.sqlite | cut -f1), integrity_check=ok, sha256 igual\"
else
  echo '   sem /data/community.sqlite (engine json): só o community.json'
fi" <<<"$SQLITE_JS" || { echo "A cópia do community.sqlite falhou; nada foi publicado." >&2; exit 1; }
# UTAC 043 (D-040-3): payments.sqlite e shipping.sqlite, com a mesma cópia e as mesmas provas. Um banco que existe e não se
# deixa copiar impede a publicação. Ausente não é falha: o app cria-o no primeiro uso.
# Decisão do operador (23/12/2026): a volta automática NÃO repõe estes dois. Apagaria pagamentos e envios confirmados entre
# a cópia e a volta. A cópia serve para reposição manual (deploy/opy/README.md).
for BANCO in payments shipping; do
  "${SSH[@]}" "set -e; D=${APP}/deploys/${STAMP}; T=/tmp/opy-rollback-${STAMP}-${BANCO}.sqlite
E=\$(docker exec casa-opy-opy-1 sh -c 'if [ -e /data/${BANCO}.sqlite ]; then echo existe; else echo ausente; fi')
if [ \"\$E\" = existe ]; then
  docker exec -i casa-opy-opy-1 node --no-warnings - backup /data/${BANCO}.sqlite \$T | grep ': integrity_check=ok\$'
  docker exec casa-opy-opy-1 test -s \$T
  (umask 077; docker exec casa-opy-opy-1 cat \$T > \$D/${BANCO}.sqlite)
  H=\$(docker exec casa-opy-opy-1 sha256sum \$T | cut -d' ' -f1); docker exec casa-opy-opy-1 rm -f \$T
  [ \"\$H\" = \"\$(sha256sum \$D/${BANCO}.sqlite | cut -d' ' -f1)\" ]
  echo \"   ${BANCO}.sqlite guardado: integrity_check=ok, sha256 igual\"
elif [ \"\$E\" = ausente ]; then
  echo '   sem /data/${BANCO}.sqlite: nada a copiar'
else
  echo 'não consegui ver se o ${BANCO}.sqlite existe' >&2; exit 1
fi" <<<"$SQLITE_JS" || { echo "A cópia do ${BANCO}.sqlite falhou; nada foi publicado." >&2; exit 1; }
done

echo "3/5 Enviando ${COMMIT} para ${HOST}…"
rsync -az --chown=root:root -e "ssh -i ${KEY}" --relative preview/package.json preview/package-lock.json preview/server preview/middleware.js preview/public-posts.json preview/i18n preview/dist/public scripts/opy-preview-server.mjs scripts/opy-import-legacy.mjs deploy/opy/Dockerfile deploy/opy/Dockerfile.dockerignore deploy/opy/compose.yaml deploy/opy/compose.vps-caddy.yaml deploy/opy/mediamtx.yml deploy/opy/turnserver.conf deploy/opy/backup deploy/opy/monitor "${HOST}:${APP}/"
# Fotos das áreas do OPY (Blogs, Mercado, Eventos…): só acrescenta arquivos que faltam na VPS, nunca apaga.
if [ -s preview/legacy/areas-media-manifest.txt ]; then rsync -a --chown=root:root --partial -e "ssh -i ${KEY}" --files-from=preview/legacy/areas-media-manifest.txt public_html/ "${HOST}:${APP}/legacy-media/"; fi
COMPOSE='docker compose -f compose.yaml -f compose.vps-caddy.yaml --env-file .env'

echo "4/5 Subindo os containers…"
# UTAC 042.2.1: o COMMIT_NO_AR é montado (só leitura) no opy e é dele que o health lê depois de um `up -d` feito fora daqui.
# Tem de existir antes do up (senão o docker cria uma pasta no lugar) e só recebe o commit novo depois de o up dar certo:
# um build que falha não pode deixar o health a anunciar um commit que não subiu.
# UTAC 042.2.2 (P-3a): [ -f ] e não [ -e ]: se o docker tiver criado uma PASTA nesse caminho, o `: >` falha e o deploy
# para aqui, em vez de montar uma pasta no lugar do arquivo.
# UTAC 042.2.2 (P-1): o commit vai para DENTRO da imagem (Dockerfile: ARG/ENV GIT_COMMIT) e o health lê-o de lá primeiro.
# O `up --build` do compose não aceita --build-arg; por isso o build é um passo à parte e o `up -d` usa a imagem acabada
# de construir (recria o opy e o video-worker porque a imagem mudou, como antes).
"${SSH[@]}" "set -e; cd ${APP}/deploy/opy; [ -f ${APP}/COMMIT_NO_AR ] || : > ${APP}/COMMIT_NO_AR
${COMPOSE} build --build-arg GIT_COMMIT=${COMMIT} opy
COMMIT_NO_AR=${COMMIT} ${COMPOSE} up -d
echo ${COMMIT} > ${APP}/COMMIT_NO_AR
echo \"   GIT_COMMIT gravado na imagem do opy: \$(docker exec casa-opy-opy-1 printenv GIT_COMMIT || echo '<não definida>')\"
cmp -s turnserver.conf ${APP}/deploys/${STAMP}/turnserver.conf || ${COMPOSE} restart turn
docker ps --format '{{.Names}} {{.Status}}' | grep -E 'casa-opy|etnias-caddy'"

echo "5/5 Teste de fumaça (somente leitura, na VPS pelo Caddy)…"
# UTAC 042.2.1 (8.2): os três checks correm juntos em cada tentativa (a tentativa não fica mais lenta) e os três códigos
# ficam no log; se falhar, diz qual caiu. 000 = sem status HTTP (8 s sem resposta, conexão recusada ou erro de TLS).
# UTAC 042.2.2 (P-3c): o health também tem de dizer o commit publicado (vem da imagem, P-1). Se o app responde mas o
# commit não bate, a imagem no ar não é a que acabou de ser construída: o deploy falha SEM volta automática (o app está
# de pé, e a volta restaura o banco e perderia as escritas da janela, P-5).
# UTAC 042.2.2 (deploys 50453944767 e 50455525234): as sondas correm NA VPS (pelo SSH, que funciona) e passam pelo
# Caddy com o TLS real (--resolve <host>:443:127.0.0.1). Antes corriam no runner e, das duas vezes, o runner não conseguiu
# abrir TCP para o IP público (dns ok, conexão=0, 000e28) com o app são (health direto = commit novo): a volta foi um
# falso negativo e restaurou o banco à toa. A rede runner → site deixa de decidir o deploy.
SITE_HOST="${SITE#*://}"; SITE_HOST="${SITE_HOST%%/*}"
RESOLVE=; case "${SITE}" in https://*) RESOLVE="--resolve ${SITE_HOST}:443:127.0.0.1";; esac
SONDA="$(cat <<'SH'
site="$1"; resolve="$2"; t="$(mktemp -d)"
s() { curl -s $resolve -o "$t/$1b" -w '%{http_code}' --max-time 8 "$site$2" > "$t/$1"; echo $? > "$t/$1.rc"; }
s h /api/health & s e /entrar/ & s c /api/community & wait
cod() { x="$(cat "$t/$1" 2>/dev/null)"; [ "${x:-000}" = 000 ] && echo "000e$(cat "$t/$1.rc" 2>/dev/null)" || echo "$x"; }
v="$(sed -n 's/.*"commit":"\([0-9a-fA-F]\{7,40\}\)".*/\1/p' "$t/hb" 2>/dev/null | head -1)"
echo "$(cod h) $(cod e) $(cod c) ${v:-null}"; rm -rf "$t"
SH
)"
codigos() { "${SSH[@]}" "bash -s -- '${SITE}' '${RESOLVE}'" <<<"${SONDA}" 2>/dev/null || echo "000essh 000essh 000essh null"; }
ok=0; h=; e=; c=; v=; tentativas=
for i in $(seq 1 24); do
  sleep 5
  read -r h e c v <<<"$(codigos)"
  tentativas="${tentativas} ${i}:${h}/${e}/${c}/${v}"
  if [ "$h" = 200 ] && [ "$e" = 200 ] && [ "$c" = 401 ]; then
    if [ "$v" = "${COMMIT}" ]; then ok=1; break; fi
    ok=2
  else
    ok=0
  fi
done
echo "   códigos por tentativa (health/entrar/community/commit, esperado 200/200/401/${COMMIT}):${tentativas}"
if [ "$ok" = 2 ]; then
  echo "O app novo responde, mas o /api/health diz commit=${v} e não ${COMMIT}: a imagem no ar não é a que este deploy construiu." >&2
  echo "Sem volta automática (o app está de pé). Confira o build-arg GIT_COMMIT e o contentor casa-opy-opy-1; ponto de volta ${STAMP}." >&2
  exit 1
fi
if [ "$ok" != 1 ]; then
  falhou=; [ "$h" = 200 ] || falhou="${falhou} /api/health=${h:-?}"; [ "$e" = 200 ] || falhou="${falhou} /entrar/=${e:-?}"; [ "$c" = 401 ] || falhou="${falhou} /api/community=${c:-?}"
  echo "O app novo não respondeu direito (na última tentativa:${falhou}). Diagnóstico antes da volta:" >&2
  # UTAC 042.2.2 (deploy 50453944767): separa o app pendurado (o health direto no contentor também não responde) de um
  # problema no caminho runner → Caddy (o direto responde). Só mostra estado, números e o health público. O log do app
  # pode ter dados de pessoas, por isso fica só na VPS (deploys/<stamp>/opy-falhou.log, modo 600) e nunca neste log público.
  curl -s -o /dev/null -w '   do runner (só informação): ip=%{remote_ip} dns=%{time_namelookup}s conexão=%{time_connect}s tls=%{time_appconnect}s total=%{time_total}s http=%{http_code}\n' --max-time 8 "${SITE}/api/health" >&2 || true
  "${SSH[@]}" "D=${APP}/deploys/${STAMP}
docker inspect -f '   opy: estado={{.State.Status}} health={{if .State.Health}}{{.State.Health.Status}}{{end}} oom={{.State.OOMKilled}} reinícios={{.RestartCount}} início={{.State.StartedAt}}' casa-opy-opy-1 || true
echo \"   health direto no contentor (sem Caddy): \$(timeout 10 docker exec casa-opy-opy-1 wget -qO- -T 6 http://127.0.0.1:8101/api/health 2>&1 | head -c 120 || true)\"
docker stats --no-stream --format '   opy: memória {{.MemUsage}} cpu {{.CPUPerc}}' casa-opy-opy-1 || true
free -m | sed -n 2p | tr -s ' ' | cut -d' ' -f2,3,7 | sed 's/^/   host MiB (total usada disponível): /' || true
(umask 077; docker logs --tail 300 casa-opy-opy-1 > \$D/opy-falhou.log 2>&1) || true
echo \"   log do app guardado na VPS em \$D/opy-falhou.log\"" >&2 || true
  echo "Voltando para ${STAMP}…" >&2
  "${SSH[@]}" "set -e; cd ${APP}/deploy/opy; D=${APP}/deploys/${STAMP}
for f in compose.yaml compose.vps-caddy.yaml Dockerfile mediamtx.yml turnserver.conf; do [ -f \$D/\$f ] && cp -a \$D/\$f .; done
# UTAC 042.2.1 (8.3): o health volta a dizer o commit de antes, guardado no passo 2. Sem essa cópia o arquivo fica vazio
# (health null), nunca com o commit que acabou de falhar. Escreve no mesmo arquivo (é ele que está montado no opy) e passa
# o valor também por env, porque o compose.yaml restaurado pode ser o de antes do mount.
if [ -f \$D/COMMIT_NO_AR ]; then cat \$D/COMMIT_NO_AR > ${APP}/COMMIT_NO_AR; else : > ${APP}/COMMIT_NO_AR; fi
ANTES=\$(cat ${APP}/COMMIT_NO_AR)
docker tag casa-opy:antes-${STAMP} casa-opy:local
${COMPOSE} stop opy
docker run --rm --user root --entrypoint sh -v casa-opy_opy-data:/data -v \$D:/b:ro casa-opy:antes-${STAMP} -c 'cp /b/community.json /data/community.json && chown node:node /data/community.json'
# UTAC 037: o banco que o app lê. O -wal/-shm de agora seria reaplicado por cima da cópia, então saem junto (guardados como .depois-<stamp>).
if [ -f \$D/community.sqlite ]; then
  docker run --rm --user root --entrypoint sh -v casa-opy_opy-data:/data -v \$D:/b:ro casa-opy:antes-${STAMP} -c 'for x in community.sqlite community.sqlite-wal community.sqlite-shm; do if [ -f /data/\$x ]; then mv /data/\$x /data/\$x.depois-${STAMP}; fi; done; cp /b/community.sqlite /data/community.sqlite && chown node:node /data/community.sqlite'
  docker run --rm -i --user node --entrypoint node -v casa-opy_opy-data:/data casa-opy:antes-${STAMP} --no-warnings - check /data/community.sqlite | grep -q ': integrity_check=ok\$' \
    || { echo 'integrity_check do community.sqlite restaurado FALHOU: o opy fica parado. Cópia em '\$D'; o banco de antes do restauro está em /data/community.sqlite*.depois-${STAMP}.' >&2; exit 3; }
fi
COMMIT_NO_AR=\"\$ANTES\" ${COMPOSE} up -d --no-build --force-recreate opy turn" <<<"$SQLITE_JS"
  echo "Voltou para a versão anterior (community.sqlite restaurado da cópia de ${STAMP}). Veja ${SITE}/ e os logs." >&2
  echo "payments.sqlite e shipping.sqlite NÃO foram repostos: seguem com tudo o que foi registado. Cópias de antes do deploy em ${APP}/deploys/${STAMP}/." >&2; exit 1
fi
echo "Pronto: ${COMMIT} no ar. Confira ${SITE}/ (ponto de volta ${STAMP})."
