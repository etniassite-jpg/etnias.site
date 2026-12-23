#!/usr/bin/env bash
# UTAC 042.2.2: gate-baseline, os limites de regressão que o operador definiu (_logs/UTAC042.2.2_SEG-1.md §4b).
# UTAC 042.1 (R18-6): mais 8 limites sobre o bundle de entrada do /entrar/ (preview/entrar.js e preview/entrar.css); os 6
# de cima ficam iguais.
# UTAC 042.4 (R18-A..C, R18-6): mais 9 limites sobre o polling, cada um nos dois sentidos (o valor novo presente e o antigo
# ausente): o fallback sem WebSocket do calls.js (15 s visível / 30 s escondido, eram 3 s / 8 s), o gpoll a 30 s com o WS
# ligado, o refresh do preview.js a 30 s (eram 20 s), as guardas isConnected() do calls.js, preview.js e chat.js, e o teto
# de backoff da reconexão do pusher-js vendorizado. O panels.js fica de fora: o chatPanel é código morto desde 83006583.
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

# UTAC 042.1 (R18-6): o /entrar/ carrega o bundle de entrada (preview/entrar.js + preview/entrar.css), recortado do
# preview.js/preview.css por scripts/gerar-entrar-bundle.mjs e versionado. A 1.ª linha de cada um guarda o sha256 (16 hex,
# bytes sem CR) das fontes e do próprio corpo; aqui recalculam-se sem Node nem dependências. Um sha diferente quer dizer
# que uma fonte mudou sem regenerar (ou que o bundle foi editado à mão): o /entrar/ ficaria a servir código velho.
FONTES_ENTRAR="preview/preview.js preview/preview.css public_html/assets/opy/opy.css preview/i18n.js preview/theme.js preview/page.php#entrar scripts/gerar-entrar-bundle.mjs scripts/gerar-entrar-bundle/package-lock.json"
ocorrencias_em() { git cat-file -e "${REF}:$1" 2>/dev/null || { echo 0; return; }
  git show "${REF}:$1" | { grep -oF -- "$2" || true; } | wc -l | tr -d ' '; }
bloco_entrar() { # o ramo 'entrar' do page.php, recortado com as mesmas marcas do gerador
  git cat-file -e "${REF}:preview/page.php" 2>/dev/null || return 0
  git show "${REF}:preview/page.php" | tr -d '\r' | LC_ALL=C awk -v ini="if (\$route === 'entrar') { ?>" -v fim='<?php return; }' \
    'f == 0 && index($0, ini) == 1 { f = 1; print; next } f == 1 { print; if (index($0, fim)) exit }'; }
sha_fonte() { case "$1" in
    'preview/page.php#entrar') bloco_entrar ;;
    *) if git cat-file -e "${REF}:$1" 2>/dev/null; then git show "${REF}:$1" | tr -d '\r'; fi ;;
  esac | sha256sum | cut -c1-16; }
desatualizado() { # bundle → quantos sha256 não batem com o cabeçalho (bundle ausente = 99); os nomes vão para o stderr
  local b="$1" cab f n=0 esperado atual
  git cat-file -e "${REF}:$b" 2>/dev/null || { echo 99; return; }
  cab="$(git show "${REF}:$b" | tr -d '\r' | head -1)"
  for f in $FONTES_ENTRAR corpo; do
    esperado="$(printf '%s\n' "$cab" | tr ' ' '\n' | LC_ALL=C awk -v k="$f=" 'index($0, k) == 1 { print substr($0, length(k) + 1); exit }')"
    if [ "$f" = corpo ]; then atual="$(git show "${REF}:$b" | tr -d '\r' | tail -n +2 | sha256sum | cut -c1-16)"; else atual="$(sha_fonte "$f")"; fi
    if [ "$esperado" != "$atual" ]; then n=$((n + 1)); echo "  $b: $f mudou (cabeçalho ${esperado:-ausente}, agora $atual)" >&2; fi
  done
  echo "$n"; }

