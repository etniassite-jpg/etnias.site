// Gestão da própria conta (missão "Conta e experiência", Prioridade 2): privacidade do perfil, quem pode mandar mensagem,
// bloqueio geral (usa a mesma lista do chat, que a moderação já acompanha), sessões por aparelho, seguidores,
// desativar a conta e pedir a exclusão. Tudo é aplicado no servidor: o cliente só mostra o que recebe.
import { checkPassword } from './session.mjs';
import { capList, FOLLOWS_MAX } from './caps.mjs';
import { exportAccountData, recordConsent, DELETION_GRACE_DAYS as GRACE } from './lgpd.mjs';
import { tooMany, note } from './throttle.mjs';
import { providerConfigured, contactOf, issueCode, checkCode, recoveryChannelsStatus } from './recovery.mjs';
import { newSecret, otpauthUri, verifyCode, newBackupCodes } from './totp.mjs';
import { COUNTRIES, legacyPhoneToE164, maskEmail, maskPhone, normalizePhone, validCountry } from './phone.mjs';
import { pageRole } from './pages.mjs';
import { conexaoPrefsOf, profilePhotosOf, conexaoFavoritesFor, CONEXAO_INTERESTS, CONEXAO_GOALS } from './conexao.mjs';
import { soundPrefsOf, SOUND_PREF_KEYS } from './sounds.mjs';

export const accountActions = ['video_prefs', 'privacy_update', 'session_revoke', 'sessions_revoke_others', 'follower_remove', 'block_set', 'mute_set', 'account_deactivate', 'account_delete_request', 'data_export', 'consent_update', 'contact_verify_request', 'contact_verify_confirm', 'follow_request_accept', 'follow_request_decline', 'notify_prefs', 'sound_prefs', 'totp_setup', 'totp_enable', 'totp_disable', 'totp_recovery_regenerate', 'contact_update', 'language_prefs_update'];
export const DELETION_GRACE_DAYS = GRACE;
const DAY = 864e5;
const keyOf = id => `id:${id}`;

function fail(status, message) { const error = new Error(message); error.status = status; throw error; }

export function recordSecurityEvent(account, event, detail = '', now = Date.now()) {
  account.securityLog ||= [];
  account.securityLog.push({ event, detail: String(detail || '').slice(0, 120), at: now });
  if (account.securityLog.length > 30) account.securityLog = account.securityLog.slice(-30);
}

// Regras de visibilidade calculadas uma vez por estado (o feed consulta isso para cada publicação).
const rulesCache = new WeakMap();
// Sobe a cada mudança de privacidade ou desativação feita por este módulo: invalida o cache sem varrer as contas a cada publicação.
let rulesVersion = 0;
function rulesOf(state) {
  const accounts = state.accounts || [];
  const cached = rulesCache.get(state);
  if (cached && cached.accounts === accounts && cached.count === accounts.length && cached.version === rulesVersion) return cached;
  const inactive = new Set(), friendsOnly = new Set();
  for (const a of accounts) {
    if (a.deactivatedAt) inactive.add(a.id);
    if (a.privacy?.profile === 'friends') friendsOnly.add(a.id);
  }
  const rules = { accounts, count: accounts.length, version: rulesVersion, inactive, friendsOnly };
  rulesCache.set(state, rules);
  return rules;
}

export function isBlockedPair(state, aKey, bKey) {
  return !!(state.chatBlocks?.[aKey]?.includes(bKey) || state.chatBlocks?.[bKey]?.includes(aKey));
}
export function areFriends(state, aKey, bKey) { return (state.friends?.[aKey] || []).includes(bKey); }
export function isInactive(state, accountId) { return rulesOf(state).inactive.has(accountId); }
// O que outra pessoa pode ver de um perfil: 'none' (bloqueio ou conta desativada), 'limited' (perfil só para amizades) ou 'full'.
export function profileAccess(state, viewerId, ownerId) {
  if (!ownerId || viewerId === ownerId) return 'full';
  const rules = rulesOf(state);
  if (rules.inactive.has(ownerId)) return 'none';
  if (isBlockedPair(state, keyOf(viewerId), keyOf(ownerId))) return 'none';
  if (rules.friendsOnly.has(ownerId) && !areFriends(state, keyOf(ownerId), keyOf(viewerId))) return 'limited';
  return 'full';
}
// `to` é opcional: quem já tem a conta de destino na mão passa-a e evita procurá-la em todas as contas.
export function canMessage(state, fromId, toKey, to) {
  if (!String(toKey).startsWith('id:')) return true;
  to ??= (state.accounts || []).find(a => keyOf(a.id) === toKey);
  if (!to) return true;
  if (to.deactivatedAt) return false;
  return to.privacy?.messages !== 'friends' || areFriends(state, toKey, keyOf(fromId));
}

