// UTAC 042.6.1 (validador R5, opcional) — «apagados em 90 dias» também quando um leitor (ex.: rum-analise.mjs) tem uma transação
// de leitura aberta no instante da purga: o wal_checkpoint(TRUNCATE) devolve busy=1 e as páginas antigas (com as linhas purgadas)
// ficam no rum.sqlite até outro checkpoint. A purga da hora seguinte tem de o repetir, mesmo sem linhas para apagar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { linhaRum, purgeRum, rumDb, fecharRumDb } from '../../preview/server/rum.mjs';

test('leitor aberto no instante da purga: a purga seguinte (sem linhas a apagar) tira os bytes do rum.sqlite e do -wal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-r5l-'));
  fecharRumDb();
  let leitor = null;
  try {
    const H = 3600_000, D = 24 * H, now = Date.UTC(2026, 11, 20, 15), velho = now - 93 * D;
    const ins = l => { const c = Object.keys(l); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => l[k])); };
    const marca = linhaRum({ consentimento: 'rum-v1', rota: 'guardiao' }, 'x', velho).dia;
    for (let i = 0; i < 60; i++) ins(linhaRum({ consentimento: 'rum-v1', rota: 'guardiao', metricas: { lcp: 1 } }, 'x', velho + i * 1000));
    ins(linhaRum({ consentimento: 'rum-v1', rota: 'home' }, 'x', now));
    rumDb(dir).prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
    const bytes = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : Buffer.alloc(0);
    leitor = new DatabaseSync(join(dir, 'rum.sqlite'), { readOnly: true });
    leitor.exec('BEGIN'); leitor.prepare('SELECT COUNT(*) n FROM rum_events').get();
    assert.equal(purgeRum(dir, now), 60, 'a purga corre (o leitor não a bloqueia)');
    assert.ok(bytes('rum.sqlite').includes(marca), 'controlo positivo: com o leitor aberto o checkpoint não consegue copiar as páginas zeradas');
    leitor.exec('COMMIT'); leitor.close(); leitor = null;
    assert.equal(purgeRum(dir, now + H), 0, 'hora seguinte: nada para apagar');
    assert.equal(bytes('rum.sqlite').includes(marca), false, 'bytes das linhas purgadas no rum.sqlite');
    assert.equal(bytes('rum.sqlite-wal').includes(marca), false, 'bytes das linhas purgadas no -wal');
  } finally { leitor?.close(); fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});
