// Etnias Entregas 2.0 — Núcleo Logístico Multilojista (Integração Oficial Melhor Envio v2).
// Arquitetura Multilojista: uma única aplicação OAuth 2.0 da Etnias, com autorização individual
// por vendedor (`shipping_seller_integrations`), tokens AES-256-GCM isolados por seller_id,
// zero fallback automático para conta central, preservação integral do histórico legado,
// endereços de origem por loja, peso/dimensões, cotação em tempo real, agrupamento multi-vendedor,
// integração com Etnias Pagamentos 2.0, compra/geração/impressão/cancelamento de etiquetas,
// rastreamento por webhook + polling e Maracá.
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import {
  getShippingDb,
  withShippingTx,
  centsToDecimal,
  decimalToCents,
  formatDecimalFixed,
  SHIPPING_STATUS_LABELS
} from './shipping-db.mjs';
import {
  buildAuthorizeUrl,
  exchangeAuthorizationCode,
  refreshAccessToken,
  calculateFreight,
  addShipmentToCart,
  checkoutShipments,
  generateShipmentLabels,
  printShipmentLabels,
  cancelMelhorEnvioShipment,
  trackMelhorEnvioShipments,
  getMelhorEnvioBalance,
  getMelhorEnvioProfile,
  getMelhorEnvioCompanies,
  mapProviderStatusToInternal,
  verifyWebhookSignature,
  lookupPostalCode,
  REFRESH_MARGIN_MS
} from './shipping-melhor-envio.mjs';
import { encryptSensitive, decryptSensitive } from './payments-pix.mjs';
import { hasPerm } from './rbac.mjs';
import { pageRole } from './pages.mjs';

const VALID_UFS = new Set([
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
  'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
]);

const QUOTE_TTL_MS = 30 * 60 * 1000; // 30 minutos
const OAUTH_STATE_TTL_MS = 15 * 60 * 1000; // 15 minutos

export const shippingUserActions = [
  'shipping_address_save',
  'shipping_address_toggle',
  'shipping_package_save',
  'shipping_quote_product',
  'shipping_quote_cart',
  'shipping_cep_lookup',
  'shipping_order_prepare',
  'shipping_label_buy',
  'shipping_label_print',
  'shipping_order_cancel',
  'shipping_track_sync',
  'shipping_seller_oauth_start',
  'shipping_seller_token_refresh',
  'shipping_seller_disconnect',
  'shipping_seller_sync_info',
  'shipping_seller_status',
  'shipping_store_preferences_save'
];

export const shippingAdminActions = [
  'shipping_admin_settings_save',
  'shipping_admin_oauth_start',
  'shipping_admin_token_refresh',
  'shipping_admin_disconnect',
  'shipping_admin_seller_disconnect',
  'shipping_admin_migrate_central_to_seller',
  'shipping_admin_label_buy',
  'shipping_admin_label_print',
  'shipping_admin_order_cancel',
  'shipping_admin_track_sync',
  'shipping_admin_queue_retry',
  'shipping_admin_balance_check'
];

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function clean(v, max = 200, required = false, label = 'campo') {
  const s = typeof v === 'string'
    ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
}

function cleanCep(v, required = true) {
  const d = String(v || '').replace(/\D/g, '');
  if (!d && !required) return '';
  if (d.length !== 8) fail(400, 'Informe um CEP válido com 8 dígitos.');
  return d;
}

