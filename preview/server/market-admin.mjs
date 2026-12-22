// Módulo Mercado v1.1 + Atualização 1.3 (Painel do Usuário, Proprietário de Loja, Gestor de Marketing e Administração Etnias):
// Dois controles independentes (status institucional da Página vs. autorização comercial da Loja),
// validação documental (incluindo Carteira Nacional do Artesão — número SICAB com UF + até 13 números),
// carrinho multi-loja, pedidos, divulgadores, comissões, campanhas/impulsionamento e auditoria.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, effectiveLevel, effectivePerms, hasPerm, requirePerm } from './rbac.mjs';
import { isPagePublic, pageStatusOf } from './opy-pages-admin.mjs';
import { canPostAsPage, pageAvatar, pageRole } from './pages.mjs';
import { createPayment } from './payments.mjs';
import {
  getPackagesMap,
  getProductPackage,
  upsertProductPackage,
  validateSelectedQuotesForOrder,
  createOrderShipments,
  attachPaymentToOrderShipments,
  getShipmentsByOrderIds,
  listAddressesForStoreIds,
  getSellerIntegrationSummary,
  getStoreShippingPreferences,
  buildAdminStoreLogisticsSummary,
  disconnectSellerIntegration
} from './shipping.mjs';
import {
  effectiveStockOf,
  isProductInStorefront,
  lowStockThresholdOf,
  recordStockMovement,
  deductItemsStock,
  restoreOrderStock,
  buildProductMetricsMap
} from './market-stock.mjs';
import { localDataDir } from './store.mjs';

const DAY = 864e5;
const UUID_RE = /^[a-f0-9-]{36}$/;

export const VALID_UFS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO',
  'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI',
  'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'
]);

export const RESPONSIBLE_TYPES = [
  { id: 'pessoa_fisica', label: 'Pessoa Física' },
  { id: 'pessoa_juridica', label: 'Pessoa Jurídica (MEI / Empresa)' },
  { id: 'associacao', label: 'Associação' },
  { id: 'cooperativa', label: 'Cooperativa' },
  { id: 'outro', label: 'Outra modalidade coletiva' }
];

export const DOC_TYPES = [
  { id: 'identificacao', label: 'Documento oficial de identificação (RG / CNH)' },
  { id: 'cpf', label: 'Cadastro de Pessoa Física (CPF)' },
  { id: 'cnpj', label: 'Comprovante CNPJ (quando aplicável)' },
  { id: 'carteira_artesao', label: 'Carteira Nacional do Artesão (SICAB)' },
  { id: 'representacao', label: 'Comprovante de vínculo ou representação' },
  { id: 'atividade_comercial', label: 'Documentação da atividade comercial' },
  { id: 'outro', label: 'Outro documento complementar' }
];

export const COMMERCIAL_STATUS_LABELS = {
  nao_solicitada: 'Não solicitada',
  aguardando_analise: 'Aguardando análise',
  em_analise: 'Em análise',
  com_pendencias: 'Com pendências',
  aprovada: 'Aprovada',
  recusada: 'Recusada',
  suspensa: 'Suspensa'
};

export const ORDER_STATUS_LABELS = {
  aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago (teste)',
  em_separacao: 'Em separação',
  enviado: 'Enviado / Retirada liberada',
  entregue: 'Entregue',
  cancelado: 'Cancelado'
};

export const DEFAULT_MARKET_CATEGORIES = [
  'Artesanato',
  'Arte e grafismo',
  'Alimentos',
  'Moda e acessórios',
  'Livros e música',
  'Serviços',
  'Outros'
];

export const marketStoreActions = [
  'market_store_apply',
  'market_store_doc_upload',
  'market_store_doc_remove',
  'market_store_pixels_save',
  'market_track_event',
  'market_cart_set',
  'market_cart_clear',
  'market_order_create',
  'market_order_status',
  'market_like_toggle',
  'market_interest_toggle',
  'market_store_follow_toggle',
  'market_affiliate_apply',
  'market_campaign_create',
  'market_product_stock',
  'market_product_duplicate',
  'market_store_delete'
];

export const marketUploadActions = ['market_store_doc_upload'];

export const marketAdminActions = [
  'market_admin_store_review',
  'market_admin_store_decide',
  'market_admin_store_delete',
  'market_admin_product_moderate',
  'market_admin_category_save',
  'market_admin_category_toggle',
  'market_admin_affiliate_set',
  'market_admin_commission_decide',
  'market_admin_campaign_decide',
  'market_admin_settings_save'
];

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

export function validateSicab(raw) {
  const val = String(raw || '').trim().toUpperCase();
  if (!val) return '';
  const m = val.match(/^([A-Z]{2})[-\s/]?(\d{1,13})$/);
  if (!m || !VALID_UFS.has(m[1])) {
    fail(400, 'Número SICAB inválido. Informe a sigla do estado (UF) seguida de até 13 dígitos (ex.: AM-1234567890123).');
  }
  return `${m[1]}-${m[2]}`;
}

export function maskDocNumber(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 11) return `***.${digits.slice(3, 6)}.***-${digits.slice(-2)}`;
  if (digits.length === 14) return `**.${digits.slice(2, 5)}.***/****-${digits.slice(-2)}`;
  return `***${digits.slice(-4)}`;
}

export function ensureMarketConfig(state) {
  state.marketConfig ||= {};
  if (!Array.isArray(state.marketConfig.categories) || !state.marketConfig.categories.length) {
    state.marketConfig.categories = DEFAULT_MARKET_CATEGORIES.map((name, idx) => ({
      id: `cat-${idx + 1}`,
      name,
      active: true,
      order: idx + 1
    }));
  }
  state.marketConfig.settings = {
    minCommissionPct: 2,
    maxCommissionPct: 50,
    attributionDays: 15,
    allowPersonalListings: true,
    requireProductModeration: false,
    testPaymentsEnabled: true,
    metaPixelId: '',
    metaPixelEnabled: false,
    guidelines: 'Confira identidade do responsável, coerência da atividade comercial e documentação enviada. A Carteira Nacional do Artesão (SICAB) é opcional e nunca bloqueia a participação comercial.',
    ...(state.marketConfig.settings || {})
  };
  return state.marketConfig;
}

export function activeMarketCategories(state) {
  return ensureMarketConfig(state).categories.filter(c => c.active !== false).map(c => c.name);
}

export function isStoreCommerciallyApproved(page) {
  return isPagePublic(page) && page?.store?.commercialStatus === 'aprovada';
}

export function storeStatusOf(page) {
  return page?.store?.commercialStatus || 'nao_solicitada';
}

// Exclusão segura de loja: bloqueia se houver pedidos ativos (pago/em_separacao/enviado),
// preserva histórico financeiro/logístico, remove produtos da loja, encerra campanhas e desconecta Melhor Envio.
export function cleanupStoreDataOfPage(state, pg, actor, { reason = '', now = Date.now(), env = process.env } = {}) {
  if (!pg) fail(404, 'Loja não encontrada.');
  const activeOrders = (state.marketOrders || []).filter(
    o => o.pageId === pg.id && ['pago', 'em_separacao', 'enviado'].includes(o.status)
  );
  if (activeOrders.length) {
    fail(409, `Esta loja possui ${activeOrders.length} pedido(s) em andamento (pago, em separação ou enviado). Conclua ou cancele esses pedidos antes de excluir a loja.`);
  }

  const removedIds = [];
  const toRemoveProds = (state.market || []).filter(m => m.pageId === pg.id);
  const removedProdIds = new Set(toRemoveProds.map(m => m.id));
  state.market = (state.market || []).filter(m => m.pageId !== pg.id);

  // Coleta apenas mídias não referenciadas por nenhum outro produto restante
  const stillUsed = new Set(
    state.market.flatMap(l => [
      ...(l.photos || []).map(p => p.id),
      ...(l.variations || []).flatMap(v => (v.photos || []).map(p => p.id)),
      l.video?.id,
      l.video?.coverId
    ].filter(Boolean))
  );
  const maybeRemove = id => { if (id && !stillUsed.has(id)) removedIds.push(id); };
  for (const prod of toRemoveProds) {
    for (const ph of (prod.photos || [])) maybeRemove(ph.id);
    for (const v of (prod.variations || [])) for (const ph of (v.photos || [])) maybeRemove(ph.id);
    maybeRemove(prod.video?.id);
    maybeRemove(prod.video?.coverId);
  }

  // Remove produtos excluídos dos carrinhos
  if (state.marketCarts && removedProdIds.size) {
    for (const uid of Object.keys(state.marketCarts)) {
      if (Array.isArray(state.marketCarts[uid])) {
        state.marketCarts[uid] = state.marketCarts[uid].filter(ci => !removedProdIds.has(ci.productId));
      }
    }
  }

  // Encerra campanhas da loja sem apagar histórico
  for (const cmp of (state.marketCampaigns || [])) {
    if (cmp.pageId === pg.id && !['encerrada', 'recusada'].includes(cmp.status)) {
      cmp.status = 'encerrada';
      cmp.updatedAt = now;
    }
  }

  // Remove documentos comerciais da loja
  for (const doc of (pg.store?.documents || [])) {
    if (doc.mediaId) removedIds.push(doc.mediaId);
  }

  // Desconecta integração individual do Melhor Envio desta loja (sem afetar outras lojas)
  try {
    const baseDir = localDataDir();
    if (baseDir) {
      disconnectSellerIntegration({ baseDir, state, actor, pageId: pg.id, env, now });
    }
  } catch {}

  pg.shopEnabled = false;
  delete pg.store;
  pg.updatedAt = now;

  appendMarketAudit(state, actor, 'store_deleted', pg.name, reason || `Loja excluída (${toRemoveProds.length} produto(s) removido(s))`, now);
  return { removedIds, removedProducts: toRemoveProds.length };
}

function appendStoreHistory(store, actor, action, status, note = '', now = Date.now()) {
  store.history ||= [];
  store.history.push({
    id: randomUUID(),
    at: now,
    byKey: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    status,
    note: String(note || '').slice(0, 400)
  });
  if (store.history.length > 100) store.history = store.history.slice(-100);
}

function appendMarketAudit(state, actor, action, target, detail = '', now = Date.now()) {
  state.marketAudit ||= [];
  state.marketAudit.push({
    id: randomUUID(),
    at: now,
    byKey: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    target: String(target || '').slice(0, 120),
    detail: String(detail || '').slice(0, 400)
  });
  if (state.marketAudit.length > 1500) state.marketAudit = state.marketAudit.slice(-1500);
}

function pushMarketNotice(state, userId, title, body, href = '/mercado/', now = Date.now()) {
  if (!userId) return;
  state.marketNotices ||= [];
  state.marketNotices.push({ id: randomUUID(), userId, title, body, href, createdAt: now });
  if (state.marketNotices.length > 500) state.marketNotices = state.marketNotices.slice(-500);
}

export function marketMaracaItems(state, me) {
  return (state.marketNotices || [])
    .filter(n => n.userId === me.id)
    .map(n => ({
      id: `mkt:${n.id}`,
      kind: 'market',
      text: `${n.title} — ${n.body}`,
      avatar: '',
      href: n.href || '/mercado/',
      createdAt: n.createdAt
    }));
}

export async function marketPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar documentos.');
  const upload = mediaInput(body.media);
  const okType = upload && (upload.kind === 'image' || (upload.kind === 'file' && /\.pdf$/i.test(upload.name || '')));
  if (!okType) fail(400, 'Envie o documento em imagem (PNG, JPG ou WebP) ou PDF de até 2 MB.');
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

