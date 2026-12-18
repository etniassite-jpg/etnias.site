// OPY Eventos (§§1–17) — Base unificada para Perfis Pessoais e Páginas do OPY,
// com aprovação obrigatória na Maloca dos Caciques, inscrições formais com QR Code + Check-in,
// chat do evento, notificações no Maracá, Memória pós-evento e integração com Conexão e Minha Agenda.
import { randomUUID, randomBytes } from 'node:crypto';
import { createPayment, parseCents } from './payments.mjs';
import { localDataDir } from './store.mjs';
import {
  EVENT_STATUS_LABELS,
  activeEventCategoriesOf,
  ensureEventsConfig,
  eventStatusOf,
  isEventLive,
  isEventPublic,
  isEventSuspended,
  pushEventNotice,
  resolveEventAdminRole
} from './events-admin.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';

export const eventActions = [
  'event_create',
  'event_update',
  'event_submit',
  'event_cancel',
  'event_delete',
  'event_cover',
  'event_rsvp',
  'event_register',
  'event_register_cancel',
  'event_save',
  'event_checkin',
  'event_update_post',
  'event_comment',
  'event_comment_delete',
  'event_memory_add',
  'event_memory_delete',
  'event_chat',
  'event_share',
  'event_visit',
  'event_report'
];

export const eventUploadActions = ['event_cover', 'event_memory_add'];

export const EVENT_MODALITIES = ['presencial', 'online', 'hibrido'];
export const EVENT_RECURRENCES = ['unico', 'diario', 'semanal', 'mensal', 'personalizado'];
export const EVENT_REG_MODES = ['rsvp', 'formal', 'both', 'external'];

