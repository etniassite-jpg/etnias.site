import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, writeFile, rm, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ffmpegAvailable,
  probeVideoFile,
  validateVideoProbe,
  chooseTargetProfile,
  transcodeVideoFile
} from '../../preview/server/video-pipeline.mjs';
import { processVideoJob, readVideoJob, readVideoMetrics } from '../../preview/server/video-worker.mjs';
import { detectRealMediaKind } from '../../preview/server/uploads.mjs';
import { momentosConfigOf, momentosAdminAction } from '../../preview/server/momentos-admin.mjs';
import { startServer } from './helpers-server.mjs';

function makeTestVideo(outPath, { width = 1920, height = 1080, fps = 30, duration = 2, codec = 'libx264', extra = [], audio = true, format = 'mp4' } = {}) {
  const args = [
    '-nostdin', '-y',
    '-f', 'lavfi', '-i', `testsrc2=size=${width}x${height}:rate=${fps}:duration=${duration}`,
    ...(audio ? ['-f', 'lavfi', '-i', `sine=frequency=440:duration=${duration}`] : []),
    '-c:v', codec,
    ...extra,
    ...(audio ? ['-c:a', 'aac', '-b:a', '128k'] : ['-an']),
    '-pix_fmt', 'yuv420p',
    '-f', format,
    outPath
  ];
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg synth failed (${codec} ${width}x${height}): ${String(r.stderr || '').slice(-300)}`);
  return outPath;
}

test('regras de qualidade adaptativa: 8K/4K -> 1080p, 1080p/720p/480p/360p sem upscale e 120->60 FPS', () => {
  const p8k = chooseTargetProfile({ displayWidth: 7680, displayHeight: 4320, shortSide: 4320, fps: 30, duration: 30 });
  assert.equal(p8k.tier, '1080p');
  assert.equal(p8k.targetShort, 1080);
  assert.equal(p8k.downscale, true);

  const p4kPortrait = chooseTargetProfile({ displayWidth: 2160, displayHeight: 3840, shortSide: 2160, fps: 120, duration: 20 });
  assert.equal(p4kPortrait.tier, '1080p');
  assert.equal(p4kPortrait.targetShort, 1080);
  assert.equal(p4kPortrait.downscale, true);
  assert.equal(p4kPortrait.capFps, 60, '120 FPS reduzido para 60 FPS');

  const p1080 = chooseTargetProfile({ displayWidth: 1920, displayHeight: 1080, shortSide: 1080, fps: 60, duration: 15 });
  assert.equal(p1080.tier, '1080p');
  assert.equal(p1080.downscale, false);
  assert.equal(p1080.capFps, 0);

  const p720 = chooseTargetProfile({ displayWidth: 1280, displayHeight: 720, shortSide: 720, fps: 30, duration: 15 });
  assert.equal(p720.tier, '720p');
  assert.equal(p720.targetShort, 720);
  assert.equal(p720.downscale, false);

  const p480 = chooseTargetProfile({ displayWidth: 854, displayHeight: 480, shortSide: 480, fps: 30, duration: 15 });
  assert.equal(p480.tier, '480p');
  assert.equal(p480.targetShort, 480);
  assert.equal(p480.downscale, false);

  const p360 = chooseTargetProfile({ displayWidth: 640, displayHeight: 360, shortSide: 360, fps: 24, duration: 15 });
  assert.equal(p360.tier, '360p');
  assert.equal(p360.targetShort, 360);
  assert.equal(p360.downscale, false);

  // Limites configuráveis no painel admin (2 GB / 4 min / 1080p / 30 MB imagem / 2 simultâneos)
  const defCfg = momentosConfigOf({});
  assert.equal(defCfg.maxSizeMb, 2048);
  assert.equal(defCfg.maxSeconds, 240);
  assert.equal(defCfg.maxResolution, '1080p');
  assert.equal(defCfg.maxImageSizeMb, 30);
  assert.equal(defCfg.maxUploadsPerUser, 2);
  assert.equal(defCfg.maxInputFps, 120);
  assert.equal(defCfg.maxOutputFps, 60);

  const st = {};
  momentosAdminAction(st, { id: 'a1', name: 'Admin', role: 'admin' }, { action: 'admin_momentos_config', maxSizeMb: 1024, maxSeconds: 900, maxResolution: '720p', maxImageSizeMb: 20 });
  assert.equal(momentosConfigOf(st).maxSizeMb, 1024);
  assert.equal(momentosConfigOf(st).maxResolution, '720p');
});

test('FFmpeg real: 4K HEVC/H.265 (Samsung/iPhone) -> 1080p H.264/AAC com redução real de tamanho; 720p/480p/360p sem upscale; 120 FPS -> 60 FPS', async t => {
  if (!ffmpegAvailable()) return t.skip('FFmpeg indisponível');
  const dir = await mkdtemp(join(tmpdir(), 'opy-vid-real-'));
  try {
    // 1) 4K HEVC (H.265) 3840x2160 em alta taxa de bits -> 1080p MP4 H.264/AAC otimizado
    const in4k = makeTestVideo(join(dir, 's24-4k-hevc.mov'), {
      width: 3840, height: 2160, fps: 30, duration: 2, codec: 'libx265',
      extra: ['-preset', 'ultrafast', '-x265-params', 'crf=16:log-level=error'],
      format: 'mov'
    });
    const out4k = join(dir, 's24-4k-out.mp4');
    const res4k = await transcodeVideoFile(in4k, out4k, { config: { maxResolution: '1080p', maxOutputFps: 60 } });
    assert.equal(res4k.input.codec, 'hevc');
    assert.equal(res4k.input.displayWidth, 3840);
    assert.equal(res4k.input.displayHeight, 2160);
    assert.equal(res4k.output.codec, 'h264');
    assert.equal(res4k.output.audioCodec, 'aac');
    assert.equal(res4k.output.displayWidth, 1920);
    assert.equal(res4k.output.displayHeight, 1080);
    assert.ok(res4k.output.size < res4k.input.size, `4K HEVC (${res4k.input.size}) deve reduzir de tamanho (${res4k.output.size})`);

    // 2) 4K vertical (portrait 2160x3840, 120 FPS) -> 1080x1920 60 FPS
    const inPort = makeTestVideo(join(dir, 'portrait-4k-120fps.mp4'), {
      width: 2160, height: 3840, fps: 120, duration: 1, codec: 'libx264',
      extra: ['-preset', 'ultrafast', '-crf', '18']
    });
    const outPort = join(dir, 'portrait-out.mp4');
    const resPort = await transcodeVideoFile(inPort, outPort, { config: { maxResolution: '1080p', maxOutputFps: 60 } });
    assert.equal(resPort.output.displayWidth, 1080);
    assert.equal(resPort.output.displayHeight, 1920);
    assert.ok(resPort.output.fps <= 60.5, `FPS saída (${resPort.output.fps}) <= 60`);

    // 2b) Simulação exata de câmera em pé do Galaxy S24 Ultra / iPhone: sensor 3840x2160 + Display Matrix -90°
    const inRotatedRaw = makeTestVideo(join(dir, 'phone-sensor-4k.mp4'), {
      width: 3840, height: 2160, fps: 30, duration: 1, codec: 'libx264',
      extra: ['-preset', 'ultrafast', '-crf', '20'], audio: false
    });
    const inRotated = join(dir, 'phone-portrait-rot90.mp4');
    const rotRes = spawnSync('ffmpeg', ['-nostdin', '-y', '-display_rotation', '90', '-i', inRotatedRaw, '-c', 'copy', inRotated], { stdio: 'ignore' });
    assert.equal(rotRes.status, 0, 'cria vídeo com Display Matrix de câmera em pé');
    const probeRot = await probeVideoFile(inRotated);
    assert.equal(probeRot.orientation, 'portrait', 'ffprobe reconhece câmera em pé via Display Matrix');
    assert.equal(probeRot.displayWidth, 2160);
    assert.equal(probeRot.displayHeight, 3840);
    const outRotated = join(dir, 'phone-portrait-out.mp4');
    const resRot = await transcodeVideoFile(inRotated, outRotated, { config: { maxResolution: '1080p', maxOutputFps: 60 } });
    assert.equal(resRot.output.orientation, 'portrait');
    assert.equal(resRot.output.displayWidth, 1080);
    assert.equal(resRot.output.displayHeight, 1920);
    assert.equal(resRot.output.rotation, 0, 'rotação aplicada fisicamente sem risco de dupla rotação no navegador');

    // 3) 8K (7680x4320) -> 1920x1080 (1080p)
    const in8k = makeTestVideo(join(dir, 's24-8k.mp4'), {
      width: 7680, height: 4320, fps: 24, duration: 1, codec: 'libx264',
      extra: ['-preset', 'ultrafast', '-crf', '22'], audio: false
    });
    const out8k = join(dir, 's24-8k-out.mp4');
    const res8k = await transcodeVideoFile(in8k, out8k, { config: { maxResolution: '1080p', maxOutputFps: 60 } });
    assert.equal(res8k.input.displayWidth, 7680);
    assert.equal(res8k.output.displayWidth, 1920);
    assert.equal(res8k.output.displayHeight, 1080);
    assert.ok(res8k.output.size < res8k.input.size, `8K (${res8k.input.size}) deve reduzir de tamanho (${res8k.output.size})`);

    // 4) 720p, 480p e 360p: nunca faz upscale
    for (const [w, h, tier] of [[1280, 720, '720p'], [854, 480, '480p'], [640, 360, '360p']]) {
      const inp = makeTestVideo(join(dir, `in-${tier}.mp4`), { width: w, height: h, fps: 30, duration: 1, codec: 'libx264', extra: ['-preset', 'ultrafast', '-crf', '18'] });
      const out = join(dir, `out-${tier}.mp4`);
      const r = await transcodeVideoFile(inp, out, { config: { maxResolution: '1080p' } });
      assert.equal(r.profile.tier, tier);
      assert.equal(r.output.displayWidth, w);
      assert.equal(r.output.displayHeight, h);
    }

    // 5) Validação aceita vídeo de até 4 min (240 s) e recusa > 4 min ou > 2 GB
    assert.equal(validateVideoProbe({ codec: 'h264', size: 500 * 1048576, duration: 240, fps: 60 }), true);
    assert.throws(() => validateVideoProbe({ codec: 'h264', size: 1000, duration: 250, fps: 30 }), e => e.status === 400);
    assert.throws(() => validateVideoProbe({ codec: 'h264', size: 2200 * 1048576, duration: 60, fps: 30 }), e => e.status === 413);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('E2E upload fragmentado com retomada, cancelamento, bloqueio de corrompido, worker assíncrono, feed, chat e Range 206', async t => {
  if (!ffmpegAvailable()) return t.skip('FFmpeg indisponível');
  const dir = await mkdtemp(join(tmpdir(), 'opy-vid-e2e-'));
  const srv = await startServer({ env: { OPY_VIDEO_INLINE_WORKER: '1' } });
  try {
    const regA = await srv.api({ action: 'register', name: 'Arua Video', username: 'aruavideo', googleKey: 'arua-vid@example.com', password: 'Password123!', acceptTerms: true });
    const regB = await srv.api({ action: 'register', name: 'Yara Video', username: 'yaravideo', googleKey: 'yara-vid@example.com', password: 'Password123!', acceptTerms: true });
    assert.equal(regA.status, 200);
    assert.equal(regB.status, 200);
    const cA = regA.cookie, cB = regB.cookie, bId = regB.data.me.id;
    await srv.api({ action: 'follow', authorKey: `id:${bId}`, following: true }, { cookie: cA });
    await srv.api({ action: 'follow', authorKey: `id:${regA.data.me.id}`, following: true }, { cookie: cB });

    // Gera vídeo 4K real de ~800 KB para testar múltiplos chunks de 256 KB
    const srcPath = makeTestVideo(join(dir, 'galaxy-4k.mp4'), {
      width: 3840, height: 2160, fps: 30, duration: 2, codec: 'libx264',
      extra: ['-preset', 'ultrafast', '-crf', '18']
    });
    const bytes = await readFile(srcPath);
    const chunkSize = 256 * 1024;
    const totalChunks = Math.ceil(bytes.length / chunkSize);
    assert.ok(totalChunks >= 2, `vídeo dividido em ${totalChunks} partes`);

    // 1) Inicia upload fragmentado
    const fp = 'galaxy4k_resume_test_001';
    const init1 = await fetch(srv.base + '/api/uploads/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA },
      body: JSON.stringify({ name: 'galaxy-4k.mp4', type: 'video/mp4', size: bytes.length, kind: 'video', chunkSize, fingerprint: fp })
    });
    assert.equal(init1.status, 201);
    const s1 = await init1.json();
    assert.equal(s1.resumed, false);
    assert.equal(s1.totalChunks, totalChunks);

    // Envia apenas o chunk 0 e simula queda de conexão
    const chunk0 = bytes.subarray(0, Math.min(bytes.length, chunkSize));
    const sha0 = createHash('sha256').update(chunk0).digest('hex');
    const put0 = await fetch(`${srv.base}/api/uploads/${s1.uploadId}/chunk?index=0`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream', 'x-chunk-sha256': sha0, origin: srv.base, cookie: cA },
      body: chunk0
    });
    assert.equal(put0.status, 200);

    // 2) Retomada automática com o mesmo fingerprint -> devolve mesmo uploadId com chunk [0] já concluído!
    const initResume = await fetch(srv.base + '/api/uploads/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA },
      body: JSON.stringify({ name: 'galaxy-4k.mp4', type: 'video/mp4', size: bytes.length, kind: 'video', chunkSize, fingerprint: fp })
    });
    assert.equal(initResume.status, 200);
    const sResumed = await initResume.json();
    assert.equal(sResumed.resumed, true);
    assert.equal(sResumed.uploadId, s1.uploadId);
    assert.deepEqual(sResumed.uploadedChunks, [0]);

    // Controle de acesso: usuário B não pode consultar status do upload de A (403)
    const crossStatus = await fetch(`${srv.base}/api/uploads/${s1.uploadId}/status`, { headers: { cookie: cB } });
    assert.equal(crossStatus.status, 403);

    // Envia partes restantes
    for (let i = 1; i < totalChunks; i++) {
      const part = bytes.subarray(i * chunkSize, Math.min(bytes.length, (i + 1) * chunkSize));
      const pRes = await fetch(`${srv.base}/api/uploads/${s1.uploadId}/chunk?index=${i}`, {
        method: 'PUT',
        headers: { 'content-type': 'application/octet-stream', origin: srv.base, cookie: cA },
        body: part
      });
      assert.equal(pRes.status, 200);
    }

    // 3) Finaliza upload -> valida magic bytes + ffprobe -> 202 queued
    const compRes = await fetch(`${srv.base}/api/uploads/${s1.uploadId}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA },
      body: '{}'
    });
    assert.equal(compRes.status, 202);
    const comp = await compRes.json();
    assert.ok(comp.mediaId);
    assert.equal(comp.probe.width, 3840);
    assert.equal(comp.probe.height, 2160);

    // Aguarda worker concluir compressão 4K -> 1080p
    let finalStatus = null;
    for (let i = 0; i < 60; i++) {
      const stRes = await fetch(`${srv.base}/api/uploads/${comp.mediaId}/status`, { headers: { cookie: cA } });
      const stJson = await stRes.json();
      if (stJson.status === 'ready' || stJson.status === 'failed') { finalStatus = stJson; break; }
      await new Promise(r => setTimeout(r, 250));
    }
    assert.equal(finalStatus?.status, 'ready', `falha no worker: ${finalStatus?.error}`);
    assert.equal(finalStatus.result.outputResolution, '1920x1080');
    assert.equal(finalStatus.result.outputCodec, 'h264');
    assert.ok(finalStatus.result.processedBytes < finalStatus.result.originalBytes, 'arquivo otimizado é menor que o 4K original');

    // 4) Publica no Feed e envia no Chat usando uploadedMediaId + testa reprodução Range 206
    const pub = await srv.api({ action: 'publish', text: 'Vídeo 4K otimizado para 1080p', audience: 'public', uploadedMediaId: comp.mediaId }, { cookie: cA });
    assert.equal(pub.status, 200);

    const dm = await srv.api({ action: 'dm', toKey: `id:${bId}`, text: 'Vídeo no chat', uploadedMediaId: comp.mediaId }, { cookie: cA });
    assert.equal(dm.status, 200);

    const rangeRes = await fetch(`${srv.base}/api/media?id=${comp.mediaId}`, {
      headers: { cookie: cB, range: 'bytes=0-1023' }
    });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.headers.get('content-type'), 'video/mp4');
    const chunkBuf = Buffer.from(await rangeRes.arrayBuffer());
    assert.equal(chunkBuf.length, 1024);
    assert.equal(chunkBuf.subarray(4, 8).toString('ascii'), 'ftyp');

    // 5) Arquivo corrompido/falso disfarçado de .mp4 é rejeitado na validação real (400)
    const fakeBuf = Buffer.from('not a real video file at all - fake payload 1234567890'.repeat(10));
    const initBad = await fetch(srv.base + '/api/uploads/init', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA },
      body: JSON.stringify({ name: 'malicioso.mp4', type: 'video/mp4', size: fakeBuf.length, kind: 'video', chunkSize })
    });
    const sBad = await initBad.json();
    await fetch(`${srv.base}/api/uploads/${sBad.uploadId}/chunk?index=0`, {
      method: 'PUT',
      headers: { 'content-type': 'application/octet-stream', origin: srv.base, cookie: cA },
      body: fakeBuf
    });
    const compBad = await fetch(`${srv.base}/api/uploads/${sBad.uploadId}/complete`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA },
      body: '{}'
    });
    assert.equal(compBad.status, 400);

    // 6) Cancelamento (DELETE) + limite de 2 uploads simultâneos por usuário (429 no 3º)
    const u1 = await (await fetch(srv.base + '/api/uploads/init', { method: 'POST', headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA }, body: JSON.stringify({ name: 'a.mp4', type: 'video/mp4', size: 1024, kind: 'video' }) })).json();
    const u2 = await (await fetch(srv.base + '/api/uploads/init', { method: 'POST', headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA }, body: JSON.stringify({ name: 'b.mp4', type: 'video/mp4', size: 1024, kind: 'video' }) })).json();
    const u3 = await fetch(srv.base + '/api/uploads/init', { method: 'POST', headers: { 'content-type': 'application/json', origin: srv.base, cookie: cA }, body: JSON.stringify({ name: 'c.mp4', type: 'video/mp4', size: 1024, kind: 'video' }) });
    assert.equal(u3.status, 429, 'limite de 2 uploads simultâneos por usuário');
    const del1 = await fetch(`${srv.base}/api/uploads/${u1.uploadId}`, { method: 'DELETE', headers: { origin: srv.base, cookie: cA } });
    assert.equal(del1.status, 200);
    const del2 = await fetch(`${srv.base}/api/uploads/${u2.uploadId}`, { method: 'DELETE', headers: { origin: srv.base, cookie: cA } });
    assert.equal(del2.status, 200);
  } finally {
    await srv.stop();
    await rm(dir, { recursive: true, force: true });
  }
});

