// Upload fragmentado (Multipart/Chunked) com retomada automática, validação real por magic bytes + ffprobe,
// limite de 2 envios simultâneos por usuário e envio para o worker assíncrono de compressão de vídeo.
import { mkdir, open, readFile, rename, rm, stat, unlink, readdir } from 'node:fs/promises';
import { createHash, randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tooMany, note } from './throttle.mjs';
import { isSuspended } from './admin.mjs';
import { momentosConfigOf } from './momentos-admin.mjs';
import { probeVideoFile, validateVideoProbe } from './video-pipeline.mjs';
import { videoPaths, writeVideoJob, readVideoJob, readVideoMetrics, processVideoJob } from './video-worker.mjs';

export const DEFAULT_CHUNK_BYTES = 5 * 1024 * 1024; // 5 MB por parte (ideal para 4G/5G e proxy Caddy)
const MAX_CHUNK_BYTES = 16 * 1024 * 1024;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;

const VIDEO_EXTS = new Set(['mp4', 'mov', 'm4v', 'webm', 'mkv', '3gp', '3g2', 'avi', 'ts', 'mts', 'm2ts', 'ogv', 'mpeg', 'mpg', 'flv', 'hevc']);
const IMAGE_EXTS = new Set(['jpg', 'jpeg', 'png', 'gif', 'webp']);

const inlineQueue = [];
let inlineRunning = false;