const DAY = 864e5;
const WEEK = 7 * DAY;
const UUID_RE = /^[a-f0-9-]{36}$/;

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const keyOf = id => `id:${id}`;
const todayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);
const plain = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const safeUrl = (value, label = 'Link') => {
  const v = clean(value, 320);
  if (!v) return '';
  let u;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`); } catch { fail(400, `${label} inválido.`); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail(400, `${label} inválido.`);
  return u.href.slice(0, 320);
};
const mediaUrl = id => id ? `/api/media?id=${id}` : '';
const avatarOf = a => a?.avatarUrl || mediaUrl(a?.avatarId);

const shortCodeGen = () => {
  const alph = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) out += alph[bytes[i] % alph.length];
  return `ETN-${out.slice(0, 4)}-${out.slice(4)}`;
};

const pageRoleFor = (page, account) => {
  if (!page || !account) return '';
  if (page.ownerId === account.id) return 'owner';
  const r = page.roles?.[account.id];
  return r === 'admin' || r === 'mod' ? r : '';
};

const canManagePageEvents = (state, page, account, env = process.env) => {
  if (!page || !account) return false;
  return !!pageRoleFor(page, account) || resolveEventAdminRole(state, account, env) === 'admin';
};

export function canManageEvent(state, ev, account, env = process.env) {
  if (!ev || !account) return false;
  if (ev.ownerId === account.id) return true;
  if (resolveEventAdminRole(state, account, env) === 'admin') return true;
  if (ev.pageId) {
    const pg = (state.pages || []).find(p => p.id === ev.pageId);
    if (pg && canManagePageEvents(state, pg, account, env)) return true;
  }
  return false;
}

// Fonte única de verdade (state.events[]): migra automaticamente eventos legados de page.events[].
export function ensureEvents(state) {
  state.events ||= [];
  ensureEventsConfig(state);
  const existingIds = new Set(state.events.map(e => e.id));
  for (const p of state.pages || []) {
    if (!Array.isArray(p.events) || !p.events.length) continue;
    for (const old of p.events) {
      if (!old?.id || existingIds.has(old.id)) continue;
      const startsAt = Number(old.startsAt || Date.now());
      state.events.push({
        id: old.id,
        title: String(old.title || 'Evento').slice(0, 100),
        description: String(old.description || '').slice(0, 3000),
        category: p.category || 'Cultural',
        theme: p.theme || '',
        modality: 'presencial',
        startsAt,
        endsAt: startsAt + 2 * 3600e3,
        country: 'Brasil',
        uf: '',
        city: p.city || '',
        address: old.place || '',
        place: old.place || '',
        mapUrl: '',
        streamUrl: '',
        organizerType: 'page',
        pageId: p.id,
        ownerId: old.createdBy || p.ownerId,
        isPaid: false,
        priceLabel: '',
        registrationMode: 'both',
        externalUrl: '',
        capacity: 0,
        regStartsAt: 0,
        regEndsAt: 0,
        recurrence: 'unico',
        recurrenceNote: '',
        showAttendees: true,
        chatEnabled: true,
        status: 'aprovado',
        approvedAt: old.createdAt || p.approvedAt || Date.now(),
        approvedBy: 'Migração de Página',
        featured: false,
        going: Array.isArray(old.going) ? [...new Set(old.going)] : [],
        registrations: [],
        savedBy: [],
        updates: [],
        comments: [],
        memories: [],
        views: {},
        sharesCount: 0,
        createdAt: old.createdAt || p.createdAt || Date.now(),
        createdBy: old.createdBy || p.ownerId
      });
      existingIds.add(old.id);
    }
    p.events = [];
  }
  return state.events;
}

export async function eventsPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar arquivos do evento.');
  if (body.action === 'event_cover') {
    if (body.media === null) return null;
    const upload = mediaInput(body.media);
    if (!upload || upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(upload.type)) {
      fail(400, 'A capa do evento precisa ser uma imagem PNG, JPG, WebP ou GIF de até 2 MB.');
    }
    await saveMedia(upload.id, upload.bytes, upload.type);
    return upload;
  }
  if (body.action === 'event_memory_add') {
    if (!body.media) return null;
    const upload = mediaInput(body.media);
    if (!upload || !['image', 'video', 'file'].includes(upload.kind)) {
      fail(400, 'Escolha uma foto, vídeo ou documento (PDF, TXT, DOC ou DOCX).');
    }
    await saveMedia(upload.id, upload.bytes, upload.type);
    return upload;
  }
  return null;
}

export function eventMedia(state, id) {
  if (!UUID_RE.test(String(id || ''))) return null;
  for (const ev of state.events || []) {
    if (ev.coverId === id) return { kind: 'image', name: 'evento-capa.jpg' };
    const mem = (ev.memories || []).find(m => m.mediaId === id);
    if (mem) return { kind: mem.kind || 'file', name: mem.fileName || 'registro-evento' };
  }
  return null;
}

function organizerInfo(state, ev, accountsById, pagesById) {
  const pg = ev.pageId ? pagesById.get(ev.pageId) : null;
  const owner = accountsById.get(ev.ownerId);
  if (pg) {
    return {
      type: 'page',
      id: pg.id,
      key: '',
      name: pg.name,
      avatar: mediaUrl(pg.avatarId),
      href: `/paginas/?p=${encodeURIComponent(pg.id)}`,
      verified: pg.status === 'aprovada'
    };
  }
  return {
    type: 'user',
    id: ev.ownerId,
    key: ev.ownerId ? keyOf(ev.ownerId) : '',
    name: owner?.name || 'Participante',
    username: owner?.username || '',
    avatar: avatarOf(owner),
    href: ev.ownerId ? `/perfil/?u=${encodeURIComponent(keyOf(ev.ownerId))}` : '/eventos/',
    verified: !!owner?.verified
  };
}

function eventChatKeyOf(state, eventId) {
  const g = (state.chatGroups || []).find(x => x.eventId === eventId);
  return g ? `group:${g.id}` : '';
}

function projectEventSummary(state, ev, me, accountsById, pagesById, now = Date.now()) {
  const org = organizerInfo(state, ev, accountsById, pagesById);
  const status = eventStatusOf(ev, now);
  const endsAt = Number(ev.endsAt || ev.startsAt + 2 * 3600e3);
  const regs = (ev.registrations || []).filter(r => r.status !== 'cancelled');
  const myReg = me ? regs.find(r => r.userId === me.id) : null;
  const going = Array.isArray(ev.going) ? ev.going : [];
  const cap = Number(ev.capacity || 0);
  const placeParts = [];
  for (const p of [ev.address || ev.place, ev.city, ev.uf]) {
    if (p && !placeParts.some(x => String(x).toLowerCase() === String(p).toLowerCase())) placeParts.push(p);
  }
  const placeLabel = placeParts.join(', ');
  const cover = mediaUrl(ev.coverId) || (ev.pageId && pagesById.get(ev.pageId)?.coverId ? mediaUrl(pagesById.get(ev.pageId).coverId) : '');
  const manage = me ? canManageEvent(state, ev, accountsById.get(me.id)) : false;

  return {
    id: ev.id,
    title: ev.title,
    excerpt: String(ev.description || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220),
    category: ev.category || 'Outro',
    theme: ev.theme || '',
    modality: ev.modality || 'presencial',
    startsAt: ev.startsAt,
    endsAt,
    country: ev.country || 'Brasil',
    uf: ev.uf || '',
    city: ev.city || '',
    address: ev.address || ev.place || '',
    placeLabel: placeLabel || (ev.modality === 'online' ? 'Evento online' : ''),
    hasStream: !!ev.streamUrl,
    isPaid: !!ev.isPaid,
    priceLabel: ev.isPaid ? (ev.priceLabel || 'Evento pago') : 'Gratuito',
    registrationMode: ev.registrationMode || 'both',
    hasExternalLink: !!ev.externalUrl,
    capacity: cap,
    seatsLeft: cap > 0 ? Math.max(0, cap - regs.length) : null,
    recurrence: ev.recurrence || 'unico',
    recurrenceNote: ev.recurrenceNote || '',
    cover,
    organizer: org,
    organizerType: org.type,
    pageId: ev.pageId || '',
    status,
    statusLabel: EVENT_STATUS_LABELS[status] || status,
    featured: !!ev.featured,
    live: isEventLive(ev, now),
    past: status === 'encerrado',
    suspended: isEventSuspended(ev, now) ? ev.suspended : null,
    goingCount: going.length,
    registrationsCount: regs.length,
    iGo: !!me && going.includes(me.id),
    iRegistered: !!myReg,
    iSaved: !!me && (ev.savedBy || []).includes(me.id),
    myTicket: myReg ? { shortCode: myReg.shortCode, checkedInAt: myReg.checkedInAt || 0 } : null,
    chatEnabled: ev.chatEnabled !== false,
    canManage: manage,
    createdAt: ev.createdAt || now,
    href: `/eventos/?e=${encodeURIComponent(ev.id)}`
  };
}

function visibleEventsForViewer(state, me, now = Date.now()) {
  const events = ensureEvents(state);
  const viewerAcc = me ? (state.accounts || []).find(a => a.id === me.id) : null;
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const isAdmin = resolveEventAdminRole(state, viewerAcc) !== '';
  return events.filter(ev => {
    if (ev.pageId) {
      const pg = pagesById.get(ev.pageId);
      if (pg && !isPagePublic(pg, now) && !(viewerAcc && canManageEvent(state, ev, viewerAcc))) return false;
    }
    if (isEventPublic(ev, now)) return true;
    if (isAdmin) return true;
    return !!(viewerAcc && canManageEvent(state, ev, viewerAcc));
  });
}

function notifyParticipants(state, ev, title, body, kind, excludeUserId = '') {
  const targets = new Set();
  for (const uid of ev.going || []) targets.add(uid);
  for (const r of ev.registrations || []) if (r.status !== 'cancelled') targets.add(r.userId);
  if (excludeUserId) targets.delete(excludeUserId);
  const href = `/eventos/?e=${encodeURIComponent(ev.id)}`;
  for (const uid of targets) pushEventNotice(state, uid, title, body, href, kind);
}

export function eventsForPage(state, pageId, viewer, now = Date.now()) {
  const events = ensureEvents(state);
  const pg = (state.pages || []).find(p => p.id === pageId);
  const canSeeUnapproved = viewer && pg && canManagePageEvents(state, pg, viewer);
  return events
    .filter(ev => ev.pageId === pageId && (isEventPublic(ev, now) || canSeeUnapproved))
    .slice()
    .sort((a, b) => a.startsAt - b.startsAt)
    .map(ev => {
      const st = eventStatusOf(ev, now);
      return {
        id: ev.id,
        title: ev.title,
        startsAt: ev.startsAt,
        endsAt: ev.endsAt || ev.startsAt + 2 * 3600e3,
        place: ev.address || ev.place || '',
        city: ev.city || '',
        modality: ev.modality || 'presencial',
        category: ev.category || 'Outro',
        description: ev.description || '',
        goingCount: (ev.going || []).length,
        registrationsCount: (ev.registrations || []).filter(r => r.status !== 'cancelled').length,
        iGo: !!viewer && (ev.going || []).includes(viewer.id),
        status: st,
        statusLabel: EVENT_STATUS_LABELS[st] || st,
        live: isEventLive(ev, now),
        past: st === 'encerrado',
        href: `/eventos/?e=${encodeURIComponent(ev.id)}`
      };
    });
}

export function upcomingEventsUnified(state, limit = 4, now = Date.now()) {
  const events = ensureEvents(state);
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  return events
    .filter(ev => isEventPublic(ev, now) && Number(ev.endsAt || ev.startsAt) >= now && (!ev.pageId || isPagePublic(pagesById.get(ev.pageId), now)))
    .sort((a, b) => Number(!!b.featured) - Number(!!a.featured) || a.startsAt - b.startsAt)
    .slice(0, limit)
    .map(ev => {
      const pg = ev.pageId ? pagesById.get(ev.pageId) : null;
      const owner = accountsById.get(ev.ownerId);
      return {
        id: ev.id,
        title: ev.title,
        startsAt: ev.startsAt,
        place: ev.address || ev.place || ev.city || (ev.modality === 'online' ? 'Online' : ''),
        page: pg ? pg.name : (owner?.name || 'Etnias'),
        pageId: ev.pageId || '',
        href: `/eventos/?e=${encodeURIComponent(ev.id)}`
      };
    });
}

export function allPublicEventsLegacyShape(state, now = Date.now()) {
  const events = ensureEvents(state);
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  return events
    .filter(ev => isEventPublic(ev, now) && (!ev.pageId || isPagePublic(pagesById.get(ev.pageId), now)))
    .map(ev => {
      const pg = ev.pageId ? pagesById.get(ev.pageId) : null;
      const owner = accountsById.get(ev.ownerId);
      const cover = mediaUrl(ev.coverId) || (pg?.coverId ? mediaUrl(pg.coverId) : pg?.avatarId ? mediaUrl(pg.avatarId) : '');
      const status = eventStatusOf(ev, now);
      return {
        id: ev.id,
        pageEvent: !!ev.pageId,
        modernEvent: true,
        pageId: ev.pageId || '',
        pageName: pg ? pg.name : (owner?.name || 'Etnias'),
        pageAvatar: pg ? mediaUrl(pg.avatarId) : avatarOf(owner),
        title: ev.title,
        excerpt: [
          new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ev.startsAt)),
          ev.address || ev.place || ev.city || '',
          ev.description || ''
        ].filter(Boolean).join(' · ').slice(0, 180),
        description: ev.description || '',
        category: ev.category || 'Outro',
        location: ev.address || ev.place || ev.city || '',
        startsAt: ev.startsAt,
        goingCount: (ev.going || []).length,
        past: status === 'encerrado',
        createdAt: ev.createdAt || now,
        href: `/eventos/?e=${encodeURIComponent(ev.id)}`,
        images: cover ? [cover] : [],
        author: { key: ev.ownerId && !ev.pageId ? keyOf(ev.ownerId) : '', name: pg ? pg.name : (owner?.name || 'Etnias'), avatar: pg ? mediaUrl(pg.avatarId) : avatarOf(owner) }
      };
    })
    .sort((a, b) => Number(a.past) - Number(b.past) || a.startsAt - b.startsAt);
}

export function activeEventsForConexao(state, now = Date.now()) {
  const events = ensureEvents(state);
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const out = [];
  for (const ev of events) {
    if (!isEventPublic(ev, now)) continue;
    if (ev.pageId && !isPagePublic(pagesById.get(ev.pageId), now)) continue;
    if (Number(ev.endsAt || ev.startsAt) <= now - DAY) continue;
    const participants = new Set(ev.going || []);
    for (const r of ev.registrations || []) if (r.status !== 'cancelled') participants.add(r.userId);
    const pg = ev.pageId ? pagesById.get(ev.pageId) : null;
    out.push({
      id: ev.id,
      title: ev.title,
      startsAt: ev.startsAt,
      place: ev.address || ev.place || ev.city || '',
      pageName: pg ? pg.name : 'Evento Etnias',
      going: participants
    });
  }
  return out;
}

export function searchEvents(state, me, q, now = Date.now()) {
  const term = plain(q);
  if (!term) return [];
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  return ensureEvents(state)
    .filter(ev => isEventPublic(ev, now) && (!ev.pageId || isPagePublic(pagesById.get(ev.pageId), now)))
    .filter(ev => plain(`${ev.title} ${ev.description} ${ev.category} ${ev.theme} ${ev.city} ${ev.address}`).includes(term))
    .slice(0, 12)
    .map(ev => projectEventSummary(state, ev, me, accountsById, pagesById, now));
}

export function eventsMaracaItems(state, me) {
  return (state.eventNotices || [])
    .filter(n => n.userId === me.id)
    .map(n => ({
      id: `event:${n.id}`,
      kind: 'event',
      text: `${n.title} — ${n.body}`,
      avatar: '',
      href: n.href || '/eventos/',
      createdAt: n.createdAt || Date.now()
    }));
}

export function eventsHomeView(state, me, params = new URLSearchParams(), now = Date.now()) {
  const events = visibleEventsForViewer(state, me, now);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const viewerAcc = me ? accountsById.get(me.id) : null;
  const cfg = ensureEventsConfig(state);
  const categories = activeEventCategoriesOf(state);

  const q = plain(params.get('q') || '').slice(0, 80);
  const category = String(params.get('category') || '').trim();
  const theme = plain(params.get('theme') || '').slice(0, 60);
  const modality = String(params.get('modality') || '').trim();
  const pricing = String(params.get('pricing') || '').trim();
  const period = String(params.get('period') || '').trim();
  const loc = plain(params.get('location') || '').slice(0, 60);
  const organizer = plain(params.get('organizer') || '').slice(0, 60);
  const scope = String(params.get('scope') || 'all');

  const projected = events.map(ev => projectEventSummary(state, ev, me, accountsById, pagesById, now));

  const publicAll = projected.filter(e => !e.suspended && ['aprovado', 'encerrado'].includes(e.status));
  const publicUpcoming = publicAll.filter(e => e.endsAt >= now);

  let filtered = scope === 'mine'
    ? projected.filter(e => e.canManage)
    : publicAll;

  if (q) filtered = filtered.filter(e => plain(`${e.title} ${e.excerpt} ${e.category} ${e.theme} ${e.placeLabel} ${e.organizer.name}`).includes(q));
  if (category) filtered = filtered.filter(e => e.category === category);
  if (theme) filtered = filtered.filter(e => plain(e.theme).includes(theme));
  if (EVENT_MODALITIES.includes(modality)) filtered = filtered.filter(e => e.modality === modality);
  if (pricing === 'free') filtered = filtered.filter(e => !e.isPaid);
  if (pricing === 'paid') filtered = filtered.filter(e => e.isPaid);
  if (loc) filtered = filtered.filter(e => plain(`${e.city} ${e.uf} ${e.country} ${e.address}`).includes(loc));
  if (organizer) filtered = filtered.filter(e => plain(e.organizer.name).includes(organizer));
  if (period === 'today') filtered = filtered.filter(e => e.startsAt <= now + DAY && e.endsAt >= now);
  else if (period === 'week') filtered = filtered.filter(e => e.startsAt <= now + WEEK && e.endsAt >= now);
  else if (period === 'month') filtered = filtered.filter(e => e.startsAt <= now + 30 * DAY && e.endsAt >= now);
  else if (period === 'past') filtered = filtered.filter(e => e.status === 'encerrado');
  else if (scope === 'all' && period !== 'all') filtered = filtered.filter(e => e.status !== 'encerrado' || q || category);

  filtered.sort((a, b) => Number(b.featured) - Number(a.featured) || Number(a.past) - Number(b.past) || a.startsAt - b.startsAt);

  const myCity = plain(viewerAcc?.location?.city || '');
  const myUf = plain(viewerAcc?.location?.uf || '');
  const nearMe = myCity || myUf
    ? publicUpcoming.filter(e => (myCity && plain(e.city) === myCity) || (myUf && plain(e.uf) === myUf)).slice(0, 8)
    : [];

  const myInterests = new Set((viewerAcc?.conexaoPrefs?.interests || []).map(plain));
  const recommended = publicUpcoming
    .filter(e => myInterests.size ? myInterests.has(plain(e.category)) || myInterests.has(plain(e.theme)) : true)
    .sort((a, b) => (b.goingCount + b.registrationsCount) - (a.goingCount + a.registrationsCount))
    .slice(0, 8);

  const myPages = viewerAcc
    ? (state.pages || []).filter(p => canManagePageEvents(state, p, viewerAcc)).map(p => ({ id: p.id, name: p.name }))
    : [];

  return {
    items: filtered.slice(0, 100),
    total: filtered.length,
    sections: {
      featured: publicUpcoming.filter(e => e.featured).slice(0, 6),
      happeningNow: publicAll.filter(e => e.live).slice(0, 6),
      thisWeek: publicUpcoming.filter(e => e.startsAt <= now + WEEK).sort((a, b) => a.startsAt - b.startsAt).slice(0, 8),
      upcoming: publicUpcoming.slice().sort((a, b) => a.startsAt - b.startsAt).slice(0, 10),
      online: publicUpcoming.filter(e => e.modality === 'online' || e.modality === 'hibrido').slice(0, 8),
      inPerson: publicUpcoming.filter(e => e.modality === 'presencial' || e.modality === 'hibrido').slice(0, 8),
      nearMe,
      recommended,
      past: publicAll.filter(e => e.status === 'encerrado').sort((a, b) => b.endsAt - a.endsAt).slice(0, 6)
    },
    categories,
    modalities: EVENT_MODALITIES,
    recurrences: EVENT_RECURRENCES,
    myPages,
    requireApproval: !!cfg.settings.requireApproval,
    canAutoApprove: !!cfg.settings.autoApproveAdmins && resolveEventAdminRole(state, viewerAcc) === 'admin'
  };
}

export function eventDetailView(state, me, id, now = Date.now()) {
  const events = ensureEvents(state);
  const ev = events.find(e => e.id === String(id || ''));
  if (!ev) fail(404, 'Evento não encontrado.');
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const viewerAcc = me ? accountsById.get(me.id) : null;
  const manage = viewerAcc ? canManageEvent(state, ev, viewerAcc) : false;

  if (ev.pageId) {
    const pg = pagesById.get(ev.pageId);
    if (pg && !isPagePublic(pg, now) && !manage) fail(404, 'Evento não encontrado.');
  }
  if (!isEventPublic(ev, now) && !manage) fail(404, 'Evento aguardando aprovação ou indisponível.');

  const summary = projectEventSummary(state, ev, me, accountsById, pagesById, now);
  const activeRegs = (ev.registrations || []).filter(r => r.status !== 'cancelled');
  const myReg = me ? activeRegs.find(r => r.userId === me.id) : null;

  const participantMap = new Map();
  for (const uid of ev.going || []) {
    const acc = accountsById.get(uid);
    if (acc) participantMap.set(uid, { key: keyOf(uid), name: acc.name, username: acc.username || '', avatar: avatarOf(acc), registered: false });
  }
  for (const r of activeRegs) {
    const acc = accountsById.get(r.userId);
    if (acc) participantMap.set(r.userId, { key: keyOf(r.userId), name: acc.name, username: acc.username || '', avatar: avatarOf(acc), registered: true });
  }
  const attendees = ev.showAttendees !== false || manage ? [...participantMap.values()].slice(0, 120) : [];

  const viewsTotal = Object.values(ev.views || {}).reduce((s, n) => s + Number(n || 0), 0);
  const checkedInRegs = activeRegs.filter(r => r.checkedInAt);
  const presentGoing = (ev.simpleCheckins || []).length;

  const out = {
    ...summary,
    description: ev.description || '',
    mapUrl: ev.mapUrl || '',
    streamUrl: ev.streamUrl || '',
    externalUrl: ev.externalUrl || '',
    regStartsAt: ev.regStartsAt || 0,
    regEndsAt: ev.regEndsAt || 0,
    showAttendees: ev.showAttendees !== false,
    correctionNote: manage ? (ev.correctionNote || '') : '',
    rejectedReason: manage ? (ev.rejectedReason || '') : '',
    cancelReason: ev.cancelReason || '',
    chatKey: ev.chatEnabled !== false ? eventChatKeyOf(state, ev.id) : '',
    myRegistration: myReg ? {
      id: myReg.id,
      name: myReg.name,
      ticketCode: myReg.ticketCode,
      shortCode: myReg.shortCode,
      createdAt: myReg.createdAt,
      checkedInAt: myReg.checkedInAt || 0
    } : null,
    attendeesCount: participantMap.size,
    attendees,
    updates: (ev.updates || []).slice().reverse().map(u => ({
      id: u.id,
      text: u.text,
      authorName: accountsById.get(u.authorId)?.name || summary.organizer.name,
      createdAt: u.createdAt
    })),
    comments: (ev.comments || []).slice(-100).map(c => {
      const acc = accountsById.get(c.authorId);
      return {
        id: c.id,
        authorKey: keyOf(c.authorId),
        authorName: acc?.name || 'Participante',
        authorAvatar: avatarOf(acc),
        text: c.text,
        createdAt: c.createdAt,
        canDelete: !!(me && (c.authorId === me.id || manage))
      };
    }),
    memories: (ev.memories || []).slice().reverse().map(m => ({
      id: m.id,
      kind: m.kind || 'note',
      title: m.title || '',
      text: m.text || '',
      mediaUrl: mediaUrl(m.mediaId),
      fileName: m.fileName || '',
      authorName: accountsById.get(m.authorId)?.name || summary.organizer.name,
      createdAt: m.createdAt,
      canDelete: manage
    })),
    livePosts: (state.posts || [])
      .filter(p => p.live && !p.live.endedAt && ev.pageId && p.pageId === ev.pageId)
      .slice(0, 3)
      .map(p => ({ id: p.id, text: p.text, author: p.author, href: `/#post-${p.id}` })),
    categories: activeEventCategoriesOf(state)
  };

  if (manage) {
    const cap = Number(ev.capacity || 0);
    out.registrations = activeRegs.map(r => {
      const acc = accountsById.get(r.userId);
      return {
        id: r.id,
        userId: r.userId,
        userKey: keyOf(r.userId),
        name: r.name,
        username: acc?.username || '',
        note: r.note || '',
        shortCode: r.shortCode,
        ticketCode: r.ticketCode,
        createdAt: r.createdAt,
        checkedInAt: r.checkedInAt || 0,
        checkedInBy: r.checkedInBy || ''
      };
    });
    out.metrics = {
      viewsTotal,
      registrationsCount: activeRegs.length,
      confirmedCount: (ev.going || []).length,
      checkinsCount: checkedInRegs.length + presentGoing,
      presentFormal: checkedInRegs.length,
      absentFormal: Math.max(0, activeRegs.length - checkedInRegs.length),
      presentRsvp: presentGoing,
      sharesCount: ev.sharesCount || 0,
      occupancyPct: cap > 0 ? Math.min(100, Math.round((activeRegs.length / cap) * 100)) : null
    };
    out.reports = (state.eventReports || []).filter(r => r.eventId === ev.id);
  }

  return out;
}