export function marketDocMedia(state, viewer, id, env = process.env, now = Date.now()) {
  if (!viewer || !UUID_RE.test(String(id || ''))) return null;
  for (const pg of state.pages || []) {
    const docs = pg.store?.documents || [];
    const doc = docs.find(d => d.mediaId === id);
    if (!doc) continue;
    const isOwner = ['owner', 'admin'].includes(pageRole(pg, viewer));
    const isStaff = hasPerm(state, viewer, 'market_stores_analyze', env) || hasPerm(state, viewer, 'market_stores_approve', env);
    if (!isOwner && !isStaff) fail(403, 'Acesso restrito a documentos desta loja.');
    if (isStaff && !isOwner) {
      appendMarketAudit(state, viewer, 'doc_viewed', `${pg.name} · ${doc.label || doc.docType}`, `Visualizou arquivo ${doc.name}`, now);
    }
    return { kind: doc.kind || 'file', name: doc.name || 'documento', privateNoStore: true };
  }
  return null;
}

function pageStoreSummary(state, page, viewer, fullAccess = false) {
  const st = page.store || {};
  const commercialStatus = storeStatusOf(page);
  const docs = Array.isArray(st.documents) ? st.documents : [];
  const resp = st.responsible || {};
  return {
    pageId: page.id,
    pageName: page.name,
    pageAvatar: pageAvatar(page),
    pageStatus: pageStatusOf(page),
    pageStatusLabel: pageStatusOf(page),
    pagePublic: isPagePublic(page),
    shopEnabled: !!page.shopEnabled,
    commercialStatus,
    commercialLabel: COMMERCIAL_STATUS_LABELS[commercialStatus] || commercialStatus,
    approved: isStoreCommerciallyApproved(page),
    submittedAt: st.submittedAt || 0,
    decidedAt: st.decidedAt || 0,
    decidedBy: st.decidedByName || '',
    decisionReason: st.decisionReason || '',
    pendingMessage: st.pendingMessage || '',
    pendingDocs: Array.isArray(st.pendingDocs) ? st.pendingDocs : [],
    pageReview: st.pageReview || { checked: false, notes: '' },
    responsible: {
      type: resp.type || 'pessoa_fisica',
      fullName: resp.fullName || '',
      email: resp.email || '',
      phone: resp.phone || '',
      city: resp.city || page.city || '',
      uf: resp.uf || '',
      cpf: fullAccess ? (resp.cpf || '') : maskDocNumber(resp.cpf),
      cnpj: fullAccess ? (resp.cnpj || '') : maskDocNumber(resp.cnpj),
      sicabNumber: resp.sicabNumber || '',
      category: resp.category || page.category || '',
      activityDescription: resp.activityDescription || ''
    },
    documents: docs.map(d => ({
      id: d.id,
      docType: d.docType,
      label: d.label || DOC_TYPES.find(t => t.id === d.docType)?.label || d.docType,
      name: d.name,
      kind: d.kind || 'file',
      uploadedAt: d.uploadedAt,
      status: d.status || 'enviado',
      notes: d.notes || '',
      ...(fullAccess ? { url: `/api/media?id=${d.mediaId}` } : {})
    })),
    history: fullAccess ? (st.history || []).slice().reverse() : [],
    tracking: st.tracking ? {
      enabled: st.tracking.enabled !== false,
      metaPixelId: st.tracking.metaPixelId || '',
      ga4MeasurementId: st.tracking.ga4MeasurementId || '',
      gtmId: st.tracking.gtmId || '',
      tiktokPixelId: st.tracking.tiktokPixelId || ''
    } : { enabled: false, metaPixelId: '', ga4MeasurementId: '', gtmId: '', tiktokPixelId: '' },
    analytics: fullAccess ? {
      pageViews: Number(st.analytics?.pageViews || 0),
      productViews: Number(st.analytics?.productViews || 0),
      checkouts: Number(st.analytics?.checkouts || 0),
      purchases: Number(st.analytics?.purchases || 0),
      revenueCents: Number(st.analytics?.revenueCents || 0),
      recentEvents: Array.isArray(st.analytics?.recentEvents) ? st.analytics.recentEvents.slice(-30).reverse() : []
    } : null,
    productsCount: (state.market || []).filter(m => m.pageId === page.id).length
  };
}

const cartItemKey = (productId, variationId = '') => `${String(productId || '')}::${String(variationId || '')}`;

