// Pipeline inteligente de inspeção (ffprobe), compressão adaptativa (4K/8K -> 1080p, sem upscale)
// e transcodificação otimizada para MP4/H.264/AAC (+faststart) compatível com smartphones modernos.
import { spawn, spawnSync } from 'node:child_process';
import { stat } from 'node:fs/promises';

let ffmpegOk;
let ffprobeOk;

export const ffmpegAvailable = () => ffmpegOk ??= spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0;
export const ffprobeAvailable = () => ffprobeOk ??= spawnSync('ffprobe', ['-version'], { stdio: 'ignore' }).status === 0;

export const ALLOWED_VIDEO_CODECS = new Set([
  'h264', 'hevc', 'av1', 'vp9', 'vp8', 'mpeg4', 'mpeg2video', 'mjpeg', 'prores', 'theora'
]);

const RESOLUTION_CAPS = Object.freeze({
  '360p': 360,
  '480p': 480,
  '720p': 720,
  '1080p': 1080
});

function parseFraction(rateStr) {
  if (!rateStr || typeof rateStr !== 'string') return 0;
  const parts = rateStr.split('/');
  if (parts.length === 2) {
    const n = Number(parts[0]);
    const d = Number(parts[1]);
    return d > 0 && Number.isFinite(n / d) ? n / d : 0;
  }
  const v = Number(rateStr);
  return Number.isFinite(v) ? v : 0;
}

function parseDurationTag(raw) {
  if (!raw || typeof raw !== 'string') return 0;
  const m = raw.trim().match(/^(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/);
  if (!m) return 0;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function realisticFps(vStream) {
  const avg = parseFraction(vStream?.avg_frame_rate);
  const raw = parseFraction(vStream?.r_frame_rate);
  if (avg >= 1 && avg <= 240) return { fps: avg, isTimebaseFps: false };
  if (raw >= 1 && raw <= 240) return { fps: raw, isTimebaseFps: false };
  // WebM/Matroska (MediaRecorder do Chrome/Android) e alguns MOVs reportam r_frame_rate=1000/1 (timebase em ms).
  return { fps: 30, isTimebaseFps: raw > 240 || avg > 240 };
}

function normalizeRotation(deg) {
  const n = Number(deg);
  if (!Number.isFinite(n)) return 0;
  return ((Math.round(n) % 360) + 360) % 360;
}

function rotationOfStream(stream) {
  const tagRot = normalizeRotation(stream?.tags?.rotate || 0);
  if (tagRot !== 0) return tagRot;
  for (const sd of stream?.side_data_list || []) {
    if (sd?.rotation !== undefined && sd?.rotation !== null) {
      const r = normalizeRotation(sd.rotation);
      if (r !== 0) return r;
    }
  }
  return 0;
}

export async function probeVideoFile(filePath, { timeoutMs = 20_000 } = {}) {
  const info = await stat(filePath);
  if (!info.isFile() || info.size < 64) {
    throw Object.assign(new Error('Arquivo de vídeo vazio ou corrompido.'), { status: 400 });
  }
  if (!ffprobeAvailable()) {
    throw Object.assign(new Error('Serviço de inspeção de vídeo (ffprobe) indisponível.'), { status: 503 });
  }
  const jsonText = await new Promise((resolve, reject) => {
    const child = spawn('ffprobe', [
      '-v', 'quiet',
      '-print_format', 'json',
      '-show_format',
      '-show_streams',
      filePath
    ], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err = (err + d).slice(-400); });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(Object.assign(new Error('Tempo esgotado ao validar vídeo.'), { status: 400 })); }, timeoutMs);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) reject(Object.assign(new Error(`Arquivo de vídeo inválido ou corrompido (${err.trim() || code}).`), { status: 400 }));
      else resolve(out);
    });
  });

  let parsed;
  try { parsed = JSON.parse(jsonText); } catch {
    throw Object.assign(new Error('Não foi possível ler os metadados do vídeo.'), { status: 400 });
  }
  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const vStream = streams.find(s => s.codec_type === 'video' && s.disposition?.attached_pic !== 1);
  if (!vStream) {
    throw Object.assign(new Error('O arquivo enviado não contém faixa de vídeo válida.'), { status: 400 });
  }
  const aStream = streams.find(s => s.codec_type === 'audio') || null;
  const width = Number(vStream.width) || 0;
  const height = Number(vStream.height) || 0;
  if (width < 16 || height < 16 || width > 16384 || height > 16384) {
    throw Object.assign(new Error('Dimensões de vídeo inválidas ou corrompidas.'), { status: 400 });
  }
  const rotation = rotationOfStream(vStream);
  const rotated = rotation === 90 || rotation === 270;
  const displayWidth = rotated ? height : width;
  const displayHeight = rotated ? width : height;
  const orientation = displayHeight > displayWidth ? 'portrait' : displayWidth > displayHeight ? 'landscape' : 'square';
  const { fps, isTimebaseFps } = realisticFps(vStream);
  const duration = Number(parsed.format?.duration)
    || Number(vStream.duration)
    || parseDurationTag(vStream.tags?.DURATION)
    || parseDurationTag(aStream?.tags?.DURATION)
    || parseDurationTag(parsed.format?.tags?.DURATION)
    || 0;
  const bitrate = Number(parsed.format?.bit_rate) || Number(vStream.bit_rate) || 0;
  const codec = String(vStream.codec_name || '').toLowerCase();
  const pixFmt = String(vStream.pix_fmt || '');
  const colorTransfer = String(vStream.color_transfer || '').toLowerCase();
  const isHdr = /10le|10be|12le|12be|p10|p12/i.test(pixFmt) || colorTransfer === 'smpte2084' || colorTransfer === 'arib-std-b67';

  return {
    size: info.size,
    format: String(parsed.format?.format_name || ''),
    duration,
    bitrate,
    codec,
    width,
    height,
    rotation,
    displayWidth,
    displayHeight,
    orientation,
    shortSide: Math.min(displayWidth, displayHeight),
    longSide: Math.max(displayWidth, displayHeight),
    fps: Number(fps.toFixed(2)),
    isTimebaseFps,
    pixFmt,
    isHdr,
    hasAudio: !!aStream,
    audioCodec: aStream ? String(aStream.codec_name || '').toLowerCase() : '',
    audioBitrate: aStream ? Number(aStream.bit_rate) || 0 : 0
  };
}