function formatCep(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  return d.length === 8 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

function maskDocument(digits) {
  const d = String(digits || '').replace(/\D/g, '');
  if (d.length === 11) return `${d.slice(0, 3)}.***.***-${d.slice(-2)}`;
  if (d.length === 14) return `${d.slice(0, 2)}.***.***/****-${d.slice(-2)}`;
  return d ? '***' : '';
}

function formatBRL(cents) {
  return `R$ ${(Number(cents || 0) / 100).toFixed(2).replace('.', ',')}`;
}

function writeShippingAudit(db, { actorId, action, entityType, entityId, detail = {} }, now = Date.now()) {
  db.prepare(`
    INSERT INTO shipping_audit_logs (id, actor_id, action, entity_type, entity_id, detail_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(randomUUID(), String(actorId || 'system'), String(action), String(entityType), String(entityId || ''), JSON.stringify(detail || {}), now);
}

export function pushShippingNotice(state, userId, title, body, href = '/mercado/', now = Date.now()) {
  if (!state || !userId) return;
  state.shippingNotices ||= [];
  state.shippingNotices.push({
    id: randomUUID(),
    userId: String(userId),
    title: String(title).slice(0, 140),
    body: String(body).slice(0, 360),
    href: String(href || '/mercado/'),
    createdAt: now
  });
  if (state.shippingNotices.length > 600) {
    state.shippingNotices = state.shippingNotices.slice(-600);
  }
}

export function shippingMaracaItems(state, me) {
  if (!state || !me) return [];
  return (state.shippingNotices || [])
    .filter(n => n.userId === me.id)
    .map(n => ({
      id: `ship:${n.id}`,
      kind: 'shipping',
      text: `${n.title} — ${n.body}`,
      avatar: '',
      href: n.href || '/mercado/',
      createdAt: n.createdAt
    }));
}

function checkAdminPerm(state, actor, perm, env = process.env) {
  if (!actor) fail(401, 'Autenticação necessária.');
  if (!hasPerm(state, actor, perm, env)) fail(403, `Permissão insuficiente (${perm}).`);
}

function loadSettingsRow(db) {
  return db.prepare('SELECT * FROM shipping_settings WHERE id = ?').get('melhor_envio_central');
}

function decodeCredentials(row) {
  if (!row?.encrypted_credentials_reference) return {};
  const raw = decryptSensitive(row.encrypted_credentials_reference);
  if (!raw) return {};
  try { return JSON.parse(raw); } catch { return {}; }
}

function saveCredentials(db, creds, extraFields = {}, now = Date.now()) {
  const enc = encryptSensitive(JSON.stringify(creds || {}));
  const sets = ['encrypted_credentials_reference = ?', 'updated_at = ?'];
  const vals = [enc, now];
  for (const [k, v] of Object.entries(extraFields)) {
    sets.push(`${k} = ?`);
    vals.push(v);
  }
  vals.push('melhor_envio_central');
  db.prepare(`UPDATE shipping_settings SET ${sets.join(', ')} WHERE id = ?`).run(...vals);
}

function sanitizeSettingsRow(row) {
  const creds = decodeCredentials(row);
  return {
    provider: row.provider,
    environment: row.environment,
    clientId: row.client_id || '',
    hasClientSecret: !!creds.clientSecret,
    hasAccessToken: !!creds.accessToken,
    hasRefreshToken: !!creds.refreshToken,
    hasWebhookSecret: !!creds.webhookSecret,
    tokenExpiresAt: creds.expiresAt || null,
    refreshExpiresAt: creds.refreshExpiresAt || null,
    integrationStatus: row.integration_status,
    redirectUri: row.redirect_uri || '',
    userAgentEmail: row.user_agent_email || 'contato@etnias.site',
    autoBuyLabels: !!row.auto_buy_labels,
    allowSellerLabelTrigger: row.allow_seller_label_trigger !== 0,
    lastError: row.last_error || '',
    lastSyncAt: row.last_sync_at || null,
    updatedAt: row.updated_at
  };
}

// --- 1. Autenticação OAuth 2.0 + Renovação Automática (§14) ---
export function saveShippingSettings({ baseDir, state, actor, body, env = process.env, now = Date.now() }) {
  checkAdminPerm(state, actor, 'shipping_settings', env);
  const { db } = getShippingDb(baseDir);
  const row = loadSettingsRow(db);
  const creds = decodeCredentials(row);

  const environment = ['sandbox', 'production'].includes(body.environment) ? body.environment : row.environment;
  const clientId = body.clientId !== undefined ? clean(String(body.clientId), 120, false, 'Client ID') : row.client_id;
  const redirectUri = body.redirectUri !== undefined ? clean(String(body.redirectUri), 300, false, 'URL de callback') : row.redirect_uri;
  const userAgentEmail = body.userAgentEmail !== undefined ? clean(String(body.userAgentEmail), 120, false, 'e-mail técnico') : row.user_agent_email;
  const autoBuyLabels = body.autoBuyLabels !== undefined ? (body.autoBuyLabels ? 1 : 0) : row.auto_buy_labels;
  const allowSellerLabelTrigger = body.allowSellerLabelTrigger !== undefined ? (body.allowSellerLabelTrigger ? 1 : 0) : row.allow_seller_label_trigger;

  if (body.clientSecret !== undefined && String(body.clientSecret).trim()) {
    creds.clientSecret = String(body.clientSecret).trim();
  }
  if (body.webhookSecret !== undefined) {
    creds.webhookSecret = String(body.webhookSecret).trim();
  }
  // Permite colar token técnico diretamente em Sandbox se desejado, sempre criptografado em repouso
  let integrationStatus = row.integration_status;
  if (body.manualAccessToken && String(body.manualAccessToken).trim()) {
    creds.accessToken = String(body.manualAccessToken).trim();
    creds.expiresAt = now + 30 * 864e5;
    if (body.manualRefreshToken && String(body.manualRefreshToken).trim()) {
      creds.refreshToken = String(body.manualRefreshToken).trim();
      creds.refreshExpiresAt = now + 45 * 864e5;
    }
    integrationStatus = 'connected';
  }
  // Troca de ambiente limpa tokens antigos para evitar mistura Sandbox × Produção (§15)
  if (environment !== row.environment && !body.manualAccessToken) {
    delete creds.accessToken;
    delete creds.refreshToken;
    delete creds.expiresAt;
    delete creds.refreshExpiresAt;
    integrationStatus = 'disconnected';
  }

  withShippingTx(db, () => {
    saveCredentials(db, creds, {
      environment,
      client_id: clientId,
      redirect_uri: redirectUri,
      user_agent_email: userAgentEmail || 'contato@etnias.site',
      auto_buy_labels: autoBuyLabels,
      allow_seller_label_trigger: allowSellerLabelTrigger,
      integration_status: integrationStatus,
      last_error: ''
    }, now);
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.settings_saved',
      entityType: 'shipping_settings',
      entityId: 'melhor_envio_central',
      detail: { environment, clientIdConfigured: !!clientId, hasClientSecret: !!creds.clientSecret, integrationStatus }
    }, now);
  });

  return { settings: sanitizeSettingsRow(loadSettingsRow(db)) };
}

export function startOAuthFlow({ baseDir, state, actor, origin = '', env = process.env, now = Date.now() }) {
  checkAdminPerm(state, actor, 'shipping_settings', env);
  const { db } = getShippingDb(baseDir);
  const row = loadSettingsRow(db);
  const creds = decodeCredentials(row);
  if (!row.client_id || !creds.clientSecret) {
    fail(400, 'Configure primeiro o Client ID e o Client Secret do aplicativo Melhor Envio.');
  }
  const redirectUri = row.redirect_uri || (origin ? `${origin.replace(/\/+$/, '')}/api/shipping/oauth/callback` : '');
  if (!redirectUri) fail(400, 'Configure a URL de callback (redirect_uri) nas configurações do Melhor Envio.');

  const oauthState = randomBytes(24).toString('hex');
  withShippingTx(db, () => {
    db.prepare('DELETE FROM shipping_oauth_states WHERE expires_at < ?').run(now);
    db.prepare(`
      INSERT INTO shipping_oauth_states (state_token, scope_type, seller_id, page_id, actor_id, environment, redirect_uri, expires_at, created_at)
      VALUES (?, 'central', '', '', ?, ?, ?, ?, ?)
    `).run(oauthState, actor.id, row.environment, redirectUri, now + OAUTH_STATE_TTL_MS, now);
    db.prepare('UPDATE shipping_settings SET oauth_state = ?, redirect_uri = ?, updated_at = ? WHERE id = ?')
      .run(oauthState, redirectUri, now, 'melhor_envio_central');
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.oauth_started',
      entityType: 'shipping_settings',
      entityId: 'melhor_envio_central',
      detail: { environment: row.environment, redirectUri }
    }, now);
  });

  const authorizeUrl = buildAuthorizeUrl({
    environment: row.environment,
    clientId: row.client_id,
    redirectUri,
    state: oauthState
  });
  return { authorizeUrl, state: oauthState, redirectUri };
}

// --- 1B. Arquitetura Multilojista: OAuth 2.0 e Tokens Isolados por Vendedor (§4, §5, §6, §9) ---
function resolveSellerOwnerId(state, account, pageId = '', env = process.env) {
  if (!account) fail(401, 'Autenticação necessária.');
  const pid = clean(String(pageId || ''), 80, false);
  if (pid) {
    const pg = (state?.pages || []).find(p => p.id === pid);
    if (!pg) fail(404, 'Loja não encontrada.');
    const allowed = ['owner', 'admin'].includes(pageRole(pg, account)) || hasPerm(state, account, 'shipping_manage', env);
    if (!allowed) fail(403, 'Somente o proprietário ou administrador desta loja pode gerenciar a conexão Melhor Envio.');
    return { sellerId: String(pg.ownerId), pageId: pg.id, storeName: pg.name || '' };
  }
  return { sellerId: String(account.id), pageId: '', storeName: account.name || '' };
}

function resolveShipmentTokenOwner(state, shipRow) {
  if (!shipRow) return '';
  if (shipRow.token_owner_seller_id) return String(shipRow.token_owner_seller_id);
  if (shipRow.page_id && state?.pages) {
    const pg = state.pages.find(p => p.id === shipRow.page_id);
    if (pg?.ownerId) return String(pg.ownerId);
  }
  return String(shipRow.seller_id || '');
}

function sanitizeSellerIntegrationRow(row, appSettings = null, fallbackSellerId = '') {
  const envName = row?.environment || appSettings?.environment || 'sandbox';
  const appConfigured = appSettings ? !!(appSettings.client_id) : true;
  if (!row) {
    return {
      id: '',
      sellerId: String(fallbackSellerId || ''),
      pageId: '',
      provider: 'melhor_envio',
      environment: envName,
      connected: false,
      status: 'disconnected',
      appConfigured,
      hasAccessToken: false,
      hasRefreshToken: false,
      expiresAt: null,
      refreshExpiresAt: null,
      providerUserId: '',
      providerUserName: '',
      providerUserEmail: '',
      availableCarriers: [],
      connectedAt: null,
      lastError: '',
      lastSyncAt: null,
      updatedAt: null
    };
  }
  let carriers = [];
  try {
    const parsed = JSON.parse(row.available_carriers_json || '[]');
    if (Array.isArray(parsed)) carriers = parsed;
  } catch {}
  return {
    id: row.id,
    sellerId: row.seller_id,
    pageId: row.page_id || '',
    provider: row.provider || 'melhor_envio',
    environment: row.environment,
    connected: row.status === 'connected' && !!row.encrypted_access_token,
    status: row.status,
    appConfigured,
    hasAccessToken: !!row.encrypted_access_token,
    hasRefreshToken: !!row.encrypted_refresh_token,
    expiresAt: row.expires_at || null,
    refreshExpiresAt: row.refresh_expires_at || null,
    providerUserId: row.provider_user_id || '',
    providerUserName: row.provider_user_name || '',
    providerUserEmail: row.provider_user_email || '',
    availableCarriers: carriers,
    connectedAt: row.connected_at || null,
    lastError: row.last_error || '',
    lastSyncAt: row.last_sync_at || null,
    updatedAt: row.updated_at || null
  };
}

function findSellerIntegrationRow(db, { sellerId, pageId = '', environment }) {
  const sid = String(sellerId || '').trim();
  const pid = String(pageId || '').trim();
  if (!sid) return null;
  if (pid) {
    const exact = db.prepare('SELECT * FROM shipping_seller_integrations WHERE seller_id = ? AND page_id = ? AND environment = ?')
      .get(sid, pid, environment);
    if (exact) return exact;
    // Compatibilidade com migração legada a nível de vendedor (page_id = '') sem cruzar para outra loja específica
    return db.prepare("SELECT * FROM shipping_seller_integrations WHERE seller_id = ? AND page_id = '' AND environment = ?")
      .get(sid, environment) || null;
  }
  return db.prepare('SELECT * FROM shipping_seller_integrations WHERE seller_id = ? AND environment = ? ORDER BY CASE WHEN page_id = \'\' THEN 0 ELSE 1 END, updated_at DESC LIMIT 1')
    .get(sid, environment) || null;
}

export function getSellerIntegrationSummary({ baseDir, sellerId, pageId = '', environment = '' }) {
  const { db } = getShippingDb(baseDir);
  const appSettings = loadSettingsRow(db);
  const targetEnv = environment || appSettings.environment;
  const row = findSellerIntegrationRow(db, { sellerId, pageId, environment: targetEnv });
  return sanitizeSellerIntegrationRow(row, appSettings, sellerId);
}

// --- 1C. Preferências Individuais de Envio por Loja (§4) ---
export function getStoreShippingPreferences({ baseDir, pageId = '', sellerId = '' }) {
  const pid = String(pageId || '').trim();
  const defaults = {
    pageId: pid,
    sellerId: String(sellerId || ''),
    extraHandlingDays: 0,
    disabledServiceIds: [],
    useInsurance: true,
    useReceipt: false,
    useOwnHand: false,
    nonCommercial: true,
    updatedAt: null
  };
  if (!pid) return defaults;
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_store_preferences WHERE page_id = ?').get(pid);
  if (!row) return defaults;
  let disabled = [];
  try {
    const parsed = JSON.parse(row.disabled_services_json || '[]');
    if (Array.isArray(parsed)) disabled = parsed.map(String);
  } catch {}
  return {
    pageId: row.page_id,
    sellerId: row.seller_id || String(sellerId || ''),
    extraHandlingDays: Math.max(0, Math.min(30, Number(row.extra_handling_days || 0))),
    disabledServiceIds: disabled,
    useInsurance: row.use_insurance !== 0,
    useReceipt: !!row.use_receipt,
    useOwnHand: !!row.use_own_hand,
    nonCommercial: row.non_commercial !== 0,
    updatedAt: row.updated_at || null
  };
}

export function saveStoreShippingPreferences({ baseDir, state, account, body, env = process.env, now = Date.now() }) {
  const { sellerId, pageId } = resolveSellerOwnerId(state, account, body.pageId || '', env);
  if (!pageId) fail(400, 'Informe a loja (pageId) para salvar preferências de envio.');
  const extraHandlingDays = Math.max(0, Math.min(30, Math.trunc(Number(body.extraHandlingDays || 0))));
  const disabledServiceIds = Array.isArray(body.disabledServiceIds)
    ? [...new Set(body.disabledServiceIds.map(x => String(x || '').trim()).filter(Boolean))].slice(0, 60)
    : [];
  const useInsurance = body.useInsurance !== false ? 1 : 0;
  const useReceipt = body.useReceipt ? 1 : 0;
  const useOwnHand = body.useOwnHand ? 1 : 0;
  const nonCommercial = body.nonCommercial !== false ? 1 : 0;

  const { db } = getShippingDb(baseDir);
  withShippingTx(db, () => {
    db.prepare(`
      INSERT INTO shipping_store_preferences (
        page_id, seller_id, extra_handling_days, disabled_services_json,
        use_insurance, use_receipt, use_own_hand, non_commercial, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(page_id) DO UPDATE SET
        seller_id = excluded.seller_id,
        extra_handling_days = excluded.extra_handling_days,
        disabled_services_json = excluded.disabled_services_json,
        use_insurance = excluded.use_insurance,
        use_receipt = excluded.use_receipt,
        use_own_hand = excluded.use_own_hand,
        non_commercial = excluded.non_commercial,
        updated_at = excluded.updated_at
    `).run(pageId, sellerId, extraHandlingDays, JSON.stringify(disabledServiceIds), useInsurance, useReceipt, useOwnHand, nonCommercial, now);
    writeShippingAudit(db, {
      actorId: account.id,
      action: 'shipping.store_preferences_saved',
      entityType: 'shipping_store_preferences',
      entityId: pageId,
      detail: { extraHandlingDays, disabledCount: disabledServiceIds.length, useInsurance: !!useInsurance, useReceipt: !!useReceipt, useOwnHand: !!useOwnHand, nonCommercial: !!nonCommercial }
    }, now);
  });
  return { preferences: getStoreShippingPreferences({ baseDir, pageId, sellerId }) };
}

// --- 1D. Visão Administrativa Consolidada de Logística por Loja (§8: Administração → Mercado → Lojas → Logística) ---
export function buildAdminStoreLogisticsSummary({ baseDir, state }) {
  const { db } = getShippingDb(baseDir);
  const appSettings = loadSettingsRow(db);
  const targetEnv = appSettings.environment;
  const accById = new Map((state?.accounts || []).map(a => [a.id, a]));
  const allShopPages = (state?.pages || []).filter(p => p.shopEnabled);
  const allOrders = db.prepare('SELECT id, page_id, seller_id, status FROM shipping_orders').all();
  const addrCounts = db.prepare('SELECT page_id, seller_id, COUNT(*) AS c FROM shipping_seller_addresses WHERE active = 1 GROUP BY page_id, seller_id').all();

  const stores = allShopPages.map(pg => {
    const owner = accById.get(pg.ownerId);
    const pageStatus = pg.status || 'aprovada';
    const pageApproved = pageStatus === 'aprovada' && !pg.blocked && !pg.suspended;
    const commercialStatus = pg.store?.commercialStatus || 'nao_solicitada';
    const commercialApproved = commercialStatus === 'aprovada';
    const enabledForSale = pageApproved && commercialApproved;
    const integration = getSellerIntegrationSummary({ baseDir, sellerId: pg.ownerId, pageId: pg.id, environment: targetEnv });
    const prefs = getStoreShippingPreferences({ baseDir, pageId: pg.id, sellerId: pg.ownerId });
    const storeOrders = allOrders.filter(o => o.page_id === pg.id || (!o.page_id && o.seller_id === pg.ownerId));
    const pendingCount = storeOrders.filter(o => ['aguardando_preparacao', 'aguardando_etiqueta', 'etiqueta_gerada', 'aguardando_postagem'].includes(o.status)).length;
    const inTransitCount = storeOrders.filter(o => ['postado', 'em_transito', 'saiu_para_entrega', 'tentativa_de_entrega'].includes(o.status)).length;
    const deliveredCount = storeOrders.filter(o => o.status === 'entregue').length;
    const problemCount = storeOrders.filter(o => ['problema_no_envio', 'devolucao'].includes(o.status)).length;
    const addressesCount = addrCounts
      .filter(a => a.page_id === pg.id || (!a.page_id && a.seller_id === pg.ownerId))
      .reduce((s, a) => s + Number(a.c || 0), 0);
    const productsCount = (state?.market || []).filter(m => m.pageId === pg.id && !m.suspended).length;

    return {
      pageId: pg.id,
      storeName: pg.name,
      sellerId: pg.ownerId,
      sellerName: owner?.name || 'Responsável',
      sellerUsername: owner?.username || '',
      pageStatus,
      pageApproved,
      commercialStatus,
      commercialApproved,
      enabledForSale,
      melhorEnvioStatus: integration.status,
      melhorEnvioConnected: integration.connected,
      melhorEnvioAccount: [integration.providerUserName, integration.providerUserEmail].filter(Boolean).join(' · '),
      melhorEnvioConnectedAt: integration.connectedAt,
      melhorEnvioExpiresAt: integration.expiresAt,
      melhorEnvioLastError: integration.lastError || '',
      extraHandlingDays: prefs.extraHandlingDays,
      addressesCount,
      productsCount,
      ordersTotal: storeOrders.length,
      pendingCount,
      inTransitCount,
      deliveredCount,
      problemCount
    };
  });

  const kpis = {
    storesTotal: stores.length,
    storesApproved: stores.filter(s => s.pageApproved).length,
    storesEnabledForSale: stores.filter(s => s.enabledForSale).length,
    storesConnected: stores.filter(s => s.melhorEnvioConnected).length,
    storesWithoutIntegration: stores.filter(s => s.melhorEnvioStatus === 'disconnected').length,
    storesWithError: stores.filter(s => ['error', 'token_expired'].includes(s.melhorEnvioStatus)).length,
    pendingShipment: allOrders.filter(o => ['aguardando_preparacao', 'aguardando_etiqueta', 'etiqueta_gerada', 'aguardando_postagem'].includes(o.status)).length,
    inTransit: allOrders.filter(o => ['postado', 'em_transito', 'saiu_para_entrega', 'tentativa_de_entrega'].includes(o.status)).length,
    delivered: allOrders.filter(o => o.status === 'entregue').length,
    problems: allOrders.filter(o => ['problema_no_envio', 'devolucao'].includes(o.status)).length
  };

  return { environment: targetEnv, kpis, stores };
}

export function listAllSellerIntegrations({ baseDir, state }) {
  const { db } = getShippingDb(baseDir);
  const appSettings = loadSettingsRow(db);
  const rows = db.prepare('SELECT * FROM shipping_seller_integrations ORDER BY updated_at DESC LIMIT 300').all();
  const accById = new Map((state?.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state?.pages || []).map(p => [p.id, p]));
  const pagesByOwner = new Map();
  for (const p of (state?.pages || [])) {
    if (p.shopEnabled && p.ownerId && !pagesByOwner.has(p.ownerId)) pagesByOwner.set(p.ownerId, p);
  }
  return rows.map(r => {
    const acc = accById.get(r.seller_id);
    const pg = (r.page_id ? pagesById.get(r.page_id) : null) || pagesByOwner.get(r.seller_id) || null;
    return {
      ...sanitizeSellerIntegrationRow(r, appSettings, r.seller_id),
      sellerName: acc?.name || r.provider_user_name || 'Vendedor',
      sellerUsername: acc?.username || '',
      storeName: pg?.name || ''
    };
  });
}

async function fetchOptionalSellerMetadata({ environment, accessToken, userAgentEmail, fetchImpl }) {
  let profile = null;
  let carriers = null;
  try {
    profile = await getMelhorEnvioProfile({ environment, accessToken, userAgentEmail, fetchImpl });
  } catch {}
  try {
    carriers = await getMelhorEnvioCompanies({ environment, accessToken, userAgentEmail, fetchImpl });
  } catch {}
  return { profile, carriers };
}

export function startSellerOAuthFlow({ baseDir, state, account, pageId = '', origin = '', env = process.env, now = Date.now() }) {
  const { sellerId, pageId: resolvedPageId, storeName } = resolveSellerOwnerId(state, account, pageId, env);
  const { db } = getShippingDb(baseDir);
  const appRow = loadSettingsRow(db);
  const appCreds = decodeCredentials(appRow);
  if (!appRow.client_id || !appCreds.clientSecret) {
    fail(503, 'O aplicativo Melhor Envio da plataforma Etnias ainda não foi configurado pela administração.');
  }
  const redirectUri = appRow.redirect_uri || (origin ? `${origin.replace(/\/+$/, '')}/api/shipping/oauth/callback` : '');
  if (!redirectUri) {
    fail(503, 'A URL de callback OAuth do Melhor Envio ainda não foi configurada na plataforma.');
  }

  const oauthState = randomBytes(24).toString('hex');
  withShippingTx(db, () => {
    db.prepare('DELETE FROM shipping_oauth_states WHERE expires_at < ?').run(now);
    db.prepare(`
      INSERT INTO shipping_oauth_states (state_token, scope_type, seller_id, page_id, actor_id, environment, redirect_uri, expires_at, created_at)
      VALUES (?, 'seller', ?, ?, ?, ?, ?, ?, ?)
    `).run(oauthState, sellerId, resolvedPageId, account.id, appRow.environment, redirectUri, now + OAUTH_STATE_TTL_MS, now);
    writeShippingAudit(db, {
      actorId: account.id,
      action: 'shipping.seller_oauth_started',
      entityType: 'shipping_seller_integration',
      entityId: sellerId,
      detail: { pageId: resolvedPageId, storeName, environment: appRow.environment }
    }, now);
  });

  const authorizeUrl = buildAuthorizeUrl({
    environment: appRow.environment,
    clientId: appRow.client_id,
    redirectUri,
    state: oauthState
  });
  return { authorizeUrl, state: oauthState, redirectUri, sellerId, pageId: resolvedPageId, environment: appRow.environment };
}

export async function completeOAuthCallback({ baseDir, code, stateParam, actorId = 'admin_oauth', fetchImpl, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = loadSettingsRow(db);
  const creds = decodeCredentials(row);
  if (!code) fail(400, 'Código de autorização OAuth ausente.');

  const stParam = String(stateParam || '').trim();
  if (!stParam) fail(400, 'Estado OAuth ausente.');

  const stateRow = db.prepare('SELECT * FROM shipping_oauth_states WHERE state_token = ?').get(stParam);
  let scopeType = '';
  let targetSellerId = '';
  let targetPageId = '';
  let targetEnv = row.environment;
  let targetRedirectUri = row.redirect_uri;
  let effectiveActorId = actorId;

  if (stateRow) {
    if (stateRow.expires_at < now) {
      db.prepare('DELETE FROM shipping_oauth_states WHERE state_token = ?').run(stParam);
      fail(400, 'Estado OAuth expirado. Inicie a conexão novamente.');
    }
    scopeType = stateRow.scope_type;
    targetSellerId = stateRow.seller_id || '';
    targetPageId = stateRow.page_id || '';
    targetEnv = stateRow.environment || row.environment;
    targetRedirectUri = stateRow.redirect_uri || row.redirect_uri;
    effectiveActorId = actorId && actorId !== 'admin_oauth' ? actorId : (stateRow.actor_id || 'oauth_callback');
  } else if (row.oauth_state && stParam === row.oauth_state) {
    scopeType = 'central';
  } else {
    fail(400, 'Estado OAuth inválido ou expirado. Inicie a autorização novamente.');
  }

  try {
    const tokens = await exchangeAuthorizationCode({
      environment: targetEnv,
      clientId: row.client_id,
      clientSecret: creds.clientSecret,
      redirectUri: targetRedirectUri,
      code,
      userAgentEmail: row.user_agent_email,
      fetchImpl,
      now
    });

    if (scopeType === 'seller') {
      if (!targetSellerId) fail(400, 'Vendedor responsável pela autorização não identificado.');
      const { profile, carriers } = await fetchOptionalSellerMetadata({
        environment: targetEnv,
        accessToken: tokens.accessToken,
        userAgentEmail: row.user_agent_email,
        fetchImpl
      });
      const encAccess = encryptSensitive(tokens.accessToken);
      const encRefresh = tokens.refreshToken ? encryptSensitive(tokens.refreshToken) : '';
      const existing = db.prepare('SELECT * FROM shipping_seller_integrations WHERE seller_id = ? AND page_id = ? AND environment = ?')
        .get(targetSellerId, targetPageId, targetEnv);
      const integrationId = existing?.id || randomUUID();
      const carriersJson = carriers ? JSON.stringify(carriers) : (existing?.available_carriers_json || '[]');
      const pUserId = profile?.id || existing?.provider_user_id || '';
      const pUserName = profile?.name || existing?.provider_user_name || '';
      const pUserEmail = profile?.email || existing?.provider_user_email || '';

      withShippingTx(db, () => {
        db.prepare('DELETE FROM shipping_oauth_states WHERE state_token = ?').run(stParam);
        if (existing) {
          db.prepare(`
            UPDATE shipping_seller_integrations
            SET encrypted_access_token = ?, encrypted_refresh_token = ?,
                expires_at = ?, refresh_expires_at = ?, status = 'connected',
                provider_user_id = ?, provider_user_name = ?, provider_user_email = ?,
                available_carriers_json = ?, connected_at = COALESCE(connected_at, ?),
                last_error = '', last_sync_at = ?, updated_at = ?
            WHERE id = ?
          `).run(
            encAccess, encRefresh,
            tokens.expiresAt, tokens.refreshExpiresAt,
            pUserId, pUserName, pUserEmail,
            carriersJson, now, now, now, existing.id
          );
        } else {
          db.prepare(`
            INSERT INTO shipping_seller_integrations (
              id, seller_id, page_id, provider, environment,
              encrypted_access_token, encrypted_refresh_token, expires_at, refresh_expires_at,
              status, provider_user_id, provider_user_name, provider_user_email,
              available_carriers_json, connected_at, last_error, last_sync_at, created_at, updated_at
            ) VALUES (?, ?, ?, 'melhor_envio', ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?, ?, '', ?, ?, ?)
          `).run(
            integrationId, targetSellerId, targetPageId, targetEnv,
            encAccess, encRefresh, tokens.expiresAt, tokens.refreshExpiresAt,
            pUserId, pUserName, pUserEmail,
            carriersJson, now, now, now, now
          );
        }
        writeShippingAudit(db, {
          actorId: effectiveActorId,
          action: 'shipping.seller_oauth_connected',
          entityType: 'shipping_seller_integration',
          entityId: targetPageId || targetSellerId,
          detail: { sellerId: targetSellerId, pageId: targetPageId, environment: targetEnv, expiresAt: tokens.expiresAt, hasProfile: !!pUserId }
        }, now);
      });

      const redirectTo = targetPageId
        ? `/paginas/?p=${encodeURIComponent(targetPageId)}&me_connected=1#loja`
        : '/paginas/?scope=mine&me_connected=1';
      return {
        scopeType: 'seller',
        sellerId: targetSellerId,
        pageId: targetPageId,
        integration: getSellerIntegrationSummary({ baseDir, sellerId: targetSellerId, pageId: targetPageId, environment: targetEnv }),
        redirectTo
      };
    }

    // Fluxo administrativo legado da conta central (§7 preservado de forma isolada)
    const nextCreds = {
      ...creds,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      expiresAt: tokens.expiresAt,
      refreshExpiresAt: tokens.refreshExpiresAt,
      obtainedAt: now
    };
    withShippingTx(db, () => {
      if (stateRow) db.prepare('DELETE FROM shipping_oauth_states WHERE state_token = ?').run(stParam);
      saveCredentials(db, nextCreds, {
        integration_status: 'connected',
        oauth_state: '',
        last_error: '',
        last_sync_at: now
      }, now);
      writeShippingAudit(db, {
        actorId: effectiveActorId,
        action: 'shipping.oauth_connected',
        entityType: 'shipping_settings',
        entityId: 'melhor_envio_central',
        detail: { environment: targetEnv, expiresAt: tokens.expiresAt }
      }, now);
    });
    return { scopeType: 'central', settings: sanitizeSettingsRow(loadSettingsRow(db)), redirectTo: '/admin/#entregas' };
  } catch (err) {
    withShippingTx(db, () => {
      if (stateRow) db.prepare('DELETE FROM shipping_oauth_states WHERE state_token = ?').run(stParam);
      if (scopeType === 'seller' && targetSellerId) {
        const ex = db.prepare('SELECT id FROM shipping_seller_integrations WHERE seller_id = ? AND environment = ?')
          .get(targetSellerId, targetEnv);
        if (ex) {
          db.prepare(`UPDATE shipping_seller_integrations SET status = 'error', last_error = ?, updated_at = ? WHERE id = ?`)
            .run(String(err.message || 'Falha OAuth').slice(0, 300), now, ex.id);
        }
        writeShippingAudit(db, {
          actorId: effectiveActorId,
          action: 'shipping.seller_oauth_failed',
          entityType: 'shipping_seller_integration',
          entityId: targetSellerId,
          detail: { error: err.message }
        }, now);
      } else {
        db.prepare(`UPDATE shipping_settings SET integration_status = 'error', last_error = ?, updated_at = ? WHERE id = ?`)
          .run(String(err.message || 'Falha OAuth').slice(0, 300), now, 'melhor_envio_central');
        writeShippingAudit(db, {
          actorId: effectiveActorId,
          action: 'shipping.oauth_failed',
          entityType: 'shipping_settings',
          entityId: 'melhor_envio_central',
          detail: { error: err.message }
        }, now);
      }
    });
    throw err;
  }
}

// Regra crítica §6: obtém e renova EXCLUSIVAMENTE o token da loja/vendedor proprietário.
// NUNCA utiliza automaticamente o token central da Etnias como substituto!
export async function ensureSellerAccessToken({ baseDir, sellerId, pageId = '', forceRefresh = false, actorId = 'system', fetchImpl, now = Date.now() }) {
  if (!sellerId) fail(409, 'Vendedor responsável pela loja não identificado para operação no Melhor Envio.');
  const { db } = getShippingDb(baseDir);
  const appRow = loadSettingsRow(db);
  const appCreds = decodeCredentials(appRow);
  const targetEnv = appRow.environment;
  const intRow = findSellerIntegrationRow(db, { sellerId, pageId, environment: targetEnv });

  if (!intRow || !intRow.encrypted_access_token || intRow.status === 'disconnected') {
    fail(409, 'Esta loja ainda não conectou sua própria conta Melhor Envio. O vendedor deve conectar em Minha Loja → Entregas → Melhor Envio.');
  }

  const accessToken = decryptSensitive(intRow.encrypted_access_token);
  const refreshToken = intRow.encrypted_refresh_token ? decryptSensitive(intRow.encrypted_refresh_token) : '';
  if (!accessToken) {
    fail(409, 'Credencial Melhor Envio desta loja indisponível. Reconecte a conta em Minha Loja → Configurações → Entregas.');
  }

  const needsRefresh = forceRefresh || (intRow.expires_at && (intRow.expires_at - now) < REFRESH_MARGIN_MS);
  if (!needsRefresh) {
    return {
      accessToken,
      environment: targetEnv,
      userAgentEmail: appRow.user_agent_email || 'contato@etnias.site',
      sellerId: intRow.seller_id,
      integration: intRow,
      settings: appRow
    };
  }

  if (!refreshToken || !appRow.client_id || !appCreds.clientSecret) {
    if (intRow.expires_at && intRow.expires_at < now) {
      db.prepare(`UPDATE shipping_seller_integrations SET status = 'token_expired', last_error = ?, updated_at = ? WHERE id = ?`)
        .run('Token do vendedor expirado e sem refresh_token disponível.', now, intRow.id);
      fail(409, 'Token do Melhor Envio desta loja expirou. Reconecte em Minha Loja → Configurações → Entregas → Melhor Envio.');
    }
    return {
      accessToken,
      environment: targetEnv,
      userAgentEmail: appRow.user_agent_email || 'contato@etnias.site',
      sellerId: intRow.seller_id,
      integration: intRow,
      settings: appRow
    };
  }

  try {
    const refreshed = await refreshAccessToken({
      environment: targetEnv,
      clientId: appRow.client_id,
      clientSecret: appCreds.clientSecret,
      refreshToken,
      userAgentEmail: appRow.user_agent_email,
      fetchImpl,
      now
    });
    const encAccess = encryptSensitive(refreshed.accessToken);
    const encRefresh = refreshed.refreshToken ? encryptSensitive(refreshed.refreshToken) : intRow.encrypted_refresh_token;
    withShippingTx(db, () => {
      db.prepare(`
        UPDATE shipping_seller_integrations
        SET encrypted_access_token = ?, encrypted_refresh_token = ?,
            expires_at = ?, refresh_expires_at = ?, status = 'connected',
            last_error = '', last_sync_at = ?, updated_at = ?
        WHERE id = ?
      `).run(encAccess, encRefresh, refreshed.expiresAt, refreshed.refreshExpiresAt, now, now, intRow.id);
      writeShippingAudit(db, {
        actorId,
        action: 'shipping.seller_token_refreshed',
        entityType: 'shipping_seller_integration',
        entityId: intRow.seller_id,
        detail: { environment: targetEnv, expiresAt: refreshed.expiresAt }
      }, now);
    });
    const updatedRow = db.prepare('SELECT * FROM shipping_seller_integrations WHERE id = ?').get(intRow.id);
    return {
      accessToken: refreshed.accessToken,
      environment: targetEnv,
      userAgentEmail: appRow.user_agent_email || 'contato@etnias.site',
      sellerId: updatedRow.seller_id,
      integration: updatedRow,
      settings: appRow
    };
  } catch (err) {
    withShippingTx(db, () => {
      db.prepare(`UPDATE shipping_seller_integrations SET status = 'token_expired', last_error = ?, updated_at = ? WHERE id = ?`)
        .run(String(err.message || 'Erro ao renovar token do vendedor').slice(0, 300), now, intRow.id);
      writeShippingAudit(db, {
        actorId,
        action: 'shipping.seller_token_refresh_failed',
        entityType: 'shipping_seller_integration',
        entityId: intRow.seller_id,
        detail: { error: err.message }
      }, now);
    });
    throw err;
  }
}

export function disconnectSellerIntegration({ baseDir, state, actor, targetSellerId = '', pageId = '', isAdmin = false, env = process.env, now = Date.now() }) {
  let sellerId = '';
  let resolvedPageId = String(pageId || '').trim();
  if (isAdmin) {
    checkAdminPerm(state, actor, 'shipping_settings', env);
    sellerId = String(targetSellerId || '').trim();
    if (!sellerId && resolvedPageId) {
      const pg = (state?.pages || []).find(p => p.id === resolvedPageId);
      if (pg?.ownerId) sellerId = String(pg.ownerId);
    }
    if (!sellerId) fail(400, 'Informe o vendedor (sellerId) ou loja (pageId) a desconectar.');
  } else {
    const res = resolveSellerOwnerId(state, actor, resolvedPageId, env);
    sellerId = res.sellerId;
    resolvedPageId = res.pageId;
  }
  const { db } = getShippingDb(baseDir);
  const appRow = loadSettingsRow(db);
  const existing = findSellerIntegrationRow(db, { sellerId, pageId: resolvedPageId, environment: appRow.environment });

  withShippingTx(db, () => {
    if (resolvedPageId) {
      db.prepare('DELETE FROM shipping_oauth_states WHERE scope_type = ? AND seller_id = ? AND page_id = ?').run('seller', sellerId, resolvedPageId);
    } else {
      db.prepare('DELETE FROM shipping_oauth_states WHERE scope_type = ? AND seller_id = ?').run('seller', sellerId);
    }
    if (existing) {
      // Se existe apenas um registro legado (page_id='') e o vendedor desconectou uma loja específica, cria marcador disconnected para essa loja se for outra loja, ou limpa o existente
      if (resolvedPageId && !existing.page_id) {
        db.prepare(`
          INSERT INTO shipping_seller_integrations (
            id, seller_id, page_id, provider, environment,
            encrypted_access_token, encrypted_refresh_token, status, created_at, updated_at
          ) VALUES (?, ?, ?, 'melhor_envio', ?, '', '', 'disconnected', ?, ?)
          ON CONFLICT(seller_id, page_id, environment) DO UPDATE SET
            encrypted_access_token = '', encrypted_refresh_token = '',
            expires_at = NULL, refresh_expires_at = NULL,
            status = 'disconnected', last_error = '', updated_at = excluded.updated_at
        `).run(randomUUID(), sellerId, resolvedPageId, appRow.environment, now, now);
      } else {
        db.prepare(`
          UPDATE shipping_seller_integrations
          SET encrypted_access_token = '', encrypted_refresh_token = '',
              expires_at = NULL, refresh_expires_at = NULL,
              status = 'disconnected', last_error = '', updated_at = ?
          WHERE id = ?
        `).run(now, existing.id);
      }
    }
    writeShippingAudit(db, {
      actorId: actor.id,
      action: isAdmin ? 'shipping.admin_seller_disconnected' : 'shipping.seller_oauth_disconnected',
      entityType: 'shipping_seller_integration',
      entityId: resolvedPageId || sellerId,
      detail: { sellerId, pageId: resolvedPageId, environment: appRow.environment }
    }, now);
  });

  return { integration: getSellerIntegrationSummary({ baseDir, sellerId, pageId: resolvedPageId, environment: appRow.environment }) };
}

export async function syncSellerMelhorEnvioInfo({ baseDir, state, account, pageId = '', env = process.env, fetchImpl, now = Date.now() }) {
  const { sellerId, pageId: resolvedPageId } = resolveSellerOwnerId(state, account, pageId, env);
  const tokenCtx = await ensureSellerAccessToken({ baseDir, sellerId, pageId: resolvedPageId, actorId: account.id, fetchImpl, now });
  const { db } = getShippingDb(baseDir);

  let balance = null;
  try {
    balance = await getMelhorEnvioBalance({
      environment: tokenCtx.environment,
      accessToken: tokenCtx.accessToken,
      userAgentEmail: tokenCtx.userAgentEmail,
      fetchImpl
    });
  } catch {}

  const { profile, carriers } = await fetchOptionalSellerMetadata({
    environment: tokenCtx.environment,
    accessToken: tokenCtx.accessToken,
    userAgentEmail: tokenCtx.userAgentEmail,
    fetchImpl
  });

  withShippingTx(db, () => {
    db.prepare(`
      UPDATE shipping_seller_integrations
      SET provider_user_id = COALESCE(NULLIF(?, ''), provider_user_id),
          provider_user_name = COALESCE(NULLIF(?, ''), provider_user_name),
          provider_user_email = COALESCE(NULLIF(?, ''), provider_user_email),
          available_carriers_json = COALESCE(?, available_carriers_json),
          last_sync_at = ?, updated_at = ?
      WHERE id = ?
    `).run(
      profile?.id || '',
      profile?.name || '',
      profile?.email || '',
      carriers ? JSON.stringify(carriers) : null,
      now,
      now,
      tokenCtx.integration.id
    );
  });

  return {
    integration: getSellerIntegrationSummary({ baseDir, sellerId, pageId: resolvedPageId, environment: tokenCtx.environment }),
    balance
  };
}

// Migração explícita (admin-only §7): copia a conta administrativa legada da Etnias para uma loja específica
// sem jamais usar a conta central como fallback automático para outros vendedores.
export async function migrateCentralTokenToSeller({ baseDir, state, actor, targetSellerId = '', pageId = '', env = process.env, fetchImpl, now = Date.now() }) {
  checkAdminPerm(state, actor, 'shipping_settings', env);
  const { db } = getShippingDb(baseDir);
  const appRow = loadSettingsRow(db);
  const creds = decodeCredentials(appRow);
  if (!creds.accessToken) {
    fail(400, 'Não há token legado configurado na conta administrativa para migrar.');
  }
  let sellerId = String(targetSellerId || '').trim();
  let resolvedPageId = String(pageId || '').trim();
  if (resolvedPageId) {
    const pg = (state?.pages || []).find(p => p.id === resolvedPageId);
    if (!pg) fail(404, 'Loja de destino não encontrada.');
    sellerId = String(pg.ownerId);
  }
  if (!sellerId) sellerId = String(actor.id);

  const { profile, carriers } = await fetchOptionalSellerMetadata({
    environment: appRow.environment,
    accessToken: creds.accessToken,
    userAgentEmail: appRow.user_agent_email,
    fetchImpl
  });

  const encAccess = encryptSensitive(creds.accessToken);
  const encRefresh = creds.refreshToken ? encryptSensitive(creds.refreshToken) : '';
  const existing = db.prepare('SELECT * FROM shipping_seller_integrations WHERE seller_id = ? AND page_id = ? AND environment = ?')
    .get(sellerId, resolvedPageId, appRow.environment);

  withShippingTx(db, () => {
    if (existing) {
      db.prepare(`
        UPDATE shipping_seller_integrations
        SET page_id = COALESCE(NULLIF(?, ''), page_id),
            encrypted_access_token = ?, encrypted_refresh_token = ?,
            expires_at = ?, refresh_expires_at = ?, status = 'connected',
            provider_user_id = COALESCE(NULLIF(?, ''), provider_user_id),
            provider_user_name = COALESCE(NULLIF(?, ''), provider_user_name),
            provider_user_email = COALESCE(NULLIF(?, ''), provider_user_email),
            available_carriers_json = COALESCE(?, available_carriers_json),
            connected_at = COALESCE(connected_at, ?),
            last_error = '', last_sync_at = ?, updated_at = ?
        WHERE id = ?
      `).run(
        resolvedPageId, encAccess, encRefresh,
        creds.expiresAt || null, creds.refreshExpiresAt || null,
        profile?.id || '', profile?.name || '', profile?.email || '',
        carriers ? JSON.stringify(carriers) : null,
        now, now, now, existing.id
      );
    } else {
      db.prepare(`
        INSERT INTO shipping_seller_integrations (
          id, seller_id, page_id, provider, environment,
          encrypted_access_token, encrypted_refresh_token, expires_at, refresh_expires_at,
          status, provider_user_id, provider_user_name, provider_user_email,
          available_carriers_json, connected_at, last_error, last_sync_at, created_at, updated_at
        ) VALUES (?, ?, ?, 'melhor_envio', ?, ?, ?, ?, ?, 'connected', ?, ?, ?, ?, ?, '', ?, ?, ?)
      `).run(
        randomUUID(), sellerId, resolvedPageId, appRow.environment,
        encAccess, encRefresh, creds.expiresAt || null, creds.refreshExpiresAt || null,
        profile?.id || '', profile?.name || '', profile?.email || '',
        carriers ? JSON.stringify(carriers) : '[]',
        now, now, now, now
      );
    }
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.central_token_migrated_to_seller',
      entityType: 'shipping_seller_integration',
      entityId: sellerId,
      detail: { pageId: resolvedPageId, environment: appRow.environment }
    }, now);
  });

  return { sellerId, integration: getSellerIntegrationSummary({ baseDir, sellerId, environment: appRow.environment }) };
}

