import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { normalizeVariantWidth, getDisplayImageVariant, getShareJpegVariant, purgeImageVariants } from '../../preview/server/image-variants.mjs';

test('normalizeVariantWidth: ajusta larguras nos degraus seguros', () => {
  assert.equal(normalizeVariantWidth(''), 0);
  assert.equal(normalizeVariantWidth('abc'), 0);
  assert.equal(normalizeVariantWidth('36'), 128);
  assert.equal(normalizeVariantWidth('128'), 128);
  assert.equal(normalizeVariantWidth('400'), 480);
  assert.equal(normalizeVariantWidth('960'), 960);
  assert.equal(normalizeVariantWidth('4000'), 1280);
});

// UTAC 037: o runner ubuntu do CI não tem ffmpeg (ambiente). Sem ffmpeg o teste salta, declarado; com ffmpeg corre igual.
const semFfmpeg = spawnSync('ffmpeg', ['-version']).status !== 0;
test('image-variants com FFmpeg real: gera miniatura WebP 128px, JPEG para compartilhamento e limpa cache', { skip: semFfmpeg && 'ffmpeg ausente neste ambiente' }, async () => {
  const dir = await mkdtemp(join(tmpdir(), 'opy-imgvar-'));
  try {
    const id = randomUUID();
    const srcPng = join(dir, `media-${id}.bin`);
    // Gera imagem PNG 1600x1200 com ruído/gradiente real via FFmpeg
    const gen = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=1600x1200:rate=1',
      '-frames:v', '1', '-f', 'image2', '-vcodec', 'png', srcPng
    ]);
    assert.equal(gen.status, 0, 'ffmpeg gerou PNG de teste');
    const origInfo = await stat(srcPng);
    assert.ok(origInfo.size > 100_000, 'PNG original > 100 KB');

    // 1. Avatar WebP 128px (redução drástica para exibição)
    const av = await getDisplayImageVariant({
      dataDir: dir, id, sourceFile: srcPng, sourceType: 'image/png',
      sourceSize: origInfo.size, requestedWidth: '128', acceptHeader: 'image/webp,image/png,*/*'
    });
    assert.ok(av, 'miniatura WebP gerada');
    assert.equal(av.type, 'image/webp');
    assert.ok(av.info.size < origInfo.size * 0.2, `esperado <20% do original, obtido ${av.info.size}/${origInfo.size}`);

    // 2. Segunda chamada bate no cache em disco instantaneamente
    const avHit = await getDisplayImageVariant({
      dataDir: dir, id, sourceFile: srcPng, sourceType: 'image/png',
      sourceSize: origInfo.size, requestedWidth: '128', acceptHeader: 'image/webp'
    });
    assert.equal(avHit.file, av.file);

    // 3. Compartilhamento WhatsApp/Telegram sempre devolve JPEG otimizado
    const share = await getShareJpegVariant({
      dataDir: dir, id, sourceFile: srcPng, sourceType: 'image/png', sourceSize: origInfo.size
    });
    assert.ok(share, 'variante JPEG de compartilhamento gerada');
    assert.equal(share.type, 'image/jpeg');
    assert.ok(share.info.size < origInfo.size, 'JPEG compartilhamento menor que PNG original');

    // 4. GIF animado não é alterado
    const gifSkip = await getDisplayImageVariant({
      dataDir: dir, id, sourceFile: srcPng, sourceType: 'image/gif',
      sourceSize: origInfo.size, requestedWidth: '480', acceptHeader: 'image/webp'
    });
    assert.equal(gifSkip, null);

    // 5. Limpeza ao apagar mídia remove variantes
    await purgeImageVariants(dir, id);
    await assert.rejects(() => stat(av.file));
    await assert.rejects(() => stat(share.file));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
