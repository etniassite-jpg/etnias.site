// Re-verificação do fecho do UTAC 038.1a (o hermes-verify da sessao anterior caiu numa asserção e foi apagado).
// Corre sobre a working tree do worktree. Saida: "OK <n>" por verificacao; exit 1 se alguma falhar.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
const R = 'C:/Users/Moltbot/etnias-site-review-v2/wt-utac038.1';
let falhas = 0;
const ok = (nome, cond, obs = '') => { console.log(`${cond ? 'OK  ' : 'FALHA'} ${nome}${obs ? '  [' + obs + ']' : ''}`); if (!cond) falhas++; };

// 1) Logs do UTAC presentes
const logs = readdirSync(join(R, '_logs'));
for (const f of ['UTAC038.1a_SPEC.md', 'UTAC038.1a_SEG-1.md', 'UTAC038.1a_SEG-2.md', 'UTAC038.1a_SEG-5_VERIFICACAO.md',
  'UTAC038.1a_SEG-6_FECHO.md', 'UTAC038.1a_SEG4_VALIDADOR.md', 'UTAC038.1a_SEG4_VALIDADOR_R2.md',
  'UTAC038.1a_SEG-1_FRENTE-A_DIAGNOSTICO-UNIT.md', 'UTAC038.1a_SEG-1_FRENTE-B_F5_DECISAO.md', 'UTAC038.1a_SEG-2_FALHAS_REAIS.md'])
  ok('log ' + f, logs.includes(f));

// 2) `item:` duplicado em mercado.mjs (artefacto de merge apontado pelo validador) — nenhuma propriedade repetida no mesmo literal
const mercado = readFileSync(join(R, 'preview/server/mercado.mjs'), 'utf8');
const dups = [...mercado.matchAll(/^\s*item:/gm)].map(m => m[0].trim());
ok('mercado.mjs sem item: duplicado', new Set(dups).size === dups.length, dups.join(','));
ok('mercado.mjs item: uma vez', dups.length === 1, String(dups.length));

// 3) caps 038.1b
const adminLog = (readFileSync(join(R, 'preview/server/admin.mjs'), 'utf8') + readFileSync(join(R, 'preview/server/rbac.mjs'), 'utf8'));
const acl = readdirSync(join(R, 'preview/server')).filter(f => f.endsWith('.mjs')).map(f => readFileSync(join(R, 'preview/server', f), 'utf8')).join('\n');
ok('cap adminLog 50000', /50000/.test(acl));
ok('cap follows 10000', /10000/.test(acl));
ok('cap conexaoLikes 100000', /100000/.test(acl));

// 4) R18 A′: rbac ID-first com fallback username; admin.mjs sem isEnvAdmin local
const rbac = readFileSync(join(R, 'preview/server/rbac.mjs'), 'utf8');
ok('rbac ID-first (envAdminIds antes de envAdmins)', rbac.indexOf('envAdminIds(env).includes(id)') > 0 && rbac.indexOf('envAdminIds(env).includes(id)') < rbac.indexOf('envAdmins(env).includes(uname)'));
const adm = readFileSync(join(R, 'preview/server/admin.mjs'), 'utf8');
ok('admin.mjs sem isEnvAdmin local', !/function isEnvAdmin|const isEnvAdmin/.test(adm));

// 5) F5/A′: portão da main intacto (§17) e F5 adaptado
const comm = readFileSync(join(R, 'preview/server/communities.mjs'), 'utf8');
ok('portão §17 aguardando_aprovacao', /needsApproval \? 'aguardando_aprovacao' : 'ativa'/.test(comm));
ok('join exige comunidade visível', /ainda aguarda aprovação para receber novos participantes/.test(comm));
const ronda3 = readFileSync(join(R, 'tests/opy/ronda3.mjs'), 'utf8');
ok('ronda3 F5 com t.after antes das asserções', ronda3.indexOf("t.after(() => s.stop().catch(() => {}))") < ronda3.indexOf("opy_comm_approve"));

// 6) F4b: conexaoMedia filtra hidden
ok('conexaoMedia(state,id,hidden)', /export function conexaoMedia\(state, id, hidden\)/.test(readFileSync(join(R, 'preview/server/conexao.mjs'), 'utf8')));

// 7) preview.js: paintUnread + canais da meta
const pj = readFileSync(join(R, 'preview/preview.js'), 'utf8');
ok('preview.js paintUnread', /const paintUnread=function/.test(pj));
ok('preview.js canais da meta', /split\('\|'\)/.test(pj) && /Fale com a equipe pelo WhatsApp/.test(pj));

// 8) page.php: meta opy-support + assets da main (guardiao) + do release (tokens/components/ui.js)
const page = readFileSync(join(R, 'preview/page.php'), 'utf8');
ok('page.php meta opy-support', /name="opy-support" content="mailto:etnias\.site@gmail\.com\|https:\/\/wa\.me\/5511993252751"/.test(page));
ok('page.php guardiao/admin-org da main', page.includes('admin-guardiao.js?v=20261219v2') && page.includes('admin-org.js'));
ok('page.php tokens/components/ui.js do release', page.includes('tokens.css') && page.includes('components.css') && page.includes('/assets/ui.js'));
ok('page.php preview.js com </script> fechado', /preview\.js\?v=[^"]+" defer><\/script>/.test(page));

// 9) export-opy-preview.php: união (ui.js + guardiao)
const exp = readFileSync(join(R, 'scripts/export-opy-preview.php'), 'utf8');
ok('export inclui ui.js e admin-guardiao.js', exp.includes("'ui.js'") && exp.includes("'admin-guardiao.js'") && exp.includes("'tokens.css'"));

// 10) workflow: timeout-minutes no unit, sem continue-on-error
const yml = readFileSync(join(R, '.github/workflows/testes.yml'), 'utf8');
ok('unit com timeout-minutes', /name: unit[\s\S]{0,1200}timeout-minutes: \d+/.test(yml));
ok('sem continue-on-error', !/continue-on-error/.test(yml.replace(/^\s*#.*$/gm, '')));

// 11) helper com teardown robusto + stickers sem node_modules
ok('helpers-server stop espera exit', /child\.once\('exit'/.test(readFileSync(join(R, 'tests/opy/helpers-server.mjs'), 'utf8')));
ok('stickers ignora node_modules/dist', /nome === 'node_modules' \|\| nome === 'dist'/.test(readFileSync(join(R, 'tests/opy/stickers.mjs'), 'utf8')));

console.log(falhas === 0 ? '\nTUDO OK' : `\n${falhas} FALHA(S)`);
process.exit(falhas === 0 ? 0 : 1);