export async function ensureValidAccessToken({ baseDir, forceRefresh = false, actorId = 'system', fetchImpl, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = loadSettingsRow(db);
  const creds = decodeCredentials(row);
  if (!creds.accessToken) {
    fail(503, 'Integração com Melhor Envio ainda não está autorizada. Conecte a conta central na Maloca dos Caciques → Etnias Entregas.');
  }
  const needsRefresh = forceRefresh || (creds.expiresAt && (creds.expiresAt - now) < REFRESH_MARGIN_MS);
  if (!needsRefresh) {
    return { accessToken: creds.accessToken, environment: row.environment, userAgentEmail: row.user_agent_email, settings: row };
  }
  if (!creds.refreshToken || !row.client_id || !creds.clientSecret) {
    if (creds.expiresAt && creds.expiresAt < now) {
      db.prepare(`UPDATE shipping_settings SET integration_status = 'token_expired', last_error = ?, updated_at = ? WHERE id = ?`)
        .run('Token expirado e sem refresh_token disponível para renovação automática.', now, 'melhor_envio_central');
      fail(503, 'Token do Melhor Envio expirado. Reconecte a integração na Maloca dos Caciques.');
    }
    return { accessToken: creds.accessToken, environment: row.environment, userAgentEmail: row.user_agent_email, settings: row };
  }

  try {
    const refreshed = await refreshAccessToken({
      environment: row.environment,
      clientId: row.client_id,
      clientSecret: creds.clientSecret,
      refreshToken: creds.refreshToken,
      userAgentEmail: row.user_agent_email,
      fetchImpl,
      now
    });
    const nextCreds = {
      ...creds,
      accessToken: refreshed.accessToken,
      refreshToken: refreshed.refreshToken,
      expiresAt: refreshed.expiresAt,
      refreshExpiresAt: refreshed.refreshExpiresAt,
      obtainedAt: now
    };
    withShippingTx(db, () => {
      saveCredentials(db, nextCreds, {
        integration_status: 'connected',
        last_error: '',
        last_sync_at: now
      }, now);
      writeShippingAudit(db, {
        actorId,
        action: 'shipping.token_refreshed',
        entityType: 'shipping_settings',
        entityId: 'melhor_envio_central',
        detail: { environment: row.environment, expiresAt: refreshed.expiresAt }
      }, now);
    });
    return { accessToken: refreshed.accessToken, environment: row.environment, userAgentEmail: row.user_agent_email, settings: loadSettingsRow(db) };
  } catch (err) {
    withShippingTx(db, () => {
      db.prepare(`UPDATE shipping_settings SET integration_status = 'token_expired', last_error = ?, updated_at = ? WHERE id = ?`)
        .run(String(err.message || 'Erro ao renovar token').slice(0, 300), now, 'melhor_envio_central');
      writeShippingAudit(db, {
        actorId,
        action: 'shipping.token_refresh_failed',
        entityType: 'shipping_settings',
        entityId: 'melhor_envio_central',
        detail: { error: err.message }
      }, now);
    });
    throw err;
  }
}

export function disconnectIntegration({ baseDir, state, actor, env = process.env, now = Date.now() }) {
  checkAdminPerm(state, actor, 'shipping_settings', env);
  const { db } = getShippingDb(baseDir);
  const row = loadSettingsRow(db);
  const creds = decodeCredentials(row);
  delete creds.accessToken;
  delete creds.refreshToken;
  delete creds.expiresAt;
  delete creds.refreshExpiresAt;
  withShippingTx(db, () => {
    saveCredentials(db, creds, { integration_status: 'disconnected', oauth_state: '', last_error: '' }, now);
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.oauth_disconnected',
      entityType: 'shipping_settings',
      entityId: 'melhor_envio_central',
      detail: {}
    }, now);
  });
  return { settings: sanitizeSettingsRow(loadSettingsRow(db)) };
}

// --- 2. Endereços de Origem dos Vendedores (§4.2) ---
function canManageStore(state, account, pageId, env = process.env) {
  if (!account) return false;
  if (hasPerm(state, account, 'shipping_manage', env)) return true;
  if (!pageId) return true;
  const pg = (state.pages || []).find(p => p.id === pageId);
  if (!pg) return false;
  return ['owner', 'admin'].includes(pageRole(pg, account));
}

function formatAddressRow(row, includePrivate = false) {
  if (!row) return null;
  const base = {
    id: row.id,
    sellerId: row.seller_id,
    pageId: row.page_id || '',
    addressName: row.address_name,
    senderName: row.sender_name,
    phone: row.phone || '',
    email: row.email || '',
    postalCode: formatCep(row.postal_code),
    postalCodeDigits: row.postal_code,
    street: row.street,
    number: row.number,
    complement: row.complement || '',
    neighborhood: row.neighborhood || '',
    city: row.city,
    state: row.state,
    documentMasked: row.document_masked || '',
    isDefault: !!row.is_default,
    active: !!row.active,
    createdAt: row.created_at
  };
  if (includePrivate) {
    let fiscal = {};
    try { fiscal = JSON.parse(decryptSensitive(row.document_reference) || '{}'); } catch {}
    base.document = fiscal.document || '';
    base.stateRegistration = fiscal.stateRegistration || '';
    base.economicActivityCode = fiscal.economicActivityCode || '';
  }
  return base;
}

export function listSellerAddresses({ baseDir, sellerId, pageId = '', activeOnly = false }) {
  const { db } = getShippingDb(baseDir);
  const where = ['seller_id = ?'];
  const params = [String(sellerId)];
  if (pageId) { where.push('page_id = ?'); params.push(String(pageId)); }
  if (activeOnly) where.push('active = 1');
  const rows = db.prepare(`SELECT * FROM shipping_seller_addresses WHERE ${where.join(' AND ')} ORDER BY is_default DESC, created_at DESC`).all(...params);
  return rows.map(r => formatAddressRow(r, false));
}

