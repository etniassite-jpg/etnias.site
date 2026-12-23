// UTAC 046-AUTO, Frente K: guardiao-assinatura contra repositórios git reais, com chaves SSH descartáveis criadas para o teste.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VALIDADE_DIAS } from '../../scripts/guardiao-ci.mjs';

const script = fileURLToPath(new URL('../../scripts/guardiao-ci.mjs', import.meta.url));
const px = p => p.replaceAll('\\', '/');
const chaves = mkdtempSync(join(tmpdir(), 'assina-chaves-'));
test.after(() => rmSync(chaves, { recursive: true, force: true }));
for (const n of ['op', 'reserva', 'outra']) assert.equal(spawnSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', 'teste', '-f', join(chaves, n)]).status, 0, 'ssh-keygen');
const linha = n => `operador namespaces="git" ${readFileSync(join(chaves, `${n}.pub`), 'utf8').split(' ').slice(0, 2).join(' ')}\n`;
const amb = { ...process.env, GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: '/dev/null', GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
delete amb.GITHUB_OUTPUT;

function repo(t, fixado = linha('op') + linha('reserva')) {
  const dir = mkdtempSync(join(tmpdir(), 'assina-')); t.after(() => rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const cru = (a, env = {}) => spawnSync('git', a, { cwd: dir, env: { ...amb, ...env }, encoding: 'utf8' });
  const g = (...a) => { const r = cru(a); assert.equal(r.status, 0, `${a}: ${r.stderr}`); return r.stdout.trim(); };
  const escreve = fs => { for (const [f, c] of Object.entries(fs)) { if (c === null) rmSync(join(dir, f)); else { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); } } g('add', '-A', '.'); };
  const commit = (fs, { chave, msg = 'm', env = {}, mais = [] } = {}) => {
    escreve(fs);
    const r = cru([...(chave ? ['-c', 'gpg.format=ssh', '-c', `user.signingkey=${px(join(chaves, `${chave}.pub`))}`] : []), 'commit', '-q', '--allow-empty', ...(chave ? ['-S'] : []), ...mais, '-m', msg], env);
    assert.equal(r.status, 0, r.stderr); return g('rev-parse', 'HEAD');
  };
  g('init', '-q', '-b', 'main');
  const base = commit({ ...(fixado ? { 'deploy/allowed-signers': fixado } : {}), 'deploy/p.sh': '1\n2\n3\n4\n5\n6\n7\n8\n9\n', 'tests/opy/a.mjs': 'a\n', 'tests/x.txt': 'x\n', '.github/workflows/w.yml': 'w\n', 'scripts/guardiao-ci.mjs': 's\n', 'preview/y.js': 'y\n' });
  g('checkout', '-q', '-b', 'pr');
  const corre = (a = base, b = g('rev-parse', 'HEAD'), env = {}) => { const r = spawnSync(process.execPath, [script, 'verificar', 'assinatura', a, b], { cwd: dir, env: { ...amb, ...env }, encoding: 'utf8' }); return { status: r.status, out: r.stdout + r.stderr }; };
  const aprova = (o = {}) => { const p = g('rev-parse', 'HEAD'); return commit(o.fs || {}, { chave: 'op', msg: `Aprovo a mudança\n\nAprovo: ${o.sha || p}`, ...o }); };
  return { dir, g, cru, commit, escreve, base, corre, aprova };
}
const espera = (r, status, re) => { const x = r.corre(); assert.equal(x.status, status, x.out); if (re) assert.match(x.out, re); };

const semAssinatura = [
  ['deploy alterado', { 'deploy/p.sh': 'z\n' }, 1], ['ficheiro novo em deploy', { 'deploy/novo': 'z\n' }, 1],
  ['workflow alterado', { '.github/workflows/w.yml': 'z\n' }, 1], ['workflow novo', { '.github/workflows/n.yaml': 'z\n' }, 1],
  ['o próprio guardião', { 'scripts/guardiao-ci.mjs': 'z\n' }, 1], ['chaves fixadas', { 'deploy/allowed-signers': linha('outra') }, 1],
  ['teste alterado', { 'tests/opy/a.mjs': 'z\n' }, 1], ['teste apagado', { 'tests/opy/a.mjs': null }, 1],
  ['teste que muda de nome', { 'tests/opy/a.mjs': null, 'tests/opy/b.mjs': 'a\n' }, 1],
  ['novo em tests/ fora do que o CI corre', { 'tests/opy/package.json': '{}\n' }, 1],
  ['teste novo', { 'tests/opy/b.mjs': 'b\n' }, 0], ['código da app', { 'preview/y.js': 'z\n', 'scripts/outro.mjs': 'z\n' }, 0],
  ['nome parecido', { 'deployment/x': 'z\n', 'preview/tests/x': 'z\n' }, 0]
];
for (const [nome, fs, status] of semAssinatura) test(`sem assinatura: ${nome} → ${status ? 'reprova' : 'passa'}`, t => { const r = repo(t); r.commit(fs); espera(r, status); });

test('um teste novo pode ser corrigido no mesmo PR; symlink ou executável não é isento', t => {
  const r = repo(t); r.commit({ 'tests/opy/b.mjs': '1\n' }); r.commit({ 'tests/opy/b.mjs': '2\n' }); espera(r, 0);
  r.g('update-index', '--chmod=+x', 'tests/opy/b.mjs'); r.g('commit', '-q', '-m', 'x'); espera(r, 1);
  const s = repo(t), alvo = s.g('hash-object', '-w', 'preview/y.js');
  s.g('update-index', '--add', '--cacheinfo', `120000,${alvo},tests/opy/l.mjs`); s.g('commit', '-q', '-m', 'l'); espera(s, 1);
});
test('uma pasta privilegiada trocada por symlink reprova', t => {
  const r = repo(t), alvo = r.g('hash-object', '-w', 'preview/y.js');
  r.g('rm', '-r', '-q', '--cached', 'deploy'); r.g('update-index', '--add', '--cacheinfo', `120000,${alvo},deploy`); r.g('commit', '-q', '-m', 'l'); espera(r, 1);
});
test('commit assinado pela chave fixada ou pela de reserva passa; por outra chave reprova', t => {
  for (const [chave, st] of [['op', 0], ['reserva', 0], ['outra', 1]]) { const r = repo(t); r.commit({ 'deploy/p.sh': 'z\n' }, { chave }); espera(r, st); }
});
test('a chave trocada dentro do PR não vale: contam as da base', t => {
  const r = repo(t); r.commit({ 'deploy/allowed-signers': linha('outra'), 'deploy/p.sh': 'z\n' }, { chave: 'outra' }); espera(r, 1);
  const s = repo(t); s.commit({ 'deploy/allowed-signers': linha('outra') }, { chave: 'op' }); espera(s, 0);
});
test('a aprovação cobre tudo o que está para trás e nada do que vem depois', t => {
  const r = repo(t); r.commit({ 'deploy/p.sh': 'z\n' }); r.commit({ 'tests/opy/a.mjs': 'z\n' }); r.aprova(); espera(r, 0);
  r.commit({ 'preview/y.js': 'z\n' }); espera(r, 0);
  const c = r.commit({ 'deploy/p.sh': 'zz\n' }); espera(r, 1, new RegExp(`${c.slice(0, 8)} mexe em "deploy/p\\.sh"`));
});
test('aprovações que não valem', t => {
  const casos = { 'outra chave': { chave: 'outra' }, 'sem assinatura': { chave: undefined }, 'sha de outro commit': { sha: 'a'.repeat(40) }, 'sem a linha': { msg: 'Aprovo' }, 'com mudanças lá dentro': { fs: { 'preview/y.js': 'escondido\n' } }, 'com data no futuro': { env: { GIT_COMMITTER_DATE: '2099-01-01T00:00:00Z' } }, 'caducada': { env: { GIT_COMMITTER_DATE: new Date(Date.now() - (VALIDADE_DIAS + 1) * 864e5).toISOString() } } };
  for (const [nome, o] of Object.entries(casos)) { const r = repo(t); r.commit({ 'deploy/p.sh': 'z\n' }); r.aprova(o); assert.equal(r.corre().status, 1, nome); }
});
test('trailer e autor do guardião falsificados não isentam', t => {
  const r = repo(t); r.commit({ 'deploy/p.sh': 'z\n' }, { msg: `revert(guardião)\n\nGuardiao-Reverte: ${'a'.repeat(40)}`, env: { GIT_AUTHOR_NAME: 'github-actions[bot]', GIT_AUTHOR_EMAIL: '41898282+github-actions[bot]@users.noreply.github.com' } }); espera(r, 1);
});
const diverge = (r, main, pr) => { r.commit(pr, { chave: 'op' }); r.g('checkout', '-q', 'main'); r.commit(main, { chave: 'op' }); r.g('checkout', '-q', 'pr'); };
test('merge automático passa; o mesmo merge com uma mudança escondida reprova', t => {
  const r = repo(t); diverge(r, { 'deploy/p.sh': '1\n2\n3\n4\n5\n6\n7\n8\nMAIN\n' }, { 'deploy/p.sh': 'PR\n2\n3\n4\n5\n6\n7\n8\n9\n' });
  r.g('merge', '-q', '--no-edit', 'main'); espera(r, 0);
  r.escreve({ 'deploy/p.sh': 'MAU\n' }); r.g('commit', '-q', '--amend', '--no-edit'); espera(r, 1);
});
test('conflito resolvido à mão num caminho privilegiado pede aprovação; noutro não', t => {
  for (const [f, st] of [['deploy/p.sh', 1], ['preview/y.js', 0]]) {
    const r = repo(t); diverge(r, { [f]: 'main\n' }, { [f]: 'pr\n' });
    r.cru(['merge', 'main']); r.escreve({ [f]: 'pr\n' }); r.g('commit', '-q', '-m', 'resolvido'); espera(r, st);
    if (st) { r.aprova(); espera(r, 0); }
  }
});
test('.gitattributes não muda o merge automático de referência', t => {
  const r = repo(t); r.commit({ '.gitattributes': '* merge=union\n' }); diverge(r, { 'deploy/p.sh': 'main\n' }, { 'deploy/p.sh': 'pr\n' });
  r.g('merge', '-q', '--no-edit', 'main'); espera(r, 1);
});
test('uma renomeação com a base do merge escolhida não leva mudanças para um caminho privilegiado', t => {
  const r = repo(t), O = r.base, conteudo = Array.from({ length: 30 }, (_, i) => `linha ${i}\n`).join('');
  r.g('checkout', '-q', 'main'); const B = r.commit({ 'deploy/q.sh': conteudo }, { chave: 'op' });
  r.g('checkout', '-q', '-b', 'r', O); r.commit({ 'preview/z.txt': conteudo });
  r.g('checkout', '-q', '-b', 'mau', B); r.g('merge', '-q', '--no-edit', 'r'); r.commit({ 'preview/z.txt': null });
  r.g('checkout', '-q', 'r'); r.commit({ 'preview/z.txt': conteudo + 'MALICIOSO\n' });
  r.g('checkout', '-q', 'mau'); r.g('merge', '-q', '--no-edit', 'r');
  assert.match(r.g('show', 'HEAD:deploy/q.sh'), /MALICIOSO/, 'o ataque aconteceu mesmo');
  const x = r.corre(B); assert.equal(x.status, 1, x.out); assert.match(x.out, /deploy\/q\.sh/);
});
test('a main mudou o nome para um caminho privilegiado: o merge do PR antigo reprova', t => {
  const r = repo(t), conteudo = Array.from({ length: 30 }, (_, i) => `linha ${i}\n`).join('');
  r.g('checkout', '-q', 'main'); const X = r.commit({ 'preview/x.txt': conteudo }), M = r.commit({ 'preview/x.txt': null, 'deploy/x.sh': conteudo }, { chave: 'op' });
  r.g('checkout', '-q', '-b', 'velho', X); r.commit({ 'preview/x.txt': conteudo + 'MALICIOSO\n' });
  r.g('checkout', '-q', 'main'); r.g('merge', '-q', '--no-ff', '--no-edit', 'velho');
  assert.match(r.g('show', 'HEAD:deploy/x.sh'), /MALICIOSO/, 'o merge levou mesmo a edição');
  const x = r.corre(M, r.g('rev-parse', 'HEAD'), { EVENTO: 'pull_request' }); assert.equal(x.status, 1, x.out); assert.match(x.out, /deploy\/x\.sh/);
});
test('commit raiz que traz ficheiros privilegiados reprova por si', t => {
  const r = repo(t); r.g('checkout', '-q', '--orphan', 'o'); r.g('commit', '-q', '-m', 'raiz'); espera(r, 1);
});
test('scripts ou .github inteiros trocados por symlink reprovam pelo nome da pasta', t => {
  for (const p of ['scripts', '.github']) {
    const r = repo(t), alvo = r.g('hash-object', '-w', 'preview/y.js');
    r.g('rm', '-r', '-q', '--cached', p); r.g('update-index', '--add', '--cacheinfo', `120000,${alvo},${p}`); r.g('commit', '-q', '-m', 'l'); espera(r, 1, new RegExp(`"${p.replace('.', '\\.')}"`));
  }
});
test('push que recua o histórico é erro; num PR com a main à frente não', t => {
  const r = repo(t), frente = r.commit({ 'deploy/p.sh': 'z\n' });
  assert.equal(r.corre(frente, r.base, { EVENTO: 'push' }).status, 2);
  assert.equal(r.corre(frente, r.base, { EVENTO: 'pull_request' }).status, 0);
});
test('um nome de ficheiro com quebra de linha não escreve comandos no log', t => {
  const r = repo(t), alvo = r.g('hash-object', '-w', 'preview/y.js');
  r.g('-c', 'core.protectNTFS=false', 'update-index', '--add', '--cacheinfo', `100644,${alvo},deploy/a\n::warning::x`); r.g('-c', 'core.protectNTFS=false', 'commit', '-q', '-m', 'n');
  const x = r.corre(); assert.equal(x.status, 1, x.out); assert.doesNotMatch(x.out, /^::warning/m);
});
test('squash de um PR aprovado reprova; commit raiz e histórico alheio também', t => {
  const r = repo(t); r.commit({ 'deploy/p.sh': 'z\n' }); r.aprova(); r.g('checkout', '-q', 'main'); r.g('merge', '-q', '--squash', 'pr'); r.g('commit', '-q', '-m', 's'); espera(r, 1);
  const s = repo(t); s.g('checkout', '-q', '--orphan', 'o'); s.g('commit', '-q', '-m', 'raiz'); s.g('checkout', '-q', 'pr'); s.g('merge', '-q', '--no-edit', '--allow-unrelated-histories', '-s', 'ours', 'o'); espera(s, 1);
});
test('sem chave na base ou com linha estranha é erro (2), nunca «limpo»', t => {
  for (const f of ['', linha('op').replace('namespaces="git"', 'cert-authority')]) { const r = repo(t, f); r.commit({ 'deploy/p.sh': 'z\n' }); espera(r, 2); }
});
test('uma reversão assinada pelo guardião não existe: «reverter assinatura» recusa', t => {
  const r = repo(t), c = r.commit({ 'deploy/p.sh': 'z\n' });
  const x = spawnSync(process.execPath, [script, 'reverter', 'assinatura', r.base, c, 'main'], { cwd: r.dir, env: amb, encoding: 'utf8' });
  assert.equal(x.status, 2); assert.match(x.stderr, /nunca reverte/);
});
test('repositório: chave fixada bem formada, sem comentário, e workflow só de leitura com a lógica da base', () => {
  const l = f => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.match(l('deploy/allowed-signers'), /^(operador namespaces="git" ssh-ed25519 [A-Za-z0-9+/]{68}\n)+$/);
  const y = l('.github/workflows/guardiao-assinatura.yml');
  assert.match(y, /git show "\$ANTES:scripts\/guardiao-ci\.mjs" > "\$g"\n +node "\$g" verificar assinatura "\$ANTES" "\$\(git rev-parse HEAD\)"\n/);
  assert.match(y, /if \[ "\$EVENTO" = pull_request \]; then ANTES="\$\(git rev-parse HEAD\^1\)"; fi/);
  assert.doesNotMatch(y, /HEAD\^2/, 'a ponta do PR não mostra o que o merge final leva para um caminho privilegiado');
  assert.doesNotMatch(y, /: write|secrets\.|continue-on-error|paths(-ignore)?:|cp scripts/);
});
