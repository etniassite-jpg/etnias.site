// UTAC 042.6 — RUM com consentimento: POST /api/rum (consentimento, origem, tamanho, limite, PII), retenção e análise.
// Dados sintéticos (R18-10). Cada caso HTTP sobe um servidor fresco (regra do validador: sem dependência de ordem).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { startServer } from './helpers-server.mjs';
import { linhaRum, purgeRum, rumDb, fecharRumDb, resumoUA, RUM_RETENCAO_DIAS } from '../../preview/server/rum.mjs';
import { analisar } from '../../preview/server/rum-analise.mjs';

const UA = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const bom = { consentimento: 'rum-v1', rota: 'messages', primeiraDoDia: true, metricas: { lcp: 1234.5, fcp: 800, inp: 72, cls: 0.05, ttfb: 300, nav: 950 }, midia: { pedidos: 4, cache: 3 } };
// Sem rum.sqlite = nada gravado (o banco só nasce no 1.º envio com consentimento); nunca criar o ficheiro ao ler.
const linhas = dir => { if (!existsSync(join(dir, 'rum.sqlite'))) return []; const db = new DatabaseSync(join(dir, 'rum.sqlite'), { readOnly: true }); try { return db.prepare('SELECT * FROM rum_events').all(); } finally { db.close(); } };
async function enviar(srv, body, { origin = srv.base, ip = '203.0.113.9', raw } = {}) {
  const headers = { 'content-type': 'text/plain;charset=UTF-8', 'user-agent': UA, 'x-forwarded-for': ip, ...(origin ? { origin } : {}) };
  const r = await fetch(srv.base + '/api/rum', { method: 'POST', headers, body: raw ?? JSON.stringify(body) });
  return r.status;
}
async function comServidor(fn) { const srv = await startServer(); try { await fn(srv); } finally { await srv.stop(); } }

test('com consentimento: 204 e uma linha só com os campos previstos (sem IP, sem UA cru, sem campos extra)', () => comServidor(async srv => {
  assert.equal(await enviar(srv, { ...bom, email: 'pessoa@example.invalid', userId: 'id:123', url: '/api/media?id=segredo' }), 204);
  const [l, ...resto] = linhas(srv.dir);
  assert.equal(resto.length, 0);
  assert.deepEqual(Object.keys(l).sort(), ['cls', 'consentimento', 'dia', 'fcp', 'hora', 'id', 'inp', 'lcp', 'midia_cache', 'midia_pedidos', 'movel', 'nav', 'navegador', 'primeira_do_dia', 'rota', 'so', 'ttfb'].sort());
  // UTAC 042.6.1: família do navegador e métrica de navegação coexistem (o 042.6 tinha as duas na mesma chave «nav»).
  assert.equal(l.rota, 'messages'); assert.equal(l.nav, 950); assert.equal(l.navegador, 'chrome'); assert.equal(l.so, 'android'); assert.equal(l.movel, 1); assert.equal(l.midia_cache, 3);
  const tudo = JSON.stringify(l);
  for (const pii of ['203.0.113', 'example.invalid', 'id:123', 'segredo', 'Pixel 8', 'Mozilla']) assert.ok(!tudo.includes(pii), 'vazou ' + pii);
  assert.equal(l.hora % 3600_000, 0, 'hora arredondada à hora cheia');
  // Nem nos bytes do banco (páginas e WAL) aparece o IP, o e-mail ou o UA cru.
  const bytes = Buffer.concat(await Promise.all(['rum.sqlite', 'rum.sqlite-wal'].map(f => readFile(join(srv.dir, f)).catch(() => Buffer.alloc(0))))).toString('latin1');
  assert.ok(bytes.length > 0, 'leu o banco');
  for (const pii of ['203.0.113', 'example.invalid', 'id:123', 'segredo', 'Mozilla']) assert.ok(!bytes.includes(pii), 'vazou nos bytes ' + pii);
}));