export function listAddressesForStoreIds({ baseDir, sellerId, pageIds = [] }) {
  const { db } = getShippingDb(baseDir);
  const pIds = (pageIds || []).filter(Boolean).map(String);
  let rows;
  if (pIds.length) {
    const placeholders = pIds.map(() => '?').join(',');
    rows = db.prepare(`
      SELECT * FROM shipping_seller_addresses
      WHERE (seller_id = ? OR page_id IN (${placeholders}))
      ORDER BY is_default DESC, active DESC, created_at DESC
    `).all(String(sellerId), ...pIds);
  } else {
    rows = db.prepare(`
      SELECT * FROM shipping_seller_addresses
      WHERE seller_id = ?
      ORDER BY is_default DESC, active DESC, created_at DESC
    `).all(String(sellerId));
  }
  return rows.map(r => formatAddressRow(r, false));
}

export function saveSellerAddress({ baseDir, state, account, body, env = process.env, now = Date.now() }) {
  if (!account) fail(401, 'Entre para cadastrar endereços de envio.');
  const pageId = clean(String(body.pageId || ''), 80, false);
  if (pageId && !canManageStore(state, account, pageId, env)) {
    fail(403, 'Somente o responsável pela loja pode gerenciar endereços de envio.');
  }

  const addressName = clean(body.addressName || '', 80, true, 'nome do endereço de origem (ex.: Atelier Belém)');
  const senderName = clean(body.senderName || account.name || '', 120, true, 'nome do remetente');
  const postalCode = cleanCep(body.postalCode || body.cep, true);
  const street = clean(body.street || '', 140, true, 'logradouro (rua/avenida)');
  const number = clean(body.number || '', 24, true, 'número');
  const complement = clean(body.complement || '', 80, false, 'complemento');
  const neighborhood = clean(body.neighborhood || '', 80, false, 'bairro');
  const city = clean(body.city || '', 80, true, 'cidade');
  const st = clean(String(body.state || body.uf || ''), 2, true, 'estado (UF)').toUpperCase();
  if (!VALID_UFS.has(st)) fail(400, 'Selecione uma sigla de estado (UF) válida.');
  const phone = clean(body.phone || account.phone || '', 30, true, 'telefone de contato');
  if (phone.replace(/\D/g, '').length < 8) fail(400, 'Informe um telefone de contato válido com DDD.');
  const email = clean(body.email || account.googleKey || '', 120, false, 'e-mail');

  const docDigits = String(body.document || body.cpfCnpj || '').replace(/\D/g, '');
  if (docDigits && docDigits.length !== 11 && docDigits.length !== 14) {
    fail(400, 'Informe um CPF (11 dígitos) ou CNPJ (14 dígitos) válido.');
  }
  const stateRegistration = clean(body.stateRegistration || '', 40, false);
  const economicActivityCode = clean(body.economicActivityCode || '', 40, false);

  const { db } = getShippingDb(baseDir);
  const editing = body.id ? db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(String(body.id)) : null;
  if (editing) {
    const canEdit = editing.seller_id === account.id || (editing.page_id && canManageStore(state, account, editing.page_id, env));
    if (!canEdit) fail(403, 'Sem permissão para editar este endereço.');
  }

  // Preserva documento criptografado anterior se não reenviado na edição
  let finalDocDigits = docDigits;
  let finalFiscal = { document: docDigits, stateRegistration, economicActivityCode };
  if (editing && !docDigits && editing.document_reference) {
    try {
      const prev = JSON.parse(decryptSensitive(editing.document_reference) || '{}');
      finalDocDigits = prev.document || '';
      finalFiscal = {
        document: finalDocDigits,
        stateRegistration: stateRegistration || prev.stateRegistration || '',
        economicActivityCode: economicActivityCode || prev.economicActivityCode || ''
      };
    } catch {}
  }
  if (!finalDocDigits) fail(400, 'Informe o CPF ou CNPJ do remetente para emissão da etiqueta/declaração de conteúdo.');

  const encDoc = encryptSensitive(JSON.stringify(finalFiscal));
  const maskedDoc = maskDocument(finalDocDigits);
  const id = editing ? editing.id : randomUUID();
  const isDefault = body.isDefault ? 1 : (editing ? editing.is_default : 0);

  const saved = withShippingTx(db, () => {
    const existingCount = db.prepare('SELECT COUNT(*) AS c FROM shipping_seller_addresses WHERE seller_id = ? AND page_id = ? AND active = 1').get(account.id, pageId).c;
    const effDefault = (isDefault || existingCount === 0) ? 1 : 0;
    if (effDefault) {
      db.prepare('UPDATE shipping_seller_addresses SET is_default = 0 WHERE seller_id = ? AND page_id = ?').run(account.id, pageId);
    }
    if (editing) {
      db.prepare(`
        UPDATE shipping_seller_addresses
        SET address_name = ?, sender_name = ?, phone = ?, email = ?, postal_code = ?, street = ?, number = ?,
            complement = ?, neighborhood = ?, city = ?, state = ?, document_reference = ?, document_masked = ?,
            is_default = ?, active = 1, updated_at = ?
        WHERE id = ?
      `).run(addressName, senderName, phone, email, postalCode, street, number, complement, neighborhood, city, st, encDoc, maskedDoc, effDefault, now, id);
    } else {
      db.prepare(`
        INSERT INTO shipping_seller_addresses (
          id, seller_id, page_id, address_name, sender_name, phone, email, postal_code, street, number,
          complement, neighborhood, city, state, document_reference, document_masked, is_default, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)
      `).run(id, account.id, pageId, addressName, senderName, phone, email, postalCode, street, number, complement, neighborhood, city, st, encDoc, maskedDoc, effDefault, now, now);
    }
    writeShippingAudit(db, {
      actorId: account.id,
      action: editing ? 'shipping.address_updated' : 'shipping.address_created',
      entityType: 'shipping_seller_address',
      entityId: id,
      detail: { pageId, addressName, postalCode, city, state: st }
    }, now);
    return db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(id);
  });

  return { address: formatAddressRow(saved, false) };
}

export function toggleSellerAddress({ baseDir, state, account, body, env = process.env, now = Date.now() }) {
  if (!account) fail(401, 'Entre para gerenciar endereços.');
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(String(body.id || ''));
  if (!row) fail(404, 'Endereço não encontrado.');
  const ok = row.seller_id === account.id || (row.page_id && canManageStore(state, account, row.page_id, env));
  if (!ok) fail(403, 'Sem permissão para alterar este endereço.');

  const updated = withShippingTx(db, () => {
    if (body.setDefault) {
      db.prepare('UPDATE shipping_seller_addresses SET is_default = 0 WHERE seller_id = ? AND page_id = ?').run(row.seller_id, row.page_id);
      db.prepare('UPDATE shipping_seller_addresses SET is_default = 1, active = 1, updated_at = ? WHERE id = ?').run(now, row.id);
    } else {
      const nextActive = body.active !== undefined ? (body.active ? 1 : 0) : (row.active ? 0 : 1);
      db.prepare('UPDATE shipping_seller_addresses SET active = ?, updated_at = ? WHERE id = ?').run(nextActive, now, row.id);
    }
    writeShippingAudit(db, {
      actorId: account.id,
      action: body.setDefault ? 'shipping.address_set_default' : 'shipping.address_toggled',
      entityType: 'shipping_seller_address',
      entityId: row.id,
      detail: { setDefault: !!body.setDefault }
    }, now);
    return db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(row.id);
  });
  return { address: formatAddressRow(updated, false) };
}

// --- 3. Peso e Dimensões dos Produtos (§4.1) ---
export function upsertProductPackage({ baseDir, productId, sellerId, pageId = '', pkg = {}, now = Date.now() }) {
  if (!productId) fail(400, 'Produto obrigatório.');
  const { db } = getShippingDb(baseDir);
  const isPhysical = pkg.isPhysical !== false ? 1 : 0;
  const weight = Number(String(pkg.weight ?? '').replace(',', '.'));
  const height = Number(String(pkg.height ?? '').replace(',', '.'));
  const width = Number(String(pkg.width ?? '').replace(',', '.'));
  const length = Number(String(pkg.length ?? '').replace(',', '.'));
  const declared = Number(String(pkg.declaredValue ?? pkg.declared_value ?? '').replace(',', '.'));
  const originAddressId = String(pkg.originAddressId || pkg.origin_address_id || '').trim() || null;

  if (isPhysical) {
    if (!Number.isFinite(weight) || weight <= 0 || weight > 300) fail(400, 'Informe um peso válido da embalagem em kg (ex.: 0.500).');
    if (!Number.isFinite(height) || height < 1 || height > 200) fail(400, 'Informe a altura da embalagem em cm (entre 1 e 200 cm).');
    if (!Number.isFinite(width) || width < 1 || width > 200) fail(400, 'Informe a largura da embalagem em cm (entre 1 e 200 cm).');
    if (!Number.isFinite(length) || length < 1 || length > 200) fail(400, 'Informe o comprimento da embalagem em cm (entre 1 e 200 cm).');
  }
  if (originAddressId) {
    const addr = db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ? AND active = 1').get(originAddressId);
    if (!addr) fail(400, 'Endereço de origem selecionado não está ativo.');
    if (addr.seller_id !== String(sellerId) && (!pageId || addr.page_id !== String(pageId))) {
      fail(403, 'Endereço de origem não pertence a esta loja/vendedor.');
    }
  }

  const wStr = formatDecimalFixed(Math.max(0, weight || 0), 3);
  const hStr = formatDecimalFixed(Math.max(0, height || 0), 2);
  const wiStr = formatDecimalFixed(Math.max(0, width || 0), 2);
  const lStr = formatDecimalFixed(Math.max(0, length || 0), 2);
  const dvStr = formatDecimalFixed(Math.max(0, Number.isFinite(declared) ? declared : 0), 2);

  const existing = db.prepare('SELECT id FROM shipping_packages WHERE product_id = ?').get(String(productId));
  const id = existing ? existing.id : randomUUID();

  withShippingTx(db, () => {
    if (existing) {
      db.prepare(`
        UPDATE shipping_packages
        SET seller_id = ?, page_id = ?, origin_address_id = ?, weight = ?, height = ?, width = ?, length = ?, declared_value = ?, is_physical = ?, updated_at = ?
        WHERE product_id = ?
      `).run(String(sellerId), String(pageId || ''), originAddressId, wStr, hStr, wiStr, lStr, dvStr, isPhysical, now, String(productId));
    } else {
      db.prepare(`
        INSERT INTO shipping_packages (id, product_id, seller_id, page_id, origin_address_id, weight, height, width, length, declared_value, is_physical, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, String(productId), String(sellerId), String(pageId || ''), originAddressId, wStr, hStr, wiStr, lStr, dvStr, isPhysical, now);
    }
  });

  return getProductPackage({ baseDir, productId });
}

export function getProductPackage({ baseDir, productId }) {
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_packages WHERE product_id = ?').get(String(productId || ''));
  if (!row) return null;
  return {
    id: row.id,
    productId: row.product_id,
    sellerId: row.seller_id,
    pageId: row.page_id || '',
    originAddressId: row.origin_address_id || '',
    weight: Number(row.weight),
    height: Number(row.height),
    width: Number(row.width),
    length: Number(row.length),
    declaredValue: Number(row.declared_value),
    isPhysical: !!row.is_physical,
    updatedAt: row.updated_at
  };
}

export function getPackagesMap(baseDir) {
  const { db } = getShippingDb(baseDir);
  const rows = db.prepare('SELECT * FROM shipping_packages').all();
  const map = new Map();
  for (const row of rows) {
    map.set(row.product_id, {
      id: row.id,
      productId: row.product_id,
      sellerId: row.seller_id,
      pageId: row.page_id || '',
      originAddressId: row.origin_address_id || '',
      weight: Number(row.weight),
      height: Number(row.height),
      width: Number(row.width),
      length: Number(row.length),
      declaredValue: Number(row.declared_value),
      isPhysical: !!row.is_physical,
      ready: !!row.is_physical && Number(row.weight) > 0 && Number(row.height) >= 1 && Number(row.width) >= 1 && Number(row.length) >= 1
    });
  }
  return map;
}

function resolveOriginAddressForProduct(db, prod, pkg) {
  if (pkg?.originAddressId) {
    const exact = db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ? AND active = 1').get(pkg.originAddressId);
    if (exact) return exact;
  }
  if (prod.pageId) {
    const byPage = db.prepare('SELECT * FROM shipping_seller_addresses WHERE page_id = ? AND active = 1 ORDER BY is_default DESC, created_at ASC LIMIT 1').get(prod.pageId);
    if (byPage) return byPage;
  }
  return db.prepare('SELECT * FROM shipping_seller_addresses WHERE seller_id = ? AND active = 1 ORDER BY is_default DESC, created_at ASC LIMIT 1').get(prod.sellerId) || null;
}

// --- 4. Cotação em Tempo Real e Agrupamento Multi-Vendedor / Multi-Origem (§5, §6) ---
export async function quoteProductShipping({ baseDir, state, productId, destinationCep, quantity = 1, fetchImpl, now = Date.now() }) {
  const destCep = cleanCep(destinationCep, true);
  const qty = Math.max(1, Math.min(99, Math.trunc(Number(quantity) || 1)));
  const prod = (state.market || []).find(m => m.id === String(productId || '') && !m.suspended);
  if (!prod) fail(404, 'Produto não encontrado.');

  const res = await quoteCartShipments({
    baseDir,
    state,
    items: [{ productId: prod.id, qty }],
    destinationCep: destCep,
    fetchImpl,
    now
  });
  const group = res.groups[0];
  if (!group) fail(400, 'Não foi possível montar o cálculo de envio deste produto.');
  if (group.error) fail(400, group.error);
  return {
    destinationCep: formatCep(destCep),
    origin: group.origin,
    options: group.options,
    group
  };
}

export async function quoteCartShipments({ baseDir, state, items = [], destinationCep, fetchImpl, now = Date.now() }) {
  const destCep = cleanCep(destinationCep, true);
  if (!Array.isArray(items) || !items.length) fail(400, 'Informe ao menos um produto para calcular o frete.');

  const { db } = getShippingDb(baseDir);
  const pkgMap = getPackagesMap(baseDir);
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const accById = new Map((state.accounts || []).map(a => [a.id, a]));

  // Agrupamento obrigatório por Vendedor + Loja + Endereço de Origem (§6)
  const groupMap = new Map();

  for (const rawItem of items) {
    const prod = (state.market || []).find(m => m.id === String(rawItem.productId || '') && !m.suspended);
    if (!prod) fail(404, 'Um dos produtos selecionados não está mais disponível.');
    const qty = Math.max(1, Math.min(99, Math.trunc(Number(rawItem.qty || 1))));
    const pkg = pkgMap.get(prod.id);
    const pg = prod.pageId ? pagesById.get(prod.pageId) : null;
    const sellerAcc = accById.get(prod.sellerId);
    const storeName = pg?.name || sellerAcc?.name || 'Vendedor da comunidade';

    // Verifica dados logísticos obrigatórios (§4.1)
    if (pkg && !pkg.isPhysical) {
      continue; // item digital/serviço não precisa de frete físico
    }
    const originRow = resolveOriginAddressForProduct(db, prod, pkg);
    const missingReason = !pkg || !(pkg.weight > 0 && pkg.height >= 1 && pkg.width >= 1 && pkg.length >= 1)
      ? `O produto "${prod.title}" ainda não possui peso e dimensões de embalagem cadastrados pela loja.`
      : !originRow
        ? `A loja "${storeName}" ainda não cadastrou um endereço de origem em Minha Loja → Configurações → Entregas.`
        : '';

    const originId = originRow?.id || `missing:${prod.sellerId}:${prod.pageId || ''}`;
    const groupKey = `${prod.sellerId}::${prod.pageId || ''}::${originId}`;
    const tokenOwnerSellerId = String(pg?.ownerId || prod.sellerId || '');

    if (!groupMap.has(groupKey)) {
      groupMap.set(groupKey, {
        groupKey,
        sellerId: prod.sellerId,
        tokenOwnerSellerId,
        pageId: prod.pageId || '',
        storeName,
        originAddressId: originRow?.id || '',
        origin: originRow ? {
          id: originRow.id,
          addressName: originRow.address_name,
          city: originRow.city,
          state: originRow.state,
          postalCode: formatCep(originRow.postal_code),
          postalCodeDigits: originRow.postal_code
        } : null,
        items: [],
        missingReasons: []
      });
    }

    const grp = groupMap.get(groupKey);
    if (missingReason) grp.missingReasons.push(missingReason);

    const chosenVar = rawItem.variationId ? (prod.variations || []).find(v => v.id === rawItem.variationId) : null;
    const unitCents = (chosenVar && Number(chosenVar.priceCents) > 0)
      ? Number(chosenVar.priceCents)
      : (Number(prod.promoPriceCents) > 0 ? Number(prod.promoPriceCents) : Number(prod.priceCents || 0));
    const insuranceVal = pkg?.declaredValue > 0 ? pkg.declaredValue : Number((unitCents / 100).toFixed(2));

    grp.items.push({
      productId: prod.id,
      variationId: chosenVar?.id || '',
      variationLabel: chosenVar?.label || '',
      title: prod.title,
      qty,
      unitCents,
      weight: pkg?.weight || 0,
      height: pkg?.height || 0,
      width: pkg?.width || 0,
      length: pkg?.length || 0,
      insuranceValue: insuranceVal
    });
  }

  const groups = [];
  const allGroups = [...groupMap.values()];
  // Cache de token isolado por seller_id dentro desta requisição (§6 — NUNCA usa token central como fallback!)
  const sellerTokenCache = new Map();

  let idx = 0;
  for (const grp of allGroups) {
    idx++;
    const label = `Envio ${idx} · ${grp.storeName}${grp.origin ? ` (Origem: ${grp.origin.city}/${grp.origin.state})` : ''}`;
    if (grp.missingReasons.length) {
      groups.push({
        groupKey: grp.groupKey,
        shipmentNumber: idx,
        label,
        sellerId: grp.sellerId,
        pageId: grp.pageId,
        storeName: grp.storeName,
        originAddressId: grp.originAddressId,
        origin: grp.origin,
        items: grp.items,
        options: [],
        error: grp.missingReasons[0]
      });
      continue;
    }

    const ownerKey = grp.tokenOwnerSellerId || grp.sellerId;
    const tokenCacheKey = `${ownerKey}::${grp.pageId || ''}`;
    if (!sellerTokenCache.has(tokenCacheKey)) {
      try {
        const ctx = await ensureSellerAccessToken({ baseDir, sellerId: ownerKey, pageId: grp.pageId || '', fetchImpl, now });
        sellerTokenCache.set(tokenCacheKey, { ok: true, tokenCtx: ctx, error: '' });
      } catch (err) {
        sellerTokenCache.set(tokenCacheKey, {
          ok: false,
          tokenCtx: null,
          error: err.message || `A loja "${grp.storeName}" ainda não conectou sua conta Melhor Envio.`
        });
      }
    }
    const sellerTokenEntry = sellerTokenCache.get(tokenCacheKey);
    if (!sellerTokenEntry.ok || !sellerTokenEntry.tokenCtx) {
      groups.push({
        groupKey: grp.groupKey,
        shipmentNumber: idx,
        label,
        sellerId: grp.sellerId,
        pageId: grp.pageId,
        storeName: grp.storeName,
        originAddressId: grp.originAddressId,
        origin: grp.origin,
        items: grp.items,
        options: [],
        sellerDisconnected: true,
        error: sellerTokenEntry.error
      });
      continue;
    }
    const tokenCtx = sellerTokenEntry.tokenCtx;
    const storePrefs = getStoreShippingPreferences({ baseDir, pageId: grp.pageId || '', sellerId: ownerKey });
    const disabledSet = new Set(storePrefs.disabledServiceIds || []);

    try {
      const rawApiOptions = await calculateFreight({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        fromPostalCode: grp.origin.postalCodeDigits,
        toPostalCode: destCep,
        products: grp.items.map(it => ({
          id: it.productId,
          width: it.width,
          height: it.height,
          length: it.length,
          weight: it.weight,
          insuranceValue: storePrefs.useInsurance ? it.insuranceValue : 0,
          quantity: it.qty
        })),
        options: {
          receipt: !!storePrefs.useReceipt,
          own_hand: !!storePrefs.useOwnHand
        },
        fetchImpl
      });
      // Aplica preferências individuais da loja (§4): filtro de transportadoras/serviços e prazo extra de preparação
      const apiOptions = rawApiOptions
        .filter(o => !disabledSet.has(String(o.serviceId)))
        .map(o => ({
          ...o,
          deliveryTime: Number(o.deliveryTime || 0) + Number(storePrefs.extraHandlingDays || 0),
          extraHandlingDays: Number(storePrefs.extraHandlingDays || 0)
        }));

      const expiresAt = now + QUOTE_TTL_MS;
      const savedOptions = withShippingTx(db, () => {
        const list = [];
        const stmt = db.prepare(`
          INSERT INTO shipping_quotes (
            id, order_id, seller_id, origin_address_id, destination_postal_code,
            service_id, service_name, company_name, price, price_cents, delivery_time,
            quote_payload, expires_at, created_at
          ) VALUES (?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const opt of apiOptions) {
          const qid = randomUUID();
          stmt.run(
            qid,
            grp.sellerId,
            grp.originAddressId,
            destCep,
            opt.serviceId,
            opt.serviceName,
            opt.companyName,
            opt.price,
            opt.priceCents,
            opt.deliveryTime,
            JSON.stringify({ ...opt, groupKey: grp.groupKey, itemsCount: grp.items.length }),
            expiresAt,
            now
          );
          list.push({
            quoteId: qid,
            serviceId: opt.serviceId,
            serviceName: opt.serviceName,
            companyName: opt.companyName,
            companyPicture: opt.companyPicture,
            price: opt.price,
            priceCents: opt.priceCents,
            priceFormatted: formatBRL(opt.priceCents),
            deliveryTime: opt.deliveryTime,
            deliveryLabel: opt.deliveryTime === 1 ? '1 dia útil' : `${opt.deliveryTime} dias úteis`,
            packagesCount: opt.packagesCount,
            expiresAt
          });
        }
        return list;
      });

      groups.push({
        groupKey: grp.groupKey,
        shipmentNumber: idx,
        label,
        sellerId: grp.sellerId,
        pageId: grp.pageId,
        storeName: grp.storeName,
        originAddressId: grp.originAddressId,
        origin: grp.origin,
        items: grp.items,
        options: savedOptions,
        error: savedOptions.length ? '' : 'Nenhuma transportadora disponível para este trajeto e dimensões.'
      });
    } catch (err) {
      groups.push({
        groupKey: grp.groupKey,
        shipmentNumber: idx,
        label,
        sellerId: grp.sellerId,
        pageId: grp.pageId,
        storeName: grp.storeName,
        originAddressId: grp.originAddressId,
        origin: grp.origin,
        items: grp.items,
        options: [],
        error: err.message || 'Erro ao consultar frete no Melhor Envio.'
      });
    }
  }

  return {
    destinationCep: formatCep(destCep),
    groups
  };
}

