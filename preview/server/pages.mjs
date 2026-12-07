// OPY Páginas v1.2 (Parte I §1–§11):
// Espaços próprios de presença, comunicação e divulgação integrados ao Etnias.site,
// com fluxo oficial de aprovação, identidade completa, controles de participação,
// agenda integrada a Eventos, modo Loja integrado ao Mercado e estatísticas reais.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, effectiveLevel } from './rbac.mjs';
import { ensureOpyPagesConfig, activeCategoriesOf, pageStatusOf, isPagePublic, PAGE_STATUS_LABELS, pushPageNotice } from './opy-pages-admin.mjs';
import { COMMERCIAL_STATUS_LABELS, DOC_TYPES, ORDER_STATUS_LABELS, RESPONSIBLE_TYPES, isStoreCommerciallyApproved, storeStatusOf, cleanupStoreDataOfPage } from './market-admin.mjs';
import { effectiveStockOf, isProductInStorefront, lowStockThresholdOf, buildProductMetricsMap } from './market-stock.mjs';
import { readState, localDataDir } from './store.mjs';
import {
  getSellerIntegrationSummary,
  getStoreShippingPreferences,
  listAddressesForStoreIds,
  getShipmentsByOrderIds,
  getPackagesMap
} from './shipping.mjs';
import {
  allPublicEventsLegacyShape,
  deleteEventsOfPage,
  deletePageEventCompat,
  eventsForPage,
  rsvpPageEventCompat,
  savePageEventCompat,
  upcomingEventsUnified
} from './events.mjs';
import { deleteJobsOfPage, jobsForPage } from './jobs.mjs';
import { deleteColetasOfPage, coletasForPage } from './coleta.mjs';

export const pageActions = [
  'page_create', 'page_update', 'page_submit', 'page_settings', 'page_media',
  'page_follow', 'page_role', 'page_chat', 'page_event_save', 'page_event_delete', 'page_event_rsvp',
  'page_report', 'page_visit', 'page_delete'
];
export const pageUploadActions = ['page_media'];
export const PAGE_CATEGORIES = ['Organização indígena', 'Projeto cultural', 'Artista ou coletivo', 'Loja e empreendimento', 'Comunidade ou aldeia', 'Educação', 'Saúde', 'Comunicação', 'Outro'];
const MAX_EVENTS = 100, MAX_STAFF = 20;
const DAY = 864e5;

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const phoneOf = (value, label = 'Telefone') => {
  const v = clean(value, 24);
  if (!v) return '';
  if (!/^\+?[0-9 ()-]{8,20}$/.test(v)) fail(400, `${label} inválido. Use só números, espaço, + ( ) e -.`);
  return v;
};
const emailOf = value => {
  const v = clean(value, 100);
  if (!v) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)) fail(400, 'Informe um e-mail de contato válido.');
  return v.toLowerCase();
};
const siteOf = (value, label = 'Endereço do site') => {
  const v = clean(value, 200);
  if (!v) return '';
  let u;
  try { u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); } catch { fail(400, `${label} inválido.`); }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) fail(400, `${label} inválido.`);
  return u.href.slice(0, 200);
};
const socialsOf = raw => {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, label] of [['instagram', 'Instagram'], ['facebook', 'Facebook'], ['youtube', 'YouTube'], ['tiktok', 'TikTok'], ['x', 'X / Twitter']]) {
    const val = clean(raw[k], 160);
    if (!val) continue;
    out[k] = /^https?:\/\//i.test(val) ? siteOf(val, label) : val.replace(/^@+/, '@');
  }
  return out;
};

const keyOf = id => `id:${id}`;
const pagesOf = state => (state.pages ||= []);
const pageChatGroup = (state, pageId) => (state.chatGroups || []).find(g => g.pageId === pageId);
const accountById = (state, id) => (state.accounts || []).find(a => a.id === id);
const isPlatformStaff = (state, account, env = process.env) => !!activeTeamEntry(state, account, env);
const isPlatformAdmin = (state, account, env = process.env) => ['superadmin', 'admin'].includes(effectiveLevel(state, account, env));

