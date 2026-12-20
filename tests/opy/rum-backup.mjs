// UTAC 042.6.1 (decisão LGPD do operador) — o backup diário não leva o rum.sqlite (nem -wal/-shm) para o Blob da Vercel:
// a /privacidade/#desempenho promete «só no servidor do Etnias, sem serviços de terceiros, apagados em 90 dias».
// Corre o MESMO padrão do opy-backup.sh com o tar do sistema (GNU no CI, bsdtar no Windows); o da VPS é o busybox do alpine,
// conferido pela fonte (exclude_file casa depois de cada «/»), não por este teste.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const script = readFileSync(new URL('../../deploy/opy/backup/opy-backup.sh', import.meta.url), 'utf8');
const linha = script.split(/\r?\n/).find((l) => / alpine tar czf /.test(l)) || '';

test('opy-backup.sh: o tar do volume exclui rum.sqlite* antes de -C /d .', () => {
  const m = linha.match(/alpine tar czf "\/o\/opy-\$DAY\.tgz" (.*) -C \/d \. \|\| fail "tar"$/);
  assert.ok(m, 'linha do tar não reconhecida: ' + linha);
  assert.ok(m[1].split(/\s+/).includes("--exclude='rum.sqlite*'"), 'falta --exclude=\'rum.sqlite*\' antes de -C /d .');
});

test('o padrão do backup tira rum.sqlite, -wal e -shm e mantém o resto (dados sintéticos)', () => {
  const pat = (linha.match(/--exclude='([^']+)'/) || [])[1];
  assert.equal(pat, 'rum.sqlite*');
  const base = mkdtempSync(join(tmpdir(), 'rum-backup-'));
  try {
    const d = join(base, 'd');
    mkdirSync(join(d, 'media'), { recursive: true });
    for (const f of ['rum.sqlite', 'rum.sqlite-wal', 'rum.sqlite-shm', 'community.sqlite', 'community.sqlite-wal', 'payments.sqlite', 'media/a.jpg']) writeFileSync(join(d, f), 'x');
    // caminhos relativos (cwd): o GNU tar lê «C:\…» como host remoto
    const c = spawnSync('tar', ['czf', 'o.tgz', `--exclude=${pat}`, '-C', 'd', '.'], { encoding: 'utf8', cwd: base });
    assert.equal(c.status, 0, c.stderr);
    const t = spawnSync('tar', ['tzf', 'o.tgz'], { encoding: 'utf8', cwd: base });
    assert.equal(t.status, 0, t.stderr);
    const nomes = t.stdout.split(/\r?\n/).filter(Boolean).map((n) => n.replace(/^\.\//, '').replace(/\/$/, ''));
    assert.deepEqual(nomes.filter((n) => /rum\.sqlite/.test(n)), []);
    for (const f of ['community.sqlite', 'community.sqlite-wal', 'payments.sqlite', 'media/a.jpg']) assert.ok(nomes.includes(f), 'faltou ' + f);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