echo "gate-baseline em $(git rev-parse --short "${REF}^{commit}") (${REF})"
regista "tamanho do blob preview/preview.js (B)"           "$(tamanho preview/preview.js)"  le 400000
regista "tamanho do blob preview/preview.css (B)"          "$(tamanho preview/preview.css)" le 530000
regista "preview.js contém \"Ver a abertura\" (CTA)"        "$(ocorrencias 'Ver a abertura')"    ge 1
regista "preview.js contém \"vid.autoplay=true\""           "$(ocorrencias 'vid.autoplay=true')" eq 0
regista "public_html/assets/opy/**/*.png.webp"             "$(arvore | grep -c '\.png\.webp$' || true)" ge 47
regista "public_html/assets/opy/opening-etnias*.mp4"       "$(arvore | grep -cE '^public_html/assets/opy/opening-etnias[^/]*\.mp4$' || true)" ge 2
regista "tamanho do blob preview/entrar.js (B)"            "$(tamanho preview/entrar.js)"  le 40000
regista "tamanho do blob preview/entrar.css (B)"           "$(tamanho preview/entrar.css)" le 85000
regista "entrar.js contém \"Ver a abertura\" (CTA)"         "$(ocorrencias_em preview/entrar.js 'Ver a abertura')"    ge 1
regista "entrar.js contém \"vid.autoplay=true\""            "$(ocorrencias_em preview/entrar.js 'vid.autoplay=true')" eq 0
regista "page.php (ramo entrar) carrega preview.js/.css"   "$(bloco_entrar | { grep -oE '/assets/preview\.(js|css)' || true; } | wc -l | tr -d ' ')" eq 0
regista "page.php (ramo entrar) carrega entrar.js e .css"  "$(bloco_entrar | { grep -oE '/assets/entrar\.(js|css)\?' || true; } | sort -u | wc -l | tr -d ' ')" ge 2
regista "entrar.js: sha das fontes/corpo que não batem"    "$(desatualizado preview/entrar.js)"  eq 0
regista "entrar.css: sha das fontes/corpo que não batem"   "$(desatualizado preview/entrar.css)" eq 0
# UTAC 042.4: polling obediente ao WebSocket. Se o fallback voltar a 3 s, ou se uma guarda isConnected() sair, o gate falha.
regista "calls.js: fallback 15 s visível / 30 s escondido" "$(ocorrencias_em preview/calls.js 'document.hidden ? 30000 : 15000')" eq 1
regista "calls.js: sem o fallback antigo de 3 s / 8 s"     "$(ocorrencias_em preview/calls.js 'document.hidden ? 8000 : 3000')" eq 0
regista "calls.js: com WS e sem chamada não pergunta"     "$(ocorrencias_em preview/calls.js 'if (!ms && !call && window.OpyRealtime?.isConnected())')" eq 1
regista "calls.js: gpoll a 30 s com WS (5 s sem WS)"      "$(ocorrencias_em preview/calls.js 'window.OpyRealtime?.isConnected() ? 30000 : document.hidden ? 10000 : 5000')" eq 1
regista "preview.js: refresh sai com o WS ligado"         "$(ocorrencias 'if(window.OpyRealtime?.isConnected())return;')" ge 1
regista "preview.js: refresh de fallback a 30 s"          "$(ocorrencias "previewRoute==='messages'?4000:30000);")" eq 1
regista "preview.js: sem o refresh antigo de 20 s"        "$(ocorrencias "previewRoute==='messages'?4000:20000);")" eq 0
regista "chat.js: refresh sai com o WS ligado"            "$(ocorrencias_em preview/chat.js 'if(document.hidden||window.OpyRealtime?.isConnected()){syncChatRtSubscription();return;}')" eq 1
regista "pusher-js: teto do backoff de reconexão (60 s)"  "$(ocorrencias_em preview/vendor/pusher.min.js 'timeoutLimit:6e4')" ge 1

if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### gate-baseline (UTAC 042.2.2 + 042.1 + 042.4) em \`$(git rev-parse --short "${REF}^{commit}")\`"; echo; echo "$tabela"; } >> "$GITHUB_STEP_SUMMARY"
fi
if [ "$falhas" -gt 0 ]; then
  echo "gate-baseline: ${falhas} limite(s) ultrapassado(s); o merge fica bloqueado." >&2
  echo "Se o que falhou foi o bundle do /entrar/: npm ci --prefix scripts/gerar-entrar-bundle && node scripts/gerar-entrar-bundle.mjs, e commitar preview/entrar.js e preview/entrar.css." >&2
  exit 1
fi
echo "gate-baseline: tudo dentro dos limites."