// Pedidos da gerência (EtnIA 2): quem comenta, quem vê e responde stories, aprovar seguidores. Padrão = aberto, como antes.
const PRIVACY = { profile: ['public', 'friends'], messages: ['everyone', 'friends'], comments: ['everyone', 'friends', 'off'], stories: ['everyone', 'friends'], storyReplies: ['everyone', 'friends', 'off'], follows: ['open', 'approve'] };
export function privacyOf(account) {
  return Object.fromEntries(Object.entries(PRIVACY).map(([k, opts]) => [k, opts.includes(account?.privacy?.[k]) ? account.privacy[k] : opts[0]]));
}
// Avisos que a pessoa pode desligar (no Maracá e no celular). Segurança e convites de comunidade sempre chegam.
export const NOTIFY = ['platform', 'comments', 'replies', 'reactions', 'mentions', 'follows', 'friends', 'stories', 'live_invites', 'lives'];
const NOTIFY_KIND = { platform: 'platform', comment: 'comments', reply: 'replies', react: 'reactions', mention: 'mentions', follow: 'follows', follow_request: 'follows', friend: 'friends', story_react: 'stories', live_invite: 'live_invites', live: 'lives' };
const NOTIFY_TAG = [['mention-', 'mentions'], ['react-', 'reactions'], ['post-', 'comments'], ['follow', 'follows'], ['friend-', 'friends'], ['story-', 'stories'], ['live-invite', 'live_invites'], ['live', 'lives']];
export const notifyPrefsOf = account => {
  const p = account?.notifyPrefs || {};
  return Object.fromEntries(NOTIFY.map(k => {
    if (k in p) return [k, p[k] !== false];
    if (k === 'replies' && 'comments' in p) return [k, p.comments !== false];
    if (k === 'live_invites' && 'lives' in p) return [k, p.lives !== false];
    return [k, true];
  }));
};
export const wantsNotice = (account, kind) => !NOTIFY_KIND[kind] || notifyPrefsOf(account)[NOTIFY_KIND[kind]];
// Push: a categoria vem do tag do aviso (menções usam o tag do post, então quem chama informa).
export function wantsPush(account, tag, category) {
  const cat = category || NOTIFY_TAG.find(([prefix]) => String(tag || '').startsWith(prefix))?.[1];
  return !cat || notifyPrefsOf(account)[cat];
}
const accountById = (state, id) => (state.accounts || []).find(a => a.id === id);
// 'everyone' | 'friends' | 'off' aplicado a quem não é o dono.
function allowed(state, rule, viewerId, ownerId) {
  if (!ownerId || viewerId === ownerId) return true;
  return rule === 'everyone' || (rule === 'friends' && areFriends(state, keyOf(ownerId), keyOf(viewerId)));
}
export const canComment = (state, viewerId, ownerId) => allowed(state, privacyOf(accountById(state, ownerId)).comments, viewerId, ownerId);
export const canSeeStory = (state, viewerId, ownerId) => allowed(state, privacyOf(accountById(state, ownerId)).stories, viewerId, ownerId);
export const canReplyStory = (state, viewerId, ownerId) => allowed(state, privacyOf(accountById(state, ownerId)).storyReplies, viewerId, ownerId);
export const followNeedsApproval = (state, ownerId) => privacyOf(accountById(state, ownerId)).follows === 'approve';