export function validateVideoProbe(probe, limits = {}) {
  const configuredSec = Number(limits.maxSeconds) || 240; // 4 min padrão
  const maxSeconds = limits.context === 'momentos' ? Math.min(configuredSec, 240) : configuredSec;
  const maxBytes = (Number(limits.maxSizeMb) || 2048) * 1024 * 1024; // 2 GB padrão
  const maxInputFps = Number(limits.maxInputFps) || 120;

  if (!ALLOWED_VIDEO_CODECS.has(probe.codec)) {
    throw Object.assign(new Error(`Codec de vídeo não suportado (${probe.codec || 'desconhecido'}). Use MP4 ou MOV (H.264, H.265/HEVC ou AV1).`), { status: 400 });
  }
  if (probe.size > maxBytes) {
    throw Object.assign(new Error(`O vídeo passa do limite de ${Math.round(maxBytes / 1048576)} MB.`), { status: 413 });
  }
  if (probe.duration > maxSeconds + 1) {
    const mins = Math.round(maxSeconds / 60);
    throw Object.assign(new Error(`O vídeo passa da duração máxima permitida (${mins} minutos).`), { status: 400 });
  }
  if (!probe.isTimebaseFps && probe.fps > Math.max(maxInputFps, 120) + 5) {
    throw Object.assign(new Error(`Taxa de quadros (${Math.round(probe.fps)} FPS) acima do limite suportado (${maxInputFps} FPS).`), { status: 400 });
  }
  return true;
}

// Regras de qualidade adaptativa (Seção 3):
// 4K/8K+ -> 1080p; 1080p -> 1080p otimizado; 720p -> 720p; 480p -> 480p; 360p -> 360p. Nunca faz upscale.
export function chooseTargetProfile(probe, config = {}) {
  const capKey = RESOLUTION_CAPS[config.maxResolution] ? config.maxResolution : '1080p';
  const maxCap = RESOLUTION_CAPS[capKey];
  const sourceShort = Math.max(16, probe.shortSide || Math.min(probe.width, probe.height));
  const targetShort = Math.min(sourceShort, maxCap);
  const downscale = sourceShort > maxCap;

  let tier, crf, maxrate, bufsize, audioBitrate;
  if (targetShort >= 900) {
    tier = '1080p'; crf = 24; maxrate = '4500k'; bufsize = '9000k'; audioBitrate = '160k';
  } else if (targetShort >= 600) {
    tier = '720p'; crf = 25; maxrate = '2500k'; bufsize = '5000k'; audioBitrate = '128k';
  } else if (targetShort >= 420) {
    tier = '480p'; crf = 26; maxrate = '1200k'; bufsize = '2400k'; audioBitrate = '128k';
  } else {
    tier = '360p'; crf = 27; maxrate = '700k'; bufsize = '1400k'; audioBitrate = '128k';
  }

  const maxOutputFps = Math.min(60, Number(config.maxOutputFps) || 60);
  const capFps = probe.fps > maxOutputFps + 0.5 ? maxOutputFps : 0;
  // Para vídeos 4K/8K ou longos (> 3 min), usa preset veryfast para manter a VPS leve e rápida.
  const preset = (sourceShort > 1080 || probe.duration > 180) ? 'veryfast' : 'fast';

  return {
    sourceShort,
    targetShort,
    tier,
    downscale,
    crf,
    maxrate,
    bufsize,
    audioBitrate,
    capFps,
    preset
  };
}