test('sem consentimento (ou versão errada): 400 e nada gravado', () => comServidor(async srv => {
  const { consentimento, ...sem } = bom;
  assert.equal(await enviar(srv, sem), 400);
  assert.equal(await enviar(srv, { ...bom, consentimento: 'rum-v0' }), 400);
  assert.equal(await enviar(srv, null, { raw: 'não é json' }), 400);
  assert.equal(linhas(srv.dir).length, 0);
}));

test('outra origem ou sem Origin: 403; GET: 405', () => comServidor(async srv => {
  assert.equal(await enviar(srv, bom, { origin: 'https://atacante.example' }), 403);
  assert.equal(await enviar(srv, bom, { origin: '' }), 403);
  assert.equal((await fetch(srv.base + '/api/rum')).status, 405);
  assert.equal(linhas(srv.dir).length, 0);
}));

test('corpo acima de 2 KiB: 413', () => comServidor(async srv => {
  assert.equal(await enviar(srv, { ...bom, lixo: 'x'.repeat(3000) }), 413);
}));

test('limite por IP: o 31.º envio em 10 min dá 429; outro IP continua a passar', () => comServidor(async srv => {
  for (let i = 0; i < 30; i++) assert.equal(await enviar(srv, bom, { ip: '198.51.100.7' }), 204);
  assert.equal(await enviar(srv, bom, { ip: '198.51.100.7' }), 429);
  assert.equal(await enviar(srv, bom, { ip: '198.51.100.8' }), 204);
}));

test('validação: métricas fora do intervalo viram null; rota desconhecida vira «outra»; UA resumido', () => {
  const l = linhaRum({ ...bom, rota: '/perfil/fulano', metricas: { lcp: -1, fcp: 'abc', inp: 1e9, cls: 0.1, ttfb: NaN, nav: 200000 }, midia: { pedidos: 2.5, cache: -1 } }, UA, Date.UTC(2026, 11, 20, 2));
  assert.equal(l.rota, 'outra'); assert.equal(l.lcp, null); assert.equal(l.fcp, null); assert.equal(l.inp, null); assert.equal(l.cls, 0.1); assert.equal(l.ttfb, null); assert.equal(l.nav, null);
  assert.equal(l.midia_pedidos, null); assert.equal(l.midia_cache, null);
  assert.equal(l.dia, '2026-12-19', 'dia em Brasília (UTC-3)');
  assert.equal(linhaRum({ ...bom, consentimento: true }, UA), null);
  assert.deepEqual(resumoUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1'), { navegador: 'safari', so: 'ios', movel: 1 });
});

test(`retenção: a purga apaga só o que passou de ${RUM_RETENCAO_DIAS} dias; a análise agrega DAU, percentis e hit rate`, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-'));
  try {
    const now = Date.UTC(2026, 11, 20, 15);
    const ins = (l) => { const c = Object.keys(l); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => l[k])); };
    ins(linhaRum(bom, UA, now - (RUM_RETENCAO_DIAS + 1) * 864e5)); // velho
    ins(linhaRum(bom, UA, now - (RUM_RETENCAO_DIAS - 1) * 864e5)); // dentro do prazo
    ins(linhaRum({ ...bom, primeiraDoDia: false, metricas: { lcp: 3000 } }, UA, now));
    assert.equal(purgeRum(dir, now), 1);
    assert.equal(purgeRum(dir, now), 0, 'purga idempotente');
    const vazio = await mkdtemp(join(tmpdir(), 'opy-rum-vazio-'));
    try { assert.equal(purgeRum(vazio, now), 0); assert.ok(!existsSync(join(vazio, 'rum.sqlite')), 'a purga não cria o banco'); } finally { await rm(vazio, { recursive: true, force: true }); }
    fecharRumDb();
    const a = analisar(join(dir, 'rum.sqlite'), 2, now);
    assert.equal(a.eventos, 1); assert.equal(a.porRota.messages.lcp.p50, 3000); assert.deepEqual(a.dau, {});
    assert.equal(analisar(join(dir, 'rum.sqlite'), 120, now).dau['2026-09-22'], 1);
    assert.equal(a.midia.hitRate, 0.75);
    assert.deepEqual(a.navegadores, { chrome: 1 });
  } finally { fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});
