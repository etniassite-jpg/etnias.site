// Etnias Entregas 2.0 — Banco de Dados Logístico Isolado (SQLite WAL — `shipping.sqlite`).
// Implementa todas as 9 tabelas obrigatórias (§13.1–§13.9), trilha de auditoria logística,
// fila de processamento resiliente (§16.10), proteção contra duplicidade de etiquetas e triggers de preservação (§16.13–§16.14).
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const SHIPPING_STATUSES = [
  'aguardando_pagamento',
  'aguardando_preparacao',
  'aguardando_etiqueta',
  'etiqueta_gerada',
  'aguardando_postagem',
  'postado',
  'em_transito',
  'saiu_para_entrega',
  'entregue',
  'tentativa_de_entrega',
  'devolucao',
  'cancelado',
  'problema_no_envio'
];

export const SHIPPING_STATUS_LABELS = {
  aguardando_pagamento: 'Aguardando pagamento',
  aguardando_preparacao: 'Aguardando preparação',
  aguardando_etiqueta: 'Aguardando etiqueta',
  etiqueta_gerada: 'Etiqueta gerada',
  aguardando_postagem: 'Aguardando postagem',
  postado: 'Postado',
  em_transito: 'Em trânsito',
  saiu_para_entrega: 'Saiu para entrega',
  entregue: 'Entregue',
  tentativa_de_entrega: 'Tentativa de entrega',
  devolucao: 'Devolução',
  cancelado: 'Cancelado',
  problema_no_envio: 'Problema no envio'
};

export const LABEL_STATUSES = [
  'pending',
  'cart_added',
  'purchased',
  'generating',
  'generated',
  'printed',
  'cancelled',
  'failed'
];

const dbCache = new Map();

export function resolveShippingDir(baseDir) {
  const dir = process.env.OPY_SHIPPING_DATA_DIR || baseDir || process.env.OPY_LOCAL_DATA_DIR || join(process.cwd(), 'data');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function centsToDecimal(cents) {
  const n = Math.round(Number(cents) || 0);
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs / 100);
  const frac = String(abs % 100).padStart(2, '0');
  return `${sign}${whole}.${frac}`;
}

export function decimalToCents(val) {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.round(val * 100);
  const raw = String(val ?? '').trim().replace(/[^\d.,-]/g, '');
  if (!raw) return 0;
  const normalized = raw.includes(',') && raw.includes('.')
    ? raw.replace(/\./g, '').replace(',', '.')
    : raw.includes(',')
      ? raw.replace(',', '.')
      : raw;
  const sign = normalized.startsWith('-') ? -1 : 1;
  const clean = normalized.replace(/^-/, '');
  const [w = '0', f = ''] = clean.split('.');
  const whole = Number.parseInt(w || '0', 10);
  const frac = Number.parseInt((f + '00').slice(0, 2), 10);
  if (!Number.isFinite(whole) || !Number.isFinite(frac)) return 0;
  return sign * (whole * 100 + frac);
}

export function formatDecimalFixed(val, decimals = 2) {
  const num = Number(String(val ?? '').replace(',', '.'));
  if (!Number.isFinite(num)) return (0).toFixed(decimals);
  return num.toFixed(decimals);
}

