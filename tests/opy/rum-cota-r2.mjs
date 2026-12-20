// UTAC 042.6.1 (validador R2) — fixa o que os testes do patch 02 deixavam vivo: a cota reabre na hora seguinte, o teto é o
// decidido pelo operador (2000/h), ::ffff:IPv4 conta como o IPv4 e a forma curta (::) dá a mesma chave /64 que a longa.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handleRum, fecharRumDb, chaveIp, RUM_MAX_POR_HORA } from '../../preview/server/rum.mjs';
const corpo = JSON.stringify({ consentimento: 'rum-v1', rota: 'home', metricas: { lcp: 1 } });
const req = ip => Object.assign(Readable.from([Buffer.from(corpo)]), { method: 'POST', headers: { host: 'h', origin: 'http://h', 'x-forwarded-for': ip }, socket: {} });
const envia = async (dir, ip, now) => { const r = { s: 0, writeHead(s) { this.s = s; }, end() {} }; await handleRum(req(ip), r, { dataDir: dir, now, maxPorHora: 2 }); return r.s; };
test('teto global: decisão do operador (2000/h) e a cota reabre na hora seguinte', async () => {
  assert.equal(RUM_MAX_POR_HORA, 2000);
  const dir = mkdtempSync(join(tmpdir(), 'rum-cota-r2-')), h = Math.floor(Date.now() / 3600_000) * 3600_000;
  fecharRumDb();
  try {
    assert.deepEqual([await envia(dir, '10.8.0.1', h + 1), await envia(dir, '10.8.0.2', h + 2), await envia(dir, '10.8.0.3', h + 3)], [204, 204, 429]);
    assert.equal(await envia(dir, '10.8.0.4', h + 3600_000 + 1), 204, 'hora nova, cota nova');
  } finally { fecharRumDb(); rmSync(dir, { recursive: true, force: true }); }
});
test('chaveIp: forma curta = forma longa no /64 e ::ffff:IPv4 = IPv4', () => {
  assert.equal(chaveIp('2001:db8::5'), chaveIp('2001:db8:0:0:1:2:3:4'));
  assert.equal(chaveIp('2001:DB8:0000:0000::9'), '2001:db8:0:0::/64');
  assert.equal(chaveIp('::ffff:203.0.113.7'), '203.0.113.7');
  assert.notEqual(chaveIp('2001:db8:0:1::5'), chaveIp('2001:db8::5'));
});
