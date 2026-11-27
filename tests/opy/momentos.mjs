// Suíte automatizada MOMENTOS (Etapa 1):
// Valida: video_prefs (autoplay + qualidade), normalizeSubtitles (SRT->VTT + línguas indígenas),
// momentosConfigOf, momentosAdminView, admin_momentos_config, admin_momentos_moderate e isolamento RBAC.
import assert from 'node:assert/strict';
import { accountAction } from '../../preview/server/account.mjs';
import {
  momentosConfigOf,
  normalizeSubtitles,
  momentosAdminView,
  momentosAdminAction
} from '../../preview/server/momentos-admin.mjs';
import { adminView, adminAction } from '../../preview/server/admin.mjs';
import { rbacAction } from '../../preview/server/rbac.mjs';

const env = { OPY_ADMIN_USERNAMES: 'cacique' };
const now = Date.now();
const id = n => `${n}0000000-0000-4000-8000-00000000000${n}`;
const idAdmin = id(1), idMod = id(2), idUser = id(3), idMkt = id(4);

const state = {
  accounts: [
    { id: idAdmin, name: 'Cacique Admin', username: 'cacique', createdAt: now - 9e6 },
    { id: idMod, name: 'Moderação Rede', username: 'modera', role: 'moderator', createdAt: now - 7e6 },
    { id: idUser, name: 'Aruã Tukano', username: 'arua', createdAt: now - 5e6 },
    { id: idMkt, name: 'Ana Marketing', username: 'anamkt', createdAt: now - 3e6 }
  ],
  posts: [
    {
      id: 'post-mom-1',
      authorId: idUser,
      author: 'Aruã Tukano',
      text: 'Canoa ao amanhecer no Rio Negro',
      createdAt: now - 120000,
      audience: 'public',
      media: { id: 'vid-1', kind: 'video', name: 'rio.mp4', bytes: 512000, posterId: 'pos-1' },
      subtitles: normalizeSubtitles([
        {
          lang: 'Guarani Mbya',
          label: 'Guarani Mbya',
          text: '1\n00:00:00,500 --> 00:00:03,800\nNhanderu rembiapo porã ko yvy re'
        },
        {
          lang: 'Português',
          label: 'Português',
          text: 'Amanhecer tranquilo nas águas do Rio Negro.'
        }
      ]),
      reactions: { [idAdmin]: 'like' },
      comments: []
    }
  ],
  postReports: [
    {
      id: 'rep-mom-1',
      authorKey: `id:${idMod}`,
      postId: 'post-mom-1',
      commentId: '',
      targetKey: `id:${idUser}`,
      reason: 'Teste de verificação de denúncia audiovisual',
      excerpt: 'Canoa ao amanhecer',
      createdAt: now - 60000
    }
  ],
  adminLog: []
};

