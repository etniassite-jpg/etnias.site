#!/usr/bin/env bash
# UTAC 042.2.3 — gate-deploy-main.sh: publica a main em produção a partir da cópia canónica da VPS.
# Só é chamado pelo gate-deploy.sh (docker de escrita). Não recebe nem interpreta argumentos.
# Usa o publicar.sh do PRÓPRIO commit da main (cópia em /srv/casa-opy-gate/main), pelo SSH local
# (chave /root/.ssh/gate_self, autorizada só a partir de 127.0.0.1/::1): backup 037 do banco,
# build com GIT_COMMIT da main, teste de fumaça pelo Caddy e volta automática se falhar.
set -euo pipefail
export LC_ALL=C

REPO=/srv/casa-opy-gate/main
KEY=/root/.ssh/gate_self
LOCK=/run/gate-deploy.lock

exec 9> "$LOCK"
flock -w 900 9

cd "$REPO"
git fetch -q --depth 1 origin main
git reset -q --hard FETCH_HEAD
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "gate: a cópia da main tem alterações por salvar; nada foi publicado." >&2
  exit 1
fi
echo "main=$(git rev-parse --short HEAD)"

export OPY_VPS="root@127.0.0.1"
export OPY_SSH_KEY="$KEY"
export OPY_SITE="https://etnias.site"
export OPY_SKIP_TESTS="1"
exec bash deploy/opy/publicar.sh
