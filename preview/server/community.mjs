import { randomUUID } from 'node:crypto';
import { capList, capFriends, FOLLOWS_MAX, FRIEND_REQUESTS_MAX } from './caps.mjs';
import { rm, readFile } from 'node:fs/promises';
import { join, basename } from 'node:path';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import { readState, transact, saveMedia as storeSaveMedia, readMedia, mediaFile, localDataDir, deleteMedia, archiveAvatar } from './store.mjs';
import * as store from './store.mjs';
import { scheduleTranscode, transcoding, transcodeAudioToMp4, ffmpegAvailable } from './transcode.mjs';
import { claimUploadedMedia, registerUpload, mediaProcessingState, DEFAULT_CHUNK_BYTES } from './uploads.mjs';
import { readVideoMetrics } from './video-worker.mjs';
// Vídeo novo é guardado como veio e, em segundo plano, trocado por uma versão leve (720p, MP4 com início rápido) quando o ffmpeg existe.
// Áudios gravados no navegador/celular (webm, ogg, wav, aac) viram M4A/AAC (+faststart) universal para tocar tanto em Android/Chrome quanto em iPhone/Safari.
// Ações em que o pedido aponta para um arquivo enviado antes: só valem os da própria conta e os que o item já tem.
const arquivosDoPedido = {
  blog_save: b => [b.coverId],
  blog_article_save: b => [b.coverId, ...(Array.isArray(b.blocks) ? b.blocks : []).map(x => x?.mediaId)],
  community_create: b => [b.avatarId, b.coverId],
  event_create: b => [b.coverId],
  event_update: b => [b.coverId],
  job_create: b => [b.logoMediaId]
};
const saveMedia = async (id, bytes, type) => {
  let outBytes = bytes, outType = type;
  if (/^audio\/(webm|ogg|wav|x-wav|aac)$/.test(type) && process.env.OPY_TRANSCODE !== '0' && ffmpegAvailable()) {
    try {
      const m4a = await transcodeAudioToMp4(bytes);
      if (m4a && m4a.length > 512) { outBytes = m4a; outType = 'audio/mp4'; }
    } catch (err) { console.error(`audio: não foi possível converter ${id}: ${err.message}`); }
  }
  await storeSaveMedia(id, outBytes, outType);
  if (/^video\//.test(outType)) scheduleTranscode(id, { readMedia, saveMedia: storeSaveMedia });
};
import { answerEtnia } from './etnia.mjs';
import { guardiaoMunicipiosView } from './municipios.mjs';
import { searchSatelliteFires, importSatelliteFiresToState } from './satelite-fogo.mjs';
import { createIaraTicket, cancelIaraTicket, iaraTickets } from './iara.mjs';
import { createSession, renewSession, SESSION_DAYS, verifySession, sessionCookie, sessionAccount, addSession, hashPassword, checkPassword, hashPasswordAsync, checkPasswordAsync, needsRehash } from './session.mjs';
import { tooMany, note, clear, clientIp } from './throttle.mjs';
import { providerConfigured, eligibleForRecovery, contactOf, issueCode, checkCode, deliverCode, recoveryChannelsStatus, recoveryTarget, issueRecoveryCode, verifyAndConsumeRecoveryCode, revokeAccess, recordSecurityEvent, deliverRecoveryCode, notifyPasswordChanged } from './recovery.mjs';
import { whatsappAdminActions, handleWhatsAppAdminAction, sendWahaText, wahaConfigured } from './whatsapp.mjs';
import { normalizePhone, validCountry, legacyPhoneToE164, COUNTRIES } from './phone.mjs';
import { publicBrandingView, publicBrandingMediaIds } from './auth-branding.mjs';
import { googleAuthConfig, startGoogleAuth, handleGoogleCallback } from './google-auth.mjs';
import { recordConsent, sensitiveChange, purgeAccount, dueForPurge, TERMS_VERSION } from './lgpd.mjs';

import { chatActions, chatSnapshot, chatUnreadCount, chatAction, chatMedia, recordTypingEphemeral } from './chat.mjs';
import { callActions, callAction, callsView, settleCalls, validateCallIce } from './calls.mjs';
import { groupCallActions, groupCallAction, groupCallsView, settleGroupCalls } from './groupcalls.mjs';
import { touchPresence, presenceOf, presenceMap, AVAILABILITY, setPresenceRedisBridge } from './presence.mjs';
import { getRealtime } from './realtime/index.mjs';
import { emitRealtimeAfterAction } from './realtime/emitter.mjs';
import { userNotificationsChannel, userChatChannel, userCallsChannel, chatChannel, aiChatChannel, callChannel, conversationIdFromKey, aiConversationId } from './realtime/channels.mjs';
import { adminActions, adminAction, adminView, announcementsFor, feedCampaignsFor, roleOf, isTeamMember, isSuspended, suspensionMessage, log as adminLog } from './admin.mjs';
import { i18nActions, i18nAction, i18nView, i18nFor, languagesOf } from './i18n.mjs';
import { pushActions, pushAction, sendPush, pushPublicKey } from './push.mjs';
import { liveActions, liveAction, liveAuth, liveEnabled, settleLives, projectLive, attachRecordings, recordingFile, liveView, liveNow , setLiveVisibility } from './live.mjs';
import { sendFile, sendBuffer } from './files.mjs';
import { getDisplayImageVariant } from './image-variants.mjs';
import { plainText } from './plain-text.mjs';
import { sanitizeBody } from './sanitize.mjs';
import { mp4Seconds, MAX_VIDEO_SECONDS } from './video-meta.mjs';
import { linkPreview, linkImage } from './link-preview.mjs';
import { postMediaIds, findPostMedia, repostSemOriginal, retirarPublicacao } from './post-media.mjs';
import { planActions, planAction, plansView, planOf, planBadge, decidePlanRequest, decideVerification, userGamificationView, awardMissionPoints } from './planos.mjs';
import { boostActions, boostAction, sponsoredFor, financeView, settleBoosts } from './impulsos.mjs';
import { profileCompleteness, assertProfileCompleteForAction, profileGateNotification } from './profile-gate.mjs';
import { areaView } from './areas.mjs';
import { saberesActions, saberesAction, saberesView, saberMedia } from './saberes.mjs';
import { marketActions, marketAction, marketMedia, MAX_MARKET_PHOTOS, MAX_MARKET_VARIATIONS, MAX_VARIATION_PHOTOS } from './mercado.mjs';
import { marketStoreActions, marketUploadActions, marketHubView, marketStoreAction, marketPrepareUpload, marketDocMedia, marketMaracaItems } from './market-admin.mjs';
import { momentosConfigOf, normalizeSubtitles } from './momentos-admin.mjs';
import { pageActions, pageUploadActions, pageAction, pagesPrepareUpload, pagesList, pageView, pageMedia, upcomingEvents, canPostAsPage, postablePages, pageAvatar, pageRole } from './pages.mjs';
import {
  eventActions,
  eventUploadActions,
  eventAction,
  eventsPrepareUpload,
  eventsHomeView,
  eventDetailView,
  myAgendaView,
  eventMedia,
  eventsMaracaItems,
  searchEvents
} from './events.mjs';
import {
  jobActions,
  jobUploadActions,
  jobAction,
  jobsPrepareUpload,
  jobsHomeView,
  jobDetailView,
  myJobsPortalView,
  jobsMedia,
  jobsMaracaItems,
  searchJobs,
  professionalProfileFor
} from './jobs.mjs';
import {
  coletaActions,
  coletaUploadActions,
  coletaAction,
  coletaPrepareUpload,
  coletaHomeView,
  coletaDetailView,
  coletaPortalView,
  coletaMedia,
  coletaMaracaItems,
  searchColeta
} from './coleta.mjs';
import {
  guardiaoActions,
  guardiaoUploadActions,
  guardiaoAction,
  guardiaoPrepareUpload,
  guardiaoView,
  getGuardiaoRole,
  guardiaoAdminActions,
  guardiaoAdminAction,
  guardiaoAdminView,
  guardiaoVegetacaoComentarios,
  guardiaoDenunciaDetalhe,
  guardiaoMedia,
  guardiaoMaracaItems,
  guardiaoPostLiberado,
  guardiaoMapTile
} from './guardiao.mjs';
import { dispatchGuardiaoDenunciaAlerts, sendGuardiaoWhatsApp, sendGuardiaoWhatsAppFile } from './guardiao-alerts.mjs';
import { biomasActions, biomasAction, biomasView } from './biomas.mjs';
import {
  fotogravosActions,
  fotogravosUploadActions,
  fotogravosAction,
  fotogravosPrepareUpload,
  fotogravosView,
  fotogravosMedia,
  fotogravosMaracaItems,
  fotogravosDownloadOriginal,
  isFotogravosAdmin
} from './fotogravos.mjs';
import { blogActions, blogUploadActions, blogAction, blogsPrepareUpload, blogsHomeView, blogDetailView, articleDetailView, myBlogView, blogMedia, blogFilesOf, authorBlogForProfile, searchBlogs } from './blogs.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';
import { orgPublicView } from './organization.mjs';
import { soundUploadActions, soundsPrepareUpload, soundsRuntimeView, soundMedia } from './sounds.mjs';
import { effectiveLevel, activeTeamEntry, hasPerm } from './rbac.mjs';
import { markStaffUsername, EMOJI_CATEGORIES, extrasActions, extrasUploadActions, extrasAction, extrasPrepareUpload, extrasMedia, reactionConfig, reactionIds, reactionSet, reactionAllowed, defaultReactionId, usernameCheck, usernameCheckAllowed, usernameInfo, reverseGeocode, stickerCatalog, stickerById } from './extras.mjs';
import { verifyCode, useBackup, createTwoFactorChallenge, verifyTwoFactorChallenge } from './totp.mjs';
import { accountActions, accountAction, accountView, profileAccess, isBlockedPair, isInactive, stampSession, reactivateOnLogin, canComment, canSeeStory, canReplyStory, followNeedsApproval, wantsNotice, wantsPush, appendFollowEvent } from './account.mjs';
import { communityActions, communityUploadActions, ensureCommunities, canViewCommunityContent, canPostInCommunity, projectCommunities, communityAction, communitiesPrepareUpload, communityMedia, communityStatsView, hasModPerm, isMemberSuspended, MOD_PERMISSION_GROUPS, MOD_PRESETS, syncCommunityChat } from './communities.mjs';
import { ensureCommunitiesConfig, activeCommunityCategoriesOf } from './communities-admin.mjs';
import { conexaoActions, conexaoUploadActions, conexaoAction, conexaoPrepareUpload, conexaoDiscoveryView, conexaoMedia, conexaoPrefsOf, profilePhotosOf, conexaoMaracaItems } from './conexao.mjs';
import { paymentUserActions, createPayment, submitPaymentReceipt, cancelPayment, payWithWallet, getPaymentById, userFinancialHistory, paymentsMaracaItems, publicReceivingMethodsView, parseCents } from './payments.mjs';
import { shippingUserActions, shippingAdminActions, handleShippingUserAction, handleShippingAdminAction, buyerDeliveriesView, sellerDeliveriesView, shippingMaracaItems } from './shipping.mjs';
import { filmeActions, filmeAction, filmeList, filmeMedia } from './filmes.mjs';
import { paymentActions, paymentAction } from './pagamentos.mjs';

const reactions = ['like', 'heart', 'laugh', 'wow', 'sad'];
const feelings = ['feliz', 'agradecido', 'pensativo', 'animado'];
const postBgColors = ['terracota', 'floresta', 'urucum', 'ocre', 'noite', 'rio'];
const saberTracks = ['saberes-comunicacao', 'saberes-territorio', 'saberes-economia'];
const musicTracks = ['canto-alvorada', 'floresta-viva', 'memoria-dos-rios'];
const moduleNames = ['saberes', 'guardiao', 'fotografos', 'musica', 'doar'];
const registerSlots = new Map();
function registerAllowed(req) {
  const max = Number(process.env.OPY_REGISTER_PER_HOUR ?? 30); if (!(max > 0)) return true;
  const ip = clientIp(req);
  const now = Date.now(); const hits = (registerSlots.get(ip) || []).filter(t => now - t < 3600e3);
  if (hits.length >= max) { registerSlots.set(ip, hits); return false; }
  hits.push(now); registerSlots.set(ip, hits);
  if (registerSlots.size > 5000) for (const [k, v] of registerSlots) if (!v.some(t => now - t < 3600e3)) registerSlots.delete(k);
  return true;
}
// Tetos globais só como proteção do disco; o freio do dia a dia é por pessoa. Aviso no log (uma vez) ao passar de 70%.
const capacityWarned = new Set();
function capacity(name, used, max) {
  if (used >= max * 0.7 && !capacityWarned.has(name)) { capacityWarned.add(name); console.error(`AVISO capacidade: ${name} em ${used} de ${max} (${Math.round(used / max * 100)}%)`); }
  return used >= max;
}
const MAX_POSTS_PER_USER_DAY = () => Number(process.env.OPY_MAX_POSTS_PER_USER_DAY) || 60;
function postBudget(state, me) {
  const since = Date.now() - 864e5; let n = 0;
  for (const post of state.posts) if (post.authorId === me.id && post.createdAt >= since) n++;
  if (n >= MAX_POSTS_PER_USER_DAY()) fail(429, `Você já publicou ${n} vezes nas últimas 24 horas. Volte amanhã para publicar de novo.`);
}
// Índice id da mídia -> publicações, refeito quando a lista de publicações muda (tamanho, primeira ou última). Mídia de publicação não muda
// depois de criada; cada resultado ainda é conferido antes de ser entregue.
const mediaIndexes = new WeakMap();
// MEGA-UTAC3 A: foto anexada a comentário — quem vê a publicação vê a foto.
const commentMediaIds = comments => (comments || []).flatMap(c => (c.media || []).map(m => m.id)).filter(Boolean);
// F4 (Ronda 3): a foto de um comentário que a projeção já não mostra não é entregue — o id circulou para quem
// viu o comentário antes da exclusão e continuava a devolver 200. `hidden` é o mesmo conjunto do feedContext.
function commentMedia(state, me, id, hidden) {
  for (const p of state.posts || []) for (const c of p.comments || []) {
    if (hidden?.has(c.authorKey)) continue;
    const list = Array.isArray(c.media) ? c.media : (c.media ? [c.media] : []);
    const m = list.find(x => x && x.id === id); if (m) return visible(p, me, state) ? { kind: 'image', name: m.name || 'foto' } : null;
  }
  return null;
}
function postsWithMedia(state, id) {
  let entry = mediaIndexes.get(state.posts);
  if (!entry || entry.size !== state.posts.length || entry.first !== state.posts[0] || entry.last !== state.posts.at(-1)) {
    entry = { size: state.posts.length, first: state.posts[0], last: state.posts.at(-1), map: new Map() };
    for (const post of state.posts) for (const mid of postMediaIds(post)) { const list = entry.map.get(mid); if (list) list.push(post); else entry.map.set(mid, [post]); }
    mediaIndexes.set(state.posts, entry);
  }
  const hits = (entry.map.get(id) || []).filter(post => postMediaIds(post).includes(id));
  if (hits.length) return hits;
  const fresh = state.posts.filter(post => postMediaIds(post).includes(id));
  if (fresh.length) entry.map.set(id, fresh);
  return fresh;
}
function fail(status, message) { const error = new Error(message); error.status = status; throw error; }
function text(value, maximum, required = true) {
  if (typeof value !== 'string' || value.length > maximum || required && !value.trim()) fail(400, 'Confira o texto e o limite de caracteres.');
  return value.trim();
}
const dummyPassword = hashPassword('opy-preview-dummy-secret');
const dummyBcrypt = bcrypt.hashSync('opy-preview-dummy-secret', 10);
function sessionSecret() {
  const secret = process.env.OPY_SESSION_SECRET;
  if (!secret || secret.length < 32) fail(503, 'A comunidade está em preparação. Tente novamente em instantes.');
  return secret;
}
// Vercel e a VPS (NODE_ENV=production no Dockerfile) servem por HTTPS; o teste local em http fica sem Secure.
const secureCookie = () => process.env.VERCEL || process.env.NODE_ENV === 'production' ? '; Secure' : '';
// Quem usa o Etnias não precisa entrar de novo: a sessão ganha mais 30 dias a cada dia de uso. O token antigo segue
// válido até a própria data (o servidor confere a sessão pelo id), então pedidos simultâneos não derrubam ninguém.
async function slideSession(res, session, secret) {
  const renewed = await renewSession(session, secret);
  if (!renewed) return;
  let kept = false;
  await transact(state => {
    const item = (state.accounts || []).find(a => a.id === session.accountId)?.sessions?.find(s => s.id === session.id && s.expiresAt > Date.now());
    if (item) { item.expiresAt = Math.max(item.expiresAt, renewed.session.expiresAt); kept = true; }
  });
  if (kept) res.setHeader('Set-Cookie', cookieHeader(renewed.token));
}
function cookieHeader(token) {
  return `opy_visitor=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secureCookie()}`;
}
function accountsOf(state) {
  if (!Array.isArray(state.accounts)) state.accounts = [];
  return state.accounts;
}
function usernameOf(value) {
  // Muita gente digita o @ antes do usuário, como nas outras redes.
  const username = text(String(value || '').trim().replace(/^@+/, ''), 24).toLowerCase();
  if (!/^[a-z0-9][a-z0-9._]{2,23}$/.test(username)) fail(400, 'Use um usuário de 3 a 24 caracteres: letras, números, ponto ou _.');
  return username;
}
// Celular pode ser compartilhado (família, associação): só identifica a conta quando é de uma pessoa só e não é o @ de ninguém.
function findByIdentity(accounts, identity) {
  const direct = accounts.find(item => item.username === identity || (item.googleKey || '').toLowerCase() === identity);
  if (direct) return direct;
  const targetE164 = /^\+[1-9]\d{7,14}$/.test(identity) ? identity : (/^\d{10,11}$/.test(identity) ? legacyPhoneToE164(identity) : '');
  if (!targetE164) return undefined;
  const byPhone = accounts.filter(item => legacyPhoneToE164(item.phone) === targetE164);
  return byPhone.length === 1 ? byPhone[0] : undefined;
}
function loginIdentity(value, country = 'BR') {
  const identity = text(String(value || '').trim(), 80).toLowerCase();
  // Celular internacional (+DDI...) ou nacional (com ou sem DDD/parênteses/traços) também identifica a conta.
  if (/^[+\d][\d\s().+-]{7,20}$/.test(identity)) {
    try { return normalizePhone(identity, country).e164; } catch {}
  }
  if (!identity.includes('@') || identity.startsWith('@')) return usernameOf(identity);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(identity)) fail(400, 'Informe o usuário, o e-mail ou o celular da conta.');
  return identity;
}
function personName(value) {
  const name = text(String(value || ''), 40);
  if (name.length < 2) fail(400, 'Escreva seu nome, com pelo menos 2 caracteres.');
  return name;
}
function passwordOf(value) {
  if (typeof value !== 'string' || value.length < 8 || value.length > 72) fail(400, 'A senha precisa ter de 8 a 72 caracteres.');
  return value;
}
function googleKeyOf(value) {
  const key = text(String(value || ''), 80).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(key)) fail(400, 'Informe um e-mail válido, como nome@exemplo.com.');
  return key;
}
function phoneOf(value, country = 'BR') {
  return normalizePhone(value, country).e164;
}
const profileUrl = id => id ? `/api/media?id=${id}` : '';
function member(account) {
  return { consent: { sensitive: !!account.consent?.sensitive, location: !!account.consent?.location, terms: account.consent?.terms?.version || '' }, id: account.id, name: account.name, username: account.username, bio: account.bio || '', affiliation: account.affiliation || '', belonging: account.belonging || '', povo: account.povo || '', phone: legacyPhoneToE164(account.phone || '') || account.phone || '', country: validCountry(account.country), primaryLanguage: account.primaryLanguage || '', otherLanguages: Array.isArray(account.otherLanguages) ? account.otherLanguages : [], totpEnabled: !!(account.totp?.enabledAt || account.totp?.enabled), googleKey: account.googleKey || '',
    avatar: account.avatarUrl || profileUrl(account.avatarId), cover: account.coverUrl || profileUrl(account.coverId), photos: profilePhotosOf(account), city: account.location?.city || '', uf: account.location?.uf || '', profileVisits: account.profileVisits?.total || 0, conexao: conexaoPrefsOf(account), joinedAt: account.createdAt || 0, location: account.location ? [account.location.city, account.location.uf].filter(Boolean).join(', ') : '', verified: !!account.verified, plan: planBadge(account), role: roleOf(account), mustChangePassword: !!account.mustChangePassword, videoAutoplay: account.videoAutoplay === 'on' ? 'on' : account.videoAutoplay === 'off' ? 'off' : '', videoQuality: ['saver', 'auto', 'hd'].includes(account.videoQuality) ? account.videoQuality : 'auto', pronouns: account.pronouns || '', profileCompleteness: profileCompleteness(account) };
}
function authorKeyOf(post) {
  return post.authorId ? `id:${post.authorId}` : `name:${post.author}`;
}
function visible(post, me, state) {
  if (post.momentoHidden && post.authorId !== me.id) {
    const viewerAcc = state?.accounts?.find(a => a.id === me.id);
    if (!roleOf(viewerAcc)) return false;
  }
  if (post.audience === 'private' && post.authorId !== me.id) return false;
  if (post.guardiaoOrigin && state && post.authorId !== me.id && !guardiaoPostLiberado(state, post)) return false;
  // Publicação de Página: pública como a Página; some se ela não estiver aprovada/ativa (quem escreveu ainda vê).
  if (post.pageId && state) {
    const pg = (state.pages || []).find(p => p.id === post.pageId);
    if (post.authorId !== me.id && (!pg || !isPagePublic(pg))) return false;
    if (pg?.visibility === 'followers' && post.authorId !== me.id) {
      const acc = (state.accounts || []).find(a => a.id === me.id);
      const isFollower = (pg.followers || []).some(f => f.id === me.id);
      if (!isFollower && !pageRole(pg, acc)) return false;
    }
  }
  else if (state && post.authorId && post.authorId !== me.id && profileAccess(state, me.id, post.authorId) !== 'full') return false;
  // "Amigos": só o autor e quem tem amizade confirmada com ele.
  if (post.audience === 'friends' && post.authorId !== me.id && !(state?.friends?.['id:' + post.authorId] || []).includes('id:' + me.id)) return false;
  if (post.communityId && state) {
    if (!canViewCommunityContent(state, me, post.communityId)) return false;
    const cc = (state.communities || []).find(x => x.id === post.communityId);
    const mine = me ? `id:${me.id}` : '';
    if (post.communityVisibility === 'private' && (!mine || !cc?.members?.includes(mine))) return false;
    if (post.communityHidden && (!mine || !hasModPerm(cc, mine, 'posts_hide'))) return false;
    if (post.communityApproval === 'pending' && post.authorId !== me?.id && (!mine || !hasModPerm(cc, mine, 'posts_approve'))) return false;
  }
  return true;
}
function friendStatusOf(state, myKey, targetKey) {
  if (!targetKey || targetKey === myKey) return 'self';
  if ((state.friends?.[myKey] || []).includes(targetKey)) return 'friends';
  if ((state.friendRequests?.[myKey] || []).includes(targetKey)) return 'incoming';
  if ((state.friendRequests?.[targetKey] || []).includes(myKey)) return 'outgoing';
  return 'none';
}
const PAGE_SIZE = 30;
const plain = value => String(value || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const mapMedia = m => m ? { url: m.url || `/api/media?id=${m.id}`, kind: m.kind, name: m.name || '', ...(m.width ? { width: m.width } : {}), ...(m.height ? { height: m.height } : {}), ...(m.orientation ? { orientation: m.orientation } : {}), ...(m.parts ? { parts: m.parts } : {}), ...(m.posterId ? { poster: `/api/media?id=${m.posterId}` } : {}), ...(m.kind === 'video' && m.id && transcoding(m.id) ? { processing: true } : {}) } : null;
const personAvatar = acc => acc?.avatarUrl || profileUrl(acc?.avatarId);
const TUPAN_BOT_ID = 'tupan-papagaio-caninde';
function ensureTupanBotAccount(state) {
  if (!Array.isArray(state.accounts)) state.accounts = [];
  let bot = state.accounts.find(a => a.id === TUPAN_BOT_ID);
  if (!bot) {
    bot = {
      id: TUPAN_BOT_ID,
      name: 'Tupan · Papagaio-Canindé',
      username: 'tupan.caninde',
      avatarUrl: '/assets/opy/tupan-capa.jpg',
      verified: true,
      bio: 'Perfil oficial do jogo Tupan, Papagaio, Canindé no Etnias On-line. Acompanha partidas x1 e publica os placares da aldeia.',
      status: 'approved',
      isBot: true,
      createdAt: Date.now()
    };
    state.accounts.push(bot);
  } else {
    if (!bot.avatarUrl) bot.avatarUrl = '/assets/opy/tupan-capa.jpg';
    if (!bot.name) bot.name = 'Tupan · Papagaio-Canindé';
    bot.verified = true;
    bot.status = 'approved';
  }
  return bot;
}
// Povos já declarados na rede, para sugerir na edição do perfil (sem lista fechada: a pessoa escreve como se nomeia).
function povosOf(state) { const count = new Map(); for (const a of state.accounts || []) if (a.belonging === 'indigena' && a.povo) count.set(a.povo, (count.get(a.povo) || 0) + 1); return [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 80).map(([name]) => name); }
// Reações rápidas aos stories (como nas redes que as pessoas já usam); a resposta em texto vai pelo chat.
const storyReactions = ['❤️', '😂', '😮', '😢', '👏', '🙏'];
// F4 (Ronda 3): a mesma classe de contas que o feed esconde (exclusão pedida ou conta desativada), num sítio só —
// o feed, o /api/media e o que mais precisar. A EQUIPA (admin/moderação da rede) não é filtrada.
function hiddenKeysFor(state, me) {
  return ['admin', 'moderator'].includes(roleOf(me)) ? new Set()
    : new Set((state.accounts || []).filter(a => a.deletionRequestedAt || a.deactivatedAt).map(a => `id:${a.id}`));
}
// Contexto por requisição: tudo que a projeção de um post ou de uma pessoa precisa, calculado uma vez.
function feedContext(state, me) {
  const myKey = `id:${me.id}`;
  const communities = projectCommunities(state, me);
  return {
    myKey, communities,
    communityNames: new Map(communities.map(c => [c.id, c.name])),
    commAllowShareToFeed: state.communitiesConfig?.settings?.allowShareToFeed !== false,
    reactionIds: reactionIds(state),
    followed: new Set(Array.isArray(state.follows?.[me.id]) ? state.follows[me.id] : []),
    friends: new Set(state.friends?.[myKey] || []),
    accountsById: new Map((state.accounts || []).map(a => [a.id, a])),
    // P1-3/P2-9: contas com exclusão pedida (carência de 30 dias) OU desativadas — o texto dos dois diálogos promete
    // que perfil e comentários saem da rede. Os posts delas já não são visíveis (rules.inactive → 'none'); os
    // comentários e o nome nas reacções passam a seguir a mesma regra.
    // A EQUIPA não é filtrada: se o comentário não chega ao feed dela, também não chega o id e o botão de apagar —
    // a moderação ficava cega precisamente nas contas desativadas (medido na Ronda 2). Privacidade vale para pares.
    hiddenKeys: hiddenKeysFor(state, me)
  };
}
const avatarOfKey = (ctx, key) => String(key || '').startsWith('id:') ? personAvatar(ctx.accountsById.get(key.slice(3))) : '';
// Quem reagiu, para a linha "Você, Ana e mais 12": até 3 nomes, a própria pessoa primeiro.
function reactorNames(p, me, ctx) {
  const ids = Object.entries(p.reactions || {}).filter(([, r]) => r).map(([id]) => id);
  const names = ids.includes(me.id) ? ['você'] : [];
  // P1-3: o nome de quem pediu exclusão (ou desativou a conta) não pode aparecer nas reacções de outra pessoa.
  for (const id of ids) { if (names.length >= 3) break; if (id === me.id) continue; if (ctx.hiddenKeys?.has(`id:${id}`)) continue; const name = ctx.accountsById.get(id)?.name; if (name) names.push(name); }
  return names;
}
// @usuario no texto marca a pessoa: guarda o id (o usuário pode mudar depois). Só contas que existem, até 10 por texto.
const MENTION_RE = /(^|[^\w@.])@([a-z0-9][a-z0-9._]{2,23})/gi;
function mentionsIn(state, value, authorId) {
  const names = new Set([...String(value || '').matchAll(MENTION_RE)].map(m => m[2].toLowerCase().replace(/\.+$/, '')));
  if (!names.size) return [];
  return (state.accounts || []).filter(a => a.username && names.has(a.username) && a.id !== authorId).slice(0, 10).map(a => a.id);
}
// Para o app transformar @usuario em link de perfil: { usuario: 'id:…' } só das menções gravadas.
function mentionKeys(ids, ctx) {
  const out = {};
  for (const id of ids || []) { const u = ctx.accountsById.get(id)?.username; if (u) out[u] = `id:${id}`; }
  return out;
}
// Cópias da foto gravadas dentro da publicação (repost do arquivo, placar do Tupan): quando há conta, vale a foto atual dela.
function repostAvatar(r, state, ctx) {
  if (!r.avatar) return r.avatar;
  const key = String(r.authorKey || '');
  const conta = ctx.accountsById.get(key.startsWith('id:') ? key.slice(3) : state.posts.find(x => x.id === r.id)?.authorId);
  // Conta desativada ou em exclusão: não se mostra foto nenhuma.
  return !conta ? r.avatar : ctx.hiddenKeys.has(`id:${conta.id}`) ? '' : personAvatar(conta);
}
function projectScoreboard(sb, ctx) {
  const lado = l => { const conta = l?.userId && ctx.accountsById.get(l.userId); return conta ? { ...l, avatar: ctx.hiddenKeys.has(`id:${conta.id}`) ? '' : personAvatar(conta) } : l; };
  return sb ? { ...sb, left: lado(sb.left), right: lado(sb.right) } : null;
}
function projectPost(p, me, state, ctx) {
  const aKey = authorKeyOf(p);
  const author = ctx.accountsById.get(p.authorId);
  const page = p.pageId ? (state.pages || []).find(x => x.id === p.pageId) : null;
  // P1-3: os comentários de quem pediu exclusão saem da projecção. Uma RESPOSTA a um deles sobe para o nível do
  // post: se ficasse com o pai oculto, era órfã e a UI (que só renderiza respostas debaixo do pai) escondia o
  // texto de OUTRA pessoa — efeito colateral medido e aqui fechado.
  const comentariosOcultos = new Set((p.comments || []).filter(c => ctx.hiddenKeys.has(c.authorKey)).map(c => c.id));
  // Conta desativada volta: o repost só troca a cópia pelo aviso ao ler, sem apagar nada.
  const rep = ctx.hiddenKeys.has(p.repostOf?.authorKey) ? repostSemOriginal(p.repostOf) : p.repostOf;
  // F1 (Ronda 4): o bloco da live no feed também não nomeia o convidado que pediu exclusão/desativou a conta.
  const liveProj = projectLive(p);
  if (liveProj && p.live?.guest?.userId && ctx.hiddenKeys.has(`id:${p.live.guest.userId}`)) liveProj.guest = '';
  return {
    ...(page ? { page: { id: page.id, name: page.name, avatar: pageAvatar(page) }, ...(p.visitorPost ? { pageVisitorPost: true } : {}) } : {}),
    id: p.id, text: p.text, mentions: mentionKeys(p.mentions, ctx), author: p.author, authorKey: aKey, following: ctx.followed.has(aKey), friendStatus: friendStatusOf(state, ctx.myKey, aKey),
    origin: p.origin || 'preview', createdAt: p.createdAt, alt: p.alt || '', image: p.image || '', images: p.photos?.length > 1 ? p.photos.map(m => `/api/media?id=${m.id}`) : Array.isArray(p.images) && p.images.length > 1 ? p.images : [],
    avatar: author ? personAvatar(author) : archiveAvatar(p), verified: !!author?.verified, authorPlan: planBadge(author), attachmentMissing: !!p.attachmentMissing,
    media: mapMedia(p.media), ...(Array.isArray(p.subtitles) && p.subtitles.length ? { subtitles: p.subtitles } : {}), file: mapMedia(p.file), audio: mapMedia(p.audio), link: p.link || null, location: p.location || '', live: liveProj,
    communityId: p.communityId || '', communityName: p.communityId ? (ctx.communityNames.get(p.communityId) || p.communityName || '') : '',
    communityVisibility: p.communityVisibility || 'public', communityApproval: p.communityApproval || '', communityHidden: !!p.communityHidden,
    audience: p.audience, feeling: p.feeling || '', bgColor: p.bgColor || '', own: p.authorId === me.id,
    shares: p.shares || 0,
    repostOf: rep ? { ...rep, avatar: repostAvatar(rep, state, ctx), media: mapMedia(rep.media), file: mapMedia(rep.file), audio: mapMedia(rep.audio), images: rep.photos?.length > 1 ? rep.photos.map(m => `/api/media?id=${m.id}`) : rep.images || [], photos: undefined } : null,
    reactions: Object.fromEntries(ctx.reactionIds.map(r => [r, Object.values(p.reactions || {}).filter(v => v === r).length])), reaction: p.reactions?.[me.id] || '',
    reactedBy: reactorNames(p, me, ctx),
    // P1-3 (UTAC UX-FIX): durante os 30 dias de carência a conta continua na base (a exclusão tem de ser reversível),
    // mas os comentários dela NÃO são projectados: some o nome e o texto públicos. Cancelar a exclusão faz reaparecer.
    comments: (p.comments || []).filter(c => !comentariosOcultos.has(c.id)).map(c => ({ id: c.id, author: c.author, authorKey: c.authorKey, avatar: avatarOfKey(ctx, c.authorKey), verified: !!(c.authorKey?.startsWith('id:') && ctx.accountsById.get(c.authorKey.slice(3))?.verified), plan: c.authorKey?.startsWith('id:') ? planBadge(ctx.accountsById.get(c.authorKey.slice(3))) : null, text: c.text, media: (Array.isArray(c.media) ? c.media : (c.media ? [c.media] : [])).map(m => ({ id: m.id, kind: 'image', type: m.type || '', name: m.name || '', url: `/api/media?id=${m.id}` })), sticker: c.sticker ? { id: c.sticker.id, name: c.sticker.name, url: (c.sticker.id ? stickerById(state, c.sticker.id)?.assetUrl : '') || c.sticker.assetUrl || `/api/media?id=${c.sticker.mediaId}` } : null, mentions: mentionKeys(c.mentions, ctx), createdAt: c.createdAt, editedAt: c.editedAt || 0,
      parentId: (c.parentId && !comentariosOcultos.has(c.parentId)) ? c.parentId : '', likes: (c.likes || []).length, liked: (c.likes || []).includes(ctx.myKey), authorLiked: !!p.authorId && (c.likes || []).includes(`id:${p.authorId}`), own: c.authorKey === ctx.myKey })),
    editedAt: p.editedAt || 0, saved: (p.saves || []).includes(me.id), commentsClosed: (!!p.authorId && !canComment(state, me.id, p.authorId)) || (!!page && page.allowComments === false && !pageRole(page, ctx.accountsById.get(me.id))),
    tupanScoreboard: projectScoreboard(p.tupanScoreboard, ctx),
    turiawaraMatch: p.turiawaraMatch || null,
    guardiaoCard: p.guardiaoCard || null,
    boosted: (() => { const ab = (state.boosts || []).find(b => b.postId === p.id && b.status === 'ativo'); return ab ? { boostId: ab.id, kind: ab.kind, label: 'Postagem impulsionada' } : null; })(),
    poll: p.poll ? { options: p.poll.options, counts: p.poll.options.map((_, i) => Object.values(p.poll.votes).filter(v => v === i).length), voted: p.poll.votes[me.id] ?? null } : null
  };
}
function matchesKind(p, kind) {
  const isImage = x => x?.media?.kind === 'image' || !!x?.image;
  const isKind = (x, k) => x?.media?.kind === k;
  if (kind === 'photos') return isImage(p) || isImage(p.repostOf);
  if (kind === 'videos') return isKind(p, 'video') || isKind(p.repostOf, 'video');
  if (kind === 'audio') return isKind(p, 'audio') || !!p.audio || isKind(p.repostOf, 'audio') || !!p.repostOf?.audio;
  if (kind === 'archive_audio') return p.origin === 'legacy' || isKind(p, 'audio') || isKind(p.repostOf, 'audio');
  // Ao vivo: lives em andamento e gravações de lives. Textos / Menções: apenas publicações de texto (incluindo # e @).
  if (kind === 'live') return !!p.live;
  if (kind === 'text') return !p.media && !p.image && !p.photos?.length && !p.images?.length && !p.file && !p.audio && !p.repostOf && !p.poll && !p.live && (!!String(p.text || '').trim() || !!p.link);
  if (kind === 'documents') return isKind(p, 'file') || !!p.file || isKind(p.repostOf, 'file') || !!p.repostOf?.file;
  if (kind === 'files') return isKind(p, 'file') || !!p.file || isKind(p.repostOf, 'file') || !!p.repostOf?.file || (p.origin === 'legacy' && !isKind(p, 'audio') && !isKind(p.repostOf, 'audio'));
  return true;
}
// Filtros do feed resolvidos no servidor: a rede tem milhares de publicações, o cliente recebe só uma página.
function postMatches(p, params, me, ctx) {
  const aKey = authorKeyOf(p);
  const isFollowing = ctx.followed.has(aKey) || ctx.friends.has(aKey);
  const feed = params.get('feed') || 'news';
  if (feed === 'following' && !isFollowing) return false;
  if (feed === 'discover' && !(p.locationOnly || p.guardiaoOrigin) && (p.authorId === me.id || isFollowing)) return false;
  if (feed === 'saved' && !(p.saves || []).includes(me.id)) return false;
  if (feed === 'archive' && p.origin !== 'legacy') return false;
  const id = params.get('id'); if (id && p.id !== id) return false;
  const author = params.get('author'); if (author && (aKey !== author || p.pageId)) return false;
  const page = params.get('page'); if (page && p.pageId !== page) return false;
  const community = params.get('community');
  if (community && p.communityId !== community) return false;
  if (!community && p.communityId && ctx.commAllowShareToFeed === false) return false;
  if (!community && (p.communityVisibility === 'private' || p.communityApproval === 'pending' || p.communityHidden)) return false;
  const origin = params.get('origin'); if (origin && origin !== 'all' && (p.origin || 'preview') !== origin) return false;
  const kind = params.get('kind'); if (kind && !matchesKind(p, kind)) return false;
  // Publicações originadas do Guardião aparecem em Explorar (feed=news padrão ou feed=discover) e Localização (location),
  // ou por link direto/salvos — nunca em Seguindo ou filtros específicos, a menos que alguém reposte no próprio feed.
  if (p.locationOnly || p.guardiaoOrigin) {
    const isExplorar = (feed === 'news' || feed === 'discover') && !kind && !author && !page && !community && !params.has('location');
    if (!isExplorar && !params.has('location') && !id && feed !== 'saved') return false;
  }
  if (params.has('location')) { const q = plain(params.get('location')); if (!p.location || (q && !plain(p.location).includes(q))) return false; }
  const q = plain(params.get('q')); if (q && !plain(`${p.text} ${p.author} ${p.communityName || ''}`).includes(q)) return false;
  return true;
}
function postsPage(state, me, params, ctx = feedContext(state, me)) {
  const before = Number(params.get('before')) || Infinity;
  const beforeId = params.get('beforeId') || '';
  const limit = Math.min(50, Math.max(1, Number(params.get('limit')) || PAGE_SIZE));
  // Cursor por (createdAt, id): publicações do acervo têm precisão de segundos e podem empatar na data.
  const older = p => p.createdAt < before || (p.createdAt === before && beforeId && p.id < beforeId);
  // Silenciadas saem do feed geral, mas aparecem quando a pessoa abre o perfil, o post, uma busca ou os salvos.
  const muted = !params.get('author') && !params.get('id') && !params.get('q') && params.get('feed') !== 'saved' ? new Set(state.mutes?.[ctx.myKey] || []) : null;
  const list = state.posts.filter(p => older(p) && visible(p, me, state) && !(muted?.size && muted.has(authorKeyOf(p))) && postMatches(p, params, me, ctx))
    .sort((a, b) => b.createdAt - a.createdAt || (a.id < b.id ? 1 : -1));
  return { posts: list.slice(0, limit).map(p => projectPost(p, me, state, ctx)), hasMore: list.length > limit };
}
// UTAC 042: seguidores por pessoa, iguais para quem quer que veja, guardados até à próxima escrita. Só valem para a mesma
// versão E o mesmo objeto `follows` (o estado pode ser recarregado do disco). Versão 0 (Blob) ou ausente: conta sempre.
let seguidoresGuardados = { versao: 0, follows: null, followers: null };
function followerCounts(state) {
  const versao = store.getStateVersion?.() || 0, follows = state.follows;
  if (versao && follows && seguidoresGuardados.versao === versao && seguidoresGuardados.follows === follows) return seguidoresGuardados.followers;
  const followers = new Map();
  for (const list of Object.values(follows || {})) if (Array.isArray(list)) for (const k of list) followers.set(k, (followers.get(k) || 0) + 1);
  if (versao && follows) seguidoresGuardados = { versao, follows, followers };
  return followers;
}
function socialCounts(state, me) {
  const followers = followerCounts(state);
  // Os posts contam-se sempre por quem vê: bloqueios, perfis só para amizades e comunidades privadas mudam o número.
  const posts = new Map();
  for (const p of state.posts) if (visible(p, me, state)) { const k = authorKeyOf(p); posts.set(k, (posts.get(k) || 0) + 1); }
  return { followers, posts };
}
// Presença: última leitura autenticada de cada conta (o cliente consulta a cada 4–20 s com a aba aberta).
// shortcut: só em memória e num processo; reiniciar zera e vários servidores exigiriam um store compartilhado.
const lastSeen = new Map();
const ONLINE_MS = 90_000;
// Como nas redes conhecidas, o "online" só aparece para amizades ou quem se segue mutuamente.
function onlineFor(state, ctx, acc, me) {
  if (acc.id === me.id || !(Date.now() - (lastSeen.get(acc.id) || 0) < ONLINE_MS)) return false;
  const key = `id:${acc.id}`;
  return friendStatusOf(state, ctx.myKey, key) === 'friends' || (ctx.followed.has(key) && Array.isArray(state.follows?.[acc.id]) && state.follows[acc.id].includes(ctx.myKey));
}
function personFor(state, me, ctx, key, counts) {
  const base = { key, following: ctx.followed.has(key), followRequested: (state.followRequests?.[key] || []).includes(ctx.myKey), friendStatus: friendStatusOf(state, ctx.myKey, key), followersCount: counts.followers.get(key) || 0, followingCount: key.startsWith('id:') && Array.isArray(state.follows?.[key.slice(3)]) ? state.follows[key.slice(3)].length : 0, friendsCount: (state.friends?.[key] || []).length, postsCount: counts.posts.get(key) || 0 };
  if (key.startsWith('id:')) {
    const acc = ctx.accountsById.get(key.slice(3));
    if (!acc) return null;
    const access = profileAccess(state, me.id, acc.id);
    if (access === 'none') return null;
    // Perfil só para amizades: quem não é amizade vê o cartão (nome, foto, apresentação) e o botão de pedir amizade.
    if (access === 'limited') return { ...base, postsCount: 0, name: acc.name, username: acc.username || '', bio: acc.bio || '', affiliation: '', belonging: '', povo: '', avatar: personAvatar(acc), cover: '', joinedAt: 0, verified: !!acc.verified, own: false, locked: true };
    const cxPrefs = conexaoPrefsOf(acc);
    const cityLabel = cxPrefs.privacy.showCity !== false
      ? (cxPrefs.travelMode.active && cxPrefs.travelMode.visible ? [cxPrefs.travelMode.city, cxPrefs.travelMode.uf].filter(Boolean).join(', ')
        : (cxPrefs.privacy.useProfileCity !== false && acc.location ? [acc.location.city, acc.location.uf].filter(Boolean).join(', ') : ''))
      : '';
    const accPresence = acc.id === me.id ? (acc.availability || 'online') : presenceOf(acc);
    return { ...base, location: cityLabel, presence: accPresence, online: acc.id === me.id ? !acc.availability : (accPresence === 'online' || onlineFor(state, ctx, acc, me)), name: acc.name, username: acc.username || '', bio: acc.bio || '', affiliation: acc.affiliation || '', pronouns: acc.pronouns || '', belonging: acc.belonging || '', povo: acc.povo || '', avatar: personAvatar(acc), cover: acc.coverUrl || profileUrl(acc.coverId), photos: profilePhotosOf(acc), profileVisits: acc.profileVisits?.total || 0, conexao: { participate: cxPrefs.participate, interests: cxPrefs.interests, goals: cxPrefs.goals, availableForEvents: cxPrefs.availableForEvents, traveling: cxPrefs.travelMode.active && cxPrefs.travelMode.visible }, isFavorite: !!(state.conexaoFavorites?.[me.id]?.includes(acc.id)), isLiked: !!(state.conexaoLikes?.some(l => l.fromId === me.id && l.toId === acc.id)), joinedAt: acc.createdAt || 0, verified: !!acc.verified, plan: planBadge(acc), own: acc.id === me.id, blockedByMe: (state.chatBlocks?.[ctx.myKey] || []).includes(key) };
  }
  // Pessoa do acervo sem conta: só o nome e a foto que vieram com a publicação.
  const post = state.posts.find(p => authorKeyOf(p) === key && visible(p, me, state));
  return post ? { ...base, name: post.author, username: '', bio: '', affiliation: '', avatar: archiveAvatar(post), cover: '', joinedAt: 0, verified: false, own: false } : null;
}
// Texto de busca normalizado, guardado por conta (e refeito se o perfil mudar): sem normalizar 8 mil contas a cada tecla.
const searchText = new WeakMap();
function accountMatches(acc, q) {
  if (!q) return true;
  const raw = `${acc.name} ${acc.username || ''} ${acc.affiliation || ''} ${acc.bio || ''}`;
  let hit = searchText.get(acc);
  if (!hit || hit.raw !== raw) { hit = { raw, text: plain(raw) }; searchText.set(acc, hit); }
  return hit.text.includes(q);
}
function searchBudget(me) {
  if (tooMany('busca:' + me.id, 40, 60_000)) fail(429, 'Muitas buscas em pouco tempo. Espere alguns segundos e continue.');
  note('busca:' + me.id, 60_000);
}
// Pessoas que importam para quem está vendo: relações, autores da página e sugestões. O restante vem pela busca.
function peopleFor(state, me, ctx, pagePosts, counts) {
  const keys = new Set([ctx.myKey, ...ctx.friends, ...(state.friendRequests?.[ctx.myKey] || []), ...ctx.followed]);
  for (const [k, list] of Object.entries(state.friendRequests || {})) if (Array.isArray(list) && list.includes(ctx.myKey)) keys.add(k);
  for (const p of pagePosts) keys.add(p.authorKey);
  // Sugestões com motivo: quem divide comunidade comigo ou é amizade de amizade vem antes de quem só é popular.
  const reasons = new Map();
  for (const c of ctx.communities) if (c.joined) for (const m of c.members || []) if (!reasons.has(m.key)) reasons.set(m.key, `Na comunidade ${c.name}`);
  // F2 (Ronda 3): a razão da sugestão («Amizade de X») nomeia uma pessoa — nem o intermediário nem o sugerido
  // podem ser contas em exclusão/desativadas. Sem isto o nome dela voltava ao diretório por uma frase.
  for (const f of ctx.friends) { if (ctx.hiddenKeys?.has(f)) continue; const friend = ctx.accountsById.get(f.slice(3)); if (friend) for (const k of state.friends?.[f] || []) if (!reasons.has(k) && !ctx.hiddenKeys?.has(k)) reasons.set(k, `Amizade de ${friend.name}`); }
  const followers = a => counts.followers.get(`id:${a.id}`) || 0;
  const featured = new Set((state.accounts || []).filter(a => planOf(a).destaque));
  for (const a of featured) if (!reasons.has(`id:${a.id}`)) reasons.set(`id:${a.id}`, 'Membro em destaque');
  const dismissed = new Set(state.dismissedSuggestions?.[me.id] || []);
  const suggestions = (state.accounts || []).filter(a => a.id !== me.id && !keys.has(`id:${a.id}`) && !dismissed.has(`id:${a.id}`) && (a.avatarUrl || a.avatarId) && !isSuspended(a) && !isInactive(state, a.id) && !isBlockedPair(state, ctx.myKey, `id:${a.id}`))
    // UTAC 042: destaque, motivo e seguidores calculados uma vez por conta, e não em cada comparação da ordenação.
    .map(a => ({ a, destaque: Number(featured.has(a)), motivo: Number(reasons.has(`id:${a.id}`)), seguidores: followers(a) }))
    .sort((x, y) => y.destaque - x.destaque || y.motivo - x.motivo || y.seguidores - x.seguidores).slice(0, 12).map(x => x.a);
  const suggested = new Map(suggestions.map(a => [`id:${a.id}`, reasons.get(`id:${a.id}`) || 'Popular na rede']));
  for (const key of suggested.keys()) keys.add(key);
  return [...keys].map(key => { const person = personFor(state, me, ctx, key, counts); if (person && suggested.has(key)) { person.suggested = true; person.reason = suggested.get(key); } return person; }).filter(Boolean);
}
// Notificações agregadas por publicação, como nas redes que as pessoas já usam.
// shortcut: reações e seguidores antigos não têm data gravada (entram pela data da publicação ou do evento de seguir); gravar datas em todas as reações quando houver banco relacional (Fase 3).
function notificationItems(state, me, ctx) {
  const mineAcc = ctx.accountsById.get(me.id);
  const seenAt = mineAcc?.notificationsSeenAt || 0;
  const readMap = mineAcc?.notificationsReadMap && typeof mineAcc.notificationsReadMap === 'object' ? mineAcc.notificationsReadMap : {};
  const dismissedMap = mineAcc?.notificationsDismissedMap && typeof mineAcc.notificationsDismissedMap === 'object' ? mineAcc.notificationsDismissedMap : {};
  const nameOf = key => ctx.accountsById.get(String(key).slice(3))?.name || 'Alguém';
  const uidOf = key => String(key || '').startsWith('id:') ? String(key).slice(3) : '';
  const others = names => names.length <= 1 ? names[0] || 'Alguém' : names.length === 2 ? `${names[0]} e ${names[1]}` : `${names[0]} e mais ${names.length - 1}`;
  const excerpt = p => (p.text || '').replace(/\s+/g, ' ').trim().slice(0, 60) || (p.media ? 'sua foto' : 'sua publicação');
  const now = Date.now();
  const items = [];
  const pgNotif = profileGateNotification(mineAcc);
  if (pgNotif) items.push(pgNotif);
  // (release) P1-3: notificações são projecção pública — contas em exclusão não aparecem; a equipa vê tudo
  // (hiddenKeys vazio). Reposto no merge 038.1a: os usos ficaram sem as definições.
  const naoOculto = key => !ctx.hiddenKeys?.has(key);
  const comentarios = p => (p.comments || []).filter(c => naoOculto(c.authorKey));
  // P1-3 (UTAC UX-FIX, Ronda 2): as notificações também são projecção pública. Sem este filtro, o nome e o TEXTO
  // de um comentário (ou o nome numa reacção, num pedido de amizade ou numa live) de quem pediu exclusão
  // continuavam a chegar a terceiros pelo sino — a fuga que o feed já não mostrava. A equipa não é filtrada
  // (ctx.hiddenKeys vazio), para a moderação manter o rasto.
  for (const k of state.friendRequests?.[ctx.myKey] || []) if (naoOculto(k)) items.push({ id: `friend:${k}`, kind: 'friend', key: k, actor_user_id: uidOf(k), destination_type: 'profile', destination_id: k, text: `${nameOf(k)} enviou uma solicitação de amizade.`, avatar: avatarOfKey(ctx, k), href: `/perfil/?u=${encodeURIComponent(k)}`, createdAt: now, actionable: true });
  for (const k of state.followRequests?.[ctx.myKey] || []) if (naoOculto(k)) items.push({ id: `follow-req:${k}`, kind: 'follow_request', key: k, actor_user_id: uidOf(k), destination_type: 'settings', destination_id: 'seguidores', text: `${nameOf(k)} pediu para seguir você.`, avatar: avatarOfKey(ctx, k), href: '/configuracoes/#seguidores', createdAt: now, actionable: true });
  for (const c of ctx.communities) {
    if (c.invited) items.push({ id: `invite:${c.id}`, kind: 'invite', communityId: c.id, destination_type: 'community', destination_id: c.id, text: `Você foi convidada(o) para a comunidade "${c.name}".`, href: `/grupos/?c=${encodeURIComponent(c.id)}`, createdAt: now, actionable: true });
    if (c.canModerate && c.pendingRequests?.length) items.push({ id: `pending:${c.id}`, kind: 'pending', communityId: c.id, destination_type: 'community', destination_id: c.id, text: `${c.pendingRequests.length} ${c.pendingRequests.length === 1 ? 'pedido de entrada pendente' : 'pedidos de entrada pendentes'} em "${c.name}".`, href: `/grupos/?c=${encodeURIComponent(c.id)}`, createdAt: now, actionable: true });
  }
  const pwAt = mineAcc?.passwordChangedAt;
  for (const ev of mineAcc?.securityEvents || []) if (now - ev.at < 30 * 864e5) items.push({ id: `access:${ev.at}`, kind: 'security', destination_type: 'settings', destination_id: 'seguranca', text: `Novo acesso à sua conta pelo ${ev.device}. Se não foi você, troque a senha e saia desse aparelho.`, href: '/configuracoes/#seguranca', createdAt: ev.at });
  if (pwAt && now - pwAt < 30 * 864e5) items.push({ id: `password:${pwAt}`, kind: 'security', destination_type: 'settings', destination_id: 'seguranca', text: 'Sua senha foi alterada. Se não foi você, fale com a equipe Etnias agora.', href: '/configuracoes/#seguranca', createdAt: pwAt });
  for (const a of state.announcements || []) {
    if (!a.endedAt && a.until > now) items.push({ id: `platform:${a.id}`, kind: 'platform', destination_type: 'announcement', destination_id: a.id, text: `${a.title ? a.title + ' — ' : ''}${a.text || ''}`.slice(0, 140), preview: (a.text || '').slice(0, 80), avatar: '', href: a.link || `/#comunicado-${encodeURIComponent(a.id)}`, createdAt: a.createdAt || now });
  }
  for (const tn of state.tupanNotifications || []) {
    if (now - (tn.createdAt || 0) < 7 * 864e5) items.push({ id: `tupan:${tn.id}`, kind: 'tupan_match', actor_user_id: TUPAN_BOT_ID, post_id: tn.postId || '', destination_type: 'post', destination_id: tn.postId || '', text: tn.text, preview: tn.preview || '', avatar: '/assets/opy/tupan-capa.jpg', href: tn.href || '/jogos/', createdAt: tn.createdAt || now });
  }
  for (const ev of (state.followEvents || [])) if (ev.to === ctx.myKey && profileAccess(state, me.id, ev.from) !== 'none') items.push({ id: `follow:${ev.from}:${ev.at}`, kind: 'follow', key: `id:${ev.from}`, actor_user_id: ev.from, destination_type: 'profile', destination_id: `id:${ev.from}`, following: ctx.followed.has(`id:${ev.from}`), canFollow: true, text: `${nameOf(`id:${ev.from}`)} começou a seguir você.`, avatar: avatarOfKey(ctx, `id:${ev.from}`), href: `/perfil/?u=${encodeURIComponent(`id:${ev.from}`)}`, createdAt: ev.at });
  for (const s of state.stories || []) {
    if (s.authorId !== me.id || s.expiresAt <= now) continue;
    const entries = Object.entries(s.reactions || {}).filter(([id, rx]) => rx && id !== me.id && ctx.accountsById.has(id) && !isBlockedPair(state, ctx.myKey, `id:${id}`));
    if (!entries.length) continue;
    const times = s.reactionTimes || {};
    entries.sort((a, b) => (times[b[0]] || s.createdAt) - (times[a[0]] || s.createdAt));
    const [lastId, lastRx] = entries[0];
    const names = entries.map(([id]) => nameOf(`id:${id}`));
    const summary = others(names.slice(0, 2).concat(names.length > 2 ? Array(names.length - 2).fill('') : []));
    const storyPreview = (s.text || '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'seu Momento';
    items.push({ id: `story-react:${s.id}`, kind: 'story_react', actor_user_id: lastId, story_id: s.id, destination_type: 'story', destination_id: s.id, text: `${summary} ${entries.length === 1 ? `reagiu (${lastRx})` : 'reagiram'} ao seu Momento.`, preview: storyPreview, avatar: avatarOfKey(ctx, `id:${lastId}`), href: `/#story-${encodeURIComponent(s.id)}`, createdAt: times[lastId] || s.createdAt });
  }
  for (const p of state.posts) if (p.live && !p.live.endedAt && naoOculto(authorKeyOf(p)) && visible(p, me, state) && p.authorId !== me.id && ctx.followed.has(authorKeyOf(p))) items.push({ id: `live:${p.id}`, kind: 'live', actor_user_id: p.authorId, post_id: p.id, live_id: p.id, destination_type: 'live', destination_id: p.id, text: `${p.author} está ao vivo agora.`, preview: excerpt(p), avatar: avatarOfKey(ctx, authorKeyOf(p)), href: `/#post-${p.id}`, createdAt: p.live.startedAt });
  for (const p of state.posts) if (p.live && !p.live.endedAt && naoOculto(authorKeyOf(p)) && visible(p, me, state) && p.live.invites?.[me.id]?.status === 'pending') items.push({ id: `live-invite:${p.id}`, kind: 'live_invite', actor_user_id: p.authorId, post_id: p.id, live_id: p.id, destination_type: 'live_invite', destination_id: p.id, text: `${p.author} convidou você para participar da live.`, preview: excerpt(p), avatar: avatarOfKey(ctx, authorKeyOf(p)), href: `/#post-${p.id}`, createdAt: p.live.invites[me.id].at, actionable: true });
  for (const p of state.posts) {
    const mentioned = p.mentions?.includes(me.id);
    const mentionComment = comentarios(p).filter(c => c.mentions?.includes(me.id)).at(-1);
    if ((mentioned || mentionComment) && visible(p, me, state)) {
      if (mentioned) items.push({ id: `mention:${p.id}`, kind: 'mention', actor_user_id: p.authorId, post_id: p.id, destination_type: 'post', destination_id: p.id, text: `${p.author} mencionou você: "${excerpt(p)}"`, preview: excerpt(p), avatar: avatarOfKey(ctx, authorKeyOf(p)), href: `/#post-${p.id}`, createdAt: p.createdAt });
      if (mentionComment) items.push({ id: `mention-comment:${p.id}`, kind: 'mention', actor_user_id: uidOf(mentionComment.authorKey), post_id: p.id, comment_id: mentionComment.id, destination_type: 'comment', destination_id: mentionComment.id, text: `${nameOf(mentionComment.authorKey)} mencionou você em um comentário: "${mentionComment.text.slice(0, 80)}"`, preview: excerpt(p), avatar: avatarOfKey(ctx, mentionComment.authorKey), href: `/#post-${p.id}?comment=${encodeURIComponent(mentionComment.id)}`, createdAt: mentionComment.createdAt });
    }
    if (p.authorId !== me.id && !(p.comments || []).some(c => c.authorKey === ctx.myKey)) continue;
    if (!visible(p, me, state)) continue;
    const href = `/#post-${p.id}`;
    const postExcerpt = excerpt(p);
    if (p.authorId === me.id) {
      const reactors = Object.entries(p.reactions || {}).filter(([id, r]) => r && id !== me.id && naoOculto(`id:${id}`)).map(([id]) => `id:${id}`);
      if (reactors.length) items.push({ id: `react:${p.id}`, kind: 'react', actor_user_id: uidOf(reactors[0]), post_id: p.id, destination_type: 'post', destination_id: p.id, text: `${others(reactors.slice(0, 2).map(nameOf).concat(reactors.length > 2 ? Array(reactors.length - 2).fill('') : []))} ${reactors.length === 1 ? 'reagiu' : 'reagiram'} a "${postExcerpt}".`, preview: postExcerpt, avatar: avatarOfKey(ctx, reactors[0]), href, createdAt: p.reactedAt || p.createdAt });
      const comments = comentarios(p).filter(c => c.authorKey !== ctx.myKey);
      if (comments.length) {
        const last = comments.at(-1);
        const authors = [...new Set(comments.map(c => c.authorKey))];
        const cHref = `/#post-${p.id}?comment=${encodeURIComponent(last.id)}`;
        items.push({ id: `comment:${p.id}`, kind: 'comment', actor_user_id: uidOf(last.authorKey), post_id: p.id, comment_id: last.id, ...(last.parentId ? { reply_id: last.id } : {}), destination_type: last.parentId ? 'reply' : 'comment', destination_id: last.id, text: `${others(authors.slice(0, 2).map(nameOf).concat(authors.length > 2 ? Array(authors.length - 2).fill('') : []))} ${authors.length === 1 ? 'comentou' : 'comentaram'}: "${last.text.slice(0, 80)}"`, preview: postExcerpt, avatar: avatarOfKey(ctx, last.authorKey), href: cHref, createdAt: last.createdAt });
      }
    } else {
      const mine = new Set(comentarios(p).filter(c => c.authorKey === ctx.myKey).map(c => c.id));
      const myThreads = new Set(comentarios(p).filter(c => c.authorKey === ctx.myKey && c.parentId).map(c => c.parentId));
      const replies = comentarios(p).filter(c => c.parentId && (mine.has(c.parentId) || myThreads.has(c.parentId)) && c.authorKey !== ctx.myKey);
      if (replies.length) {
        const last = replies.at(-1);
        const rHref = `/#post-${p.id}?comment=${encodeURIComponent(last.id)}`;
        const direct = mine.has(last.parentId);
        items.push({ id: `reply:${p.id}`, kind: 'reply', actor_user_id: uidOf(last.authorKey), post_id: p.id, comment_id: last.parentId, reply_id: last.id, destination_type: 'reply', destination_id: last.id, text: `${nameOf(last.authorKey)} ${direct ? 'respondeu seu comentário' : 'respondeu na conversa'}: "${last.text.slice(0, 80)}"`, preview: postExcerpt, avatar: avatarOfKey(ctx, last.authorKey), href: rHref, createdAt: last.createdAt });
      }
    }
  }
  for (const pn of state.pageNotices || []) {
    if (pn.userId !== me.id) continue;
    items.push({ id: `page:${pn.id}`, kind: 'page', destination_type: 'page', destination_id: pn.id, text: `${pn.title} — ${pn.body}`, avatar: '', href: pn.href || '/paginas/', createdAt: pn.createdAt });
  }
  for (const bn of state.blogNotices || []) {
    if (bn.userId !== me.id) continue;
    items.push({ id: `blog:${bn.id}`, kind: 'blog', destination_type: 'blog', destination_id: bn.id, text: `${bn.title} — ${bn.body}`, avatar: '', href: bn.href || '/blogs/', createdAt: bn.createdAt });
  }
  for (const cn of conexaoMaracaItems(state, me, ctx)) items.push(cn);
  for (const mn of marketMaracaItems(state, me)) items.push(mn);
  for (const en of eventsMaracaItems(state, me)) items.push(en);
  for (const jn of jobsMaracaItems(state, me)) items.push(jn);
  for (const coln of coletaMaracaItems(state, me)) items.push(coln);
  for (const gn of guardiaoMaracaItems(state, me.id)) items.push(gn);
  for (const fn of fotogravosMaracaItems(state, me.id)) items.push(fn);
  for (const payn of paymentsMaracaItems(state, me)) items.push(payn);
  for (const shn of shippingMaracaItems(state, me)) items.push(shn);
  for (const cn of state.communityNotices || []) {
    if (cn.userId !== me.id) continue;
    items.push({ id: `comm:${cn.id}`, kind: 'community', destination_type: 'community', destination_id: cn.id, text: `${cn.title} — ${cn.body}`, avatar: '', href: cn.href || '/grupos/', createdAt: cn.createdAt });
  }
  const deduped = [];
  const seenIds = new Set();
  for (const it of items) {
    if (!it || seenIds.has(it.id)) continue;
    const dismissedAt = dismissedMap[it.id];
    if (dismissedAt && (it.actionable || !it.createdAt || it.createdAt <= dismissedAt)) continue;
    seenIds.add(it.id);
    deduped.push(it);
  }
  deduped.sort((a, b) => Number(!!b.actionable) - Number(!!a.actionable) || b.createdAt - a.createdAt);
  return deduped.filter(i => i.actionable || wantsNotice(mineAcc, i.kind)).slice(0, 60).map(i => {
    const readAt = i.actionable ? null : (readMap[i.id] || (i.createdAt <= seenAt ? seenAt : null));
    const unread = !!i.actionable || !readAt;
    return {
      ...i,
      notification_id: i.id,
      notification_type: i.kind,
      target_user_id: me.id,
      created_at: i.createdAt,
      read_at: readAt,
      unread
    };
  });
}
// Quem reagiu a uma publicação (ao tocar no número de reações), 40 por vez, com o vínculo de quem está vendo.
function reactorsView(state, me, params) {
  const post = state.posts.find(p => p.id === params.get('postId'));
  if (!post || !visible(post, me, state)) fail(404, 'Publicação não encontrada.');
  const ctx = feedContext(state, me);
  const all = Object.entries(post.reactions || {}).filter(([id, r]) => r && ctx.accountsById.has(id) && !isBlockedPair(state, ctx.myKey, `id:${id}`));
  const offset = Math.max(0, Number(params.get('offset')) || 0);
  const people = all.slice(offset, offset + 40).map(([id, reaction]) => {
    const acc = ctx.accountsById.get(id), key = `id:${id}`;
    return { key, name: acc.name, username: acc.username || '', avatar: personAvatar(acc), verified: !!acc.verified, reaction, me: id === me.id, following: ctx.followed.has(key), friendStatus: friendStatusOf(state, ctx.myKey, key) };
  });
  return { total: all.length, people, hasMore: offset + 40 < all.length };
}
function searchView(state, me, params) {
  const ctx = feedContext(state, me);
  const counts = socialCounts(state, me);
  const q = plain(params.get('q')).slice(0, 80);
  const exclude = params.get('excludeCommunity') ? new Set((state.communities || []).find(c => c.id === params.get('excludeCommunity'))?.members || []) : null;
  const allowEmpty = params.get('mentions') === '1';
  const people = q || exclude || allowEmpty ? (state.accounts || []).filter(a => !isSuspended(a) && !isInactive(state, a.id) && !isBlockedPair(state, ctx.myKey, `id:${a.id}`) && (!q || accountMatches(a, q)) && !(exclude && exclude.has(`id:${a.id}`)))
    .sort((a, b) => (counts.followers.get(`id:${b.id}`) || 0) - (counts.followers.get(`id:${a.id}`) || 0)).slice(0, 20).map(a => personFor(state, me, ctx, `id:${a.id}`, counts)).filter(Boolean) : [];
  const posts = q ? postsPage(state, me, new URLSearchParams({ q, limit: '30' }), ctx) : { posts: [], hasMore: false };
  const blogHits = q ? searchBlogs(state, me.id, q) : { blogs: [], articles: [] };
  const eventsHits = q ? searchEvents(state, me, q) : [];
  const jobsHits = q ? searchJobs(state, me, q) : [];
  const coletaHits = q ? searchColeta(state, me, q) : [];
  return { people, posts: posts.posts, postsHasMore: posts.hasMore, blogs: blogHits.blogs, blogArticles: blogHits.articles, events: eventsHits, jobs: jobsHits, coletas: coletaHits };
}
function profileView(state, me, params) {
  const ctx = feedContext(state, me);
  const key = String(params.get('key') || '');
  const person = /^(id:[a-f0-9-]{36}|name:.{1,80})$/.test(key) ? personFor(state, me, ctx, key, socialCounts(state, me)) : null;
  if (!person) fail(404, 'Pessoa não encontrada.');
  const page = postsPage(state, me, new URLSearchParams({ author: key, before: params.get('before') || '', beforeId: params.get('beforeId') || '' }), ctx);
  // Comunidades em que a pessoa participa (nome, categoria e nº de membros). Só aparecem as públicas e as que quem vê também integra
  // ou modera; perfil de pessoa bloqueada ou restrito a amizades já não chega até aqui.
  const myKey = `id:${me.id}`;
  const communities = !person.locked && key.startsWith('id:')
    ? ensureCommunities(state).filter(c => c.members.includes(key) && (c.visibility === 'public' || c.members.includes(myKey) || (c.admins || []).includes(myKey) || (c.moderators || []).includes(myKey)))
      .map(c => { const proj = ctx.communities.find(x => x.id === c.id); return { id: c.id, name: c.name, category: c.category, visibility: c.visibility, membersCount: proj ? proj.membersCount : c.members.length }; }).sort((x, y) => y.membersCount - x.membersCount)
    : [];
  const blog = !person.locked && key.startsWith('id:') ? authorBlogForProfile(state, me.id, key.slice(3)) : null;
  const targetAcc = !person.locked && key.startsWith('id:') ? ctx.accountsById.get(key.slice(3)) : null;
  const professional = targetAcc ? professionalProfileFor(state, ctx.accountsById.get(me.id), targetAcc) : null;
  const gamificacao = targetAcc ? userGamificationView(state, targetAcc, targetAcc.id === me.id) : null;
  return { person, posts: page.posts, hasMore: page.hasMore, communities, blog, professional, gamificacao };
}
function snapshot(state, me) {
  const myKey = `id:${me.id}`;
  const ctx = feedContext(state, me);
  const communities = ctx.communities;
  const page = postsPage(state, me, new URLSearchParams(), ctx);
  const pick = sponsoredFor(state, me, new Set(page.posts.map(p => p.id)), p => visible(p, me, state));
  const tag = pick ? { boostId: pick.boostId, label: pick.label, test: pick.test } : null;
  const sponsored = pick && !pick.inPage ? { ...projectPost(pick.post, me, state, ctx), sponsored: tag } : null;
  const posts = page.posts;
  const directory = peopleFor(state, me, ctx, posts, socialCounts(state, me));
  // F3 (Ronda 3): o snapshot levava nome e texto da conta em exclusão/desativada ('fromName', 'text'). A equipa
  // continua a ver tudo (hiddenKeys vazio); para os pares a mensagem dela não entra na projeção.
  const dms = (Array.isArray(state.dms) ? state.dms : []).filter(m => !m.toKey.startsWith('group:') && !m.hiddenFor?.includes(myKey) && (m.fromKey === myKey || m.toKey === myKey) && (m.fromKey === myKey || !ctx.hiddenKeys?.has(m.fromKey))).slice(-30).map(m => ({ id:m.id, fromKey:m.fromKey, fromName: ctx.hiddenKeys?.has(m.fromKey) ? '' : m.fromName, toKey:m.toKey, text:m.deleted ? '' : m.text, createdAt:m.createdAt }));
  const saberes = Object.fromEntries(saberTracks.map(id => {
    const list = Array.isArray(state.saberes?.[id]) ? state.saberes[id] : [];
    return [id, { enrolled: list.includes(me.id), count: list.length }];
  }));
  const music = Object.fromEntries(musicTracks.map(id => {
    const list = Array.isArray(state.musicLikes?.[id]) ? state.musicLikes[id] : [];
    return [id, { liked: list.includes(me.id), count: list.length }];
  }));
  const submissions = (Array.isArray(state.submissions) ? state.submissions : [])
    .filter(s => s.audience !== 'private' || s.authorId === me.id)
    .map(s => ({
      id: s.id, module: s.module, protocol: s.protocol, category: s.category,
      community: s.community, title: s.title, details: s.details,
      audience: s.audience, author: s.author, own: s.authorId === me.id, createdAt: s.createdAt
    }));
  const etnia = (Array.isArray(state.etnia?.[me.id]) ? state.etnia[me.id] : []).map(item => ({
    role: item.role, text: item.text, sourceTitle: item.sourceTitle || '', revised: item.revised || '', at: item.createdAt
  }));
  // Stories seguem as mesmas regras de visibilidade do perfil (bloqueio, conta desativada, perfil só para amizades).
  const stories = (state.stories || []).filter(item => item.expiresAt > Date.now() && (!item.authorId || (profileAccess(state, me.id, item.authorId) === 'full' && canSeeStory(state, me.id, item.authorId)))).map(item => {
    // P1-3 (Ronda 2): quem viu e quem reagiu também eram nomes/contagens de conta em exclusão projectados para o
    const oculto = k => ctx.hiddenKeys?.has(`id:${k}`);
    const own = item.authorId === me.id, given = Object.entries(item.reactions || {}).filter(([id]) => !oculto(id)).map(([, r]) => r), viewerIds = Object.keys(item.views || {}).filter(id => !oculto(id));
    return { id: item.id, author: item.author, authorKey: item.authorId ? `id:${item.authorId}` : `name:${item.author}`, avatar: personAvatar(ctx.accountsById.get(item.authorId)), text: item.text, createdAt: item.createdAt, expiresAt: item.expiresAt, own, media: item.media ? { url: `/api/media?id=${item.media.id}`, kind: item.media.kind, name: item.media.name } : null,
      reactions: storyReactions.map(r => [r, given.filter(v => v === r).length]).filter(([, n]) => n), reaction: item.reactions?.[me.id] || '', canReply: !item.authorId || canReplyStory(state, me.id, item.authorId),
      // Quem viu só aparece para quem publicou.
      views: own ? viewerIds.length : 0, viewers: own ? viewerIds.slice(-10).reverse().map(id => ctx.accountsById.get(id)?.name).filter(Boolean) : [],
      viewerProfiles: own ? viewerIds.slice(-20).reverse().map(id => { const a = ctx.accountsById.get(id); return a ? { key: `id:${a.id}`, name: a.name, avatar: personAvatar(a) } : null; }).filter(Boolean) : [] };
  });
  const chatView = chatSnapshot(state, me);
  const unreadChatCount = (chatView.conversations || []).reduce((sum, c) => sum + (c.unread || 0), 0) + (chatView.invitations || []).length + (chatView.requests || []).length;
  const primaryGroup = communities.find(c => c.id === 'avaliacao-casa-opy');
  if (pick?.inPage) { const inPage = posts.find(p => p.id === pick.post.id); if (inPage) inPage.sponsored = tag; }
  const presence = presenceMap(new Set([myKey, ...posts.map(p => p.authorKey), ...posts.flatMap(p => (p.comments || []).map(c => c.authorKey)), ...(directory || []).map(d => d.key), ...(chatView.conversations || []).map(c => c.key)]), ctx.accountsById);
  const activeLvl = effectiveLevel(state, ctx.accountsById.get(me.id));
  const grInfo = getGuardiaoRole(state, ctx.accountsById.get(me.id));
  const guardiaoRole = grInfo?.isActive ? { role: grInfo.role, canModerate: !!(grInfo.isGeneralAdmin || grInfo.role === 'lideranca' || grInfo.role === 'moderador'), povoNome: grInfo.gestor?.povoNome || '' } : null;
  const canManageFotografos = isFotogravosAdmin(state, ctx.accountsById.get(me.id));
  const mCfg = momentosConfigOf(state);
  return { presence, me: { ...me, role: activeLvl || me.role, guardiaoRole, canManageFotografos, availability: (ctx.accountsById.get(me.id)?.availability) || '', muted: state.mutes?.[myKey] || [] }, mediaLimits: { maxVideoMb: mCfg.maxSizeMb, maxVideoSeconds: mCfg.maxSeconds, maxImageMb: mCfg.maxImageSizeMb, maxResolution: mCfg.maxResolution, maxUploadsPerUser: mCfg.maxUploadsPerUser, chunkSizeBytes: DEFAULT_CHUNK_BYTES }, reactionSet: reactionSet(state), reactionAll: reactionConfig(state).map(r => ({ id: r.id, label: r.label, category: r.category || 'Etnias', ...(r.mediaId ? { mediaId: r.mediaId } : {}), ...(r.assetUrl ? { assetUrl: r.assetUrl } : {}) })), usernameInfo: usernameInfo((state.accounts || []).find(a => a.id === me.id) || {}, state), i18n: i18nFor(state, (state.accounts || []).find(a => a.id === me.id)), announcements: announcementsFor(state, me), feedCampaigns: feedCampaignsFor(state), posts, postsHasMore: page.hasMore, stories, dms, directory, communities, unreadChatCount, unreadNotifications: notificationItems(state, me, ctx).filter(i => i.unread).length, pushPublicKey: pushPublicKey(), liveEnabled: liveEnabled(), lives: liveNow(state, me), povos: povosOf(state), sponsored, group: { joined: primaryGroup ? primaryGroup.joined : !!state.interests[me.id], count: primaryGroup ? primaryGroup.membersCount : Object.values(state.interests).filter(Boolean).length }, saberes, music, submissions, etnia, iaraTickets: iaraTickets(state, me.id),
    myPages: postablePages(state, (state.accounts || []).find(a => a.id === me.id)),
    soundsRuntime: soundsRuntimeView(state, (state.accounts || []).find(a => a.id === me.id)),
    rail: { events: upcomingEvents(state), saberes: (saberesView(state, me, new URLSearchParams()).trilhas || []).slice(0, 3).map(t => ({ id: t.id, title: t.title, povo: t.povo || '', cover: t.cover, lessonsCount: t.lessonsCount })) } };
}
function pdfAt(bytes) {
  const bom = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? 3 : 0;
  let index = bom;
  while (index < Math.min(bytes.length, bom + 8) && [0x20, 0x09, 0x0a, 0x0d].includes(bytes[index])) index += 1;
  return bytes.subarray(index, index + 5).toString() === '%PDF-';
}
// Vídeos grandes (até 2 GB) entram pelo upload fragmentado (/api/uploads/*); inline base64 mantém teto de 40 MB e imagens até 30 MB.
export const MAX_VIDEO_BYTES = 40 * 1024 * 1024;
export const MAX_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_AUDIO_BYTES = 8 * 1024 * 1024;
export const MAX_BODY_CHARS = Math.ceil(MAX_VIDEO_BYTES * 4 / 3) + 1024 * 1024;
const cofreAte = (session, account) => Number((account?.sessions || []).find(s => s.id === session?.id)?.guardiaoUnlockedUntil || 0);
// A página do Guardião segue o mesmo cofre do painel: trancado, a fila da curadoria não viaja (as contagens sim).
function applyCofrePagina(view, session, account) {
  if (!view?.isAdmin) return view;
  view.vaultUnlocked = cofreAte(session, account) > Date.now();
  view.hasTotp = !!account?.totp?.secret;
  if (!view.vaultUnlocked) view.allDenuncias = [];
  return view;
}
function applyGuardiaoVault(ga, session, account) {
  if (!ga || typeof ga !== 'object') return ga;
  const until = cofreAte(session, account);
  const unlocked = until > Date.now();
  ga.vaultUnlocked = unlocked;
  ga.vaultUnlockedUntil = unlocked ? until : 0;
  ga.hasTotp = !!account?.totp?.secret;
  if (!unlocked) {
    ga.denuncias = [];
    ga.audit = [];
  }
  return ga;
}

function mediaInput(value) {
  if (!value) return null;
  if (typeof value.data !== 'string' || value.data.length > Math.ceil(MAX_VIDEO_BYTES * 4 / 3) + 200) fail(413, `Escolha um vídeo de até ${MAX_VIDEO_BYTES / 1048576} MB.`);
  const match = value.data.match(/^data:([^;,]+)?(?:;[^;,]*)*;base64,([a-zA-Z0-9+/=\r\n]+)$/);
  if (!match) fail(400, 'Formato de arquivo não suportado.');
  const bytes = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
  if (!bytes.length || bytes.length > MAX_VIDEO_BYTES) fail(413, `Escolha um vídeo de até ${MAX_VIDEO_BYTES / 1048576} MB.`);
  const name = text(value.name || 'Anexo', 120).replace(/[\r\n"<>]/g, '');
  const ext = (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '').toLowerCase();
  let type = (match[1] || '').toLowerCase();
  if (type === 'image/jpg') type = 'image/jpeg';
  else if (type === 'audio/mp3') type = 'audio/mpeg';
  else if (type === 'audio/x-m4a' || type === 'audio/mp4a-latm') type = 'audio/mp4';
  else if (type === 'audio/x-wav') type = 'audio/wav';
  else if (type === 'audio/x-aac') type = 'audio/aac';
  const hex = bytes.subarray(0, 16).toString('hex');
  const zip = bytes.subarray(0, 2).toString() === 'PK';
  const ole = hex.startsWith('d0cf11e0a1b11ae1');
  const generic = type === '' || type === 'application/octet-stream' || type === 'application/x-pdf' || type === 'application/zip' || type === 'application/x-zip-compressed' || type === 'application/x-download';
  if (generic || (ext === 'pdf' && pdfAt(bytes)) || (ext === 'docx' && zip) || (ext === 'doc' && ole) || (ext === 'txt' && !bytes.includes(0))) {
    if (pdfAt(bytes)) type = 'application/pdf';
    else if (ext === 'txt' && !bytes.includes(0)) type = 'text/plain';
    else if (ext === 'docx' && zip) type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    else if (ext === 'doc' && ole) type = 'application/msword';
    else if (ext === 'png' && hex.startsWith('89504e470d0a1a0a')) type = 'image/png';
    else if ((ext === 'jpg' || ext === 'jpeg') && hex.startsWith('ffd8ff')) type = 'image/jpeg';
    else if (ext === 'gif' && bytes.subarray(0, 3).toString() === 'GIF') type = 'image/gif';
    else if (ext === 'webp' && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') type = 'image/webp';
    else if ((ext === 'mp4' || ext === 'm4a' || ext === 'mov') && bytes.subarray(4, 8).toString() === 'ftyp') type = ext === 'm4a' ? 'audio/mp4' : 'video/mp4';
    else if (ext === 'webm' && hex.startsWith('1a45dfa3')) type = 'video/webm';
    else if (ext === 'ogg' && bytes.subarray(0, 4).toString() === 'OggS') type = 'audio/ogg';
    else if (ext === 'wav' && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE') type = 'audio/wav';
    else if (ext === 'aac' && bytes[0] === 255 && (bytes[1] & 246) === 240) type = 'audio/aac';
    else if (ext === 'mp3' && (bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224)) type = 'audio/mpeg';
  }
  if (type === 'video/quicktime') type = 'video/mp4'; // vídeo do iPhone (.mov): mesmo contêiner ISO, toca como MP4.
  const docx = type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const valid = type === 'image/png' ? hex.startsWith('89504e470d0a1a0a')
    : type === 'image/jpeg' ? hex.startsWith('ffd8ff')
    : type === 'image/gif' ? bytes.subarray(0, 3).toString() === 'GIF'
    : type === 'image/webp' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP'
    : type === 'application/pdf' ? pdfAt(bytes)
    : type === 'text/plain' ? !bytes.includes(0)
    : docx ? zip && ext === 'docx'
    : type === 'application/msword' ? ole
    : type.endsWith('/webm') ? hex.startsWith('1a45dfa3')
    : type.endsWith('/ogg') ? bytes.subarray(0, 4).toString() === 'OggS'
    : type.endsWith('/mp4') ? bytes.subarray(4, 8).toString() === 'ftyp'
    : type === 'audio/wav' ? bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WAVE'
    : type === 'audio/aac' ? bytes[0] === 255 && (bytes[1] & 246) === 240
    : type === 'audio/mpeg' ? bytes.subarray(0, 3).toString() === 'ID3' || bytes[0] === 255 && (bytes[1] & 224) === 224 : false;
  if (!valid) fail(400, 'O conteúdo do arquivo não corresponde ao formato informado. Use foto, vídeo, áudio, PDF, TXT, DOC ou DOCX.');
  if (type.startsWith('audio/') && bytes.length > MAX_AUDIO_BYTES) {
    const mb = (bytes.length / 1048576).toFixed(1).replace('.', ',');
    fail(413, `O áudio tem ${mb} MB e o limite é 8 MB. Envie um arquivo menor ou grave pela tela do chat.`);
  }
  if (type.startsWith('image/') && bytes.length > MAX_IMAGE_BYTES) {
    const mb = (bytes.length / 1048576).toFixed(1).replace('.', ',');
    fail(413, `A foto tem ${mb} MB e o limite é 30 MB. Escolha outra foto ou reduza o tamanho.`);
  }
  if (!type.startsWith('video/') && !type.startsWith('audio/') && !type.startsWith('image/') && bytes.length > 2 * 1024 * 1024) {
    const mb = (bytes.length / 1048576).toFixed(1).replace('.', ',');
    fail(413, type === 'application/pdf' ? `O PDF tem ${mb} MB e o limite é 2 MB. Comprima o PDF (há sites gratuitos para isso) ou envie só as páginas que importam.`
      : `O arquivo tem ${mb} MB e o limite é 2 MB. Reduza o arquivo e tente de novo.`);
  }
  return { id: randomUUID(), bytes, type, kind: type.startsWith('image/') ? 'image' : type.startsWith('video/') ? 'video' : type.startsWith('audio/') ? 'audio' : 'file', name };
}
setLiveVisibility((post, me, state) => visible(post, me, state));
setPresenceRedisBridge({
  touchPresenceRedis: (...args) => getRealtime().touchPresenceRedis(...args),
  readPresenceRedis: (...args) => getRealtime().readPresenceRedis(...args)
});
function requestToken(req) {
  const auth = String(req.headers.authorization || '');
  if (auth.startsWith('Bearer ')) return { token: auth.slice(7).trim(), isBearer: true };
  return { token: sessionCookie(req), isBearer: false };
}
// Proxy WHEP (assistir): a sessão precisa existir, não estar revogada, e a pessoa precisa poder ver a live.
// Sessão assinada E ainda ativa na conta (encerrada em "Sair de todos os aparelhos" ou troca de senha deixa de valer).
export async function sessionActive(session) {
  return !!session && !!sessionAccount((await readState()).data, session);
}
export async function canWatchLive(session, postId) {
  const state = (await readState()).data;
  const account = sessionAccount(state, session);
  const post = account && (state.posts || []).find(p => p.id === postId && p.live);
  return !!post && visible(post, member(account), state);
}
export { mediaInput, googleKeyOf, phoneOf };
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  let upload, fileUpload, posterUpload = null, audioUpload = null, photoUploads = [];
  try {
    const secret = sessionSecret();
    const pathname = new URL(req.url, 'http://local').pathname;
    // Webhook do MediaMTX, que só chega pela rede interna do Docker (pelo Caddy viria com X-Forwarded-For).
    if (pathname === '/api/live/auth') {
      if (req.method !== 'POST' || req.headers['x-forwarded-for']) fail(404, 'Não encontrado.');
      res.statusCode = liveAuth((await readState()).data, req.body) ? 200 : 401;
      return res.end();
    }
    // Login com Google (OAuth 2.0 + PKCE S256): ativo apenas quando OPY_GOOGLE_CLIENT_ID e OPY_GOOGLE_CLIENT_SECRET existem.
    if (req.method === 'GET' && pathname === '/api/auth/google/start') {
      return startGoogleAuth(req, res, { secret });
    }
    if (req.method === 'GET' && pathname === '/api/auth/google/callback') {
      return await handleGoogleCallback(req, res, {
        secret, transact, createSession, cookieHeader, createTwoFactorChallenge,
        stampSession, reactivateOnLogin, addSession, isSuspended
      });
    }
    // Autenticação de canais privados WebSockets / Pusher (Cookie com CSRF same-origin ou Bearer token).
    if (pathname.replace(/\/$/, '') === '/api/broadcasting/auth') {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); fail(405, 'Operação não permitida.'); }
      const authRes = await getRealtime().authorizeRequest(req, { readState, verifySession, sessionCookie, sessionAccount, secret });
      res.statusCode = authRes.status;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(authRes.body));
    }
    const { token: authToken, isBearer } = requestToken(req);
    const session = await verifySession(authToken, secret);
    if (!isBearer) await slideSession(res, session, secret);
    if (session) touchPresence(session.accountId);
    // Telas públicas de entrada: personalização do cadastro/login, capacidades do servidor e verificação de @.
    if (req.method === 'GET' && pathname.replace(/\/$/, '') === '/api/community') {
      const sp = new URL(req.url, 'http://local').searchParams, view = sp.get('view');
      if (view === 'public' || view === 'auth_branding' || view === 'username_available') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (view === 'public') return res.end(JSON.stringify({ recoveryAvailable: providerConfigured(), termsVersion: TERMS_VERSION }));
        if (view === 'auth_branding') {
          const st = (await readState()).data;
          const acc = sessionAccount(st, session);
          const isAdmin = roleOf(acc) === 'admin';
          const previewDraft = sp.get('preview') === 'draft' && isAdmin;
          const branding = publicBrandingView(st, { previewDraft, isAdmin });
          return res.end(JSON.stringify({
            ...branding,
            googleEnabled: googleAuthConfig().enabled,
            recoveryAvailable: providerConfigured(),
            recoveryChannels: recoveryChannelsStatus(),
            termsVersion: TERMS_VERSION,
            countries: COUNTRIES,
            languages: languagesOf(st).map(({ code, name, badge }) => ({ code, name, badge }))
          }));
        }
        const ip = clientIp(req);
        if (tooMany('ua:' + ip, 60, 60_000)) fail(429, 'Muitas verificações. Espere um instante.');
        note('ua:' + ip, 60_000);
        const check = usernameCheck((await readState()).data, null, sp.get('u'));
        return res.end(JSON.stringify({ ok: !!check.ok, reason: check.ok ? '' : check.reason }));
      }
    }
    // Imagens publicadas da tela /entrar/ (fundo, lateral e logotipo): leitura pública restrita exclusivamente aos IDs publicados.
    if (req.method === 'GET' && pathname.replace(/\/$/, '') === '/api/media' && !session) {
      const id = new URL(req.url, 'http://local').searchParams.get('id');
      if (!/^[a-f0-9-]{36}$/.test(id || '')) fail(401, 'Entre para ver o Etnias.');
      const st = (await readState()).data;
      if (!publicBrandingMediaIds(st, { includeDraft: false }).has(id)) fail(401, 'Entre para ver o Etnias.');
      const media = await readMedia(id);
      if (!media || media.statusCode !== 200) fail(404, 'Anexo não encontrado.');
      res.setHeader('Cache-Control', 'public, max-age=300');
      return sendBuffer(req, res, media.buffer || Buffer.from(await new Response(media.stream).arrayBuffer()), media.blob.contentType, id);
    }
    if (req.method === 'GET' || (req.method === 'HEAD' && (pathname.startsWith('/live/recordings/') || pathname.replace(/\/$/, '') === '/api/media'))) {
      const state = (await readState()).data;
      const account = sessionAccount(state, session);
      if (!account) fail(401, 'Entre para ver o Etnias.');
      if (isSuspended(account)) fail(403, suspensionMessage(account));
      const me = member(account);
      lastSeen.set(me.id, Date.now());
      const path = new URL(req.url, 'http://local');
      if (pathname.startsWith('/live/recordings/')) {
        const post = state.posts.find(p => (p.media?.url === pathname || p.media?.parts?.includes(pathname)) && visible(p, me, state));
        const found = await recordingFile(post, pathname);
        if (!found) fail(404, 'Gravação não encontrada.');
        return sendFile(req, res, found.file, found.info, 'video/mp4');
      }
      if (path.searchParams.get('view') === 'i18n' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(i18nView(state, account)));
      }
      if (path.searchParams.get('view') === 'admin' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        const adm = adminView(state, account, path.searchParams);
        if (adm?.guardiaoAdmin) applyGuardiaoVault(adm.guardiaoAdmin, session, account);
        const needVideoMetrics = path.searchParams.get('lite') !== '1' || path.searchParams.get('tab') === 'momentos';
        if (needVideoMetrics && adm?.momentosAdmin && !adm.momentosAdmin._lite && localDataDir()) {
          const vm = await readVideoMetrics(localDataDir()).catch(() => null);
          if (vm) {
            adm.momentosAdmin.transcode = {
              ...adm.momentosAdmin.transcode,
              pending: (adm.momentosAdmin.transcode?.pending || 0) + vm.queued + vm.processing,
              done: (adm.momentosAdmin.transcode?.done || 0) + vm.done,
              failed: (adm.momentosAdmin.transcode?.failed || 0) + vm.failed,
              savedMb: Number((vm.savedBytes / 1048576).toFixed(2)),
              workerOnline: vm.workerOnline,
              system: vm.system
            };
          }
        }
        return res.end(JSON.stringify(adm));
      }
      if (path.searchParams.get('view') === 'filme_list' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ items: filmeList(state, me) }));
      }
      if (path.searchParams.get('view') === 'area' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(areaView(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'saberes' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(saberesView(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'plans' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ ...plansView(state, account), finance: financeView(state, me) }));
      }
      if (path.searchParams.get('view') === 'account' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(accountView(state, account, session.id)));
      }
      if (path.searchParams.get('view') === 'chat' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(chatSnapshot(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'live' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(liveView(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'gcalls' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(groupCallsView(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'calls' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(callsView(state, me, path.searchParams)));
      }
      if (path.searchParams.get('view') === 'realtime_config' && path.pathname.replace(/\/$/, '') === '/api/community') {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({
          ...getRealtime().publicConfig(),
          channels: {
            notifications: userNotificationsChannel(me.id),
            chat: userChatChannel(me.id),
            calls: userCallsChannel(me.id),
            ai_etnia: aiChatChannel(aiConversationId(me.id, 'etnia')),
            ai_iara: aiChatChannel(aiConversationId(me.id, 'iara'))
          }
        }));
      }
      if (path.searchParams.get('view') === 'realtime_health' && path.pathname.replace(/\/$/, '') === '/api/community') {
        if (roleOf(account) !== 'admin') fail(403, 'Acesso restrito à administração.');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(await getRealtime().health()));
      }
      if (path.searchParams.get('view') === 'map_tile' && path.pathname.replace(/\/$/, '') === '/api/community') {
        const tile = await guardiaoMapTile(path.searchParams, localDataDir(), account);
        res.setHeader('Content-Type', tile.type);
        res.setHeader('Cache-Control', 'public, max-age=2592000, immutable');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('X-Opy-Tile-Cache', tile.cached ? 'HIT' : 'MISS');
        return res.end(tile.buffer);
      }
      if (path.searchParams.get('view') === 'fotogravos_download' && path.pathname.replace(/\/$/, '') === '/api/community') {
        const file = await fotogravosDownloadOriginal(state, account, path.searchParams, localDataDir());
        res.setHeader('Content-Type', file.type);
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Disposition', `attachment; filename="${file.filename}"`);
        return res.end(file.buffer);
      }
      if (['posts', 'search', 'profile', 'notifications', 'reactors', 'link', 'username_check', 'geo', 'stickers', 'extras', 'pages', 'page', 'blogs', 'blog', 'blog_article', 'my_blog', 'organization', 'sounds', 'community_meta', 'conexao', 'market_hub', 'events', 'event', 'my_agenda', 'jobs', 'job', 'jobs_portal', 'coletas', 'coleta', 'coleta_portal', 'guardiao', 'biomas', 'guardiao_municipios', 'guardiao_admin', 'guardiao_vegetacao_comentarios', 'guardiao_denuncia', 'fotografos', 'my_payments', 'my_deliveries', 'seller_deliveries', 'payment', 'payment_methods'].includes(path.searchParams.get('view')) && path.pathname.replace(/\/$/, '') === '/api/community') {
        const view = path.searchParams.get('view');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (view === 'username_check') { if (!usernameCheckAllowed(me.id)) fail(429, 'Muitas verificações. Aguarde um minuto.'); const acc = (state.accounts || []).find(a => a.id === me.id); return res.end(JSON.stringify({ ...usernameCheck(state, acc, path.searchParams.get('u')), ...usernameInfo(acc, state) })); }
        if (view === 'geo') return res.end(JSON.stringify(await reverseGeocode(me.id, path.searchParams.get('lat'), path.searchParams.get('lon'))));
        if (view === 'conexao') return res.end(JSON.stringify(conexaoDiscoveryView(state, me, path.searchParams, feedContext(state, me))));
        if (view === 'market_hub') return res.end(JSON.stringify(marketHubView(state, me, path.searchParams)));
        if (view === 'events') return res.end(JSON.stringify(eventsHomeView(state, me, path.searchParams)));
        if (view === 'event') return res.end(JSON.stringify(eventDetailView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'my_agenda') return res.end(JSON.stringify(myAgendaView(state, me)));
        if (view === 'jobs') return res.end(JSON.stringify(jobsHomeView(state, me, path.searchParams)));
        if (view === 'job') return res.end(JSON.stringify(jobDetailView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'jobs_portal') return res.end(JSON.stringify(myJobsPortalView(state, me)));
        if (view === 'coletas') return res.end(JSON.stringify(coletaHomeView(state, me, path.searchParams)));
        if (view === 'coleta') return res.end(JSON.stringify(coletaDetailView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'coleta_portal') return res.end(JSON.stringify(coletaPortalView(state, me)));
        if (view === 'guardiao') return res.end(JSON.stringify(applyCofrePagina(guardiaoView(state, account, process.env, path.searchParams), session, account)));
        if (view === 'biomas') return res.end(JSON.stringify(biomasView(state, account, path.searchParams)));
        if (view === 'guardiao_municipios') return res.end(JSON.stringify(await guardiaoMunicipiosView(path.searchParams.get('uf'))));
        if (view === 'guardiao_vegetacao_comentarios') return res.end(JSON.stringify(guardiaoVegetacaoComentarios(state, account, path.searchParams)));
        if (view === 'guardiao_denuncia') {
          const det = guardiaoDenunciaDetalhe(state, account, path.searchParams);
          if (!det.denuncia.own && !['aprovado', 'verificado'].includes(det.denuncia.status) && cofreAte(session, account) <= Date.now()) fail(403, 'Desbloqueie o cofre de curadoria para abrir esta denúncia.');
          return res.end(JSON.stringify(det));
        }
        if (view === 'guardiao_admin') {
          const ga = guardiaoAdminView(state, account, process.env, path.searchParams);
          if (!ga) { res.statusCode = 403; return res.end(JSON.stringify({ error: 'Acesso restrito à equipe do Guardião da Floresta.' })); }
          applyGuardiaoVault(ga, session, account);
          return res.end(JSON.stringify({ guardiaoAdmin: ga, role: ga.roleInfo?.role || 'guardiao', viewer: account ? { name: account.name } : null }));
        }
        if (view === 'fotografos') return res.end(JSON.stringify(fotogravosView(state, account, { baseDir: localDataDir() })));
        if (view === 'pages') return res.end(JSON.stringify(pagesList(state, me, path.searchParams)));
        if (view === 'page') return res.end(JSON.stringify(pageView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'blogs') return res.end(JSON.stringify(blogsHomeView(state, me, path.searchParams)));
        if (view === 'blog') return res.end(JSON.stringify(blogDetailView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'blog_article') return res.end(JSON.stringify(articleDetailView(state, me, String(path.searchParams.get('id') || ''))));
        if (view === 'my_blog') return res.end(JSON.stringify(myBlogView(state, me)));
        if (view === 'organization') return res.end(JSON.stringify(orgPublicView(state)));
        if (view === 'sounds') return res.end(JSON.stringify(soundsRuntimeView(state, (state.accounts || []).find(a => a.id === me.id))));
        if (view === 'turiawara_ranking') {
          const ranking = Object.values(state.turiawaraRecords || {})
            .sort((a, b) => (b.score || 0) - (a.score || 0))
            .slice(0, 20);
          return res.end(JSON.stringify({ ok: true, ranking }));
        }
        if (view === 'my_payments') return res.end(JSON.stringify(userFinancialHistory({ baseDir: localDataDir(), state, userId: me.id })));
        if (view === 'my_deliveries') return res.end(JSON.stringify(buyerDeliveriesView({ baseDir: localDataDir(), state, userId: me.id })));
        if (view === 'seller_deliveries') {
          const acc = (state.accounts || []).find(a => a.id === me.id);
          return res.end(JSON.stringify(sellerDeliveriesView({ baseDir: localDataDir(), state, account: acc })));
        }
        if (view === 'payment_methods') return res.end(JSON.stringify(publicReceivingMethodsView({ baseDir: localDataDir() })));
        if (view === 'payment') {
          const acc = (state.accounts || []).find(a => a.id === me.id);
          const isFin = hasPerm(state, acc, 'payments_view');
          return res.end(JSON.stringify({ payment: getPaymentById({ baseDir: localDataDir(), id: String(path.searchParams.get('id') || ''), viewerId: me.id, isAdmin: isFin }) }));
        }
        if (view === 'community_meta') {
          const cid = String(path.searchParams.get('communityId') || '');
          return res.end(JSON.stringify({
            categoriesTree: activeCommunityCategoriesOf(state),
            modPermissionGroups: MOD_PERMISSION_GROUPS,
            modPresets: MOD_PRESETS,
            ...(cid ? { stats: communityStatsView(state, me, cid) } : {})
          }));
        }
        if (view === 'stickers') return res.end(JSON.stringify(stickerCatalog(state, path.searchParams.get('all') === '1' && roleOf((state.accounts || []).find(a => a.id === me.id)) === 'admin')));
        if (view === 'extras') { const acc = (state.accounts || []).find(a => a.id === me.id); return res.end(JSON.stringify({ usernameInfo: usernameInfo(acc, state), location: acc.location || null, emojiCategories: EMOJI_CATEGORIES, reactions: roleOf(acc) === 'admin' ? reactionConfig(state) : undefined })); }
        if (view === 'link') return res.end(JSON.stringify({ preview: await linkPreview(me.id, path.searchParams.get('url')) }));
        if (view === 'reactors') return res.end(JSON.stringify(reactorsView(state, me, path.searchParams)));
        if (view === 'notifications') return res.end(JSON.stringify({ items: notificationItems(state, me, feedContext(state, me)) }));
        return res.end(JSON.stringify(view === 'posts' ? postsPage(state, me, path.searchParams) : view === 'search' ? (searchBudget(me), searchView(state, me, path.searchParams)) : profileView(state, me, path.searchParams)));
      }
      if (path.pathname.replace(/\/$/, '') === '/api/link-image') {
        let image = null; try { image = await linkImage(path.searchParams.get('u')); } catch { image = null; }
        if (!image) fail(404, 'Imagem não encontrada.');
        res.setHeader('Content-Type', image.type); res.setHeader('Cache-Control', 'private, max-age=86400'); res.setHeader('X-Content-Type-Options', 'nosniff');
        return res.end(image.buffer);
      }
      if (path.pathname.replace(/\/$/, '') === '/api/media') {
        const id = path.searchParams.get('id');
        // F4 (Ronda 3): mídia de comentário de conta em exclusão/desativada não é entregue (ver commentMedia).
        const hidden = hiddenKeysFor(state, me);
        const story = (state.stories || []).find(item => item.expiresAt > Date.now() && item.media?.id === id && (!item.authorId || item.authorId === me.id || (profileAccess(state, me.id, item.authorId) === 'full' && canSeeStory(state, me.id, item.authorId))));
        let docMedia = null;
        let named = story?.media || null;
        if (!named) {
          const post = postsWithMedia(state, id).find(p => visible(p, me, state));
          const postVisivel = post && { ...post, repostOf: hidden.has(post.repostOf?.authorKey) ? null : post.repostOf, comments: (post.comments || []).filter(c => !hidden.has(c.authorKey)) };
          const profileOwner = (state.accounts || []).find(a => (a.avatarId === id || a.coverId === id) && (a.id === me.id || !hidden.has(`id:${a.id}`)));
          const brandingAsset = publicBrandingMediaIds(state, { includeDraft: roleOf(account) === 'admin' }).has(id);
          const campaignAsset = (state.feedCampaigns || []).some(c => c.mediaId === id && (c.active !== false || roleOf(account) === 'admin'));
          const isBlogStaff = !!activeTeamEntry(state, account) && hasPerm(state, account, 'blogs_view');
          const jobDoc = jobsMedia(state, account, id);
          const coletaDoc = coletaMedia(state, account, id);
          const fgDoc = fotogravosMedia(state, account, id);
          docMedia = marketDocMedia(state, account, id) || (jobDoc?.privateNoStore ? jobDoc : null) || (coletaDoc?.privateNoStore ? coletaDoc : null) || (fgDoc?.privateNoStore ? fgDoc : null);
          if (docMedia?.privateNoStore) {
            res.setHeader('Cache-Control', 'no-store');
            if (!jobDoc && !coletaDoc && !fgDoc) transact(s => { marketDocMedia(s, (s.accounts || []).find(a => a.id === account?.id), id); }).catch(() => {});
          }
          named = docMedia || (extrasMedia(state, id) || soundMedia(state, id) || pageMedia(state, id) || communityMedia(state, id) || blogMedia(state, id, me, isBlogStaff) || conexaoMedia(state, id, hidden) || guardiaoMedia(state, account, id) || fgDoc || profileOwner || brandingAsset || campaignAsset ? { kind: 'image', name: 'perfil' } : ((postVisivel && findPostMedia(postVisivel, id)) || commentMedia(state, me, id, hidden) || chatMedia(state, me, id) || saberMedia(state, id) || marketMedia(state, me, id) || eventMedia(state, id) || jobDoc || filmeMedia(state, me, id)));
        }
        if (!named || !/^[a-f0-9-]{36}$/.test(id || '')) fail(404, 'Anexo não encontrado.');
        // Nunca disponibiliza vídeo parcialmente processado (Seção 11): responde 202 enquanto o worker otimiza.
        const proc = await mediaProcessingState(localDataDir(), id);
        if (proc && (proc.status === 'queued' || proc.status === 'processing' || proc.status === 'retry')) {
          res.statusCode = 202;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          return res.end(JSON.stringify({ processing: true, status: proc.status, progress: proc.progress }));
        }
        // Streaming direto do disco com Range 206 (zero buffering do vídeo inteiro em RAM).
        const onDisk = await mediaFile(id);
        const reqWidth = path.searchParams.get('w');
        if (onDisk) {
          if (reqWidth && localDataDir() && !docMedia?.privateNoStore && /^image\/(jpeg|png|webp)$/.test(onDisk.type)) {
            const variant = await getDisplayImageVariant({
              dataDir: localDataDir(),
              id,
              sourceFile: onDisk.file,
              sourceType: onDisk.type,
              sourceSize: onDisk.info.size,
              requestedWidth: reqWidth,
              acceptHeader: req.headers.accept
            });
            if (variant) {
              res.setHeader('Vary', 'Accept');
              return sendFile(req, res, variant.file, variant.info, variant.type, 'private, max-age=604800, immutable');
            }
          }
          if (named.kind === 'file') res.setHeader('Content-Disposition', `attachment; filename="${named.name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
          if (onDisk.type === 'image/svg+xml') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'none'");
          return sendFile(req, res, onDisk.file, onDisk.info, onDisk.type);
        }
        const media = await readMedia(id);
        if (!media || media.statusCode !== 200) fail(404, 'Anexo não encontrado.');
        if (named.kind === 'file') res.setHeader('Content-Disposition', `attachment; filename="${named.name.replace(/[^a-zA-Z0-9._-]/g, '_')}"`);
        if (media.blob.contentType === 'image/svg+xml') res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; style-src 'none'");
        return sendBuffer(req, res, media.buffer || Buffer.from(await new Response(media.stream).arrayBuffer()), media.blob.contentType, id);
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(snapshot(state, me)));
    }
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); fail(405, 'Operação não permitida.'); }
    if (!isBearer) {
      const origin = req.headers.origin;
      let sameOrigin = false;
      try { const parsed = new URL(origin); sameOrigin = ['https:', 'http:'].includes(parsed.protocol) && parsed.host === req.headers.host; } catch (_) {}
      if (!sameOrigin) fail(403, 'Recarregue a página antes de enviar sua alteração.');
    }
    const body = req.body;
    if (!body || typeof body !== 'object' || JSON.stringify(body).length > MAX_BODY_CHARS) fail(413, 'Conteúdo muito grande. Escolha um arquivo menor.');
    sanitizeBody(body); // XSS: todo texto de entrada é neutralizado aqui, antes de qualquer módulo (chat, páginas, mercado…) gravar no banco.
    // Limite por pessoa em memória, antes de gravar mídia ou o banco (AUD-20): uma ação que falha também conta,
    // e um 429 não regrava nem invalida o estado. Ações frequentes por natureza (live, chamada) têm cota própria.
    if (session) {
      const frequent = ['live_watch', 'live_react', 'live_signal', 'boost_seen', 'gcall_beat', 'gcall_signal', 'chat_typing', 'chat_read', 'call_ice'].includes(body.action);
      const isChatMsg = ['dm', 'chat_react', 'chat_edit', 'chat_delete'].includes(body.action);
      const rateKey = `act:${session.accountId}${frequent ? ':f' : isChatMsg ? ':c' : ''}`;
      if (tooMany(rateKey, frequent ? 240 : isChatMsg ? 90 : 30, 60_000)) fail(429, 'Você enviou muitas ações. Aguarde um minuto para continuar.');
      note(rateKey, 60_000);
    }
    if (body.action === 'logout') {
      if (session) await transact(state => {
        const account = sessionAccount(state, session);
        if (account) account.sessions = account.sessions.filter(item => item.id !== session.id);
      });
      res.setHeader('Set-Cookie', `opy_visitor=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie()}`);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end('{}');
    }
    // Recuperação de senha por código (sem sessão). Sempre responde igual, exista a conta ou não, para não revelar quem tem conta.
    if (body.action === 'recover_request' || body.action === 'recover_confirm') {
      const identity = loginIdentity(body.identity ?? body.username);
      const ip = clientIp(req), WIN = 3600e3;
      if (tooMany('rcip:' + ip, 20, WIN) || tooMany('rcid:' + identity, 8, WIN)) fail(429, 'Muitos pedidos. Tente de novo daqui a pouco.');
      note('rcip:' + ip, WIN); note('rcid:' + identity, WIN);
      const lookup = async () => findByIdentity((await readState()).data.accounts || [], identity);
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      // Os dois pedidos gravam sempre, para a versão do estado mudar em todos (tests/opy/recuperacao-nova.mjs).
      if (body.action === 'recover_request') {
        // Responde primeiro; a gravação e o envio seguem depois.
        res.end(JSON.stringify({ ok: true, available: providerConfigured() }));
        try {
          const found = await lookup();
          let code = '';
          await transact(state => {
            state.recoveryPulse = Date.now();
            if (!providerConfigured() || !found || !eligibleForRecovery(found)) return;
            const a = accountsOf(state).find(x => x.id === found.id);
            if (a && Date.now() - (a.codes?.recover?.sentAt || 0) >= 60e3) code = issueCode(a, 'recover', secret);
          });
          if (code) deliverCode({ ...contactOf(found), code, purpose: 'recover' }).catch(() => {});
        } catch (error) { console.error(`ERRO ${error.status || 503} recuperação pela API antiga: ${error.message}`); }
        return;
      }
      const found = await lookup();
      const newPassword = passwordOf(body.newPassword);
      const hashed = await hashPasswordAsync(newPassword);
      let outcome = 'none';
      await transact(state => {
        state.recoveryPulse = Date.now();
        if (!found || !eligibleForRecovery(found)) return;
        const a = accountsOf(state).find(x => x.id === found.id); if (!a) return;
        outcome = checkCode(a, 'recover', body.code, secret);
        if (outcome !== 'ok') return;
        const { channel } = contactOf(a); // o contato que recebeu o código
        a.password = hashed; delete a.legacyPassword; delete a.mustChangePassword; delete a.tempPasswordExpiresAt; a.contactVerified = true; a.passwordChangedAt = Date.now();
        revokeAccess(state, a, { channel, keepTwoFactor: isTeamMember(state, a) });
        if (channel === 'email') a.emailVerifiedAt = Date.now();
      });
      if (outcome !== 'ok') fail(400, 'Código inválido ou vencido. Peça um código novo.');
      return res.end(JSON.stringify({ ok: true }));
    }
    // Recuperação dedicada por e-mail (Brevo) ou WhatsApp (Meta Cloud API) — Onda 1 / PERFIL-001 / SEGURANÇA-004.
    if (body.action === 'recovery_request' || body.action === 'recovery_confirm') {
      const ip = clientIp(req), WIN = 15 * 60_000;
      if (tooMany('rec2ip:' + ip, 12, WIN)) fail(429, 'Muitas tentativas de recuperação. Aguarde alguns minutos.');
      note('rec2ip:' + ip, WIN);
      const channel = String(body.channel || '');
      const country = validCountry(body.country || 'BR');
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (body.action === 'recovery_request') {
        const target = recoveryTarget({ channel, target: body.target, country });
        if (tooMany('rec2id:' + target, 8, 3600e3)) fail(429, 'Muitos pedidos para este contato. Tente de novo mais tarde.');
        note('rec2id:' + target, 3600e3);
        // Responde primeiro; a gravação e o envio seguem depois. Uma falha fica no log como «ERRO 5xx», que o monitor do
        // servidor conta (deploy/opy/monitor/opy-monitor.sh).
        const now = Date.now();
        res.end(JSON.stringify({ ok: true, message: 'Se houver uma conta correspondente a este contato, enviamos um código temporário de 6 dígitos. Se você já pediu há menos de 1 minuto, vale o código anterior.' }));
        let deliver = null;
        // Grava em todos os pedidos, para a versão do estado mudar sempre (tests/opy/recuperacao-nova.mjs).
        await transact(state => {
          state.recoveryPulse = now;
          try { deliver = issueRecoveryCode(state, { channel, target, country, now }).deliver; }
          catch (error) { if (error.status !== 429) throw error; }
        })
          .then(() => deliver && deliverRecoveryCode(deliver))
          .catch(error => console.error(`ERRO ${error.status || 503} recuperação por ${channel}: ${error.message}`));
        return;
      }
      const nextPassword = passwordOf(body.newPassword);
      const nextHash = await hashPasswordAsync(nextPassword);
      let updatedAccount = null, refused = null, removed = [];
      await transact(state => {
        let acc; refused = null;
        state.recoveryPulse = Date.now(); // grava sempre, como no pedido
        // A recusa sai depois de gravar, para a contagem de tentativas ficar guardada.
        try { acc = verifyAndConsumeRecoveryCode(state, { channel, target: body.target, country, code: body.code }); }
        catch (error) { refused = error; return; }
        acc.password = nextHash;
        delete acc.legacyPassword;
        delete acc.mustChangePassword;
        delete acc.tempPasswordExpiresAt;
        removed = revokeAccess(state, acc, { channel, keepTwoFactor: isTeamMember(state, acc) });
        // Confirma só o canal usado.
        if (channel === 'email') acc.emailVerifiedAt = Date.now();
        if (channel === 'whatsapp') acc.phoneVerifiedAt = Date.now();
        acc.passwordChangedAt = Date.now();
        updatedAccount = acc;
      });
      if (refused) throw refused;
      if (updatedAccount) notifyPasswordChanged(updatedAccount, channel).catch(() => {});
      return res.end(JSON.stringify({ ok: true, message: removed.length ? `Senha redefinida. Retirado da conta: ${removed.join(', ')}. Veja em Configurações.` : 'Senha redefinida com sucesso. Agora entre com sua nova senha.' }));
    }
    // Segunda etapa do login por desafio assinado (usada no retorno do Login com Google quando 2FA está ativo).
    if (body.action === 'login_2fa') {
      const ip = clientIp(req), WIN = 10 * 60_000;
      if (tooMany('l2fa:' + ip, 15, WIN)) fail(429, 'Muitas tentativas de verificação. Aguarde alguns minutos.');
      note('l2fa:' + ip, WIN);
      const challenge = verifyTwoFactorChallenge(body.challengeToken || body.challenge, secret);
      if (!challenge) fail(401, 'A etapa de verificação expirou. Informe usuário e senha novamente.');
      const code = String(body.code || '').trim();
      if (!code) fail(400, 'Informe o código de 6 dígitos do autenticador ou um código reserva.');
      const issued = await createSession(challenge.accountId, secret);
      stampSession(issued.session, req.headers['user-agent']);
      let loggedAccount = null;
      const { data } = await transact(state => {
        const stored = accountsOf(state).find(a => a.id === challenge.accountId);
        if (!stored || !stored.totp?.enabledAt) fail(401, 'Entre novamente para continuar.');
        // A senha nova cancela os pedidos feitos antes dela.
        if (stored.passwordChangedAt >= challenge.createdAt) fail(401, 'Entre novamente para continuar.');
        if (isSuspended(stored)) fail(403, suspensionMessage(stored));
        const step = verifyCode(stored.totp.secret, code, stored.totp.lastStep ?? -1);
        const backupLeft = step < 0 ? useBackup(stored.totp.backup, code) : null;
        if (step >= 0) stored.totp.lastStep = step;
        else if (backupLeft) { stored.totp.backup = backupLeft; recordSecurityEvent(stored, '2fa_codigo_recuperacao', 'Entrada usando código reserva 2FA'); }
        else fail(401, 'Código de verificação inválido ou já utilizado.');
        reactivateOnLogin(stored);
        addSession(stored, issued.session);
        loggedAccount = stored;
      });
      res.setHeader('Set-Cookie', cookieHeader(issued.token));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(snapshot(data, member(loggedAccount))));
    }
    if (body.action === 'register' || body.action === 'login') {
      const password = passwordOf(body.password);
      if (body.action === 'register') {
        const username = usernameOf(body.username);
        const name = personName(body.name);
        const country = validCountry(body.country || 'BR');
        // Um só campo de contato (e-mail ou celular) ou campos separados (googleKey e phone) com normalização internacional E.164.
        const contact = typeof body.contact === 'string' ? body.contact.trim() : '';
        let googleKey = '', phone = '';
        if (contact) { if (contact.includes('@')) googleKey = googleKeyOf(contact); else phone = phoneOf(contact, country); }
        if (body.googleKey) googleKey = googleKeyOf(body.googleKey);
        if (body.phone) phone = phoneOf(body.phone, country);
        if (!googleKey && !phone) fail(400, 'Informe um e-mail ou um celular. É por ele que você recupera a senha.');
        if (process.env.OPY_REQUIRE_CONSENT !== '0' && body.acceptTerms !== true) fail(400, 'Para criar a conta, aceite os Termos de Uso e a Política de Privacidade.');
        // Contas em massa: no máximo N cadastros por hora por endereço (Caddy grava o IP real no fim de X-Forwarded-For).
        if (!registerAllowed(req)) fail(429, 'Muitos cadastros deste endereço. Tente de novo mais tarde.');
        const primaryLanguage = String(body.primaryLanguage ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
        const rawOthers = Array.isArray(body.otherLanguages) ? body.otherLanguages : String(body.otherLanguages ?? '').split(',');
        const otherLanguages = [...new Set(rawOthers.map(s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 8);
        const pronouns = body.pronouns === undefined ? '' : text(plainText(String(body.pronouns)).replace(/\s+/g, ' '), 30, false);
        const accountId = randomUUID();
        const passwordHash = await hashPasswordAsync(password);
        const issued = await createSession(accountId, secret);
        stampSession(issued.session, req.headers['user-agent']);
        const { data, result } = await transact(state => {
          const accounts = accountsOf(state);
          if (capacity('contas', accounts.length, Number(process.env.OPY_MAX_ACCOUNTS) || 100000)) fail(429, 'A rede chegou ao limite de contas deste servidor. Entre com uma conta já criada.');
          if (accounts.some(item => item.username === username)) fail(409, 'Esse usuário já existe. Entre ou escolha outro.');
          if (googleKey && accounts.some(item => (item.googleKey || '').toLowerCase() === googleKey)) fail(409, 'Esse e-mail já tem conta. Entre, ou recupere a senha.');
          if (!usernameCheck(state, null, username).ok) fail(409, 'Esse usuário não está disponível. Escolha outro.');
          const locale = typeof body.locale === 'string' && languagesOf(state).some(l => l.code === body.locale) ? body.locale : undefined;
          const account = { id: accountId, username, name, password: passwordHash, googleKey, phone, country, ...(primaryLanguage ? { primaryLanguage } : {}), ...(otherLanguages.length ? { otherLanguages } : {}), ...(pronouns ? { pronouns } : {}), ...(locale ? { locale } : {}), createdAt: Date.now() };
          markStaffUsername(state, username);
          recordConsent(account, 'terms', true, account.createdAt);
          addSession(account, issued.session);
          accounts.push(account);
          return account;
        });
        res.setHeader('Set-Cookie', cookieHeader(issued.token));
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify(snapshot(data, member(result))));
      }
      const identity = loginIdentity(body.username, validCountry(body.country || 'BR'));
      const ip = clientIp(req);
      const ipKey = 'lgip:' + ip, pairKey = 'lgpar:' + identity + '|' + ip, idKey = 'lgid:' + identity;
      const WINDOW = 10 * 60 * 1000;
      // Limites em memória (não gravam no banco): por endereço, por conta+endereço e, mais folgado, só por conta
      // (quem trava a conta de outra pessoa a partir do próprio endereço não impede a pessoa de entrar do dela).
      if (tooMany(ipKey, 30, WINDOW) || tooMany(pairKey, 8, WINDOW) || tooMany(idKey, 80, WINDOW)) fail(429, 'Muitas tentativas. Aguarde alguns minutos e tente de novo.');
      const current = (await readState()).data;
      const accounts = Array.isArray(current.accounts) ? current.accounts : [];
      const account = findByIdentity(accounts, identity);
      // `account` é a conta viva, que pode mudar durante as esperas: guarda-se a senha que foi conferida.
      const checked = { password: account?.password, legacy: account?.legacyPassword };
      // Tempo constante: sempre confere scrypt e bcrypt (contra valores falsos quando a conta não existe), para o tempo não revelar quem tem conta.
      const legacyHash = !checked.password && typeof checked.legacy === 'string' ? checked.legacy : dummyBcrypt;
      const [scryptOk, bcryptOk] = await Promise.all([checkPasswordAsync(password, checked.password || dummyPassword), bcrypt.compare(password, legacyHash)]);
      const legacyOk = legacyHash !== dummyBcrypt && bcryptOk;
      if (!account || !(legacyOk || (checked.password && scryptOk))) {
        note(ipKey, WINDOW); note(pairKey, WINDOW); note(idKey, WINDOW);
        console.error(`AUTH_FALHA ip=${ip} conta=${createHash('sha256').update(identity).digest('hex').slice(0, 8)}`);
        fail(401, 'Usuário ou senha não conferem.');
      }
      if (account.mustChangePassword && account.tempPasswordExpiresAt && Date.now() > account.tempPasswordExpiresAt) fail(401, 'A senha provisória expirou. Peça outra à administração.');
      if (isSuspended(account)) fail(403, suspensionMessage(account));
      // Conta com exclusão pedida: entrar NÃO cancela sozinho. A senha já conferiu; a pessoa precisa confirmar que quer cancelar.
      if (account.deletionRequestedAt && body.cancelDeletion !== true) {
        throw Object.assign(new Error('Esta conta está marcada para exclusão definitiva. Para cancelar a exclusão e entrar, confirme.'), { status: 409, extra: { deletionPending: true, deletionDueAt: account.deletionDueAt || account.deletionRequestedAt + 30 * 864e5 } });
      }
      // Duas etapas: com a senha certa, pede o código do app (ou um código reserva). Erros contam no mesmo limite de tentativas.
      let totpStep = -1, backupLeft = null;
      if (account.totp?.enabledAt) {
        if (!body.code) throw Object.assign(new Error('Digite o código do app autenticador.'), { status: 401, extra: { needsCode: true } });
        totpStep = verifyCode(account.totp.secret, body.code, account.totp.lastStep ?? -1);
        if (totpStep < 0) backupLeft = useBackup(account.totp.backup, body.code);
        if (totpStep < 0 && !backupLeft) { note(ipKey, WINDOW); note(pairKey, WINDOW); note(idKey, WINDOW); throw Object.assign(new Error('Código incorreto.'), { status: 401, extra: { needsCode: true } }); }
      }
      const issued = await createSession(account.id, secret);
      stampSession(issued.session, req.headers['user-agent']);
      let newDevice = '';
      // Hash novo (custo atual) calculado antes da transação: contas do Etnias 1.0 migram do bcrypt; contas com scrypt antigo sobem de custo.
      const upgraded = legacyOk || needsRehash(checked.password) ? await hashPasswordAsync(password) : null;
      const { data } = await transact(state => {
        const stored = accountsOf(state).find(item => item.id === account.id);
        if (!stored) fail(401, 'Entre novamente para continuar.');
        // A senha guardada mudou desde a conferência (recuperação, troca, ou outra entrada que a converteu): vale a atual.
        const same = stored.password?.hash === checked.password?.hash;
        if (!same && !checkPassword(password, stored.password)) fail(401, 'Usuário ou senha não conferem.');
        if (same && upgraded) { stored.password = upgraded; delete stored.legacyPassword; }
        delete state.authFailures; // contadores antigos que ficavam gravados no banco
        if (stored.totp) { if (totpStep >= 0) stored.totp.lastStep = totpStep; else if (backupLeft) stored.totp.backup = backupLeft; }
        reactivateOnLogin(stored);
        // Acesso de aparelho novo: avisa no Maracá e no celular. Guarda só o rótulo (navegador · sistema), nunca o IP.
        const known = new Set([...(stored.knownDevices || []), ...(stored.sessions || []).map(x => x.device)].filter(Boolean));
        const device = issued.session.device;
        if (known.size && device && !known.has(device)) { stored.securityEvents = [...(stored.securityEvents || []), { at: Date.now(), device }].slice(-20); newDevice = device; }
        stored.knownDevices = [...new Set([...known, device].filter(Boolean))].slice(-20);
        addSession(stored, issued.session);
      });
      if (newDevice) sendPush({ readState, transact }, [account.id], { title: 'Novo acesso à sua conta', body: `Entraram pelo ${newDevice}. Se não foi você, troque a senha e saia do aparelho em Configurações.`, href: '/configuracoes/#seguranca', tag: 'acesso' }).catch(error => console.error('push:', error.message));
      clear(pairKey);
      res.setHeader('Set-Cookie', cookieHeader(issued.token));
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify(snapshot(data, member(account))));
    }
    const signedIn = sessionAccount((await readState()).data, session);
    if (!signedIn) fail(401, 'Entre para ver o Etnias.');
    if (isSuspended(signedIn)) fail(403, suspensionMessage(signedIn));
    // Senha provisória emitida pela administração: nada funciona até a pessoa trocá-la (a regra vale no servidor, não só na tela).
    if (signedIn.mustChangePassword && body.action !== 'password_change') fail(403, 'Troque a senha provisória para continuar.');
    let activeMe = member(signedIn);
    // Eventos puramente efêmeros (digitação e trickle ICE): validados no estado atual sem regravar community.json.
    if (body.action === 'chat_typing') {
      const stNow = (await readState()).data;
      const typingRes = recordTypingEphemeral(stNow, activeMe, body);
      if (!typingRes.skipped) {
        const convId = conversationIdFromKey(activeMe.id, typingRes.key);
        if (convId) {
          const rt = getRealtime();
          rt.setTypingEphemeral(convId, activeMe.id, typingRes.active).catch(() => {});
          rt.publishEphemeral('chat', chatChannel(convId), typingRes.active ? 'typing.started' : 'typing.stopped', {
            entityId: convId,
            payload: { conversation_id: convId, key: typingRes.key, user_id: activeMe.id, user_name: activeMe.name, typing: typingRes.active },
            ttlMs: 6000
          }).catch(() => {});
        }
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (body.chatDelta || !body.chatView) return res.end('{"ok":true}');
      return res.end(JSON.stringify(chatSnapshot(stNow, activeMe, new URLSearchParams({ key: body.viewKey || '' }))));
    }
    if (body.action === 'call_ice') {
      const stNow = (await readState()).data;
      const ice = validateCallIce(stNow, activeMe, body);
      await getRealtime().publishEphemeral('calls', callChannel(ice.callId), 'call.signal.ice_candidate', {
        entityId: ice.callId,
        payload: { call_id: ice.callId, from_key: ice.fromKey, to_key: ice.toKey, candidate: ice.candidate, ...(ice.group ? { group: true } : {}) },
        ttlMs: 15_000
      });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true }));
    }
    if (body.action === 'etnia_cancel') {
      const convId = aiConversationId(activeMe.id, 'etnia');
      await getRealtime().publishDomainEvent('ai', aiChatChannel(convId), 'ai.response.cancelled', {
        entityId: String(body.responseId || convId),
        payload: { conversation_id: convId, response_id: String(body.responseId || ''), cancelled_by: activeMe.id }
      });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, conversation_id: convId }));
    }
    if (body.action === 'etnia_async') {
      const question = text(body.text, 1000);
      const convId = aiConversationId(activeMe.id, 'etnia');
      const userMsgId = randomUUID();
      let earlier = '';
      let userMsg = null;
      await transact(state => {
        if (!state.etnia || typeof state.etnia !== 'object' || Array.isArray(state.etnia)) state.etnia = {};
        const thread = Array.isArray(state.etnia[activeMe.id]) ? state.etnia[activeMe.id] : [];
        earlier = [...thread].reverse().find(item => item.role === 'user')?.text || '';
        userMsg = { id: userMsgId, role: 'user', text: question, createdAt: Date.now() };
        thread.push(userMsg);
        state.etnia[activeMe.id] = thread.slice(-40);
      });
      const rt = getRealtime();
      rt.persistAiReply = async ({ userId, reply }) => {
        await transact(state => {
          if (!state.etnia || typeof state.etnia !== 'object' || Array.isArray(state.etnia)) state.etnia = {};
          const thread = Array.isArray(state.etnia[userId]) ? state.etnia[userId] : [];
          thread.push({ id: reply.id, role: 'etnia', text: reply.text, sourceTitle: reply.sourceTitle || '', revised: reply.revised || '', createdAt: reply.createdAt || Date.now() });
          state.etnia[userId] = thread.slice(-40);
        });
      };
      await rt.publishDomainEvent('ai', aiChatChannel(convId), 'ai.message.created', {
        entityId: userMsgId,
        seq: 1,
        payload: { conversation_id: convId, message: userMsg }
      });
      await rt.enqueueAiJob({ type: 'etnia', conversationId: convId, userId: activeMe.id, messageId: userMsgId, question, earlier });
      res.statusCode = 202;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, status: 'queued', conversation_id: convId, message_id: userMsgId }));
    }
    // Etnias Entregas 2.0 — Ações logísticas assíncronas (Melhor Envio / CEP) executadas fora do lock de escrita.
    if (shippingUserActions.includes(body.action) || shippingAdminActions.includes(body.action)) {
      const snap = (await readState()).data;
      const curAcc = sessionAccount(snap, session);
      if (!curAcc) fail(401, 'Entre novamente para continuar.');
      const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
      const origin = `${proto}://${req.headers.host || '127.0.0.1'}`;
      const prevNoticesLen = (snap.shippingNotices || []).length;
      const orderSnapshots = new Map((snap.marketOrders || []).map(o => [o.id, { status: o.status, trackingCode: o.trackingCode || '' }]));
      const result = shippingAdminActions.includes(body.action)
        ? await handleShippingAdminAction({ baseDir: localDataDir(), state: snap, actor: curAcc, body, origin })
        : await handleShippingUserAction({ baseDir: localDataDir(), state: snap, account: curAcc, body, origin });
      const newNotices = (snap.shippingNotices || []).slice(prevNoticesLen);
      const changedOrders = (snap.marketOrders || []).filter(o => {
        const old = orderSnapshots.get(o.id);
        return old && (old.status !== o.status || (old.trackingCode || '') !== (o.trackingCode || ''));
      }).map(o => ({ id: o.id, status: o.status, trackingCode: o.trackingCode || '', updatedAt: o.updatedAt || Date.now() }));
      let latestData = snap;
      if (newNotices.length || changedOrders.length) {
        const txRes = await transact(st => {
          if (newNotices.length) {
            st.shippingNotices ||= [];
            st.shippingNotices.push(...newNotices);
            if (st.shippingNotices.length > 600) st.shippingNotices = st.shippingNotices.slice(-600);
          }
          for (const ch of changedOrders) {
            const ord = (st.marketOrders || []).find(o => o.id === ch.id);
            if (ord) { ord.status = ch.status; ord.trackingCode = ch.trackingCode; ord.updatedAt = ch.updatedAt; }
          }
        });
        latestData = txRes.data;
      }
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      if (shippingAdminActions.includes(body.action)) {
        const adminAcc = latestData.accounts.find(a => a.id === curAcc.id);
        return res.end(JSON.stringify({ ...adminView(latestData, adminAcc, new URL(req.url, 'http://local').searchParams), ok: true, ...result }));
      }
      return res.end(JSON.stringify({ ok: true, ...result }));
    }
    if (whatsappAdminActions.includes(body.action)) {
      const snap = (await readState()).data;
      const curAcc = sessionAccount(snap, session);
      if (!curAcc) fail(401, 'Entre novamente para continuar.');
      if (roleOf(curAcc, process.env) !== 'admin') fail(403, 'Só administradores podem gerenciar o WhatsApp do servidor.');
      const result = await handleWhatsAppAdminAction({ body, env: process.env });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, ...result }));
    }
    if (body.action === 'guardiao_satelite_buscar' || body.action === 'guardiao_satelite_importar') {
      const snap = (await readState()).data;
      const curAcc = sessionAccount(snap, session);
      if (!curAcc) fail(401, 'Entre novamente para continuar.');
      const gr = getGuardiaoRole(snap, curAcc, process.env);
      const isGen = !!gr.isGeneralAdmin;
      const isLid = !isGen && !!gr.isActive && gr.role === 'lideranca';
      if (!isGen && !isLid) fail(403, 'Acesso restrito a administradores e lideranças no Painel Administrativo.');
      const terrasAll = snap.guardiao?.terras || [];
      const terrIds = Array.isArray(gr.gestor?.territoriosIds) ? gr.gestor.territoriosIds : [];
      const povoId = gr.gestor?.povoId || '';
      const allowedTerras = isGen ? terrasAll : terrasAll.filter(t => terrIds.includes(t.id) || (povoId && t.povo_id === povoId));

      if (body.action === 'guardiao_satelite_buscar') {
        const terraId = String(body.terraId || '').trim();
        let terra = terraId ? allowedTerras.find(t => t.id === terraId) : null;
        if (isLid && !terra) terra = allowedTerras[0] || null;
        if (isLid && !terra) fail(403, 'Nenhuma terra demarcada vinculada ao seu perfil de liderança.');
        const resBusca = await searchSatelliteFires({
          terra,
          uf: isGen ? String(body.uf || '').trim() : '',
          municipio: isGen ? String(body.municipio || '').trim() : '',
          dias: Number(body.dias) || 3
        });
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        return res.end(JSON.stringify({ ok: true, ...resBusca }));
      }
      const itens = Array.isArray(body.itens) ? body.itens : [];
      const allowedTerraIds = new Set(allowedTerras.map(t => t.id));
      const safeItens = isGen ? itens : itens.filter(it => !it?.terraId || allowedTerraIds.has(String(it.terraId)));
      let imp = { added: 0, skipped: 0, totalDenuncias: 0 };
      await transact(st => { imp = importSatelliteFiresToState(st, curAcc, safeItens); });
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      return res.end(JSON.stringify({ ok: true, ...imp }));
    }
    if (!chatActions.includes(body.action) && !extrasActions.includes(body.action) && !pageActions.includes(body.action) && !eventActions.includes(body.action) && !jobActions.includes(body.action) && !coletaActions.includes(body.action) && !guardiaoActions.includes(body.action) && !biomasActions.includes(body.action) && !fotogravosActions.has(body.action) && !blogActions.includes(body.action) && !communityActions.includes(body.action) && !conexaoActions.includes(body.action) && !marketStoreActions.includes(body.action) && !callActions.includes(body.action) && !groupCallActions.includes(body.action) && !adminActions.includes(body.action) && !i18nActions.includes(body.action) && !pushActions.includes(body.action) && !liveActions.includes(body.action) && !accountActions.includes(body.action) && !planActions.includes(body.action) && !boostActions.includes(body.action) && !saberesActions.includes(body.action) && !marketActions.includes(body.action) && !filmeActions.includes(body.action) && !paymentActions.includes(body.action) && !paymentUserActions.includes(body.action) && !['announcement_dismiss', 'notifications_seen', 'notifications_read_one', 'notifications_dismiss', 'guardiao_vault_unlock', 'guardiao_vault_lock', 'password_change', 'publish', 'repost', 'react', 'comment', 'vote', 'save', 'delete', 'dm', 'join', 'follow', 'friend', 'friend_decline', 'profile_update', 'enroll_saber', 'like_music', 'module_submit', 'module_delete', 'etnia', 'iara_request', 'iara_cancel', 'story_create', 'story_delete', 'story_report', 'story_seen', 'story_react', 'story_reply', 'profile_media', 'comment_like', 'comment_delete', 'post_edit', 'post_report', 'availability_set', 'tupan_announce', 'turiawara_announce', 'turiawara_score_save'].includes(body.action)) fail(400, 'Ação desconhecida.');
    if (body.action === 'publish') {
      body.text = text(plainText(body.text || ''), 5000, false);
      if (!['public', 'friends', 'private'].includes(body.audience)) fail(400, 'Escolha quem pode ver a publicação.');
      if (body.feeling && !feelings.includes(body.feeling)) fail(400, 'Sentimento inválido.');
      if (body.poll && (!Array.isArray(body.poll) || body.poll.length < 2 || body.poll.length > 4 || body.poll.some(v => typeof v !== 'string' || !v.trim() || v.length > 100))) fail(400, 'Preencha de duas a quatro opções da enquete.');
      if (typeof body.location === 'string' && body.location.trim()) {
        body.location = text(body.location, 120).replace(/[\r\n]+/g, ' ');
        if (body.location.length < 2) fail(400, 'Escreva a localização com pelo menos 2 caracteres.');
      } else body.location = '';
      // Carrossel: até 10 fotos; a primeira vira o media da publicação (filtros, miniaturas e reposts seguem iguais).
      if (body.photos != null && (!Array.isArray(body.photos) || body.photos.length > 10)) fail(400, 'Escolha até 10 fotos por publicação.');
      if (body.photos?.length && (body.media || body.uploadedMediaId || body.file)) fail(400, 'Uma publicação com várias fotos não leva vídeo nem arquivo.');
      if (!body.text?.trim() && !body.media && !body.uploadedMediaId && !body.file && !body.photos?.length && !body.audio) fail(400, 'Escreva o que fica visível para quem vê a publicação.');
      photoUploads = (body.photos || []).map(mediaInput);
      if (photoUploads.some(p => p?.kind !== 'image')) fail(400, 'No carrossel, todas precisam ser fotos PNG, JPG, GIF ou WebP.');
      if (body.uploadedMediaId) {
        const claimed = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedMediaId, ['video', 'image']);
        upload = { id: claimed.id, kind: claimed.kind, name: claimed.name, bytes: { length: claimed.bytes }, width: claimed.width, height: claimed.height, orientation: claimed.orientation, preUploaded: true };
      } else {
        upload = photoUploads[0] || mediaInput(body.media);
      }
      // MOMENTOS / Vídeos: padrão até 30 min (1800 s, configurável). Em MP4 inline a duração vem do cabeçalho; no upload fragmentado o ffprobe já validou.
      if (upload?.kind === 'video' && !upload.preUploaded && mp4Seconds(upload.bytes) > MAX_VIDEO_SECONDS + 1) fail(400, 'O vídeo passa da duração máxima permitida.');
      if (upload?.kind === 'video' && body.subtitles != null) body._parsedSubtitles = normalizeSubtitles(body.subtitles);
      if (upload?.kind === 'video' && body.poster) {
        try { posterUpload = mediaInput(body.poster); } catch { posterUpload = null; }
        if (posterUpload && (posterUpload.kind !== 'image' || posterUpload.bytes.length > 400 * 1024)) posterUpload = null;
        if (posterUpload) await saveMedia(posterUpload.id, posterUpload.bytes, posterUpload.type);
      }
      for (const p of photoUploads.slice(1)) await saveMedia(p.id, p.bytes, p.type);
      fileUpload = mediaInput(body.file);
      if (fileUpload && fileUpload.kind !== 'file') fail(400, 'O arquivo precisa ser PDF, TXT, DOC ou DOCX.');
      if (upload?.kind === 'file' && fileUpload) fail(400, 'A publicação leva um único arquivo.');
      audioUpload = mediaInput(body.audio);
      if (audioUpload && audioUpload.kind !== 'audio') fail(400, 'O áudio precisa ser MP3, M4A, OGG ou WebM.');
      body._bgColor = typeof body.bgColor === 'string' && postBgColors.includes(body.bgColor) && !upload && !fileUpload && !photoUploads.length && !body.poll ? body.bgColor : '';
      if (upload && !upload.preUploaded) await saveMedia(upload.id, upload.bytes, upload.type);
      if (fileUpload) await saveMedia(fileUpload.id, fileUpload.bytes, fileUpload.type);
      if (audioUpload) await saveMedia(audioUpload.id, audioUpload.bytes, audioUpload.type);
    }
    if (pageUploadActions.includes(body.action)) upload = await pagesPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (blogUploadActions.includes(body.action)) upload = await blogsPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (communityUploadActions.includes(body.action)) upload = await communitiesPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (conexaoUploadActions.includes(body.action)) upload = await conexaoPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (marketUploadActions.includes(body.action)) upload = await marketPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (eventUploadActions.includes(body.action)) upload = await eventsPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (jobUploadActions.includes(body.action)) upload = await jobsPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (coletaUploadActions.includes(body.action)) upload = await coletaPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (guardiaoUploadActions.includes(body.action)) {
      upload = await guardiaoPrepareUpload(body, { mediaInput, saveMedia });
      if (body.uploadedVideoId) {
        const claimedVid = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedVideoId, ['video']);
        upload.videoId = claimedVid.id;
      }
    }
    // O vídeo do registro é sempre o que a própria conta enviou.
    if (body.action === 'biomas_especie_create') body.videoId = body.uploadedVideoId ? (await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedVideoId, ['video'])).id : '';
    if (fotogravosUploadActions.has(body.action)) upload = await fotogravosPrepareUpload(body, { mediaInput, saveMedia, dataDir: localDataDir() });
    if (extrasUploadActions.includes(body.action)) upload = await extrasPrepareUpload(body, signedIn, { mediaInput, saveMedia });
    if (localDataDir()) { // o registro de quem enviou fica no disco
      if (upload && ['blog_media_upload', 'community_media', 'event_cover'].includes(body.action) && !body.communityId && !body.eventId) await registerUpload(localDataDir(), signedIn.id, upload);
      const ids = new Set((Object.hasOwn(arquivosDoPedido, body.action) ? arquivosDoPedido[body.action](body) : []).map(v => String(v || '')).filter(v => /^[a-f0-9-]{36}$/i.test(v)));
      if (ids.size) {
        const atual = (await readState()).data, meus = blogFilesOf(atual, signedIn.id);
        if (body.action === 'event_update') meus.add((atual.events || []).find(e => e.id === body.eventId)?.coverId);
        for (const id of ids) if (!meus.has(id)) await claimUploadedMedia(localDataDir(), signedIn.id, id, ['image']);
      }
    }
    // MEGA-UTAC3 A: comentário aceita `media` (até 4 fotos, mesmo formato inline das outras ações); salvas antes da escrita e apagadas se a ação falhar.
    if (body.action === 'comment' && body.media != null) {
      // Aceita o formato novo (lista, MEGA-UTAC3 A: até 4 fotos) e o antigo da main (um objeto {data,name}).
      const commentMediaList = Array.isArray(body.media) ? body.media : [body.media];
      if (!commentMediaList.length || commentMediaList.length > 4 || commentMediaList.some(m => !m || typeof m !== 'object')) fail(400, 'Escolha até 4 fotos por comentário.');
      photoUploads = commentMediaList.map(mediaInput).filter(Boolean);
      if (photoUploads.some(p => p.kind !== 'image')) fail(400, 'No comentário, as fotos precisam ser PNG, JPG, GIF ou WebP.');
      for (const p of photoUploads) await saveMedia(p.id, p.bytes, p.type);
    }
    if (body.action === 'dm') {
      if (body.uploadedMediaId) {
        const claimed = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedMediaId, ['video', 'image']);
        upload = { id: claimed.id, kind: claimed.kind, name: claimed.name, bytes: claimed.bytes, width: claimed.width, height: claimed.height, orientation: claimed.orientation, preUploaded: true };
      } else {
        upload = mediaInput(body.media);
        if (upload) await saveMedia(upload.id, upload.bytes, upload.type);
      }
    }
    if ((body.action === 'chat_group_create' || body.action === 'chat_group_update') && body.avatar) {
      upload = mediaInput(body.avatar);
      if (!upload || upload.kind !== 'image' || upload.bytes.length > 2 * 1024 * 1024) fail(400, 'A imagem do grupo precisa ser PNG, JPG, GIF ou WebP de até 2 MB.');
      await saveMedia(upload.id, upload.bytes, upload.type);
    }
    if (body.action === 'profile_media') {
      if (!['avatar', 'cover'].includes(body.kind)) fail(400, 'Escolha foto de perfil ou capa.');
      if (body.media !== null) {
        upload = mediaInput(body.media);
        if (!upload || upload.kind !== 'image') fail(400, 'Escolha uma imagem PNG, JPG ou WebP de até 2 MB.');
        await saveMedia(upload.id, upload.bytes, upload.type);
      }
    }
    if ((body.action === 'trilha_save' || body.action === 'trilha_propose') && body.cover) {
      upload = mediaInput(body.cover);
      if (upload.kind !== 'image') fail(400, 'A capa precisa ser uma foto PNG, JPG, GIF ou WebP.');
      await saveMedia(upload.id, upload.bytes, upload.type);
    }
    let marketExtras = {};
    if (body.action === 'market_save') {
      const inlinePhotos = Array.isArray(body.photos) ? body.photos : [];
      const prePhotoIds = Array.isArray(body.uploadedPhotoIds) ? body.uploadedPhotoIds : [];
      if (inlinePhotos.length + prePhotoIds.length > MAX_MARKET_PHOTOS) fail(400, `Escolha até ${MAX_MARKET_PHOTOS} fotos gerais por produto.`);
      const inlineUploads = inlinePhotos.map(mediaInput);
      if (inlineUploads.some(p => p?.kind !== 'image')) fail(400, 'As fotos precisam ser PNG, JPG, GIF ou WebP.');
      for (const p of inlineUploads) await saveMedia(p.id, p.bytes, p.type);
      const claimedPhotos = [];
      for (const uid of prePhotoIds) {
        const claimed = await claimUploadedMedia(localDataDir(), signedIn.id, uid, ['image']);
        claimedPhotos.push({ id: claimed.id, kind: 'image', name: claimed.name || 'foto.jpg' });
      }
      photoUploads = [...inlineUploads, ...claimedPhotos];

      if (body.uploadedVideoId) {
        const claimedVid = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedVideoId, ['video']);
        marketExtras.video = { id: claimedVid.id, kind: 'video', name: claimedVid.name || 'produto.mp4' };
      }
      if (body.uploadedVideoCoverId) {
        const claimedCov = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedVideoCoverId, ['image']);
        marketExtras.videoCover = { id: claimedCov.id, kind: 'image', name: claimedCov.name || 'capa.jpg' };
      } else if (body.videoCover) {
        const cov = mediaInput(body.videoCover);
        if (!cov || cov.kind !== 'image') fail(400, 'A capa do vídeo precisa ser uma imagem PNG, JPG ou WebP.');
        await saveMedia(cov.id, cov.bytes, cov.type);
        marketExtras.videoCover = { id: cov.id, kind: 'image', name: cov.name || 'capa.jpg' };
      }

      if (Array.isArray(body.variations)) {
        if (body.variations.length > MAX_MARKET_VARIATIONS) fail(400, `Cadastre até ${MAX_MARKET_VARIATIONS} variações por produto.`);
        const variationUploads = [];
        for (const v of body.variations) {
          const vInline = Array.isArray(v?.photos) ? v.photos : [];
          const vPre = Array.isArray(v?.uploadedPhotoIds) ? v.uploadedPhotoIds : [];
          if (vInline.length + vPre.length > MAX_VARIATION_PHOTOS) fail(400, `Cada variação aceita até ${MAX_VARIATION_PHOTOS} fotos.`);
          const vInUps = vInline.map(mediaInput);
          if (vInUps.some(p => p?.kind !== 'image')) fail(400, 'As fotos das variações precisam ser PNG, JPG, GIF ou WebP.');
          for (const p of vInUps) await saveMedia(p.id, p.bytes, p.type);
          const vClaimed = [];
          for (const uid of vPre) {
            const cl = await claimUploadedMedia(localDataDir(), signedIn.id, uid, ['image']);
            vClaimed.push({ id: cl.id, kind: 'image', name: cl.name || 'variacao.jpg' });
          }
          variationUploads.push([...vInUps, ...vClaimed]);
        }
        marketExtras.variationUploads = variationUploads;
      }
    }
    if (body.action === 'filme_save' && body.cover) {
      upload = mediaInput(body.cover);
      if (upload?.kind !== 'image') fail(400, 'A capa precisa ser uma foto PNG, JPG, GIF ou WebP.');
      await saveMedia(upload.id, upload.bytes, upload.type);
    }
    if (body.action === 'story_create') {
      body.text = text(body.text ?? '', 280, false);
      if (body.uploadedMediaId) {
        const claimed = await claimUploadedMedia(localDataDir(), signedIn.id, body.uploadedMediaId, ['video', 'image']);
        upload = { id: claimed.id, kind: claimed.kind, name: claimed.name, preUploaded: true };
      } else {
        upload = mediaInput(body.media);
        if (upload && !['image', 'video'].includes(upload.kind)) fail(400, 'Escolha uma foto ou um vídeo para o story.');
        if (upload) await saveMedia(upload.id, upload.bytes, upload.type);
      }
      if (!body.text && !upload) fail(400, 'Escreva um texto ou escolha uma foto ou um vídeo.');
    }
    if (body.action === 'admin_branding_upload' && !body.remove) {
      if (roleOf(signedIn) !== 'admin') fail(403, 'Só administradores podem enviar imagens do cadastro e login.');
      upload = mediaInput(body.media);
      if (!upload || upload.kind !== 'image') fail(400, 'Envie uma imagem PNG, JPG, WebP ou GIF de até 2 MB.');
      await saveMedia(upload.id, upload.bytes, upload.type);
    }
    if (body.action === 'admin_feed_campaign_save' && body.media) {
      if (roleOf(signedIn) !== 'admin') fail(403, 'Só administradores podem publicar banners de campanha no feed.');
      upload = mediaInput(body.media);
      if (!upload || upload.kind !== 'image') fail(400, 'A imagem da campanha precisa ser PNG, JPG, WebP ou GIF.');
      await saveMedia(upload.id, upload.bytes, upload.type);
    }
    const rotateActions = ['contact_update'];
    const rotatedSession = rotateActions.includes(body.action) ? await createSession(signedIn.id, secret) : null;
    if (rotatedSession) stampSession(rotatedSession.session, req.headers['user-agent']);
    let removedIds = [], filmeResult = null, saberResult = null, marketResult = null, marketStoreResult = null, callResult = null, gcallResult = null, chatResult = null, etniaRt = null, adminResult = null, pageResult = null, eventResult = null, jobResult = null, coletaResult = null, guardiaoResult = null, guardiaoAdminResult = null, biomasResult = null, fotogravosResult = null, blogResult = null, communityResult = null, conexaoResult = null, paymentResult = null, planResult = null, pushNotice = null, mentionNotice = null, liveResult = null, accountResult = null, boostResult = null, followResult = null, didRotateSession = false;
    const idOf = key => /^id:/.test(key || '') ? key.slice(3) : null;
    const { data } = await transact(state => {
      removedIds = [];
      const currentAccount = sessionAccount(state, session);
      if (!currentAccount) fail(401, 'Entre novamente para continuar.');
      assertProfileCompleteForAction(currentAccount, body.action);
      const me = member(currentAccount);
      activeMe = me;
      if (state.limits) delete state.limits; // limite por minuto agora fica em memória (antes do transact)
      settleCalls(state);
      settleGroupCalls(state);
      settleLives(state);
      if (callActions.includes(body.action)) { callResult = callAction(state, me, body); if (callResult.notify?.length) pushNotice = { to: callResult.notify, payload: callResult.push }; return; }
      if (groupCallActions.includes(body.action)) { gcallResult = groupCallAction(state, me, body); if (gcallResult.notify?.length) pushNotice = { to: gcallResult.notify, payload: gcallResult.push }; return; }
      if (liveActions.includes(body.action)) { liveResult = liveAction(state, me, body); if (liveResult.notify?.length) pushNotice = { to: liveResult.notify, payload: liveResult.push }; return; }
      if (guardiaoAdminActions.includes(body.action)) {
        guardiaoAdminResult = guardiaoAdminAction(state, currentAccount, body, process.env, Date.now(), upload);
        if (guardiaoAdminResult?.removedIds) removedIds.push(...guardiaoAdminResult.removedIds);
        if (guardiaoAdminResult?.broadcastPush) {
          const bp = guardiaoAdminResult.broadcastPush;
          const allPushIds = Object.keys(state.pushSubscriptions || {}).filter(uid => uid && uid !== bp.excludeUserId && (!bp.to || bp.to.includes(uid)));
          if (allPushIds.length) pushNotice = { to: allPushIds, payload: { title: bp.title, body: bp.body, href: bp.url, tag: bp.tag } };
        }
        return;
      }
      if (adminActions.includes(body.action)) { adminResult = adminAction(state, currentAccount, body, process.env, Date.now(), upload); if (adminResult.removedIds) removedIds.push(...adminResult.removedIds); return; }
      if (i18nActions.includes(body.action)) { i18nAction(state, currentAccount, body); return; }
      if (pushActions.includes(body.action)) { pushAction(state, me, body); return; }
      if (pageActions.includes(body.action)) { pageResult = pageAction(state, currentAccount, body, upload); if (pageResult?.removedIds) removedIds.push(...pageResult.removedIds); return; }
      if (eventActions.includes(body.action)) { eventResult = eventAction(state, currentAccount, body, upload); if (eventResult?.removedIds) removedIds.push(...eventResult.removedIds); return; }
      if (jobActions.includes(body.action)) { jobResult = jobAction(state, currentAccount, body, upload); if (jobResult?.removedIds) removedIds.push(...jobResult.removedIds); return; }
      if (coletaActions.includes(body.action)) { coletaResult = coletaAction(state, currentAccount, body, upload); if (coletaResult?.removedIds) removedIds.push(...coletaResult.removedIds); return; }
      if (biomasActions.includes(body.action)) {
        biomasResult = biomasAction(state, currentAccount, body);
        return;
      }
      if (guardiaoActions.includes(body.action)) {
        guardiaoResult = guardiaoAction(state, currentAccount, body, upload);
        if (guardiaoResult?.removedIds) removedIds.push(...guardiaoResult.removedIds);
        if (guardiaoResult?.broadcastPush) {
          const bp = guardiaoResult.broadcastPush;
          const allPushIds = Object.keys(state.pushSubscriptions || {}).filter(uid => uid && uid !== bp.excludeUserId && (!bp.to || bp.to.includes(uid)));
          if (allPushIds.length) pushNotice = { to: allPushIds, payload: { title: bp.title, body: bp.body, href: bp.url, tag: bp.tag } };
        }
        return;
      }
      if (fotogravosActions.has(body.action)) {
        fotogravosResult = fotogravosAction(state, currentAccount, body, upload, { baseDir: localDataDir() });
        if (body.action === 'fotogravos_order_create' && fotogravosResult?.orders?.length) {
          const totalCents = fotogravosResult.orders.reduce((s, o) => s + (o.grossCents || 0), 0);
          if (totalCents > 0) {
            const firstOrder = fotogravosResult.orders[0];
            const payRes = createPayment({
              baseDir: localDataDir(),
              state,
              userId: currentAccount.id,
              beneficiaryId: fotogravosResult.orders.length === 1 ? (firstOrder.authorUserId || '') : '',
              module: 'servicos',
              referenceId: fotogravosResult.orders.map(o => o.id).join(','),
              amountCents: totalCents,
              paymentMethod: body.paymentMethod || 'pix',
              description: 'Fotógrafos Indígenas: ' + fotogravosResult.orders.map(o => `${o.photoTitle} (${o.licencaLabel})`).slice(0, 3).join(' · '),
              metadata: {
                sourceModule: 'fotografos',
                orderIds: fotogravosResult.orders.map(o => o.id),
                orderCodes: fotogravosResult.orders.map(o => o.code)
              },
              ipAddress: clientIp(req)
            });
            const payId = payRes?.payment?.id || '';
            if (payId) {
              for (const createdOrder of fotogravosResult.orders) {
                const storedOrder = state.fotogravos.orders.find(x => x.id === createdOrder.id);
                if (storedOrder) storedOrder.paymentId = payId;
                createdOrder.paymentId = payId;
              }
              fotogravosResult.payment = payRes.payment;
              fotogravosResult.fotogravos = fotogravosView(state, currentAccount, { baseDir: localDataDir() });
            }
          }
        }
        return;
      }
      if (blogActions.includes(body.action)) { blogResult = blogAction(state, currentAccount, body, upload); if (blogResult?.removedIds) removedIds.push(...blogResult.removedIds); return; }
      if (conexaoActions.includes(body.action)) { conexaoResult = conexaoAction(state, currentAccount, body, upload); if (conexaoResult?.removedIds) removedIds.push(...conexaoResult.removedIds); activeMe = member(currentAccount); return; }
      if (extrasActions.includes(body.action)) { const r = extrasAction(state, currentAccount, body, upload); if (r.removedIds) removedIds.push(...r.removedIds); activeMe = member(currentAccount); return; }
      if (accountActions.includes(body.action)) {
        accountResult = accountAction(state, currentAccount, body, session.id);
        if (accountResult?.rotateSession && rotatedSession) {
          currentAccount.sessions = (currentAccount.sessions || []).filter(item => item.id !== session.id);
          addSession(currentAccount, rotatedSession.session);
          didRotateSession = true;
        }
        activeMe = member(currentAccount);
        return;
      }
      if (planActions.includes(body.action)) { planResult = planAction(state, currentAccount, body); return; }
      if (paymentUserActions.includes(body.action)) {
        const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
        if (body.action === 'payment_create') {
          paymentResult = createPayment({ baseDir: localDataDir(), state, userId: currentAccount.id, beneficiaryId: body.beneficiaryId || '', module: body.module, referenceId: body.referenceId, amountCents: body.amountCents ?? parseCents(body.amount), paymentMethod: body.paymentMethod || 'pix', description: body.description, metadata: body.metadata || {}, idempotencyKey: body.idempotencyKey || '', ipAddress: ip });
        } else if (body.action === 'payment_submit_receipt') {
          paymentResult = submitPaymentReceipt({ baseDir: localDataDir(), state, paymentId: body.paymentId, userId: currentAccount.id, fileName: body.fileName || 'comprovante.png', dataUrl: body.dataUrl || '', ipAddress: ip });
        } else if (body.action === 'payment_cancel') {
          paymentResult = cancelPayment({ baseDir: localDataDir(), state, actor: currentAccount, paymentId: body.paymentId, justification: body.justification || '', isAdmin: false, ipAddress: ip });
        } else if (body.action === 'wallet_topup_create') {
          const amtCents = body.amountCents ?? parseCents(body.amount);
          const method = ['pix', 'transfer_manual', 'card_credit', 'card_debit'].includes(body.paymentMethod) ? body.paymentMethod : 'pix';
          paymentResult = createPayment({
            baseDir: localDataDir(),
            state,
            userId: currentAccount.id,
            beneficiaryId: '',
            module: 'servicos',
            referenceId: `wallet:${randomUUID()}`,
            amountCents: amtCents,
            paymentMethod: method,
            description: 'Recarga na Carteira Etnias',
            metadata: { kind: 'wallet_topup', userId: currentAccount.id },
            idempotencyKey: body.idempotencyKey || '',
            ipAddress: ip
          });
        } else if (body.action === 'payment_pay_wallet') {
          paymentResult = payWithWallet({ baseDir: localDataDir(), state, actor: currentAccount, paymentId: body.paymentId });
        }
        return;
      }
      if (boostActions.includes(body.action)) { boostResult = boostAction(state, me, currentAccount, body); return; }
      if (saberesActions.includes(body.action)) { saberResult = saberesAction(state, me, body, upload); removedIds.push(...saberResult.removedIds); return; }
      if (marketActions.includes(body.action)) { marketResult = marketAction(state, me, body, photoUploads, marketExtras); removedIds.push(...marketResult.removedIds); return; }
      if (marketStoreActions.includes(body.action)) { marketStoreResult = marketStoreAction(state, currentAccount, body, upload); if (marketStoreResult?.removedIds) removedIds.push(...marketStoreResult.removedIds); return; }
      if (filmeActions.includes(body.action)) { filmeResult = filmeAction(state, me, body, upload); removedIds.push(...filmeResult.removedIds); return; }
      if (paymentActions.includes(body.action)) { paymentResult = paymentAction(state, me, body); return; }
      if (body.action === 'announcement_dismiss') {
        if (!(state.announcements || []).some(a => a.id === body.id)) fail(404, 'Comunicado não encontrado.');
        state.announcementDismiss ||= {}; state.announcementDismiss[me.id] = [...new Set([...(state.announcementDismiss[me.id] || []), body.id])].slice(-100);
        return;
      }
      if (chatActions.includes(body.action)) {
        chatResult = chatAction(state, me, body, upload);
        if (chatResult.removedId) removedIds.push(chatResult.removedId);
        if (chatResult.duplicate && upload) removedIds.push(upload.id);
        if (chatResult.notify?.length) pushNotice = { to: chatResult.notify, payload: chatResult.push };
        return;
      }
      if (communityActions.includes(body.action)) {
        ensureCommunitiesConfig(state);
        communityResult = communityAction(state, me, body, upload);
        if (communityResult.removedIds) removedIds.push(...communityResult.removedIds);
        const changed = (state.communities || []).find(c => c.id === body.communityId);
        if (changed) syncCommunityChat(state, changed);
        return;
      }
      if (body.action === 'turiawara_announce') {
        // Sem postagem automática ao iniciar partida — o usuário compartilha manualmente dentro do jogo se quiser.
        return;
      }
      if (body.action === 'turiawara_score_save') {
        const matchId = String(body.matchId || '').trim().slice(0, 64);
        const manualShare = Boolean(body.manualShare);
        const distance = Math.max(0, Math.min(200000, Math.floor(Number(body.distance) || 0)));
        const coins = Math.max(0, Math.min(20000, Math.floor(Number(body.coins) || 0)));
        const hunters = Math.max(0, Math.min(5000, Math.floor(Number(body.hunters) || 0)));
        const rawScore = Math.max(0, Math.floor(Number(body.score) || 0));
        const maxPlausible = Math.floor(distance / 10) * 10 + coins * 20 + hunters * 50 + Math.max(50, Math.floor(distance / 15) * 10) + 500;
        const score = Math.min(rawScore, maxPlausible);
        state.turiawaraSeenMatches ||= {};
        if (matchId && state.turiawaraSeenMatches[matchId]) return;
        if (matchId) {
          state.turiawaraSeenMatches[matchId] = Date.now();
          const seenKeys = Object.keys(state.turiawaraSeenMatches);
          if (seenKeys.length > 500) delete state.turiawaraSeenMatches[seenKeys[0]];
        }
        state.turiawaraRecords ||= {};
        const prev = state.turiawaraRecords[me.id] || { id: me.id, name: me.name || me.handle || 'Guerreiro(a)', handle: me.handle || '', score: 0, distance: 0, coins: 0 };
        const nextRec = {
          id: me.id,
          name: me.name || prev.name,
          handle: me.handle || prev.handle,
          score: Math.max(prev.score || 0, score),
          distance: Math.max(prev.distance || 0, distance),
          coins: Math.max(prev.coins || 0, coins),
          updatedAt: Date.now()
        };
        state.turiawaraRecords[me.id] = nextRec;
        const sortedRanking = Object.values(state.turiawaraRecords).sort((a, b) => (b.score || 0) - (a.score || 0));
        const rankPos = sortedRanking.findIndex(r => r.id === me.id) + 1;
        if (manualShare) {
          const rankTag = rankPos > 0 ? ` · Ranking Etnias: #${rankPos}º` : '';
          const feedText = `🏆 Meu recorde no TURIWARA: ${nextRec.score} pts e ${nextRec.distance} m percorridos${rankTag}! Venha jogar em /jogos/?jogo=turiawara`;
          state.posts ||= [];
          state.posts.unshift({
            id: randomUUID(),
            authorId: me.id,
            author: me.name || me.handle || 'Guerreiro(a)',
            text: feedText,
            origin: 'preview',
            createdAt: Date.now(),
            audience: 'public',
            communityId: '',
            communityName: '',
            feeling: '',
            location: '',
            reactions: {},
            comments: [],
            saves: [],
            shares: 0,
            turiawaraMatch: { status: 'finished', score, distance, coins, bestScore: nextRec.score, bestDistance: nextRec.distance, rankPos }
          });
        }
        return;
      }
      const post = state.posts.find(p => p.id === body.postId);
      // Decisão do operador (2026-11-30): a equipa pode remover um comentário numa publicação de audiência
      // privada — abuso é abuso, independentemente de quem vê o post. Vale SÓ para comment_delete e SÓ para
      // admin/moderator: as outras acções continuam a exigir visibilidade, e quem não é equipa continua a 404.
      const staffCommentDelete = body.action === 'comment_delete' && !!post && ['admin', 'moderator'].includes(roleOf(me));
      if (['repost', 'react', 'comment', 'vote', 'save', 'delete', 'comment_like', 'comment_delete', 'post_edit', 'post_report'].includes(body.action)
        && (!post || (!visible(post, me, state) && !staffCommentDelete))) fail(404, 'Publicação não encontrada.');
      switch (body.action) {
        case 'profile_update': {
          const nextName = personName(body.name);
          const nextBio = text(String(body.bio ?? ''), 280, false);
          const nextAffiliation = text(String(body.affiliation ?? ''), 80, false);
          // Pronomes (ela/dela, ele/dele, elu/delu…): campo livre e opcional, mostrado no perfil.
          const nextPronouns = body.pronouns === undefined ? currentAccount.pronouns || '' : text(plainText(String(body.pronouns)).replace(/\s+/g, ' '), 30, false);
          // Pertencimento é autodeclarado e opcional; o povo só faz sentido para quem se declara indígena.
          if (body.belonging !== undefined && !['indigena', 'nao_indigena', ''].includes(body.belonging)) fail(400, 'Opção de pertencimento inválida.');
          const nextPovo = text(String(body.povo ?? ''), 80, false);
          // Povo e pertencimento são dados sensíveis (LGPD art. 11): só com consentimento específico, registrado e revogável.
          if (sensitiveChange(currentAccount, body.belonging, body.belonging === 'indigena' ? nextPovo : '')) {
            if (body.consentSensitive !== true && !currentAccount.consent?.sensitive) fail(400, 'Para informar seu povo ou pertencimento, marque o consentimento: são dados sensíveis e só aparecem se você quiser.');
            recordConsent(currentAccount, 'sensitive', true);
          }
          currentAccount.name = nextName;
          currentAccount.bio = nextBio;
          currentAccount.affiliation = nextAffiliation;
          currentAccount.pronouns = nextPronouns;
          if (body.city !== undefined) {
            const nextCity = text(String(body.city || ''), 80, false);
            const nextUf = text(String(body.uf || ''), 3, false).toUpperCase();
            if (nextUf && !/^[A-Z]{2,3}$/.test(nextUf)) fail(400, 'UF inválida.');
            if (nextCity) { currentAccount.location = { city: nextCity, uf: nextUf, setAt: Date.now() }; recordConsent(currentAccount, 'location', true); }
            else delete currentAccount.location;
          }
          if (body.belonging !== undefined) { currentAccount.belonging = body.belonging; currentAccount.povo = body.belonging === 'indigena' ? nextPovo : ''; }
          for (const p of state.posts || []) {
            if (p.authorId === me.id) p.author = nextName;
          }
          activeMe = member(currentAccount);
          break;
        }
        case 'profile_media': {
          const field = body.kind === 'avatar' ? 'avatarId' : 'coverId';
          if (currentAccount[field]) removedIds.push(currentAccount[field]);
          if (upload) currentAccount[field] = upload.id; else delete currentAccount[field];
          // A imagem trazida do Etnias antigo tem prioridade nas leituras: trocar ou apagar também a retira.
          delete currentAccount[body.kind === 'avatar' ? 'avatarUrl' : 'coverUrl'];
          activeMe = member(currentAccount);
          break;
        }
        case 'story_create': {
          // shortcut: limpeza física ocorre ao criar outro story; usar coleta agendada em produção.
          removedIds = (state.stories || []).filter(item => item.expiresAt <= Date.now()).map(item => item.media?.id).filter(Boolean);
          state.stories = (state.stories || []).filter(item => item.expiresAt > Date.now());
          if (state.stories.filter(item => item.authorId === me.id).length >= 5) fail(409, 'Você já tem 5 stories ativos. Apague um ou espere um expirar (eles somem em 24 horas).');
          if (capacity('stories', state.stories.length, Number(process.env.OPY_MAX_STORIES) || 5000)) fail(409, 'O Etnias está com muitos stories agora. Tente de novo em instantes.');
          const createdAt = Date.now();
          state.stories.unshift({ id: randomUUID(), authorId: me.id, author: me.name, text: body.text, createdAt, expiresAt: createdAt + 86400000, ...(upload ? { media: { id: upload.id, kind: upload.kind, name: upload.name } } : {}) });
          break;
        }
        case 'story_delete': {
          const story = (state.stories || []).find(item => item.id === body.storyId && item.expiresAt > Date.now());
          if (!story) fail(404, 'Story não encontrado.');
          if (story.authorId !== me.id) fail(403, 'Somente quem criou pode excluir este story.');
          removedIds = [story.media?.id].filter(Boolean);
          state.stories = state.stories.filter(item => item.id !== story.id);
          break;
        }
        case 'story_seen': case 'story_react': case 'story_reply': case 'story_report': {
          const story = (state.stories || []).find(item => item.id === body.storyId && item.expiresAt > Date.now());
          if (!story || (story.authorId && (profileAccess(state, me.id, story.authorId) !== 'full' || !canSeeStory(state, me.id, story.authorId)))) fail(404, 'Story não encontrado.');
          if (['story_react', 'story_reply'].includes(body.action) && story.authorId && !canReplyStory(state, me.id, story.authorId)) fail(403, 'Quem publicou não recebe respostas neste story.');
          if (body.action === 'story_report') {
            if (story.authorId === me.id) fail(400, 'Você não pode denunciar o próprio story.');
            const reason = text(String(body.reason || 'Conteúdo impróprio'), 300, false);
            state.storyReports ||= [];
            if (state.storyReports.filter(r => r.authorKey === `id:${me.id}`).length >= 30) fail(409, 'Limite de denúncias atingido.');
            if (!state.storyReports.some(r => r.authorKey === `id:${me.id}` && r.storyId === story.id)) state.storyReports.push({ id: randomUUID(), authorKey: `id:${me.id}`, storyId: story.id, targetKey: `id:${story.authorId}`, excerpt: (story.text || (story.media ? 'Story com mídia' : '')).slice(0, 200), reason, createdAt: Date.now() });
            break;
          }
          if (body.action === 'story_seen') { if (story.authorId !== me.id) { story.views ||= {}; story.views[me.id] ||= Date.now(); } break; }
          if (story.authorId === me.id) fail(400, 'Reaja e responda aos stories de outras pessoas.');
          if (body.action === 'story_react') {
            if (body.reaction !== '' && !storyReactions.includes(body.reaction)) fail(400, 'Reação inválida.');
            story.reactions ||= {};
            story.reactionTimes ||= {};
            if (!body.reaction || story.reactions[me.id] === body.reaction) {
              delete story.reactions[me.id];
              delete story.reactionTimes[me.id];
            } else {
              story.reactions[me.id] = body.reaction;
              story.reactionTimes[me.id] = Date.now();
              pushNotice = { to: [story.authorId], payload: { title: `${me.name} reagiu ao seu Momento`, body: `${body.reaction}${story.text ? ' ' + story.text.slice(0, 60) : ''}`, href: `/#story-${encodeURIComponent(story.id)}`, tag: `story-${story.id}` } };
            }
            break;
          }
          // A resposta vai como mensagem privada, com as mesmas regras do chat (solicitação quando ainda não há vínculo).
          const reply = text(body.text, 500);
          const result = chatAction(state, me, { action: 'dm', toKey: `id:${story.authorId}`, text: `📸 Sobre seu story${story.text ? ` "${story.text.slice(0, 60)}"` : ''}: ${reply}`, clientId: randomUUID() });
          if (result.notify?.length) pushNotice = { to: result.notify, payload: result.push };
          break;
        }
        case 'publish': {
          if (capacity('publicações', state.posts.length, Number(process.env.OPY_MAX_POSTS) || 500000)) fail(409, 'A rede atingiu o limite de publicações deste servidor. Remova uma publicação sua para continuar.');
          postBudget(state, me);
          let targetCommunity = null, asPage = null, visitorPagePost = false;
          if (typeof body.pageId === 'string' && body.pageId) {
            asPage = (state.pages || []).find(p => p.id === body.pageId);
            if (body.visitorPost) {
              if (!asPage || !isPagePublic(asPage)) fail(404, 'Página não encontrada.');
              if (!asPage.allowVisitorPosts && !canPostAsPage(asPage, currentAccount)) fail(403, 'Esta página não permite publicações de visitantes.');
              visitorPagePost = !canPostAsPage(asPage, currentAccount);
            } else {
              if (!canPostAsPage(asPage, currentAccount)) fail(403, 'Só quem cria ou administra uma Página aprovada publica em nome dela.');
            }
          } else if (typeof body.communityId === 'string' && body.communityId.trim()) {
            targetCommunity = canPostInCommunity(state, me, body.communityId.trim());
          }
          const commVisibility = targetCommunity
            ? (targetCommunity.visibility === 'private' ? 'private' : (body.communityPostVisibility === 'private' ? 'private' : 'public'))
            : '';
          const commPending = !!(targetCommunity && targetCommunity.requirePostApproval && !hasModPerm(targetCommunity, `id:${me.id}`, 'posts_approve'));
          if (upload?.kind === 'video' && !upload.preUploaded) {
            const mCfg = momentosConfigOf(state);
            if (mp4Seconds(upload.bytes) > mCfg.maxSeconds + 1) fail(400, `O vídeo passa de ${Math.round(mCfg.maxSeconds / 60)} minutos.`);
            if (upload.bytes.length > mCfg.maxSizeMb * 1024 * 1024) fail(400, `O vídeo passa do limite de ${mCfg.maxSizeMb} MB.`);
          }
          state.posts.unshift({ id: randomUUID(), authorId: me.id, author: me.name, text: body.text.trim(), origin: 'preview', createdAt: Date.now(), audience: targetCommunity || asPage ? 'public' : body.audience, ...(asPage ? { pageId: asPage.id, ...(visitorPagePost ? { visitorPost: true } : {}) } : {}), communityId: targetCommunity?.id || '', communityName: targetCommunity?.name || '', ...(targetCommunity ? { communityVisibility: commVisibility, ...(commPending ? { communityApproval: 'pending' } : {}) } : {}), feeling: body.feeling || '', ...(body._bgColor ? { bgColor: body._bgColor } : {}), location: body.location || '', reactions: {}, comments: [], saves: [], shares: 0, ...(typeof body.alt === 'string' && body.alt.trim() && ((upload && upload.kind === 'image') || photoUploads.length) ? { alt: body.alt.trim().slice(0, 300) } : {}), ...(upload ? { media: { id: upload.id, kind: upload.kind, name: upload.name, ...(upload.width ? { width: upload.width } : {}), ...(upload.height ? { height: upload.height } : {}), ...(upload.orientation ? { orientation: upload.orientation } : {}), ...(upload.kind === 'video' ? { bytes: upload.bytes.length } : {}), ...(posterUpload ? { posterId: posterUpload.id } : {}) } } : {}), ...(upload?.kind === 'video' && body._parsedSubtitles?.length ? { subtitles: body._parsedSubtitles } : {}), ...(photoUploads.length > 1 ? { photos: photoUploads.map(u => ({ id: u.id, kind: u.kind, name: u.name })) } : {}), ...(fileUpload ? { file: { id: fileUpload.id, kind: fileUpload.kind, name: fileUpload.name } } : {}), ...(audioUpload ? { audio: { id: audioUpload.id, kind: 'audio', name: audioUpload.name } } : {}), ...(body.poll ? { poll: { options: body.poll.map(v => v.trim()), votes: {} } } : {}) });
          { const created = state.posts[0]; const ids = mentionsIn(state, created.text, me.id).filter(id => visible(created, { id }, state));
            if (ids.length) { created.mentions = ids; mentionNotice = { to: ids, payload: { title: `${me.name} mencionou você`, body: created.text.slice(0, 120), href: `/#post-${created.id}`, tag: `mention-${created.id}` } }; } }
          try { awardMissionPoints(state, me.id, 'publicar_foto'); } catch {}
          break;
        }
        case 'tupan_announce': {
          // Sem postagem automática de início/fim de partida no feed geral; somente se o usuário compartilhar manualmente dentro do jogo.
          if (!body.manualShare) break;
          const dedupKey = String(body.dedupKey || '').slice(0, 80);
          if (!Array.isArray(state.tupanNotifications)) state.tupanNotifications = [];
          if (dedupKey && state.tupanNotifications.some(n => n.id === dedupKey)) break;
          const bot = ensureTupanBotAccount(state);
          const resolveSide = side => {
            const acc = side?.userId ? (state.accounts || []).find(a => a.id === side.userId) : null;
            return {
              name: String(side?.name || acc?.name || 'Jogador').slice(0, 40),
              side: side?.side === 'cachorros' ? 'cachorros' : 'onca',
              userId: acc?.id || (side?.userId ? String(side.userId).slice(0, 64) : ''),
              avatar: (acc ? personAvatar(acc) : '') || (typeof side?.avatar === 'string' ? side.avatar.slice(0, 300) : ''),
              isWinner: !!side?.isWinner
            };
          };
          const sb = body.scoreboard ? {
            code: String(body.scoreboard.code || '').slice(0, 12),
            status: body.scoreboard.status === 'finished' ? 'finished' : 'playing',
            reason: String(body.scoreboard.reason || '').slice(0, 80),
            left: resolveSide(body.scoreboard.left),
            right: resolveSide(body.scoreboard.right)
          } : null;
          const postText = String(body.text || '').trim().slice(0, 800);
          if (!postText) break;
          const postId = randomUUID();
          state.posts.unshift({
            id: postId,
            authorId: bot.id,
            author: bot.name,
            text: postText,
            origin: 'preview',
            createdAt: Date.now(),
            audience: 'public',
            communityId: '',
            communityName: '',
            feeling: '',
            location: '',
            reactions: {},
            comments: [],
            saves: [],
            shares: 0,
            ...(sb ? { tupanScoreboard: sb } : {})
          });
          const notifText = String(body.notifText || postText).replace(/\s+/g, ' ').trim().slice(0, 160);
          state.tupanNotifications.unshift({
            id: dedupKey || postId,
            postId,
            text: notifText,
            preview: sb ? `${sb.left.name} vs ${sb.right.name} · Sala #${sb.code}` : '',
            href: `/#post-${postId}`,
            createdAt: Date.now()
          });
          if (state.tupanNotifications.length > 30) state.tupanNotifications.length = 30;
          break;
        }
        case 'repost': {
          if (post.audience === 'private' || post.audience === 'friends' || post.communityVisibility === 'private' || post.communityApproval === 'pending' || post.communityHidden || (post.communityId && !canViewCommunityContent(state, null, post.communityId))) fail(400, 'Publicações privadas não podem ser repostadas.');
          if (!guardiaoPostLiberado(state, post)) fail(400, 'Este registro do Guardião ainda aguarda a curadoria.');
          if (capacity('publicações', state.posts.length, Number(process.env.OPY_MAX_POSTS) || 500000)) fail(409, 'A rede atingiu o limite de publicações deste servidor. Remova uma publicação sua para continuar.');
          postBudget(state, me);
          const note = text(body.text || '', 1000, false);
          const source = post.repostOf || {
            id: post.id, author: post.author, authorKey: authorKeyOf(post), createdAt: post.createdAt,
            text: post.text || '', image: post.image || '', avatar: archiveAvatar(post),
            media: post.media || null, file: post.file || null, ...(post.photos ? { photos: post.photos } : {}), location: post.location || ''
          };
          post.shares = (post.shares || 0) + 1;
          if (post.repostOf) {
            const root = state.posts.find(p => p.id === post.repostOf.id);
            if (root && root !== post) root.shares = (root.shares || 0) + 1;
          }
          state.posts.unshift({ id: randomUUID(), authorId: me.id, author: me.name, text: note, origin: 'preview', createdAt: Date.now(), audience: 'public', feeling: '', location: '', reactions: {}, comments: [], saves: [], shares: 0, repostOf: source });
          try { awardMissionPoints(state, me.id, 'compartilhar'); } catch {}
          break;
        }
        case 'react': {
          let nextReaction = body.reaction;
          if (nextReaction === 'like' && !reactionAllowed(state, 'like', post.reactions[me.id])) {
            nextReaction = defaultReactionId(state);
          }
          if (typeof nextReaction !== 'string' || !reactionAllowed(state, nextReaction, post.reactions[me.id])) fail(400, 'Reação inválida.');
          const prevReaction = post.reactions[me.id] || '';
          post.reactions[me.id] = nextReaction;
          if (nextReaction && nextReaction !== prevReaction) { try { awardMissionPoints(state, me.id, 'curtir'); } catch {} }
          if (nextReaction && post.authorId && post.authorId !== me.id) {
            post.reactedAt = Date.now();
            if (nextReaction !== prevReaction) {
              const snippet = (post.text || (post.media ? 'sua publicação com mídia' : 'sua publicação')).replace(/\s+/g, ' ').trim().slice(0, 120);
              pushNotice = { to: [post.authorId], payload: { title: `${me.name} reagiu à sua publicação`, body: snippet, href: `/#post-${post.id}`, tag: `react-${post.id}` } };
            }
          }
          break;
        }
        case 'notifications_seen':
          currentAccount.notificationsSeenAt = Date.now(); break;
        case 'notifications_read_one': {
          const nid = String(body.notificationId || '').trim().slice(0, 160);
          if (nid) {
            currentAccount.notificationsReadMap ||= {};
            currentAccount.notificationsReadMap[nid] = Date.now();
            const keys = Object.keys(currentAccount.notificationsReadMap);
            if (keys.length > 300) {
              keys.sort((a, b) => currentAccount.notificationsReadMap[a] - currentAccount.notificationsReadMap[b]);
              for (const k of keys.slice(0, keys.length - 300)) delete currentAccount.notificationsReadMap[k];
            }
          }
          break;
        }
        case 'notifications_dismiss': {
          const nid = String(body.notificationId || '').trim().slice(0, 160);
          if (nid) {
            currentAccount.notificationsDismissedMap ||= {};
            currentAccount.notificationsDismissedMap[nid] = Date.now();
            const keys = Object.keys(currentAccount.notificationsDismissedMap);
            if (keys.length > 400) {
              keys.sort((a, b) => currentAccount.notificationsDismissedMap[a] - currentAccount.notificationsDismissedMap[b]);
              for (const k of keys.slice(0, keys.length - 400)) delete currentAccount.notificationsDismissedMap[k];
            }
          }
          break;
        }
        case 'guardiao_vault_unlock': {
          const gaCheck = guardiaoAdminView(state, currentAccount);
          if (!gaCheck) fail(403, 'Acesso restrito à equipe do Guardião da Floresta.');
          const rawPass = typeof body.password === 'string' ? body.password : '';
          const rawCode = typeof body.code === 'string' ? body.code.trim() : '';
          const passOk = rawPass ? checkPassword(passwordOf(rawPass), currentAccount.password || dummyPassword) : false;
          const totpOk = (rawCode && currentAccount.totp?.secret) ? (verifyCode(currentAccount.totp.secret, rawCode) !== null) : false;
          if (!passOk && !totpOk) fail(403, 'Senha ou código 2FA incorreto.');
          const curSess = (currentAccount.sessions || []).find(s => s.id === session.id);
          if (curSess) curSess.guardiaoUnlockedUntil = Date.now() + 15 * 60e3;
          state.guardiao ||= {};
          state.guardiao.audit ||= [];
          state.guardiao.audit.push({ id: randomUUID(), at: Date.now(), actorId: currentAccount.id, actorName: currentAccount.name || 'Admin', action: 'Cofre de curadoria desbloqueado', target: 'Gestão do Guardião', detail: totpOk ? 'Validado por 2FA (15 min)' : 'Validado por senha (15 min)' });
          break;
        }
        case 'guardiao_vault_lock': {
          const curSess = (currentAccount.sessions || []).find(s => s.id === session.id);
          if (curSess) curSess.guardiaoUnlockedUntil = 0;
          state.guardiao ||= {};
          state.guardiao.audit ||= [];
          state.guardiao.audit.push({ id: randomUUID(), at: Date.now(), actorId: currentAccount.id, actorName: currentAccount.name || 'Admin', action: 'Cofre de curadoria trancado', target: 'Gestão do Guardião', detail: 'Trancado manualmente' });
          break;
        }
        case 'password_change': {
          const next = passwordOf(body.next);
          if (!checkPassword(passwordOf(body.current), currentAccount.password || dummyPassword)) fail(403, 'A senha atual não confere.');
          if (next === body.current) fail(400, 'Escolha uma senha diferente da atual.');
          currentAccount.password = hashPassword(next); delete currentAccount.legacyPassword; delete currentAccount.mustChangePassword; delete currentAccount.tempPasswordExpiresAt;
          // Os outros aparelhos saem; este aparelho continua conectado.
          currentAccount.sessions = (currentAccount.sessions || []).filter(item => item.id === session.id);
          // Aviso de segurança (cadastro): notificação no Maracá, log e push nos aparelhos da pessoa.
          currentAccount.passwordChangedAt = Date.now();
          recordSecurityEvent(currentAccount, 'senha_alterada', 'Senha alterada nas configurações');
          pushNotice = { to: [me.id], payload: { title: 'Sua senha foi alterada', body: 'Se não foi você, fale com a equipe Etnias agora.', href: '/configuracoes/', tag: 'senha' } };
          activeMe = member(currentAccount);
          break;
        }
        case 'comment':
          { const cc = post.communityId && (state.communities || []).find(x => x.id === post.communityId);
            if (cc && isMemberSuspended(cc, `id:${me.id}`)) fail(403, 'Sua conta está suspensa nesta comunidade e não pode comentar no momento.');
            if (cc?.commentsOff && !hasModPerm(cc, `id:${me.id}`, 'comments_moderate')) fail(403, 'Os comentários estão desligados nesta comunidade.');
            const pg = post.pageId && (state.pages || []).find(x => x.id === post.pageId);
            if (pg && pg.allowComments === false && !pageRole(pg, currentAccount)) fail(403, 'Os comentários estão bloqueados nesta página.'); }
          if (post.authorId && !canComment(state, me.id, post.authorId)) fail(403, 'Quem publicou limitou quem pode comentar.');
          if (post.comments.length >= 60) fail(409, 'Esta publicação atingiu o limite de comentários na homologação.');
          {
            // Respostas ficam em um nível só, presas ao comentário principal, como nas redes sociais.
            let parentId = '';
            if (body.replyTo) { const parent = post.comments.find(c => c.id === body.replyTo); if (!parent) fail(404, 'Comentário não encontrado.'); parentId = parent.parentId || parent.id; }
            const sticker = body.stickerId ? stickerById(state, String(body.stickerId)) : null;
            if (body.stickerId && !sticker) fail(404, 'Figurinha não encontrada.');
            const clientMsgId = typeof body.clientMsgId === 'string' ? body.clientMsgId.trim().slice(0, 64) : '';
            const cleanTxt = (sticker || photoUploads.length) && !String(body.text || '').trim() ? '' : text(plainText(body.text), 500);
            const nowCmt = Date.now();
            const isDup = post.comments.some(c =>
              c.authorKey === `id:${me.id}` && (
                (clientMsgId && c.clientMsgId === clientMsgId) ||
                (!photoUploads.length && c.text === cleanTxt && (c.parentId || '') === (parentId || '') && (c.sticker?.id || '') === (sticker?.id || '') && (nowCmt - (c.createdAt || 0)) < 12000)
              )
            );
            if (isDup) break;
            const comment = { id: randomUUID(), ...(clientMsgId ? { clientMsgId } : {}), author: me.name, authorKey: `id:${me.id}`, text: cleanTxt, createdAt: nowCmt, ...(photoUploads.length ? { media: photoUploads.map(p => ({ id: p.id, kind: 'image', type: p.type || '', name: p.name || '' })) } : {}), ...(sticker ? { sticker: { id: sticker.id, ...(sticker.mediaId ? { mediaId: sticker.mediaId } : {}), ...(sticker.assetUrl ? { assetUrl: sticker.assetUrl } : {}), name: sticker.name } } : {}), ...(parentId ? { parentId } : {}) };
            post.comments.push(comment);
            // Espelha o comentário feito no Feed dentro do item correspondente do Guardião (ponto, trilha ou vegetação).
            if (post.guardiaoCard?.kind && post.guardiaoCard?.itemId && comment.text) {
              const g = state.guardiao;
              const col = post.guardiaoCard.kind === 'ponto' ? g?.pontos
                : post.guardiaoCard.kind === 'trilha' ? g?.trilhas
                : post.guardiaoCard.kind === 'vegetacao' ? g?.vegetacao : null;
              const item = Array.isArray(col) ? col.find(x => x.id === post.guardiaoCard.itemId) : null;
              if (item) {
                item.comentarios ||= [];
                if (!item.comentarios.some(c => c.id === comment.id)) {
                  if (item.comentarios.length >= 200) item.comentarios.shift();
                  item.comentarios.push({ id: comment.id, authorId: me.id, autor_nome: me.name || 'Membro', texto: comment.text, createdAt: comment.createdAt });
                  item.updatedAt = comment.createdAt;
                }
              }
            }
            try { awardMissionPoints(state, me.id, 'comentar'); } catch {}
            const to = [post.authorId, idOf(post.comments.find(c => c.id === parentId)?.authorKey)].filter(id => id && id !== me.id);
            if (to.length) pushNotice = { to, payload: { title: `${me.name} comentou`, body: (comment.text || 'Foto').slice(0, 120), href: `/#post-${post.id}`, tag: `post-${post.id}` } };
            const tagged = mentionsIn(state, comment.text, me.id).filter(id => visible(post, { id }, state));
            if (tagged.length) comment.mentions = tagged;
            const onlyTagged = tagged.filter(id => !to.includes(id));
            if (onlyTagged.length) mentionNotice = { to: onlyTagged, payload: { title: `${me.name} mencionou você`, body: (comment.text || 'Foto').slice(0, 120), href: `/#post-${post.id}`, tag: `post-${post.id}` } };
          }
          break;
        case 'comment_like': {
          const c = post.comments.find(item => item.id === body.commentId); if (!c) fail(404, 'Comentário não encontrado.');
          const mine = `id:${me.id}`; c.likes = (c.likes || []).includes(mine) ? c.likes.filter(k => k !== mine) : [...(c.likes || []), mine];
          break;
        }
        case 'comment_delete': {
          const c = post.comments.find(item => item.id === body.commentId); if (!c) fail(404, 'Comentário não encontrado.');
           const cc = post.communityId && (state.communities || []).find(x => x.id === post.communityId);
           const commModComment = cc && hasModPerm(cc, `id:${me.id}`, 'comments_delete');
          // P1-1 (UTAC UX-FIX, decisão de produto registada): a moderação pode apagar UM comentário sem demolir o
          // post inteiro. Antes só o autor e o dono do post podiam — para a equipe, a única ferramenta era apagar o post.
          const mine = c.authorKey === `id:${me.id}`;
          const staff = ['admin', 'moderator'].includes(roleOf(me)) || !!commModComment;
          if (!mine && post.authorId !== me.id && !staff) fail(403, 'S\u00f3 quem comentou ou quem publicou pode apagar.');
          // P1-1 (Ronda 2): apaga SÓ o alvo. Antes, `item.parentId === c.id` arrastava as respostas de TERCEIROS
          // para o lixo em silêncio — perda de dados alheios e o adminLog só registava a remoção do alvo. Agora as
          // respostas sobem para o nível do post (mesma regra da conta oculta): texto de quem não foi moderado fica.
          const respostasPromovidas = post.comments.filter(item => item.parentId === c.id).length;
          for (const filho of post.comments) if (filho.parentId === c.id) delete filho.parentId;
          removedIds = commentMediaIds([c]); // só a mídia do comentário removido; a das respostas mantém-se
          post.comments = post.comments.filter(item => item.id !== c.id);
          // B2: exclusão pela equipe fica no registo de transparência (mesmo padrão do admin_remove_post). A exclusão
          // pelo autor ou pelo dono do post NÃO gera entrada.
          if (staff && !mine && post.authorId !== me.id) {
            // Motivo: cortar em vez de recusar (500 caracteres davam 400 e o comentário abusivo ficava de pé).
            // O limite do campo é contado em unidades UTF-16, portanto o corte também: cortar por code points dava
            // 301 unidades e o pedido era recusado; e cortar a meio de um par surrogate guardava meio emoji.
            // Ronda 2: só string entra; um objecto era aceite e ficava «[object Object]» no registo.
            let motivo = typeof body.reason === 'string' ? body.reason : '';
            if (motivo.length > 300) motivo = /[\uD800-\uDBFF]$/.test(motivo.slice(0, 300)) ? motivo.slice(0, 299) : motivo.slice(0, 300);
            // Ronda 2: sem `excerpt`. O texto do comentário apagado não pode sobreviver no adminLog — uma erasure
            // (LGPD art. 18, VI) deixava a prosa escrita no registo de auditoria para sempre. Fica o rasto por ids.
            // Ronda 2b: um motivo só de espaços também cai no fallback (antes ficava «   » no registo).
            const motivoLimpo = text(motivo, 300, false).trim();
            adminLog(state, currentAccount, 'Comentário excluído pela moderação', c.author || 'Comentário', motivoLimpo || 'Moderação de comentários',
              { postId: post.id, commentId: c.id, postVisibility: post.audience || 'public', repliesPromoted: respostasPromovidas });
          }
          break;
        }
        case 'availability_set':
          if (!AVAILABILITY.includes(body.availability)) fail(400, 'Escolha disponível, ocupado ou não incomodar.');
          if (body.availability) currentAccount.availability = body.availability; else delete currentAccount.availability;
          break;
        case 'post_report': {
          // Denúncia de publicação ou de comentário: vai para os alertas do Centro de gestão.
          const comment = body.commentId ? post.comments.find(c => c.id === body.commentId) : null;
          if (body.commentId && !comment) fail(404, 'Comentário não encontrado.');
          const targetKey = comment ? comment.authorKey : `id:${post.authorId}`;
          if (targetKey === `id:${me.id}`) fail(400, 'Você não pode denunciar o que você mesmo publicou.');
          state.postReports ||= [];
          const mine = state.postReports.filter(r => r.authorKey === `id:${me.id}`);
          if (mine.length >= 50) fail(409, 'Limite de denúncias atingido. A equipe já está analisando as anteriores.');
          if (!mine.some(r => r.postId === post.id && (r.commentId || '') === (comment?.id || ''))) state.postReports.push({ id: randomUUID(), authorKey: `id:${me.id}`, postId: post.id, commentId: comment?.id || '', targetKey, reason: text(String(body.reason || 'Conteúdo impróprio'), 300, false) || 'Conteúdo impróprio', excerpt: (comment ? comment.text : post.text || 'Publicação com mídia').slice(0, 280), createdAt: Date.now() });
          break;
        }
        case 'post_edit': {
          if (post.authorId !== me.id) fail(403, 'Só quem publicou pode editar.');
          const next = text(plainText(String(body.text ?? '')), 5000, false);
          if (!next && !post.media && !post.file && !post.repostOf) fail(400, 'A publicação não pode ficar vazia.');
          post.text = next; post.editedAt = Date.now();
          { const ids = mentionsIn(state, next, me.id).filter(id => visible(post, { id }, state)); if (ids.length) post.mentions = ids; else delete post.mentions; }
          break;
        }
        case 'vote':
          if (!post.poll || !Number.isInteger(body.option) || body.option < 0 || body.option >= post.poll.options.length) fail(400, 'Escolha uma opção válida.');
          post.poll.votes[me.id] = body.option; break;
        case 'save':
          post.saves = post.saves.includes(me.id) ? post.saves.filter(id => id !== me.id) : [...post.saves, me.id]; break;
        case 'delete': {
          // Quem publicou ou a equipe (administração/moderação, validado aqui no servidor); a ação da equipe fica no histórico.
          const staff = post.authorId !== me.id && roleOf(currentAccount);
          if (post.authorId !== me.id && !staff) fail(403, 'Somente quem publicou pode excluir esta publicação.');
          if (staff) adminLog(state, currentAccount, 'Publicação excluída pela moderação', post.author, text(String(body.reason || ''), 300, false), { postId: post.id, excerpt: (post.text || 'Publicação com mídia').slice(0, 280) });
          removedIds = [...retirarPublicacao(state, post), ...commentMediaIds(post.comments)]; break;
        }
        case 'join': {
          ensureCommunities(state);
          communityAction(state, me, { action: 'community_join', communityId: 'avaliacao-casa-opy' });
          break;
        }
        case 'follow': {
          const key = text(body.authorKey, 90);
          if (!/^(id:[a-f0-9-]{36}|name:.+)$/.test(key)) fail(400, 'Não foi possível seguir esta pessoa.');
          if (key === `id:${me.id}`) fail(400, 'Você já vê as próprias publicações em Notícias.');
          if (key.startsWith('id:') && profileAccess(state, me.id, key.slice(3)) === 'none') fail(403, 'Não é possível seguir esta pessoa.');
          state.follows ||= {};
          const list = Array.isArray(state.follows[me.id]) ? state.follows[me.id] : [];
          // O aparelho manda o estado que a pessoa quer (seguir ou deixar de seguir): repetir o pedido, por rede ruim, não desfaz o que ela fez.
          const want = typeof body.following === 'boolean' ? body.following : !list.includes(key);
          const was = list.includes(key);
          // Conta que aprova seguidores: vira pedido; tocar de novo cancela o pedido.
          if (!was && key.startsWith('id:') && followNeedsApproval(state, key.slice(3))) {
            state.followRequests ||= {};
            const pending = state.followRequests[key] || [];
            const mine = `id:${me.id}`, asked = pending.includes(mine);
            if (want && !asked && pending.length >= 500) fail(409, 'Esta pessoa tem muitos pedidos pendentes. Tente mais tarde.');
            state.followRequests[key] = want && !asked ? [...pending, mine] : pending.filter(k => k !== mine);
            if (want && !asked) pushNotice = { to: [key.slice(3)], payload: { title: 'Pedido para seguir', body: `${me.name} quer seguir você`, href: '/configuracoes/#seguidores', tag: `follow-req-${me.id}` } };
            followResult = { requested: want && !asked };
            break;
          }
          state.follows[me.id] = want ? (was ? list : capList([...list, key], FOLLOWS_MAX, { name: 'follows' })) : list.filter(item => item !== key);
          if (want && !was && key.startsWith('id:')) {
            appendFollowEvent(state, { from: me.id, to: key, at: Date.now() });
            pushNotice = { to: [key.slice(3)], payload: { title: 'Novo seguidor', body: `${me.name} começou a seguir você`, href: `/perfil/?u=id:${me.id}`, tag: `follow-${me.id}` } };
          }
          break;
        }
        case 'friend_decline': {
          // Recusar um pedido de amizade: some da lista de quem recebeu; quem pediu não é avisado.
          const key = text(body.authorKey, 90), myKey = `id:${me.id}`;
          const incoming = Array.isArray(state.friendRequests?.[myKey]) ? state.friendRequests[myKey] : [];
          if (!incoming.includes(key)) fail(404, 'Este pedido de amizade não existe mais.');
          state.friendRequests[myKey] = incoming.filter(k => k !== key);
          break;
        }
        case 'friend': {
          const key = text(body.authorKey, 90);
          const myKey = `id:${me.id}`;
          if (key === myKey) fail(400, 'Não foi possível atualizar esta amizade.');
          if (!/^id:[a-f0-9-]{36}$/.test(key) || !state.accounts?.some(a => `id:${a.id}` === key)) fail(404, 'Esta pessoa não tem conta nesta prévia.');
          if (profileAccess(state, me.id, key.slice(3)) === 'none') fail(403, 'Não é possível pedir amizade a esta pessoa.');
          state.friends ||= {};
          state.friendRequests ||= {};
          const myFriends = Array.isArray(state.friends[myKey]) ? state.friends[myKey] : [];
          const theirFriends = Array.isArray(state.friends[key]) ? state.friends[key] : [];
          const incoming = Array.isArray(state.friendRequests[myKey]) ? state.friendRequests[myKey] : [];
          const outgoing = Array.isArray(state.friendRequests[key]) ? state.friendRequests[key] : [];
          // UTAC 041 (dívida D-040-1): o 'friend' é idempotente. O aparelho diz o que quer com
          // `friends` (true/false), como o 'follow' faz com `following`; sem o campo o pedido quer
          // dizer «quero que sejamos amigos» e nunca remove. Antes o ramo `myFriends.includes(key)`
          // vinha antes do `incoming`: aceitar o pedido de quem já era amigo apagava a amizade dos
          // dois lados (o «aceite» virava remoção) e um pedido repetido desfazia a amizade.
          const quer = typeof body.friends === 'boolean' ? body.friends : true;
          if (!quer) {
            // Desfazer (pill «Amigos ✓») ou cancelar o pedido enviado (pill «Solicitação enviada»).
            // Os dois lados saem sempre que lá estejam: uma amizade pela metade também se desfaz
            // (achado 6 do validador do 041: quem só tinha o outro lado não conseguia remover).
            if (myFriends.includes(key)) state.friends[myKey] = myFriends.filter(k => k !== key);
            if (theirFriends.includes(myKey)) state.friends[key] = theirFriends.filter(k => k !== myKey);
            if (incoming.includes(key)) state.friendRequests[myKey] = incoming.filter(k => k !== key);
            if (outgoing.includes(myKey)) state.friendRequests[key] = outgoing.filter(k => k !== myKey);
          } else if (incoming.includes(key)) {
            // Aceite: idempotente. Já amigo dos dois lados ⇒ não mexe nas listas (só limpa o pedido).
            state.friendRequests[myKey] = incoming.filter(k => k !== key);
            const nova = !myFriends.includes(key) || !theirFriends.includes(myKey);
            if (nova) {
              // UTAC 039.2: teto 200 simétrico — quem sai da lista de um sai também da do outro (logado em caps.mjs).
              // O par aceite vai sempre para o fim das duas listas: o corte tira as mais antigas, e uma amizade
              // pela metade podia estar no início de uma lista acima de 200 e sair no próprio aceite.
              state.friends[myKey] = [...myFriends.filter(k => k !== key), key];
              state.friends[key] = [...theirFriends.filter(k => k !== myKey), myKey];
              // Só corta quando o aceite MEXEU nas listas: com uma lista já acima de 200, cortar aqui
              // podia apagar a amizade que se estava a reafirmar (achado 3 do validador do 041).
              capFriends(state, [myKey, key]);
              pushNotice = { to: [key.slice(3)], payload: { title: 'Amizade aceita', body: `${me.name} aceitou sua amizade`, href: `/perfil/?u=${myKey}`, tag: `friend-${me.id}` } };
            }
          } else if (myFriends.includes(key) || outgoing.includes(myKey)) {
            // Já é amigo, ou o pedido já está pendente: pedir outra vez não muda nada.
          } else {
            state.friendRequests[key] = capList([...outgoing, myKey], FRIEND_REQUESTS_MAX, { name: 'friendRequests', utac: '039.2' });
            pushNotice = { to: [key.slice(3)], payload: { title: 'Pedido de amizade', body: `${me.name} pediu sua amizade`, href: '/#avisos', tag: `friend-${me.id}` } };
          }
          break;
        }
        case 'enroll_saber': {
          if (!saberTracks.includes(body.trackId)) fail(400, 'Trilha inválida.');
          state.saberes ||= {};
          const list = Array.isArray(state.saberes[body.trackId]) ? state.saberes[body.trackId] : [];
          state.saberes[body.trackId] = list.includes(me.id) ? list.filter(id => id !== me.id) : [...list, me.id];
          break;
        }
        case 'like_music': {
          if (!musicTracks.includes(body.trackId)) fail(400, 'Faixa inválida.');
          state.musicLikes ||= {};
          const list = Array.isArray(state.musicLikes[body.trackId]) ? state.musicLikes[body.trackId] : [];
          state.musicLikes[body.trackId] = list.includes(me.id) ? list.filter(id => id !== me.id) : [...list, me.id];
          break;
        }
        case 'module_submit': {
          if (!moduleNames.includes(body.module)) fail(400, 'Módulo inválido.');
          const audience = body.audience === 'private' ? 'private' : 'public';
          const category = text(body.category, 120);
          const community = text(body.community, 160);
          const title = text(body.title, 160);
          const details = text(body.details, 2000);
          state.submissions = Array.isArray(state.submissions) ? state.submissions : [];
          if (state.submissions.length >= 100) fail(409, 'Esta homologação atingiu o limite de registros. Seus registros anteriores foram preservados.');
          const id = randomUUID();
          const protocol = `OPY-${body.module.slice(0, 3).toUpperCase()}-${id.slice(0, 6).toUpperCase()}`;
          state.submissions.unshift({
            id, module: body.module, protocol, category, community, title, details,
            audience, authorId: me.id, author: me.name, createdAt: Date.now()
          });
          break;
        }
        case 'iara_request': createIaraTicket(state, me.id, body.text); break;
        case 'iara_cancel': cancelIaraTicket(state, me.id, body.ticketId); break;
        case 'etnia': {
          const question = text(body.text, 1000);
          if (!state.etnia || typeof state.etnia !== 'object' || Array.isArray(state.etnia)) state.etnia = {};
          const thread = Array.isArray(state.etnia[me.id]) ? state.etnia[me.id] : [];
          const earlier = [...thread].reverse().find(item => item.role === 'user')?.text || '';
          const answer = answerEtnia(question, earlier);
          const at = Date.now();
          const userMsg = { id: randomUUID(), role: 'user', text: question, createdAt: at };
          const replyMsg = { id: randomUUID(), role: 'etnia', text: answer.text, sourceTitle: answer.sourceTitle, revised: answer.revised, createdAt: at + 1 };
          thread.push(userMsg, replyMsg);
          state.etnia[me.id] = thread.slice(-40);
          etniaRt = { userMsgId: userMsg.id, userMessage: userMsg, replyId: replyMsg.id, replyMessage: replyMsg };
          break;
        }
        case 'module_delete': {
          state.submissions = Array.isArray(state.submissions) ? state.submissions : [];
          const sub = state.submissions.find(s => s.id === body.submissionId);
          if (!sub || (sub.audience === 'private' && sub.authorId !== me.id)) fail(404, 'Registro não encontrado.');
          if (sub.authorId !== me.id) fail(403, 'Somente quem enviou pode remover este registro.');
          state.submissions = state.submissions.filter(s => s.id !== sub.id);
          break;
        }
      }
    });
    if (accountResult?.refused) fail(400, accountResult.refused);
    upload = null;
    fileUpload = null;
    audioUpload = null;
    photoUploads = [];
    // Eventos em tempo real (pós-persistência): para ações interativas de chat, dispara sem bloquear a resposta HTTP ao remetente.
    const FAST_ASYNC_RT_ACTIONS = new Set(['dm', 'comment', 'chat_read', 'chat_react', 'chat_edit', 'chat_delete', 'live_start', 'live_stop', 'live_chat', 'live_react']);
    const runEmitRt = () => emitRealtimeAfterAction({
      rt: getRealtime(),
      action: body.action,
      data,
      me: activeMe,
      body,
      chatRt: chatResult?.rt || null,
      callRt: callResult?.rt || null,
      gcallRt: gcallResult?.rt || null,
      pushNotice,
      mentionNotice,
      etniaRt,
      helpers: { member, feedContext, notificationItems, chatSnapshot, chatUnreadCount }
    }).catch(error => console.error('realtime:', error.message));
    if (FAST_ASYNC_RT_ACTIONS.has(body.action)) {
      setImmediate(runEmitRt);
    } else {
      await runEmitRt();
    }
    // Entrega Web Push em segundo plano (setImmediate + yield): nunca trava o event loop nem a resposta HTTP!
    const accountsById = new Map((data.accounts || []).map(a => [a.id, a]));
    const wants = (notice, cat) => notice && { ...notice, to: notice.to.filter(id => wantsPush(accountsById.get(id), notice.payload.tag, cat)) };
    const pushJobs = [wants(pushNotice), wants(mentionNotice, 'mentions')].filter(n => n?.to?.length);
    if (pushJobs.length) {
      setImmediate(async () => {
        try {
          let count = 0;
          for (const notice of pushJobs) {
            for (const recipientId of [...new Set(notice.to)]) {
              const acc = accountsById.get(recipientId);
              let unread;
              if (acc) {
                const rm = member(acc);
                const rCtx = feedContext(data, rm);
                const chatUnread = chatUnreadCount(data, rm);
                unread = notificationItems(data, rm, rCtx).filter(i => i.unread).length + chatUnread;
              }
              sendPush({ readState, transact }, [recipientId], { ...notice.payload, ...(Number.isFinite(unread) ? { unread } : {}) }).catch(error => console.error('push:', error.message));
              if (++count % 15 === 0) await new Promise(r => setImmediate(r));
            }
          }
        } catch (error) { console.error('push-bg:', error.message); }
      });
    }
    // Gravação da live encerrada: quando discard=true, apaga imediatamente e agenda nova limpeza após o MediaMTX fechar o arquivo.
    if (body.action === 'live_stop') {
      await attachRecordings({ readState, transact }).catch(error => console.error('live:', error.message));
      if (body.discard && process.env.OPY_LIVE_RECORDINGS_DIR && typeof body.postId === 'string' && /^[a-f0-9-]{36}$/.test(body.postId)) {
        const recDir = join(process.env.OPY_LIVE_RECORDINGS_DIR, body.postId);
        setTimeout(() => { rm(recDir, { recursive: true, force: true }).catch(() => {}); }, 8000).unref();
      }
    } else attachRecordings({ readState, transact }).catch(error => console.error('live:', error.message));
    for (const id of removedIds) await deleteMedia(id).catch(() => {});
    if (didRotateSession && rotatedSession) res.setHeader('Set-Cookie', cookieHeader(rotatedSession.token));
    const activeSessionId = didRotateSession && rotatedSession ? rotatedSession.session.id : session.id;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    // Desativar ou pedir exclusão encerra todas as sessões, inclusive esta.
    if (accountResult?.deliver) deliverCode(accountResult.deliver).catch(() => {});
    if (accountResult?.exportData) { res.setHeader('Cache-Control', 'no-store'); return res.end(JSON.stringify({ export: accountResult.exportData })); }
    if (accountResult?.signOut) { res.setHeader('Set-Cookie', `opy_visitor=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureCookie()}`); return res.end(JSON.stringify({ signedOut: true })); }
    if (boostResult?.silent || pageResult?.silent || eventResult?.silent || jobResult?.silent || blogResult?.silent || communityResult?.silent || conexaoResult?.silent || marketStoreResult?.silent) return res.end('{"ok":true}');
    if (pageResult && pageActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...pageResult }));
    if (eventResult && eventActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...eventResult }));
    if (jobResult && jobActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...jobResult }));
    if (coletaResult && coletaActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...coletaResult }));
    if (biomasResult && biomasActions.includes(body.action)) return res.end(JSON.stringify(biomasResult));
    if (guardiaoResult && guardiaoActions.includes(body.action)) {
      const { removedIds: _guardiaoRemoved, alertDispatch, ...guardiaoPublic } = guardiaoResult;
      if (alertDispatch) dispatchGuardiaoDenunciaAlerts({ state: data, ...alertDispatch }).catch(() => {});
      applyCofrePagina(guardiaoPublic.guardiao, session, data.accounts.find(a => a.id === activeMe.id));
      return res.end(JSON.stringify({ ok: true, ...guardiaoPublic }));
    }
    if (fotogravosResult && fotogravosActions.has(body.action)) return res.end(JSON.stringify({ ok: true, ...fotogravosResult }));
    if (blogResult && blogActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...blogResult }));
    const CONEXAO_FAST_ACTIONS = new Set([
      'conexao_like',
      'conexao_pass',
      'conexao_favorite',
      'conexao_reset_passes',
      'conexao_geo_set',
      'conexao_geo_clear',
      'conexao_manual_location_set'
    ]);
    if (conexaoResult && conexaoActions.includes(body.action)) {
      if (CONEXAO_FAST_ACTIONS.has(body.action)) {
        return res.end(JSON.stringify({ ok: true, ...conexaoResult }));
      }
      return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...conexaoResult }));
    }
    if (marketStoreResult && marketStoreActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ok: true, ...marketStoreResult }));
    if (planActions.includes(body.action) || boostActions.includes(body.action)) {
      const acc = data.accounts.find(a => a.id === activeMe.id);
      const touchedId = boostResult?.postId || (typeof body.postId === 'string' ? body.postId : '');
      const touchedPost = touchedId ? data.posts.find(p => p.id === touchedId) : null;
      const touched = touchedPost && visible(touchedPost, activeMe, data) ? projectPost(touchedPost, activeMe, data, feedContext(data, activeMe)) : null;
      return res.end(JSON.stringify({ ...snapshot(data, activeMe), ...(touched ? { touched } : {}), ...(planResult?.payment ? { payment: planResult.payment } : {}), plans: { ...plansView(data, acc), finance: financeView(data, activeMe) } }));
    }
    if (accountActions.includes(body.action)) return res.end(JSON.stringify({ ...snapshot(data, activeMe), ...(accountResult?.totp ? { totp: accountResult.totp } : {}), account: accountView(data, data.accounts.find(a => a.id === activeMe.id), activeSessionId) }));
    if (i18nActions.includes(body.action) && body.action !== 'set_locale') return res.end(JSON.stringify(i18nView(data, data.accounts.find(a => a.id === activeMe.id))));
    if (paymentResult && paymentUserActions.includes(body.action)) return res.end(JSON.stringify({ ok: true, ...paymentResult, myPayments: userFinancialHistory({ baseDir: localDataDir(), state: data, userId: activeMe.id }) }));
    if (body.action === 'guardiao_vault_unlock' || body.action === 'guardiao_vault_lock') {
      const reqParams = new URL(req.url, 'http://local').searchParams;
      const acc = data.accounts.find(a => a.id === activeMe.id);
      if (reqParams.get('view') === 'admin') {
        const adm = adminView(data, acc, reqParams);
        if (adm?.guardiaoAdmin) applyGuardiaoVault(adm.guardiaoAdmin, session, acc);
        return res.end(JSON.stringify({ ok: true, ...adm }));
      }
      const ga = guardiaoAdminView(data, acc, process.env, reqParams);
      if (ga) applyGuardiaoVault(ga, session, acc);
      return res.end(JSON.stringify({ ok: true, guardiaoAdmin: ga, role: ga?.roleInfo?.role || 'guardiao', viewer: acc ? { name: acc.name } : null }));
    }
    if (guardiaoAdminActions.includes(body.action)) {
      const reqParams = new URL(req.url, 'http://local').searchParams;
      const acc = data.accounts.find(a => a.id === activeMe.id);
      let inviteResult = null;
      if (guardiaoAdminResult?.inviteDispatch) {
        const inv = guardiaoAdminResult.inviteDispatch;
        let sentViaServer = false, provider = 'wa_me', sendError = '', filesSent = 0;
        const fileErrors = [];
        try {
          const r = await sendGuardiaoWhatsApp({ toPhone: inv.toPhone, text: inv.text }, { env: process.env });
          if (r?.ok) { sentViaServer = true; provider = r.provider || 'waha'; }
        } catch (err) {
          sendError = String(err?.message || err || '');
        }
        if (sentViaServer && Array.isArray(inv.pdfLinks) && inv.pdfLinks.length) {
          for (const doc of inv.pdfLinks) {
            const fname = basename(String(doc?.url || '').split('?')[0] || 'guardiao.pdf');
            let dataBase64 = '';
            for (const dir of ['preview/dist/public/assets/opy/docs', 'public_html/assets/opy/docs']) {
              try {
                const buf = await readFile(join(process.cwd(), dir, fname));
                if (buf?.length) { dataBase64 = buf.toString('base64'); break; }
              } catch {}
            }
            try {
              const fr = await sendGuardiaoWhatsAppFile({
                toPhone: inv.toPhone,
                filename: fname,
                mimetype: 'application/pdf',
                url: doc?.url || '',
                dataBase64,
                caption: doc?.label || fname
              }, { env: process.env });
              if (fr?.ok) filesSent++;
            } catch (ferr) {
              fileErrors.push(`${fname}: ${String(ferr?.message || ferr || '').slice(0, 120)}`);
            }
          }
        }
        inviteResult = {
          inviteId: inv.inviteId,
          sentViaServer,
          provider,
          sendError,
          filesSent,
          fileErrors,
          waMeUrl: inv.waMeUrl,
          message: inv.text,
          pdfLinks: inv.pdfLinks
        };
      }
      if (reqParams.get('view') === 'admin') {
        const adm = adminView(data, acc, reqParams);
        if (adm?.guardiaoAdmin) applyGuardiaoVault(adm.guardiaoAdmin, session, acc);
        return res.end(JSON.stringify({ ...adm, ...(inviteResult ? { inviteResult } : {}) }));
      }
      if (reqParams.get('view') === 'guardiao_admin') {
        const ga = guardiaoAdminView(data, acc);
        if (ga) applyGuardiaoVault(ga, session, acc);
        return res.end(JSON.stringify({ ok: true, guardiaoAdmin: ga, role: ga?.roleInfo?.role || 'guardiao', viewer: acc ? { name: acc.name } : null, ...(inviteResult ? { inviteResult } : {}) }));
      }
      applyCofrePagina(guardiaoAdminResult?.guardiao, session, acc);
      return res.end(JSON.stringify({ ok: true, ...guardiaoAdminResult, ...(inviteResult ? { inviteResult } : {}) }));
    }
    if (adminActions.includes(body.action)) {
      const reqParams = new URL(req.url, 'http://local').searchParams;
      if (reqParams.get('view') === 'guardiao' && adminResult?.guardiao) {
        applyCofrePagina(adminResult.guardiao, session, data.accounts.find(a => a.id === activeMe.id));
        return res.end(JSON.stringify({ ok: true, ...adminResult }));
      }
      let whatsappSent = false;
      if (body.action === 'admin_reset_password' && adminResult?.temporaryPassword && adminResult?.targetPhone && wahaConfigured(process.env)) {
        const e164 = legacyPhoneToE164(adminResult.targetPhone);
        if (e164) {
          try {
            await sendWahaText(e164, `Etnias: sua senha provisória é *${adminResult.temporaryPassword}*. Ela vale por 48 horas e você deverá criar uma nova senha ao entrar.`, process.env);
            whatsappSent = true;
          } catch {}
        }
      }
      return res.end(JSON.stringify({ ...adminView(data, data.accounts.find(a => a.id === activeMe.id), reqParams), ...(adminResult?.temporaryPassword ? { temporaryPassword: adminResult.temporaryPassword, whatsappSent } : {}), ...(adminResult?.backup ? { backup: adminResult.backup } : {}) }));
    }
    if (marketActions.includes(body.action)) return res.end(JSON.stringify(areaView(data, activeMe, new URLSearchParams({ type: 'mercado', id: marketResult.id }))));
    if (eventActions.includes(body.action)) return res.end(JSON.stringify(areaView(data, activeMe, new URLSearchParams({ type: 'eventos', id: eventResult.id }))));
    if (filmeActions.includes(body.action)) return res.end(JSON.stringify(areaView(data, activeMe, new URLSearchParams({ type: 'filmes', id: filmeResult.id }))));
    if (paymentActions.includes(body.action)) return res.end(JSON.stringify(paymentResult));
    if (saberesActions.includes(body.action)) return res.end(JSON.stringify(saberesView(data, activeMe, new URLSearchParams({ id: saberResult.id }))));
    if (callActions.includes(body.action)) return res.end(JSON.stringify(callsView(data, activeMe, new URLSearchParams({ id: callResult?.callId || '' }))));
    if (groupCallActions.includes(body.action)) return res.end(JSON.stringify(groupCallsView(data, activeMe, new URLSearchParams({ since: String(Number(body.since) || 0) }))));
    // Resposta delta enxuta (~70-320 bytes) para envio/leitura/reação/edição/exclusão instantânea no Chat.
    if (body.chatDelta && chatResult && ['dm', 'chat_read', 'chat_react', 'chat_edit', 'chat_delete'].includes(body.action)) {
      const deltaMsg = chatResult.rt?.message || chatResult.message || null;
      return res.end(JSON.stringify({
        ok: true,
        delta: true,
        action: body.action,
        key: chatResult.rt?.key || body.toKey || body.key || '',
        duplicate: !!chatResult.duplicate,
        seq: chatResult.rt?.seq || 0,
        ...(deltaMsg ? { message: deltaMsg } : {}),
        ...(chatResult.rt?.messageId ? { messageId: chatResult.rt.messageId } : {}),
        ...(body.action === 'chat_delete' ? { scope: body.scope || 'me', messageId: body.messageId || '' } : {})
      }));
    }
    if (body.commentDelta && body.action === 'comment') {
      const touchedPost = typeof body.postId === 'string' ? data.posts.find(p => p.id === body.postId) : null;
      return res.end(JSON.stringify({
        ok: true,
        commentDelta: true,
        postId: body.postId || '',
        touched: touchedPost && visible(touchedPost, activeMe, data) ? projectPost(touchedPost, activeMe, data, feedContext(data, activeMe)) : null
      }));
    }
    if (body.chatView) return res.end(JSON.stringify(chatSnapshot(data, activeMe, new URLSearchParams({ key: body.viewKey || '' }))));
    if (liveResult?.silent) return res.end(JSON.stringify({ ok: true, live: { postId: liveResult.postId, guestToken: liveResult.guestToken || '' } }));
    const fresh = body.action === 'live_stop' ? (await readState()).data : data;
    const out = snapshot(fresh, activeMe);
    if (communityResult) Object.assign(out, communityResult);
    if (followResult) out.follow = followResult;
    if (liveResult) out.live = { postId: liveResult.postId, key: liveResult.key || '', guestToken: liveResult.guestToken || '' };
    // A publicação alterada pode estar fora da primeira página do feed: devolvê-la mantém a tela do cliente atualizada.
    const touched = typeof body.postId === 'string' ? fresh.posts.find(p => p.id === body.postId) : null;
    if (touched && visible(touched, activeMe, fresh)) out.touched = projectPost(touched, activeMe, fresh, feedContext(fresh, activeMe));
    return res.end(JSON.stringify(out));
  } catch (error) {
    if (error?.extra?.busy && error?.extra?.targetKey && req.body?.action === 'call_start') {
      const authTok = requestToken(req).token;
      const busySess = await verifySession(authTok, process.env.OPY_SESSION_SECRET).catch(() => null);
      if (busySess?.accountId) {
        getRealtime().publishEphemeral('calls', userCallsChannel(busySess.accountId), 'call.busy', {
          entityId: error.extra.targetKey,
          payload: { target_key: error.extra.targetKey, reason: 'peer_in_call' },
          ttlMs: 10_000
        }).catch(() => {});
      }
    }
    if (upload && !upload.preUploaded) await deleteMedia(upload.id).catch(() => {});
    if (posterUpload) await deleteMedia(posterUpload.id).catch(() => {});
    if (fileUpload) await deleteMedia(fileUpload.id).catch(() => {});
    if (audioUpload) await deleteMedia(audioUpload.id).catch(() => {});
    for (const p of photoUploads) if (p) await deleteMedia(p.id).catch(() => {});
    res.statusCode = error.status || 503;
    if (res.statusCode >= 500) console.error(`ERRO ${res.statusCode} ${req.method} ${String(req.url).split('?')[0]}: ${error.stack || error.message}`);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    return res.end(JSON.stringify({ error: error.status ? error.message : 'Não foi possível acessar a comunidade agora. Sua edição foi preservada; tente novamente.', ...(error.extra || {}) }));
  }
}