function formatCep(digits) {
  return digits.length === 8 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

function formatCpf(digits) {
  return digits.length === 11 ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}` : digits;
}

function validateBuyerInfo(raw, account) {
  const b = raw && typeof raw === 'object' ? raw : {};
  const fullName = clean(b.fullName || account.name || '', 120, true, 'nome completo do comprador');
  const cpfDigits = String(b.cpf || '').replace(/\D/g, '');
  if (cpfDigits && cpfDigits.length !== 11) fail(400, 'Informe os 11 dígitos do CPF ou deixe em branco quando não for exigido.');
  const cepDigits = String(b.cep || '').replace(/\D/g, '');
  if (!cepDigits || cepDigits.length !== 8) fail(400, 'Informe um CEP válido com 8 dígitos.');
  const street = clean(b.street || '', 140, true, 'endereço (rua / avenida)');
  const number = clean(b.number || '', 24, true, 'número do endereço');
  const complement = clean(b.complement || '', 80, false, 'complemento');
  const neighborhood = clean(b.neighborhood || '', 80, false, 'bairro');
  const city = clean(b.city || '', 80, true, 'cidade de entrega');
  const uf = clean(String(b.uf || ''), 2, true, 'estado (UF)').toUpperCase();
  if (!VALID_UFS.has(uf)) fail(400, 'Selecione uma sigla de estado (UF) válida.');
  const phone = clean(b.phone || '', 30, true, 'telefone / WhatsApp');
  if (phone.replace(/\D/g, '').length < 8) fail(400, 'Informe um telefone válido com DDD.');
  const email = clean(b.email || '', 120, true, 'e-mail do comprador').toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'Informe um e-mail válido.');
  return {
    fullName,
    cpf: cpfDigits ? formatCpf(cpfDigits) : '',
    cep: formatCep(cepDigits),
    street,
    number,
    complement,
    neighborhood,
    city,
    uf,
    phone,
    email
  };
}

function recordStoreAnalytics(pg, eventName, detail = '', valueCents = 0, now = Date.now()) {
  if (!pg || !pg.shopEnabled) return;
  pg.store ||= { commercialStatus: 'nao_solicitada', documents: [], history: [] };
  pg.store.analytics ||= { pageViews: 0, productViews: 0, checkouts: 0, purchases: 0, revenueCents: 0, recentEvents: [] };
  const an = pg.store.analytics;
  if (eventName === 'PageView') an.pageViews = (an.pageViews || 0) + 1;
  else if (eventName === 'ProductView') an.productViews = (an.productViews || 0) + 1;
  else if (eventName === 'Checkout') an.checkouts = (an.checkouts || 0) + 1;
  else if (eventName === 'Purchase') {
    an.purchases = (an.purchases || 0) + 1;
    an.revenueCents = (an.revenueCents || 0) + Math.max(0, Number(valueCents || 0));
  }
  an.recentEvents ||= [];
  an.recentEvents.push({
    id: randomUUID(),
    event: eventName,
    detail: String(detail || '').slice(0, 120),
    valueCents: Math.max(0, Number(valueCents || 0)),
    at: now
  });
  if (an.recentEvents.length > 50) an.recentEvents = an.recentEvents.slice(-50);
}

function moneyLabel(cents) {
  const brl = (Number(cents || 0) / 100).toFixed(2).replace('.', ',');
  return `R$ ${brl}`;
}

function parsePriceCents(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.round(raw);
  const str = String(raw || '').replace(/[^\d.,]/g, '');
  if (!str) return 0;
  const norm = str.includes(',') ? str.replace(/\./g, '').replace(',', '.') : str;
  const num = Number(norm);
  return Number.isFinite(num) && num > 0 ? Math.round(num * 100) : 0;
}

function getOrCreateAffiliate(state, account, now = Date.now()) {
  state.marketAffiliates ||= [];
  let af = state.marketAffiliates.find(x => x.userId === account.id);
  if (!af) {
    const base = String(account.username || account.name || 'etn').replace(/[^a-z0-9]/gi, '').toUpperCase().slice(0, 6) || 'ETN';
    af = {
      id: randomUUID(),
      userId: account.id,
      code: `${base}${String(Math.floor(1000 + Math.random() * 8999))}`,
      status: 'pendente', // pendente | ativo | suspenso
      note: '',
      bio: '',
      createdAt: now,
      updatedAt: now
    };
    state.marketAffiliates.push(af);
  }
  return af;
}

export function marketStoreAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre para usar o Mercado.');
  ensureMarketConfig(state);
  const myId = account.id;
  const myKey = `id:${myId}`;

  const getManagedStorePage = pageId => {
    const pg = (state.pages || []).find(p => p.id === String(pageId || ''));
    if (!pg) fail(404, 'Página de loja não encontrada.');
    if (!pg.shopEnabled) fail(400, 'Ative o modo Loja nas configurações da Página primeiro.');
    if (!['owner', 'admin'].includes(pageRole(pg, account))) fail(403, 'Somente o proprietário ou administrador da Página pode gerenciar esta loja.');
    pg.store ||= { commercialStatus: 'nao_solicitada', documents: [], history: [] };
    return pg;
  };

  switch (body.action) {
    case 'market_store_apply': {
      const pg = getManagedStorePage(body.pageId);
      if (!isPagePublic(pg)) fail(403, 'A Página precisa ser aprovada pela administração antes de solicitar ativação comercial no Mercado.');
      const st = pg.store;
      if (st.commercialStatus === 'suspensa') fail(403, 'Esta loja está com autorização comercial suspensa pela administração.');
      const respType = RESPONSIBLE_TYPES.some(t => t.id === body.responsibleType) ? body.responsibleType : 'pessoa_fisica';
      const cpfRaw = String(body.cpf || '').replace(/\D/g, '');
      if (cpfRaw && cpfRaw.length !== 11) fail(400, 'Informe os 11 dígitos do CPF ou deixe em branco.');
      const cnpjRaw = String(body.cnpj || '').replace(/\D/g, '');
      if (cnpjRaw && cnpjRaw.length !== 14) fail(400, 'Informe os 14 dígitos do CNPJ ou deixe em branco.');
      const sicab = validateSicab(body.sicabNumber);
      const uf = clean(String(body.uf || ''), 2, false, 'UF').toUpperCase();
      if (uf && !VALID_UFS.has(uf)) fail(400, 'Sigla do estado (UF) inválida.');

      st.responsible = {
        type: respType,
        fullName: clean(body.fullName || account.name, 100, true, 'nome completo do responsável'),
        email: clean(body.email || account.googleKey || pg.email || '', 100, false, 'e-mail'),
        phone: clean(body.phone || account.phone || pg.whatsapp || pg.phone || '', 30, false, 'telefone/WhatsApp'),
        city: clean(body.city || pg.city || account.location?.city || '', 80, true, 'cidade'),
        uf,
        cpf: cpfRaw,
        cnpj: cnpjRaw,
        sicabNumber: sicab,
        category: clean(body.category || pg.category || 'Artesanato', 60, true, 'categoria comercial'),
        activityDescription: clean(body.activityDescription || pg.about || '', 800, true, 'descrição da atividade comercial')
      };
      st.commercialStatus = 'aguardando_analise';
      st.submittedAt = now;
      st.pendingMessage = '';
      appendStoreHistory(st, account, 'Solicitação comercial enviada', 'aguardando_analise', sicab ? `SICAB ${sicab}` : '', now);
      return { store: pageStoreSummary(state, pg, account, true) };
    }

    case 'market_store_doc_upload': {
      const pg = getManagedStorePage(body.pageId);
      if (!upload) fail(400, 'Selecione um documento para enviar.');
      const docType = DOC_TYPES.some(d => d.id === body.docType) ? body.docType : 'outro';
      const st = pg.store;
      st.documents ||= [];
      if (st.documents.length >= 15) fail(409, 'Limite de 15 documentos por loja atingido.');
      st.documents.push({
        id: randomUUID(),
        docType,
        label: DOC_TYPES.find(d => d.id === docType)?.label || docType,
        mediaId: upload.id,
        kind: upload.kind,
        name: clean(body.docName || upload.name || 'documento', 120),
        status: 'enviado',
        notes: '',
        uploadedAt: now,
        uploadedBy: account.id
      });
      appendStoreHistory(st, account, 'Documento enviado', st.commercialStatus, `${docType}: ${upload.name}`, now);
      return { store: pageStoreSummary(state, pg, account, true) };
    }

    case 'market_store_doc_remove': {
      const pg = getManagedStorePage(body.pageId);
      const docs = pg.store.documents || [];
      const doc = docs.find(d => d.id === body.docId);
      if (!doc) fail(404, 'Documento não encontrado.');
      if (doc.status === 'conferido') fail(409, 'Documentos já conferidos não podem ser removidos.');
      pg.store.documents = docs.filter(d => d.id !== doc.id);
      appendStoreHistory(pg.store, account, 'Documento removido', pg.store.commercialStatus, doc.name, now);
      return { removedIds: [doc.mediaId], store: pageStoreSummary(state, pg, account, true) };
    }

    case 'market_store_pixels_save': {
      const pg = getManagedStorePage(body.pageId);
      const metaPixelId = String(body.metaPixelId || '').trim();
      const ga4MeasurementId = String(body.ga4MeasurementId || '').trim().toUpperCase();
      const gtmId = String(body.gtmId || '').trim().toUpperCase();
      const tiktokPixelId = String(body.tiktokPixelId || '').trim().toUpperCase();
      if (metaPixelId && !/^\d{10,20}$/.test(metaPixelId)) fail(400, 'Meta Pixel ID inválido. Informe apenas os 10 a 20 dígitos do pixel.');
      if (ga4MeasurementId && !/^G-[A-Z0-9]{6,16}$/.test(ga4MeasurementId)) fail(400, 'ID do Google Analytics 4 inválido (ex.: G-XXXXXXXXXX).');
      if (gtmId && !/^GTM-[A-Z0-9]{5,12}$/.test(gtmId)) fail(400, 'ID do Google Tag Manager inválido (ex.: GTM-XXXXXXX).');
      if (tiktokPixelId && !/^[A-Z0-9]{8,30}$/.test(tiktokPixelId)) fail(400, 'TikTok Pixel ID inválido (use letras e números sem espaços).');
      const enabled = body.enabled !== false && !!(metaPixelId || ga4MeasurementId || gtmId || tiktokPixelId);
      pg.store.tracking = { enabled, metaPixelId, ga4MeasurementId, gtmId, tiktokPixelId, updatedAt: now };
      appendStoreHistory(pg.store, account, 'Pixels e rastreamento atualizados', pg.store.commercialStatus, enabled ? 'Ativo' : 'Desativado', now);
      return { store: pageStoreSummary(state, pg, account, true) };
    }

    case 'market_track_event': {
      const eventName = String(body.event || '');
      if (!['PageView', 'ProductView', 'Checkout', 'Purchase'].includes(eventName)) return { silent: true };
      const pid = String(body.pageId || '');
      const prodId = String(body.productId || '');
      let pg = pid ? (state.pages || []).find(p => p.id === pid && p.shopEnabled) : null;
      let detail = clean(body.detail || '', 120, false);
      const pr = prodId ? (state.market || []).find(m => m.id === prodId) : null;
      if (pr) {
        if (!pg && pr.pageId) pg = (state.pages || []).find(p => p.id === pr.pageId && p.shopEnabled);
        if (!detail && pr.title) detail = pr.title;
        if (eventName === 'ProductView' && pr.sellerId !== myId) {
          pr.views = Math.max(0, Number(pr.views || 0)) + 1;
        }
      }
      if (pg) recordStoreAnalytics(pg, eventName, detail, Number(body.valueCents || 0), now);
      return { silent: true };
    }

    case 'market_like_toggle':
    case 'market_interest_toggle': {
      const pid = String(body.productId || '');
      const prod = (state.market || []).find(m => m.id === pid && !m.suspended);
      if (!prod) fail(404, 'Produto não encontrado.');
      const field = body.action === 'market_like_toggle' ? 'marketLikes' : 'marketInterests';
      state[field] ||= {};
      const list = Array.isArray(state[field][myId]) ? state[field][myId] : [];
      const exists = list.includes(pid);
      state[field][myId] = exists ? list.filter(x => x !== pid) : [...list, pid].slice(-200);
      return { active: !exists, count: state[field][myId].length };
    }

    case 'market_store_follow_toggle': {
      const pg = (state.pages || []).find(p => p.id === String(body.pageId || '') && p.shopEnabled);
      if (!pg) fail(404, 'Loja não encontrada.');
      pg.followers ||= [];
      const idx = pg.followers.findIndex(f => f.id === myId);
      if (idx >= 0) pg.followers.splice(idx, 1);
      else pg.followers.push({ id: myId, at: now });
      return { following: idx < 0, followers: pg.followers.length };
    }

    case 'market_cart_set': {
      const pid = String(body.productId || '');
      const variationId = String(body.variationId || '').trim();
      const prod = (state.market || []).find(m => m.id === pid && !m.suspended);
      if (!prod) fail(404, 'Produto indisponível.');
      if (prod.available === false) fail(409, 'Este produto está temporariamente pausado pela loja.');
      if (prod.pageId) {
        const pg = (state.pages || []).find(p => p.id === prod.pageId);
        if (!pg || !isStoreCommerciallyApproved(pg)) fail(403, 'Esta loja não está autorizada comercialmente.');
      }
      const variations = Array.isArray(prod.variations) ? prod.variations : [];
      let chosenVar = null;
      if (variations.length) {
        chosenVar = variationId ? variations.find(v => v.id === variationId) : variations.find(v => (v.stock || 0) > 0) || variations[0];
        if (!chosenVar) fail(400, 'Selecione uma variação válida do produto.');
      }
      const effVarId = chosenVar ? chosenVar.id : '';
      const qty = Math.max(0, Math.min(99, Math.trunc(Number(body.qty ?? 1))));
      state.marketCarts ||= {};
      state.marketCarts[myId] ||= [];
      const cart = state.marketCarts[myId];
      const existing = cart.find(c => c.productId === pid && String(c.variationId || '') === effVarId);
      const refCode = clean(String(body.refCode || existing?.refCode || ''), 32, false);
      if (qty === 0) {
        state.marketCarts[myId] = cart.filter(c => !(c.productId === pid && String(c.variationId || '') === effVarId));
      } else {
        const stock = chosenVar ? Math.max(0, Number(chosenVar.stock || 0)) : (Number.isInteger(prod.stock) ? prod.stock : 10);
        if (qty > stock) fail(409, `Estoque disponível: ${stock} unidade(s).`);
        if (existing) { existing.qty = qty; if (refCode) existing.refCode = refCode; }
        else cart.push({ productId: pid, ...(effVarId ? { variationId: effVarId } : {}), qty, ...(refCode ? { refCode } : {}), addedAt: now });
      }
      return { cart: state.marketCarts[myId] };
    }

    case 'market_cart_clear': {
      if (state.marketCarts) state.marketCarts[myId] = [];
      return { cart: [] };
    }

    case 'market_order_create': {
      const cart = state.marketCarts?.[myId] || [];
      const isDirect = !!(body.directItem && typeof body.directItem === 'object' && body.directItem.productId);
      const selectedKeySet = Array.isArray(body.selectedKeys) && body.selectedKeys.length
        ? new Set(body.selectedKeys.map(k => String(k)))
        : null;

      let itemsToBuy = [];
      if (isDirect) {
        const dQty = Math.max(1, Math.min(99, Math.trunc(Number(body.directItem.qty ?? 1))));
        itemsToBuy = [{
          productId: String(body.directItem.productId),
          variationId: String(body.directItem.variationId || '').trim(),
          qty: dQty,
          refCode: clean(String(body.directItem.refCode || body.refCode || ''), 32, false)
        }];
      } else {
        if (!cart.length) fail(400, 'Seu carrinho está vazio.');
        itemsToBuy = selectedKeySet
          ? cart.filter(ci => selectedKeySet.has(cartItemKey(ci.productId, ci.variationId)) || selectedKeySet.has(ci.productId))
          : cart.slice();
        if (!itemsToBuy.length) fail(400, 'Selecione pelo menos um produto para finalizar a compra.');
      }

      // Cadastro completo do comprador (§8) — obrigatório para identificação, entrega e nota fiscal.
      const buyerInfo = validateBuyerInfo(body.buyerInfo, account);
      account.marketBuyerProfile = { ...buyerInfo, updatedAt: now };

      const deliveryNotes = clean(body.notes || '', 300, false, 'observação de entrega');
      const paymentMethod = ['teste_pix', 'teste_cartao', 'combinar_loja'].includes(body.paymentMethod) ? body.paymentMethod : 'teste_pix';
      const byStore = new Map();
      const affByCode = new Map((state.marketAffiliates || []).filter(a => a.status === 'ativo').map(a => [a.code.toUpperCase(), a]));

      for (const item of itemsToBuy) {
        const prod = (state.market || []).find(m => m.id === item.productId && !m.suspended);
        if (!prod) fail(409, 'Um dos produtos selecionados não está mais disponível.');
        if (prod.available === false) fail(409, `O produto "${prod.title}" está temporariamente pausado pela loja.`);
        if (prod.sellerId === myId) fail(400, 'Você não pode comprar o próprio produto.');
        if (prod.pageId) {
          const pg = (state.pages || []).find(p => p.id === prod.pageId);
          if (!pg || !isStoreCommerciallyApproved(pg)) fail(403, `A loja "${pg?.name || ''}" não está autorizada a vender no momento.`);
        }
        const variations = Array.isArray(prod.variations) ? prod.variations : [];
        let chosenVar = null;
        if (variations.length) {
          chosenVar = item.variationId ? variations.find(v => v.id === item.variationId) : variations.find(v => (v.stock || 0) > 0) || variations[0];
          if (!chosenVar) fail(400, `Selecione uma variação válida para "${prod.title}".`);
        }
        const stock = chosenVar ? Math.max(0, Number(chosenVar.stock || 0)) : (Number.isInteger(prod.stock) ? prod.stock : 10);
        if (item.qty > stock) fail(409, `Estoque insuficiente para "${prod.title}"${chosenVar ? ` (${chosenVar.label})` : ''} (${stock} disponível).`);
        const varPrice = chosenVar && Number(chosenVar.priceCents) > 0 ? Number(chosenVar.priceCents) : 0;
        const baseCents = varPrice || Number(prod.priceCents) || parsePriceCents(prod.price);
        const promoCents = varPrice ? 0 : Number(prod.promoPriceCents || 0);
        const unitCents = promoCents > 0 && (!baseCents || promoCents < baseCents) ? promoCents : baseCents;
        if (!unitCents) fail(400, `O produto "${prod.title}" possui preço "a combinar" e deve ser negociado pelo chat com a loja.`);

        const storeKey = prod.pageId || `seller:${prod.sellerId}`;
        if (!byStore.has(storeKey)) byStore.set(storeKey, { pageId: prod.pageId || '', sellerId: prod.sellerId, items: [] });

        // Atribuição de divulgador com bloqueio estrito de autoindicação.
        const code = String(item.refCode || body.refCode || '').trim().toUpperCase();
        const aff = code ? affByCode.get(code) : null;
        const validAff = aff && aff.userId !== myId && aff.userId !== prod.sellerId ? aff : null;
        const pct = validAff && prod.commissionStatus === 'aprovada' ? Number(prod.commissionPct || 0) : 0;
        const lineCents = unitCents * item.qty;
        const commissionCents = pct > 0 ? Math.round(lineCents * pct / 100) : 0;

        byStore.get(storeKey).items.push({
          productId: prod.id,
          variationId: chosenVar?.id || '',
          variationLabel: chosenVar?.label || '',
          title: prod.title,
          qty: item.qty,
          unitCents,
          lineCents,
          affiliateId: validAff?.id || '',
          affiliateUserId: validAff?.userId || '',
          affiliateCode: validAff?.code || '',
          commissionPct: pct,
          commissionCents,
          commissionStatus: commissionCents > 0 ? 'pendente' : ''
        });
      }

      // Efetiva baixa de estoque (por variação quando aplicável) e grava pedidos agrupados por loja/origem.
      // Regra §17.3 e §17.7 (Pagamentos) + §6 e §7 (Etnias Entregas):
      // - Separa fretes por vendedor e origem logística;
      // - Discrimina valor dos produtos, frete e comissões no Etnias Pagamentos;
      // - Nunca confirma pagamento sozinho nem compra etiqueta antes da confirmação do pagamento.
      const baseDir = localDataDir();
      const pkgMap = getPackagesMap(baseDir);
      const rawShipSel = body.shippingSelections && typeof body.shippingSelections === 'object' ? body.shippingSelections : {};
      const selEntries = Array.isArray(rawShipSel)
        ? rawShipSel.map(x => [String(x?.groupKey || ''), String(x?.quoteId || '')]).filter(([, q]) => q)
        : Object.entries(rawShipSel).map(([k, v]) => [String(k), String(v || '')]).filter(([, q]) => q);

      state.marketOrders ||= [];
      const createdOrders = [];
      const createdPayments = [];
      const createdShipments = [];
      for (const group of byStore.values()) {
        const orderId = randomUUID();
        deductItemsStock(state, {
          items: group.items,
          orderId,
          buyerName: buyerInfo.fullName || account.name,
          pageId: group.pageId,
          sellerId: group.sellerId,
          now
        });
        const productSubtotalCents = group.items.reduce((s, l) => s + l.lineCents, 0);
        const pg = group.pageId ? (state.pages || []).find(p => p.id === group.pageId) : null;

        // Identifica e valida cotações selecionadas para esta loja específica (sellerId + pageId, evitando cruzar 2 lojas do mesmo dono!)
        const groupPrefix = `${group.sellerId}::${group.pageId || ''}::`;
        const matchedQuoteIds = selEntries
          .filter(([k]) => !k || k.startsWith(groupPrefix))
          .map(([, qid]) => qid);
        const validQuotes = matchedQuoteIds.length
          ? validateSelectedQuotesForOrder({ baseDir, sellerId: group.sellerId, pageId: group.pageId, destinationCep: buyerInfo.cep, selectedQuotes: matchedQuoteIds, now })
          : [];
        const freightCents = validQuotes.reduce((s, q) => s + Number(q.price_cents || 0), 0);
        const totalCents = productSubtotalCents + freightCents;

        let centralPay = null;
        if (paymentMethod !== 'combinar_loja' && totalCents > 0) {
          try {
            const payRes = createPayment({
              baseDir,
              state,
              userId: myId,
              beneficiaryId: group.sellerId,
              module: 'mercado',
              referenceId: orderId,
              amountCents: totalCents,
              freightCents,
              paymentMethod: 'pix',
              description: `Mercado · ${pg?.name || 'Loja'} · ${group.items.map(i => `${i.qty}x ${i.title}`).join(', ').slice(0, 120)}${freightCents > 0 ? ` (+ Frete ${moneyLabel(freightCents)})` : ''}`,
              metadata: {
                orderId,
                pageId: group.pageId,
                storeName: pg?.name || 'Vendedor da comunidade',
                productSubtotalCents,
                freightCents
              },
              now
            });
            centralPay = payRes.payment;
            createdPayments.push(centralPay);
          } catch {}
        }

        // Cria envios logísticos separados por origem (shipping_orders + shipping_transactions)
        let orderShipments = [];
        if (validQuotes.length) {
          const shipmentsPayload = validQuotes.map(q => {
            const originItems = group.items.filter(it => {
              const pk = pkgMap.get(it.productId);
              return !pk?.originAddressId || pk.originAddressId === q.origin_address_id;
            });
            const usedItems = originItems.length ? originItems : group.items;
            return {
              quoteRow: q,
              groupKey: `${group.sellerId}::${group.pageId || ''}::${q.origin_address_id}`,
              items: usedItems.map(it => {
                const pk = pkgMap.get(it.productId);
                return {
                  ...it,
                  weight: pk?.weight || 0,
                  height: pk?.height || 0,
                  width: pk?.width || 0,
                  length: pk?.length || 0
                };
              }),
              packages: []
            };
          });
          orderShipments = createOrderShipments({
            baseDir,
            orderId,
            buyerId: myId,
            sellerId: group.sellerId,
            pageId: group.pageId,
            paymentId: centralPay?.id || '',
            buyerInfo,
            shipments: shipmentsPayload,
            now
          });
          if (centralPay?.id) attachPaymentToOrderShipments({ baseDir, orderId, paymentId: centralPay.id, now });
          createdShipments.push(...orderShipments);
        }

        const order = {
          id: orderId,
          buyerId: myId,
          buyerName: buyerInfo.fullName || account.name,
          buyerInfo,
          pageId: group.pageId,
          storeName: pg?.name || 'Vendedor da comunidade',
          sellerId: group.sellerId,
          items: group.items,
          productSubtotalCents,
          productSubtotalFormatted: moneyLabel(productSubtotalCents),
          freightCents,
          freightFormatted: moneyLabel(freightCents),
          totalCents,
          totalFormatted: moneyLabel(totalCents),
          paymentMethod,
          paymentId: centralPay?.id || '',
          transactionCode: centralPay?.transactionCode || '',
          commissionCents: centralPay?.commissionAmount || 0,
          sellerNetCents: centralPay?.netAmount || productSubtotalCents,
          shippingOrderIds: orderShipments.map(s => s.id),
          status: 'aguardando_pagamento',
          notes: deliveryNotes,
          trackingCode: '',
          createdAt: now,
          updatedAt: now
        };
        state.marketOrders.push(order);
        createdOrders.push({ ...order, shipments: orderShipments });
        if (pg) recordStoreAnalytics(pg, 'Purchase', `Pedido #${order.id.slice(0, 8)}`, totalCents, now);
        pushMarketNotice(
          state,
          group.sellerId,
          'Novo pedido no Mercado (aguardando pagamento)',
          `${order.buyerName} fez um pedido de ${group.items.map(i => `${i.qty}x ${i.title}${i.variationLabel ? ` (${i.variationLabel})` : ''}`).join(', ')} (${order.totalFormatted}${freightCents > 0 ? `, sendo ${order.freightFormatted} de frete` : ''}). A liberação ocorre após confirmação no Etnias Pagamentos.`,
          `/mercado/?tab=vendas&pedido=${encodeURIComponent(order.id)}`,
          now
        );
      }
      // Preserva itens não selecionados no carrinho (e mantém o carrinho intacto em compra individual direta!) (§9).
      if (!isDirect) {
        if (selectedKeySet) {
          const boughtKeys = new Set(itemsToBuy.map(ci => cartItemKey(ci.productId, ci.variationId)));
          state.marketCarts[myId] = cart.filter(ci => !boughtKeys.has(cartItemKey(ci.productId, ci.variationId)));
        } else {
          state.marketCarts[myId] = [];
        }
      }
      return { orders: createdOrders, payments: createdPayments, shipments: createdShipments, cart: state.marketCarts?.[myId] || [] };
    }

    case 'market_order_status': {
      const order = (state.marketOrders || []).find(o => o.id === String(body.orderId || ''));
      if (!order) fail(404, 'Pedido não encontrado.');
      const pg = order.pageId ? (state.pages || []).find(p => p.id === order.pageId) : null;
      const isStoreStaff = pg ? ['owner', 'admin'].includes(pageRole(pg, account)) : order.sellerId === myId;
      if (!isStoreStaff) fail(403, 'Somente a loja responsável pode atualizar o status do pedido.');
      if (!ORDER_STATUS_LABELS[body.status]) fail(400, 'Status de pedido inválido.');
      const prevStatus = order.status;
      order.status = body.status;
      order.trackingCode = clean(body.trackingCode || order.trackingCode || '', 80, false);
      order.updatedAt = now;
      if (body.status === 'cancelado' && prevStatus !== 'cancelado') {
        restoreOrderStock(state, order, 'Pedido cancelado pela loja', now);
      }
      pushMarketNotice(state, order.buyerId, 'Atualização do seu pedido', `Pedido em ${order.storeName}: ${ORDER_STATUS_LABELS[order.status]}.`, '/mercado/', now);
      return { order };
    }

    case 'market_product_stock': {
      const pid = String(body.productId || '');
      const prod = (state.market || []).find(m => m.id === pid);
      if (!prod) fail(404, 'Produto não encontrado.');
      const pg = prod.pageId ? (state.pages || []).find(p => p.id === prod.pageId) : null;
      const canEdit = prod.sellerId === myId || (pg && ['owner', 'admin'].includes(pageRole(pg, account)));
      if (!canEdit) fail(403, 'Somente a equipe da loja pode ajustar o estoque deste produto.');
      if (pg && !isStoreCommerciallyApproved(pg)) fail(403, 'Autorização comercial da loja pendente ou suspensa.');

      const prevStock = effectiveStockOf(prod);
      let variationLabel = '';
      const variationId = String(body.variationId || '').trim();
      const reason = clean(body.reason || '', 120, false);

      if (body.lowStockThreshold !== undefined) {
        prod.lowStockThreshold = Math.max(0, Math.min(999, Math.trunc(Number(body.lowStockThreshold) || 0)));
      }
      if (body.available !== undefined) {
        prod.available = !!body.available;
      }

      if (variationId && Array.isArray(prod.variations) && prod.variations.length) {
        const v = prod.variations.find(x => x.id === variationId);
        if (!v) fail(404, 'Variação do produto não encontrada.');
        variationLabel = v.label || [v.model, v.color, v.size].filter(Boolean).join(' · ') || 'Variação';
        const curV = Math.max(0, Number(v.stock || 0));
        if (body.delta !== undefined) {
          v.stock = Math.max(0, Math.min(99999, curV + Math.trunc(Number(body.delta) || 0)));
        } else if (body.stock !== undefined) {
          v.stock = Math.max(0, Math.min(99999, Math.trunc(Number(body.stock) || 0)));
        }
        prod.stock = prod.variations.reduce((s, x) => s + Math.max(0, Number(x.stock) || 0), 0);
      } else if (!Array.isArray(prod.variations) || !prod.variations.length) {
        const cur = Number.isInteger(prod.stock) ? Math.max(0, prod.stock) : 10;
        if (body.delta !== undefined) {
          prod.stock = Math.max(0, Math.min(99999, cur + Math.trunc(Number(body.delta) || 0)));
        } else if (body.stock !== undefined) {
          prod.stock = Math.max(0, Math.min(99999, Math.trunc(Number(body.stock) || 0)));
        }
      } else if (body.stock !== undefined || body.delta !== undefined) {
        fail(400, 'Este produto possui variações. Ajuste o estoque selecionando a variação desejada.');
      }

      const nextStock = effectiveStockOf(prod);
      if (nextStock !== prevStock) {
        recordStockMovement(prod, {
          delta: nextStock - prevStock,
          after: nextStock,
          reason: reason || (nextStock > prevStock ? 'Reposição manual' : 'Ajuste manual de estoque'),
          variationId,
          variationLabel,
          byName: account.name || 'Lojista'
        }, now);
      } else if (body.available !== undefined) {
        recordStockMovement(prod, {
          delta: 0,
          after: nextStock,
          reason: prod.available ? 'Produto reativado na vitrine' : 'Produto pausado pela loja',
          byName: account.name || 'Lojista'
        }, now);
      }
      prod.updatedAt = now;

      return {
        product: {
          id: prod.id,
          stock: nextStock,
          available: prod.available !== false,
          inStorefront: isProductInStorefront(prod) && (!pg || isStoreCommerciallyApproved(pg)),
          lowStockThreshold: lowStockThresholdOf(prod),
          variations: Array.isArray(prod.variations) ? prod.variations.map(v => ({ id: v.id, label: v.label, stock: v.stock })) : [],
          stockHistory: Array.isArray(prod.stockHistory) ? prod.stockHistory.slice(-15).reverse() : []
        }
      };
    }

    case 'market_product_duplicate': {
      const pid = String(body.productId || '');
      const src = (state.market || []).find(m => m.id === pid);
      if (!src) fail(404, 'Produto não encontrado.');
      const pg = src.pageId ? (state.pages || []).find(p => p.id === src.pageId) : null;
      const canEdit = src.sellerId === myId || (pg && ['owner', 'admin'].includes(pageRole(pg, account)));
      if (!canEdit) fail(403, 'Somente a equipe da loja pode duplicar este produto.');
      if (pg && !isStoreCommerciallyApproved(pg)) fail(403, 'Autorização comercial da loja pendente ou suspensa.');
      if ((state.market || []).filter(x => x.sellerId === src.sellerId).length >= 30) {
        fail(409, 'Esta conta já atingiu o limite de 30 produtos.');
      }
      const copyTitle = `${src.title} (cópia)`.slice(0, 100);
      const copyVars = Array.isArray(src.variations)
        ? src.variations.map(v => ({
            ...v,
            id: randomUUID(),
            photos: (v.photos || []).map(ph => ({ ...ph }))
          }))
        : [];
      const copyStock = copyVars.length
        ? copyVars.reduce((s, v) => s + Math.max(0, Number(v.stock) || 0), 0)
        : effectiveStockOf(src);
      const clone = {
        id: randomUUID(),
        sellerId: src.sellerId,
        pageId: src.pageId || '',
        title: copyTitle,
        description: src.description,
        price: src.price,
        priceCents: Number(src.priceCents || 0),
        promoPriceCents: Number(src.promoPriceCents || 0),
        promoPrice: src.promoPrice || '',
        available: false, // Criado pausado para o lojista revisar antes de ir à vitrine
        extraInfo: src.extraInfo || '',
        mediaQuality: src.mediaQuality || 'original',
        stock: copyStock,
        lowStockThreshold: lowStockThresholdOf(src),
        commissionPct: Number(src.commissionPct || 0),
        commissionStatus: src.commissionPct > 0 ? 'pendente' : 'nenhuma',
        category: src.category,
        location: src.location || '',
        photos: (src.photos || []).map(ph => ({ ...ph })),
        variations: copyVars,
        video: src.video ? { ...src.video } : null,
        views: 0,
        stockHistory: [],
        reviews: {},
        createdAt: now,
        updatedAt: now
      };
      recordStockMovement(clone, {
        delta: copyStock,
        after: copyStock,
        reason: `Duplicado de "${src.title.slice(0, 50)}" (pausado para revisão)`,
        byName: account.name || 'Lojista'
      }, now);
      state.market ||= [];
      state.market.unshift(clone);
      try {
        const baseDir = localDataDir();
        const srcPkg = getProductPackage({ baseDir, productId: src.id });
        if (srcPkg) {
          upsertProductPackage({
            baseDir,
            productId: clone.id,
            sellerId: clone.sellerId,
            pageId: clone.pageId,
            pkg: {
              isPhysical: srcPkg.isPhysical,
              originAddressId: srcPkg.originAddressId,
              weight: srcPkg.weight,
              height: srcPkg.height,
              width: srcPkg.width,
              length: srcPkg.length,
              declaredValue: srcPkg.declaredValue
            },
            now
          });
        }
      } catch {}
      return { productId: clone.id, title: clone.title };
    }

    case 'market_affiliate_apply': {
      const af = getOrCreateAffiliate(state, account, now);
      af.bio = clean(body.bio || af.bio || '', 300, false, 'apresentação do divulgador');
      af.updatedAt = now;
      return { affiliate: af };
    }

    case 'market_campaign_create': {
      const pg = getManagedStorePage(body.pageId);
      // Regra obrigatória §7.1: nenhuma loja não aprovada ativa campanha comercial.
      if (!isStoreCommerciallyApproved(pg)) fail(403, 'Somente lojas com autorização comercial aprovada podem ativar campanhas.');
      const prod = (state.market || []).find(m => m.id === String(body.productId || '') && m.pageId === pg.id);
      if (!prod) fail(404, 'Produto da loja não encontrado.');
      const days = [3, 7, 14, 30].includes(Number(body.days)) ? Number(body.days) : 7;
      const budgetCents = Math.max(1000, Math.min(5000000, parsePriceCents(body.budget) || 5000));
      state.marketCampaigns ||= [];
      const cmp = {
        id: randomUUID(),
        kind: 'produto',
        pageId: pg.id,
        storeName: pg.name,
        productId: prod.id,
        productTitle: prod.title,
        ownerId: account.id,
        title: clean(body.title || `Impulsionar: ${prod.title}`, 100, true, 'título da campanha'),
        days,
        budgetCents,
        budgetFormatted: moneyLabel(budgetCents),
        status: 'aguardando_aprovacao', // aguardando_aprovacao | ativa | pausada | encerrada | recusada
        impressions: 0,
        clicks: 0,
        createdAt: now,
        updatedAt: now
      };
      state.marketCampaigns.push(cmp);
      appendStoreHistory(pg.store, account, 'Campanha criada', pg.store.commercialStatus, cmp.title, now);
      return { campaign: cmp };
    }

    case 'market_store_delete': {
      const pid = String(body.pageId || '');
      const pg = (state.pages || []).find(p => p.id === pid);
      if (!pg) fail(404, 'Loja não encontrada.');
      const isPlatformAdm = account.role === 'admin' || ['admin_master', 'admin'].includes(effectiveLevel(state, account));
      if (pg.ownerId !== account.id && !isPlatformAdm) {
        fail(403, 'Somente o proprietário da página ou um administrador pode excluir a loja.');
      }
      const deletePage = !!body.deletePage;
      const reason = clean(body.reason || (deletePage ? 'Loja e página excluídas pelo proprietário' : 'Loja excluída pelo proprietário'), 300, false);
      const res = cleanupStoreDataOfPage(state, pg, account, { reason, now });
      if (deletePage) {
        if (pg.avatarId) res.removedIds.push(pg.avatarId);
        if (pg.coverId) res.removedIds.push(pg.coverId);
        if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.pageId !== pg.id);
        state.pages = (state.pages || []).filter(x => x !== pg);
      }
      return { deleted: true, deletePage, removedProducts: res.removedProducts, removedIds: res.removedIds };
    }

    default:
      fail(400, 'Ação do Mercado desconhecida.');
  }
}

