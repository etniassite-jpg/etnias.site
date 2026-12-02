// Worker separado de processamento e compressão de vídeos (reutiliza a imagem casa-opy:local).
// Consome a fila em disco (/data/video-jobs/), executa FFmpeg fora do processo principal,
// faz retry automático, remove originais pesados/temporários após sucesso e registra métricas.
import { mkdir, readdir, readFile, open, rename, unlink, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { loadavg, totalmem, freemem, cpus } from 'node:os';
import { transcodeVideoFile, probeVideoFile, ffmpegAvailable } from './video-pipeline.mjs';

const MAX_RETRIES = Math.max(1, Number(process.env.OPY_VIDEO_MAX_RETRIES) || 3);

function logJson(level, event, fields = {}) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, component: 'video-worker', event, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
}

async function atomicWriteJson(dir, filePath, obj) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  try {
    const fh = await open(tmp, 'w', 0o600);
    try {
      await fh.writeFile(JSON.stringify(obj), 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    await rename(tmp, filePath);
  } finally {
    await unlink(tmp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

export function videoPaths(dataDir) {
  return {
    jobsDir: join(dataDir, 'video-jobs'),
    uploadsDir: join(dataDir, 'uploads'),
    stagingDir: join(dataDir, 'uploads', 'staging'),
    metricsPath: join(dataDir, 'video-jobs', '_metrics.json')
  };
}

export async function readVideoJob(dataDir, mediaId) {
  if (!/^[a-f0-9-]{36}$/.test(mediaId || '')) return null;
  const { jobsDir } = videoPaths(dataDir);
  try {
    return JSON.parse(await readFile(join(jobsDir, `${mediaId}.json`), 'utf8'));
  } catch { return null; }
}

export async function writeVideoJob(dataDir, job) {
  const { jobsDir } = videoPaths(dataDir);
  await atomicWriteJson(jobsDir, join(jobsDir, `${job.mediaId}.json`), job);
  return job;
}

export async function readVideoMetrics(dataDir) {
  const { jobsDir, metricsPath } = videoPaths(dataDir);
  let stats = { done: 0, failed: 0, savedBytes: 0, originalBytes: 0, processedBytes: 0, workerSeenAt: 0 };
  try { stats = { ...stats, ...JSON.parse(await readFile(metricsPath, 'utf8')) }; } catch {}
  let queued = 0, processing = 0;
  try {
    const files = await readdir(jobsDir);
    for (const f of files) {
      if (!f.endsWith('.json') || f.startsWith('_')) continue;
      try {
        const j = JSON.parse(await readFile(join(jobsDir, f), 'utf8'));
        if (j.status === 'queued') queued++;
        else if (j.status === 'processing') processing++;
      } catch {}
    }
  } catch {}
  return {
    ...stats,
    queued,
    processing,
    available: ffmpegAvailable(),
    workerOnline: stats.workerSeenAt > 0 && (Date.now() - stats.workerSeenAt < 60_000),
    system: {
      cpuCount: cpus().length,
      load1m: Number((loadavg()[0] || 0).toFixed(2)),
      memTotalMb: Math.round(totalmem() / 1048576),
      memUsedPct: Math.round(((totalmem() - freemem()) / totalmem()) * 100)
    }
  };
}

async function updateMetrics(dataDir, patchFn) {
  const { jobsDir, metricsPath } = videoPaths(dataDir);
  let current = { done: 0, failed: 0, savedBytes: 0, originalBytes: 0, processedBytes: 0, workerSeenAt: Date.now() };
  try { current = { ...current, ...JSON.parse(await readFile(metricsPath, 'utf8')) }; } catch {}
  patchFn(current);
  current.workerSeenAt = Date.now();
  await atomicWriteJson(jobsDir, metricsPath, current);
}

export async function cleanupAbandonedUploads(dataDir, maxAgeHours = 24) {
  const { uploadsDir } = videoPaths(dataDir);
  const cutoff = Date.now() - Math.max(1, maxAgeHours) * 3600_000;
  let removed = 0;
  try {
    const entries = await readdir(uploadsDir);
    for (const name of entries) {
      if (name === 'staging') continue;
      const full = join(uploadsDir, name);
      try {
        const info = await stat(full);
        if (info.mtimeMs < cutoff) {
          await rm(full, { recursive: true, force: true });
          removed++;
        }
      } catch {}
    }
  } catch {}
  return removed;
}

export async function processVideoJob(dataDir, mediaId) {
  const job = await readVideoJob(dataDir, mediaId);
  if (!job || (job.status !== 'queued' && job.status !== 'retry')) return { skipped: true };

  const { stagingDir } = videoPaths(dataDir);
  const inputPath = job.inputPath || join(stagingDir, `${mediaId}.src`);
  const tmpOutPath = join(stagingDir, `${mediaId}.out.mp4`);
  const finalBinPath = join(dataDir, `media-${mediaId}.bin`);
  const finalTypePath = join(dataDir, `media-${mediaId}.type`);

  job.status = 'processing';
  job.attempts = (job.attempts || 0) + 1;
  job.startedAt = Date.now();
  job.progress = 1;
  job.updatedAt = Date.now();
  await writeVideoJob(dataDir, job);

  logJson('info', 'job_started', { mediaId, attempt: job.attempts, size: job.originalBytes || 0 });

  let lastProgressSave = 0;
  try {
    const probe = job.probe || await probeVideoFile(inputPath);
    const result = await transcodeVideoFile(inputPath, tmpOutPath, {
      probe,
      config: job.config || { maxResolution: '1080p', maxOutputFps: 60 },
      onProgress: pct => {
        const now = Date.now();
        if (now - lastProgressSave < 1000 && pct < 99) return;
        lastProgressSave = now;
        job.progress = pct;
        job.updatedAt = now;
        writeVideoJob(dataDir, job).catch(() => {});
      }
    });

    // Promoção atômica do arquivo otimizado para o storage oficial (nunca expõe vídeo parcialmente processado).
    await rename(tmpOutPath, finalBinPath);
    const typeTmp = `${finalTypePath}.${randomUUID()}.tmp`;
    const fh = await open(typeTmp, 'w', 0o600);
    try { await fh.writeFile('video/mp4', 'utf8'); await fh.sync(); } finally { await fh.close(); }
    await rename(typeTmp, finalTypePath);

    // Exclui o arquivo original pesado e temporários após conclusão bem-sucedida (Seções 4, 9 e 11).
    await unlink(inputPath).catch(() => {});
    if (job.uploadDir) await rm(job.uploadDir, { recursive: true, force: true }).catch(() => {});

    job.status = 'ready';
    job.progress = 100;
    job.finishedAt = Date.now();
    job.updatedAt = job.finishedAt;
    job.error = '';
    job.result = {
      originalBytes: result.input.size,
      processedBytes: result.output.size,
      savedBytes: result.savedBytes,
      reductionPct: result.reductionPct,
      sourceResolution: `${result.input.displayWidth}x${result.input.displayHeight}`,
      outputResolution: `${result.output.displayWidth}x${result.output.displayHeight}`,
      width: result.output.displayWidth,
      height: result.output.displayHeight,
      orientation: result.output.orientation,
      tier: result.profile.tier,
      sourceCodec: result.input.codec,
      outputCodec: result.output.codec,
      sourceFps: result.input.fps,
      outputFps: result.output.fps,
      duration: Number((result.output.duration || result.input.duration || 0).toFixed(2))
    };
    await writeVideoJob(dataDir, job);

    await updateMetrics(dataDir, m => {
      m.done += 1;
      m.savedBytes += result.savedBytes;
      m.originalBytes += result.input.size;
      m.processedBytes += result.output.size;
    });

    logJson('info', 'job_ready', {
      mediaId,
      tier: result.profile.tier,
      source: `${result.input.displayWidth}x${result.input.displayHeight} (${result.input.codec})`,
      output: `${result.output.displayWidth}x${result.output.displayHeight} (${result.output.codec})`,
      reductionPct: result.reductionPct
    });
    return { ok: true, job };
  } catch (err) {
    await unlink(tmpOutPath).catch(() => {});
    const message = String(err?.message || 'Falha no processamento do vídeo.').slice(0, 260);
    const nonRetryable = err?.status === 400 || err?.status === 413;
    if (!nonRetryable && job.attempts < MAX_RETRIES) {
      job.status = 'retry';
      job.nextAttemptAt = Date.now() + 3000 * job.attempts;
      job.error = message;
      job.updatedAt = Date.now();
      await writeVideoJob(dataDir, job);
      logJson('warn', 'job_retry', { mediaId, attempt: job.attempts, error: message });
      return { ok: false, retry: true, error: message };
    }
    job.status = 'failed';
    job.error = message;
    job.finishedAt = Date.now();
    job.updatedAt = job.finishedAt;
    await writeVideoJob(dataDir, job);
    await unlink(inputPath).catch(() => {});
    if (job.uploadDir) await rm(job.uploadDir, { recursive: true, force: true }).catch(() => {});
    await updateMetrics(dataDir, m => { m.failed += 1; });
    logJson('error', 'job_failed', { mediaId, attempts: job.attempts, error: message });
    return { ok: false, failed: true, error: message };
  }
}

export async function recoverStuckVideoJobs(dataDir, staleMs = 10 * 60_000) {
  const { jobsDir } = videoPaths(dataDir);
  let recovered = 0;
  try {
    const files = await readdir(jobsDir);
    const now = Date.now();
    for (const f of files) {
      if (!f.endsWith('.json') || f.startsWith('_')) continue;
      try {
        const j = JSON.parse(await readFile(join(jobsDir, f), 'utf8'));
        if (j.status === 'processing' && now - (j.updatedAt || j.startedAt || 0) > staleMs) {
          j.status = 'queued';
          j.updatedAt = now;
          await writeVideoJob(dataDir, j);
          recovered++;
        }
      } catch {}
    }
  } catch {}
  return recovered;
}

export async function runVideoWorkerLoop({ dataDir = process.env.OPY_LOCAL_DATA_DIR || '/data', signal = null } = {}) {
  const { jobsDir, stagingDir } = videoPaths(dataDir);
  await mkdir(jobsDir, { recursive: true, mode: 0o700 });
  await mkdir(stagingDir, { recursive: true, mode: 0o700 });

  const recovered = await recoverStuckVideoJobs(dataDir, 30_000);
  logJson('info', 'worker_started', { dataDir, recovered, ffmpeg: ffmpegAvailable() });

  let running = true;
  if (signal) signal.addEventListener('abort', () => { running = false; }, { once: true });

  let lastHeartbeat = 0;
  let lastCleanup = 0;

  while (running) {
    try {
      const now = Date.now();
      if (now - lastHeartbeat > 15_000) {
        lastHeartbeat = now;
        await updateMetrics(dataDir, () => {}).catch(() => {});
      }
      if (now - lastCleanup > 1800_000) {
        lastCleanup = now;
        const n = await cleanupAbandonedUploads(dataDir, 24).catch(() => 0);
        if (n) logJson('info', 'abandoned_uploads_cleaned', { count: n });
      }

      const files = await readdir(jobsDir).catch(() => []);
      const candidates = [];
      for (const f of files) {
        if (!f.endsWith('.json') || f.startsWith('_')) continue;
        try {
          const j = JSON.parse(await readFile(join(jobsDir, f), 'utf8'));
          if (j.status === 'queued' || (j.status === 'retry' && (j.nextAttemptAt || 0) <= now)) {
            candidates.push(j);
          }
        } catch {}
      }
      candidates.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

      if (candidates.length) {
        await processVideoJob(dataDir, candidates[0].mediaId);
      } else {
        await new Promise(r => setTimeout(r, 1000));
      }
    } catch (err) {
      if (!running) break;
      logJson('error', 'loop_error', { error: err.message });
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  logJson('info', 'worker_stopped', {});
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const ac = new AbortController();
  process.on('SIGTERM', () => ac.abort());
  process.on('SIGINT', () => ac.abort());
  runVideoWorkerLoop({ signal: ac.signal }).catch(err => {
    logJson('error', 'worker_fatal', { error: err.message });
    process.exitCode = 1;
  });
}
