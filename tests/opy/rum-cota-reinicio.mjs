// UTAC 042.6.1 (validador R2) — o teto global (RUM_MAX_POR_HORA) conta as linhas da hora no banco: reiniciar o app (deploy,
// queda) na mesma hora não abre outra cota inteira. Medido: 2000 linhas + reinício + 5 envios = 2005 linhas na mesma hora.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { handleRum, fecharRumDb, rumDb } from '../../preview/server/rum.mjs';
const corpo = JSON.stringify({ consentimento: 'rum-v1', rota: 'home', metricas: { lcp: 1 } });
const req = ip => Object.assign(Readable.from([Buffer.from(corpo)]), { method: 'POST', headers: { host: 'h', origin: 'http://h', 'x-forwarded-for': ip }, socket: {} });
const envia = async (dir, ip, now) => { const r = { s: 0, writeHead(s) { this.s = s; }, end() {} }; await handleRum(req(ip), r, { dataDir: dir, now, maxPorHora: 3 }); return r.s; };
test('reinício na mesma hora não zera o teto global', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'rum-cota-')), now = Math.floor(Date.now() / 3600_000) * 3600_000 + 60_000;
  try {
    for (let i = 0; i < 3; i++) assert.equal(await envia(dir, '10.9.0.' + i, now), 204);
    fecharRumDb(); // = o processo reinicia
    assert.equal(await envia(dir, '10.9.1.1', now + 1000), 429, 'a 4.ª linha da hora continua recusada depois do reinício');
    assert.equal(rumDb(dir).prepare('SELECT COUNT(*) n FROM rum_events').get().n, 3);
    assert.equal(await envia(dir, '10.9.1.2', now + 3600_000), 204, 'a hora seguinte abre de novo');
  } finally { fecharRumDb(); rmSync(dir, { recursive: true, force: true }); }
});
