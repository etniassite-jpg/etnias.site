// UTAC 042.6.1 (validador R1) — o /api/rum é público e sem sessão: o limite por endereço não pode ser contornado rodando
// endereços IPv6 do mesmo /64, e há um teto global de linhas por hora (rodar IPs reais não enche o disco da VPS).
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { handleRum, rumDb, fecharRumDb } from '../../preview/server/rum.mjs';
import { _reset } from '../../preview/server/throttle.mjs';

const UA = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36';
const bom = { consentimento: 'rum-v1', rota: 'home', primeiraDoDia: false, metricas: { lcp: 1000 } };
const pedido = ip => Object.assign(Readable.from([Buffer.from(JSON.stringify(bom))]), { method: 'POST', socket: {},
  headers: { host: 'etnias.example', origin: 'https://etnias.example', 'x-forwarded-for': ip, 'user-agent': UA } });
async function envio(dir, ip, opcoes = {}) {
  const res = { status: 0, writeHead(s) { this.status = s; }, end() {} };
  await handleRum(pedido(ip), res, { dataDir: dir, now: Date.UTC(2026, 11, 20, 15, 30), ...opcoes });
  return res.status;
}
async function comDir(fn) {
  _reset(); const dir = await mkdtemp(join(tmpdir(), 'opy-rum-cota-'));
  try { await fn(dir); } finally { fecharRumDb(); _reset(); await rm(dir, { recursive: true, force: true }); }
}

test('IPv6: 40 endereços do mesmo /64 contam como um só no limite (o 31.º dá 429)', () => comDir(async dir => {
  const st = [];
  for (let i = 1; i <= 31; i++) st.push(await envio(dir, `2001:db8:1:1::${i.toString(16)}`));
  assert.deepEqual(st.slice(0, 30).filter(s => s !== 204), []);
  assert.equal(st[30], 429);
  assert.equal(await envio(dir, '2001:db8:1:2::1'), 204, 'outro /64 passa');
  assert.equal(await envio(dir, '2001:0db8:0001:0001:0000:0000:0000:00ff'), 429, 'a forma longa cai no mesmo /64');
}));

test('teto global por hora: passado o teto, 429 e nenhuma linha a mais, mesmo de IPs diferentes', () => comDir(async dir => {
  const st = [];
  for (let i = 1; i <= 4; i++) st.push(await envio(dir, `198.51.100.${i}`, { maxPorHora: 3 }));
  assert.deepEqual(st, [204, 204, 204, 429]);
  assert.equal(rumDb(dir).prepare('SELECT COUNT(*) n FROM rum_events').get().n, 3);
}));