// --- 5. Validação de Cotações e Criação de Envios no Checkout do Mercado (§6, §7) ---
export function validateSelectedQuotesForOrder({ baseDir, sellerId, pageId = '', destinationCep, selectedQuotes = [], now = Date.now() }) {
  const destCep = cleanCep(destinationCep, true);
  const { db } = getShippingDb(baseDir);
  const out = [];
  for (const qRef of selectedQuotes) {
    const qid = String(qRef?.quoteId || qRef || '').trim();
    if (!qid) continue;
    const row = db.prepare('SELECT * FROM shipping_quotes WHERE id = ?').get(qid);
    if (!row) fail(400, 'Cotação de frete não encontrada. Calcule o frete novamente antes de finalizar.');
    if (row.seller_id !== String(sellerId)) fail(400, 'Cotação de frete não corresponde ao vendedor deste pedido.');
    if (pageId && row.page_id && row.page_id !== String(pageId)) fail(400, 'Cotação de frete não corresponde à loja deste pedido.');
    if (row.destination_postal_code !== destCep) fail(400, 'O CEP de entrega foi alterado. Recalcule o frete antes de finalizar.');
    if (row.expires_at < now) fail(409, 'A cotação de frete expirou. Calcule o frete novamente.');
    out.push(row);
  }
  return out;
}

export function createOrderShipments({
  baseDir,
  orderId,
  buyerId,
  sellerId,
  pageId = '',
  paymentId = '',
  buyerInfo = {},
  shipments = [], // [{ quoteRow, groupKey, items, packages }]
  now = Date.now()
}) {
  if (!shipments.length) return [];
  const { db } = getShippingDb(baseDir);
  const destId = `buyer:${buyerId}:${String(buyerInfo.cep || '').replace(/\D/g, '')}`;
  const created = withShippingTx(db, () => {
    const list = [];
    for (const sh of shipments) {
      const q = sh.quoteRow;
      const shipId = randomUUID();
      const idem = `ship:${orderId}:${sh.groupKey || q.origin_address_id}:${q.service_id}`;
      const existing = db.prepare('SELECT * FROM shipping_orders WHERE idempotency_key = ?').get(idem);
      if (existing) {
        list.push(formatShippingOrder(db, existing));
        continue;
      }
      db.prepare(`
        INSERT INTO shipping_orders (
          id, order_id, shipment_group_key, seller_id, buyer_id, page_id, provider,
          service_id, service_name, company_name, origin_address_id, destination_address_id,
          destination_snapshot_json, items_snapshot_json, packages_json,
          freight_amount, freight_amount_cents, label_cost, label_cost_cents,
          status, tracking_code, estimated_delivery_days, quote_id, idempotency_key,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'melhor_envio', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '0.00', 0, 'aguardando_pagamento', '', ?, ?, ?, ?, ?)
      `).run(
        shipId,
        String(orderId),
        String(sh.groupKey || ''),
        String(sellerId),
        String(buyerId),
        String(pageId || ''),
        String(q.service_id),
        String(q.service_name || ''),
        String(q.company_name || ''),
        String(q.origin_address_id || ''),
        destId,
        JSON.stringify(buyerInfo || {}),
        JSON.stringify(sh.items || []),
        JSON.stringify(sh.packages || []),
        centsToDecimal(q.price_cents),
        q.price_cents,
        Number(q.delivery_time || 0),
        q.id,
        idem,
        now,
        now
      );

      db.prepare('UPDATE shipping_quotes SET order_id = ? WHERE id = ?').run(String(orderId), q.id);

      // Registro financeiro logístico separado (§7, §13.9)
      db.prepare(`
        INSERT INTO shipping_transactions (
          id, shipping_order_id, payment_id, freight_charged, freight_charged_cents,
          label_cost, label_cost_cents, difference_amount, difference_amount_cents, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, '0.00', 0, ?, ?, 'pending', ?, ?)
      `).run(
        randomUUID(),
        shipId,
        String(paymentId || ''),
        centsToDecimal(q.price_cents),
        q.price_cents,
        centsToDecimal(q.price_cents),
        q.price_cents,
        now,
        now
      );

      writeShippingAudit(db, {
        actorId: buyerId,
        action: 'shipping.order_created',
        entityType: 'shipping_order',
        entityId: shipId,
        detail: { orderId, serviceId: q.service_id, companyName: q.company_name, freightCents: q.price_cents, originAddressId: q.origin_address_id }
      }, now);

      list.push(formatShippingOrder(db, db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(shipId)));
    }
    return list;
  });
  return created;
}

// Vincula payment_id quando a cobrança no Etnias Pagamentos for criada
export function attachPaymentToOrderShipments({ baseDir, orderId, paymentId, now = Date.now() }) {
  if (!orderId || !paymentId) return;
  const { db } = getShippingDb(baseDir);
  const rows = db.prepare('SELECT id FROM shipping_orders WHERE order_id = ?').all(String(orderId));
  if (!rows.length) return;
  withShippingTx(db, () => {
    for (const r of rows) {
      db.prepare('UPDATE shipping_transactions SET payment_id = ?, updated_at = ? WHERE shipping_order_id = ?')
        .run(String(paymentId), now, r.id);
    }
  });
}

// --- 6. Gancho de Integração com Etnias Pagamentos (§7, §12) ---
export function onMarketPaymentStatusChanged({ baseDir, state, orderId, paymentId = '', eventType, now = Date.now() }) {
  if (!orderId) return { updated: 0 };
  const { db } = getShippingDb(baseDir);
  const rows = db.prepare('SELECT * FROM shipping_orders WHERE order_id = ?').all(String(orderId));
  if (!rows.length) return { updated: 0 };

  let updated = 0;
  withShippingTx(db, () => {
    for (const r of rows) {
      if (eventType === 'confirmed' && r.status === 'aguardando_pagamento') {
        db.prepare(`UPDATE shipping_orders SET status = 'aguardando_preparacao', updated_at = ? WHERE id = ?`).run(now, r.id);
        db.prepare(`UPDATE shipping_transactions SET status = 'freight_paid', payment_id = COALESCE(NULLIF(?, ''), payment_id), updated_at = ? WHERE shipping_order_id = ?`)
          .run(String(paymentId || ''), now, r.id);
        writeShippingAudit(db, {
          actorId: 'etnias_pagamentos',
          action: 'shipping.payment_confirmed',
          entityType: 'shipping_order',
          entityId: r.id,
          detail: { orderId, paymentId }
        }, now);
        updated++;
      } else if ((eventType === 'cancelled' || eventType === 'refunded') && ['aguardando_pagamento', 'aguardando_preparacao', 'aguardando_etiqueta'].includes(r.status)) {
        db.prepare(`UPDATE shipping_orders SET status = 'cancelado', updated_at = ? WHERE id = ?`).run(now, r.id);
        db.prepare(`UPDATE shipping_transactions SET status = ?, updated_at = ? WHERE shipping_order_id = ?`)
          .run(eventType === 'refunded' ? 'refunded' : 'cancelled', now, r.id);
        writeShippingAudit(db, {
          actorId: 'etnias_pagamentos',
          action: `shipping.payment_${eventType}`,
          entityType: 'shipping_order',
          entityId: r.id,
          detail: { orderId, paymentId }
        }, now);
        updated++;
      }
    }
  });

  if (state && updated > 0 && eventType === 'confirmed') {
    const first = rows[0];
    pushShippingNotice(
      state,
      first.buyer_id,
      'Pedido confirmado',
      `Seu pedido #${String(orderId).slice(0, 8)} teve o pagamento e o frete (${first.company_name}) confirmados e foi liberado para preparação.`,
      `/mercado/?tab=pedidos&pedido=${encodeURIComponent(orderId)}`,
      now
    );
    pushShippingNotice(
      state,
      first.seller_id,
      'Solicitação de preparação de envio',
      `O pedido #${String(orderId).slice(0, 8)} foi pago. Embale os produtos e prepare o envio via ${first.company_name} (${first.service_name}).`,
      `/mercado/?tab=vendas&pedido=${encodeURIComponent(orderId)}`,
      now
    );
  }

  return { updated };
}

// --- 7. Preparação, Compra, Geração, Impressão e Cancelamento de Etiquetas (§8, §16) ---
function assertCanOperateShipment(state, actor, shipRow, env = process.env) {
  if (!actor) fail(401, 'Autenticação necessária.');
  if (hasPerm(state, actor, 'shipping_manage', env)) return 'admin';
  if (shipRow.seller_id === actor.id) return 'seller';
  if (shipRow.page_id) {
    const pg = (state.pages || []).find(p => p.id === shipRow.page_id);
    if (pg && ['owner', 'admin'].includes(pageRole(pg, actor))) return 'seller';
  }
  fail(403, 'Sem permissão para operar este envio.');
}

export function markShipmentPreparing({ baseDir, state, actor, shippingOrderId, env = process.env, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(String(shippingOrderId || ''));
  if (!row) fail(404, 'Envio não encontrado.');
  assertCanOperateShipment(state, actor, row, env);
  if (row.status === 'aguardando_pagamento') {
    fail(409, 'O pagamento deste pedido ainda não foi confirmado no Etnias Pagamentos.');
  }
  if (!['aguardando_preparacao'].includes(row.status)) {
    fail(409, `Este envio já está em "${SHIPPING_STATUS_LABELS[row.status] || row.status}".`);
  }

  withShippingTx(db, () => {
    db.prepare(`UPDATE shipping_orders SET status = 'aguardando_etiqueta', updated_at = ? WHERE id = ?`).run(now, row.id);
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.preparing_ready',
      entityType: 'shipping_order',
      entityId: row.id,
      detail: { orderId: row.order_id }
    }, now);
  });

  if (state) {
    const order = (state.marketOrders || []).find(o => o.id === row.order_id);
    if (order && order.status === 'pago') {
      order.status = 'em_separacao';
      order.updatedAt = now;
    }
    pushShippingNotice(
      state,
      row.buyer_id,
      'Pedido em preparação',
      `A loja iniciou a preparação e embalagem do pedido #${row.order_id.slice(0, 8)} para envio via ${row.company_name}.`,
      `/mercado/?tab=pedidos&pedido=${encodeURIComponent(row.order_id)}`,
      now
    );
  }
  return { shipment: formatShippingOrder(db, db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(row.id)) };
}

function buildMelhorEnvioCartPayload(db, shipRow, originRow, state) {
  const dest = JSON.parse(shipRow.destination_snapshot_json || '{}');
  const items = JSON.parse(shipRow.items_snapshot_json || '[]');
  const pkgMap = getPackagesMap(db.location ? undefined : undefined); // não usado diretamente; usamos snapshot ou query

  let originFiscal = {};
  try { originFiscal = JSON.parse(decryptSensitive(originRow.document_reference) || '{}'); } catch {}
  const fromDoc = String(originFiscal.document || '').replace(/\D/g, '');
  const toDoc = String(dest.cpf || dest.document || '').replace(/\D/g, '');
  const fromCep = String(originRow.postal_code || '').replace(/\D/g, '');
  const toCep = String(dest.cep || dest.postalCode || '').replace(/\D/g, '');

  if (fromCep.length !== 8 || !originRow.street || !originRow.number || !originRow.city || !originRow.state) {
    fail(400, 'Endereço de origem incompleto. Atualize em Minha Loja → Configurações → Entregas.');
  }
  if (!fromDoc || (fromDoc.length !== 11 && fromDoc.length !== 14)) {
    fail(400, 'CPF/CNPJ do remetente obrigatório para emissão de etiqueta.');
  }
  if (toCep.length !== 8 || !dest.street || !dest.number || !dest.city || !dest.uf) {
    fail(400, 'Endereço do destinatário incompleto para emissão de etiqueta.');
  }

  // Calcula volumes a partir dos produtos do envio
  const volumes = [];
  const products = [];
  let totalInsurance = 0;

  for (const it of items) {
    const pkgRow = db.prepare('SELECT * FROM shipping_packages WHERE product_id = ?').get(String(it.productId || ''));
    const weight = Number(it.weight || pkgRow?.weight || 0.3);
    const height = Number(it.height || pkgRow?.height || 10);
    const width = Number(it.width || pkgRow?.width || 15);
    const length = Number(it.length || pkgRow?.length || 20);
    const qty = Math.max(1, Math.trunc(Number(it.qty || 1)));
    const unitary = Number(((Number(it.unitCents || 0)) / 100).toFixed(2)) || Number(pkgRow?.declared_value || 10);
    totalInsurance += unitary * qty;

    products.push({
      name: String(it.title || 'Produto Mercado Etnias').slice(0, 120),
      quantity: qty,
      unitary_value: unitary
    });
    volumes.push({
      height: Math.max(1, Math.round(height)),
      width: Math.max(1, Math.round(width)),
      length: Math.max(1, Math.round(length)),
      weight: Number((weight * qty).toFixed(3))
    });
  }

  // Agrupa volumes em um único pacote consolidado quando múltiplos itens compartilham envio (com fallback para múltiplos volumes)
  const consolidatedVolume = volumes.length <= 1 ? (volumes[0] || { height: 10, width: 15, length: 20, weight: 0.5 }) : {
    height: Math.min(100, volumes.reduce((s, v) => s + v.height, 0)),
    width: Math.max(...volumes.map(v => v.width)),
    length: Math.max(...volumes.map(v => v.length)),
    weight: Number(volumes.reduce((s, v) => s + v.weight, 0).toFixed(3))
  };

  let storePrefs = { useInsurance: true, useReceipt: false, useOwnHand: false, nonCommercial: true };
  if (shipRow.page_id) {
    const prefRow = db.prepare('SELECT * FROM shipping_store_preferences WHERE page_id = ?').get(String(shipRow.page_id));
    if (prefRow) {
      storePrefs = {
        useInsurance: prefRow.use_insurance !== 0,
        useReceipt: !!prefRow.use_receipt,
        useOwnHand: !!prefRow.use_own_hand,
        nonCommercial: prefRow.non_commercial !== 0
      };
    }
  }

  return {
    service: Number(shipRow.service_id) || shipRow.service_id,
    from: {
      name: originRow.sender_name,
      phone: String(originRow.phone || '').replace(/\D/g, ''),
      email: originRow.email || 'contato@etnias.site',
      ...(fromDoc.length === 14 ? { company_document: fromDoc } : { document: fromDoc }),
      ...(originFiscal.stateRegistration ? { state_register: originFiscal.stateRegistration } : {}),
      address: originRow.street,
      complement: originRow.complement || '',
      number: originRow.number,
      district: originRow.neighborhood || originRow.city,
      city: originRow.city,
      state_abbr: originRow.state,
      country_id: 'BR',
      postal_code: fromCep
    },
    to: {
      name: dest.fullName || 'Destinatário',
      phone: String(dest.phone || '').replace(/\D/g, ''),
      email: dest.email || 'comprador@etnias.site',
      ...(toDoc.length === 14 ? { company_document: toDoc } : toDoc.length === 11 ? { document: toDoc } : {}),
      address: dest.street,
      complement: dest.complement || '',
      number: dest.number,
      district: dest.neighborhood || dest.city,
      city: dest.city,
      state_abbr: String(dest.uf || '').toUpperCase(),
      country_id: 'BR',
      postal_code: toCep
    },
    products,
    volumes: [consolidatedVolume],
    options: {
      insurance_value: storePrefs.useInsurance ? Number(totalInsurance.toFixed(2)) : 0,
      receipt: !!storePrefs.useReceipt,
      own_hand: !!storePrefs.useOwnHand,
      reverse: false,
      non_commercial: storePrefs.nonCommercial !== false,
      platform: 'Etnias.site 2.0',
      tags: [{ tag: shipRow.order_id.slice(0, 16), url: null }]
    }
  };
}