export function myAgendaView(state, me, now = Date.now()) {
  const events = ensureEvents(state);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const viewerAcc = accountsById.get(me.id);
  const proj = ev => projectEventSummary(state, ev, me, accountsById, pagesById, now);

  const visible = events.filter(ev => isEventPublic(ev, now) || canManageEvent(state, ev, viewerAcc));
  const registered = [];
  const confirmed = [];
  const saved = [];
  const organizing = [];
  const history = [];

  for (const ev of visible) {
    const item = proj(ev);
    const activeReg = (ev.registrations || []).find(r => r.userId === me.id && r.status !== 'cancelled');
    if (activeReg) {
      registered.push({ ...item, ticket: { ticketCode: activeReg.ticketCode, shortCode: activeReg.shortCode, checkedInAt: activeReg.checkedInAt || 0, createdAt: activeReg.createdAt } });
    }
    if ((ev.going || []).includes(me.id)) confirmed.push(item);
    if ((ev.savedBy || []).includes(me.id)) saved.push(item);
    if (canManageEvent(state, ev, viewerAcc)) organizing.push(item);
    if (item.status === 'encerrado' && (activeReg || (ev.going || []).includes(me.id))) history.push(item);
  }

  const upcomingMap = new Map();
  for (const it of [...registered, ...confirmed]) {
    if (it.endsAt >= now && it.status === 'aprovado') upcomingMap.set(it.id, it);
  }
  const upcoming = [...upcomingMap.values()].sort((a, b) => a.startsAt - b.startsAt);

  return {
    registered: registered.sort((a, b) => a.startsAt - b.startsAt),
    confirmed: confirmed.sort((a, b) => a.startsAt - b.startsAt),
    saved: saved.sort((a, b) => a.startsAt - b.startsAt),
    upcoming,
    history: history.sort((a, b) => b.startsAt - a.startsAt),
    organizing: organizing.sort((a, b) => b.createdAt - a.createdAt)
  };
}