const deviceOf = ua => {
  const s = String(ua || '');
  const os = /iPhone|iPad/.test(s) ? 'iPhone/iPad' : /Android/.test(s) ? 'Android' : /Mac OS X/.test(s) ? 'Mac' : /Windows/.test(s) ? 'Windows' : /Linux/.test(s) ? 'Linux' : 'Aparelho';
  const browser = /Edg\//.test(s) ? 'Edge' : /OPR\//.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : 'navegador';
  return `${browser} · ${os}`;
};
// Chamado ao criar a sessão (cadastro e entrada): guarda só o rótulo do aparelho, nunca o user-agent inteiro nem IP.
export function stampSession(session, userAgent, now = Date.now()) { session.createdAt = now; session.device = deviceOf(userAgent); return session; }

function maskContact({ channel, to }) {
  if (channel === 'email') return maskEmail(to);
  return maskPhone(legacyPhoneToE164(to) || to);
}
const ROLE_LABELS = { owner: 'Proprietário', admin: 'Administrador', mod: 'Moderador' };
function managedPagesFor(state, account) {
  return (state.pages || [])
    .filter(p => !p.suspended && pageRole(p, account))
    .map(p => {
      const role = pageRole(p, account);
      return { id: p.id, name: p.name, category: p.category || '', tagline: p.tagline || '', avatar: p.avatarId ? `/api/media?id=${p.avatarId}` : '', role, roleLabel: ROLE_LABELS[role] || role, followers: (p.followers || []).length };
    });
}
export function accountView(state, account, currentSessionId, now = Date.now()) {
  const key = keyOf(account.id);
  const byKey = new Map((state.accounts || []).map(a => [keyOf(a.id), a]));
  const card = k => { const a = byKey.get(k); return a ? { key: k, name: a.name, username: a.username || '', avatar: a.avatarUrl || (a.avatarId ? `/api/media?id=${a.avatarId}` : '') } : null; };
  const followers = Object.entries(state.follows || {}).filter(([, list]) => Array.isArray(list) && list.includes(key)).map(([id]) => card(keyOf(id))).filter(Boolean);
  const phoneE164 = legacyPhoneToE164(account.phone || '');
  const primaryContact = contactOf(account);
  return {
    privacy: privacyOf(account),
    followRequests: (state.followRequests?.[key] || []).map(card).filter(Boolean),
    notifyPrefs: notifyPrefsOf(account),
    soundPrefs: soundPrefsOf(account),
    twoFactor: account.totp?.enabledAt ? { enabled: true, backupLeft: (account.totp.backup || []).length } : { enabled: false },
    sessions: (account.sessions || []).filter(s => s.expiresAt > now).map(s => ({ id: s.id, device: s.device || 'Aparelho sem identificação', createdAt: s.createdAt || 0, expiresAt: s.expiresAt, current: s.id === currentSessionId }))
      .sort((a, b) => Number(b.current) - Number(a.current) || b.createdAt - a.createdAt),
    followers,
    following: (state.follows?.[account.id] || []).map(card).filter(Boolean),
    blocked: (state.chatBlocks?.[key] || []).map(card).filter(Boolean),
    muted: (state.mutes?.[key] || []).map(card).filter(Boolean),
    verified: !!account.verified,
    contact: {
      channel: primaryContact?.channel || '',
      masked: primaryContact ? maskContact(primaryContact) : '',
      verified: !!(account.contactVerified || account.emailVerifiedAt || account.phoneVerifiedAt || account.legacyId != null),
      email: account.googleKey || '',
      emailMasked: maskEmail(account.googleKey || ''),
      phone: phoneE164,
      phoneMasked: maskPhone(phoneE164),
      country: validCountry(account.country),
      emailVerified: !!(account.emailVerifiedAt || (account.googleKey && (account.contactVerified || account.legacyId != null))),
      phoneVerified: !!(account.phoneVerifiedAt || (phoneE164 && (account.contactVerified || account.legacyId != null)))
    },
    languages: {
      locale: account.locale || 'pt-BR',
      country: validCountry(account.country),
      primaryLanguage: account.primaryLanguage || '',
      otherLanguages: Array.isArray(account.otherLanguages) ? account.otherLanguages : []
    },
    countries: COUNTRIES,
    managedPages: managedPagesFor(state, account),
    securityLog: (account.securityLog || []).slice(-10).reverse(),
    recoveryAvailable: providerConfigured(),
    recoveryChannels: recoveryChannelsStatus(),
    deletionGraceDays: DELETION_GRACE_DAYS,
    city: account.location?.city || '',
    uf: account.location?.uf || '',
    country: account.location?.country || '',
    profilePhotos: profilePhotosOf(account),
    conexao: conexaoPrefsOf(account, now),
    favorites: conexaoFavoritesFor(state, account),
    conexaoCatalog: { interests: CONEXAO_INTERESTS, goals: CONEXAO_GOALS }
  };
}