export function marketAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  ensureMarketConfig(state);
  const myKey = `id:${actor.id}`;
  const findPage = () => {
    const pg = (state.pages || []).find(p => p.id === String(body.pageId || ''));
    if (!pg) fail(404, 'Página de loja não encontrada.');
    pg.store ||= { commercialStatus: 'nao_solicitada', documents: [], history: [] };
    return pg;
  };

  switch (body.action) {
    case 'market_admin_store_review': {
      requirePerm(state, actor, 'market_stores_analyze', env, 'Você não tem permissão para analisar solicitações comerciais e documentos.');
      const pg = findPage();
      const st = pg.store;
      if (st.commercialStatus === 'aguardando_analise') st.commercialStatus = 'em_analise';
      if (body.pageReview && typeof body.pageReview === 'object') {
        st.pageReview = {
          checked: !!body.pageReview.checked,
          notes: clean(body.pageReview.notes || '', 500, false),
          byName: actor.name,
          at: now
        };
      }
      if (body.docId) {
        const doc = (st.documents || []).find(d => d.id === body.docId);
        if (!doc) fail(404, 'Documento não encontrado.');
        doc.status = ['enviado', 'conferido', 'pendente', 'rejeitado'].includes(body.docStatus) ? body.docStatus : 'conferido';
        doc.notes = clean(body.docNotes || '', 300, false);
        doc.reviewedBy = actor.name;
        doc.reviewedAt = now;
        appendStoreHistory(st, actor, 'Documento conferido', st.commercialStatus, `${doc.label}: ${doc.status}`, now);
        appendMarketAudit(state, actor, 'doc_reviewed', `${pg.name} · ${doc.label}`, `${doc.status} ${doc.notes}`.trim(), now);
      } else {
        appendStoreHistory(st, actor, 'Análise iniciada/atualizada', st.commercialStatus, st.pageReview?.notes || '', now);
        appendMarketAudit(state, actor, 'store_review', pg.name, st.pageReview?.notes || 'Em análise documental', now);
      }
      return {};
    }

    case 'market_admin_store_decide': {
      requirePerm(state, actor, 'market_stores_approve', env, 'Você não tem permissão para aprovar, recusar ou suspender lojas comercialmente.');
      const pg = findPage();
      const st = pg.store;
      const decision = String(body.decision || '');
      const reason = clean(body.reason || body.message || '', 500, false);

      if (decision === 'aprovar') {
        st.commercialStatus = 'aprovada';
        st.decidedAt = now;
        st.decidedByKey = myKey;
        st.decidedByName = actor.name;
        st.decisionReason = reason || 'Documentação e dados comerciais conferidos.';
        st.pendingMessage = '';
        st.pendingDocs = [];
        appendStoreHistory(st, actor, 'Autorização comercial aprovada', 'aprovada', st.decisionReason, now);
        appendMarketAudit(state, actor, 'store_approved', pg.name, st.decisionReason, now);
        pushMarketNotice(state, pg.ownerId, 'Loja aprovada no Mercado', `A loja "${pg.name}" foi aprovada comercialmente. Você já pode cadastrar e publicar produtos.`, `/paginas/?p=${encodeURIComponent(pg.id)}#loja`, now);
      } else if (decision === 'solicitar_correcao') {
        if (!reason) fail(400, 'Descreva quais documentos ou informações precisam de correção.');
        st.commercialStatus = 'com_pendencias';
        st.pendingMessage = reason;
        st.pendingDocs = Array.isArray(body.pendingDocs) ? body.pendingDocs.map(x => String(x)).slice(0, 10) : [];
        appendStoreHistory(st, actor, 'Correção solicitada', 'com_pendencias', reason, now);
        appendMarketAudit(state, actor, 'store_correction_requested', pg.name, reason, now);
        pushMarketNotice(state, pg.ownerId, 'Pendências na solicitação da loja', `A loja "${pg.name}" precisa de ajustes comerciais: ${reason}`, `/paginas/?p=${encodeURIComponent(pg.id)}#loja`, now);
      } else if (decision === 'recusar') {
        if (!reason) fail(400, 'Informe a justificativa da recusa.');
        st.commercialStatus = 'recusada';
        st.decidedAt = now;
        st.decidedByKey = myKey;
        st.decidedByName = actor.name;
        st.decisionReason = reason;
        appendStoreHistory(st, actor, 'Solicitação comercial recusada', 'recusada', reason, now);
        appendMarketAudit(state, actor, 'store_rejected', pg.name, reason, now);
        pushMarketNotice(state, pg.ownerId, 'Solicitação comercial recusada', `Loja "${pg.name}": ${reason}`, `/paginas/?p=${encodeURIComponent(pg.id)}#loja`, now);
      } else if (decision === 'manter_analise') {
        st.commercialStatus = 'em_analise';
        appendStoreHistory(st, actor, 'Mantida em análise', 'em_analise', reason, now);
      } else if (decision === 'suspender') {
        if (!reason) fail(400, 'Informe o motivo da suspensão comercial.');
        // Regra §5.2: suspender comercialmente nunca despublica automaticamente a Página institucional.
        st.commercialStatus = 'suspensa';
        st.decisionReason = reason;
        appendStoreHistory(st, actor, 'Autorização comercial suspensa', 'suspensa', reason, now);
        appendMarketAudit(state, actor, 'store_suspended', pg.name, reason, now);
        pushMarketNotice(state, pg.ownerId, 'Autorização comercial suspensa', `A operação comercial de "${pg.name}" foi suspensa: ${reason}`, `/paginas/?p=${encodeURIComponent(pg.id)}#loja`, now);
      } else if (decision === 'reativar') {
        st.commercialStatus = 'aprovada';
        st.decisionReason = reason || 'Reativada pela administração.';
        appendStoreHistory(st, actor, 'Autorização comercial reativada', 'aprovada', st.decisionReason, now);
        appendMarketAudit(state, actor, 'store_reactivated', pg.name, st.decisionReason, now);
        pushMarketNotice(state, pg.ownerId, 'Autorização comercial reativada', `A loja "${pg.name}" voltou a ficar ativa no Mercado.`, `/paginas/?p=${encodeURIComponent(pg.id)}#loja`, now);
      } else {
        fail(400, 'Decisão comercial inválida.');
      }
      return {};
    }

    case 'market_admin_store_delete': {
      requirePerm(state, actor, 'market_stores_approve', env, 'Você não tem permissão para excluir lojas.');
      const pg = findPage();
      const reason = clean(body.reason || '', 300, true, 'motivo da exclusão da loja');
      const res = cleanupStoreDataOfPage(state, pg, actor, { reason, now, env });
      pushMarketNotice(
        state,
        pg.ownerId,
        'Loja excluída pela administração',
        `O espaço comercial da loja "${pg.name}" foi excluído pela administração: ${reason}`,
        `/paginas/?p=${encodeURIComponent(pg.id)}`,
        now
      );
      return { deleted: true, removedProducts: res.removedProducts, removedIds: res.removedIds };
    }

    case 'market_admin_product_moderate': {
      requirePerm(state, actor, 'market_products_moderate', env, 'Você não tem permissão para moderar produtos do Mercado.');
      const prod = (state.market || []).find(m => m.id === String(body.productId || ''));
      if (!prod) fail(404, 'Produto não encontrado.');
      const decision = String(body.decision || '');
      const reason = clean(body.reason || '', 300, decision === 'suspender', 'motivo');
      if (decision === 'suspender') {
        prod.suspended = { reason, at: now, byName: actor.name };
        appendMarketAudit(state, actor, 'product_suspended', prod.title, reason, now);
        pushMarketNotice(state, prod.sellerId, 'Produto suspenso no Mercado', `"${prod.title}" foi suspenso: ${reason}`, '/mercado/', now);
      } else if (decision === 'reativar' || decision === 'aprovar') {
        delete prod.suspended;
        prod.moderationStatus = 'aprovado';
        appendMarketAudit(state, actor, 'product_approved', prod.title, reason || 'Liberado na vitrine', now);
      } else {
        fail(400, 'Ação de moderação de produto inválida.');
      }
      return {};
    }

    case 'market_admin_category_save': {
      requirePerm(state, actor, 'market_categories_manage', env, 'Você não tem permissão para gerenciar categorias do Mercado.');
      const cfg = ensureMarketConfig(state);
      const name = clean(body.name, 60, true, 'nome da categoria');
      if (body.categoryId) {
        const c = cfg.categories.find(x => x.id === body.categoryId);
        if (!c) fail(404, 'Categoria não encontrada.');
        c.name = name;
        appendMarketAudit(state, actor, 'category_updated', name, '', now);
      } else {
        if (cfg.categories.some(x => x.name.toLowerCase() === name.toLowerCase())) fail(409, 'Já existe uma categoria com esse nome.');
        cfg.categories.push({ id: randomUUID(), name, active: true, order: cfg.categories.length + 1 });
        appendMarketAudit(state, actor, 'category_created', name, '', now);
      }
      return {};
    }

    case 'market_admin_category_toggle': {
      requirePerm(state, actor, 'market_categories_manage', env, 'Você não tem permissão para gerenciar categorias do Mercado.');
      const cfg = ensureMarketConfig(state);
      const c = cfg.categories.find(x => x.id === String(body.categoryId || ''));
      if (!c) fail(404, 'Categoria não encontrada.');
      c.active = c.active === false;
      appendMarketAudit(state, actor, 'category_toggled', c.name, c.active ? 'Ativada' : 'Desativada', now);
      return {};
    }

    case 'market_admin_affiliate_set': {
      requirePerm(state, actor, 'market_affiliates_manage', env, 'Você não tem permissão para gerenciar divulgadores.');
      const acc = (state.accounts || []).find(a => a.id === String(body.userId || '') || a.username === String(body.username || '').replace(/^@+/, '').toLowerCase());
      if (!acc) fail(404, 'Usuário não encontrado.');
      const af = getOrCreateAffiliate(state, acc, now);
      const nextStatus = ['ativo', 'suspenso', 'pendente'].includes(body.status) ? body.status : 'ativo';
      af.status = nextStatus;
      af.note = clean(body.note || af.note || '', 300, false);
      af.updatedAt = now;
      appendMarketAudit(state, actor, 'affiliate_updated', acc.name, `Status: ${nextStatus} · Código ${af.code}`, now);
      if (nextStatus === 'ativo') pushMarketNotice(state, acc.id, 'Divulgador habilitado no Mercado', `Seu código de indicação é ${af.code}.`, '/mercado/', now);
      return {};
    }

    case 'market_admin_commission_decide': {
      requirePerm(state, actor, 'market_commissions_approve', env, 'Você não tem permissão para aprovar ou recusar comissões.');
      const kind = String(body.kind || 'product');
      const cfg = ensureMarketConfig(state).settings;
      if (kind === 'product') {
        const prod = (state.market || []).find(m => m.id === String(body.productId || ''));
        if (!prod) fail(404, 'Produto não encontrado.');
        const decision = body.decision === 'aprovar' ? 'aprovada' : body.decision === 'recusar' ? 'recusada' : fail(400, 'Decisão inválida.');
        if (decision === 'aprovar') {
          const pct = Number(body.commissionPct ?? prod.commissionPct ?? 0);
          if (!Number.isFinite(pct) || pct < cfg.minCommissionPct || pct > cfg.maxCommissionPct) {
            fail(400, `Percentual deve ficar entre ${cfg.minCommissionPct}% e ${cfg.maxCommissionPct}%.`);
          }
          prod.commissionPct = Math.round(pct * 10) / 10;
        }
        prod.commissionStatus = decision;
        appendMarketAudit(state, actor, 'commission_product_' + decision, prod.title, `${prod.commissionPct || 0}%`, now);
      } else if (kind === 'order') {
        const order = (state.marketOrders || []).find(o => o.id === String(body.orderId || ''));
        if (!order) fail(404, 'Pedido não encontrado.');
        const nextStatus = ['aprovada', 'paga', 'recusada'].includes(body.status) ? body.status : fail(400, 'Status de comissão inválido.');
        for (const it of order.items || []) if (it.commissionCents > 0) it.commissionStatus = nextStatus;
        appendMarketAudit(state, actor, 'commission_order_' + nextStatus, order.storeName, `Pedido ${order.id.slice(0, 8)}`, now);
      }
      return {};
    }

    case 'market_admin_campaign_decide': {
      requirePerm(state, actor, 'market_campaigns_manage', env, 'Você não tem permissão para gerenciar campanhas comerciais.');
      state.marketCampaigns ||= [];
      if (body.createGlobal) {
        const cmp = {
          id: randomUUID(),
          kind: 'campanha_geral',
          pageId: '',
          storeName: 'Etnias.site Mercado',
          productId: '',
          productTitle: '',
          ownerId: actor.id,
          title: clean(body.title, 100, true, 'nome da campanha'),
          days: Math.max(1, Math.min(90, Number(body.days) || 14)),
          budgetCents: parsePriceCents(body.budget) || 0,
          budgetFormatted: body.budget ? clean(body.budget, 30) : 'Institucional',
          status: 'ativa',
          impressions: 0,
          clicks: 0,
          createdAt: now,
          updatedAt: now
        };
        state.marketCampaigns.push(cmp);
        appendMarketAudit(state, actor, 'campaign_created', cmp.title, '', now);
        return {};
      }
      const cmp = state.marketCampaigns.find(c => c.id === String(body.campaignId || ''));
      if (!cmp) fail(404, 'Campanha não encontrada.');
      if (!['ativa', 'pausada', 'encerrada', 'recusada'].includes(body.status)) fail(400, 'Status de campanha inválido.');
      cmp.status = body.status;
      cmp.updatedAt = now;
      appendMarketAudit(state, actor, 'campaign_' + body.status, cmp.title, cmp.storeName, now);
      return {};
    }

    case 'market_admin_settings_save': {
      requirePerm(state, actor, 'market_settings_manage', env, 'Você não tem permissão para alterar configurações gerais do Mercado.');
      const cfg = ensureMarketConfig(state);
      const minPct = Math.max(1, Math.min(50, Number(body.minCommissionPct ?? cfg.settings.minCommissionPct)));
      const maxPct = Math.max(minPct, Math.min(80, Number(body.maxCommissionPct ?? cfg.settings.maxCommissionPct)));
      const attrDays = Math.max(1, Math.min(90, Number(body.attributionDays ?? cfg.settings.attributionDays)));
      const rawPixel = body.metaPixelId !== undefined ? String(body.metaPixelId || '').trim() : String(cfg.settings.metaPixelId || '').trim();
      if (rawPixel && !/^\d{10,20}$/.test(rawPixel)) fail(400, 'Meta Pixel ID do Mercado inválido. Informe apenas os 10 a 20 dígitos do pixel.');
      const pixelEnabled = body.metaPixelEnabled !== undefined ? (!!body.metaPixelEnabled && !!rawPixel) : (!!cfg.settings.metaPixelEnabled && !!rawPixel);
      cfg.settings = {
        ...cfg.settings,
        minCommissionPct: minPct,
        maxCommissionPct: maxPct,
        attributionDays: attrDays,
        allowPersonalListings: body.allowPersonalListings !== undefined ? !!body.allowPersonalListings : cfg.settings.allowPersonalListings,
        requireProductModeration: body.requireProductModeration !== undefined ? !!body.requireProductModeration : cfg.settings.requireProductModeration,
        metaPixelId: rawPixel,
        metaPixelEnabled: pixelEnabled,
        guidelines: body.guidelines !== undefined ? clean(body.guidelines, 600, false) : cfg.settings.guidelines
      };
      appendMarketAudit(state, actor, 'market_settings_saved', 'Configurações do Mercado', `Comissão ${minPct}%–${maxPct}% · Janela ${attrDays}d${pixelEnabled ? ' · Meta Pixel ativo' : ''}`, now);
      return {};
    }

    default:
      fail(400, 'Ação administrativa do Mercado desconhecida.');
  }
}

