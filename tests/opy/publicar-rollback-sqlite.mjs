// UTAC 037 (Frente A): o ponto de volta do publicar.sh tem de cobrir o banco que o app lê (community.sqlite).
// Corre o MESMO JS que o publicar.sh manda para o container (extraído do arquivo), contra um banco WAL do sqlite-store real:
// backup com o app vivo → o app escreve mais → restauro (tira -wal/-shm, copia, integrity_check) → o app lê o estado do backup.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, rename, copyFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSqliteStore } from '../../preview/server/sqlite-store.mjs';

// CRLF só existe na cópia de trabalho do Windows (core.autocrlf); no repo e no CI é LF.
const script = (await readFile(new URL('../../deploy/opy/publicar.sh', import.meta.url), 'utf8')).replace(/\r\n/g, '\n');
const js = script.match(/SQLITE_JS="\$\(cat <<'JS'\n([\s\S]*?)\nJS\n\)"/)?.[1];
const node = (...args) => spawnSync(process.execPath, ['--no-warnings', '-', ...args], { input: js, encoding: 'utf8' });
const posts = async dir => { const s = createSqliteStore(dir, () => ({ version: 2 })); const { data } = await s.readState(); const ids = data.posts.map(p => p.id); s.close(); return ids; };
// O mesmo passo do restauro do publicar.sh: o trio atual sai (como .depois-<stamp>) e a cópia entra.
async function restore(dir, backup, stamp) {
  for (const x of ['community.sqlite', 'community.sqlite-wal', 'community.sqlite-shm']) if (existsSync(join(dir, x))) await rename(join(dir, x), join(dir, `${x}.depois-${stamp}`));
  await copyFile(backup, join(dir, 'community.sqlite'));
}

test('o publicar.sh traz o JS de backup/check', () => {
  assert.ok(js, 'bloco SQLITE_JS encontrado em deploy/opy/publicar.sh');
  assert.match(js, /VACUUM INTO/);
  assert.match(js, /PRAGMA integrity_check/);
});

test('rollback: backup com o app vivo → o app escreve → restauro → integrity_check=ok e o app lê o estado do backup', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-u037-data-')), deploys = await mkdtemp(join(tmpdir(), 'opy-u037-deploys-'));
  try {
    await writeFile(join(dir, 'community.json'), JSON.stringify({ version: 2, posts: [{ id: 'p-antigo' }], accounts: [] }), 'utf8');
    const app = createSqliteStore(dir, () => ({ version: 2 }));
    await app.readState();
    // Sem flush(): o flush faz wal_checkpoint(PASSIVE) e esvaziaria o WAL. Em produção havia 5,9 MB de -wal (UTAC 041.1):
    // o último post vive só no WAL, e uma cópia simples do .sqlite perdê-lo-ia (mutante MA1).
    await app.transact(s => { s.posts.unshift({ id: 'p-antes-do-deploy' }); });
    assert.ok(existsSync(join(dir, 'community.sqlite-wal')), 'app vivo com WAL aberto');
    const bak = join(deploys, 'community.sqlite');
    const b = node('backup', join(dir, 'community.sqlite'), bak);
    assert.equal(b.status, 0, b.stderr + b.stdout);
    assert.match(b.stdout, /integrity_check=ok/);
    // Depois do backup, o app novo escreve (é isto que o rollback desfaz).
    await app.transact(s => { s.posts.unshift({ id: 'p-do-deploy-falho' }); });
    await app.flush();
    app.close();
    assert.deepEqual(await posts(dir), ['p-do-deploy-falho', 'p-antes-do-deploy', 'p-antigo']);
    await restore(dir, bak, 'T1');
    const c = node('check', join(dir, 'community.sqlite'));
    assert.equal(c.status, 0, c.stderr + c.stdout);
    assert.match(c.stdout, /integrity_check=ok/);
    assert.deepEqual(await posts(dir), ['p-antes-do-deploy', 'p-antigo'], 'o app lê o estado do ponto de volta');
    assert.ok(existsSync(join(dir, 'community.sqlite.depois-T1')), 'o banco de antes do restauro fica guardado, não apagado');
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {}); await rm(deploys, { recursive: true, force: true }).catch(() => {});
  }
});

test('sem tirar o -wal velho o restauro mente (por isso o publicar.sh tira -wal/-shm)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-u037-wal-'));
  try {
    await writeFile(join(dir, 'community.json'), JSON.stringify({ version: 2, posts: [], accounts: [] }), 'utf8');
    const app = createSqliteStore(dir, () => ({ version: 2 }));
    await app.readState();
    await app.transact(s => { s.posts.unshift({ id: 'p1' }); }); await app.flush();
    const bak = join(dir, 'bak.sqlite');
    assert.equal(node('backup', join(dir, 'community.sqlite'), bak).status, 0);
    await app.transact(s => { s.posts.unshift({ id: 'p-depois' }); }); await app.flush();
    // cópia «a quente» do -wal/-shm atuais, como ficariam em /data se o restauro só trocasse o .sqlite
    const wal = await readFile(join(dir, 'community.sqlite-wal')), shm = await readFile(join(dir, 'community.sqlite-shm'));
    app.close();
    await copyFile(bak, join(dir, 'community.sqlite'));
    await writeFile(join(dir, 'community.sqlite-wal'), wal); await writeFile(join(dir, 'community.sqlite-shm'), shm);
    // Medido (UTAC 037 SEG1): os quadros do WAL do banco original caem sobre a cópia reorganizada pelo VACUUM
    // → integrity_check acusa «wrong # of entries in index idx_list_order»; sem índice, o WAL é reaplicado inteiro.
    const c = node('check', join(dir, 'community.sqlite'));
    assert.ok(c.status !== 0 || (await posts(dir)).includes('p-depois'), 'com o -wal velho o resultado não é o ponto de volta');
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
});