const [adminAcc, modAcc, userAcc, mktAcc] = state.accounts;
const expectFail = (fn, status) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro HTTP ${status}`);
  if (status) assert.equal(err.status, status);
};

// 1. Preferências do usuário: reprodução automática + qualidade (Seções 7.2 e 10)
const prefRes = accountAction(state, userAcc, { action: 'video_prefs', autoplay: 'off', quality: 'saver' }, 's1', now);
assert.equal(prefRes.videoAutoplay, 'off');
assert.equal(prefRes.videoQuality, 'saver');
assert.equal(userAcc.videoQuality, 'saver');
accountAction(state, userAcc, { action: 'video_prefs', quality: 'hd' }, 's1', now);
assert.equal(userAcc.videoAutoplay, 'off');
assert.equal(userAcc.videoQuality, 'hd');
expectFail(() => accountAction(state, userAcc, { action: 'video_prefs', quality: '4k' }, 's1', now), 400);
expectFail(() => accountAction(state, userAcc, { action: 'video_prefs' }, 's1', now), 400);

// 2. Legendas SRT -> WebVTT e suporte a diacríticos de línguas indígenas (Seção 12)
const subs = state.posts[0].subtitles;
assert.equal(subs.length, 2);
assert.match(subs[0].vtt, /^WEBVTT/);
assert.ok(subs[0].vtt.includes('00:00:00.500 --> 00:00:03.800'));
assert.ok(subs[0].vtt.includes('Nhanderu rembiapo porã'));
assert.ok(subs[1].vtt.includes('00:00:00.000 --> 00:04:00.000'));

// 3. Visão administrativa do MOMENTOS + isolamento Gestor de Marketing
rbacAction(state, adminAcc, { action: 'admin_team_add', username: 'anamkt', level: 'marketing_manager', roleTitle: 'Gestor de Marketing' }, env, now);
const fullAdm = adminView(state, adminAcc, new URLSearchParams(), env, now);
assert.ok(fullAdm.momentosAdmin, 'Admin geral recebe momentosAdmin');
assert.equal(fullAdm.momentosAdmin.overview.totalMoments, 1);
assert.equal(fullAdm.momentosAdmin.overview.withSubtitles, 1);
assert.equal(fullAdm.momentosAdmin.overview.reportedMoments, 1);
assert.equal(fullAdm.pendingSummary.momentos, 1);

const mktAdm = adminView(state, mktAcc, new URLSearchParams(), env, now);
assert.equal(mktAdm.momentosAdmin, undefined, 'Gestor de Marketing não recebe painel técnico MOMENTOS');

// 4. Configurações do MOMENTOS restritas ao admin
expectFail(() => momentosAdminAction(state, modAcc, { action: 'admin_momentos_config', maxSeconds: 180 }, env, now), 403);
adminAction(state, adminAcc, {
  action: 'admin_momentos_config',
  maxSeconds: 180,
  maxSizeMb: 30,
  maxResolution: '480p',
  maxConcurrent: 2,
  tempCleanupHours: 12,
  storageAlertPct: 75,
  adaptiveQuality: true,
  reason: 'Padronização para redes móveis'
}, env, now);
const cfg = momentosConfigOf(state);
assert.equal(cfg.maxSeconds, 180);
assert.equal(cfg.maxSizeMb, 30);
assert.equal(cfg.maxResolution, '480p');
assert.equal(cfg.maxConcurrent, 2);

// 5. Moderação: ocultar -> restaurar -> remover
expectFail(() => momentosAdminAction(state, modAcc, { action: 'admin_momentos_moderate', postId: 'post-mom-1', decision: 'hide', reason: 'a' }, env, now), 400);
momentosAdminAction(state, modAcc, { action: 'admin_momentos_moderate', postId: 'post-mom-1', decision: 'hide', reason: 'Análise preventiva de moderação' }, env, now);
assert.ok(state.posts[0].momentoHidden, 'Momento marcado como oculto');
let mv = momentosAdminView(state, adminAcc, env, now);
assert.equal(mv.overview.hiddenMoments, 1);

momentosAdminAction(state, adminAcc, { action: 'admin_momentos_moderate', postId: 'post-mom-1', decision: 'restore', reason: 'Conteúdo validado após revisão' }, env, now);
assert.equal(state.posts[0].momentoHidden, undefined);

const remRes = adminAction(state, adminAcc, { action: 'admin_momentos_moderate', postId: 'post-mom-1', decision: 'remove', reason: 'Remoção de teste' }, env, now);
assert.equal(state.posts.length, 0);
assert.ok(remRes.removedIds.includes('vid-1'));
assert.ok(remRes.removedIds.includes('pos-1'));
assert.ok(state.adminResolutions['post:rep-mom-1'], 'Denúncia vinculada encerrada automaticamente');
assert.ok(state.momentosLog.length >= 4);

console.log('✓ MOMENTOS Etapa 1 ok — 5 blocos (video_prefs, legendas VTT/SRT, config admin, moderação e RBAC) com 0 falhas.');