export function eventAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre para acessar os Eventos.');
  const events = ensureEvents(state);
  const cfg = ensureEventsConfig(state);
  const cats = activeEventCategoriesOf(state);
  const validCatNames = new Set(cats.map(c => c.name));
  const pages = state.pages || [];

  const findEv = () => {
    const ev = events.find(e => e.id === String(body.eventId || body.id || ''));
    if (!ev) fail(404, 'Evento não encontrado.');
    return ev;
  };
  const findPublic = () => {
    const ev = findEv();
    const pg = ev.pageId ? pages.find(p => p.id === ev.pageId) : null;
    if (!isEventPublic(ev, now) || (pg && !isPagePublic(pg, now))) {
      if (!canManageEvent(state, ev, account, env)) fail(404, 'Evento indisponível no momento.');
    }
    if (isEventSuspended(ev, now) || eventStatusOf(ev, now) === 'cancelado') fail(404, 'Este evento foi cancelado ou suspenso.');
    return ev;
  };

  switch (body.action) {
    case 'event_cover': {
      if (!body.eventId) {
        if (!upload) fail(400, 'Selecione uma imagem.');
        return { mediaId: upload.id, url: mediaUrl(upload.id) };
      }
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador altera a capa do evento.');
      const removedIds = ev.coverId ? [ev.coverId] : [];
      if (upload) ev.coverId = upload.id; else delete ev.coverId;
      return { eventId: ev.id, removedIds };
    }

    case 'event_create': {
      const pageId = body.pageId ? String(body.pageId) : '';
      let page = null;
      if (pageId) {
        page = pages.find(p => p.id === pageId);
        if (!page) fail(404, 'Página organizadora não encontrada.');
        if (!canManagePageEvents(state, page, account, env)) fail(403, 'Só a equipe da Página cria eventos em nome dela.');
        if (events.filter(e => e.pageId === pageId).length >= Number(cfg.settings.maxEventsPerPage || 100)) {
          fail(429, 'Esta Página atingiu o limite de eventos.');
        }
      } else {
        if (events.filter(e => !e.pageId && e.ownerId === account.id).length >= Number(cfg.settings.maxEventsPerUser || 20)) {
          fail(429, 'Você atingiu o limite de eventos criados neste perfil.');
        }
      }

      const title = clean(body.title, 100, true, 'o nome do evento');
      if (title.length < 3) fail(400, 'O nome do evento precisa ter pelo menos 3 caracteres.');
      const description = clean(body.description, 3000, true, 'a descrição do evento');
      const category = validCatNames.has(body.category) ? body.category : (cats[0]?.name || 'Cultural');
      const theme = clean(body.theme, 60);

      const startsAt = Number(body.startsAt);
      if (!Number.isFinite(startsAt) || startsAt < now - 365 * DAY || startsAt > now + 5 * 365 * DAY) fail(400, 'Informe uma data e horário de início válidos.');
      const endsAt = body.endsAt ? Number(body.endsAt) : startsAt + 2 * 3600e3;
      if (!Number.isFinite(endsAt) || endsAt <= startsAt) fail(400, 'A data e horário de término devem ser depois do início.');

      const modality = EVENT_MODALITIES.includes(body.modality) ? body.modality : 'presencial';
      const country = clean(body.country || 'Brasil', 60) || 'Brasil';
      const uf = clean(body.uf, 16).toUpperCase();
      const city = clean(body.city || (page?.city || ''), 80);
      const address = clean(body.address || body.place, 160);
      if (modality !== 'online' && !city && !address) fail(400, 'Informe a cidade ou endereço para eventos presenciais ou híbridos.');
      const mapUrl = safeUrl(body.mapUrl, 'Link do mapa');
      const streamUrl = safeUrl(body.streamUrl, 'Link de transmissão');
      if ((modality === 'online' || modality === 'hibrido') && !streamUrl && !address) {
        // Permite preencher link de transmissão depois ou usar live do Etnias, mas valida formato se informado.
      }

      const isPaid = !!body.isPaid;
      const priceLabel = isPaid ? clean(body.priceLabel || 'Valor informado pelo organizador', 60) : '';
      const registrationMode = EVENT_REG_MODES.includes(body.registrationMode) ? body.registrationMode : 'both';
      const externalUrl = safeUrl(body.externalUrl, 'Link externo de inscrição');
      if (registrationMode === 'external' && !externalUrl) fail(400, 'Informe o link externo para inscrições externas.');

      const capacity = body.capacity ? Math.max(0, Math.min(50000, Math.round(Number(body.capacity) || 0))) : 0;
      const regStartsAt = body.regStartsAt ? Number(body.regStartsAt) || 0 : 0;
      const regEndsAt = body.regEndsAt ? Number(body.regEndsAt) || 0 : 0;
      if (regStartsAt && regEndsAt && regEndsAt <= regStartsAt) fail(400, 'O fim do período de inscrições deve ser depois do início.');

      const recurrence = EVENT_RECURRENCES.includes(body.recurrence) ? body.recurrence : 'unico';
      const recurrenceNote = clean(body.recurrenceNote, 140);
      const coverId = UUID_RE.test(String(body.coverId || '')) ? String(body.coverId) : '';

      const asDraft = !!body.asDraft;
      const isAdm = resolveEventAdminRole(state, account, env) === 'admin';
      const autoApprove = !cfg.settings.requireApproval || (cfg.settings.autoApproveAdmins && isAdm && body.submitForApproval !== true);
      const status = asDraft ? 'rascunho' : (autoApprove ? 'aprovado' : 'aguardando_aprovacao');

      const ev = {
        id: randomUUID(),
        title,
        description,
        category,
        theme,
        modality,
        startsAt,
        endsAt,
        country,
        uf,
        city,
        address,
        place: address || city,
        mapUrl,
        streamUrl,
        coverId,
        organizerType: page ? 'page' : 'user',
        pageId: page ? page.id : '',
        ownerId: account.id,
        isPaid,
        priceLabel,
        registrationMode,
        externalUrl,
        capacity,
        regStartsAt,
        regEndsAt,
        recurrence,
        recurrenceNote,
        showAttendees: body.showAttendees !== false,
        chatEnabled: body.chatEnabled !== false,
        status,
        ...(status === 'aprovado' ? { approvedAt: now, approvedBy: isAdm ? account.name : 'Automática' } : {}),
        featured: false,
        going: [],
        registrations: [],
        simpleCheckins: [],
        savedBy: [],
        updates: [],
        comments: [],
        memories: [],
        views: {},
        sharesCount: 0,
        createdAt: now,
        createdBy: account.id
      };
      events.push(ev);
      return { eventId: ev.id, status };
    }

    case 'event_update': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador pode editar este evento.');
      if (eventStatusOf(ev, now) === 'cancelado') fail(409, 'Eventos cancelados não podem ser editados.');

      const prevStartsAt = ev.startsAt;
      const prevEndsAt = ev.endsAt;
      if (body.title !== undefined) {
        const t = clean(body.title, 100, true, 'o nome do evento');
        if (t.length < 3) fail(400, 'O nome do evento precisa ter pelo menos 3 caracteres.');
        ev.title = t;
      }
      if (body.description !== undefined) ev.description = clean(body.description, 3000, true, 'a descrição do evento');
      if (body.category !== undefined && validCatNames.has(body.category)) ev.category = body.category;
      if (body.theme !== undefined) ev.theme = clean(body.theme, 60);
      if (body.modality !== undefined && EVENT_MODALITIES.includes(body.modality)) ev.modality = body.modality;
      if (body.startsAt !== undefined) {
        const s = Number(body.startsAt);
        if (!Number.isFinite(s) || s < now - 365 * DAY || s > now + 5 * 365 * DAY) fail(400, 'Data de início inválida.');
        ev.startsAt = s;
      }
      if (body.endsAt !== undefined) {
        const e = Number(body.endsAt);
        if (!Number.isFinite(e) || e <= ev.startsAt) fail(400, 'O término deve ser após o início.');
        ev.endsAt = e;
      }
      if (ev.endsAt <= ev.startsAt) ev.endsAt = ev.startsAt + 2 * 3600e3;
      if (body.country !== undefined) ev.country = clean(body.country, 60) || 'Brasil';
      if (body.uf !== undefined) ev.uf = clean(body.uf, 16).toUpperCase();
      if (body.city !== undefined) ev.city = clean(body.city, 80);
      if (body.address !== undefined || body.place !== undefined) {
        ev.address = clean(body.address ?? body.place, 160);
        ev.place = ev.address || ev.city;
      }
      if (body.mapUrl !== undefined) ev.mapUrl = safeUrl(body.mapUrl, 'Link do mapa');
      if (body.streamUrl !== undefined) ev.streamUrl = safeUrl(body.streamUrl, 'Link de transmissão');
      if (body.isPaid !== undefined) ev.isPaid = !!body.isPaid;
      if (body.priceLabel !== undefined) ev.priceLabel = ev.isPaid ? clean(body.priceLabel, 60) : '';
      if (body.registrationMode !== undefined && EVENT_REG_MODES.includes(body.registrationMode)) ev.registrationMode = body.registrationMode;
      if (body.externalUrl !== undefined) ev.externalUrl = safeUrl(body.externalUrl, 'Link externo de inscrição');
      if (body.capacity !== undefined) ev.capacity = body.capacity ? Math.max(0, Math.min(50000, Math.round(Number(body.capacity) || 0))) : 0;
      if (body.regStartsAt !== undefined) ev.regStartsAt = Number(body.regStartsAt) || 0;
      if (body.regEndsAt !== undefined) ev.regEndsAt = Number(body.regEndsAt) || 0;
      if (body.recurrence !== undefined && EVENT_RECURRENCES.includes(body.recurrence)) ev.recurrence = body.recurrence;
      if (body.recurrenceNote !== undefined) ev.recurrenceNote = clean(body.recurrenceNote, 140);
      if (typeof body.showAttendees === 'boolean') ev.showAttendees = body.showAttendees;
      if (typeof body.chatEnabled === 'boolean') ev.chatEnabled = body.chatEnabled;
      if (UUID_RE.test(String(body.coverId || ''))) ev.coverId = String(body.coverId);

      const chat = (state.chatGroups || []).find(g => g.eventId === ev.id);
      if (chat) chat.name = `Evento · ${ev.title}`.slice(0, 60);

      if ((prevStartsAt !== ev.startsAt || prevEndsAt !== ev.endsAt) && isEventPublic(ev, now)) {
        const whenStr = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ev.startsAt));
        notifyParticipants(state, ev, 'Horário do evento atualizado', `O evento "${ev.title}" foi atualizado para ${whenStr}.`, 'event_schedule', account.id);
      }
      return { eventId: ev.id };
    }

    case 'event_submit': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador envia este evento para aprovação.');
      if (!['rascunho', 'correcao_solicitada', 'reprovado'].includes(ev.status)) fail(409, 'Este evento já foi enviado ou aprovado.');
      ev.status = 'aguardando_aprovacao';
      delete ev.correctionNote;
      return { eventId: ev.id, status: ev.status };
    }

    case 'event_cancel': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador cancela este evento.');
      if (ev.status === 'cancelado') fail(409, 'Este evento já foi cancelado.');
      const reason = clean(body.reason, 300, true, 'o motivo do cancelamento');
      ev.status = 'cancelado';
      ev.cancelReason = reason;
      ev.cancelledAt = now;
      ev.featured = false;
      notifyParticipants(state, ev, 'Evento cancelado', `"${ev.title}" foi cancelado pelo organizador: ${reason}`, 'event_cancelled', account.id);
      return { eventId: ev.id, status: 'cancelado' };
    }

    case 'event_delete': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador ou administrador apaga este evento.');
      const removedIds = [];
      if (ev.coverId) removedIds.push(ev.coverId);
      for (const m of ev.memories || []) if (m.mediaId) removedIds.push(m.mediaId);
      if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.eventId !== ev.id);
      state.events = events.filter(x => x.id !== ev.id);
      return { removedIds };
    }

    case 'event_rsvp': {
      const ev = findPublic();
      if (eventStatusOf(ev, now) === 'encerrado') fail(409, 'Este evento já foi encerrado.');
      ev.going ||= [];
      const i = ev.going.indexOf(account.id);
      if (i >= 0) ev.going.splice(i, 1); else ev.going.push(account.id);
      return { going: ev.going.includes(account.id), goingCount: ev.going.length };
    }

    case 'event_register': {
      const ev = findPublic();
      if (eventStatusOf(ev, now) === 'encerrado') fail(409, 'Inscrições encerradas para este evento.');
      if (ev.registrationMode === 'external') fail(400, 'Este evento utiliza inscrição por link externo.');
      if (ev.regStartsAt && now < ev.regStartsAt) fail(409, 'As inscrições para este evento ainda não começaram.');
      if (ev.regEndsAt && now > ev.regEndsAt) fail(409, 'O período de inscrições deste evento já foi encerrado.');
      ev.registrations ||= [];
      const existing = ev.registrations.find(r => r.userId === account.id && r.status !== 'cancelled');
      if (existing) fail(409, 'Você já possui inscrição ativa neste evento.');
      const activeRegs = ev.registrations.filter(r => r.status !== 'cancelled');
      const cap = Number(ev.capacity || 0);
      if (cap > 0 && activeRegs.length >= cap) fail(409, 'As vagas para este evento estão esgotadas.');

      const name = clean(body.name || account.name, 80, true, 'seu nome');
      const note = clean(body.note || '', 240);
      let shortCode = shortCodeGen();
      while (activeRegs.some(r => r.shortCode === shortCode)) shortCode = shortCodeGen();

      const priceCents = ev.isPaid ? (Number(ev.priceCents) || parseCents(ev.priceLabel)) : 0;
      const needsPayment = !!(ev.isPaid && priceCents > 0);
      const regId = randomUUID();
      let centralPay = null;
      if (needsPayment) {
        centralPay = createPayment({
          baseDir: localDataDir(),
          state,
          userId: account.id,
          beneficiaryId: ev.ownerId || '',
          module: 'eventos',
          referenceId: regId,
          amountCents: priceCents,
          paymentMethod: 'pix',
          description: `Evento · ${ev.title}`,
          metadata: { eventId: ev.id, registrationId: regId },
          now
        }).payment;
      }

      const reg = {
        id: regId,
        userId: account.id,
        name,
        note,
        status: needsPayment ? 'pending_payment' : 'confirmed',
        paymentStatus: needsPayment ? 'pending' : 'free',
        paymentId: centralPay?.id || '',
        transactionCode: centralPay?.transactionCode || '',
        ticketCode: randomUUID(),
        shortCode,
        createdAt: now,
        checkedInAt: 0,
        checkedInBy: ''
      };
      ev.registrations.push(reg);
      ev.going ||= [];
      if (!needsPayment && !ev.going.includes(account.id)) ev.going.push(account.id);

      const href = `/eventos/?e=${encodeURIComponent(ev.id)}`;
      if (needsPayment) {
        pushEventNotice(state, account.id, 'Inscrição aguardando pagamento', `Finalize o Pix (${centralPay.transactionCode}) para confirmar seu ingresso em "${ev.title}".`, href, 'event_reg');
      } else {
        pushEventNotice(state, account.id, 'Inscrição confirmada', `Seu ingresso (${reg.shortCode}) para "${ev.title}" foi gerado.`, href, 'event_reg');
        if (ev.ownerId && ev.ownerId !== account.id) {
          pushEventNotice(state, ev.ownerId, 'Nova inscrição em evento', `${name} se inscreveu em "${ev.title}".`, href, 'event_reg');
        }
      }
      return {
        registration: {
          id: reg.id,
          name: reg.name,
          status: reg.status,
          paymentStatus: reg.paymentStatus,
          ticketCode: reg.ticketCode,
          shortCode: reg.shortCode,
          createdAt: reg.createdAt
        },
        ...(centralPay ? { payment: centralPay } : {})
      };
    }

    case 'event_register_cancel': {
      const ev = findEv();
      ev.registrations ||= [];
      const reg = ev.registrations.find(r => r.userId === account.id && r.status !== 'cancelled');
      if (!reg) fail(404, 'Você não tem inscrição ativa neste evento.');
      if (reg.checkedInAt) fail(409, 'Não é possível cancelar após o check-in no evento.');
      reg.status = 'cancelled';
      reg.cancelledAt = now;
      return { cancelled: true };
    }

    case 'event_save': {
      const ev = findPublic();
      ev.savedBy ||= [];
      const i = ev.savedBy.indexOf(account.id);
      if (i >= 0) ev.savedBy.splice(i, 1); else ev.savedBy.push(account.id);
      return { saved: ev.savedBy.includes(account.id) };
    }

    case 'event_checkin': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Somente o organizador ou equipe do evento valida check-in (§7).');
      const codeRaw = String(body.code || '').trim();
      const targetUserId = String(body.userId || '').trim();
      ev.registrations ||= [];
      ev.simpleCheckins ||= [];

      if (codeRaw) {
        const normCode = codeRaw.toUpperCase();
        const reg = ev.registrations.find(r =>
          r.status !== 'cancelled' && (r.ticketCode === codeRaw || String(r.shortCode || '').toUpperCase() === normCode)
        );
        if (!reg) fail(404, 'QR Code ou código de inscrição não encontrado neste evento.');
        if (reg.status === 'pending_payment') fail(409, 'Esta inscrição ainda aguarda confirmação de pagamento no Etnias Pagamentos.');
        if (reg.checkedInAt) fail(409, `Este ingresso (${reg.shortCode}) já foi validado em ${new Date(reg.checkedInAt).toLocaleString('pt-BR')}.`);
        reg.checkedInAt = now;
        reg.checkedInBy = account.name || 'Organizador';
        return { checkin: { kind: 'formal', name: reg.name, shortCode: reg.shortCode, checkedInAt: reg.checkedInAt } };
      }

      if (targetUserId) {
        if (!(ev.going || []).includes(targetUserId)) fail(404, 'Participante não encontrado na lista de confirmados.');
        if (ev.simpleCheckins.some(c => c.userId === targetUserId)) fail(409, 'Check-in deste participante já realizado.');
        const acc = (state.accounts || []).find(a => a.id === targetUserId);
        const rec = { userId: targetUserId, name: acc?.name || 'Participante', checkedInAt: now, checkedInBy: account.name || 'Organizador' };
        ev.simpleCheckins.push(rec);
        return { checkin: { kind: 'rsvp', ...rec } };
      }

      fail(400, 'Informe ou escaneie o QR Code do participante.');
    }

    case 'event_update_post': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador publica atualizações.');
      const copy = clean(body.text, 1000, true, 'a atualização do evento');
      ev.updates ||= [];
      const item = { id: randomUUID(), authorId: account.id, text: copy, createdAt: now };
      ev.updates.push(item);
      if (ev.updates.length > 100) ev.updates = ev.updates.slice(-100);
      notifyParticipants(state, ev, `Atualização em "${ev.title}"`, copy.slice(0, 140), 'event_update', account.id);
      return { updateId: item.id };
    }

    case 'event_comment': {
      const ev = findPublic();
      const copy = clean(body.text, 600, true, 'o comentário');
      ev.comments ||= [];
      const c = { id: randomUUID(), authorId: account.id, text: copy, createdAt: now };
      ev.comments.push(c);
      if (ev.comments.length > 500) ev.comments = ev.comments.slice(-500);
      if (ev.ownerId && ev.ownerId !== account.id) {
        pushEventNotice(state, ev.ownerId, 'Comentário no seu evento', `${account.name} comentou em "${ev.title}": ${copy.slice(0, 90)}`, `/eventos/?e=${encodeURIComponent(ev.id)}`, 'event_comment');
      }
      return { commentId: c.id };
    }

    case 'event_comment_delete': {
      const ev = findEv();
      ev.comments ||= [];
      const c = ev.comments.find(x => x.id === String(body.commentId || ''));
      if (!c) fail(404, 'Comentário não encontrado.');
      if (c.authorId !== account.id && !canManageEvent(state, ev, account, env)) fail(403, 'Você não pode apagar este comentário.');
      ev.comments = ev.comments.filter(x => x !== c);
      return {};
    }

    case 'event_memory_add': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador publica registros e mídia do evento.');
      const title = clean(body.title || '', 120);
      const textBody = clean(body.text || '', 2000);
      if (!upload && !textBody && !title) fail(400, 'Adicione uma mídia ou relato para registrar na memória do evento.');
      ev.memories ||= [];
      if (ev.memories.length >= 120) fail(409, 'Limite de registros de mídia atingido para este evento.');
      const mem = {
        id: randomUUID(),
        kind: upload ? upload.kind : 'report',
        title,
        text: textBody,
        mediaId: upload ? upload.id : '',
        fileName: upload ? upload.name : '',
        authorId: account.id,
        createdAt: now
      };
      ev.memories.push(mem);
      return { memoryId: mem.id };
    }

    case 'event_memory_delete': {
      const ev = findEv();
      if (!canManageEvent(state, ev, account, env)) fail(403, 'Apenas o organizador remove registros do evento.');
      const mem = (ev.memories || []).find(m => m.id === String(body.memoryId || ''));
      if (!mem) fail(404, 'Registro não encontrado.');
      ev.memories = ev.memories.filter(m => m !== mem);
      return { removedIds: mem.mediaId ? [mem.mediaId] : [] };
    }

    case 'event_chat': {
      const ev = findPublic();
      if (ev.chatEnabled === false) fail(403, 'O bate-papo deste evento foi desativado pelo organizador.');
      state.chatGroups ||= [];
      let g = state.chatGroups.find(x => x.eventId === ev.id);
      const mine = keyOf(account.id);
      if (!g) {
        g = {
          id: randomUUID(),
          eventId: ev.id,
          name: `Evento · ${ev.title}`.slice(0, 60),
          description: clean(ev.description || '', 200),
          members: [],
          admins: [],
          invited: [],
          joinedAt: {}
        };
        state.chatGroups.push(g);
      }
      g.name = `Evento · ${ev.title}`.slice(0, 60);
      g.members ||= [];
      g.admins ||= [];
      g.joinedAt ||= {};
      if (!g.members.includes(mine)) {
        g.members.push(mine);
        if (g.joinedAt[mine] === undefined) g.joinedAt[mine] = 0;
      }
      const ownerKey = ev.ownerId ? keyOf(ev.ownerId) : '';
      if (ownerKey && g.members.includes(ownerKey) && !g.admins.includes(ownerKey)) g.admins.push(ownerKey);
      return { chatKey: `group:${g.id}` };
    }

    case 'event_share': {
      const ev = findPublic();
      ev.sharesCount = (ev.sharesCount || 0) + 1;
      if (body.toFeed) {
        const note = clean(body.text || '', 400);
        const whenStr = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(ev.startsAt));
        const placeParts = [];
        for (const p of [ev.address || ev.place, ev.city, ev.uf]) {
          if (p && !placeParts.some(x => String(x).toLowerCase() === String(p).toLowerCase())) placeParts.push(p);
        }
        const placeStr = placeParts.join(', ') || (ev.modality === 'online' ? 'Evento online' : '');
        const excerpt = String(ev.description || '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        const pageCoverId = ev.pageId ? (state.pages || []).find(p => p.id === ev.pageId)?.coverId : '';
        const coverId = ev.coverId || pageCoverId || '';
        state.posts ||= [];
        state.posts.unshift({
          id: randomUUID(),
          authorId: account.id,
          author: account.name,
          avatar: avatarOf(account),
          text: note || 'Compartilhou um evento no Etnias:',
          link: {
            url: `/eventos/?e=${ev.id}`,
            kind: 'event',
            title: ev.title,
            when: whenStr,
            place: placeStr,
            description: excerpt,
            image: coverId ? `/api/media?id=${coverId}` : ''
          },
          audience: 'public',
          origin: 'preview',
          eventId: ev.id,
          reactions: {},
          comments: [],
          saves: [],
          shares: 0,
          createdAt: now
        });
      }
      return { sharesCount: ev.sharesCount };
    }

    case 'event_visit': {
      const ev = events.find(e => e.id === String(body.eventId || body.id || ''));
      if (!ev || !isEventPublic(ev, now)) return { silent: true };
      const dk = todayKey(now);
      ev.views ||= {};
      ev.views[dk] = Number(ev.views[dk] || 0) + 1;
      const keys = Object.keys(ev.views).sort();
      if (keys.length > 90) for (const k of keys.slice(0, keys.length - 90)) delete ev.views[k];
      return { silent: true };
    }

    case 'event_report': {
      const ev = findPublic();
      if (ev.ownerId === account.id) fail(400, 'Você não pode denunciar o próprio evento.');
      const reason = clean(body.reason, 120, true, 'o motivo da denúncia');
      const details = clean(body.details || '', 600);
      state.eventReports ||= [];
      if (state.eventReports.some(r => r.eventId === ev.id && r.reporterId === account.id && r.status === 'aberta' && now - r.createdAt < DAY)) {
        fail(409, 'Você já enviou uma denúncia recente para este evento.');
      }
      state.eventReports.push({
        id: randomUUID(),
        eventId: ev.id,
        eventTitle: ev.title,
        reporterId: account.id,
        reason,
        details,
        status: 'aberta',
        createdAt: now
      });
      if (state.eventReports.length > 500) state.eventReports = state.eventReports.slice(-500);
      return { reported: true };
    }

    default:
      fail(400, 'Ação de evento desconhecida.');
  }
}