function scheduleInlineJob(dataDir, mediaId) {
  if (inlineQueue.some(j => j.mediaId === mediaId)) return;
  inlineQueue.push({ dataDir, mediaId });
  if (inlineRunning) return;
  inlineRunning = true;
  (async () => {
    try {
      while (inlineQueue.length) {
        const next = inlineQueue.shift();
        await processVideoJob(next.dataDir, next.mediaId).catch(err => console.error(`video-inline: ${err.message}`));
      }
    } finally {
      inlineRunning = false;
    }
  })();
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function cleanFileName(name) {
  return String(name || 'video.mp4').replace(/[\r\n"<>\\/\0]/g, '').trim().slice(0, 120) || 'video.mp4';
}

function fileExt(name) {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : '';
}

async function atomicWriteJson(dir, filePath, obj) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  try {
    const fh = await open(tmp, 'w', 0o600);
    try { await fh.writeFile(JSON.stringify(obj), 'utf8'); await fh.sync(); } finally { await fh.close(); }
    await rename(tmp, filePath);
  } finally {
    await unlink(tmp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

async function readHead(filePath, length = 64) {
  const fh = await open(filePath, 'r');
  try {
    const buf = Buffer.alloc(length);
    const { bytesRead } = await fh.read(buf, 0, length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

export function detectRealMediaKind(head) {
  if (!head || head.length < 12) return null;
  const hex = head.subarray(0, 16).toString('hex');
  // Imagens
  if (hex.startsWith('89504e470d0a1a0a')) return { kind: 'image', mime: 'image/png' };
  if (hex.startsWith('ffd8ff')) return { kind: 'image', mime: 'image/jpeg' };
  if (head.subarray(0, 3).toString('ascii') === 'GIF') return { kind: 'image', mime: 'image/gif' };
  if (head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'WEBP') return { kind: 'image', mime: 'image/webp' };
  // Vídeos: MP4/MOV/M4V/3GP (ISO BMFF ftyp ou átomos QuickTime wide/moov/mdat/free/skip/pnot)
  const atom4 = head.subarray(4, 8).toString('ascii');
  if (atom4 === 'ftyp') {
    const brand = head.subarray(8, 12).toString('ascii');
    const mime = brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
    return { kind: 'video', mime };
  }
  if (['wide', 'moov', 'mdat', 'free', 'skip', 'pnot'].includes(atom4)) {
    return { kind: 'video', mime: 'video/quicktime' };
  }
  // WebM / Matroska (EBML)
  if (hex.startsWith('1a45dfa3')) return { kind: 'video', mime: 'video/webm' };
  // AVI (RIFF....AVI )
  if (head.subarray(0, 4).toString('ascii') === 'RIFF' && head.subarray(8, 12).toString('ascii') === 'AVI ') {
    return { kind: 'video', mime: 'video/x-msvideo' };
  }
  // Ogg / Theora, FLV, MPEG-PS, ASF/WMV, MPEG-TS
  if (head.subarray(0, 4).toString('ascii') === 'OggS') return { kind: 'video', mime: 'video/ogg' };
  if (head.subarray(0, 3).toString('ascii') === 'FLV') return { kind: 'video', mime: 'video/x-flv' };
  if (hex.startsWith('000001ba') || hex.startsWith('000001b3')) return { kind: 'video', mime: 'video/mpeg' };
  if (hex.startsWith('3026b2758e66cf11')) return { kind: 'video', mime: 'video/x-ms-wmv' };
  if (head.length >= 196 && ((head[0] === 0x47 && head[188] === 0x47) || (head[4] === 0x47 && head[196] === 0x47))) {
    return { kind: 'video', mime: 'video/mp2t' };
  }
  return null;
}

function sessionMetaPath(dataDir, uploadId) {
  return join(videoPaths(dataDir).uploadsDir, uploadId, 'meta.json');
}

function sessionPartPath(dataDir, uploadId) {
  return join(videoPaths(dataDir).uploadsDir, uploadId, 'part.bin');
}

async function readSession(dataDir, uploadId) {
  if (!UUID_RE.test(uploadId || '')) return null;
  try { return JSON.parse(await readFile(sessionMetaPath(dataDir, uploadId), 'utf8')); } catch { return null; }
}

async function listActiveUserUploads(dataDir, userId) {
  const { uploadsDir } = videoPaths(dataDir);
  const active = [];
  try {
    const entries = await readdir(uploadsDir);
    const now = Date.now();
    for (const id of entries) {
      if (!UUID_RE.test(id)) continue;
      const meta = await readSession(dataDir, id);
      if (!meta || meta.userId !== userId) continue;
      if (meta.status === 'uploading' && now - (meta.updatedAt || meta.createdAt || 0) < 24 * 3600_000) {
        active.push(meta);
      }
    }
  } catch {}
  return active;
}

async function readJsonBody(req, maxBytes = 16 * 1024) {
  const parts = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > maxBytes) fail(413, 'Requisição muito grande.');
    parts.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { fail(400, 'JSON inválido.'); }
}

function requestToken(req, sessionCookie) {
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) return { token: auth.slice(7).trim(), isBearer: true };
  return { token: sessionCookie(req), isBearer: false };
}

export async function claimUploadedMedia(dataDir, userId, mediaId, allowedKinds = ['video', 'image']) {
  if (!UUID_RE.test(mediaId || '')) fail(400, 'Identificador de mídia inválido.');
  const job = await readVideoJob(dataDir, mediaId);
  if (!job || job.userId !== userId) fail(404, 'Mídia enviada não encontrada para sua conta.');
  if (!allowedKinds.includes(job.kind)) fail(400, 'Tipo de mídia não permitido nesta ação.');
  if (job.status === 'failed') fail(400, job.error || 'O processamento do vídeo falhou. Tente enviar novamente.');
  return {
    id: job.mediaId,
    kind: job.kind,
    name: job.name || 'video.mp4',
    bytes: Number(job.result?.processedBytes || job.originalBytes || 0),
    width: Number(job.result?.width || job.probe?.displayWidth || 0),
    height: Number(job.result?.height || job.probe?.displayHeight || 0),
    orientation: job.result?.orientation || job.probe?.orientation || '',
    status: job.status,
    processing: job.status !== 'ready'
  };
}

export async function mediaProcessingState(dataDir, mediaId) {
  if (!dataDir || !UUID_RE.test(mediaId || '')) return null;
  const job = await readVideoJob(dataDir, mediaId);
  if (!job) return null;
  return {
    status: job.status,
    progress: Number(job.progress || 0),
    error: job.error || '',
    result: job.result || null
  };
}

export async function handleUploadRequest(req, res, {
  readState,
  verifySession,
  sessionCookie,
  sessionAccount,
  secret,
  dataDir
}) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  try {
    if (!dataDir) fail(503, 'Armazenamento local de uploads não configurado.');
    const { token, isBearer } = requestToken(req, sessionCookie);
    if (!isBearer && ['POST', 'PUT', 'DELETE'].includes(req.method)) {
      const origin = req.headers.origin;
      let sameOrigin = false;
      try {
        const parsed = new URL(origin);
        sameOrigin = ['https:', 'http:'].includes(parsed.protocol) && parsed.host === req.headers.host;
      } catch {}
      if (!sameOrigin) fail(403, 'Origem não autorizada para envio de arquivos.');
    }

    const session = token ? await verifySession(token, secret) : null;
    if (!session) fail(401, 'Entre para enviar arquivos.');
    const state = (await readState()).data;
    const account = sessionAccount(state, session);
    if (!account) fail(401, 'Sessão expirada. Entre novamente.');
    if (isSuspended(account)) fail(403, 'Conta suspensa.');

    const cfg = momentosConfigOf(state);
    const url = new URL(req.url, 'http://local');
    const pathname = url.pathname.replace(/\/$/, '');

    // 1) POST /api/uploads/init — inicia ou retoma upload fragmentado
    if (req.method === 'POST' && pathname === '/api/uploads/init') {
      if (tooMany(`upinit:${account.id}`, 30, 60_000)) fail(429, 'Muitas tentativas de envio. Aguarde um minuto.');
      note(`upinit:${account.id}`, 60_000);

      const body = await readJsonBody(req);
      const name = cleanFileName(body.name);
      const ext = fileExt(name);
      const declaredType = String(body.type || '').toLowerCase();
      const size = Number(body.size);
      const kind = body.kind === 'image' || declaredType.startsWith('image/') || IMAGE_EXTS.has(ext) ? 'image' : 'video';
      const context = typeof body.context === 'string' && /^[a-z0-9_-]{1,24}$/i.test(body.context) ? body.context.toLowerCase() : 'momentos';
      const effectiveMaxSeconds = context === 'momentos' ? Math.min(cfg.maxSeconds, 240) : cfg.maxSeconds;

      if (!Number.isInteger(size) || size < 64) fail(400, 'Arquivo vazio ou inválido.');
      if (kind === 'video') {
        const genericType = !declaredType || declaredType === 'application/octet-stream';
        const allowedVideoHint = VIDEO_EXTS.has(ext) || declaredType.startsWith('video/') || (body.kind === 'video' && genericType && !ext);
        if (!allowedVideoHint) {
          fail(400, 'Formato de vídeo não suportado. Use MP4, MOV, WebM, MKV ou vídeo gravado pelo celular.');
        }
      }
      if (kind === 'image' && !IMAGE_EXTS.has(ext) && !declaredType.startsWith('image/')) {
        fail(400, 'Formato de imagem não suportado. Use PNG, JPG, WebP ou GIF.');
      }

      const maxVideoBytes = cfg.maxSizeMb * 1024 * 1024;
      const effectiveImageMb = context === 'mercado' ? Math.max(Number(cfg.maxImageSizeMb || 30), 100) : Number(cfg.maxImageSizeMb || 30);
      const maxImageBytes = effectiveImageMb * 1024 * 1024;
      const maxAllowed = kind === 'image' ? maxImageBytes : maxVideoBytes;
      if (size > maxAllowed) {
        const limitLabel = kind === 'image' ? `${effectiveImageMb} MB` : (cfg.maxSizeMb >= 1024 ? `${(cfg.maxSizeMb / 1024).toFixed(cfg.maxSizeMb % 1024 ? 1 : 0)} GB` : `${cfg.maxSizeMb} MB`);
        fail(413, `O arquivo excede o limite máximo de ${limitLabel}.`);
      }

      const fingerprint = typeof body.fingerprint === 'string' && /^[a-zA-Z0-9.:_-]{8,128}$/.test(body.fingerprint) ? body.fingerprint : '';
      const active = await listActiveUserUploads(dataDir, account.id);

      // Retomada automática: se já existe um envio incompleto com o mesmo fingerprint e tamanho, reutiliza!
      if (fingerprint) {
        const resumable = active.find(s => s.fingerprint === fingerprint && s.size === size && s.kind === kind);
        if (resumable) {
          return res.end(JSON.stringify({
            uploadId: resumable.uploadId,
            resumed: true,
            chunkSize: resumable.chunkSize,
            totalChunks: resumable.totalChunks,
            uploadedChunks: resumable.uploadedChunks || [],
            maxBytes: maxAllowed,
            maxDurationSec: effectiveMaxSeconds
          }));
        }
      }

      if (active.length >= cfg.maxUploadsPerUser) {
        fail(429, `Você já tem ${cfg.maxUploadsPerUser} envios em andamento. Aguarde um terminar ou cancele para iniciar outro.`);
      }

      const requestedChunk = Number(body.chunkSize) || DEFAULT_CHUNK_BYTES;
      const chunkSize = Math.min(MAX_CHUNK_BYTES, Math.max(256 * 1024, Math.round(requestedChunk)));
      const totalChunks = Math.ceil(size / chunkSize);
      if (totalChunks > 2000) fail(400, 'Quantidade de partes excede o limite permitido.');

      const uploadId = randomUUID();
      const uploadDir = join(videoPaths(dataDir).uploadsDir, uploadId);
      await mkdir(uploadDir, { recursive: true, mode: 0o700 });
      const meta = {
        uploadId,
        userId: account.id,
        kind,
        context,
        name,
        declaredType,
        size,
        chunkSize,
        totalChunks,
        uploadedChunks: [],
        fingerprint,
        status: 'uploading',
        mediaId: '',
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await atomicWriteJson(uploadDir, sessionMetaPath(dataDir, uploadId), meta);

      res.statusCode = 201;
      return res.end(JSON.stringify({
        uploadId,
        resumed: false,
        chunkSize,
        totalChunks,
        uploadedChunks: [],
        maxBytes: maxAllowed,
        maxDurationSec: effectiveMaxSeconds
      }));
    }

    // 2) GET /api/uploads/:id/status — consulta progresso de upload ou processamento do vídeo
    const statusMatch = /^\/api\/uploads\/([a-f0-9-]{36})\/status$/.exec(pathname);
    if (req.method === 'GET' && statusMatch) {
      const id = statusMatch[1];
      const meta = await readSession(dataDir, id);
      if (meta) {
        if (meta.userId !== account.id) fail(403, 'Sem permissão para consultar este envio.');
        const job = meta.mediaId ? await readVideoJob(dataDir, meta.mediaId) : null;
        const doneSet = new Set(meta.uploadedChunks || []);
        const missingChunks = [];
        for (let i = 0; i < meta.totalChunks; i++) if (!doneSet.has(i)) missingChunks.push(i);
        return res.end(JSON.stringify({
          uploadId: meta.uploadId,
          status: job ? job.status : meta.status,
          kind: meta.kind,
          name: meta.name,
          size: meta.size,
          chunkSize: meta.chunkSize,
          totalChunks: meta.totalChunks,
          uploadedChunks: meta.uploadedChunks || [],
          missingChunks,
          mediaId: meta.mediaId || '',
          processingStatus: job?.status || (meta.status === 'ready' ? 'ready' : ''),
          processingProgress: job ? Number(job.progress || 0) : (meta.status === 'ready' ? 100 : 0),
          result: job?.result || null,
          error: job?.error || ''
        }));
      }
      // Também permite consultar diretamente pelo mediaId após a limpeza da pasta de upload
      const job = await readVideoJob(dataDir, id);
      if (!job) fail(404, 'Envio não encontrado.');
      if (job.userId !== account.id) fail(403, 'Sem permissão para consultar este processamento.');
      return res.end(JSON.stringify({
        uploadId: job.uploadId || id,
        mediaId: job.mediaId,
        status: job.status,
        kind: job.kind,
        name: job.name,
        processingStatus: job.status,
        processingProgress: Number(job.progress || 0),
        result: job.result || null,
        error: job.error || ''
      }));
    }

    // 3) PUT /api/uploads/:id/chunk?index=N — grava parte binária direto no offset do disco (zero buffering do vídeo inteiro)
    const chunkMatch = /^\/api\/uploads\/([a-f0-9-]{36})\/chunk$/.exec(pathname);
    if (req.method === 'PUT' && chunkMatch) {
      if (tooMany(`upchunk:${account.id}`, 600, 60_000)) fail(429, 'Muitas partes enviadas por minuto. Aguarde instantes.');
      note(`upchunk:${account.id}`, 60_000);

      const uploadId = chunkMatch[1];
      const meta = await readSession(dataDir, uploadId);
      if (!meta) fail(404, 'Sessão de envio não encontrada.');
      if (meta.userId !== account.id) fail(403, 'Sem permissão para enviar partes neste upload.');
      if (meta.status !== 'uploading') fail(409, 'Este envio já foi finalizado ou cancelado.');

      const index = Number(url.searchParams.get('index'));
      if (!Number.isInteger(index) || index < 0 || index >= meta.totalChunks) fail(400, 'Índice da parte inválido.');

      const expectedLen = index === meta.totalChunks - 1
        ? meta.size - (index * meta.chunkSize)
        : meta.chunkSize;
      const contentLength = Number(req.headers['content-length'] || 0);
      if (contentLength > MAX_CHUNK_BYTES || (contentLength > 0 && contentLength !== expectedLen)) {
        fail(400, 'Tamanho da parte não corresponde ao esperado.');
      }

      const chunks = [];
      let received = 0;
      for await (const buf of req) {
        received += buf.length;
        if (received > expectedLen || received > MAX_CHUNK_BYTES) fail(413, 'Parte excede o tamanho esperado.');
        chunks.push(buf);
      }
      if (received !== expectedLen) fail(400, `Parte incompleta (${received} de ${expectedLen} bytes).`);
      const payload = Buffer.concat(chunks);

      const expectedHash = String(req.headers['x-chunk-sha256'] || '').trim().toLowerCase();
      if (expectedHash && /^[a-f0-9]{64}$/.test(expectedHash)) {
        const actualHash = createHash('sha256').update(payload).digest('hex');
        if (actualHash !== expectedHash) fail(400, 'Falha na integridade da parte (SHA-256). Reenvie esta parte.');
      }

      const partPath = sessionPartPath(dataDir, uploadId);
      const fh = await open(partPath, 'a+');
      try {
        await fh.close();
      } catch {}
      const wr = await open(partPath, 'r+');
      try {
        await wr.write(payload, 0, payload.length, index * meta.chunkSize);
      } finally {
        await wr.close();
      }

      const set = new Set(meta.uploadedChunks || []);
      set.add(index);
      meta.uploadedChunks = [...set].sort((a, b) => a - b);
      meta.updatedAt = Date.now();
      await atomicWriteJson(join(videoPaths(dataDir).uploadsDir, uploadId), sessionMetaPath(dataDir, uploadId), meta);

      const percent = Math.round((meta.uploadedChunks.length / meta.totalChunks) * 100);
      return res.end(JSON.stringify({
        ok: true,
        uploadId,
        index,
        receivedChunks: meta.uploadedChunks.length,
        totalChunks: meta.totalChunks,
        percent
      }));
    }

    // 4) POST /api/uploads/:id/complete — valida integridade + tipo real (magic bytes + ffprobe) e enfileira no worker
    const completeMatch = /^\/api\/uploads\/([a-f0-9-]{36})\/complete$/.exec(pathname);
    if (req.method === 'POST' && completeMatch) {
      const uploadId = completeMatch[1];
      const meta = await readSession(dataDir, uploadId);
      if (!meta) fail(404, 'Sessão de envio não encontrada.');
      if (meta.userId !== account.id) fail(403, 'Sem permissão para finalizar este envio.');
      if (meta.mediaId) {
        const existingJob = await readVideoJob(dataDir, meta.mediaId);
        return res.end(JSON.stringify({
          ok: true,
          uploadId,
          mediaId: meta.mediaId,
          kind: meta.kind,
          status: existingJob?.status || meta.status,
          processingProgress: existingJob?.progress ?? 100,
          result: existingJob?.result || null
        }));
      }

      if ((meta.uploadedChunks || []).length !== meta.totalChunks) {
        fail(400, `Envio incompleto: faltam ${meta.totalChunks - (meta.uploadedChunks || []).length} parte(s). Retome o envio.`);
      }
      const partPath = sessionPartPath(dataDir, uploadId);
      const st = await stat(partPath).catch(() => null);
      if (!st || st.size !== meta.size) {
        fail(400, 'Tamanho do arquivo montado não confere. Retome ou refaça o envio.');
      }

      // Validação real por magic bytes (nunca confia só na extensão).
      const head = await readHead(partPath, 256);
      const real = detectRealMediaKind(head);
      if (!real || real.kind !== meta.kind) {
        await rm(join(videoPaths(dataDir).uploadsDir, uploadId), { recursive: true, force: true }).catch(() => {});
        fail(400, 'O conteúdo real do arquivo não corresponde a um formato válido de mídia.');
      }

      const mediaId = randomUUID();
      const uploadDir = join(videoPaths(dataDir).uploadsDir, uploadId);

      if (real.kind === 'image') {
        // Imagens até 30 MB: promove diretamente para storage oficial e registra metadado como pronto.
        const finalBin = join(dataDir, `media-${mediaId}.bin`);
        const finalType = join(dataDir, `media-${mediaId}.type`);
        await rename(partPath, finalBin);
        const fh = await open(finalType, 'w', 0o600);
        try { await fh.writeFile(real.mime, 'utf8'); await fh.sync(); } finally { await fh.close(); }
        await writeVideoJob(dataDir, {
          mediaId,
          uploadId,
          userId: account.id,
          kind: 'image',
          name: meta.name,
          mime: real.mime,
          originalBytes: meta.size,
          status: 'ready',
          progress: 100,
          createdAt: Date.now(),
          updatedAt: Date.now(),
          finishedAt: Date.now()
        });
        await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
        return res.end(JSON.stringify({ ok: true, uploadId, mediaId, kind: 'image', status: 'ready', processingProgress: 100 }));
      }

      // Vídeos: inspeção completa por ffprobe antes de entrar na fila do worker separado.
      const effectiveMaxSeconds = (meta.context || 'momentos') === 'momentos' ? Math.min(cfg.maxSeconds, 240) : cfg.maxSeconds;
      let probe;
      try {
        probe = await probeVideoFile(partPath);
        validateVideoProbe(probe, {
          context: meta.context || 'momentos',
          maxSeconds: effectiveMaxSeconds,
          maxSizeMb: cfg.maxSizeMb,
          maxInputFps: cfg.maxInputFps
        });
      } catch (err) {
        await rm(uploadDir, { recursive: true, force: true }).catch(() => {});
        throw err;
      }

      const { stagingDir } = videoPaths(dataDir);
      await mkdir(stagingDir, { recursive: true, mode: 0o700 });
      const stagedPath = join(stagingDir, `${mediaId}.src`);
      await rename(partPath, stagedPath);

      const job = {
        mediaId,
        uploadId,
        userId: account.id,
        kind: 'video',
        context: meta.context || 'momentos',
        name: meta.name,
        originalBytes: meta.size,
        inputPath: stagedPath,
        uploadDir,
        probe,
        config: {
          maxResolution: cfg.maxResolution,
          maxOutputFps: cfg.maxOutputFps,
          maxSeconds: effectiveMaxSeconds
        },
        status: 'queued',
        progress: 0,
        attempts: 0,
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      await writeVideoJob(dataDir, job);

      meta.status = 'queued';
      meta.mediaId = mediaId;
      meta.updatedAt = Date.now();
      await atomicWriteJson(uploadDir, sessionMetaPath(dataDir, uploadId), meta);

      // Se houver worker separado online (video-worker), ele consome a fila em outro container.
      // Caso contrário (dev/testes locais sem container separado), executa em fila assíncrona de fallback.
      const metrics = await readVideoMetrics(dataDir);
      if (process.env.OPY_VIDEO_INLINE_WORKER === '1' || (!metrics.workerOnline && process.env.OPY_VIDEO_REQUIRE_EXTERNAL_WORKER !== '1')) {
        scheduleInlineJob(dataDir, mediaId);
      }

      res.statusCode = 202;
      return res.end(JSON.stringify({
        ok: true,
        uploadId,
        mediaId,
        kind: 'video',
        status: 'queued',
        processingProgress: 0,
        probe: {
          width: probe.displayWidth,
          height: probe.displayHeight,
          codec: probe.codec,
          fps: probe.fps,
          duration: Number((probe.duration || 0).toFixed(2)),
          size: probe.size
        }
      }));
    }

    // 5) DELETE /api/uploads/:id — cancela envio e exclui temporários imediatamente
    const delMatch = /^\/api\/uploads\/([a-f0-9-]{36})$/.exec(pathname);
    if (req.method === 'DELETE' && delMatch) {
      const uploadId = delMatch[1];
      const meta = await readSession(dataDir, uploadId);
      if (!meta) return res.end(JSON.stringify({ ok: true, cancelled: true }));
      if (meta.userId !== account.id) fail(403, 'Sem permissão para cancelar este envio.');
      await rm(join(videoPaths(dataDir).uploadsDir, uploadId), { recursive: true, force: true }).catch(() => {});
      return res.end(JSON.stringify({ ok: true, cancelled: true }));
    }

    fail(404, 'Rota de upload não encontrada.');
  } catch (error) {
    res.statusCode = error.status || 500;
    if (res.statusCode >= 500) console.error(`ERRO upload ${req.method} ${req.url}: ${error.message}`);
    return res.end(JSON.stringify({ error: error.status ? error.message : 'Não foi possível concluir o envio agora. Tente novamente.' }));
  }
}