export function marketAdminView(state, viewer, env = process.env, now = Date.now()) {
  if (!hasPerm(state, viewer, 'market_view', env)) return null;
  const cfg = ensureMarketConfig(state);
  const perms = effectivePerms(state, viewer, env);
  const isSuper = effectiveLevel(state, viewer, env) === 'superadmin';
  const can = p => isSuper || !!perms[p];

  const storePages = (state.pages || []).filter(p => p.shopEnabled);
  const byAcc = new Map((state.accounts || []).map(a => [a.id, a]));
  const products = state.market || [];
  const orders = state.marketOrders || [];
  const affiliates = state.marketAffiliates || [];
  const campaigns = state.marketCampaigns || [];

  const statusCount = s => storePages.filter(p => storeStatusOf(p) === s).length;
  const allOrderLines = orders.flatMap(o => (o.items || []).map(it => ({ order: o, it })));

  const kpis = {
    storesTotal: storePages.length,
    storesPending: statusCount('aguardando_analise') + statusCount('em_analise'),
    storesApproved: statusCount('aprovada'),
    storesCorrection: statusCount('com_pendencias'),
    storesRejected: statusCount('recusada'),
    storesSuspended: statusCount('suspensa'),
    productsTotal: products.length,
    productsPublished: products.filter(p => !p.suspended).length,
    productsSuspended: products.filter(p => !!p.suspended).length,
    affiliatesActive: affiliates.filter(a => a.status === 'ativo').length,
    campaignsActive: campaigns.filter(c => c.status === 'ativa').length,
    ordersCount: orders.length,
    commissionsPending: allOrderLines.filter(x => x.it.commissionCents > 0 && x.it.commissionStatus === 'pendente').length,
    commissionsApproved: allOrderLines.filter(x => x.it.commissionCents > 0 && x.it.commissionStatus === 'aprovada').length,
    commissionsPaid: allOrderLines.filter(x => x.it.commissionCents > 0 && x.it.commissionStatus === 'paga').length
  };

  const allowedSections = ['visao'];
  if (can('market_stores_view')) allowedSections.push('lojas', 'solicitacoes');
  if (can('market_stores_view') || can('shipping_view')) allowedSections.push('logistica');
  if (can('market_products_view')) allowedSections.push('produtos');
  if (can('market_categories_manage')) allowedSections.push('categorias');
  if (can('market_affiliates_manage')) allowedSections.push('divulgadores');
  if (can('market_commissions_approve')) allowedSections.push('comissoes');
  if (can('market_campaigns_manage')) allowedSections.push('campanhas');
  if (can('market_reports_view')) allowedSections.push('relatorios');
  if (can('team_view')) allowedSections.push('equipe');
  if (can('audit_view')) allowedSections.push('auditoria');
  if (can('market_settings_manage')) allowedSections.push('configuracoes');

  let storeLogistics = null;
  if (can('market_stores_view') || can('shipping_view')) {
    try { storeLogistics = buildAdminStoreLogisticsSummary({ baseDir: localDataDir(), state }); } catch {}
  }
  const logByPage = new Map((storeLogistics?.stores || []).map(x => [x.pageId, x]));

  const canAnalyze = can('market_stores_analyze');
  const stores = can('market_stores_view')
    ? storePages.map(pg => ({
      ...pageStoreSummary(state, pg, viewer, canAnalyze),
      ownerName: byAcc.get(pg.ownerId)?.name || 'Responsável',
      ownerUsername: byAcc.get(pg.ownerId)?.username || '',
      ownerKey: `id:${pg.ownerId}`,
      ownerCreatedAt: byAcc.get(pg.ownerId)?.createdAt || 0,
      logistics: logByPage.get(pg.id) || null
    })).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0))
    : [];

  const productRows = can('market_products_view')
    ? products.map(m => {
      const pg = m.pageId ? storePages.find(p => p.id === m.pageId) : null;
      return {
        id: m.id,
        title: m.title,
        price: m.price,
        priceCents: Number(m.priceCents) || parsePriceCents(m.price),
        stock: Number.isInteger(m.stock) ? m.stock : 10,
        category: m.category,
        storeName: pg?.name || 'Anúncio pessoal',
        pageId: m.pageId || '',
        sellerName: byAcc.get(m.sellerId)?.name || '',
        commissionPct: Number(m.commissionPct || 0),
        commissionStatus: m.commissionStatus || (Number(m.commissionPct) > 0 ? 'pendente' : 'nenhuma'),
        suspended: m.suspended || null,
        image: m.photos?.[0] ? `/api/media?id=${m.photos[0].id}` : '',
        createdAt: m.createdAt
      };
    }).sort((a, b) => b.createdAt - a.createdAt)
    : [];

  const totalSalesCents = orders.filter(o => o.status !== 'cancelado').reduce((s, o) => s + Number(o.totalCents || 0), 0);

  return {
    allowedSections,
    kpis,
    docTypes: DOC_TYPES,
    responsibleTypes: RESPONSIBLE_TYPES,
    commercialStatuses: COMMERCIAL_STATUS_LABELS,
    stores,
    storeLogistics,
    products: productRows,
    categories: can('market_categories_manage') ? cfg.categories : [],
    affiliates: can('market_affiliates_manage')
      ? affiliates.map(a => ({ ...a, userName: byAcc.get(a.userId)?.name || '', username: byAcc.get(a.userId)?.username || '' }))
      : [],
    commissions: can('market_commissions_approve')
      ? {
        productProposals: products.filter(p => Number(p.commissionPct || 0) > 0).map(p => ({
          productId: p.id, title: p.title, storeName: storePages.find(s => s.id === p.pageId)?.name || 'Anúncio pessoal',
          commissionPct: Number(p.commissionPct || 0), status: p.commissionStatus || 'pendente'
        })),
        orderPayouts: allOrderLines.filter(x => x.it.commissionCents > 0).map(x => ({
          orderId: x.order.id, storeName: x.order.storeName, productTitle: x.it.title,
          affiliateUserId: x.it.affiliateUserId, affiliateName: byAcc.get(x.it.affiliateUserId)?.name || x.it.affiliateCode,
          commissionPct: x.it.commissionPct, commissionFormatted: moneyLabel(x.it.commissionCents), status: x.it.commissionStatus || 'pendente',
          createdAt: x.order.createdAt
        }))
      }
      : { productProposals: [], orderPayouts: [] },
    campaigns: can('market_campaigns_manage') ? campaigns.slice().sort((a, b) => b.createdAt - a.createdAt) : [],
    reports: can('market_reports_view')
      ? {
        totalSalesFormatted: moneyLabel(totalSalesCents),
        ordersCount: orders.length,
        ordersRecent: orders.slice(-20).reverse().map(o => ({ id: o.id, storeName: o.storeName, buyerName: o.buyerName, totalFormatted: o.totalFormatted, status: o.status, statusLabel: ORDER_STATUS_LABELS[o.status] || o.status, createdAt: o.createdAt }))
      }
      : null,
    audit: can('audit_view') ? (state.marketAudit || []).slice(-120).reverse() : [],
    settings: can('market_settings_manage') ? cfg.settings : null
  };
}

