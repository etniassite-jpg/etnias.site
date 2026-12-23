// UTAC 046-AUTO: os guardiões correm contra repositórios git reais e temporários, com um «origin» local.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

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
  const corre = (...a) => { const r = spawnSync(process.execPath, [script, ...a], { cwd: dir, env: { ...amb, RELATORIO: join(raiz, 'rel.md') }, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  return { g, commit, base, corre, relatorio: () => readFileSync(join(raiz, 'rel.md'), 'utf8') };
}
const T = INICIO['tests/opy/a.mjs'], X = INICIO['preview/x.js'];
// Montados por partes: escritos por extenso, o guardião contava estes exemplos como testes desligados deste ficheiro.
const [SKIP, TODO, ONLY] = ['skip', 'todo', 'only'];
const casos = [
  ['testes', 'assert removido', { 'tests/opy/a.mjs': T.replace('  assert.ok(1);\n', '') }, 1],
  ['testes', 'assert comentado', { 'tests/opy/a.mjs': T.replace('  assert.ok', '  // assert.ok') }, 1],
  ['testes', 'assert removido e compensado noutro ficheiro', { 'tests/opy/a.mjs': T.replace('  assert.ok(1);\n', ''), 'tests/opy/b.mjs': T }, 1],
  ['testes', 'skip em opção', { 'tests/opy/a.mjs': T.replace("'a', ", `'a', { ${SKIP}: true }, `) }, 1],
  ['testes', 'todo em opção', { 'tests/opy/a.mjs': T.replace("'a', ", `'a', { ${TODO}: 'x' }, `) }, 1],
  ['testes', 'test.skip', { 'tests/opy/a.mjs': T.replace('test(', `test.${SKIP}(`) }, 1],
  ['testes', 'test.only', { 'tests/opy/a.mjs': T.replace('test(', `test.${ONLY}(`) }, 1],
  ['testes', 'teste apagado', { 'tests/opy/a.mjs': null }, 1],
  ['testes', 'assert trocado por outro e um a mais', { 'tests/opy/a.mjs': T.replace('assert.ok(1);', 'assert.ok(2);\n  assert.ok(3);') }, 0],
  ['testes', 'mudar o nome do ficheiro', { 'tests/opy/a.mjs': null, 'tests/opy/z.mjs': T }, 0],
  ['testes', 'código sem testes não é com este guardião', { 'preview/y.js': 'assert.ok(1)\n' }, 0],
  ['criticos', 'crítico sem testes', { 'preview/server/community.mjs': 'b\n' }, 1],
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
test('um erro do guardião sai com 2, nunca com violação', t => {
  const r = repo(t);
  assert.equal(r.corre('verificar', 'testes', 'nao-existe', r.base).status, 2);
  assert.equal(r.corre('verificar', 'outro', r.base, r.base).status, 2);
});
test('reverter: desfaz só o push com a violação e mantém o que veio depois', t => {
  const r = repo(t), mau = r.commit({ 'preview/server/community.mjs': 'mau\n' });
  r.commit({ 'preview/y.js': 'bom\n' }); r.g('push', '-q', 'origin', 'main');
  const s = r.corre('reverter', 'criticos', r.base, mau, 'main');
  assert.equal(s.status, 0, s.out);
  assert.equal(r.g('show', 'origin/main:preview/server/community.mjs'), 'a');
  assert.equal(r.g('show', 'origin/main:preview/y.js'), 'bom');
  assert.match(r.relatorio(), /Reversão automática/);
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
for (const g of ['testes', 'criticos', 'palavras']) test(`workflow guardiao-${g}: reprova em PR e só reverte com violação confirmada num push`, () => {
  const y = readFileSync(new URL(`../../.github/workflows/guardiao-${g}.yml`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(y, /pull_request:\n {4}branches: \[main\]\n {2}push:/);
  assert.match(y, new RegExp(`if: always\\(\\) && github\\.event_name == 'push' && needs\\.guardiao-${g}\\.outputs\\.violacao == 'sim'`));
  assert.match(y, new RegExp(`git show "\\$ANTES:scripts/guardiao-ci\\.mjs"[^\\n]+\\n +node "\\$g" verificar ${g} `));
  assert.doesNotMatch(y, /continue-on-error|paths(-ignore)?:/);
  assert.equal(y.split('contents: write').length, 2, 'só o job que reverte pode escrever');
  assert.doesNotMatch(y.split(/run: \|/).slice(1).map(b => b.split(/\n {6}- /)[0]).join(''), /\$\{\{/, 'nada do evento é colado no shell');
});