// Compatibilidade com ações legadas de Agenda da Página (`page_event_save`, `page_event_delete`, `page_event_rsvp`).
export function savePageEventCompat(state, page, account, body, now = Date.now()) {
  const events = ensureEvents(state);
  const startsAt = Number(body.startsAt);
  if (!Number.isFinite(startsAt) || startsAt < now - 365 * DAY || startsAt > now + 3 * 365 * DAY) {
    fail(400, 'Escolha uma data válida para o evento.');
  }
  const title = clean(body.title, 80, true, 'o título do evento');
  const place = clean(body.place, 100);
  const description = clean(body.description, 400);

  if (body.id) {
    const ev = events.find(x => x.id === body.id && x.pageId === page.id);
    if (!ev) fail(404, 'Evento não encontrado.');
    Object.assign(ev, { title, startsAt, endsAt: Math.max(startsAt + 2 * 3600e3, Number(ev.endsAt || 0)), address: place, place, description });
    return ev;
  }

  if (events.filter(e => e.pageId === page.id).length >= 100) fail(400, 'Limite de eventos da página atingido.');
  const ev = {
    id: randomUUID(),
    title,
    description,
    category: page.category || 'Cultural',
    theme: page.theme || '',
    modality: 'presencial',
    startsAt,
    endsAt: startsAt + 2 * 3600e3,
    country: 'Brasil',
    uf: '',
    city: page.city || '',
    address: place,
    place,
    mapUrl: '',
    streamUrl: '',
    coverId: '',
    organizerType: 'page',
    pageId: page.id,
    ownerId: account.id,
    isPaid: false,
    priceLabel: '',
    registrationMode: 'both',
    externalUrl: '',
    capacity: 0,
    regStartsAt: 0,
    regEndsAt: 0,
    recurrence: 'unico',
    recurrenceNote: '',
    showAttendees: true,
    chatEnabled: true,
    status: isPagePublic(page, now) ? 'aprovado' : 'aguardando_aprovacao',
    featured: false,
    going: [],
    registrations: [],
    simpleCheckins: [],
    savedBy: [],
    updates: [],
    comments: [],
    memories: [],
    views: {},
    sharesCount: 0,
    createdAt: now,
    createdBy: account.id
  };
  events.push(ev);
  return ev;
}