export function marketHubView(state, me, params = new URLSearchParams()) {
  ensureMarketConfig(state);
  const viewer = (state.accounts || []).find(a => a.id === me.id);
  const byAcc = new Map((state.accounts || []).map(a => [a.id, a]));
  const pages = state.pages || [];
  const storePages = pages.filter(p => p.shopEnabled);
  const myFavIds = new Set(state.marketInterests?.[me.id] || []);
  const myLikeIds = new Set(state.marketLikes?.[me.id] || []);
  const baseDir = localDataDir();
  let pkgMap = new Map();
  try { pkgMap = getPackagesMap(baseDir); } catch {}

  // Vitrine pública: apenas produtos de lojas aprovadas comercialmente (ou anúncios pessoais compatíveis) e não suspensos.
  const mapProdVideo = v => v?.id ? { id: v.id, name: v.name || 'video.mp4', url: `/api/media?id=${v.id}`, coverId: v.coverId || '', coverUrl: v.coverId ? `/api/media?id=${v.coverId}` : '' } : null;
  const mapProdVars = list => Array.isArray(list) ? list.map(v => ({
    id: v.id,
    label: v.label || [v.model, v.color, v.size].filter(Boolean).join(' · ') || 'Padrão',
    model: v.model || '',
    color: v.color || '',
    size: v.size || '',
    sku: v.sku || '',
    priceCents: Number(v.priceCents || 0),
    stock: Number.isInteger(v.stock) ? v.stock : 0,
    photos: (v.photos || []).map(ph => ({ id: ph.id, url: `/api/media?id=${ph.id}`, name: ph.name || '' })),
    images: (v.photos || []).map(ph => `/api/media?id=${ph.id}`)
  })) : [];

  const allMappedProducts = (state.market || []).filter(m => {
    if (m.suspended) return false;
    if (m.pageId) {
      const pg = pages.find(p => p.id === m.pageId);
      if (!pg || !isPagePublic(pg) || !isStoreCommerciallyApproved(pg)) return false;
    }
    return true;
  }).map(m => {
    const pg = m.pageId ? pages.find(p => p.id === m.pageId) : null;
    const seller = byAcc.get(m.sellerId);
    const priceCents = Number(m.priceCents) || parsePriceCents(m.price);
    const promoPriceCents = Number(m.promoPriceCents || 0);
    const effectivePriceCents = promoPriceCents > 0 && (!priceCents || promoPriceCents < priceCents) ? promoPriceCents : priceCents;
    const variations = mapProdVars(m.variations);
    const stock = variations.length ? variations.reduce((s, v) => s + Math.max(0, v.stock), 0) : (Number.isInteger(m.stock) ? m.stock : 10);
    const available = m.available !== false && stock > 0;
    const generalImages = (m.photos || []).map(ph => `/api/media?id=${ph.id}`);
    const fallbackImg = generalImages[0] || variations.find(v => v.images.length)?.images[0] || '';
    const storeTracking = pg?.store?.tracking?.enabled ? {
      metaPixelId: pg.store.tracking.metaPixelId || '',
      ga4MeasurementId: pg.store.tracking.ga4MeasurementId || '',
      gtmId: pg.store.tracking.gtmId || '',
      tiktokPixelId: pg.store.tracking.tiktokPixelId || ''
    } : null;
    return {
      id: m.id,
      title: m.title,
      description: m.description,
      excerpt: m.description.replace(/\s+/g, ' ').slice(0, 140),
      category: m.category,
      price: m.price || (priceCents ? moneyLabel(priceCents) : 'A combinar'),
      priceCents,
      promoPriceCents,
      promoPrice: promoPriceCents > 0 ? (m.promoPrice || moneyLabel(promoPriceCents)) : '',
      effectivePriceCents,
      available,
      inStorefront: available && stock > 0,
      stock,
      extraInfo: m.extraInfo || '',
      mediaQuality: m.mediaQuality || 'original',
      location: m.location || '',
      images: generalImages.length ? generalImages : (fallbackImg ? [fallbackImg] : []),
      photos: (m.photos || []).map(ph => ({ id: ph.id, url: `/api/media?id=${ph.id}`, name: ph.name || '' })),
      video: mapProdVideo(m.video),
      variations,
      shipping: pkgMap.get(m.id) || null,
      pageId: m.pageId || '',
      storeName: pg?.name || '',
      storeHref: pg ? `/paginas/?p=${encodeURIComponent(pg.id)}` : '',
      storeTracking,
      sellerKey: `id:${m.sellerId}`,
      sellerName: seller?.name || 'Membro',
      commissionPct: m.commissionStatus === 'aprovada' ? Number(m.commissionPct || 0) : 0,
      liked: myLikeIds.has(m.id),
      interested: myFavIds.has(m.id),
      createdAt: m.createdAt
    };
  });

  // Vitrine pública: sai automaticamente quando o estoque zera (stock <= 0) ou quando o produto é pausado.
  const catalog = allMappedProducts.filter(p => p.inStorefront);
  const allProductsById = new Map(allMappedProducts.map(p => [p.id, p]));

  const cartRaw = state.marketCarts?.[me.id] || [];
  const cart = cartRaw.map(ci => {
    const pr = allProductsById.get(ci.productId);
    if (!pr) return null;
    const chosenVar = ci.variationId ? (pr.variations || []).find(v => v.id === ci.variationId) : null;
    const unitCents = (chosenVar && chosenVar.priceCents > 0) ? chosenVar.priceCents : (pr.effectivePriceCents || pr.priceCents || 0);
    return {
      ...ci,
      key: cartItemKey(ci.productId, ci.variationId),
      variationId: chosenVar?.id || ci.variationId || '',
      variationLabel: chosenVar?.label || '',
      unitCents,
      unitFormatted: unitCents ? moneyLabel(unitCents) : 'A combinar',
      product: pr,
      lineCents: unitCents * ci.qty,
      lineFormatted: unitCents ? moneyLabel(unitCents * ci.qty) : 'A combinar'
    };
  }).filter(Boolean);

  const managedPages = storePages.filter(p => ['owner', 'admin'].includes(pageRole(p, viewer)));
  const managedPageIds = new Set(managedPages.map(p => p.id));

  const buyerOrdersRaw = (state.marketOrders || []).filter(o => o.buyerId === me.id).slice().reverse();
  const salesOrdersRaw = (state.marketOrders || [])
    .filter(o => o.sellerId === me.id || (o.pageId && managedPageIds.has(o.pageId)))
    .slice()
    .reverse();

  const relevantOrderIds = [...new Set([...buyerOrdersRaw.map(o => o.id), ...salesOrdersRaw.map(o => o.id)])];
  let shipmentsByOrder = new Map();
  try { shipmentsByOrder = getShipmentsByOrderIds(baseDir, relevantOrderIds); } catch {}
  let sellerAddresses = [];
  try { sellerAddresses = listAddressesForStoreIds({ baseDir, sellerId: me.id, pageIds: [...managedPageIds] }); } catch {}

  const orders = buyerOrdersRaw.map(o => ({
    ...o,
    statusLabel: ORDER_STATUS_LABELS[o.status] || o.status,
    shipments: shipmentsByOrder.get(o.id) || []
  }));

  const aff = (state.marketAffiliates || []).find(a => a.userId === me.id) || null;
  const affSales = aff
    ? (state.marketOrders || []).flatMap(o => (o.items || []).filter(it => it.affiliateId === aff.id).map(it => ({
      orderId: o.id, storeName: o.storeName, productTitle: it.title, commissionPct: it.commissionPct,
      commissionFormatted: moneyLabel(it.commissionCents), status: it.commissionStatus, createdAt: o.createdAt
    })))
    : [];

  let sellerMelhorEnvio = null;
  try { sellerMelhorEnvio = getSellerIntegrationSummary({ baseDir, sellerId: me.id }); } catch {}

  const managedProductIds = (state.market || []).filter(m => m.pageId && managedPageIds.has(m.pageId)).map(m => m.id);
  const managedMetricsMap = managedProductIds.length ? buildProductMetricsMap(state, managedProductIds) : new Map();

  const myStores = managedPages.map(pg => {
    let storeMe = sellerMelhorEnvio;
    let storePrefs = null;
    try { storeMe = getSellerIntegrationSummary({ baseDir, sellerId: pg.ownerId || me.id, pageId: pg.id }); } catch {}
    try { storePrefs = getStoreShippingPreferences({ baseDir, pageId: pg.id, sellerId: pg.ownerId || me.id }); } catch {}
    const pgApproved = isStoreCommerciallyApproved(pg);
    return {
    ...pageStoreSummary(state, pg, viewer, true),
    melhorEnvio: storeMe,
    shippingPreferences: storePrefs,
    shippingAddresses: sellerAddresses.filter(a => a.pageId === pg.id || (!a.pageId && a.sellerId === me.id)),
    orders: (state.marketOrders || []).filter(o => o.pageId === pg.id).slice().reverse().map(o => ({
      ...o,
      statusLabel: ORDER_STATUS_LABELS[o.status] || o.status,
      shipments: shipmentsByOrder.get(o.id) || []
    })),
    campaigns: (state.marketCampaigns || []).filter(c => c.pageId === pg.id).slice().reverse(),
    products: (state.market || []).filter(m => m.pageId === pg.id).map(m => {
      const variations = mapProdVars(m.variations);
      const stock = variations.length ? variations.reduce((s, v) => s + Math.max(0, v.stock), 0) : (Number.isInteger(m.stock) ? m.stock : 10);
      const lowStockThreshold = lowStockThresholdOf(m);
      return {
        id: m.id, title: m.title, description: m.description, price: m.price, priceCents: Number(m.priceCents) || parsePriceCents(m.price),
        promoPriceCents: Number(m.promoPriceCents || 0), available: m.available !== false, inStorefront: isProductInStorefront(m) && pgApproved,
        lowStockThreshold, lowStock: stock > 0 && stock <= lowStockThreshold,
        extraInfo: m.extraInfo || '', location: m.location || '',
        mediaQuality: m.mediaQuality || 'original',
        stock, category: m.category,
        commissionPct: Number(m.commissionPct || 0), commissionStatus: m.commissionStatus || 'nenhuma',
        suspended: m.suspended || null,
        image: m.photos?.[0] ? `/api/media?id=${m.photos[0].id}` : (variations.find(v => v.images.length)?.images[0] || ''),
        images: (m.photos || []).map(ph => `/api/media?id=${ph.id}`),
        photos: (m.photos || []).map(ph => ({ id: ph.id, url: `/api/media?id=${ph.id}`, name: ph.name || '' })),
        video: mapProdVideo(m.video),
        variations,
        shipping: pkgMap.get(m.id) || null,
        metrics: managedMetricsMap.get(m.id) || { views: 0, likes: 0, favorites: 0, soldQty: 0, revenueCents: 0 },
        stockHistory: Array.isArray(m.stockHistory) ? m.stockHistory.slice(-15).reverse() : []
      };
    })
  };
  });

  // Relatório consolidado de vendas do vendedor (§4 — lojas administradas + anúncios pessoais).
  const salesOrders = salesOrdersRaw.map(o => ({
    ...o,
    statusLabel: ORDER_STATUS_LABELS[o.status] || o.status,
    shipments: shipmentsByOrder.get(o.id) || []
  }));
  const activeSales = salesOrders.filter(o => o.status !== 'cancelado');
  const paidSales = salesOrders.filter(o => ['pago', 'em_separacao', 'enviado', 'entregue'].includes(o.status));
  const totalRevenueCents = activeSales.reduce((s, o) => s + Number(o.totalCents || 0), 0);
  const paidRevenueCents = paidSales.reduce((s, o) => s + Number(o.totalCents || 0), 0);
  const totalItemsSold = activeSales.reduce((s, o) => s + (o.items || []).reduce((a, i) => a + Number(i.qty || 0), 0), 0);
  const prodAgg = new Map();
  for (const o of activeSales) {
    for (const it of (o.items || [])) {
      const k = it.title || it.productId;
      const cur = prodAgg.get(k) || { title: k, qty: 0, revenueCents: 0 };
      cur.qty += Number(it.qty || 0);
      cur.revenueCents += Number(it.lineCents || 0);
      prodAgg.set(k, cur);
    }
  }
  const topProducts = [...prodAgg.values()]
    .sort((a, b) => b.revenueCents - a.revenueCents)
    .slice(0, 8)
    .map(p => ({ ...p, revenueFormatted: moneyLabel(p.revenueCents) }));

  const sellerReport = {
    totalRevenueCents,
    totalRevenueFormatted: moneyLabel(totalRevenueCents),
    paidRevenueCents,
    paidRevenueFormatted: moneyLabel(paidRevenueCents),
    ordersCount: salesOrders.length,
    pendingCount: salesOrders.filter(o => o.status === 'aguardando_pagamento').length,
    paidCount: salesOrders.filter(o => ['pago', 'em_separacao'].includes(o.status)).length,
    shippedCount: salesOrders.filter(o => o.status === 'enviado').length,
    deliveredCount: salesOrders.filter(o => o.status === 'entregue').length,
    cancelledCount: salesOrders.filter(o => o.status === 'cancelado').length,
    avgTicketFormatted: activeSales.length ? moneyLabel(Math.round(totalRevenueCents / activeSales.length)) : moneyLabel(0),
    totalItemsSold,
    topProducts,
    orders: salesOrders
  };

  // Perfil de compra pré-preenchido para agilizar o checkout (§8).
  const bp = viewer?.marketBuyerProfile || {};
  const buyerProfile = {
    fullName: bp.fullName || viewer?.name || '',
    cpf: bp.cpf || '',
    cep: bp.cep || '',
    street: bp.street || '',
    number: bp.number || '',
    complement: bp.complement || '',
    neighborhood: bp.neighborhood || '',
    city: bp.city || viewer?.location?.city || '',
    uf: bp.uf || viewer?.location?.uf || '',
    phone: bp.phone || viewer?.phone || '',
    email: bp.email || viewer?.googleKey || ''
  };

  const mCfg = ensureMarketConfig(state).settings || {};
  const envPixel = String(process.env.OPY_MARKET_META_PIXEL_ID || '').trim();
  const marketPixelId = (mCfg.metaPixelEnabled && /^\d{10,20}$/.test(String(mCfg.metaPixelId || '').trim()))
    ? String(mCfg.metaPixelId).trim()
    : (/^\d{10,20}$/.test(envPixel) ? envPixel : '');

  return {
    categories: activeMarketCategories(state),
    marketplaceTracking: { enabled: !!marketPixelId, metaPixelId: marketPixelId },
    docTypes: DOC_TYPES,
    responsibleTypes: RESPONSIBLE_TYPES,
    catalog,
    cart,
    orders,
    buyerProfile,
    sellerMelhorEnvio,
    sellerAddresses,
    sellerReport,
    followedStores: storePages.filter(p => (p.followers || []).some(f => f.id === me.id)).map(p => ({ id: p.id, name: p.name, avatar: pageAvatar(p), approved: isStoreCommerciallyApproved(p) })),
    affiliate: aff ? { ...aff, sales: affSales } : null,
    myStores
  };
}