test('Momentos: WebM de câmera (MediaRecorder), QuickTime MOV externo, HDR 10-bit, fingerprint com ponto e limite obrigatório de 4 min', async t => {
  if (!ffmpegAvailable()) return t.skip('FFmpeg indisponível');
  const dir = await mkdtemp(join(tmpdir(), 'opy-momentos-fix-'));
  try {
    // 1) Magic bytes de QuickTime .mov sem ftyp inicial (átomos wide/moov/mdat de apps externos) + rejeição de HTML/script
    const wideMov = Buffer.alloc(32);
    wideMov.write('wide', 4, 'ascii');
    assert.deepEqual(detectRealMediaKind(wideMov), { kind: 'video', mime: 'video/quicktime' });
    const moovMov = Buffer.alloc(32);
    moovMov.write('moov', 4, 'ascii');
    assert.deepEqual(detectRealMediaKind(moovMov), { kind: 'video', mime: 'video/quicktime' });
    assert.equal(detectRealMediaKind(Buffer.from('<html><script>alert(1)</script></html>')), null);

    // 2) Limite obrigatório de 4 min (240 s) para Momentos mesmo quando limite global for maior (ex.: 1800 s)
    assert.equal(validateVideoProbe({ codec: 'h264', size: 1024, duration: 240, fps: 30 }, { context: 'momentos', maxSeconds: 1800 }), true);
    assert.throws(
      () => validateVideoProbe({ codec: 'h264', size: 1024, duration: 245, fps: 30 }, { context: 'momentos', maxSeconds: 1800 }),
      e => e.status === 400
    );

    // 3) Simulação de gravação WebM (MediaRecorder Chrome/Android) com VP8/Opus e conversão para MP4 H.264/AAC
    const webmPath = join(dir, 'camera-rec.webm');
    const rWebm = spawnSync('ffmpeg', [
      '-nostdin', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=720x1280:rate=30:duration=2',
      '-f', 'lavfi', '-i', 'sine=frequency=440:duration=2',
      '-c:v', 'libvpx', '-b:v', '1M', '-c:a', 'libopus', '-b:a', '96k',
      '-f', 'webm', webmPath
    ], { encoding: 'utf8' });
    if (rWebm.status === 0) {
      const pWebm = await probeVideoFile(webmPath);
      assert.ok(pWebm.fps >= 1 && pWebm.fps <= 120, `WebM FPS realista (${pWebm.fps}) sem rejeição por timebase 1000/1`);
      assert.equal(validateVideoProbe(pWebm, { context: 'momentos', maxSeconds: 240 }), true);
      const outWebm = join(dir, 'camera-rec-out.mp4');
      const resWebm = await transcodeVideoFile(webmPath, outWebm, { probe: pWebm, config: { maxResolution: '1080p', maxOutputFps: 60, maxSeconds: 240 } });
      assert.equal(resWebm.output.codec, 'h264');
      assert.equal(resWebm.output.audioCodec, 'aac');
      assert.equal(resWebm.output.orientation, 'portrait');
      assert.equal(resWebm.output.displayWidth, 720);
      assert.equal(resWebm.output.displayHeight, 1280);
      assert.ok(resWebm.output.fps <= 60.5);
    }

    // 4) HDR 10-bit (Samsung Galaxy S24 Ultra / iPhone HDR) -> 1080p 8-bit yuv420p universal
    const hdrPath = join(dir, 's24-hdr10.mp4');
    const rHdr = spawnSync('ffmpeg', [
      '-nostdin', '-y',
      '-f', 'lavfi', '-i', 'testsrc2=size=3840x2160:rate=30:duration=1',
      '-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le',
      '-x265-params', 'crf=22:log-level=error',
      '-an', hdrPath
    ], { encoding: 'utf8' });
    if (rHdr.status === 0) {
      const outHdr = join(dir, 's24-hdr10-out.mp4');
      const resHdr = await transcodeVideoFile(hdrPath, outHdr, { config: { maxResolution: '1080p', maxOutputFps: 60, maxSeconds: 240 } });
      assert.equal(resHdr.output.codec, 'h264');
      assert.equal(resHdr.output.pixFmt, 'yuv420p');
      assert.equal(resHdr.output.displayWidth, 1920);
      assert.equal(resHdr.output.displayHeight, 1080);
    }

    // 5) Retomada de upload com fingerprint contendo ponto (ex.: VID_20261202.mp4_1024_0)
    const srv = await startServer({ env: { OPY_VIDEO_INLINE_WORKER: '1' } });
    try {
      const reg = await srv.api({ action: 'register', name: 'Momentos Test', username: 'momentostest', googleKey: 'mom@example.com', password: 'Password123!', acceptTerms: true });
      const cookie = reg.cookie;
      const dottedFp = 'VID_20261202.mp4_2048_1700000000';
      const r1 = await (await fetch(srv.base + '/api/uploads/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: srv.base, cookie },
        body: JSON.stringify({ name: 'VID_20261202.mp4', type: '', size: 2048, kind: 'video', context: 'momentos', fingerprint: dottedFp })
      })).json();
      assert.equal(r1.resumed, false);
      assert.equal(r1.maxDurationSec, 240);
      const r2 = await (await fetch(srv.base + '/api/uploads/init', {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: srv.base, cookie },
        body: JSON.stringify({ name: 'VID_20261202.mp4', type: '', size: 2048, kind: 'video', context: 'momentos', fingerprint: dottedFp })
      })).json();
      assert.equal(r2.resumed, true, 'retomada deve funcionar com fingerprint contendo ponto e MIME vazio');
      assert.equal(r2.uploadId, r1.uploadId);
      await fetch(`${srv.base}/api/uploads/${r1.uploadId}`, { method: 'DELETE', headers: { origin: srv.base, cookie } });
    } finally {
      await srv.stop();
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
