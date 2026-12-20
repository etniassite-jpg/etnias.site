// UTAC 042.6.1 (validador R3) — fixa o que os testes deixavam vivo: o backup não pode excluir MAIS nada além do rum.sqlite*
// (um --exclude a mais que tirasse o community.sqlite passava), e o 429 do teto global diz Retry-After de 1 h.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handleRum, fecharRumDb } from '../../preview/server/rum.mjs';

const script = readFileSync(new URL('../../deploy/opy/backup/opy-backup.sh', import.meta.url), 'utf8');
const linhas = script.split(/\r?\n/).filter((l) => /\btar c/.test(l) && !/^\s*#/.test(l));
test('opy-backup.sh: um só tar do volume, e as opções entre o arquivo e -C são só --exclude=\'rum.sqlite*\'', () => {
  assert.equal(linhas.length, 1, 'um só comando tar de criação: ' + linhas.join(' | '));
  const m = linhas[0].match(/alpine tar czf "\/o\/opy-\$DAY\.tgz" (.*) -C \/d \. \|\| fail "tar"$/);
  assert.ok(m, 'linha do tar não reconhecida: ' + linhas[0]);
  assert.deepEqual(m[1].trim().split(/\s+/), ["--exclude='rum.sqlite*'"]);
});
test('com TODAS as opções da linha, o tar tira só rum.sqlite* e mantém community/payments/shipping/mídia (sintético)', () => {
  const m = linhas[0]?.match(/alpine tar czf "\/o\/opy-\$DAY\.tgz" (.*) -C \/d \. \|\| fail "tar"$/);
  assert.ok(m);
  const opcoes = m[1].trim().split(/\s+/).map((t) => t.replace(/'([^']*)'/g, '$1'));
  const base = mkdtempSync(join(tmpdir(), 'rum-backup-r3-'));
  try {
    const d = join(base, 'd');
    mkdirSync(join(d, 'video-jobs'), { recursive: true });
    const fica = ['community.sqlite', 'community.sqlite-wal', 'community.sqlite-shm', 'payments.sqlite', 'payments.sqlite-wal', 'shipping.sqlite', 'session-secret',
      'media-00000000-0000-4000-8000-000000000001.bin', 'media-00000000-0000-4000-8000-000000000001.type', 'video-jobs/_metrics.json', 'forum.sqlite'];
    for (const f of [...fica, 'rum.sqlite', 'rum.sqlite-wal', 'rum.sqlite-shm']) writeFileSync(join(d, f), 'x');
    const c = spawnSync('tar', ['czf', 'o.tgz', ...opcoes, '-C', 'd', '.'], { encoding: 'utf8', cwd: base });
    assert.equal(c.status, 0, c.stderr);
    const t = spawnSync('tar', ['tzf', 'o.tgz'], { encoding: 'utf8', cwd: base });
    assert.equal(t.status, 0, t.stderr);
    const nomes = t.stdout.split(/\r?\n/).filter(Boolean).map((n) => n.replace(/^\.\//, '').replace(/\/$/, ''));
    assert.deepEqual(nomes.filter((n) => /(^|\/)rum\.sqlite/.test(n)), []);
    for (const f of fica) assert.ok(nomes.includes(f), 'faltou no backup: ' + f);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
});
test('teto global: o 429 diz Retry-After 3600 (o do limite por IP é 600)', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rum-r3-')), now = Math.floor(Date.now() / 3600_000) * 3600_000 + 1000;
  const corpo = JSON.stringify({ consentimento: 'rum-v1', rota: 'home', metricas: { lcp: 1 } });
  const envia = async (ip) => { const r = { s: 0, h: {}, writeHead(s, h) { this.s = s; this.h = h || {}; }, end() {} };
    await handleRum(Object.assign(Readable.from([Buffer.from(corpo)]), { method: 'POST', headers: { host: 'h', origin: 'http://h', 'x-forwarded-for': ip }, socket: {} }), r, { dataDir: dir, now, maxPorHora: 1 }); return r; };
  fecharRumDb();
  try {
    assert.equal((await envia('10.31.0.1')).s, 204);
    const r = await envia('10.31.0.2');
    assert.equal(r.s, 429);
    assert.equal(r.h['Retry-After'], '3600');
  } finally { fecharRumDb(); rmSync(dir, { recursive: true, force: true }); }
});
