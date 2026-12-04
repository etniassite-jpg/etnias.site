// On-demand image variant generator backed by FFmpeg (libwebp / mjpeg) with disk caching in <dataDir>/thumbs/.
// Preserves originals untouched; serves small WebP/JPEG variants for ?w=128|480|960|1280 and WhatsApp-friendly JPEG for /api/share-image.
import { spawn } from 'node:child_process';
import { mkdir, stat, writeFile, rename, unlink, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const RESIZABLE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const UUID_RE = /^[a-f0-9-]{36}$/;
const MAX_CONCURRENT = 3;
const FFMPEG_TIMEOUT_MS = 10_000;

let activeJobs = 0;
const waitQueue = [];
const inFlight = new Map();

function acquireSlot() {
  if (activeJobs < MAX_CONCURRENT) {
    activeJobs++;
    return Promise.resolve();
  }
  return new Promise(resolve => waitQueue.push(resolve));
}
function releaseSlot() {
  activeJobs = Math.max(0, activeJobs - 1);
  const next = waitQueue.shift();
  if (next) {
    activeJobs++;
    next();
  }
}

export function normalizeVariantWidth(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 0;
  if (n <= 160) return 128;
  if (n <= 600) return 480;
  if (n <= 1080) return 960;
  return 1280;
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => {
      try { proc.kill('SIGKILL'); } catch {}
      reject(new Error('ffmpeg variant timeout'));
    }, FFMPEG_TIMEOUT_MS);
    proc.stderr?.on('data', chunk => { if (stderr.length < 1024) stderr += chunk.toString('utf8'); });
    proc.on('error', err => { clearTimeout(timer); reject(err); });
    proc.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg exited ${code}: ${stderr.trim()}`));
    });
  });
}

async function generateVariant({ dataDir, id, sourceFile, sourceBuffer, width, format, cacheName }) {
  if (!dataDir || !UUID_RE.test(id || '')) return null;
  const thumbsDir = join(dataDir, 'thumbs');
  const outPath = join(thumbsDir, cacheName);
  const outType = format === 'webp' ? 'image/webp' : 'image/jpeg';

  // Fast path: already cached on disk.
  try {
    const info = await stat(outPath);
    if (info.isFile() && info.size > 64) return { file: outPath, info, type: outType };
  } catch {}

  const key = outPath;
  if (inFlight.has(key)) return inFlight.get(key);

  const job = (async () => {
    await acquireSlot();
    let tempSrc = '';
    const tempOut = join(thumbsDir, `${cacheName}.${randomUUID()}.tmp.${format === 'webp' ? 'webp' : 'jpg'}`);
    try {
      // Double-check cache after acquiring slot.
      try {
        const info = await stat(outPath);
        if (info.isFile() && info.size > 64) return { file: outPath, info, type: outType };
      } catch {}

      await mkdir(thumbsDir, { recursive: true, mode: 0o700 });
      let inputPath = sourceFile;
      if (!inputPath && sourceBuffer) {
        tempSrc = join(thumbsDir, `src-${id}-${randomUUID()}.tmp`);
        await writeFile(tempSrc, sourceBuffer, { mode: 0o600 });
        inputPath = tempSrc;
      }
      if (!inputPath) return null;

      const scaleFilter = width === 128
        ? `scale='min(128,iw)':'min(128,ih)':force_original_aspect_ratio=increase,crop='min(128,iw)':'min(128,ih)'`
        : `scale='trunc(min(${width},iw)/2)*2':-2`;

      const args = [
        '-hide_banner', '-loglevel', 'error', '-y',
        '-i', inputPath,
        '-frames:v', '1',
        '-vf', scaleFilter,
        '-map_metadata', '-1',
        ...(format === 'webp'
          ? ['-c:v', 'libwebp', '-quality', width <= 128 ? '78' : '82', '-compression_level', '4']
          : ['-c:v', 'mjpeg', '-q:v', '4']),
        tempOut
      ];
      await runFfmpeg(args);
      const outInfo = await stat(tempOut);
      if (!outInfo.isFile() || outInfo.size < 64) {
        await unlink(tempOut).catch(() => {});
        return null;
      }
      await rename(tempOut, outPath);
      const finalInfo = await stat(outPath);
      return { file: outPath, info: finalInfo, type: outType };
    } catch {
      await unlink(tempOut).catch(() => {});
      return null;
    } finally {
      if (tempSrc) await unlink(tempSrc).catch(() => {});
      releaseSlot();
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, job);
  return job;
}

export async function getDisplayImageVariant({ dataDir, id, sourceFile, sourceBuffer, sourceType, sourceSize, requestedWidth, acceptHeader }) {
  const width = normalizeVariantWidth(requestedWidth);
  if (!width || !RESIZABLE_TYPES.has(sourceType)) return null;
  const acceptWebp = /\bimage\/webp\b/i.test(String(acceptHeader || ''));
  const format = acceptWebp ? 'webp' : 'jpg';
  const targetType = format === 'webp' ? 'image/webp' : 'image/jpeg';
  // If original is already tiny and in target format, serve original directly without transcoding.
  const tinyFloor = width <= 128 ? 10 * 1024 : 38 * 1024;
  if (sourceSize > 0 && sourceSize <= tinyFloor && sourceType === targetType) return null;

  const variant = await generateVariant({
    dataDir,
    id,
    sourceFile,
    sourceBuffer,
    width,
    format,
    cacheName: `${id}-w${width}.${format === 'webp' ? 'webp' : 'jpg'}`
  });
  // Never serve a variant larger than the original image when already same format.
  if (variant && sourceSize > 0 && sourceType === variant.type && variant.info.size >= sourceSize) return null;
  return variant;
}

// WhatsApp / Telegram / Open Graph share image: always JPEG (<= 1200px, optimized) for maximum compatibility.
export async function getShareJpegVariant({ dataDir, id, sourceFile, sourceBuffer, sourceType, sourceSize }) {
  if (!RESIZABLE_TYPES.has(sourceType)) return null;
  if (sourceType === 'image/jpeg' && sourceSize > 0 && sourceSize <= 300 * 1024) return null;
  return generateVariant({
    dataDir,
    id,
    sourceFile,
    sourceBuffer,
    width: 1200,
    format: 'jpg',
    cacheName: `${id}-share.jpg`
  });
}

export async function purgeImageVariants(dataDir, id) {
  if (!dataDir || !UUID_RE.test(id || '')) return;
  try {
    const thumbsDir = join(dataDir, 'thumbs');
    const files = await readdir(thumbsDir);
    const prefix = `${id}-`;
    await Promise.all(files.filter(f => f.startsWith(prefix)).map(f => unlink(join(thumbsDir, f)).catch(() => {})));
  } catch {}
}