export function pageRole(page, account) {
  if (!account || !page) return '';
  if (page.ownerId === account.id) return 'owner';
  const r = page.roles?.[account.id];
  return r === 'admin' || r === 'mod' ? r : '';
}
const canEdit = (state, page, account) => ['owner', 'admin'].includes(pageRole(page, account)) || isPlatformAdmin(state, account);
const canEvents = (state, page, account) => !!pageRole(page, account) || isPlatformAdmin(state, account);
const avatarUrl = id => id ? `/api/media?id=${id}` : '';
const person = (state, id) => {
  const a = accountById(state, id);
  return a ? { key: keyOf(a.id), name: a.name, username: a.username || '', avatar: a.avatarUrl || avatarUrl(a.avatarId) } : null;
};
const todayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

function viewsSum(page, days, now = Date.now()) {
  const map = page.views || {};
  let total = 0;
  for (let i = 0; i < days; i++) total += Number(map[todayKey(now - i * DAY)] || 0);
  return total;
}

function recordHistory(page, actor, action, fromStatus, toStatus, note = '') {
  page.history ||= [];
  page.history.push({ id: randomUUID(), at: Date.now(), byKey: `id:${actor.id}`, byName: actor.name, action, fromStatus, toStatus, note });
}

// Coluna lateral do desktop: próximos eventos unificados (Páginas + Perfis), do mais perto ao mais longe.
export function upcomingEvents(state, limit = 3, now = Date.now()) {
  return upcomingEventsUnified(state, limit, now);
}

// Integração OPY Páginas → aba /eventos/ (Parte I §5.2): todos os eventos públicos da base unificada.
export function allPageEvents(state, now = Date.now()) {
  return allPublicEventsLegacyShape(state, now);
}

// Publicar em nome da Página: só quem cria ou administra e somente quando a página está aprovada e ativa.
export const canPostAsPage = (page, account) => !!page && isPagePublic(page) && ['owner', 'admin'].includes(pageRole(page, account));
export const postablePages = (state, account) => pagesOf(state).filter(p => canPostAsPage(p, account)).map(p => ({ id: p.id, name: p.name }));
export const pageAvatar = page => avatarUrl(page?.avatarId);
export const pageMedia = (state, id) => (state.pages || []).some(p => p.avatarId === id || p.coverId === id) ? { kind: 'image', name: 'pagina' } : null;

function summary(state, page, me, now = Date.now()) {
  const mine = accountById(state, me.id);
  const status = pageStatusOf(page);
  const suspendedActive = !!(page.suspended && (!page.suspended.until || page.suspended.until > now));
  return {
    id: page.id,
    name: page.name,
    tagline: page.tagline || '',
    category: page.category,
    theme: page.theme || '',
    activityType: page.activityType || '',
    avatar: avatarUrl(page.avatarId),
    followers: (page.followers || []).length,
    following: (page.followers || []).some(f => f.id === me.id),
    role: pageRole(page, mine),
    status,
    statusLabel: PAGE_STATUS_LABELS[status] || status,
    correctionNote: page.correctionNote || '',
    rejectedReason: page.rejectedReason || '',
    suspended: suspendedActive ? page.suspended : null,
    blocked: page.blocked || null,
    shopEnabled: !!page.shopEnabled
  };
}