test('check recusa um banco corrompido; backup sem community.sqlite (engine json) não cria nada; modo inválido falha', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-u037-bad-'));
  try {
    const bad = join(dir, 'ruim.sqlite');
    await writeFile(bad, Buffer.concat([Buffer.from('SQLite format 3\0'), Buffer.alloc(8192, 0x5a)]));
    const c = node('check', bad);
    assert.notEqual(c.status, 0);
    assert.doesNotMatch(c.stdout, /integrity_check=ok/);
    const none = node('backup', join(dir, 'nao-existe.sqlite'), join(dir, 'out.sqlite'));
    assert.equal(none.status, 0);
    assert.match(none.stdout, /nada a copiar/);
    assert.equal(existsSync(join(dir, 'out.sqlite')), false);
    assert.equal(node('apagar', bad).status, 64);
    // SEG4 (A2): abrir um caminho inexistente criava um banco vazio e respondia integrity_check=ok.
    const ausente = join(dir, 'restaurado-que-nao-chegou.sqlite');
    const m = node('check', ausente);
    assert.equal(m.status, 2, m.stdout + m.stderr);
    assert.doesNotMatch(m.stdout, /integrity_check=ok/);
    assert.equal(existsSync(ausente), false, 'o check não cria o arquivo');
    const vazio = join(dir, 'vazio.sqlite');
    await writeFile(vazio, '');
    assert.equal(node('check', vazio).status, 2, 'arquivo de 0 bytes não passa');
  } finally { await rm(dir, { recursive: true, force: true }).catch(() => {}); }
});

// SEG4 (A1/A2/A3): o JS só corre se o docker receber o stdin (-i). Sem ele o node sai 0 sem fazer nada, por isso o shell
// decide pela existência do banco em /data e exige «integrity_check=ok» na saída. Estas linhas são o que impede o fail-open.
test('publicar.sh: guardas do shell — -i, grep do integrity_check=ok, sha256 e exit 3', () => {
  assert.match(script, /\nif docker exec casa-opy-opy-1 test -f \/data\/community\.sqlite; then\n  docker exec -i casa-opy-opy-1 node --no-warnings - backup \/data\/community\.sqlite \\\$T \| grep ': integrity_check=ok\\\$'\n  docker exec casa-opy-opy-1 test -s \\\$T\n/,
    'backup obrigatório quando há community.sqlite, com -i e integrity_check=ok exigido na saída');
  assert.match(script, /\n  \[ \\"\\\$H\\" = \\"\\\$\(sha256sum \\\$D\/community\.sqlite \| cut -d' ' -f1\)\\" \]\n/, 'sha256 da cópia conferido');
  assert.doesNotMatch(script, /if docker exec casa-opy-opy-1 test -f \\\$T; then/, 'a existência do \$T não pode decidir se há backup');
  const restoreBlock = script.slice(script.indexOf('Voltando para'));
  assert.match(restoreBlock, /\n  docker run --rm -i --user node --entrypoint node -v casa-opy_opy-data:\/data casa-opy:antes-\$\{STAMP\} --no-warnings - check \/data\/community\.sqlite \| grep -q ': integrity_check=ok\\\$' \\\n    \|\| \{ echo 'integrity_check do community\.sqlite restaurado FALHOU[^\n]*' >&2; exit 3; \}\n/,
    'check do restauro com -i, integrity_check=ok exigido e exit 3 (o opy fica parado)');
});

test('publicar.sh: cópia obrigatória antes do envio; restauro tira -wal/-shm antes de copiar e confere a integridade', () => {
  const backupAt = script.indexOf('backup /data/community.sqlite'), rsyncAt = script.indexOf('rsync -az');
  assert.ok(backupAt > 0 && backupAt < rsyncAt, 'backup do sqlite antes do envio');
  assert.match(script, /A cópia do community\.sqlite falhou; nada foi publicado\." >&2; exit 1/);
  assert.match(script, /sha256sum \\\$T/);
  const restoreBlock = script.slice(script.indexOf('Voltando para'));
  const mvAt = restoreBlock.indexOf('community.sqlite-wal community.sqlite-shm; do if [ -f /data/\\$x ]; then mv');
  const cpAt = restoreBlock.indexOf('cp /b/community.sqlite /data/community.sqlite');
  const checkAt = restoreBlock.indexOf('- check /data/community.sqlite');
  const upAt = restoreBlock.indexOf('up -d --no-build --force-recreate opy turn');
  assert.ok(mvAt > 0 && mvAt < cpAt && cpAt < checkAt && checkAt < upAt, 'ordem: tirar -wal/-shm → copiar → integrity_check → subir');
  assert.match(restoreBlock, /cp \/b\/community\.json \/data\/community\.json/, 'o restauro antigo do JSON continua');
});

test('bash -n deploy/opy/publicar.sh (sintaxe)', { skip: spawnSync('bash', ['--version']).status !== 0 && 'bash ausente' }, () => {
  const r = spawnSync('bash', ['-n', 'deploy/opy/publicar.sh'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
});
