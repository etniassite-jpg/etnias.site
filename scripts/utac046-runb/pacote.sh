#!/usr/bin/env bash
# Monta em $1 o que vai para a VPS: os scripts do RUN B, o portão desta main e o portão que lá está hoje (o do commit ANTES).
set -euo pipefail
cd "$(dirname "$0")/../.."
ANTES=20cebd456d017de2b19c83e991317e5be213e58b
git cat-file -e "$ANTES" 2>/dev/null || git fetch -q --depth=1 origin "$ANTES"
mkdir -p "$1"
cp scripts/utac046-runb/*.sh "$1/"
cp deploy/opy/gate-deploy.sh "$1/portao-novo"
git show "$ANTES:deploy/opy/gate-deploy.sh" > "$1/portao-antes"
