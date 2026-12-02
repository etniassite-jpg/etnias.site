import { randomUUID } from 'node:crypto';
import { ffmpegAvailable, transcodeStats, transcodeQueueLength } from './transcode.mjs';
import { orphanMediaIds } from './post-media.mjs';
import { activeTeamEntry, effectiveLevel, isEnvAdmin } from './rbac.mjs';

export const momentosAdminActions = ['admin_momentos_config', 'admin_momentos_moderate'];

const DAY = 864e5;
const clean = (v, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

export function momentosConfigOf(state = {}) {
  const c = state.momentosConfig || {};
  const clamp = (n, min, max, fallback) => {
    const num = Number(n);
    return Number.isFinite(num) ? Math.min(max, Math.max(min, Math.round(num))) : fallback;
  };
  return {
    maxSeconds: clamp(c.maxSeconds, 15, 3600, 1800),
    maxSizeMb: clamp(c.maxSizeMb, 10, 4096, 2048),
    maxResolution: ['360p', '480p', '720p', '1080p'].includes(c.maxResolution) ? c.maxResolution : '1080p',
    maxInputFps: clamp(c.maxInputFps, 30, 120, 120),
    maxOutputFps: clamp(c.maxOutputFps, 24, 60, 60),
    maxUploadsPerUser: clamp(c.maxUploadsPerUser, 1, 5, 2),
    maxImageSizeMb: clamp(c.maxImageSizeMb, 2, 50, 30),
    maxConcurrent: clamp(c.maxConcurrent, 1, 4, 1),
    tempCleanupHours: clamp(c.tempCleanupHours, 1, 168, 24),
    adaptiveQuality: c.adaptiveQuality !== false,
    storageAlertPct: clamp(c.storageAlertPct, 50, 95, 80)
  };
}

export function normalizeSubtitles(raw) {
  const list = Array.isArray(raw) ? raw : [];
  const out = [];
  for (const item of list.slice(0, 5)) {
    if (!item || typeof item !== 'object') continue;
    const rawText = String(item.text ?? item.vtt ?? '').replace(/\r\n?/g, '\n').trim().slice(0, 32000);
    if (!rawText) continue;
    const lang = clean(item.lang || item.label || 'Português', 60) || 'Português';
    const label = clean(item.label || lang, 60) || lang;
    let vtt = '';
    if (/^WEBVTT\b/i.test(rawText)) {
      vtt = rawText.replace(/^WEBVTT[^\n]*/i, 'WEBVTT');
    } else if (/(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->/.test(rawText)) {
      const body = rawText.replace(/(\d{2}:\d{2}:\d{2}),(\d{3})/g, '$1.$2');
      vtt = `WEBVTT\n\n${body}\n`;
    } else if (/\d{2}:\d{2}(?::\d{2})?\.\d{3}\s*-->/.test(rawText)) {
      vtt = `WEBVTT\n\n${rawText}\n`;
    } else {
      vtt = `WEBVTT\n\n00:00:00.000 --> 00:04:00.000\n${rawText}\n`;
    }
    out.push({ id: randomUUID(), lang, label, vtt });
  }
  return out;
}

function resolveRole(state, user, env) {
  if (!user) return '';
  const entry = activeTeamEntry(state, user, env);
  const level = entry?.level || effectiveLevel(state, user, env) || '';
  if (level === 'superadmin' || level === 'admin' || isEnvAdmin(user, env)) return 'admin';
  if (level === 'moderator' || user.role === 'moderator' || user.role === 'admin') {
    return user.role === 'admin' ? 'admin' : 'moderator';
  }
  return '';
}

function logMomento(state, actor, action, target, reason = '') {
  state.momentosLog ||= [];
  state.momentosLog.push({
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name,
    action,
    target: clean(target, 140),
    reason: clean(reason, 300)
  });
  if (state.momentosLog.length > 500) state.momentosLog = state.momentosLog.slice(-500);
}

export function momentosAdminView(state, viewer, env = process.env, now = Date.now()) {
  const role = resolveRole(state, viewer, env);
  if (!role) return null;

  const config = momentosConfigOf(state);
  const accountsByKey = new Map((state.accounts || []).map(a => [`id:${a.id}`, a]));
  const reportsRaw = (state.postReports || []).filter(r => !r.commentId && !state.adminResolutions?.['post:' + r.id]);
  const videoPosts = (state.posts || []).filter(p => p.media?.kind === 'video');
  const videoPostIds = new Set(videoPosts.map(p => p.id));

  const openReports = reportsRaw
    .filter(r => videoPostIds.has(r.postId))
    .map(r => {
      const post = videoPosts.find(p => p.id === r.postId);
      const repAcc = accountsByKey.get(r.authorKey);
      return {
        id: r.id,
        postId: r.postId,
        author: post?.author || 'Autor desconhecido',
        authorKey: post?.authorId ? `id:${post.authorId}` : '',
        excerpt: clean(post?.text || r.excerpt || 'Momento sem legenda', 160),
        reporter: repAcc?.name || 'Membro',
        reason: r.reason || 'Conteúdo impróprio',
        at: r.createdAt || now,
        hidden: !!post?.momentoHidden
      };
    })
    .sort((a, b) => b.at - a.at);

  const reportCountByPost = new Map();
  for (const r of openReports) reportCountByPost.set(r.postId, (reportCountByPost.get(r.postId) || 0) + 1);

  const moments = videoPosts
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 120)
    .map(p => ({
      id: p.id,
      author: p.author || 'Membro',
      authorKey: p.authorId ? `id:${p.authorId}` : '',
      text: clean(p.text || 'Momento sem descrição', 180),
      createdAt: p.createdAt || 0,
      audience: p.audience || 'public',
      bytes: Number(p.media?.bytes || 0),
      hasPoster: !!p.media?.posterId,
      subtitlesCount: Array.isArray(p.subtitles) ? p.subtitles.length : 0,
      languages: Array.isArray(p.subtitles) ? p.subtitles.map(s => s.lang || s.label).filter(Boolean) : [],
      reactions: Object.values(p.reactions || {}).filter(Boolean).length,
      comments: (p.comments || []).length,
      reportsCount: reportCountByPost.get(p.id) || 0,
      status: p.momentoHidden ? 'oculto' : 'ativo',
      hiddenReason: p.momentoHidden?.reason || '',
      live: !!p.live
    }));

  const totalBytes = videoPosts.reduce((s, p) => s + Number(p.media?.bytes || 0), 0);
  const todayMoments = videoPosts.filter(p => (p.createdAt || 0) >= now - DAY).length;
  const hiddenMoments = videoPosts.filter(p => !!p.momentoHidden).length;
  const withSubtitles = videoPosts.filter(p => Array.isArray(p.subtitles) && p.subtitles.length > 0).length;

  return {
    role,
    overview: {
      totalMoments: videoPosts.length,
      todayMoments,
      activeMoments: videoPosts.length - hiddenMoments,
      hiddenMoments,
      reportedMoments: openReports.length,
      withSubtitles,
      totalBytes,
      totalMb: Number((totalBytes / 1048576).toFixed(2))
    },
    transcode: {
      available: ffmpegAvailable(),
      pending: transcodeQueueLength(),
      done: transcodeStats.done,
      skipped: transcodeStats.skipped,
      failed: transcodeStats.failed
    },
    config,
    moments,
    reports: openReports,
    history: (state.momentosLog || []).slice(-40).reverse()
  };
}

export function momentosAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const role = resolveRole(state, actor, env);
  if (!role) fail(403, 'Esta área exige nível de moderação ou administração.');

  if (body.action === 'admin_momentos_config') {
    if (role !== 'admin') fail(403, 'Somente administradores podem alterar as configurações do MOMENTOS.');
    const prev = momentosConfigOf(state);
    const maxSeconds = Number(body.maxSeconds ?? prev.maxSeconds);
    const maxSizeMb = Number(body.maxSizeMb ?? prev.maxSizeMb);
    const maxInputFps = Number(body.maxInputFps ?? prev.maxInputFps);
    const maxOutputFps = Number(body.maxOutputFps ?? prev.maxOutputFps);
    const maxUploadsPerUser = Number(body.maxUploadsPerUser ?? prev.maxUploadsPerUser);
    const maxImageSizeMb = Number(body.maxImageSizeMb ?? prev.maxImageSizeMb);
    const maxConcurrent = Number(body.maxConcurrent ?? prev.maxConcurrent);
    const tempCleanupHours = Number(body.tempCleanupHours ?? prev.tempCleanupHours);
    const storageAlertPct = Number(body.storageAlertPct ?? prev.storageAlertPct);
    const maxResolution = String(body.maxResolution ?? prev.maxResolution);

    if (!Number.isFinite(maxSeconds) || maxSeconds < 15 || maxSeconds > 3600) fail(400, 'Duração máxima deve ficar entre 15 s e 3600 s (60 min).');
    if (!Number.isFinite(maxSizeMb) || maxSizeMb < 10 || maxSizeMb > 4096) fail(400, 'Tamanho máximo de vídeo deve ficar entre 10 MB e 4096 MB (4 GB).');
    if (!['360p', '480p', '720p', '1080p'].includes(maxResolution)) fail(400, 'Escolha resolução máxima 360p, 480p, 720p ou 1080p.');
    if (!Number.isFinite(maxInputFps) || maxInputFps < 30 || maxInputFps > 120) fail(400, 'FPS máximo aceito deve ficar entre 30 e 120.');
    if (!Number.isFinite(maxOutputFps) || maxOutputFps < 24 || maxOutputFps > 60) fail(400, 'FPS máximo de saída deve ficar entre 24 e 60.');
    if (!Number.isFinite(maxUploadsPerUser) || maxUploadsPerUser < 1 || maxUploadsPerUser > 5) fail(400, 'Uploads simultâneos por usuário deve ficar entre 1 e 5.');
    if (!Number.isFinite(maxImageSizeMb) || maxImageSizeMb < 2 || maxImageSizeMb > 50) fail(400, 'Tamanho máximo por imagem deve ficar entre 2 MB e 50 MB.');
    if (!Number.isFinite(maxConcurrent) || maxConcurrent < 1 || maxConcurrent > 4) fail(400, 'Tarefas simultâneas deve ficar entre 1 e 4.');
    if (!Number.isFinite(tempCleanupHours) || tempCleanupHours < 1 || tempCleanupHours > 168) fail(400, 'Limpeza de temporários deve ficar entre 1 h e 168 h.');
    if (!Number.isFinite(storageAlertPct) || storageAlertPct < 50 || storageAlertPct > 95) fail(400, 'Alerta de capacidade deve ficar entre 50% e 95%.');

    state.momentosConfig = {
      maxSeconds: Math.round(maxSeconds),
      maxSizeMb: Math.round(maxSizeMb),
      maxResolution,
      maxInputFps: Math.round(maxInputFps),
      maxOutputFps: Math.round(maxOutputFps),
      maxUploadsPerUser: Math.round(maxUploadsPerUser),
      maxImageSizeMb: Math.round(maxImageSizeMb),
      maxConcurrent: Math.round(maxConcurrent),
      tempCleanupHours: Math.round(tempCleanupHours),
      adaptiveQuality: body.adaptiveQuality !== false,
      storageAlertPct: Math.round(storageAlertPct)
    };
    const reason = clean(body.reason || 'Atualização das diretrizes técnicas do MOMENTOS.', 300);
    logMomento(state, actor, 'Configurações do MOMENTOS atualizadas', `${maxResolution} · ${Math.round(maxSeconds)}s · ${Math.round(maxSizeMb)}MB`, reason);
    state.adminLog ||= [];
    state.adminLog.push({ id: randomUUID(), at: now, by: `id:${actor.id}`, byName: actor.name, action: 'MOMENTOS configurado', target: 'MOMENTOS', reason });
    return {};
  }

  if (body.action === 'admin_momentos_moderate') {
    const decision = String(body.decision || '');
    if (!['hide', 'restore', 'remove'].includes(decision)) fail(400, 'Decisão inválida para moderação do momento.');
    const reason = clean(body.reason, 300);
    if (reason.length < 3) fail(400, 'Informe uma justificativa administrativa com pelo menos 3 caracteres.');
    const post = (state.posts || []).find(p => p.id === body.postId && p.media?.kind === 'video');
    if (!post) fail(404, 'Momento não encontrado.');

    if (decision === 'hide') {
      post.momentoHidden = { at: now, by: actor.name, reason };
      logMomento(state, actor, 'Momento ocultado', post.author, reason);
    } else if (decision === 'restore') {
      delete post.momentoHidden;
      logMomento(state, actor, 'Momento restaurado', post.author, reason);
    } else {
      state.posts = (state.posts || []).filter(p => p.id !== post.id);
      logMomento(state, actor, 'Momento removido', post.author, reason);
      const removedIds = orphanMediaIds(post, state.posts);
      for (const r of state.postReports || []) {
        if (r.postId === post.id) {
          state.adminResolutions ||= {};
          state.adminResolutions['post:' + r.id] = { status: 'resolvido', at: now, by: `id:${actor.id}`, byName: actor.name };
        }
      }
      state.adminLog ||= [];
      state.adminLog.push({ id: randomUUID(), at: now, by: `id:${actor.id}`, byName: actor.name, action: 'Momento removido', target: post.author, reason });
      return { removedIds };
    }
    state.adminLog ||= [];
    state.adminLog.push({ id: randomUUID(), at: now, by: `id:${actor.id}`, byName: actor.name, action: decision === 'hide' ? 'Momento ocultado' : 'Momento restaurado', target: post.author, reason });
    return {};
  }

  fail(400, 'Ação do MOMENTOS desconhecida.');
}
