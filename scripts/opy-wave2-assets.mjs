#!/usr/bin/env node
// Onda 2 — Otimização segura de ativos estáticos em dist/public:
// 1) Gera irmãos .webp para ícones de UI em /assets/opy/ (mantendo .png originais intactos p/ fallback/OG/PWA)
// 2) Recomprime vídeos de abertura (opening-etnias*.mp4) acima de 2,5 MB com H.264 720p CRF 26 + faststart
// 3) Minifica preview.css em dist/public/assets/preview.css (sem alterar o fonte preview/preview.css)
import { readdir, stat, readFile, writeFile, rename, unlink, copyFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import { spawnSync } from 'node:child_process';

const pubDir = process.argv[2];
const backupDir = process.argv[3] || '';
if (!pubDir) { console.error('Uso: node scripts/opy-wave2-assets.mjs <dist/public> [backupDir]'); process.exit(2); }

const SKIP_WEBP = new Set(['icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'og-etnias.png']);

async function generateWebpSiblings(dir, maxWidth) {
  let converted = 0, savedBytes = 0;
  let entries = [];
  try { entries = await readdir(dir, { withFileTypes: true }); } catch { return { converted, savedBytes }; }
  for (const ent of entries) {
    if (!ent.isFile() || !/\.(png|jpe?g)$/i.test(ent.name)) continue;
    if (SKIP_WEBP.has(ent.name)) continue;
    const src = join(dir, ent.name);
    const dst = src + '.webp';
    const srcInfo = await stat(src);
    const tmp = dst + '.tmp.webp';
    const vf = maxWidth ? `scale='min(${maxWidth},iw)':-2` : `scale='iw':'ih'`;
    const r = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', src, '-frames:v', '1',
      '-vf', vf, '-map_metadata', '-1',
      '-c:v', 'libwebp', '-quality', '84', '-compression_level', '6',
      tmp
    ]);
    if (r.status === 0) {
      const dstInfo = await stat(tmp).catch(() => null);
      if (dstInfo && dstInfo.size > 0 && dstInfo.size < srcInfo.size) {
        await rename(tmp, dst);
        converted++;
        savedBytes += (srcInfo.size - dstInfo.size);
        continue;
      }
    }
    await unlink(tmp).catch(() => {});
  }
  return { converted, savedBytes };
}

async function optimizeOpeningVideos(opyDir) {
  const results = [];
  for (const name of ['opening-etnias.mp4', 'opening-etnias-mulher.mp4']) {
    const file = join(opyDir, name);
    const info = await stat(file).catch(() => null);
    if (!info || !info.isFile() || info.size <= 2.5 * 1024 * 1024) continue;
    if (backupDir) {
      const bak = join(backupDir, name + '.orig');
      const bakExists = await stat(bak).catch(() => null);
      if (!bakExists) await copyFile(file, bak);
    }
    const tmp = file + '.opt.mp4';
    const r = spawnSync('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-y',
      '-i', file,
      '-vf', "scale='min(720,iw)':-2:force_original_aspect_ratio=decrease,format=yuv420p",
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '26', '-profile:v', 'main', '-level', '3.1',
      '-c:a', 'aac', '-b:a', '96k', '-ac', '2',
      '-movflags', '+faststart', '-map_metadata', '-1',
      tmp
    ]);
    const outInfo = r.status === 0 ? await stat(tmp).catch(() => null) : null;
    if (outInfo && outInfo.size > 100_000 && outInfo.size < info.size * 0.85) {
      await rename(tmp, file);
      results.push({ name, beforeKB: Math.round(info.size / 1024), afterKB: Math.round(outInfo.size / 1024) });
    } else {
      await unlink(tmp).catch(() => {});
    }
  }
  return results;
}

function minifyCssSafe(css) {
  // Remove comentários /* ... */ e espaços/quebras redundantes preservando strings/data-URIs e seletores descendentes (:focus-visible, :not, etc.).
  let out = '';
  let i = 0, inStr = '', inComment = false;
  while (i < css.length) {
    const ch = css[i], next = css[i + 1];
    if (inComment) {
      if (ch === '*' && next === '/') { inComment = false; i += 2; continue; }
      i++; continue;
    }
    if (inStr) {
      out += ch;
      if (ch === '\\' && i + 1 < css.length) { out += css[++i]; }
      else if (ch === inStr) inStr = '';
      i++; continue;
    }
    if (ch === '"' || ch === "'") { inStr = ch; out += ch; i++; continue; }
    if (ch === '/' && next === '*') { inComment = true; i += 2; continue; }
    if (ch === '\r' || ch === '\n' || ch === '\t') {
      if (out.length && out[out.length - 1] !== ' ' && !'{};,'.includes(out[out.length - 1])) out += ' ';
      i++; continue;
    }
    if (ch === ' ') {
      if (out.length && (out[out.length - 1] === ' ' || '{};,'.includes(out[out.length - 1]))) { i++; continue; }
      out += ' '; i++; continue;
    }
    if ('{};,'.includes(ch) && out.length && out[out.length - 1] === ' ') {
      out = out.slice(0, -1);
    }
    out += ch; i++;
  }
  return out.replace(/;}/g, '}').trim();
}

async function optimizeCss(assetsDir) {
  const cssFile = join(assetsDir, 'preview.css');
  const raw = await readFile(cssFile, 'utf8');
  const min = minifyCssSafe(raw);
  if (min.length < raw.length) {
    await writeFile(cssFile, min, 'utf8');
    return { beforeKB: +(raw.length / 1024).toFixed(1), afterKB: +(min.length / 1024).toFixed(1) };
  }
  return { beforeKB: +(raw.length / 1024).toFixed(1), afterKB: +(raw.length / 1024).toFixed(1) };
}

const opyDir = join(pubDir, 'assets', 'opy');
const iconsDir = join(opyDir, 'icons');
const r1 = await generateWebpSiblings(opyDir, 320);
const r2 = await generateWebpSiblings(iconsDir, 160);
const vids = await optimizeOpeningVideos(opyDir);
const css = await optimizeCss(join(pubDir, 'assets'));

console.log(JSON.stringify({
  webpOpy: r1,
  webpIcons: r2,
  openingVideos: vids,
  previewCss: css
}, null, 2));
