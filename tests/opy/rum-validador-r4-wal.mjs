// UTAC 042.6.1 (validador R4, opcional) — «apagados em 90 dias» também no -wal: a purga de hora em hora reescreve no WAL a
// página das linhas mais velhas (apaga as da hora, mantém as seguintes); na hora seguinte essas são apagadas, mas a cópia
// anterior da página continua no rum.sqlite-wal até o WAL dar a volta (o checkpoint automático é PASSIVE e não o trunca).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { linhaRum, purgeRum, rumDb, fecharRumDb } from '../../preview/server/rum.mjs';

test('purga de hora em hora: nenhum byte das linhas purgadas fica no rum.sqlite nem no -wal', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-rum-r4w-'));
  fecharRumDb();
  try {
    const H = 3600_000, D = 24 * H, now = Date.UTC(2026, 11, 20, 15);
    const meiaNoiteBr = Math.floor((now - 91 * D - 3 * H) / D) * D + 3 * H, HA = meiaNoiteBr - 2 * H, HB = meiaNoiteBr + 2 * H;
    const l = t => linhaRum({ consentimento: 'rum-v1', rota: 'guardiao', metricas: { lcp: 1 } }, 'x', t);
    const ins = r => { const c = Object.keys(r); rumDb(dir).prepare(`INSERT INTO rum_events (${c}) VALUES (${c.map(() => '?')})`).run(...c.map(k => r[k])); };
    for (let i = 0; i < 5; i++) { ins(l(HA + i * 60_000)); ins(l(HB + i * 60_000)); }
    rumDb(dir).prepare('PRAGMA wal_checkpoint(PASSIVE)').get();
    ins(l(now - 2 * H));
    const marcaB = l(HB).dia, bytes = f => existsSync(join(dir, f)) ? readFileSync(join(dir, f)) : Buffer.alloc(0);
    assert.notEqual(l(HA).dia, marcaB);
    assert.equal(purgeRum(dir, HA + 90 * D + H + 1), 5, 'hora h: sai A, fica B');
    assert.ok(bytes('rum.sqlite-wal').includes(marcaB) || bytes('rum.sqlite').includes(marcaB), 'controlo positivo: B ainda está nos ficheiros');
    assert.equal(purgeRum(dir, HB + 90 * D + H + 1), 5, 'hora h+1: sai B');
    rumDb(dir).prepare('PRAGMA wal_checkpoint(PASSIVE)').get(); // o que o checkpoint automático faria
    assert.equal(bytes('rum.sqlite').includes(marcaB), false, 'B no rum.sqlite');
    assert.equal(bytes('rum.sqlite-wal').includes(marcaB), false, 'B no rum.sqlite-wal');
  } finally { fecharRumDb(); await rm(dir, { recursive: true, force: true }); }
});
