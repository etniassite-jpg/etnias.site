#!/usr/bin/env bash
# UTAC 042.2.2 (C.5): vigia da produção. Verifica duas coisas: o commit no ar está na história de main? O preview.js
# servido é o blob desse commit?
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

servido=""
if busca "$SITE/entrar/" "$t/entrar"; then
  url="$(grep -o '/assets/preview\.js?v=[0-9A-Za-z]*' "$t/entrar" | head -1)"
  if [ -z "$url" ]; then problemas+=("a página /entrar/ não referencia /assets/preview.js")
  elif busca "$SITE$url" "$t/servido.js"; then servido="$t/servido.js"; echo "SERVIDO=$url $(tam "$servido") B sha256=$(sha "$servido")"
  else problemas+=("$url não respondeu (3 tentativas)"); fi
else
  problemas+=("/entrar/ não respondeu (3 tentativas)")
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

if [ -n "$servido" ]; then
  if gh api -H 'Accept: application/vnd.github.raw' "repos/$REPO/contents/preview/preview.js?ref=$ref" > "$t/esperado.js" 2>/dev/null && [ -s "$t/esperado.js" ]; then
    echo "ESPERADO=preview/preview.js em $ref $(tam "$t/esperado.js") B sha256=$(sha "$t/esperado.js")"
    if ! cmp -s "$servido" "$t/esperado.js"; then
      if [ -n "$commit" ]; then problemas+=("o preview.js servido ($(tam "$servido") B) não é o de $commit ($(tam "$t/esperado.js") B): código no ar diferente do que o health anuncia")
      else echo "INFO=o preview.js servido também difere do de $BASE"; fi
    fi
  else
    problemas+=("não consegui ler preview/preview.js em $ref pela API")
  fi
fi

if [ "${#problemas[@]}" -gt 0 ]; then
  for p in "${problemas[@]}"; do echo "PROBLEMA=$p"; done
  echo "VEREDITO=DIVERGENTE"; exit 1
fi
echo "VEREDITO=ALINHADO"