// UTAC 037: histórico de «novo seguidor» (lido pelas notificações). O antigo slice(-5000) apagava em silêncio e já estava no teto.
// Push no próprio array: o sqlite-store grava 1 linha em vez de comparar a lista inteira. Passar de 80% avisa no log
// (uma vez por processo) e cada descarte no teto também fica no log — nunca em silêncio. A tabela própria é o UTAC 039.
export const FOLLOW_EVENTS_MAX = 50000;
export const FOLLOW_EVENTS_WARN_AT = FOLLOW_EVENTS_MAX * 0.8;
let followEventsWarned = false;
export const _resetFollowEventsWarn = () => { followEventsWarned = false; };
export function appendFollowEvent(state, event, log = console.warn) {
  state.followEvents ||= [];
  if (!Array.isArray(state.followEvents)) throw new TypeError('followEvents corrompido: não é uma lista.');
  const list = state.followEvents;
  list.push(event);
  const over = list.length - FOLLOW_EVENTS_MAX;
  if (over > 0) {
    list.splice(0, over);
    log(`[followEvents] teto de ${FOLLOW_EVENTS_MAX} atingido: ${over} evento(s) mais antigo(s) descartado(s) (UTAC 039).`);
  } else if (!followEventsWarned && list.length >= FOLLOW_EVENTS_WARN_AT) {
    followEventsWarned = true;
    log(`[followEvents] ${list.length} de ${FOLLOW_EVENTS_MAX} (80%): o teto está próximo (UTAC 039).`);
  }
}

function approveFollow(state, fromKey, toKey) {
  const id = fromKey.slice(3);
  state.follows ||= {};
  const list = Array.isArray(state.follows[id]) ? state.follows[id] : [];
  if (!list.includes(toKey)) state.follows[id] = capList([...list, toKey], FOLLOWS_MAX, { name: 'follows' });
  appendFollowEvent(state, { from: id, to: toKey, at: Date.now() });
}

// Ao entrar de novo, a conta desativada volta. Um pedido de exclusão só é cancelado se a pessoa confirmar (o login recusa antes disso).
export function reactivateOnLogin(account) {
  const was = !!(account.deactivatedAt || account.deletionRequestedAt);
  delete account.deactivatedAt; delete account.deletionRequestedAt; delete account.deletionDueAt;
  if (was) rulesVersion++;
  return was;
}