export function pagesList(state, me, params) {
  const now = Date.now();
  const cfg = ensureOpyPagesConfig(state);
  const catsTree = activeCategoriesOf(state);
  const q = String(params.get('q') || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, 60);
  const scope = params.get('scope') || 'all';
  const catFilter = String(params.get('category') || '').trim();
  const owner = params.get('owner') || '';
  const mine = accountById(state, me.id);
  let list = pagesOf(state);
  if (scope === 'mine') {
    // Em "Minhas", o dono/equipe acompanha também rascunhos, aguardando aprovação, correção solicitada, rejeitadas e suspensas.
    list = list.filter(p => pageRole(p, mine));
  } else {
    list = list.filter(p => isPagePublic(p, now));
    if (scope === 'following') list = list.filter(p => (p.followers || []).some(f => f.id === me.id));
  }
  if (/^id:[a-f0-9-]{36}$/.test(owner)) list = list.filter(p => keyOf(p.ownerId) === owner || p.roles?.[owner.slice(3)] === 'admin');
  if (catFilter) list = list.filter(p => p.category === catFilter);
  if (q) list = list.filter(p => `${p.name} ${p.tagline} ${p.category} ${p.theme || ''} ${p.activityType || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').includes(q));
  list = list.sort((a, b) => (b.followers?.length || 0) - (a.followers?.length || 0) || b.createdAt - a.createdAt).slice(0, 80);
  const maxPages = Number(cfg.settings.maxPagesPerUser || 5);
  return {
    pages: list.map(p => summary(state, p, me, now)),
    categories: catsTree.map(c => c.name),
    categoriesTree: catsTree,
    requireApproval: !!cfg.settings.requireApproval,
    canAutoApprove: !!cfg.settings.autoApproveAdmins && isPlatformAdmin(state, mine),
    maxPagesPerUser: maxPages,
    canCreate: pagesOf(state).filter(p => p.ownerId === me.id).length < maxPages
  };
}

export function pageView(state, me, id) {
  const now = Date.now();
  const page = pagesOf(state).find(p => p.id === id);
  if (!page) fail(404, 'Página não encontrada.');
  const mine = accountById(state, me.id);
  const role = pageRole(page, mine);
  const staff = !!role || isPlatformStaff(state, mine);
  const pub = isPagePublic(page, now);
  if (!pub && !staff) fail(404, 'Página não encontrada.');
  const catsTree = activeCategoriesOf(state);
  const status = pageStatusOf(page);
  const suspendedActive = !!(page.suspended && (!page.suspended.until || page.suspended.until > now));

  const events = eventsForPage(state, page.id, mine, now);

  const storeStatus = storeStatusOf(page);
  const storeApproved = isStoreCommerciallyApproved(page);
  const baseDir = localDataDir();
  let pkgMap = new Map();
  if (page.shopEnabled) { try { pkgMap = getPackagesMap(baseDir); } catch {} }
  const rawPageProducts = page.shopEnabled
    ? (state.market || []).filter(m => m.pageId === page.id && (!m.suspended || staff) && (storeApproved || staff) && (staff || isProductInStorefront(m)))
    : [];
  const metricsMap = staff && rawPageProducts.length ? buildProductMetricsMap(state, rawPageProducts.map(m => m.id)) : new Map();
  const products = rawPageProducts.map(m => {
    const stock = effectiveStockOf(m);
    const lowStockThreshold = lowStockThresholdOf(m);
    const inStorefront = isProductInStorefront(m) && storeApproved;
    return {
      id: m.id, title: m.title, price: m.price, priceCents: Number(m.priceCents || 0), promoPriceCents: Number(m.promoPriceCents || 0), promoPrice: m.promoPrice || '',
      available: m.available !== false, inStorefront, stock, lowStockThreshold, lowStock: stock > 0 && stock <= lowStockThreshold,
      category: m.category, location: m.location || '', extraInfo: m.extraInfo || '',
      mediaQuality: m.mediaQuality || 'original',
      commissionPct: Number(m.commissionPct || 0), commissionStatus: m.commissionStatus || 'nenhuma', suspended: m.suspended || null,
      description: m.description, excerpt: m.description.replace(/\s+/g, ' ').slice(0, 140),
      images: (m.photos || []).map(ph => `/api/media?id=${ph.id}`),
      photos: (m.photos || []).map(ph => ({ id: ph.id, url: `/api/media?id=${ph.id}`, name: ph.name || '' })),
      video: m.video?.id ? { id: m.video.id, name: m.video.name || '', url: `/api/media?id=${m.video.id}`, coverId: m.video.coverId || '', coverUrl: m.video.coverId ? `/api/media?id=${m.video.coverId}` : '' } : null,
      variations: Array.isArray(m.variations) ? m.variations.map(v => ({
        id: v.id, label: v.label || '', model: v.model || '', color: v.color || '', size: v.size || '', sku: v.sku || '',
        priceCents: Number(v.priceCents || 0), stock: Number.isInteger(v.stock) ? v.stock : 0,
        photos: (v.photos || []).map(ph => ({ id: ph.id, url: `/api/media?id=${ph.id}`, name: ph.name || '' })),
        images: (v.photos || []).map(ph => `/api/media?id=${ph.id}`)
      })) : [],
      shipping: pkgMap.get(m.id) || null,
      ...(staff ? {
        metrics: metricsMap.get(m.id) || { views: 0, likes: 0, favorites: 0, soldQty: 0, revenueCents: 0 },
        stockHistory: Array.isArray(m.stockHistory) ? m.stockHistory.slice(-15).reverse() : []
      } : {}),
      createdAt: m.createdAt
    };
  });

  let storeMelhorEnvio = null;
  let storeShippingPrefs = null;
  let storeShippingAddresses = [];
  let storeOrders = [];
  if (staff && page.shopEnabled) {
    try { storeMelhorEnvio = getSellerIntegrationSummary({ baseDir, sellerId: page.ownerId, pageId: page.id }); } catch {}
    try { storeShippingPrefs = getStoreShippingPreferences({ baseDir, pageId: page.id, sellerId: page.ownerId }); } catch {}
    try { storeShippingAddresses = listAddressesForStoreIds({ baseDir, sellerId: page.ownerId, pageIds: [page.id] }).filter(a => a.pageId === page.id || !a.pageId); } catch {}
    const rawOrders = (state.marketOrders || []).filter(o => o.pageId === page.id).slice().reverse();
    let shipByOrder = new Map();
    try { shipByOrder = getShipmentsByOrderIds(baseDir, rawOrders.map(o => o.id)); } catch {}
    storeOrders = rawOrders.map(o => ({
      ...o,
      statusLabel: ORDER_STATUS_LABELS[o.status] || o.status,
      shipments: shipByOrder.get(o.id) || []
    }));
  }

  const storeInfo = page.shopEnabled ? {
    commercialStatus: storeStatus,
    commercialLabel: COMMERCIAL_STATUS_LABELS[storeStatus] || storeStatus,
    approved: storeApproved,
    pendingMessage: page.store?.pendingMessage || '',
    pendingDocs: page.store?.pendingDocs || [],
    decisionReason: page.store?.decisionReason || '',
    docTypes: DOC_TYPES,
    responsibleTypes: RESPONSIBLE_TYPES,
    tracking: page.store?.tracking ? {
      enabled: page.store.tracking.enabled !== false,
      metaPixelId: page.store.tracking.metaPixelId || '',
      ga4MeasurementId: page.store.tracking.ga4MeasurementId || '',
      gtmId: page.store.tracking.gtmId || '',
      tiktokPixelId: page.store.tracking.tiktokPixelId || ''
    } : { enabled: false, metaPixelId: '', ga4MeasurementId: '', gtmId: '', tiktokPixelId: '' },
    ...(staff ? {
      melhorEnvio: storeMelhorEnvio,
      shippingPreferences: storeShippingPrefs,
      shippingAddresses: storeShippingAddresses,
      responsible: page.store?.responsible || {},
      documents: (page.store?.documents || []).map(d => ({ id: d.id, docType: d.docType, label: d.label, name: d.name, status: d.status, notes: d.notes || '', uploadedAt: d.uploadedAt, url: `/api/media?id=${d.mediaId}` })),
      history: (page.store?.history || []).slice().reverse(),
      analytics: page.store?.analytics || { pageViews: 0, productViews: 0, checkouts: 0, purchases: 0, revenueCents: 0, recentEvents: [] }
    } : {})
  } : null;

  const out = {
    id: page.id,
    name: page.name,
    tagline: page.tagline || '',
    about: page.about || '',
    project: page.project || '',
    activityType: page.activityType || '',
    purpose: page.purpose || '',
    extraInfo: page.extraInfo || '',
    category: page.category,
    theme: page.theme || '',
    email: page.email || '',
    phone: page.phone || '',
    whatsapp: page.whatsapp || '',
    website: page.website || '',
    socials: page.socials || {},
    city: page.city || '',
    location: page.location || '',
    avatar: avatarUrl(page.avatarId),
    cover: avatarUrl(page.coverId),
    createdAt: page.createdAt,
    submittedAt: page.submittedAt || page.createdAt,
    approvedAt: page.approvedAt || 0,
    status,
    statusLabel: PAGE_STATUS_LABELS[status] || status,
    isPublic: pub,
    correctionNote: page.correctionNote || '',
    rejectedReason: page.rejectedReason || '',
    suspended: suspendedActive ? page.suspended : null,
    blocked: page.blocked || null,
    warnings: staff ? (page.warnings || []) : [],
    history: staff ? (page.history || []).slice().reverse() : [],
    allowComments: page.allowComments !== false,
    allowVisitorPosts: !!page.allowVisitorPosts,
    chatEnabled: page.chatEnabled !== false,
    chatKey: page.chatEnabled !== false && pageChatGroup(state, page.id) ? `group:${pageChatGroup(state, page.id).id}` : '',
    visibility: page.visibility || 'public',
    shopEnabled: !!page.shopEnabled,
    store: storeInfo,
    ...(staff && page.shopEnabled ? {
      melhorEnvio: storeMelhorEnvio,
      shippingPreferences: storeShippingPrefs,
      shippingAddresses: storeShippingAddresses
    } : {}),
    followers: (page.followers || []).length,
    following: (page.followers || []).some(f => f.id === me.id),
    role,
    canEdit: canEdit(state, page, mine),
    canManageRoles: canEdit(state, page, mine),
    canEvents: canEvents(state, page, mine),
    canPostOfficial: canPostAsPage(page, mine),
    canPostVisitor: pub && !!page.allowVisitorPosts && !canPostAsPage(page, mine),
    owner: person(state, page.ownerId),
    staff: Object.entries(page.roles || {}).map(([aid, r]) => ({ ...person(state, aid), role: r })).filter(p => p.key),
    events,
    jobs: jobsForPage(state, page.id, mine, now),
    coletas: coletasForPage(state, page.id),
    products,
    orders: storeOrders,
    eventsLink: '/eventos/',
    jobsLink: '/empregos/',
    coletasLink: '/coletas/',
    marketLink: '/mercado/',
    categories: catsTree.map(c => c.name),
    categoriesTree: catsTree
  };

  if (staff) {
    const f = page.followers || [];
    const pagePosts = (state.posts || []).filter(p => p.pageId === page.id);
    const totalReactions = pagePosts.reduce((n, p) => n + Object.values(p.reactions || {}).filter(Boolean).length, 0);
    const totalComments = pagePosts.reduce((n, p) => n + (p.comments || []).length, 0);
    const totalShares = pagePosts.reduce((n, p) => n + (p.shares || 0), 0);
    const visitorPosts = pagePosts.filter(p => p.visitorPost).length;
    const series = Array.from({ length: 14 }, (_, i) => {
      const start = new Date(now - (13 - i) * DAY); start.setHours(0, 0, 0, 0);
      const end = start.getTime() + DAY;
      return { day: start.getTime(), n: f.filter(x => x.at >= start.getTime() && x.at < end).length };
    });
    const viewsSeries = Array.from({ length: 14 }, (_, i) => {
      const d = new Date(now - (13 - i) * DAY); d.setHours(0, 0, 0, 0);
      return { day: d.getTime(), n: Number(page.views?.[todayKey(d.getTime())] || 0) };
    });
    out.stats = {
      followers: f.length,
      last7: f.filter(x => x.at > now - 7 * DAY).length,
      last30: f.filter(x => x.at > now - 30 * DAY).length,
      viewsDay: viewsSum(page, 1, now),
      viewsWeek: viewsSum(page, 7, now),
      viewsMonth: viewsSum(page, 30, now),
      postsCount: pagePosts.length,
      visitorPosts,
      reactions: totalReactions,
      comments: totalComments,
      shares: totalShares,
      interactions: totalReactions + totalComments + totalShares,
      events: events.length,
      upcoming: events.filter(e => !e.past).length,
      interested: events.reduce((n, e) => n + (e.goingCount || 0), 0),
      products: products.length,
      series,
      viewsSeries
    };
  }
  return out;
}

export async function pagesPrepareUpload(body, account, { mediaInput, saveMedia }) {
  const state = (await readState()).data;
  const page = pagesOf(state).find(p => p.id === body.pageId);
  if (!page) fail(404, 'Página não encontrada.');
  if (!canEdit(state, page, accountById(state, account.id))) fail(403, 'Só quem administra a página pode trocar a foto e a capa.');
  if (!['avatar', 'cover'].includes(body.kind)) fail(400, 'Escolha foto ou capa.');
  if (body.media === null) return null;
  const upload = mediaInput(body.media);
  if (!upload || upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(upload.type)) fail(400, 'Escolha uma imagem PNG, JPG ou WebP de até 2 MB.');
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

export function pageAction(state, account, body, upload) {
  const cfg = ensureOpyPagesConfig(state);
  const catsTree = activeCategoriesOf(state);
  const validCatNames = new Set(catsTree.map(c => c.name));
  const pages = pagesOf(state);
  const now = Date.now();
  const findAny = () => {
    const p = pages.find(x => x.id === String(body.pageId || ''));
    if (!p) fail(404, 'Página não encontrada.');
    return p;
  };
  const findPublic = () => {
    const p = findAny();
    if (!isPagePublic(p, now)) fail(404, 'Página indisponível no momento.');
    return p;
  };
  const removedIds = [];

  switch (body.action) {
    case 'page_create': {
      const maxPages = Number(cfg.settings.maxPagesPerUser || 5);
      if (pages.filter(p => p.ownerId === account.id).length >= maxPages) fail(429, `Cada pessoa pode criar até ${maxPages} páginas.`);
      const category = validCatNames.has(body.category) ? body.category : (catsTree[0]?.name || 'Outro');
      const catObj = catsTree.find(c => c.name === category);
      const validThemes = new Set((catObj?.themes || []).map(t => t.name));
      const theme = validThemes.has(body.theme) ? body.theme : clean(body.theme, 60);
      const name = clean(body.name, 60, true, 'o nome da página');
      if (name.length < 3) fail(400, 'O nome da página precisa de pelo menos 3 letras.');

      const asDraft = !!body.asDraft;
      const canAutoApprove = !cfg.settings.requireApproval || (cfg.settings.autoApproveAdmins && isPlatformAdmin(state, account) && body.publishDirect !== false);
      const initialStatus = asDraft ? 'rascunho' : (canAutoApprove ? 'aprovada' : 'aguardando_aprovacao');

      const page = {
        id: randomUUID(),
        name,
        tagline: clean(body.tagline, 120),
        about: clean(body.about, 1000),
        project: clean(body.project, 1000),
        activityType: clean(body.activityType, 80),
        purpose: clean(body.purpose, 500),
        extraInfo: clean(body.extraInfo, 500),
        category,
        theme,
        email: emailOf(body.email),
        phone: phoneOf(body.phone, 'Telefone'),
        whatsapp: phoneOf(body.whatsapp, 'WhatsApp'),
        website: siteOf(body.website),
        socials: socialsOf(body.socials),
        city: clean(body.city, 60),
        location: clean(body.location, 120),
        ownerId: account.id,
        roles: {},
        followers: [{ id: account.id, at: now }],
        events: [],
        views: {},
        status: initialStatus,
        allowComments: cfg.settings.allowCommentsDefault !== false,
        allowVisitorPosts: !!cfg.settings.allowVisitorPostsDefault,
        chatEnabled: body.chatEnabled !== false,
        visibility: 'public',
        shopEnabled: !!body.shopEnabled && cfg.settings.allowShopDefault !== false,
        createdAt: now,
        submittedAt: asDraft ? 0 : now,
        ...(initialStatus === 'aprovada' ? { approvedAt: now, approvedBy: canAutoApprove && !cfg.settings.requireApproval ? 'Automática' : account.name } : {}),
        history: [{
          id: randomUUID(),
          at: now,
          byKey: `id:${account.id}`,
          byName: account.name,
          action: asDraft ? 'Rascunho criado' : initialStatus === 'aprovada' ? 'Página criada e ativada' : 'Solicitação enviada para análise',
          fromStatus: '',
          toStatus: initialStatus,
          note: ''
        }]
      };
      pages.push(page);
      return { pageId: page.id, status: initialStatus };
    }

    case 'page_update': {
      const p = findAny();
      if (!canEdit(state, p, account)) fail(403, 'Só quem administra a página pode editar.');
      if (body.name !== undefined) { const n = clean(body.name, 60, true, 'o nome da página'); if (n.length < 3) fail(400, 'O nome da página precisa de pelo menos 3 letras.'); p.name = n; }
      if (body.tagline !== undefined) p.tagline = clean(body.tagline, 120);
      if (body.about !== undefined) p.about = clean(body.about, 1000);
      if (body.project !== undefined) p.project = clean(body.project, 1000);
      if (body.activityType !== undefined) p.activityType = clean(body.activityType, 80);
      if (body.purpose !== undefined) p.purpose = clean(body.purpose, 500);
      if (body.extraInfo !== undefined) p.extraInfo = clean(body.extraInfo, 500);
      if (body.category !== undefined && validCatNames.has(body.category)) p.category = body.category;
      if (body.theme !== undefined) p.theme = clean(body.theme, 60);
      if (body.email !== undefined) p.email = emailOf(body.email);
      if (body.phone !== undefined) p.phone = phoneOf(body.phone, 'Telefone');
      if (body.whatsapp !== undefined) p.whatsapp = phoneOf(body.whatsapp, 'WhatsApp');
      if (body.website !== undefined) p.website = siteOf(body.website);
      if (body.socials !== undefined) p.socials = socialsOf(body.socials);
      if (body.city !== undefined) p.city = clean(body.city, 60);
      if (body.location !== undefined) p.location = clean(body.location, 120);
      const chatGroup = pageChatGroup(state, p.id);
      if (chatGroup) {
        chatGroup.name = p.name;
        chatGroup.description = p.tagline || '';
      }
      recordHistory(p, account, 'Dados da página editados pelo responsável', pageStatusOf(p), pageStatusOf(p));
      return { pageId: p.id };
    }

    case 'page_submit': {
      const p = findAny();
      if (!canEdit(state, p, account)) fail(403, 'Só quem administra a página pode enviá-la para análise.');
      const prev = pageStatusOf(p);
      if (!['rascunho', 'correcao_solicitada', 'rejeitada'].includes(prev)) {
        fail(409, 'Esta página já foi enviada ou aprovada.');
      }
      if (!cfg.settings.requireApproval || (cfg.settings.autoApproveAdmins && isPlatformAdmin(state, account))) {
        p.status = 'aprovada';
        p.submittedAt = now;
        p.approvedAt = now;
        p.approvedBy = !cfg.settings.requireApproval ? 'Automática' : account.name;
        delete p.correctionNote;
        recordHistory(p, account, 'Página institucional publicada automaticamente', prev, 'aprovada', clean(body.note, 300, false, 'observação'));
        return { pageId: p.id, status: p.status };
      }
      p.status = 'aguardando_aprovacao';
      p.submittedAt = now;
      delete p.correctionNote;
      const note = clean(body.note, 300, false, 'observação');
      recordHistory(p, account, prev === 'correcao_solicitada' ? 'Reenviada após correção solicitada' : 'Enviada para análise', prev, 'aguardando_aprovacao', note);
      return { pageId: p.id, status: p.status };
    }

    case 'page_settings': {
      const p = findAny();
      if (!canEdit(state, p, account)) fail(403, 'Só quem administra a página pode alterar as configurações.');
      if (typeof body.allowComments === 'boolean') p.allowComments = body.allowComments;
      if (typeof body.allowVisitorPosts === 'boolean') p.allowVisitorPosts = body.allowVisitorPosts;
      if (typeof body.chatEnabled === 'boolean') p.chatEnabled = body.chatEnabled;
      if (['public', 'followers'].includes(body.visibility)) p.visibility = body.visibility;
      if (typeof body.shopEnabled === 'boolean') p.shopEnabled = body.shopEnabled && cfg.settings.allowShopDefault !== false;
      recordHistory(p, account, 'Configurações de participação/loja atualizadas', pageStatusOf(p), pageStatusOf(p));
      return { pageId: p.id };
    }

    case 'page_chat': {
      const p = findAny();
      if (!isPagePublic(p, now) && !canEdit(state, p, account)) fail(403, 'Esta página ainda não está disponível ao público.');
      if (p.chatEnabled === false) fail(403, 'O grupo de bate-papo desta página está desativado pelo responsável.');
      state.chatGroups ||= [];
      let g = pageChatGroup(state, p.id);
      const mine = keyOf(account.id);
      if (!g) {
        g = { id: randomUUID(), pageId: p.id, name: p.name, description: p.tagline || '', members: [], admins: [], invited: [], joinedAt: {} };
        state.chatGroups.push(g);
      }
      g.name = p.name;
      g.description = p.tagline || '';
      g.members ||= [];
      g.admins ||= [];
      g.joinedAt ||= {};
      if (!g.members.includes(mine)) {
        g.members.push(mine);
        if (g.joinedAt[mine] === undefined) g.joinedAt[mine] = 0;
      }
      const staffKeys = [keyOf(p.ownerId), ...Object.entries(p.roles || {}).filter(([, r]) => r === 'admin').map(([aid]) => keyOf(aid))];
      g.admins = staffKeys.filter(k => g.members.includes(k));
      return { chatKey: `group:${g.id}` };
    }

    case 'page_media': {
      const p = findAny();
      if (!canEdit(state, p, account)) fail(403, 'Só quem administra a página pode trocar a foto e a capa.');
      const field = body.kind === 'avatar' ? 'avatarId' : body.kind === 'cover' ? 'coverId' : fail(400, 'Escolha foto ou capa.');
      if (p[field]) removedIds.push(p[field]);
      if (upload) p[field] = upload.id; else delete p[field];
      return { removedIds, pageId: p.id };
    }

    case 'page_follow': {
      const p = findPublic();
      const i = (p.followers ||= []).findIndex(f => f.id === account.id);
      if (i >= 0) {
        if (p.ownerId === account.id) fail(400, 'Quem criou a página não pode deixar de segui-la.');
        p.followers.splice(i, 1);
      } else {
        p.followers.push({ id: account.id, at: now });
      }
      return {};
    }

    case 'page_role': {
      const p = findAny();
      if (!canEdit(state, p, account)) fail(403, 'Só quem administra a página pode mudar a equipe.');
      const username = clean(body.username, 40, true, 'o @ da pessoa').replace(/^@+/, '').toLowerCase();
      const target = (state.accounts || []).find(a => (a.username || '').toLowerCase() === username);
      if (!target) fail(404, 'Não encontramos essa pessoa.');
      if (target.id === p.ownerId) fail(400, 'Quem criou a página já é a dona ou o dono.');
      const role = body.role === 'admin' || body.role === 'mod' ? body.role : '';
      if ((role === 'admin' || p.roles?.[target.id] === 'admin') && pageRole(p, account) !== 'owner' && !isPlatformAdmin(state, account)) {
        fail(403, 'Só quem criou a página muda administradores.');
      }
      p.roles ||= {};
      if (role) {
        if (!p.roles[target.id] && Object.keys(p.roles).length >= MAX_STAFF) fail(400, `A equipe da página tem no máximo ${MAX_STAFF} pessoas.`);
        p.roles[target.id] = role;
        if (!(p.followers ||= []).some(f => f.id === target.id)) p.followers.push({ id: target.id, at: now });
      } else {
        delete p.roles[target.id];
      }
      return {};
    }

    case 'page_event_save': {
      const p = findAny();
      if (!canEvents(state, p, account)) fail(403, 'Só a equipe da página cria eventos.');
      savePageEventCompat(state, p, account, body, now);
      return {};
    }

    case 'page_event_delete': {
      const p = findAny();
      if (!canEvents(state, p, account)) fail(403, 'Só a equipe da página apaga eventos.');
      const rem = deletePageEventCompat(state, p, body.id);
      if (rem.length) removedIds.push(...rem);
      return { removedIds };
    }

    case 'page_event_rsvp': {
      const p = findPublic();
      rsvpPageEventCompat(state, p, account, body.id, now);
      return {};
    }

    case 'page_report': {
      const p = findPublic();
      if (p.ownerId === account.id) fail(400, 'Você não pode denunciar a própria página.');
      const reason = clean(body.reason, 120, true, 'o motivo da denúncia');
      const details = clean(body.details, 600, false, 'detalhes da ocorrência');
      state.pageReports ||= [];
      const recentDup = state.pageReports.find(r => r.pageId === p.id && r.reporterId === account.id && r.status === 'aberta' && now - r.createdAt < DAY);
      if (recentDup) fail(409, 'Você já enviou uma denúncia recente para esta página. Ela está em análise.');
      state.pageReports.push({
        id: randomUUID(),
        pageId: p.id,
        pageName: p.name,
        reporterId: account.id,
        reason,
        details,
        createdAt: now,
        status: 'aberta',
        history: [{ at: now, by: account.name, decision: 'denuncia_registrada', note: reason }]
      });
      if (state.pageReports.length > 500) state.pageReports = state.pageReports.slice(-500);
      return { reported: true };
    }

    case 'page_visit': {
      const p = pages.find(x => x.id === String(body.pageId || ''));
      if (!p || !isPagePublic(p, now)) return { silent: true };
      const dk = todayKey(now);
      p.views ||= {};
      p.views[dk] = Number(p.views[dk] || 0) + 1;
      // Mantém no máximo 90 dias de histórico diário por página.
      const keys = Object.keys(p.views).sort();
      if (keys.length > 90) for (const old of keys.slice(0, keys.length - 90)) delete p.views[old];
      return { silent: true };
    }

    case 'page_delete': {
      const p = findAny();
      if (p.ownerId !== account.id && !isPlatformAdmin(state, account)) fail(403, 'Só quem criou a página pode apagá-la.');
      if (p.shopEnabled || p.store) {
        const cleaned = cleanupStoreDataOfPage(state, p, account, { reason: 'Página apagada pelo proprietário', now });
        removedIds.push(...cleaned.removedIds);
      }
      if (p.avatarId) removedIds.push(p.avatarId);
      if (p.coverId) removedIds.push(p.coverId);
      if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.pageId !== p.id);
      removedIds.push(...deleteEventsOfPage(state, p.id));
      removedIds.push(...deleteJobsOfPage(state, p.id));
      deleteColetasOfPage(state, p.id);
      state.pages = pages.filter(x => x !== p);
      return { removedIds };
    }
  }
  return {};
}
