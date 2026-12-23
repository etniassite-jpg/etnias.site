// UTAC 042.7.7: o deploy.yml só publica a ponta da main.
// Corre o MESMO script do passo «Só a ponta da main» (extraído do YAML) contra repositórios git reais e temporários, e
// confere que o passo está no sítio certo dos dois jobs e que nada o torna opcional.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NOME = 'Só a ponta da main';
// CRLF só existe na cópia de trabalho do Windows (core.autocrlf); no repo e no CI é LF.
const yml = (await readFile(new URL('../../.github/workflows/deploy.yml', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const job = nome => yml.split(/^jobs:\n/m)[1].split(/^(?=  [\w-]+:\n)/m).find(b => b.startsWith(`  ${nome}:\n`)) ?? '';
const passos = nome => (job(nome).split(/^    steps:\n/m)[1] ?? '').split(/^(?=      - )/m).filter(p => p.startsWith('      - '));
const guarda = nome => passos(nome).find(p => p.startsWith(`      - name: ${NOME}\n`)) ?? '';
const corpo = nome => (guarda(nome).split(/^        run: \|\n/m)[1] ?? '').replace(/^ {10}/gm, '').trimEnd() + '\n';

for (const nome of ['ci', 'deploy']) {
  test(`${nome}: a guarda vem logo a seguir ao checkout e nada a torna opcional`, () => {
    const p = passos(nome);
    assert.match(p[0], /uses: actions\/checkout@/, 'o 1.º passo é o checkout');
    assert.doesNotMatch(p[0], /^\s+(ref|repository|path):/m, 'o checkout usa o commit do run');
    assert.ok(p[1]?.startsWith(`      - name: ${NOME}\n`), 'o 2.º passo é a guarda');
    // Só name e run: sem if, continue-on-error, shell, env nem working-directory.
    assert.deepEqual([...p[1].matchAll(/^(?:      - |        )([\w-]+):/gm)].map(m => m[1]), ['name', 'run']);
    assert.doesNotMatch(job(nome), /continue-on-error/);
  });
}

test('deploy: depende do ci, e o publicar.sh e os segredos só aparecem depois da guarda', () => {
  assert.match(job('deploy'), /^    needs: ci$/m);
  assert.doesNotMatch(job('deploy'), /^    if:.*(always|failure|cancelled)\(/m);
  const p = passos('deploy'), g = p.findIndex(x => x.startsWith(`      - name: ${NOME}\n`));
  assert.ok(g > 0);
  const publicar = p.findIndex(x => x.includes('publicar.sh')), segredo = p.findIndex(x => x.includes('secrets.'));
  assert.ok(publicar > g && segredo > g, `guarda=${g} publicar=${publicar} segredo=${segredo}`);
  for (const x of p.filter(x => x.includes('publicar.sh'))) assert.doesNotMatch(x, /^        if:/m, 'o publicar não corre depois de uma falha');
  assert.doesNotMatch(p.slice(g + 1).join(''), /actions\/checkout|git (checkout|reset|switch|pull)/, 'o commit conferido é o publicado');
});

// Um job novo, um env/defaults (BASH_ENV, shell com `|| true`, GIT_CONFIG_*), outro if ou outra concurrency contornariam a
// guarda sem lhe tocar. Por isso a estrutura à volta dela é fixa: quem a mudar de propósito muda também este teste.
test('nada à volta da guarda a contorna: chaves, jobs, cabeçalho do deploy, concurrency e passos fixos', () => {
  const semNotas = t => t.replace(/^ *#.*\n/gm, '').trimEnd();
  assert.deepEqual([...yml.matchAll(/^([\w-]+):/gm)].map(m => m[1]), ['name', 'on', 'permissions', 'concurrency', 'jobs']);
  assert.ok(yml.includes('\nconcurrency:\n  group: production-deploy\n  cancel-in-progress: false\n'));
  assert.deepEqual([...yml.split(/^jobs:\n/m)[1].matchAll(/^  ([^\s#][^:]*):/gm)].map(m => m[1]), ['ci', 'deploy']);
  assert.deepEqual([...job('ci').matchAll(/^    ([\w-]+):/gm)].map(m => m[1]), ['name', 'runs-on', 'timeout-minutes', 'if', 'permissions', 'steps']);
  assert.equal(semNotas(job('deploy').split(/^    steps:\n/m)[0]), `  deploy:
    name: deploy-production
    needs: ci
    runs-on: ubuntu-latest
    timeout-minutes: 30
    environment: production
    if: github.event_name != 'workflow_dispatch' || inputs.confirm == 'DEPLOY'
    permissions:
      contents: read`);
  assert.deepEqual(passos('deploy').map(p => p.match(/^      - name: (.*)$/m)?.[1]), ['Checkout', NOME, 'Setup Node', 'Conectar à tailnet',
    'Preparar chave SSH e known_hosts estrito', 'Publicar na VPS (publicar.sh)', 'Limpar credenciais temporárias']);
  assert.equal(semNotas(passos('deploy')[5]), `      - name: Publicar na VPS (publicar.sh)
        env:
          OPY_VPS: root@\${{ secrets.DEPLOY_SSH_HOST_V2 }}
          OPY_SITE: https://etnias.site
          OPY_SKIP_TESTS: "1"
        run: |
          bash deploy/opy/publicar.sh`);
  assert.doesNotMatch(passos('deploy').slice(2).join(''), /\bgit\b(?!hub)|GITHUB_ENV|GITHUB_PATH/, 'nada mexe no commit nem no ambiente depois da guarda');
});

test('os dois jobs usam o mesmo script', () => {
  assert.ok(corpo('deploy').includes('git ls-remote'));
  assert.equal(corpo('ci'), corpo('deploy'));
});

// UTAC 042.7.7b: os nomes sem _V2 são apagados do environment production; um workflow que ainda os use deixa de funcionar.
test('os workflows só usam os segredos com os nomes novos (_V2)', async () => {
  const pasta = new URL('../../.github/workflows/', import.meta.url), usados = new Set();
  for (const f of (await readdir(pasta)).filter(f => /\.ya?ml$/.test(f))) {
    for (const m of (await readFile(new URL(f, pasta), 'utf8')).matchAll(/secrets\.(\w+)|secrets\[/g)) usados.add(m[1] ?? 'secrets[…]');
  }
  assert.deepEqual([...usados].sort(), ['DEPLOY_SSH_HOST_V2', 'DEPLOY_SSH_KEY_V2', 'DEPLOY_SSH_KNOWN_HOSTS_V2', 'DEPLOY_SSH_USER_V2', 'TS_OAUTH_CLIENT_ID_V2', 'TS_OAUTH_SECRET_V2']);
});

const git = (cwd, ...a) => {
  const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
// origem = o repositório do GitHub; run = a cópia que o checkout faz do commit do run.
async function cenario(fn) {
  const base = await mkdtemp(join(tmpdir(), 'opy-u04277-'));
  try {
    const origem = join(base, 'origem'), run = join(base, 'run');
    git(base, 'init', '-q', '-b', 'main', origem);
    git(origem, 'commit', '-q', '--allow-empty', '-m', 'A');
    git(base, 'clone', '-q', origem, run);
    git(run, 'checkout', '-q', '--detach');
    const correr = async () => {
      // Só as pausas entre tentativas são anuladas; o resto é o script do YAML.
      await writeFile(join(base, 'passo.sh'), `sleep() { :; }\n${corpo('deploy')}`);
      const r = spawnSync('bash', ['-e', '../passo.sh'], { cwd: run, encoding: 'utf8' });
      return { rc: r.status, saida: r.stdout + r.stderr };
    };
    await fn({ origem, run, correr });
  } finally { await rm(base, { recursive: true, force: true, maxRetries: 5 }); }
}

test('o commit do run é a ponta da main → deixa passar, mesmo havendo um ramo x/main', () => cenario(async ({ origem, run, correr }) => {
  git(origem, 'branch', 'x/main');
  const { rc, saida } = await correr();
  assert.equal(rc, 0, saida);
  assert.ok(saida.includes(git(run, 'rev-parse', 'HEAD').slice(0, 8)));
}));

test('a main avançou depois do run (run antigo relançado) → recusa e diz os dois commits', () => cenario(async ({ origem, run, correr }) => {
  git(origem, 'commit', '-q', '--allow-empty', '-m', 'B');
  const { rc, saida } = await correr();
  assert.equal(rc, 1, saida);
  assert.match(saida, /::error::.*não é a ponta da main/);
  for (const c of [git(run, 'rev-parse', 'HEAD'), git(origem, 'rev-parse', 'main')]) assert.ok(saida.includes(c.slice(0, 8)), saida);
}));

test('o origin/main local desatualizado não engana a guarda', () => cenario(async ({ origem, run, correr }) => {
  git(origem, 'commit', '-q', '--allow-empty', '-m', 'B');
  assert.equal(git(run, 'rev-parse', 'origin/main'), git(run, 'rev-parse', 'HEAD'));
  assert.equal((await correr()).rc, 1);
}));

test('commit que nunca entrou na main → recusa', () => cenario(async ({ run, correr }) => {
  git(run, 'commit', '-q', '--allow-empty', '-m', 'fora');
  assert.equal((await correr()).rc, 1);
}));

test('sem conseguir ler a main (origem inacessível ou sem main) → recusa', () => cenario(async ({ origem, run, correr }) => {
  git(origem, 'branch', '-m', 'main', 'outra');
  const semMain = await correr();
  assert.equal(semMain.rc, 1);
  assert.match(semMain.saida, /Não consegui ler a ponta da main/);
  git(run, 'remote', 'set-url', 'origin', join(origem, 'nao-existe'));
  const semOrigem = await correr();
  assert.equal(semOrigem.rc, 1);
  assert.match(semOrigem.saida, /Não consegui ler a ponta da main/);
}));
