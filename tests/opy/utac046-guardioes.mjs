// UTAC 046-AUTO: os guardiões correm contra repositórios git reais e temporários, com um «origin» local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { contaAsserts, contaDesligados } from '../../scripts/guardiao-ci.mjs';

const script = fileURLToPath(new URL('../../scripts/guardiao-ci.mjs', import.meta.url));
const amb = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete amb.GITHUB_OUTPUT;
const INICIO = {
  'preview/server/community.mjs': 'a\n', 'preview/server/account.mjs': 'a\n', 'preview/x.js': "l('193 Bombeiros'); // ODbL\n", 'preview/y.js': 'y\n',
  'preview/i18n/source.json': '["Convide só pessoas com quem"]\n', 'preview/guardiao-br-geo.js': '193\n', 'tests/opy/a.mjs': "test('a', () => {\n  assert.ok(1);\n  assert.equal(1, 1);\n});\n"
};
function repo(t) {
  const raiz = mkdtempSync(join(tmpdir(), 'guardiao-')), dir = join(raiz, 'r'); mkdirSync(dir);
  t.after(() => rmSync(raiz, { recursive: true, force: true, maxRetries: 5 }));
  const g = (...a) => { const r = spawnSync('git', a, { cwd: dir, env: amb, encoding: 'utf8' }); assert.equal(r.status, 0, `${a}: ${r.stderr}`); return r.stdout.trim(); };
  const commit = (ficheiros, msg = 'm') => {
    for (const [f, c] of Object.entries(ficheiros)) { if (c === null) { rmSync(join(dir, f)); continue; } mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
    g('add', '-A', '.'); g('commit', '-q', '-m', msg); return g('rev-parse', 'HEAD');
  };
  spawnSync('git', ['init', '-q', '--bare', join(raiz, 'o.git')], { env: amb });
  g('init', '-q', '-b', 'main'); g('remote', 'add', 'origin', join(raiz, 'o.git'));
  const base = commit(INICIO); g('push', '-q', 'origin', 'main');
  const corre = (...a) => { const mais = typeof a.at(-1) === 'object' ? a.pop() : {}; const r = spawnSync(process.execPath, [script, ...a], { cwd: dir, env: { ...amb, RELATORIO: join(raiz, 'rel.md'), ...mais }, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  return { g, commit, base, corre, relatorio: () => readFileSync(join(raiz, 'rel.md'), 'utf8') };
}
const T = INICIO['tests/opy/a.mjs'], X = INICIO['preview/x.js'];
// Exemplos por extenso de propósito: o detetor só conta código, por isso este ficheiro cheio de exemplos tem de passar o guardião.
const casos = [
  ['testes', 'assert removido', { 'tests/opy/a.mjs': T.replace('  assert.ok(1);\n', '') }, 1],
  ['testes', 'assert comentado', { 'tests/opy/a.mjs': T.replace('  assert.ok', '  // assert.ok') }, 1],
  ['testes', 'assert removido e compensado noutro ficheiro', { 'tests/opy/a.mjs': T.replace('  assert.ok(1);\n', ''), 'tests/opy/b.mjs': T }, 1],
  ['testes', 'skip em opção', { 'tests/opy/a.mjs': T.replace("'a', ", `'a', { skip: true }, `) }, 1],
  ['testes', 'todo em opção', { 'tests/opy/a.mjs': T.replace("'a', ", `'a', { todo: 'x' }, `) }, 1],
  ['testes', 'test.skip', { 'tests/opy/a.mjs': T.replace('test(', `test.skip(`) }, 1],
  ['testes', 'test.only', { 'tests/opy/a.mjs': T.replace('test(', `test.only(`) }, 1],
  ['testes', 'chave entre aspas', { 'tests/opy/a.mjs': T.replace("'a', ", `'a', { 'skip': true }, `) }, 1],
  ['testes', 'acesso por colchetes', { 'tests/opy/a.mjs': T.replace('test(', `test['skip'](`) }, 1],
  ['testes', 'desligado dentro de ${} num template', { 'tests/opy/a.mjs': T + `const x = \`a\${test.skip('b')}c\`;\n` }, 1],
  ['testes', 'assert escondido numa string', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', "'assert.ok(1)';") }, 1],
  ['testes', 'assert escondido num template', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', '`assert.ok(1)`;') }, 1],
  ['testes', 'assert escondido em comentário de bloco', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', '1; /* assert.ok(1); */') }, 1],
  ['testes', 'assert escondido em comentário de várias linhas', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', '1; /*\n  assert.ok(1);\n*/') }, 1],
  ['testes', 'exemplos em strings, templates, regex e comentários não contam', { 'tests/opy/a.mjs': T + `const a = "test.skip('x')", b = \`{ todo: 1 }\`, c = /test.only\\('/; // test.skip(\n` }, 0],
  ['testes', 'aspas dentro de regex não engolem o assert seguinte', { 'tests/opy/a.mjs': T + "const q = /['\"`]/; assert.ok(q);\n" }, 0],
  ['testes', 'teste apagado', { 'tests/opy/a.mjs': null }, 1],
  ['testes', 'assert trocado por outro e um a mais', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', 'assert.ok(2);\n  assert.ok(3);') }, 0],
  ['testes', 'mudar o nome do ficheiro', { 'tests/opy/a.mjs': null, 'tests/opy/z.mjs': T }, 0],
  ['testes', 'mudar a extensão tira o teste do CI', { 'tests/opy/a.mjs': null, 'tests/opy/a.txt': T }, 1],
  ['testes', 'mudar para uma subpasta tira o teste do CI', { 'tests/opy/a.mjs': null, 'tests/opy/velhos/a.mjs': T }, 1],
  ['testes', 'código sem testes não é com este guardião', { 'preview/y.js': 'assert.ok(1)\n' }, 0],
  ['criticos', 'crítico sem testes', { 'preview/server/community.mjs': 'b\n' }, 1],
  ['criticos', 'chat.mjs sem testes', { 'preview/server/chat.mjs': 'b\n' }, 1],
  ['criticos', 'store.mjs sem testes', { 'preview/server/store.mjs': 'b\n' }, 1],
  ['criticos', 'crítico só com teste apagado', { 'preview/server/community.mjs': 'b\n', 'tests/opy/a.mjs': null }, 1],
  ['criticos', 'crítico novo na lista (publicar.sh)', { 'deploy/opy/publicar.sh': 'x\n' }, 1],
  ['criticos', 'crítico com testes', { 'preview/server/community.mjs': 'b\n', 'tests/opy/a.mjs': T + '// mais\n' }, 0],
  ['criticos', 'servidor fora da lista passa', { 'preview/server/account.mjs': 'b\n' }, 0],
  ['palavras', '193 removido', { 'preview/x.js': X.replace('193 ', '') }, 1],
  ['palavras', 'Bombeiros removido', { 'preview/x.js': X.replace('Bombeiros', '') }, 1],
  ['palavras', 'ODbL removido', { 'preview/x.js': X.replace('ODbL', '') }, 1],
  ['palavras', 'frase do chat removida', { 'preview/i18n/source.json': '[]\n' }, 1],
  ['palavras', 'ficheiro inteiro apagado', { 'preview/x.js': null }, 1],
  ['palavras', '193 dentro de outro número não conta como a palavra', { 'preview/x.js': X.replace('193', '1193') }, 1],
  ['palavras', 'mudar de ficheiro é permitido', { 'preview/x.js': 'nada\n', 'preview/y.js': 'y\n' + X }, 0],
  ['guarda', 'script do guardião alterado', { 'scripts/guardiao-ci.mjs': 'x\n' }, 1],
  ['guarda', 'workflow de guardião alterado', { '.github/workflows/guardiao-testes.yml': 'x\n' }, 1],
  ['guarda', 'outro workflow não é com este guardião', { '.github/workflows/testes.yml': 'x\n' }, 0],
  ['palavras', 'dados geográficos não contam', { 'preview/guardiao-br-geo.js': '0\n' }, 0]
];
test('verificar', async t => {
  const r = repo(t);
  for (const [guardiao, nome, ficheiros, esperado] of casos) await t.test(`${guardiao}: ${nome} → ${esperado ? 'reprova' : 'passa'}`, () => {
    r.g('checkout', '-q', '-f', '--detach', r.base);
    const s = r.corre('verificar', guardiao, r.base, r.commit(ficheiros));
    assert.equal(s.status, esperado, s.out);
  });
});
test('ramo novo: compara com o ponto de onde saiu da main', t => {
  const r = repo(t), mau = r.commit({ 'preview/server/community.mjs': 'mau\n' });
  assert.equal(r.corre('verificar', 'criticos', '0'.repeat(40), mau).status, 1);
  assert.equal(r.corre('verificar', 'criticos', '0'.repeat(40), r.base).status, 0);
});
test('um erro do guardião sai com 2, nunca com violação', t => {
  const r = repo(t);
  assert.equal(r.corre('verificar', 'testes', 'nao-existe', r.base).status, 2);
  assert.equal(r.corre('verificar', 'outro', r.base, r.base).status, 2);
});
test('contagem: o que está em strings não conta e o código à volta conta', () => {
  assert.equal(contaAsserts("const re = /['\"`]/g; assert.ok(1); x = 4 / 2; assert.ok(2); y = `a${assert.ok(3)}b`; 'assert.ok(4)'"), 3);
  assert.equal(contaDesligados(`f("test.skip(1)", \`{ todo: 1 }\`)`), 0);
  // Este ficheiro está cheio de exemplos: nenhum é um teste desligado.
  assert.equal(contaDesligados(readFileSync(fileURLToPath(import.meta.url), 'utf8')), 0);
});
test('guarda: apagar ou mudar o nome do guardião também reprova; só um push do operador passa', t => {
  const r = repo(t), f = 'scripts/guardiao-ci.mjs', com = r.commit({ [f]: 'original com texto\n'.repeat(9) });
  const apagado = r.commit({ [f]: null });
  const v = (ev, ator, a = com, b = apagado) => r.corre('verificar', 'guarda', a, b, { EVENTO: ev, ATOR: ator }).status;
  assert.equal(v('push', 'etniassite-jpg'), 1);
  assert.equal(v('pull_request', 'RamonBaretec'), 1, 'num PR reprova mesmo que seja o operador a abri-lo');
  assert.equal(v('push', 'RamonBaretec'), 0);
  r.g('checkout', '-q', com); r.g('mv', f, 'scripts/outro.mjs'); r.g('commit', '-q', '-m', 'mv');
  assert.equal(v('push', 'x', com, r.g('rev-parse', 'HEAD')), 1);
});
test('reverter: desfaz só o push com a violação e mantém o que veio depois', t => {
  const r = repo(t), mau = r.commit({ 'preview/server/community.mjs': 'mau\n' });
  r.commit({ 'preview/y.js': 'bom\n' }); r.g('push', '-q', 'origin', 'main');
  const s = r.corre('reverter', 'criticos', r.base, mau, 'main');
  assert.equal(s.status, 0, s.out);
  assert.equal(r.g('show', 'origin/main:preview/server/community.mjs'), 'a');
  assert.equal(r.g('show', 'origin/main:preview/y.js'), 'bom');
  assert.match(r.relatorio(), /Reversão automática/);
  assert.match(r.relatorio(), /Para publicar a reversão: Run workflow em deploy\.yml \(main, DEPLOY\)\./);
  assert.match(r.g('log', '-1', '--format=%s', 'origin/main'), /\[skip actions\]$/, 'com GUARDIAO_TOKEN o push dispararia os guardiões outra vez');
  const ponta = r.g('rev-parse', 'origin/main');
  // O segundo guardião a chegar ao mesmo push não reverte a reversão.
  assert.match(r.corre('reverter', 'criticos', r.base, mau, 'main').out, /já revertido/);
  assert.equal(r.g('rev-parse', 'origin/main'), ponta);
});
test('reverter: um merge de PR sai inteiro (git revert HEAD simples falharia)', t => {
  const r = repo(t);
  r.g('checkout', '-q', '-b', 'pr'); r.commit({ 'preview/x.js': 'nada\n' }); r.commit({ 'preview/y.js': 'pr\n' });
  r.g('checkout', '-q', 'main'); r.g('merge', '-q', '--no-ff', '-m', 'merge', 'pr'); r.g('push', '-q', 'origin', 'main');
  const s = r.corre('reverter', 'palavras', r.base, r.g('rev-parse', 'HEAD'), 'main');
  assert.equal(s.status, 0, s.out);
  assert.equal(r.g('diff', r.base, 'origin/main'), '');
});
test('reverter: com conflito ou sem violação não mexe no ramo', t => {
  const r = repo(t), mau = r.commit({ 'preview/server/community.mjs': 'mau\n' }), depois = r.commit({ 'preview/server/community.mjs': 'outro\n' });
  r.g('push', '-q', 'origin', 'main');
  assert.equal(r.corre('reverter', 'criticos', r.base, mau, 'main').status, 1);
  assert.match(r.relatorio(), /NÃO foi revertido\*\* \(conflito/);
  assert.equal(r.corre('reverter', 'palavras', r.base, mau, 'main').status, 2);
  assert.equal(r.g('ls-remote', 'origin', 'refs/heads/main').split('\t')[0], depois);
});
for (const g of ['testes', 'criticos', 'palavras', 'guarda']) test(`workflow guardiao-${g}: reprova em PR e só reverte com violação confirmada num push`, () => {
  const y = readFileSync(new URL(`../../.github/workflows/guardiao-${g}.yml`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(y, /^ {2}pull_request:\n {4}branches: \[main\]\n {2}push:/m);
  assert.doesNotMatch(y, /^ +pull_request_target:/m, 'o GitHub bloqueia-o em repositórios públicos: o check nunca chega a correr');
  assert.ok(y.includes(`    name: \${{ github.event_name == 'push' && 'guardiao-${g} (push)' || 'guardiao-${g}' }}\n`), 'num push o check tem outro nome');
  assert.match(y, /if \[ "\$EVENTO" = pull_request \]; then ANTES="\$\(git rev-parse HEAD\^1\)"; fi/);
  assert.match(y, new RegExp(`if: always\\(\\) && github\\.event_name == 'push' && needs\\.guardiao-${g}\\.outputs\\.violacao == 'sim'`));
  assert.match(y, new RegExp(`git show "\\$ANTES:scripts/guardiao-ci\\.mjs"[^\\n]+\\n +node "\\$g" verificar ${g} `));
  assert.match(y, /environment: \$\{\{ github\.ref_name == 'main' && 'guardiao' \|\| '' \}\}/);
  assert.match(y, /token: \$\{\{ secrets\.GUARDIAO_TOKEN \|\| github\.token \}\}/);
  assert.doesNotMatch(y, /continue-on-error|paths(-ignore)?:/);
  assert.equal(y.split('contents: write').length, 2, 'só o job que reverte pode escrever');
  const shell = [...y.matchAll(/^ +run: (?:\|\n((?: {10}.*\n?|\n)+)|(.+))/gm)].map(m => m[1] ?? m[2]);
  assert.equal(shell.length, 3);
  assert.doesNotMatch(shell.join('\n'), /\$\{\{/, 'nada do evento é colado no shell');
});
