// UTAC 042.6.1 (validador R1) — mata os mutantes do RUM que a suíte do autor deixava vivos: retenção fixada em 90 dias e igual
// ao texto da /privacidade/ e do aviso; purga agendada de hora em hora no servidor; «primeiraDoDia» só com true; fronteira da purga.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { linhaRum, purgeRum, rumDb, fecharRumDb, RUM_RETENCAO_DIAS } from '../../preview/server/rum.mjs';

const ler = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const bom = { consentimento: 'rum-v1', rota: 'home', primeiraDoDia: true, metricas: { lcp: 1000 } };

test('retenção: 90 dias no código, na /privacidade/ e no aviso', () => {
  assert.equal(RUM_RETENCAO_DIAS, 90);
  const legal = ler('preview/legal.php').match(/<li id="desempenho">[\s\S]*?<\/li>/)?.[0] || '';
  assert.match(legal, /apagados em 90 dias/);
  assert.match(ler('preview/rum.js'), /Apagamos em 90 dias/);
});

test('o servidor agenda a purga de hora em hora (e uma logo após o arranque)', () => {
  const src = ler('scripts/opy-preview-server.mjs');
  assert.match(src, /setInterval\(purgeMedicao, 3600_000\)/);
  assert.match(src, /setTimeout\(purgeMedicao, \d+_?\d*\)/);
  assert.match(src, /const purgeMedicao = \(\) => \{ try \{ purgeRum\(localDataDir\(\)\)/);
});

test('«primeiraDoDia» só conta com true (string, 1 ou objeto não inflam o DAU)', () => {
  for (const v of ['sim', 1, {}, 'true']) assert.equal(linhaRum({ ...bom, primeiraDoDia: v }, UA).primeira_do_dia, 0, String(v));
  assert.equal(linhaRum(bom, UA).primeira_do_dia, 1);
});

test('fronteira da purga: 90 dias + 1 h sai, 90 dias − 1 h fica', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-val-'));
  try {
    const now = Date.UTC(2026, 11, 20, 15), H = 3600_000, D = 24 * H;
    const ins = l => { const c = Object.keys(l); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => l[k])); };
    ins(linhaRum(bom, UA, now - 90 * D - H)); ins(linhaRum(bom, UA, now - 90 * D + H));
    assert.equal(purgeRum(dir, now), 1);
    assert.equal(rumDb(dir).prepare('SELECT COUNT(*) n FROM rum_events').get().n, 1);
  } finally { fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});

test('corpo chunked (sem Content-Length) acima de 2 KiB: 413 e nada gravado', async () => {
  const { startServer } = await import('./helpers-server.mjs');
  const { request } = await import('node:http');
  const srv = await startServer();
  try {
    const u = new URL(srv.base + '/api/rum');
    const status = await new Promise((ok, ko) => {
      const r = request({ host: u.hostname, port: u.port, path: u.pathname, method: 'POST', headers: { origin: srv.base, 'content-type': 'text/plain', 'transfer-encoding': 'chunked' } }, res => { res.resume(); ok(res.statusCode); });
      r.on('error', e => (e.code === 'ECONNRESET' || e.code === 'EPIPE') ? ok('reset') : ko(e));
      r.write(JSON.stringify({ ...bom, lixo: 'x'.repeat(1500) })); r.write('x'.repeat(1500)); r.end();
    });
    assert.equal(status, 413);
    const { existsSync } = await import('node:fs');
    assert.equal(existsSync(join(srv.dir, 'rum.sqlite')), false);
  } finally { await srv.stop(); }
});
