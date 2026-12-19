#!/usr/bin/env bash
# UTAC 042.2.2: gate-baseline, os limites de regressão que o operador definiu (_logs/UTAC042.2.2_SEG-1.md §4b).
# Valida o CÓDIGO (os blobs do commit no git) e nunca a produção: se a produção estiver em deriva, um gate que olhasse
# para ela travaria todos os PRs, incluindo o que corrige a deriva. Quem olha para a produção é a vigia
# (scripts/vigia-producao.sh).
# Não faz build, não sobe servidor, não abre browser. Lê HEAD por omissão; GATE_REF=<ref> verifica outro commit.
# Uso: bash scripts/gate-baseline.sh   → exit 0 = tudo dentro dos limites, 1 = algum limite ultrapassado, 2 = erro de uso.
set -euo pipefail
REF="${GATE_REF:-HEAD}"
git rev-parse --verify -q "${REF}^{commit}" >/dev/null || { echo "gate-baseline: o ref ${REF} não existe" >&2; exit 2; }

falhas=0
tabela="| verificação | medido | limite | |
|---|---|---|---|"
regista() { # descrição  medido  operador(le|ge|eq)  limite
  local ok=1
  case "$3" in
    le) [ "$2" -le "$4" ] || ok=0; op='≤' ;;
    ge) [ "$2" -ge "$4" ] || ok=0; op='≥' ;;
    eq) [ "$2" -eq "$4" ] || ok=0; op='=' ;;
  esac
  [ "$ok" = 1 ] && v=ok || { v=FALHOU; falhas=$((falhas + 1)); }
  printf '%-7s %-52s medido=%-8s limite %s %s\n' "$v" "$1" "$2" "$op" "$4"
  tabela="${tabela}
| $1 | $2 | $op $4 | $v |"
}
tamanho() { git cat-file -e "${REF}:$1" 2>/dev/null && git cat-file -s "${REF}:$1" || echo 999999999; }   # ausente = acima de qualquer teto
ocorrencias() { git cat-file -e "${REF}:preview/preview.js" 2>/dev/null || { echo 0; return; }
  git show "${REF}:preview/preview.js" | { grep -oF -- "$1" || true; } | wc -l | tr -d ' '; }
arvore() { git ls-tree -r --name-only "$REF" -- public_html/assets/opy; }

echo "gate-baseline em $(git rev-parse --short "${REF}^{commit}") (${REF})"
regista "tamanho do blob preview/preview.js (B)"           "$(tamanho preview/preview.js)"  le 400000
regista "tamanho do blob preview/preview.css (B)"          "$(tamanho preview/preview.css)" le 530000
regista "preview.js contém \"Ver a abertura\" (CTA)"        "$(ocorrencias 'Ver a abertura')"    ge 1
regista "preview.js contém \"vid.autoplay=true\""           "$(ocorrencias 'vid.autoplay=true')" eq 0
regista "public_html/assets/opy/**/*.png.webp"             "$(arvore | grep -c '\.png\.webp$' || true)" ge 47
regista "public_html/assets/opy/opening-etnias*.mp4"       "$(arvore | grep -cE '^public_html/assets/opy/opening-etnias[^/]*\.mp4$' || true)" ge 2

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### gate-baseline (UTAC 042.2.2) em \`$(git rev-parse --short "${REF}^{commit}")\`"; echo; echo "$tabela"; } >> "$GITHUB_STEP_SUMMARY"
fi
if [ "$falhas" -gt 0 ]; then echo "gate-baseline: ${falhas} limite(s) ultrapassado(s); o merge fica bloqueado." >&2; exit 1; fi
echo "gate-baseline: tudo dentro dos limites."