export function accountAction(state, account, body, currentSessionId, now = Date.now()) {
  const key = keyOf(account.id);
  switch (body.action) {
    // MOMENTOS: a pessoa escolhe se os vídeos do feed tocam sozinhos e qual qualidade prefere. O padrão é tocar só ao toque e qualidade automática.
    case 'video_prefs': {
      if (body.autoplay === undefined && body.quality === undefined) {
        fail(400, 'Informe ao menos uma preferência do MOMENTOS.');
      }
      if (body.autoplay !== undefined) {
        if (!['on', 'off'].includes(body.autoplay)) fail(400, 'Escolha se os momentos tocam sozinhos ou só ao toque.');
        account.videoAutoplay = body.autoplay;
      }
      if (body.quality !== undefined) {
        if (!['saver', 'auto', 'hd'].includes(body.quality)) fail(400, 'Escolha uma qualidade válida (Economia de dados, Automático ou Alta qualidade).');
        account.videoQuality = body.quality;
      }
      return { videoAutoplay: account.videoAutoplay || 'off', videoQuality: account.videoQuality || 'auto' };
    }
    case 'privacy_update': {
      const next = privacyOf(account);
      for (const k of Object.keys(PRIVACY)) {
        if (body[k] === undefined) continue;
        if (!PRIVACY[k].includes(body[k])) fail(400, 'Opção de privacidade inválida.');
        next[k] = body[k];
      }
      account.privacy = next;
      // Ao abrir os seguidores, quem estava esperando passa a seguir.
      if (next.follows === 'open' && state.followRequests?.[key]?.length) {
        for (const from of state.followRequests[key]) approveFollow(state, from, key);
        delete state.followRequests[key];
      }
      rulesVersion++;
      return {};
    }
    // Duas etapas: gera a chave (fica pendente até a pessoa provar que o app gera o código certo).
    case 'totp_setup': {
      if (account.totp?.enabledAt) fail(409, 'A verificação em duas etapas já está ligada.');
      const secret = newSecret();
      account.totpPending = { secret, at: now };
      return { totp: { secret, uri: otpauthUri(secret, account.username || account.name) } };
    }
    case 'totp_enable': {
      const pending = account.totpPending;
      if (!pending || now - pending.at > 15 * 60e3) fail(409, 'Comece de novo: a chave expirou.');
      const step = verifyCode(pending.secret, body.code, -1, now);
      if (step < 0) fail(400, 'Código incorreto. Confira o relógio do celular e digite o código atual do app.');
      const { codes, hashes } = newBackupCodes();
      account.totp = { secret: pending.secret, enabledAt: now, lastStep: step, backup: hashes };
      delete account.totpPending;
      account.sessions = (account.sessions || []).filter(s => s.id === currentSessionId);
      recordSecurityEvent(account, '2fa_ativado', 'Verificação em duas etapas (TOTP) ativada', now);
      return { totp: { backupCodes: codes } };
    }
    case 'totp_disable': {
      if (!account.totp?.enabledAt) fail(409, 'A verificação em duas etapas já está desligada.');
      if (!account.password || !checkPassword(String(body.password || ''), account.password)) fail(403, 'A senha não confere.');
      if (verifyCode(account.totp.secret, body.code, account.totp.lastStep, now) < 0) fail(400, 'Código incorreto.');
      delete account.totp;
      account.sessions = (account.sessions || []).filter(s => s.id === currentSessionId);
      recordSecurityEvent(account, '2fa_desativado', 'Verificação em duas etapas desativada', now);
      return {};
    }
    case 'totp_recovery_regenerate': {
      if (!account.totp?.enabledAt) fail(409, 'Ative a verificação em duas etapas antes de gerar novos códigos reserva.');
      if (!account.password || !checkPassword(String(body.password || ''), account.password)) fail(403, 'A senha não confere.');
      const { codes, hashes } = newBackupCodes();
      account.totp.backup = hashes;
      recordSecurityEvent(account, '2fa_codigos_renovados', 'Códigos reserva 2FA renovados', now);
      return { totp: { backupCodes: codes } };
    }
    case 'contact_update': {
      if (!account.password || !checkPassword(String(body.password || ''), account.password)) fail(403, 'A senha atual não confere.');
      const country = validCountry(body.country || account.country || 'BR');
      const nextEmail = body.email !== undefined ? (() => {
        const v = String(body.email || '').trim().toLowerCase();
        if (!v) return '';
        if (v.length > 80 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) fail(400, 'Informe um e-mail válido, como nome@exemplo.com.');
        return v;
      })() : (account.googleKey || '');
      let nextPhone = legacyPhoneToE164(account.phone || '');
      if (body.phone !== undefined) {
        const rawPhone = String(body.phone || '').trim();
        nextPhone = rawPhone ? normalizePhone(rawPhone, country).e164 : '';
      }
      if (!nextEmail && !nextPhone) fail(400, 'Mantenha pelo menos um e-mail ou um número de telefone na conta.');
      const accounts = state.accounts || [];
      if (nextEmail && accounts.some(a => a.id !== account.id && (a.googleKey || '').toLowerCase() === nextEmail)) {
        fail(409, 'Este e-mail já está em uso por outra conta.');
      }
      const changed = [];
      if (nextEmail !== (account.googleKey || '')) { account.googleKey = nextEmail; delete account.emailVerifiedAt; changed.push('e-mail'); }
      if (nextPhone !== legacyPhoneToE164(account.phone || '')) { account.phone = nextPhone; delete account.phoneVerifiedAt; changed.push('telefone'); }
      account.country = country;
      if (changed.length) {
        delete account.contactVerified;
        recordSecurityEvent(account, 'contato_alterado', `Alteração de ${changed.join(' e ')}`, now);
      }
      return { rotateSession: changed.length > 0 };
    }
    case 'language_prefs_update': {
      const country = validCountry(body.country || account.country || 'BR');
      const primaryLanguage = String(body.primaryLanguage ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
      const rawOthers = Array.isArray(body.otherLanguages) ? body.otherLanguages : String(body.otherLanguages ?? '').split(',');
      const otherLanguages = [...new Set(rawOthers.map(s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, 40)).filter(Boolean))].slice(0, 8);
      account.country = country;
      account.primaryLanguage = primaryLanguage;
      account.otherLanguages = otherLanguages;
      if (typeof body.locale === 'string' && body.locale.trim()) {
        const known = ['pt-BR', 'en', 'es', ...(state.i18n?.languages || []).filter(l => l.enabled).map(l => l.code)];
        if (known.includes(body.locale.trim())) account.locale = body.locale.trim();
      }
      return {};
    }
    case 'notify_prefs': {
      const prefs = body.prefs && typeof body.prefs === 'object' ? body.prefs : null;
      if (!prefs || Object.entries(prefs).some(([k, v]) => !NOTIFY.includes(k) || typeof v !== 'boolean')) fail(400, 'Escolha quais avisos receber.');
      account.notifyPrefs = { ...notifyPrefsOf(account), ...prefs };
      return {};
    }
    case 'sound_prefs': {
      if (body.reset) {
        delete account.soundPrefs;
        return {};
      }
      const prefs = body.prefs && typeof body.prefs === 'object' ? body.prefs : null;
      if (!prefs) fail(400, 'Preferências de som inválidas.');
      const next = { ...soundPrefsOf(account) };
      for (const [k, v] of Object.entries(prefs)) {
        if (SOUND_PREF_KEYS.includes(k)) next[k] = !!v;
        else if (k === 'masterVolume') {
          const n = Number(v);
          if (!Number.isFinite(n)) fail(400, 'Volume inválido.');
          next.masterVolume = Math.max(0, Math.min(1, Math.round(n * 100) / 100));
        } else if (k === 'preferredOpeningId') {
          next.preferredOpeningId = String(v || '').slice(0, 80);
        } else {
          fail(400, 'Opção de som desconhecida.');
        }
      }
      account.soundPrefs = next;
      return {};
    }
    case 'follow_request_accept': case 'follow_request_decline': {
      const who = String(body.key || '');
      const list = state.followRequests?.[key] || [];
      if (!list.includes(who)) fail(404, 'Este pedido para seguir não existe mais.');
      state.followRequests[key] = list.filter(k => k !== who);
      if (body.action === 'follow_request_accept') approveFollow(state, who, key);
      return {};
    }
    case 'session_revoke': {
      if (typeof body.sessionId !== 'string') fail(400, 'Escolha o aparelho.');
      if (body.sessionId === currentSessionId) fail(400, 'Para sair deste aparelho, use "Sair".');
      const before = (account.sessions || []).length;
      account.sessions = (account.sessions || []).filter(s => s.id !== body.sessionId);
      if (account.sessions.length === before) fail(404, 'Este aparelho já saiu da conta.');
      return {};
    }
    case 'sessions_revoke_others':
      account.sessions = (account.sessions || []).filter(s => s.id === currentSessionId);
      return {};
    case 'follower_remove': {
      const who = String(body.key || '');
      if (!/^id:[a-f0-9-]{36}$/.test(who)) fail(400, 'Escolha a pessoa.');
      const list = state.follows?.[who.slice(3)];
      if (!Array.isArray(list) || !list.includes(key)) fail(404, 'Esta pessoa não segue você.');
      state.follows[who.slice(3)] = list.filter(k => k !== key);
      return {};
    }
    case 'mute_set': {
      // Silenciar: some do feed geral, sem bloquear e sem avisar a pessoa. O perfil dela continua acessível.
      const who = String(body.key || '');
      if (!/^id:[a-f0-9-]{36}$/.test(who) || !(state.accounts || []).some(a => keyOf(a.id) === who)) fail(404, 'Pessoa não encontrada.');
      if (who === key) fail(400, 'Escolha outra pessoa.');
      if (typeof body.muted !== 'boolean') fail(400, 'Escolha silenciar ou reativar.');
      state.mutes ||= {};
      const set = new Set(state.mutes[key] || []);
      if (body.muted) set.add(who); else set.delete(who);
      state.mutes[key] = [...set].slice(-500);
      return {};
    }
    case 'block_set': {
      const who = String(body.key || '');
      if (!/^id:[a-f0-9-]{36}$/.test(who) || !(state.accounts || []).some(a => keyOf(a.id) === who)) fail(404, 'Pessoa não encontrada.');
      if (who === key) fail(400, 'Escolha outra pessoa.');
      if (typeof body.blocked !== 'boolean') fail(400, 'Escolha bloquear ou desbloquear.');
      state.chatBlocks ||= {};
      const set = new Set(state.chatBlocks[key] || []);
      if (body.blocked) {
        set.add(who);
        // Bloquear desfaz os laços nos dois sentidos: amizade, pedidos e seguir.
        state.friends ||= {}; state.friendRequests ||= {}; state.follows ||= {};
        state.friends[key] = (state.friends[key] || []).filter(k => k !== who);
        state.friends[who] = (state.friends[who] || []).filter(k => k !== key);
        state.friendRequests[key] = (state.friendRequests[key] || []).filter(k => k !== who);
        state.friendRequests[who] = (state.friendRequests[who] || []).filter(k => k !== key);
        if (Array.isArray(state.follows[account.id])) state.follows[account.id] = state.follows[account.id].filter(k => k !== who);
        if (Array.isArray(state.follows[who.slice(3)])) state.follows[who.slice(3)] = state.follows[who.slice(3)].filter(k => k !== key);
      } else set.delete(who);
      state.chatBlocks[key] = [...set].slice(-500);
      return {};
    }
    case 'account_deactivate':
    case 'account_delete_request': {
      // Ação sensível: confirma a senha atual mesmo com a sessão aberta.
      if (!account.password || !checkPassword(String(body.password || ''), account.password)) fail(403, 'A senha não confere.');
      account.deactivatedAt = now;
      rulesVersion++;
      if (body.action === 'account_delete_request') { account.deletionRequestedAt = now; account.deletionDueAt = now + DELETION_GRACE_DAYS * DAY; }
      account.sessions = [];
      return { signOut: true };
    }
    // LGPD art. 18 (portabilidade/acesso): baixa os dados da própria conta. Pesado, então no máximo 3 por hora.
    case 'data_export': {
      if (tooMany('export:' + account.id, 3, 3600e3)) fail(429, 'Você já pediu seus dados algumas vezes. Tente de novo daqui a uma hora.');
      note('export:' + account.id, 3600e3);
      return { exportData: exportAccountData(state, account, now) };
    }
    case 'contact_verify_request': {
      const contact = contactOf(account);
      if (!contact) fail(400, 'Sua conta não tem e-mail nem celular. Adicione um primeiro.');
      if (!providerConfigured()) fail(503, 'O envio de códigos ainda não está ativo neste servidor. Fale com a equipe do Etnias.');
      if (now - (account.codes?.verify?.sentAt || 0) < 60e3) fail(429, 'Espere um minuto para pedir outro código.');
      return { deliver: { ...contact, code: issueCode(account, 'verify', process.env.OPY_SESSION_SECRET, now), purpose: 'verify' } };
    }
    case 'contact_verify_confirm': {
      const outcome = checkCode(account, 'verify', body.code, process.env.OPY_SESSION_SECRET, now);
      if (outcome !== 'ok') fail(400, 'Código inválido ou vencido. Peça um código novo.');
      account.contactVerified = true;
      return {};
    }
    // Consentimentos revogáveis a qualquer momento: dados sensíveis (povo e pertencimento) e cidade no perfil.
    case 'consent_update': {
      if (body.sensitive === false) { delete account.belonging; delete account.povo; recordConsent(account, 'sensitive', false); }
      if (body.location === false) { delete account.location; delete account.conexaoGeo; recordConsent(account, 'location', false); }
      if (body.sensitive !== false && body.location !== false) fail(400, 'Só é possível retirar um consentimento por aqui.');
      return {};
    }
  }
  fail(400, 'Ação de conta desconhecida.');
}