function enqueueRetryJob(db, { jobType, shippingOrderId, payload = {}, error = '' }, now = Date.now()) {
  db.prepare(`
    INSERT INTO shipping_queue (id, job_type, shipping_order_id, payload_json, status, attempts, max_attempts, last_error, next_attempt_at, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'pending', 1, 5, ?, ?, ?, ?)
  `).run(randomUUID(), jobType, String(shippingOrderId || ''), JSON.stringify(payload), String(error || '').slice(0, 300), now + 60_000, now, now);
}

export async function purchaseAndGenerateLabel({ baseDir, state, actor, shippingOrderId, env = process.env, fetchImpl, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(String(shippingOrderId || ''));
  if (!row) fail(404, 'Envio não encontrado.');
  const roleType = assertCanOperateShipment(state, actor, row, env);

  const settingsRow = loadSettingsRow(db);
  if (roleType === 'seller' && settingsRow.allow_seller_label_trigger === 0) {
    fail(403, 'A compra de etiquetas está configurada para execução exclusiva pela equipe da Maloca dos Caciques.');
  }

  // Regra §16.11: nunca liberar etiqueta sem confirmação do pagamento do pedido/frete!
  if (row.status === 'aguardando_pagamento') {
    fail(409, 'Bloqueado: o pagamento deste pedido ainda não foi confirmado no Etnias Pagamentos.');
  }
  if (['cancelado', 'entregue'].includes(row.status)) {
    fail(409, `Não é possível gerar etiqueta para envio com status "${SHIPPING_STATUS_LABELS[row.status]}".`);
  }

  // Regra §8 e §16.6: impedir compra/geração duplicada se já existe etiqueta ativa vinculada!
  const activeLabel = db.prepare(`SELECT * FROM shipping_labels WHERE shipping_order_id = ? AND label_status NOT IN ('cancelled','failed')`).get(row.id);
  if (activeLabel && ['generated', 'printed'].includes(activeLabel.label_status) && activeLabel.label_url) {
    fail(409, 'Já existe uma etiqueta gerada e ativa vinculada a este envio. Utilize a opção Imprimir etiqueta.');
  }

  const originRow = db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(row.origin_address_id);
  if (!originRow) fail(400, 'Endereço de origem deste envio não foi encontrado.');

  // Regra crítica §6: identifica a loja/vendedor dono do pedido e usa EXCLUSIVAMENTE o token daquela loja!
  const tokenOwnerSellerId = resolveShipmentTokenOwner(state, row);
  const tokenCtx = await ensureSellerAccessToken({ baseDir, sellerId: tokenOwnerSellerId, pageId: row.page_id || '', actorId: actor.id, fetchImpl, now });
  const cartPayload = buildMelhorEnvioCartPayload(db, row, originRow, state);

  let providerOrderId = row.provider_shipment_id || activeLabel?.provider_label_id || '';
  let labelId = activeLabel?.id || randomUUID();
  let labelCostCents = row.label_cost_cents || 0;
  let protocol = row.provider_protocol || '';

  try {
    // Etapa 4–5 (§8): Inclusão no carrinho do Melhor Envio da conta do vendedor
    if (!providerOrderId) {
      const cartRes = await addShipmentToCart({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        payload: cartPayload,
        fetchImpl
      });
      providerOrderId = String(cartRes?.id || '');
      if (!providerOrderId) fail(502, 'Melhor Envio não retornou identificador da etiqueta ao adicionar ao carrinho.');
      protocol = String(cartRes?.protocol || '');
      if (cartRes?.price != null) labelCostCents = decimalToCents(cartRes.price);

      withShippingTx(db, () => {
        db.prepare(`UPDATE shipping_orders SET provider_shipment_id = ?, provider_protocol = ?, token_owner_seller_id = ?, status = 'aguardando_etiqueta', updated_at = ? WHERE id = ?`)
          .run(providerOrderId, protocol, tokenCtx.sellerId, now, row.id);
        if (!activeLabel) {
          db.prepare(`
            INSERT INTO shipping_labels (id, shipping_order_id, provider_label_id, label_url, label_status, created_at, updated_at)
            VALUES (?, ?, ?, '', 'cart_added', ?, ?)
          `).run(labelId, row.id, providerOrderId, now, now);
        } else {
          db.prepare(`UPDATE shipping_labels SET provider_label_id = ?, label_status = 'cart_added', updated_at = ? WHERE id = ?`)
            .run(providerOrderId, now, labelId);
        }
        writeShippingAudit(db, {
          actorId: actor.id,
          action: 'shipping.cart_added',
          entityType: 'shipping_order',
          entityId: row.id,
          detail: { providerOrderId, protocol, tokenOwnerSellerId: tokenCtx.sellerId }
        }, now);
      });
    }

    // Etapa 6 (§8): Checkout da etiqueta utilizando o saldo da própria conta Melhor Envio do vendedor
    const currentLabel = db.prepare('SELECT * FROM shipping_labels WHERE id = ?').get(labelId);
    if (!currentLabel || currentLabel.label_status === 'cart_added' || currentLabel.label_status === 'pending') {
      const checkoutRes = await checkoutShipments({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        orderIds: [providerOrderId],
        fetchImpl
      });
      const purchasedOrder = checkoutRes?.purchase?.orders?.find(o => String(o.id) === providerOrderId)
        || checkoutRes?.purchase?.orders?.[0]
        || null;
      if (purchasedOrder?.price != null) labelCostCents = decimalToCents(purchasedOrder.price);
      else if (checkoutRes?.purchase?.total != null) labelCostCents = decimalToCents(checkoutRes.purchase.total);
      if (!labelCostCents) labelCostCents = row.freight_amount_cents;

      const diffCents = row.freight_amount_cents - labelCostCents;
      withShippingTx(db, () => {
        db.prepare(`UPDATE shipping_orders SET label_cost = ?, label_cost_cents = ?, token_owner_seller_id = COALESCE(NULLIF(token_owner_seller_id, ''), ?), updated_at = ? WHERE id = ?`)
          .run(centsToDecimal(labelCostCents), labelCostCents, tokenCtx.sellerId, now, row.id);
        db.prepare(`UPDATE shipping_labels SET label_status = 'purchased', updated_at = ? WHERE id = ?`).run(now, labelId);
        db.prepare(`
          UPDATE shipping_transactions
          SET label_cost = ?, label_cost_cents = ?, difference_amount = ?, difference_amount_cents = ?, status = 'label_purchased', updated_at = ?
          WHERE shipping_order_id = ?
        `).run(centsToDecimal(labelCostCents), labelCostCents, centsToDecimal(diffCents), diffCents, now, row.id);
        writeShippingAudit(db, {
          actorId: actor.id,
          action: 'shipping.label_purchased',
          entityType: 'shipping_order',
          entityId: row.id,
          detail: { providerOrderId, tokenOwnerSellerId: tokenCtx.sellerId, freightChargedCents: row.freight_amount_cents, labelCostCents, differenceCents: diffCents }
        }, now);
      });
    }

    // Etapa 7–8 (§8): Solicitar geração assíncrona da etiqueta
    const genRes = await generateShipmentLabels({
      environment: tokenCtx.environment,
      accessToken: tokenCtx.accessToken,
      userAgentEmail: tokenCtx.userAgentEmail,
      orderIds: [providerOrderId],
      fetchImpl
    });
    const genStatus = genRes?.[providerOrderId];
    if (genStatus && genStatus.status === false) {
      fail(502, genStatus.message || 'Melhor Envio recusou a geração desta etiqueta.');
    }

    withShippingTx(db, () => {
      db.prepare(`UPDATE shipping_labels SET label_status = 'generating', updated_at = ? WHERE id = ?`).run(now, labelId);
    });

    // Etapa 9–10 (§8, §16.12): Solicitar link de impressão — só marca `etiqueta_gerada` se API confirmar URL!
    const printRes = await printShipmentLabels({
      environment: tokenCtx.environment,
      accessToken: tokenCtx.accessToken,
      userAgentEmail: tokenCtx.userAgentEmail,
      orderIds: [providerOrderId],
      mode: 'private',
      fetchImpl
    });
    const labelUrl = String(printRes?.url || '').trim();
    if (!labelUrl) {
      fail(502, 'A etiqueta ainda está em processamento assíncrono no Melhor Envio. Tente obter o link de impressão novamente em instantes.');
    }

    // Consulta código de rastreio se já disponível
    let trackingCode = row.tracking_code || '';
    try {
      const trk = await trackMelhorEnvioShipments({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        orderIds: [providerOrderId],
        fetchImpl
      });
      const trkEntry = trk?.[providerOrderId];
      if (trkEntry?.tracking) trackingCode = String(trkEntry.tracking);
      else if (trkEntry?.melhorenvio_tracking) trackingCode = String(trkEntry.melhorenvio_tracking);
    } catch {}

    withShippingTx(db, () => {
      db.prepare(`
        UPDATE shipping_orders
        SET status = 'etiqueta_gerada', tracking_code = ?, last_error = '', updated_at = ?
        WHERE id = ?
      `).run(trackingCode, now, row.id);
      db.prepare(`
        UPDATE shipping_labels
        SET label_url = ?, label_status = 'generated', generated_at = ?, updated_at = ?
        WHERE id = ?
      `).run(labelUrl, now, now, labelId);
      writeShippingAudit(db, {
        actorId: actor.id,
        action: 'shipping.label_generated',
        entityType: 'shipping_order',
        entityId: row.id,
        detail: { providerOrderId, trackingCode, hasUrl: true }
      }, now);
    });

    if (state) {
      const order = (state.marketOrders || []).find(o => o.id === row.order_id);
      if (order) {
        if (trackingCode) order.trackingCode = trackingCode;
        if (order.status === 'pago') order.status = 'em_separacao';
        order.updatedAt = now;
      }
      pushShippingNotice(
        state,
        row.seller_id,
        'Etiqueta disponível para impressão',
        `A etiqueta de envio (${row.company_name}) do pedido #${row.order_id.slice(0, 8)} foi gerada${trackingCode ? ` · Rastreio ${trackingCode}` : ''}. Imprima e realize a postagem dentro do prazo.`,
        `/mercado/?tab=vendas&pedido=${encodeURIComponent(row.order_id)}`,
        now
      );
      pushShippingNotice(
        state,
        row.buyer_id,
        'Etiqueta de envio gerada',
        `A etiqueta do seu pedido #${row.order_id.slice(0, 8)} (${row.company_name}) foi emitida${trackingCode ? ` · Código ${trackingCode}` : ''}.`,
        `/mercado/?tab=pedidos&pedido=${encodeURIComponent(row.order_id)}`,
        now
      );
    }

    return {
      shipment: formatShippingOrder(db, db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(row.id)),
      labelUrl
    };
  } catch (err) {
    withShippingTx(db, () => {
      db.prepare(`UPDATE shipping_orders SET last_error = ?, retry_count = retry_count + 1, updated_at = ? WHERE id = ?`)
        .run(String(err.message || 'Erro ao emitir etiqueta').slice(0, 300), now, row.id);
      if (err.retryable) {
        enqueueRetryJob(db, {
          jobType: 'purchase_and_generate_label',
          shippingOrderId: row.id,
          payload: { actorId: actor.id },
          error: err.message
        }, now);
      }
      writeShippingAudit(db, {
        actorId: actor.id,
        action: 'shipping.label_error',
        entityType: 'shipping_order',
        entityId: row.id,
        detail: { error: err.message, retryable: !!err.retryable }
      }, now);
    });
    throw err;
  }
}

export function markLabelPrinted({ baseDir, state, actor, shippingOrderId, env = process.env, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(String(shippingOrderId || ''));
  if (!row) fail(404, 'Envio não encontrado.');
  assertCanOperateShipment(state, actor, row, env);

  const label = db.prepare(`SELECT * FROM shipping_labels WHERE shipping_order_id = ? AND label_status IN ('generated','printed') ORDER BY created_at DESC LIMIT 1`).get(row.id);
  if (!label || !label.label_url) fail(404, 'Nenhuma etiqueta disponível para impressão neste envio.');

  withShippingTx(db, () => {
    db.prepare(`UPDATE shipping_labels SET label_status = 'printed', printed_at = COALESCE(printed_at, ?), updated_at = ? WHERE id = ?`)
      .run(now, now, label.id);
    if (row.status === 'etiqueta_gerada') {
      db.prepare(`UPDATE shipping_orders SET status = 'aguardando_postagem', updated_at = ? WHERE id = ?`).run(now, row.id);
    }
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.label_printed',
      entityType: 'shipping_label',
      entityId: label.id,
      detail: { shippingOrderId: row.id }
    }, now);
  });

  return {
    labelUrl: label.label_url,
    shipment: formatShippingOrder(db, db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(row.id))
  };
}

