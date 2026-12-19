#!/usr/bin/env bash
# UTAC 042.2.2 (C.5): vigia da produção. Verifica duas coisas: o commit no ar está na história de main? O preview.js
# servido é o blob desse commit? (UTAC 042.1: e o entrar.js, o bundle de entrada que o /entrar/ passou a carregar.)
# Apanha um deploy feito por fora do pipeline (SSH) nos dois casos possíveis:
# - o health está honesto e diz null ou um commit fora de main;
# - o health mente, porque cai no arquivo de transição com uma imagem sem GIT_COMMIT. Aqui é o preview.js que denuncia.
# Usa só leitura pública do site e a API do GitHub (GH_TOKEN com contents:read). Não imprime segredos: tudo o que mostra
# é público (health, tamanhos, sha256).
# Saída: linhas CHAVE=valor e um PROBLEMA= por divergência. exit 0 = alinhado, 1 = divergente.
set -uo pipefail
SITE="${SITE:-https://etnias.site}"; REPO="${REPO:-etniassite-jpg/etnias.site}"; BASE="${BASE:-main}"
t="$(mktemp -d)"; trap 'rm -rf "$t"' EXIT
problemas=()
busca() { local i; for i in 1 2 3; do curl -fsS --max-time 20 -o "$2" "$1" 2>/dev/null && return 0; [ "$i" = 3 ] || sleep "${VIGIA_ESPERA:-10}"; done; return 1; }
sha() { sha256sum "$1" | cut -c1-64; }
tam() { wc -c < "$1" | tr -d ' '; }

commit=""
if busca "$SITE/api/health" "$t/health"; then
  commit="$(sed -n 's/.*"commit":"\([0-9a-fA-F]\{7,40\}\)".*/\1/p' "$t/health" | head -1)"
  echo "HEALTH=$(head -c 200 "$t/health")"
else
  echo "HEALTH=<sem resposta>"; problemas+=("o /api/health não respondeu (3 tentativas)")
fi

if [ -z "$commit" ]; then
  [ -s "$t/health" ] && problemas+=("o health não diz o commit (null): a imagem no ar não foi construída pelo publicar.sh com --build-arg GIT_COMMIT (P-1), ou seja, houve deploy por fora do pipeline")
  ref="$BASE"   # sem commit, compara com main só para informação
else
  estado="$(gh api "repos/$REPO/compare/${commit}...${BASE}" --jq .status 2>/dev/null)" || estado='inexistente no repo (404) ou erro da API'
  echo "COMMIT_NO_AR=$commit (em relação a $BASE: $estado)"
  case "$estado" in
    ahead|identical) ;;
    *) problemas+=("o commit no ar ($commit) não está na história de $BASE (compare: $estado)") ;;
  esac
  ref="$commit"
fi

# UTAC 042.1 (R18-8): desde o split, o /entrar/ carrega o bundle de entrada (preview/entrar.js) em vez do preview.js. A vigia
# confere os dois contra o blob do commit no ar: o script que o /entrar/ referencia e o preview.js da app, pedido direto
# (nenhuma página pública o referencia; as outras rotas pedem login). Num commit anterior ao split (sem preview/entrar.js)
# o /entrar/ ainda tem de referenciar o preview.js, como antes.
confere() { # url  caminho-no-repo
  local url="$1" caminho="$2" nome f
  nome="$(basename "$2")"; f="$t/servido-$nome"
  if ! busca "$SITE$url" "$f"; then problemas+=("$url não respondeu (3 tentativas)"); return; fi
  echo "SERVIDO=$url $(tam "$f") B sha256=$(sha "$f")"
  if gh api -H 'Accept: application/vnd.github.raw' "repos/$REPO/contents/$caminho?ref=$ref" > "$t/esperado-$nome" 2>/dev/null && [ -s "$t/esperado-$nome" ]; then
    echo "ESPERADO=$caminho em $ref $(tam "$t/esperado-$nome") B sha256=$(sha "$t/esperado-$nome")"
    if ! cmp -s "$f" "$t/esperado-$nome"; then
      if [ -n "$commit" ]; then problemas+=("o $nome servido ($(tam "$f") B) não é o de $commit ($(tam "$t/esperado-$nome") B): código no ar diferente do que o health anuncia")
      else echo "INFO=o $nome servido também difere do de $BASE"; fi
    fi
  else
    problemas+=("não consegui ler $caminho em $ref pela API")
  fi
}

script_entrar=""
if resp="$(gh api "repos/$REPO/contents/preview/entrar.js?ref=$ref" --jq .sha 2>&1)"; then script_entrar=entrar.js
elif printf '%s' "$resp" | grep -q 'HTTP 404'; then script_entrar=preview.js
else problemas+=("não consegui ver pela API se $ref tem preview/entrar.js"); fi

if busca "$SITE/entrar/" "$t/entrar"; then
  if [ -n "$script_entrar" ]; then
    url="$(grep -o "/assets/${script_entrar%.js}\.js?v=[0-9A-Za-z]*" "$t/entrar" | head -1)"
    if [ -z "$url" ]; then problemas+=("a página /entrar/ não referencia /assets/$script_entrar")
    else confere "$url" "preview/$script_entrar"; fi
    if [ "$script_entrar" = entrar.js ]; then
      if grep -q '/assets/preview\.js' "$t/entrar"; then problemas+=("a página /entrar/ ainda carrega o preview.js inteiro (o HTML no ar não é o do split)"); fi
      confere "/assets/preview.js" "preview/preview.js"
      # Validador R5 (UTAC 042.1): o estilo do /entrar/ vive todo no entrar.css; sem conferi-lo, um entrar.css trocado
      # (ex.: body{display:none}) deixava a tela de login em branco com VEREDITO=ALINHADO. O preview.css do feed também.
      css="$(grep -o "/assets/entrar\.css?v=[0-9A-Za-z]*" "$t/entrar" | head -1)"
      if [ -z "$css" ]; then problemas+=("a página /entrar/ não referencia /assets/entrar.css")
      else confere "$css" "preview/entrar.css"; fi
      confere "/assets/preview.css" "preview/preview.css"
    fi
  fi
else
  problemas+=("/entrar/ não respondeu (3 tentativas)")
fi

if [ "${#problemas[@]}" -gt 0 ]; then
  for p in "${problemas[@]}"; do echo "PROBLEMA=$p"; done
  echo "VEREDITO=DIVERGENTE"; exit 1
fi
echo "VEREDITO=ALINHADO"