export function deletePageEventCompat(state, page, eventId) {
  const events = ensureEvents(state);
  const ev = events.find(x => x.id === eventId && x.pageId === page.id);
  if (!ev) fail(404, 'Evento não encontrado.');
  state.events = events.filter(x => x !== ev);
  if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.eventId !== ev.id);
  return ev.coverId ? [ev.coverId] : [];
}

export function rsvpPageEventCompat(state, page, account, eventId, now = Date.now()) {
  const events = ensureEvents(state);
  const ev = events.find(x => x.id === eventId && x.pageId === page.id);
  if (!ev) fail(404, 'Evento não encontrado.');
  if (!isEventPublic(ev, now) && !canManageEvent(state, ev, account)) fail(404, 'Evento indisponível no momento.');
  ev.going ||= [];
  const i = ev.going.indexOf(account.id);
  if (i >= 0) ev.going.splice(i, 1); else ev.going.push(account.id);
  return ev;
}

export function deleteEventsOfPage(state, pageId) {
  const events = ensureEvents(state);
  const removedIds = [];
  const keep = [];
  for (const ev of events) {
    if (ev.pageId === pageId) {
      if (ev.coverId) removedIds.push(ev.coverId);
      for (const m of ev.memories || []) if (m.mediaId) removedIds.push(m.mediaId);
      if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.eventId !== ev.id);
    } else {
      keep.push(ev);
    }
  }
  state.events = keep;
  return removedIds;
}