export function getShippingDb(baseDir) {
  const dir = resolveShippingDir(baseDir);
  const dbPath = join(dir, 'shipping.sqlite');
  if (dbCache.has(dbPath)) return dbCache.get(dbPath);

  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    -- 13.1. shipping_settings (nunca armazenar tokens em texto aberto)
    CREATE TABLE IF NOT EXISTS shipping_settings (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'melhor_envio',
      environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
      client_id TEXT NOT NULL DEFAULT '',
      encrypted_credentials_reference TEXT NOT NULL DEFAULT '',
      integration_status TEXT NOT NULL DEFAULT 'disconnected' CHECK (integration_status IN ('disconnected','connected','token_expired','error')),
      redirect_uri TEXT NOT NULL DEFAULT '',
      oauth_state TEXT NOT NULL DEFAULT '',
      user_agent_email TEXT NOT NULL DEFAULT 'contato@etnias.site',
      auto_buy_labels INTEGER NOT NULL DEFAULT 0,
      allow_seller_label_trigger INTEGER NOT NULL DEFAULT 1,
      last_error TEXT NOT NULL DEFAULT '',
      last_sync_at INTEGER,
      updated_at INTEGER NOT NULL
    );

    -- 13.2. shipping_seller_addresses (múltiplos endereços de origem por loja/vendedor)
    CREATE TABLE IF NOT EXISTS shipping_seller_addresses (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      page_id TEXT NOT NULL DEFAULT '',
      address_name TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      postal_code TEXT NOT NULL,
      street TEXT NOT NULL,
      number TEXT NOT NULL,
      complement TEXT NOT NULL DEFAULT '',
      neighborhood TEXT NOT NULL DEFAULT '',
      city TEXT NOT NULL,
      state TEXT NOT NULL,
      document_reference TEXT NOT NULL DEFAULT '',
      document_masked TEXT NOT NULL DEFAULT '',
      is_default INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_addr_seller ON shipping_seller_addresses (seller_id, page_id, active);

    -- 13.3. shipping_packages (dados logísticos obrigatórios de embalagem por produto)
    CREATE TABLE IF NOT EXISTS shipping_packages (
      id TEXT PRIMARY KEY,
      product_id TEXT NOT NULL UNIQUE,
      seller_id TEXT NOT NULL DEFAULT '',
      page_id TEXT NOT NULL DEFAULT '',
      origin_address_id TEXT REFERENCES shipping_seller_addresses(id),
      weight DECIMAL(10,3) NOT NULL DEFAULT '0.000',
      height DECIMAL(10,2) NOT NULL DEFAULT '0.00',
      width DECIMAL(10,2) NOT NULL DEFAULT '0.00',
      length DECIMAL(10,2) NOT NULL DEFAULT '0.00',
      declared_value DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      is_physical INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_pkg_product ON shipping_packages (product_id);
    CREATE INDEX IF NOT EXISTS idx_ship_pkg_origin ON shipping_packages (origin_address_id);

    -- 13.4. shipping_quotes (cotações em tempo real)
    CREATE TABLE IF NOT EXISTS shipping_quotes (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL DEFAULT '',
      seller_id TEXT NOT NULL,
      origin_address_id TEXT NOT NULL DEFAULT '',
      destination_postal_code TEXT NOT NULL,
      service_id TEXT NOT NULL,
      service_name TEXT NOT NULL DEFAULT '',
      company_name TEXT NOT NULL,
      price DECIMAL(12,2) NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
      delivery_time INTEGER NOT NULL DEFAULT 0,
      quote_payload TEXT NOT NULL DEFAULT '{}',
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_quotes_lookup ON shipping_quotes (seller_id, destination_postal_code, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ship_quotes_order ON shipping_quotes (order_id);

    -- 13.5. shipping_orders (envios separados por vendedor e origem)
    CREATE TABLE IF NOT EXISTS shipping_orders (
      id TEXT PRIMARY KEY,
      order_id TEXT NOT NULL,
      shipment_group_key TEXT NOT NULL DEFAULT '',
      seller_id TEXT NOT NULL,
      buyer_id TEXT NOT NULL DEFAULT '',
      page_id TEXT NOT NULL DEFAULT '',
      provider TEXT NOT NULL DEFAULT 'melhor_envio',
      provider_shipment_id TEXT NOT NULL DEFAULT '',
      provider_protocol TEXT NOT NULL DEFAULT '',
      service_id TEXT NOT NULL,
      service_name TEXT NOT NULL DEFAULT '',
      company_name TEXT NOT NULL DEFAULT '',
      origin_address_id TEXT NOT NULL DEFAULT '',
      destination_address_id TEXT NOT NULL DEFAULT '',
      destination_snapshot_json TEXT NOT NULL DEFAULT '{}',
      items_snapshot_json TEXT NOT NULL DEFAULT '[]',
      packages_json TEXT NOT NULL DEFAULT '[]',
      freight_amount DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      freight_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (freight_amount_cents >= 0),
      label_cost DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      label_cost_cents INTEGER NOT NULL DEFAULT 0 CHECK (label_cost_cents >= 0),
      status TEXT NOT NULL CHECK (status IN (
        'aguardando_pagamento','aguardando_preparacao','aguardando_etiqueta',
        'etiqueta_gerada','aguardando_postagem','postado','em_transito',
        'saiu_para_entrega','entregue','tentativa_de_entrega','devolucao',
        'cancelado','problema_no_envio'
      )),
      tracking_code TEXT NOT NULL DEFAULT '',
      estimated_delivery_days INTEGER NOT NULL DEFAULT 0,
      quote_id TEXT NOT NULL DEFAULT '',
      idempotency_key TEXT UNIQUE,
      last_error TEXT NOT NULL DEFAULT '',
      retry_count INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_orders_order ON shipping_orders (order_id);
    CREATE INDEX IF NOT EXISTS idx_ship_orders_seller ON shipping_orders (seller_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ship_orders_buyer ON shipping_orders (buyer_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ship_orders_provider ON shipping_orders (provider_shipment_id);
    CREATE INDEX IF NOT EXISTS idx_ship_orders_tracking ON shipping_orders (tracking_code);

    -- Regra §16.14: não apagar registros de envios (nem cancelados)
    CREATE TRIGGER IF NOT EXISTS trg_shipping_orders_no_delete
    BEFORE DELETE ON shipping_orders
    BEGIN
      SELECT RAISE(ABORT, 'Registros de envios não podem ser excluídos.');
    END;

    -- 13.6. shipping_labels (etiquetas com proteção contra duplicidade)
    CREATE TABLE IF NOT EXISTS shipping_labels (
      id TEXT PRIMARY KEY,
      shipping_order_id TEXT NOT NULL REFERENCES shipping_orders(id),
      provider_label_id TEXT NOT NULL DEFAULT '',
      label_url TEXT NOT NULL DEFAULT '',
      label_status TEXT NOT NULL CHECK (label_status IN ('pending','cart_added','purchased','generating','generated','printed','cancelled','failed')),
      generated_at INTEGER,
      printed_at INTEGER,
      cancelled_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_labels_order ON shipping_labels (shipping_order_id, created_at DESC);
    -- Impede gerar duas etiquetas ativas simultâneas para o mesmo envio (§8, §16.6)
    CREATE UNIQUE INDEX IF NOT EXISTS uq_ship_labels_active
      ON shipping_labels (shipping_order_id)
      WHERE label_status NOT IN ('cancelled','failed');

    CREATE TRIGGER IF NOT EXISTS trg_shipping_labels_no_delete
    BEFORE DELETE ON shipping_labels
    BEGIN
      SELECT RAISE(ABORT, 'Registros de etiquetas não podem ser excluídos.');
    END;

    -- 13.7. shipping_tracking_events (histórico preservado de rastreamento §16.13)
    CREATE TABLE IF NOT EXISTS shipping_tracking_events (
      id TEXT PRIMARY KEY,
      shipping_order_id TEXT NOT NULL REFERENCES shipping_orders(id),
      event_code TEXT NOT NULL,
      event_description TEXT NOT NULL,
      event_location TEXT NOT NULL DEFAULT '',
      event_date INTEGER NOT NULL,
      provider_payload TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_track_order ON shipping_tracking_events (shipping_order_id, event_date DESC);
    CREATE UNIQUE INDEX IF NOT EXISTS uq_ship_track_dedup
      ON shipping_tracking_events (shipping_order_id, event_code, event_date, event_description);

    CREATE TRIGGER IF NOT EXISTS trg_shipping_tracking_no_delete
    BEFORE DELETE ON shipping_tracking_events
    BEGIN
      SELECT RAISE(ABORT, 'Histórico de rastreamento não pode ser excluído.');
    END;

    -- 13.8. shipping_webhook_logs (proteção contra processamento duplicado de eventos)
    CREATE TABLE IF NOT EXISTS shipping_webhook_logs (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL DEFAULT 'melhor_envio',
      event_id TEXT NOT NULL UNIQUE,
      event_type TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL,
      received_at INTEGER NOT NULL,
      processed_at INTEGER,
      processing_status TEXT NOT NULL DEFAULT 'received' CHECK (processing_status IN ('received','processed','ignored','failed')),
      error_message TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_ship_wh_received ON shipping_webhook_logs (received_at DESC);

    -- 13.9. shipping_transactions (controle financeiro logístico — DECIMAL, nunca FLOAT)
    CREATE TABLE IF NOT EXISTS shipping_transactions (
      id TEXT PRIMARY KEY,
      shipping_order_id TEXT NOT NULL UNIQUE REFERENCES shipping_orders(id),
      payment_id TEXT NOT NULL DEFAULT '',
      freight_charged DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      freight_charged_cents INTEGER NOT NULL DEFAULT 0,
      label_cost DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      label_cost_cents INTEGER NOT NULL DEFAULT 0,
      difference_amount DECIMAL(12,2) NOT NULL DEFAULT '0.00',
      difference_amount_cents INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','freight_paid','label_purchased','reconciled','cancelled','refunded')),
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_tx_payment ON shipping_transactions (payment_id);

    -- Auditoria logística imutável (§16.7)
    CREATE TABLE IF NOT EXISTS shipping_audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      detail_json TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_audit_created ON shipping_audit_logs (created_at DESC);

    CREATE TRIGGER IF NOT EXISTS trg_shipping_audit_no_delete
    BEFORE DELETE ON shipping_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Logs de auditoria logística são imutáveis.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_shipping_audit_no_update
    BEFORE UPDATE ON shipping_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Logs de auditoria logística são imutáveis.');
    END;

    -- Fila de processamento assíncrono/reprocessamento (§16.8–§16.10)
    CREATE TABLE IF NOT EXISTS shipping_queue (
      id TEXT PRIMARY KEY,
      job_type TEXT NOT NULL,
      shipping_order_id TEXT NOT NULL DEFAULT '',
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','done','failed')),
      attempts INTEGER NOT NULL DEFAULT 0,
      max_attempts INTEGER NOT NULL DEFAULT 5,
      last_error TEXT NOT NULL DEFAULT '',
      next_attempt_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_queue_status ON shipping_queue (status, next_attempt_at ASC);

    -- Integração Multilojista OAuth 2.0 por loja e vendedor (cada loja conecta sua própria conta Melhor Envio)
    CREATE TABLE IF NOT EXISTS shipping_seller_integrations (
      id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL,
      page_id TEXT NOT NULL DEFAULT '',
      provider TEXT NOT NULL DEFAULT 'melhor_envio',
      environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
      encrypted_access_token TEXT NOT NULL DEFAULT '',
      encrypted_refresh_token TEXT NOT NULL DEFAULT '',
      expires_at INTEGER,
      refresh_expires_at INTEGER,
      status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected','connected','token_expired','error')),
      provider_user_id TEXT NOT NULL DEFAULT '',
      provider_user_name TEXT NOT NULL DEFAULT '',
      provider_user_email TEXT NOT NULL DEFAULT '',
      available_carriers_json TEXT NOT NULL DEFAULT '[]',
      connected_at INTEGER,
      last_error TEXT NOT NULL DEFAULT '',
      last_sync_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      UNIQUE(seller_id, page_id, environment)
    );
    CREATE INDEX IF NOT EXISTS idx_ship_seller_int_status ON shipping_seller_integrations (environment, status);
    CREATE INDEX IF NOT EXISTS idx_ship_seller_int_page ON shipping_seller_integrations (page_id, environment);

    -- Preferências individuais de envio por loja (§4: prazo de preparo, transportadoras desabilitadas, opções de etiqueta)
    CREATE TABLE IF NOT EXISTS shipping_store_preferences (
      page_id TEXT PRIMARY KEY,
      seller_id TEXT NOT NULL DEFAULT '',
      extra_handling_days INTEGER NOT NULL DEFAULT 0 CHECK (extra_handling_days >= 0 AND extra_handling_days <= 30),
      disabled_services_json TEXT NOT NULL DEFAULT '[]',
      use_insurance INTEGER NOT NULL DEFAULT 1,
      use_receipt INTEGER NOT NULL DEFAULT 0,
      use_own_hand INTEGER NOT NULL DEFAULT 0,
      non_commercial INTEGER NOT NULL DEFAULT 1,
      updated_at INTEGER NOT NULL
    );

    -- Estados OAuth 2.0 concorrentes (suporta múltiplos vendedores autorizando ao mesmo tempo com expiração 15 min)
    CREATE TABLE IF NOT EXISTS shipping_oauth_states (
      state_token TEXT PRIMARY KEY,
      scope_type TEXT NOT NULL CHECK (scope_type IN ('seller','central')),
      seller_id TEXT NOT NULL DEFAULT '',
      page_id TEXT NOT NULL DEFAULT '',
      actor_id TEXT NOT NULL DEFAULT '',
      environment TEXT NOT NULL DEFAULT 'sandbox',
      redirect_uri TEXT NOT NULL,
      expires_at INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ship_oauth_expires ON shipping_oauth_states (expires_at);
  `);

  // Migração não-destrutiva v2 (§3/§4): permite múltiplas lojas do mesmo proprietário terem conexões independentes
  const intSql = db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='shipping_seller_integrations'").get()?.sql || '';
  if (intSql.includes('UNIQUE(seller_id, environment)') && !intSql.includes('UNIQUE(seller_id, page_id, environment)')) {
    db.exec(`
      BEGIN IMMEDIATE;
      CREATE TABLE shipping_seller_integrations_v2 (
        id TEXT PRIMARY KEY,
        seller_id TEXT NOT NULL,
        page_id TEXT NOT NULL DEFAULT '',
        provider TEXT NOT NULL DEFAULT 'melhor_envio',
        environment TEXT NOT NULL DEFAULT 'sandbox' CHECK (environment IN ('sandbox','production')),
        encrypted_access_token TEXT NOT NULL DEFAULT '',
        encrypted_refresh_token TEXT NOT NULL DEFAULT '',
        expires_at INTEGER,
        refresh_expires_at INTEGER,
        status TEXT NOT NULL DEFAULT 'disconnected' CHECK (status IN ('disconnected','connected','token_expired','error')),
        provider_user_id TEXT NOT NULL DEFAULT '',
        provider_user_name TEXT NOT NULL DEFAULT '',
        provider_user_email TEXT NOT NULL DEFAULT '',
        available_carriers_json TEXT NOT NULL DEFAULT '[]',
        connected_at INTEGER,
        last_error TEXT NOT NULL DEFAULT '',
        last_sync_at INTEGER,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        UNIQUE(seller_id, page_id, environment)
      );
      INSERT INTO shipping_seller_integrations_v2 SELECT * FROM shipping_seller_integrations;
      DROP TABLE shipping_seller_integrations;
      ALTER TABLE shipping_seller_integrations_v2 RENAME TO shipping_seller_integrations;
      CREATE INDEX IF NOT EXISTS idx_ship_seller_int_status ON shipping_seller_integrations (environment, status);
      CREATE INDEX IF NOT EXISTS idx_ship_seller_int_page ON shipping_seller_integrations (page_id, environment);
      COMMIT;
    `);
  }

  // Migração não-destrutiva (§7): preserva pedidos/etiquetas existentes e adiciona vínculo explícito do dono do token
  const orderCols = db.prepare('PRAGMA table_info(shipping_orders)').all().map(c => c.name);
  if (!orderCols.includes('token_owner_seller_id')) {
    db.exec(`ALTER TABLE shipping_orders ADD COLUMN token_owner_seller_id TEXT NOT NULL DEFAULT ''`);
  }

  // Seed default Melhor Envio settings row (Sandbox by default per §15)
  const existingSetting = db.prepare('SELECT id FROM shipping_settings WHERE id = ?').get('melhor_envio_central');
  if (!existingSetting) {
    const now = Date.now();
    db.prepare(`
      INSERT INTO shipping_settings (id, provider, environment, client_id, encrypted_credentials_reference, integration_status, redirect_uri, oauth_state, user_agent_email, auto_buy_labels, allow_seller_label_trigger, last_error, updated_at)
      VALUES ('melhor_envio_central', 'melhor_envio', 'sandbox', '', '', 'disconnected', '', '', 'contato@etnias.site', 0, 1, '', ?)
    `).run(now);
  }

  const handle = { db, dbPath, dir };
  dbCache.set(dbPath, handle);
  return handle;
}

export function withShippingTx(db, fn) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const res = fn();
    db.exec('COMMIT');
    return res;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

export function closeShippingDbCache() {
  for (const h of dbCache.values()) {
    try { h.db.close(); } catch {}
  }
  dbCache.clear();
}