export async function cancelShipmentOrder({ baseDir, state, actor, shippingOrderId, reason = '', env = process.env, fetchImpl, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const row = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(String(shippingOrderId || ''));
  if (!row) fail(404, 'Envio não encontrado.');
  assertCanOperateShipment(state, actor, row, env);

  if (['postado', 'em_transito', 'saiu_para_entrega', 'entregue'].includes(row.status)) {
    fail(409, 'Não é possível cancelar um envio que já foi postado na transportadora.');
  }
  if (row.status === 'cancelado') {
    return { shipment: formatShippingOrder(db, row) };
  }

  const desc = clean(reason || 'Cancelamento solicitado pela loja/administração', 200, false);

  if (row.provider_shipment_id) {
    try {
      const tokenOwnerSellerId = resolveShipmentTokenOwner(state, row);
      const tokenCtx = await ensureSellerAccessToken({ baseDir, sellerId: tokenOwnerSellerId, pageId: row.page_id || '', actorId: actor.id, fetchImpl, now });
      await cancelMelhorEnvioShipment({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        providerOrderId: row.provider_shipment_id,
        description: desc,
        fetchImpl
      });
    } catch (err) {
      // Se erro transitório, enfileira mas avisa; se já cancelado no provedor, segue
      if (err.upstreamStatus !== 422 && err.upstreamStatus !== 404) throw err;
    }
  }

  // Regra §16.14: preserva o registro de envio e etiqueta cancelados (nunca deleta!)
  withShippingTx(db, () => {
    db.prepare(`UPDATE shipping_orders SET status = 'cancelado', last_error = ?, updated_at = ? WHERE id = ?`).run(desc, now, row.id);
    db.prepare(`UPDATE shipping_labels SET label_status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE shipping_order_id = ? AND label_status NOT IN ('cancelled','failed')`)
      .run(now, now, row.id);
    db.prepare(`UPDATE shipping_transactions SET status = 'cancelled', updated_at = ? WHERE shipping_order_id = ?`)
      .run(now, row.id);
    writeShippingAudit(db, {
      actorId: actor.id,
      action: 'shipping.order_cancelled',
      entityType: 'shipping_order',
      entityId: row.id,
      detail: { reason: desc, providerShipmentId: row.provider_shipment_id }
    }, now);
  });

  return { shipment: formatShippingOrder(db, db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(row.id)) };
}

// --- 8. Rastreamento Automático (Webhooks + Polling Periódico) e Maracá (§11, §12) ---
function applyTrackingUpdate(db, state, shipRow, { providerStatus = '', trackingCode = '', events = [], rawPayload = {} }, now = Date.now()) {
  const prevStatus = shipRow.status;
  let nextStatus = prevStatus;
  const insertedEvents = [];

  // Processa eventos autênticos da transportadora em ordem cronológica
  const sortedEvents = Array.isArray(events)
    ? [...events].sort((a, b) => (Number(a.eventDate || 0)) - (Number(b.eventDate || 0)))
    : [];

  for (const ev of sortedEvents) {
    const code = String(ev.code || providerStatus || 'update').slice(0, 60);
    const desc = String(ev.description || '').trim().slice(0, 300);
    if (!desc) continue;
    const loc = String(ev.location || '').trim().slice(0, 140);
    const evDate = Number(ev.eventDate) || now;
    const mapped = mapProviderStatusToInternal(ev.status || providerStatus, desc);
    if (mapped) nextStatus = mapped;

    const info = db.prepare(`
      INSERT OR IGNORE INTO shipping_tracking_events (
        id, shipping_order_id, event_code, event_description, event_location, event_date, provider_payload, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(randomUUID(), shipRow.id, code, desc, loc, evDate, JSON.stringify(ev.raw || rawPayload || {}), now);
    if (info.changes > 0) insertedEvents.push({ code, desc, loc, evDate });
  }

  if (providerStatus) {
    const mappedTop = mapProviderStatusToInternal(providerStatus, '');
    // Não retrocede um status mais avançado já detectado por evento específico
    const rank = {
      aguardando_pagamento: 0, aguardando_preparacao: 1, aguardando_etiqueta: 2,
      etiqueta_gerada: 3, aguardando_postagem: 4, postado: 5, em_transito: 6,
      saiu_para_entrega: 7, tentativa_de_entrega: 7, entregue: 8,
      devolucao: 9, problema_no_envio: 9, cancelado: 10
    };
    if (mappedTop && (rank[mappedTop] || 0) >= (rank[nextStatus] || 0)) {
      nextStatus = mappedTop;
    }
  }

  const finalTrack = String(trackingCode || shipRow.tracking_code || '').trim();
  const changed = nextStatus !== prevStatus || finalTrack !== shipRow.tracking_code || insertedEvents.length > 0;

  if (changed) {
    db.prepare('UPDATE shipping_orders SET status = ?, tracking_code = ?, updated_at = ? WHERE id = ?')
      .run(nextStatus, finalTrack, now, shipRow.id);
  }

  // Sincroniza status do pedido no Mercado + dispara notificações Maracá (§12)
  if (state && nextStatus !== prevStatus) {
    const order = (state.marketOrders || []).find(o => o.id === shipRow.order_id);
    if (order) {
      if (finalTrack) order.trackingCode = finalTrack;
      if (['postado', 'em_transito', 'saiu_para_entrega'].includes(nextStatus)) order.status = 'enviado';
      else if (nextStatus === 'entregue') order.status = 'entregue';
      else if (nextStatus === 'cancelado') order.status = 'cancelado';
      order.updatedAt = now;
    }

    const buyerNotices = {
      postado: ['Produto postado', `Seu pedido #${shipRow.order_id.slice(0, 8)} foi postado na ${shipRow.company_name}${finalTrack ? ` · Rastreio ${finalTrack}` : ''}.`],
      em_transito: ['Produto em trânsito', `Seu pedido #${shipRow.order_id.slice(0, 8)} está em trânsito pela ${shipRow.company_name}.`],
      saiu_para_entrega: ['Saiu para entrega', `Seu pedido #${shipRow.order_id.slice(0, 8)} saiu para entrega ao destinatário!`],
      entregue: ['Produto entregue', `Seu pedido #${shipRow.order_id.slice(0, 8)} foi entregue pela ${shipRow.company_name}.`],
      tentativa_de_entrega: ['Tentativa de entrega', `Houve uma tentativa de entrega para o pedido #${shipRow.order_id.slice(0, 8)}. Acompanhe o rastreamento.`],
      devolucao: ['Problema na entrega (devolução)', `O envio do pedido #${shipRow.order_id.slice(0, 8)} entrou em processo de devolução.`],
      problema_no_envio: ['Problema na entrega', `A transportadora reportou uma ocorrência no envio do pedido #${shipRow.order_id.slice(0, 8)}.`]
    };
    const bn = buyerNotices[nextStatus];
    if (bn) {
      pushShippingNotice(state, shipRow.buyer_id, bn[0], bn[1], `/mercado/?tab=pedidos&pedido=${encodeURIComponent(shipRow.order_id)}`, now);
    }

    const sellerNotices = {
      entregue: ['Entrega concluída', `O pedido #${shipRow.order_id.slice(0, 8)} foi entregue ao comprador.`],
      problema_no_envio: ['Problema no envio', `A transportadora registrou uma ocorrência no pedido #${shipRow.order_id.slice(0, 8)}. Verifique os detalhes.`],
      devolucao: ['Problema no envio (devolução)', `O pedido #${shipRow.order_id.slice(0, 8)} entrou em devolução pela transportadora.`]
    };
    const sn = sellerNotices[nextStatus];
    if (sn) {
      pushShippingNotice(state, shipRow.seller_id, sn[0], sn[1], `/mercado/?tab=vendas&pedido=${encodeURIComponent(shipRow.order_id)}`, now);
    }
  }

  return { changed, prevStatus, nextStatus, insertedEventsCount: insertedEvents.length };
}

export async function syncShipmentTracking({ baseDir, state, actor = null, shippingOrderId = '', env = process.env, fetchImpl, now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  let rows;
  if (shippingOrderId) {
    const r = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(String(shippingOrderId));
    if (!r) fail(404, 'Envio não encontrado.');
    if (actor && r.buyer_id !== actor.id) assertCanOperateShipment(state, actor, r, env);
    rows = r.provider_shipment_id ? [r] : [];
  } else {
    rows = db.prepare(`
      SELECT * FROM shipping_orders
      WHERE provider_shipment_id != ''
        AND status NOT IN ('aguardando_pagamento','entregue','cancelado')
      ORDER BY updated_at ASC LIMIT 50
    `).all();
  }
  if (!rows.length) return { synced: 0, updated: 0, errors: [] };

  // Agrupa envios por loja/vendedor dono do token (§6 — cada loja sincroniza seus próprios envios com seu próprio token!)
  const byOwner = new Map();
  for (const r of rows) {
    const ownerSellerId = resolveShipmentTokenOwner(state, r);
    const key = `${ownerSellerId}::${r.page_id || ''}`;
    if (!byOwner.has(key)) byOwner.set(key, { ownerSellerId, pageId: r.page_id || '', rows: [] });
    byOwner.get(key).rows.push(r);
  }

  let synced = 0;
  let updated = 0;
  const errors = [];

  for (const { ownerSellerId, pageId: ownerPageId, rows: sellerRows } of byOwner.values()) {
    let tokenCtx;
    try {
      tokenCtx = await ensureSellerAccessToken({ baseDir, sellerId: ownerSellerId, pageId: ownerPageId, actorId: actor?.id || 'system', fetchImpl, now });
    } catch (err) {
      if (shippingOrderId) throw err;
      errors.push({ sellerId: ownerSellerId, pageId: ownerPageId, error: err.message });
      continue;
    }

    let trackingMap;
    try {
      trackingMap = await trackMelhorEnvioShipments({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        orderIds: sellerRows.map(r => r.provider_shipment_id),
        fetchImpl
      });
    } catch (err) {
      if (shippingOrderId) throw err;
      errors.push({ sellerId: ownerSellerId, error: err.message });
      continue;
    }

    synced += sellerRows.length;
    withShippingTx(db, () => {
      for (const r of sellerRows) {
        const entry = trackingMap?.[r.provider_shipment_id];
        if (!entry || typeof entry !== 'object') continue;
        const rawEvents = [];
        if (Array.isArray(entry.tracking_events)) {
          for (const te of entry.tracking_events) {
            rawEvents.push({
              code: te.code || te.status || 'event',
              description: te.description || te.message || te.status || '',
              location: [te.city, te.state].filter(Boolean).join('/') || te.location || '',
              eventDate: te.date ? Date.parse(te.date) || now : now,
              status: te.status || entry.status,
              raw: te
            });
          }
        } else {
          // Constrói eventos autênticos a partir dos timestamps oficiais do objeto de tracking Melhor Envio
          const milestones = [
            ['posted', entry.posted_at, 'Objeto postado na transportadora'],
            ['delivered', entry.delivered_at, 'Objeto entregue ao destinatário'],
            ['canceled', entry.canceled_at, 'Envio cancelado'],
            ['undelivered', entry.undelivered_at, 'Objeto não entregue / ocorrência na transportadora']
          ];
          for (const [st, dt, label] of milestones) {
            if (dt) {
              rawEvents.push({
                code: `me:${st}`,
                description: label,
                location: '',
                eventDate: Date.parse(dt) || now,
                status: st,
                raw: { status: st, at: dt }
              });
            }
          }
        }
        const res = applyTrackingUpdate(db, state, r, {
          providerStatus: entry.status || '',
          trackingCode: entry.tracking || entry.melhorenvio_tracking || '',
          events: rawEvents,
          rawPayload: entry
        }, now);
        if (res.changed) updated++;
      }
      db.prepare('UPDATE shipping_seller_integrations SET last_sync_at = ?, updated_at = ? WHERE id = ?')
        .run(now, now, tokenCtx.integration.id);
    });
  }

  return { synced, updated, errors };
}

export function processMelhorEnvioWebhook({ baseDir, state, rawBody, signatureHeader = '', now = Date.now() }) {
  const { db } = getShippingDb(baseDir);
  const settingsRow = loadSettingsRow(db);
  const creds = decodeCredentials(settingsRow);

  if (!verifyWebhookSignature(rawBody, signatureHeader, creds.webhookSecret)) {
    fail(401, 'Assinatura do webhook Melhor Envio inválida.');
  }

  let payload;
  try { payload = typeof rawBody === 'string' ? JSON.parse(rawBody) : rawBody; } catch {
    fail(400, 'Payload JSON de webhook inválido.');
  }
  const eventType = String(payload?.event || payload?.type || 'unknown');
  const data = payload?.data || payload?.order || payload || {};
  const providerOrderId = String(data?.id || data?.order_id || '');
  const eventId = String(
    payload?.id
    || payload?.event_id
    || createHash('sha256').update(`${eventType}:${providerOrderId}:${data?.status || ''}:${data?.updated_at || data?.created_at || rawBody}`).digest('hex')
  );

  // Deduplicação rigorosa (§13.8)
  const existing = db.prepare('SELECT id, processing_status FROM shipping_webhook_logs WHERE event_id = ?').get(eventId);
  if (existing) {
    return { duplicate: true, eventId, status: existing.processing_status };
  }

  const logId = randomUUID();
  return withShippingTx(db, () => {
    db.prepare(`
      INSERT INTO shipping_webhook_logs (id, provider, event_id, event_type, payload, received_at, processing_status)
      VALUES (?, 'melhor_envio', ?, ?, ?, ?, 'received')
    `).run(logId, eventId, eventType, typeof rawBody === 'string' ? rawBody : JSON.stringify(payload), now);

    if (!providerOrderId) {
      db.prepare(`UPDATE shipping_webhook_logs SET processing_status = 'ignored', processed_at = ?, error_message = 'Sem order_id' WHERE id = ?`).run(now, logId);
      return { duplicate: false, eventId, status: 'ignored' };
    }

    const shipRow = db.prepare('SELECT * FROM shipping_orders WHERE provider_shipment_id = ?').get(providerOrderId);
    if (!shipRow) {
      db.prepare(`UPDATE shipping_webhook_logs SET processing_status = 'ignored', processed_at = ?, error_message = 'Envio não localizado localmente' WHERE id = ?`).run(now, logId);
      return { duplicate: false, eventId, status: 'ignored' };
    }

    const evDate = Date.parse(data?.updated_at || data?.posted_at || data?.delivered_at || data?.created_at || '') || now;
    const evDesc = String(data?.description || data?.message || SHIPPING_STATUS_LABELS[mapProviderStatusToInternal(eventType, '')] || `Evento ${eventType}`);
    const res = applyTrackingUpdate(db, state, shipRow, {
      providerStatus: data?.status || eventType,
      trackingCode: data?.tracking || data?.melhorenvio_tracking || '',
      events: [{
        code: eventType,
        description: evDesc,
        location: [data?.city, data?.state].filter(Boolean).join('/') || data?.location || '',
        eventDate: evDate,
        status: data?.status || eventType,
        raw: data
      }],
      rawPayload: payload
    }, now);

    db.prepare(`UPDATE shipping_webhook_logs SET processing_status = 'processed', processed_at = ? WHERE id = ?`).run(now, logId);
    writeShippingAudit(db, {
      actorId: 'webhook:melhor_envio',
      action: 'shipping.webhook_processed',
      entityType: 'shipping_order',
      entityId: shipRow.id,
      detail: { eventId, eventType, prevStatus: res.prevStatus, nextStatus: res.nextStatus }
    }, now);

    return { duplicate: false, eventId, status: 'processed', shippingOrderId: shipRow.id, nextStatus: res.nextStatus };
  });
}

// --- 9. Formatação e Visões (Comprador, Vendedor e Maloca dos Caciques) ---
export function formatShippingOrder(db, row) {
  if (!row) return null;
  const label = db.prepare('SELECT * FROM shipping_labels WHERE shipping_order_id = ? ORDER BY created_at DESC LIMIT 1').get(row.id);
  const events = db.prepare('SELECT * FROM shipping_tracking_events WHERE shipping_order_id = ? ORDER BY event_date DESC, created_at DESC').all(row.id);
  const tx = db.prepare('SELECT * FROM shipping_transactions WHERE shipping_order_id = ?').get(row.id);
  const origin = row.origin_address_id ? db.prepare('SELECT * FROM shipping_seller_addresses WHERE id = ?').get(row.origin_address_id) : null;
  let dest = {};
  let items = [];
  try { dest = JSON.parse(row.destination_snapshot_json || '{}'); } catch {}
  try { items = JSON.parse(row.items_snapshot_json || '[]'); } catch {}

  return {
    id: row.id,
    orderId: row.order_id,
    shipmentGroupKey: row.shipment_group_key || '',
    sellerId: row.seller_id,
    tokenOwnerSellerId: row.token_owner_seller_id || '',
    buyerId: row.buyer_id,
    pageId: row.page_id || '',
    provider: row.provider,
    providerShipmentId: row.provider_shipment_id || '',
    providerProtocol: row.provider_protocol || '',
    serviceId: row.service_id,
    serviceName: row.service_name || '',
    companyName: row.company_name || '',
    originAddressId: row.origin_address_id || '',
    origin: origin ? {
      addressName: origin.address_name,
      city: origin.city,
      state: origin.state,
      postalCode: formatCep(origin.postal_code)
    } : null,
    destination: {
      fullName: dest.fullName || '',
      cep: dest.cep || '',
      street: dest.street || '',
      number: dest.number || '',
      complement: dest.complement || '',
      neighborhood: dest.neighborhood || '',
      city: dest.city || '',
      uf: dest.uf || '',
      phone: dest.phone || ''
    },
    items,
    freightAmount: centsToDecimal(row.freight_amount_cents),
    freightAmountCents: row.freight_amount_cents,
    freightFormatted: formatBRL(row.freight_amount_cents),
    labelCost: centsToDecimal(row.label_cost_cents),
    labelCostCents: row.label_cost_cents,
    labelCostFormatted: formatBRL(row.label_cost_cents),
    status: row.status,
    statusLabel: SHIPPING_STATUS_LABELS[row.status] || row.status,
    trackingCode: row.tracking_code || '',
    estimatedDeliveryDays: row.estimated_delivery_days || 0,
    lastError: row.last_error || '',
    label: label ? {
      id: label.id,
      providerLabelId: label.provider_label_id || '',
      labelUrl: label.label_url || '',
      labelStatus: label.label_status,
      generatedAt: label.generated_at || null,
      printedAt: label.printed_at || null,
      cancelledAt: label.cancelled_at || null
    } : null,
    transaction: tx ? {
      id: tx.id,
      paymentId: tx.payment_id || '',
      freightCharged: centsToDecimal(tx.freight_charged_cents),
      freightChargedCents: tx.freight_charged_cents,
      labelCost: centsToDecimal(tx.label_cost_cents),
      labelCostCents: tx.label_cost_cents,
      differenceAmount: centsToDecimal(tx.difference_amount_cents),
      differenceAmountCents: tx.difference_amount_cents,
      status: tx.status
    } : null,
    trackingEvents: events.map(e => ({
      id: e.id,
      code: e.event_code,
      description: e.event_description,
      location: e.event_location || '',
      date: e.event_date
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

export function getShipmentsByOrderIds(baseDir, orderIds = []) {
  if (!orderIds.length) return new Map();
  const { db } = getShippingDb(baseDir);
  const placeholders = orderIds.map(() => '?').join(',');
  const rows = db.prepare(`SELECT * FROM shipping_orders WHERE order_id IN (${placeholders}) ORDER BY created_at ASC`).all(...orderIds.map(String));
  const map = new Map();
  for (const r of rows) {
    const arr = map.get(r.order_id) || [];
    arr.push(formatShippingOrder(db, r));
    map.set(r.order_id, arr);
  }
  return map;
}

export function buyerDeliveriesView({ baseDir, state, userId }) {
  const { db } = getShippingDb(baseDir);
  const rows = db.prepare('SELECT * FROM shipping_orders WHERE buyer_id = ? ORDER BY created_at DESC LIMIT 200').all(String(userId));
  const ordersById = new Map((state?.marketOrders || []).map(o => [o.id, o]));
  return {
    deliveries: rows.map(r => {
      const formatted = formatShippingOrder(db, r);
      const ord = ordersById.get(r.order_id);
      return {
        ...formatted,
        storeName: ord?.storeName || '',
        orderTotalFormatted: ord?.totalFormatted || '',
        orderStatus: ord?.status || '',
        orderCreatedAt: ord?.createdAt || r.created_at
      };
    })
  };
}

export function sellerDeliveriesView({ baseDir, state, account }) {
  const { db } = getShippingDb(baseDir);
  const managedPages = (state.pages || []).filter(p => p.shopEnabled && ['owner', 'admin'].includes(pageRole(p, account)));
  const pageIds = managedPages.map(p => p.id);
  const addresses = listAddressesForStoreIds({ baseDir, sellerId: account.id, pageIds });

  let rows;
  if (pageIds.length) {
    const ph = pageIds.map(() => '?').join(',');
    rows = db.prepare(`SELECT * FROM shipping_orders WHERE seller_id = ? OR page_id IN (${ph}) ORDER BY created_at DESC LIMIT 200`).all(String(account.id), ...pageIds);
  } else {
    rows = db.prepare('SELECT * FROM shipping_orders WHERE seller_id = ? ORDER BY created_at DESC LIMIT 200').all(String(account.id));
  }

  const integration = getSellerIntegrationSummary({ baseDir, sellerId: account.id });
  const storeIntegrations = {};
  const storePreferences = {};
  for (const pg of managedPages) {
    storeIntegrations[pg.id] = getSellerIntegrationSummary({ baseDir, sellerId: pg.ownerId || account.id, pageId: pg.id });
    storePreferences[pg.id] = getStoreShippingPreferences({ baseDir, pageId: pg.id, sellerId: pg.ownerId || account.id });
  }

  return {
    integration,
    storeIntegrations,
    storePreferences,
    addresses,
    shipments: rows.map(r => formatShippingOrder(db, r))
  };
}

export function shippingAdminView(state, viewer, env = process.env, baseDir) {
  if (!hasPerm(state, viewer, 'shipping_view', env)) return null;
  const { db } = getShippingDb(baseDir);
  const settings = sanitizeSettingsRow(loadSettingsRow(db));
  const sellerIntegrations = listAllSellerIntegrations({ baseDir, state });
  const storeLogistics = buildAdminStoreLogisticsSummary({ baseDir, state });
  const orders = db.prepare('SELECT * FROM shipping_orders ORDER BY created_at DESC LIMIT 200').all();
  const transactions = db.prepare('SELECT * FROM shipping_transactions ORDER BY created_at DESC LIMIT 200').all();
  const webhooks = db.prepare('SELECT id, provider, event_id, event_type, received_at, processed_at, processing_status, error_message FROM shipping_webhook_logs ORDER BY received_at DESC LIMIT 100').all();
  const queue = db.prepare('SELECT * FROM shipping_queue ORDER BY created_at DESC LIMIT 100').all();
  const audits = hasPerm(state, viewer, 'shipping_audit', env)
    ? db.prepare('SELECT * FROM shipping_audit_logs ORDER BY created_at DESC LIMIT 120').all()
    : [];

  const totals = db.prepare(`
    SELECT
      COUNT(*) AS totalOrders,
      SUM(CASE WHEN status IN ('aguardando_preparacao','aguardando_etiqueta') THEN 1 ELSE 0 END) AS pendingLabels,
      SUM(CASE WHEN status IN ('etiqueta_gerada','aguardando_postagem') THEN 1 ELSE 0 END) AS readyToPost,
      SUM(CASE WHEN status IN ('postado','em_transito','saiu_para_entrega','tentativa_de_entrega') THEN 1 ELSE 0 END) AS inTransit,
      SUM(CASE WHEN status = 'entregue' THEN 1 ELSE 0 END) AS delivered,
      SUM(CASE WHEN status IN ('problema_no_envio','devolucao') THEN 1 ELSE 0 END) AS problems,
      SUM(CASE WHEN status = 'cancelado' THEN 1 ELSE 0 END) AS cancelled
    FROM shipping_orders
  `).get();

  const fin = db.prepare(`
    SELECT
      COALESCE(SUM(freight_charged_cents), 0) AS totalChargedCents,
      COALESCE(SUM(label_cost_cents), 0) AS totalLabelCostCents,
      COALESCE(SUM(difference_amount_cents), 0) AS totalDifferenceCents
    FROM shipping_transactions
    WHERE status NOT IN ('cancelled','refunded')
  `).get();

  const accById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const connectedSellersCount = sellerIntegrations.filter(s => s.connected && s.environment === settings.environment).length;

  return {
    canManage: hasPerm(state, viewer, 'shipping_manage', env),
    canSettings: hasPerm(state, viewer, 'shipping_settings', env),
    canAudit: hasPerm(state, viewer, 'shipping_audit', env),
    settings,
    sellerIntegrations,
    storeLogistics,
    kpis: {
      connectedSellersCount,
      totalOrders: Number(totals?.totalOrders || 0),
      pendingLabels: Number(totals?.pendingLabels || 0),
      readyToPost: Number(totals?.readyToPost || 0),
      inTransit: Number(totals?.inTransit || 0),
      delivered: Number(totals?.delivered || 0),
      problems: Number(totals?.problems || 0),
      cancelled: Number(totals?.cancelled || 0),
      queuePending: queue.filter(q => q.status === 'pending' || q.status === 'failed').length,
      totalChargedCents: Number(fin?.totalChargedCents || 0),
      totalChargedFormatted: formatBRL(fin?.totalChargedCents || 0),
      totalLabelCostCents: Number(fin?.totalLabelCostCents || 0),
      totalLabelCostFormatted: formatBRL(fin?.totalLabelCostCents || 0),
      totalDifferenceCents: Number(fin?.totalDifferenceCents || 0),
      totalDifferenceFormatted: formatBRL(fin?.totalDifferenceCents || 0)
    },
    shipments: orders.map(r => {
      const f = formatShippingOrder(db, r);
      return {
        ...f,
        sellerName: accById.get(r.seller_id)?.name || 'Vendedor',
        buyerName: accById.get(r.buyer_id)?.name || f.destination?.fullName || 'Comprador',
        storeName: pagesById.get(r.page_id)?.name || 'Loja'
      };
    }),
    transactions: transactions.map(t => ({
      id: t.id,
      shippingOrderId: t.shipping_order_id,
      paymentId: t.payment_id || '',
      freightCharged: centsToDecimal(t.freight_charged_cents),
      freightChargedFormatted: formatBRL(t.freight_charged_cents),
      labelCost: centsToDecimal(t.label_cost_cents),
      labelCostFormatted: formatBRL(t.label_cost_cents),
      differenceAmount: centsToDecimal(t.difference_amount_cents),
      differenceFormatted: formatBRL(t.difference_amount_cents),
      status: t.status,
      createdAt: t.created_at
    })),
    webhooks,
    queue,
    audits: audits.map(a => ({
      id: a.id,
      actorId: a.actor_id,
      actorName: accById.get(a.actor_id)?.name || a.actor_id,
      action: a.action,
      entityType: a.entity_type,
      entityId: a.entity_id,
      detail: a.detail_json,
      createdAt: a.created_at
    }))
  };
}

export async function handleShippingAdminAction({ baseDir, state, actor, body, origin = '', env = process.env, fetchImpl, now = Date.now() }) {
  switch (body.action) {
    case 'shipping_admin_settings_save':
      return saveShippingSettings({ baseDir, state, actor, body, env, now });
    case 'shipping_admin_oauth_start':
      return startOAuthFlow({ baseDir, state, actor, origin, env, now });
    case 'shipping_admin_token_refresh': {
      checkAdminPerm(state, actor, 'shipping_settings', env);
      await ensureValidAccessToken({ baseDir, forceRefresh: true, actorId: actor.id, fetchImpl, now });
      const { db } = getShippingDb(baseDir);
      return { settings: sanitizeSettingsRow(loadSettingsRow(db)) };
    }
    case 'shipping_admin_disconnect':
      return disconnectIntegration({ baseDir, state, actor, env, now });
    case 'shipping_admin_seller_disconnect':
      return disconnectSellerIntegration({ baseDir, state, actor, targetSellerId: body.sellerId || body.targetSellerId, pageId: body.pageId || '', isAdmin: true, env, now });
    case 'shipping_admin_migrate_central_to_seller':
      return await migrateCentralTokenToSeller({ baseDir, state, actor, targetSellerId: body.sellerId || body.targetSellerId || '', pageId: body.pageId || '', env, fetchImpl, now });
    case 'shipping_admin_label_buy':
      checkAdminPerm(state, actor, 'shipping_manage', env);
      return await purchaseAndGenerateLabel({ baseDir, state, actor, shippingOrderId: body.shippingOrderId, env, fetchImpl, now });
    case 'shipping_admin_label_print':
      checkAdminPerm(state, actor, 'shipping_manage', env);
      return markLabelPrinted({ baseDir, state, actor, shippingOrderId: body.shippingOrderId, env, now });
    case 'shipping_admin_order_cancel':
      checkAdminPerm(state, actor, 'shipping_manage', env);
      return await cancelShipmentOrder({ baseDir, state, actor, shippingOrderId: body.shippingOrderId, reason: body.reason, env, fetchImpl, now });
    case 'shipping_admin_track_sync':
      checkAdminPerm(state, actor, 'shipping_manage', env);
      return await syncShipmentTracking({ baseDir, state, actor, shippingOrderId: body.shippingOrderId || '', env, fetchImpl, now });
    case 'shipping_admin_balance_check': {
      checkAdminPerm(state, actor, 'shipping_view', env);
      const tokenCtx = await ensureValidAccessToken({ baseDir, actorId: actor.id, fetchImpl, now });
      const bal = await getMelhorEnvioBalance({
        environment: tokenCtx.environment,
        accessToken: tokenCtx.accessToken,
        userAgentEmail: tokenCtx.userAgentEmail,
        fetchImpl
      });
      return { balance: bal };
    }
    case 'shipping_admin_queue_retry': {
      checkAdminPerm(state, actor, 'shipping_manage', env);
      const { db } = getShippingDb(baseDir);
      const job = db.prepare('SELECT * FROM shipping_queue WHERE id = ?').get(String(body.jobId || ''));
      if (!job) fail(404, 'Tarefa na fila não encontrada.');
      db.prepare(`UPDATE shipping_queue SET status = 'processing', attempts = attempts + 1, updated_at = ? WHERE id = ?`).run(now, job.id);
      try {
        if (job.job_type === 'purchase_and_generate_label') {
          await purchaseAndGenerateLabel({ baseDir, state, actor, shippingOrderId: job.shipping_order_id, env, fetchImpl, now });
        }
        db.prepare(`UPDATE shipping_queue SET status = 'done', last_error = '', updated_at = ? WHERE id = ?`).run(now, job.id);
        return { retried: true };
      } catch (err) {
        db.prepare(`UPDATE shipping_queue SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`).run(String(err.message || '').slice(0, 300), now, job.id);
        throw err;
      }
    }
    default:
      fail(400, 'Ação administrativa de Etnias Entregas desconhecida.');
  }
}

export async function handleShippingUserAction({ baseDir, state, account, body, origin = '', env = process.env, fetchImpl, now = Date.now() }) {
  if (!account) fail(401, 'Autenticação necessária.');
  switch (body.action) {
    case 'shipping_cep_lookup':
      return { address: await lookupPostalCode(body.cep || body.postalCode, { fetchImpl, now }) };
    case 'shipping_address_save':
      return saveSellerAddress({ baseDir, state, account, body, env, now });
    case 'shipping_address_toggle':
      return toggleSellerAddress({ baseDir, state, account, body, env, now });
    case 'shipping_package_save': {
      const prod = (state.market || []).find(m => m.id === String(body.productId || ''));
      if (!prod) fail(404, 'Produto não encontrado.');
      const ok = prod.sellerId === account.id || (prod.pageId && canManageStore(state, account, prod.pageId, env));
      if (!ok) fail(403, 'Sem permissão para alterar dimensões deste produto.');
      return { pkg: upsertProductPackage({ baseDir, productId: prod.id, sellerId: prod.sellerId, pageId: prod.pageId || '', pkg: body, now }) };
    }
    case 'shipping_seller_status': {
      const { sellerId, pageId } = resolveSellerOwnerId(state, account, body.pageId || '', env);
      return {
        integration: getSellerIntegrationSummary({ baseDir, sellerId, pageId }),
        preferences: pageId ? getStoreShippingPreferences({ baseDir, pageId, sellerId }) : null
      };
    }
    case 'shipping_seller_oauth_start':
      return startSellerOAuthFlow({ baseDir, state, account, pageId: body.pageId || '', origin, env, now });
    case 'shipping_seller_token_refresh': {
      const { sellerId, pageId } = resolveSellerOwnerId(state, account, body.pageId || '', env);
      await ensureSellerAccessToken({ baseDir, sellerId, pageId, forceRefresh: true, actorId: account.id, fetchImpl, now });
      return { integration: getSellerIntegrationSummary({ baseDir, sellerId, pageId }) };
    }
    case 'shipping_seller_disconnect':
      return disconnectSellerIntegration({ baseDir, state, actor: account, pageId: body.pageId || '', isAdmin: false, env, now });
    case 'shipping_seller_sync_info':
      return await syncSellerMelhorEnvioInfo({ baseDir, state, account, pageId: body.pageId || '', env, fetchImpl, now });
    case 'shipping_store_preferences_save':
      return saveStoreShippingPreferences({ baseDir, state, account, body, env, now });
    case 'shipping_quote_product':
      return await quoteProductShipping({ baseDir, state, productId: body.productId, destinationCep: body.cep || body.destinationCep, quantity: body.qty || body.quantity || 1, fetchImpl, now });
    case 'shipping_quote_cart':
      return await quoteCartShipments({ baseDir, state, items: body.items || [], destinationCep: body.cep || body.destinationCep, fetchImpl, now });
    case 'shipping_order_prepare':
      return markShipmentPreparing({ baseDir, state, actor: account, shippingOrderId: body.shippingOrderId, env, now });
    case 'shipping_label_buy':
      return await purchaseAndGenerateLabel({ baseDir, state, actor: account, shippingOrderId: body.shippingOrderId, env, fetchImpl, now });
    case 'shipping_label_print':
      return markLabelPrinted({ baseDir, state, actor: account, shippingOrderId: body.shippingOrderId, env, now });
    case 'shipping_order_cancel':
      return await cancelShipmentOrder({ baseDir, state, actor: account, shippingOrderId: body.shippingOrderId, reason: body.reason, env, fetchImpl, now });
    case 'shipping_track_sync':
      return await syncShipmentTracking({ baseDir, state, actor: account, shippingOrderId: body.shippingOrderId, env, fetchImpl, now });
    default:
      fail(400, 'Ação de Etnias Entregas desconhecida.');
  }
}

export function exportShippingTransactionsCsv(baseDir) {
  const { db } = getShippingDb(baseDir);
  const rows = db.prepare(`
    SELECT t.id, t.shipping_order_id, o.order_id, o.company_name, o.service_name, o.tracking_code, o.status AS ship_status,
           t.payment_id, t.freight_charged_cents, t.label_cost_cents, t.difference_amount_cents, t.status AS tx_status, t.created_at
    FROM shipping_transactions t
    JOIN shipping_orders o ON o.id = t.shipping_order_id
    ORDER BY t.created_at DESC
  `).all();
  const esc = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [
    ['id', 'shipping_order_id', 'order_id', 'transportadora', 'servico', 'rastreio', 'status_envio', 'payment_id', 'frete_cobrado_brl', 'custo_etiqueta_brl', 'diferenca_brl', 'status_financeiro', 'data'].join(',')
  ];
  for (const r of rows) {
    lines.push([
      r.id, r.shipping_order_id, r.order_id, r.company_name, r.service_name, r.tracking_code,
      r.ship_status, r.payment_id, centsToDecimal(r.freight_charged_cents), centsToDecimal(r.label_cost_cents), centsToDecimal(r.difference_amount_cents),
      r.tx_status, new Date(r.created_at).toISOString()
    ].map(esc).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

// --- 10. Handler HTTP para OAuth Callback, Webhook Público e Export CSV ---
async function readRawBody(req, limit = 512 * 1024) {
  const parts = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) fail(413, 'Corpo da requisição muito grande.');
    parts.push(chunk);
  }
  return Buffer.concat(parts).toString('utf8');
}

export async function handleShippingHttp(req, res, { readState, transact, verifySession, sessionCookie, sessionAccount, secret, baseDir }) {
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const url = new URL(req.url, `${proto}://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname.replace(/\/$/, '') || '/';

  // 1. Webhook oficial Melhor Envio (§11, §13.8 — autenticado por HMAC + deduplicação)
  if (pathname === '/api/webhooks/melhor-envio' && req.method === 'POST') {
    try {
      const rawBody = await readRawBody(req);
      const sig = String(req.headers['x-me-signature'] || req.headers['x-melhor-envio-signature'] || '');
      let result;
      await transact(state => {
        result = processMelhorEnvioWebhook({ baseDir, state, rawBody, signatureHeader: sig });
      });
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ ok: true, ...result }));
    } catch (err) {
      res.writeHead(err.status || 400, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: err.message || 'Erro ao processar webhook.' }));
    }
  }

  // 2. Callback OAuth 2.0 Melhor Envio (Multilojista por vendedor + App administrativo §4, §14)
  if (pathname === '/api/shipping/oauth/callback' && req.method === 'GET') {
    try {
      const code = url.searchParams.get('code') || '';
      const st = url.searchParams.get('state') || '';
      const errParam = url.searchParams.get('error') || '';
      if (errParam) {
        let errDest = `/admin/#entregas?oauth_error=${encodeURIComponent(errParam)}`;
        try {
          const { db } = getShippingDb(baseDir);
          const stRow = st ? db.prepare('SELECT scope_type, page_id FROM shipping_oauth_states WHERE state_token = ?').get(st) : null;
          if (stRow?.scope_type === 'seller') {
            errDest = stRow.page_id
              ? `/paginas/?p=${encodeURIComponent(stRow.page_id)}&me_error=${encodeURIComponent(errParam)}#loja`
              : `/paginas/?scope=mine&me_error=${encodeURIComponent(errParam)}`;
          }
        } catch {}
        res.writeHead(302, { Location: errDest, 'Cache-Control': 'no-store' });
        return res.end();
      }
      const tok = sessionCookie(req);
      const sess = tok ? await verifySession(tok, secret) : null;
      const acc = sess ? sessionAccount((await readState()).data, sess) : null;
      const out = await completeOAuthCallback({ baseDir, code, stateParam: st, actorId: acc?.id || 'oauth_callback' });
      res.writeHead(302, { Location: out?.redirectTo || '/admin/#entregas', 'Cache-Control': 'no-store' });
      return res.end();
    } catch (err) {
      res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(`<!doctype html><html lang="pt-BR"><body style="font-family:sans-serif;padding:24px"><h2>Não foi possível concluir a autorização do Melhor Envio</h2><p>${String(err.message || '').replace(/[<>&]/g, '')}</p><p><a href="/paginas/?scope=mine">Voltar para Minhas Páginas</a> · <a href="/admin/#entregas">Maloca dos Caciques</a></p></body></html>`);
    }
  }

  // 3. Exportação CSV financeira logística (somente admin com shipping_view)
  if (pathname === '/internal/shipping/export.csv' && req.method === 'GET') {
    try {
      const authHeader = String(req.headers.authorization || '');
      const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : sessionCookie(req);
      const sess = tok ? await verifySession(tok, secret) : null;
      const state = (await readState()).data;
      const acc = sess ? sessionAccount(state, sess) : null;
      checkAdminPerm(state, acc, 'shipping_view');
      const csv = exportShippingTransactionsCsv(baseDir);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="etnias-entregas-financeiro.csv"',
        'Cache-Control': 'private, no-store'
      });
      return res.end(csv);
    } catch (err) {
      res.writeHead(err.status || 403, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: err.message || 'Acesso negado.' }));
    }
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end('{"error":"Rota de logística não encontrada."}');
}
