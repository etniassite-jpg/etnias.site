#!/usr/bin/env bash
# UTAC 036.3 (Frente D): acrescenta `audit` aos required status checks do ruleset 29784472.
#
# Corre com a sessão do DONO (etniassite-jpg): RamonBaretec NÃO é admin
# (gh api repos/etniassite-jpg/etnias.site --jq .permissions → {"admin":false}), por isso
# não consegue fazer PUT no ruleset — só tem bypass. Procedimento igual ao do 042.2.2 C.1.
#
# Só faz GET e PUT; nunca DELETE. Antes do PUT guarda o estado de antes (com os bypass_actors,
# que só o dono vê) e ABORTA se o estado atual já não for o do JSON (validador, ressalva 5:
# o PUT não pode sobrepor uma alteração feita entretanto, e a cópia de antes não se trunca).
set -euo pipefail
R=etniassite-jpg/etnias.site; ID=29784472; D="$(cd "$(dirname "$0")" && pwd)"
quem="$(gh api user --jq .login)"
[ "$quem" = etniassite-jpg ] || { echo "PARADO: a sessão ativa do gh é '$quem', não etniassite-jpg (gh auth switch -u etniassite-jpg)"; exit 1; }
[ "$(gh api repos/$R --jq .full_name)" = "$R" ] || { echo "PARADO: repo inesperado"; exit 1; }
[ "$(gh api repos/$R/rulesets/$ID --jq .id)" = "$ID" ] || { echo "PARADO: ruleset $ID não encontrado"; exit 1; }

# 1. estado de antes, escrito de forma atómica (não trunca a cópia se o GET falhar)
tmp="$(mktemp)"; gh api repos/$R/rulesets/$ID > "$tmp"; mv "$tmp" "$D/UTAC036.3_ruleset-antes.json"

# 2. o estado atual, com `audit` acrescentado, tem de ser IGUAL ao JSON a aplicar.
#    Assim, se alguém mexeu no ruleset entretanto, o script para em vez de sobrepor.
node - "$D/UTAC036.3_ruleset-antes.json" "$D/UTAC036.3_ruleset.json" <<'JS'
const fs = require('fs');
const [antesPath, novoPath] = process.argv.slice(2);
const antes = JSON.parse(fs.readFileSync(antesPath, 'utf8'));
const novo = JSON.parse(fs.readFileSync(novoPath, 'utf8'));
const limpa = o => JSON.parse(JSON.stringify(o, (k, v) => ['id','node_id','source','source_type','created_at','updated_at','_links','current_user_can_bypass'].includes(k) ? undefined : v));
const atual = limpa(antes);
for (const r of atual.rules || []) {
  if (r.type === 'required_status_checks' && !r.parameters.required_status_checks.some(c => c.context === 'audit')) {
    r.parameters.required_status_checks.push({ context: 'audit', integration_id: 15368 });
  }
}
const igual = (a, b) => require('node:util').isDeepStrictEqual(a, b);
if (!igual({ enforcement: atual.enforcement, conditions: atual.conditions, rules: atual.rules, bypass_actors: atual.bypass_actors },
           { enforcement: novo.enforcement, conditions: novo.conditions, rules: novo.rules, bypass_actors: novo.bypass_actors })) {
  console.error('PARADO: o estado atual do ruleset (com audit acrescentado) nao e igual ao UTAC036.3_ruleset.json — algo mudou entretanto; rever antes de aplicar.');
  process.exit(1);
}
JS

echo "== ANTES"
gh api repos/$R/rulesets/$ID --jq '{checks: [.rules[] | select(.type=="required_status_checks") | .parameters.required_status_checks[].context], bypass: .bypass_actors}'

# 3. PUT e releitura
gh api repos/$R/rulesets/$ID -X PUT --input "$D/UTAC036.3_ruleset.json" > "$D/UTAC036.3_ruleset-depois.json"
echo "== DEPOIS"
gh api repos/$R/rulesets/$ID --jq '{enforcement, bypass: .bypass_actors, aprovacoes: (.rules[] | select(.type=="pull_request") | .parameters.required_approving_review_count), checks: [(.rules[] | select(.type=="required_status_checks") | .parameters.required_status_checks[].context)], outras: [.rules[].type]}'
echo "OK. Volte a sessão: gh auth switch -u RamonBaretec"