// Eliminação definitiva das contas cujo prazo de carência (30 dias) venceu. Chamada de hora em hora pelo servidor.
export async function purgeDueAccounts(now = Date.now()) {
  const { data } = await readState();
  if ((data.accounts || []).some(a => a.deletionRequestedAt && !a.deletionDueAt)) {
    await transact(state => { for (const a of state.accounts || []) if (a.deletionRequestedAt && !a.deletionDueAt) a.deletionDueAt = now + 30 * 864e5; });
  }
  const due = (data.accounts || []).filter(a => dueForPurge(a, now)).map(a => a.id);
  if (!due.length) return { purged: 0 };
  let media = [], recordings = [];
  await transact(state => { for (const id of due) { const r = purgeAccount(state, id); media.push(...r.mediaIds); recordings.push(...r.recordingPostIds); } });
  for (const id of media) await deleteMedia(id).catch(() => {});
  // Gravações de live ficam em /recordings/<id da publicação>/ (volume do MediaMTX).
  if (process.env.OPY_LIVE_RECORDINGS_DIR) for (const id of recordings) await rm(join(process.env.OPY_LIVE_RECORDINGS_DIR, id), { recursive: true, force: true }).catch(() => {});
  console.error(`LGPD: ${due.length} conta(s) excluída(s) definitivamente, ${media.length} arquivo(s) de mídia removido(s)`);
  return { purged: due.length };
}