export async function transcodeVideoFile(inputPath, outputPath, {
  probe,
  config = {},
  onProgress = null,
  threads = Number(process.env.OPY_VIDEO_THREADS) || 2,
  timeoutMs = Number(process.env.OPY_VIDEO_TIMEOUT_MS) || 30 * 60_000
} = {}) {
  if (!ffmpegAvailable()) {
    throw Object.assign(new Error('FFmpeg indisponível no servidor de processamento.'), { status: 503 });
  }
  const meta = probe || await probeVideoFile(inputPath);
  const profile = chooseTargetProfile(meta, config);

  // Filtro seguro que respeita a rotação automática da câmera (em pé vs virada),
  // reduz acima do teto (ex.: 4K/8K -> 1080p), nunca amplia vídeos menores,
  // converte 10-bit HDR / formatos exóticos para yuv420p universal,
  // garante pixels quadrados (setsar=1) e dimensões pares (exigência do H.264 yuv420p).
  const vf = profile.downscale
    ? `scale='if(gte(iw,ih),-2,min(${profile.targetShort},iw))':'if(gte(iw,ih),min(${profile.targetShort},ih),-2)':flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p`
    : 'scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p';

  const args = [
    '-nostdin',
    '-y',
    '-i', inputPath,
    '-map', '0:v:0',
    '-map', '0:a:0?',
    '-vf', vf,
    '-metadata:s:v:0', 'rotate=0',
    '-c:v', 'libx264',
    '-preset', profile.preset,
    '-profile:v', 'high',
    '-level:v', '4.2',
    '-crf', String(profile.crf),
    '-maxrate', profile.maxrate,
    '-bufsize', profile.bufsize,
    '-pix_fmt', 'yuv420p',
    '-max_muxing_queue_size', '1024',
    '-threads', String(Math.max(1, Math.min(4, threads)))
  ];

  if (profile.capFps) {
    args.push('-r', String(profile.capFps), '-fps_mode', 'cfr');
  } else if (meta.isTimebaseFps) {
    // Evita que WebM do MediaRecorder (timebase 1000/1) duplique quadros para 1000 FPS no MP4.
    args.push('-r', '30', '-fps_mode', 'cfr');
  }

  if (meta.hasAudio) {
    args.push('-c:a', 'aac', '-b:a', profile.audioBitrate, '-ac', '2', '-ar', '48000', '-af', 'aresample=async=1:first_pts=0');
  } else {
    args.push('-an');
  }

  args.push('-movflags', '+faststart', '-f', 'mp4', '-progress', 'pipe:1', '-nostats', outputPath);

  const durationUs = Math.max(1, Math.round((meta.duration || 1) * 1_000_000));
  let lastPct = -1;

  await new Promise((resolve, reject) => {
    const child = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let errTail = '';
    let progressBuf = '';
    child.stdout.on('data', chunk => {
      progressBuf += chunk.toString('utf8');
      const lines = progressBuf.split(/\r?\n/);
      progressBuf = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('out_time_us=')) {
          const us = Number(line.slice(12));
          if (Number.isFinite(us) && us >= 0) {
            const pct = Math.min(99, Math.max(0, Math.round((us / durationUs) * 100)));
            if (pct !== lastPct) {
              lastPct = pct;
              try { onProgress?.(pct); } catch {}
            }
          }
        }
      }
    });
    child.stderr.on('data', d => { errTail = (errTail + d).slice(-600); });
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error('Processamento de vídeo excedeu o tempo máximo.'));
    }, timeoutMs);
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg saiu com código ${code}: ${errTail.trim()}`));
    });
  });

  const outProbe = await probeVideoFile(outputPath);
  const maxAllowedSec = Number(config.maxSeconds) || 0;
  if (maxAllowedSec > 0 && outProbe.duration > maxAllowedSec + 1) {
    const mins = Math.round(maxAllowedSec / 60);
    throw Object.assign(new Error(`O vídeo passa da duração máxima permitida (${mins} minutos).`), { status: 400 });
  }
  const savedBytes = Math.max(0, meta.size - outProbe.size);
  const reductionPct = meta.size > 0 ? Number(((savedBytes / meta.size) * 100).toFixed(1)) : 0;

  return {
    input: meta,
    output: outProbe,
    profile,
    savedBytes,
    reductionPct
  };
}
