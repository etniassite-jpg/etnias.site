// Etnias Pagamentos 2.0 — Banco de Dados Financeiro Isolado (SQLite WAL — `payments.sqlite`).
// Implementa todas as tabelas obrigatórias (§5.1–§5.8), conciliação (§8), histórico de comissões (§9),
// triggers de imutabilidade no banco e livro contábil de partidas dobradas (Débito = Crédito).
import { mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { encryptSensitive, decryptSensitive } from './payments-pix.mjs';

export const PAYMENT_MODULES = ['mercado', 'coleta', 'servicos', 'eventos', 'fotografos'];
export const PAYMENT_STATUSES = [
  'pending',
  'proof_submitted',
  'under_review',
  'confirmed',
  'rejected',
  'expired',
  'cancelled',
  'refunded'
];
export const PAYOUT_STATUSES = ['requested', 'approved', 'paid', 'rejected', 'cancelled'];

export const CANONICAL_ACCOUNTS = [
  { id: 'acc_banco_central', code: '1001', name: 'Banco central', account_type: 'asset', module: 'geral', description: 'Conta bancária central de recebimento da Etnias Tecnologia.' },
  { id: 'acc_valores_identificar', code: '1002', name: 'Valores a identificar', account_type: 'liability', module: 'geral', description: 'Créditos identificados no extrato bancário ainda sem transação vinculada.' },
  { id: 'acc_vendedores_pagar', code: '2001', name: 'Valores de vendedores a pagar', account_type: 'liability', module: 'mercado', description: 'Obrigações líquidas de vendas do Mercado destinadas aos vendedores.' },
  { id: 'acc_projetos_destinar', code: '2002', name: 'Valores de projetos a destinar', account_type: 'liability', module: 'coleta', description: 'Contribuições confirmadas destinadas aos projetos da Coleta.' },
  { id: 'acc_eventos_repassar', code: '2003', name: 'Valores de eventos a repassar', account_type: 'liability', module: 'eventos', description: 'Inscrições pagas de eventos destinadas aos organizadores.' },
  { id: 'acc_valores_devolucao', code: '2004', name: 'Valores em devolução', account_type: 'liability', module: 'geral', description: 'Valores registrados para estorno e devolução ao pagador.' },
  { id: 'acc_fretes_pagar', code: '2005', name: 'Valores de frete a liquidar', account_type: 'liability', module: 'mercado', description: 'Valores de frete cobrados no Mercado destinados à liquidação de etiquetas (Etnias Entregas / Melhor Envio).' },
  { id: 'acc_receita_propria', code: '3001', name: 'Receita própria', account_type: 'revenue', module: 'servicos', description: 'Receitas próprias da Etnias Tecnologia (planos, assinaturas e serviços).' },
  { id: 'acc_comissoes', code: '3002', name: 'Comissões', account_type: 'revenue', module: 'mercado', description: 'Comissões comerciais da plataforma sobre vendas e intermediações.' },
  { id: 'acc_tarifas_bancarias', code: '4001', name: 'Tarifas bancárias', account_type: 'expense', module: 'geral', description: 'Tarifas bancárias registradas durante a conciliação.' }
];

export const DEFAULT_SETTINGS = [
  { name: 'pix_key', value: '', module: 'geral', sensitive: 1 },
  { name: 'pix_key_type', value: 'cnpj', module: 'geral', sensitive: 0 },
  { name: 'receiver_name', value: 'Etnias Tecnologia', module: 'geral', sensitive: 0 },
  { name: 'receiver_city', value: 'Brasilia', module: 'geral', sensitive: 0 },
  { name: 'receiver_document', value: '', module: 'geral', sensitive: 1 },
  { name: 'bank_code', value: '', module: 'geral', sensitive: 0 },
  { name: 'bank_name', value: '', module: 'geral', sensitive: 0 },
  { name: 'bank_agency', value: '', module: 'geral', sensitive: 0 },
  { name: 'bank_account', value: '', module: 'geral', sensitive: 0 },
  { name: 'bank_account_type', value: 'Conta de Pagamento / Corrente', module: 'geral', sensitive: 0 },
  { name: 'bank_holder_name', value: 'Etnias Tecnologia', module: 'geral', sensitive: 0 },
  { name: 'intl_paypal_usd_url', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_paypal_eur_url', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_paypal_brl_url', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_stripe_url', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_wise_url', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_swift_bic', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_iban', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_bank_name', value: '', module: 'geral', sensitive: 0 },
  { name: 'intl_instructions', value: 'Doações internacionais via PayPal (USD, EUR ou BRL). International donations via PayPal (USD / EUR). Após concluir, anexe o comprovante abaixo para confirmação na Maloca.', module: 'geral', sensitive: 0 },
  { name: 'display_instructions', value: 'Faça o pagamento via Pix (QR Code ou Copia e Cola), Transferência Bancária (TED/Depósito) ou PayPal Internacional (USD/EUR) e anexe o comprovante para agilizar a conferência. A confirmação ocorre após a identificação do crédito no extrato bancário da Etnias Tecnologia.', module: 'geral', sensitive: 0 },
  { name: 'expiration_hours', value: '48', module: 'geral', sensitive: 0 },
  { name: 'methods_enabled', value: JSON.stringify({ pix: true, transfer_manual: true, international: true }), module: 'geral', sensitive: 0 },
  { name: 'notify_rules', value: JSON.stringify({ maraca: true, onPending: true, onReceipt: true, onConfirm: true, onReject: true, onExpire: true, onPayout: true, onRefund: true }), module: 'geral', sensitive: 0 },
  { name: 'provider_mode', value: 'manual_pix_v1', module: 'geral', sensitive: 0 },
  { name: 'market_commission_bps', value: '1000', module: 'mercado', sensitive: 0 }, // 10,00%
  { name: 'coleta_commission_bps', value: '0', module: 'coleta', sensitive: 0 },
  { name: 'eventos_commission_bps', value: '0', module: 'eventos', sensitive: 0 },
  { name: 'servicos_commission_bps', value: '0', module: 'servicos', sensitive: 0 }
];

const dbCache = new Map();

export function resolvePaymentsDir(baseDir) {
  const dir = process.env.OPY_PAYMENTS_DATA_DIR || baseDir || process.env.OPY_LOCAL_DATA_DIR || join(process.cwd(), 'data');
  mkdirSync(dir, { recursive: true });
  mkdirSync(join(dir, 'private-receipts'), { recursive: true });
  return dir;
}

export function getPaymentsDb(baseDir) {
  const dir = resolvePaymentsDir(baseDir);
  const dbPath = join(dir, 'payments.sqlite');
  if (dbCache.has(dbPath)) return dbCache.get(dbPath);

  mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = FULL;
    PRAGMA foreign_keys = ON;
    PRAGMA busy_timeout = 5000;

    -- 5.1. payments
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      transaction_code TEXT NOT NULL UNIQUE,
      idempotency_key TEXT UNIQUE,
      user_id TEXT NOT NULL,
      beneficiary_id TEXT NOT NULL DEFAULT '',
      module TEXT NOT NULL CHECK (module IN ('mercado','coleta','servicos','eventos')),
      reference_id TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      gross_amount INTEGER NOT NULL CHECK (gross_amount > 0),
      commission_rate_bps INTEGER NOT NULL DEFAULT 0 CHECK (commission_rate_bps >= 0 AND commission_rate_bps <= 10000),
      commission_amount INTEGER NOT NULL DEFAULT 0 CHECK (commission_amount >= 0),
      net_amount INTEGER NOT NULL DEFAULT 0 CHECK (net_amount >= 0),
      currency TEXT NOT NULL DEFAULT 'BRL',
      payment_method TEXT NOT NULL DEFAULT 'pix',
      status TEXT NOT NULL CHECK (status IN ('pending','proof_submitted','under_review','confirmed','rejected','expired','cancelled','refunded')),
      description TEXT NOT NULL,
      metadata_json TEXT NOT NULL DEFAULT '{}',
      pix_payload TEXT NOT NULL DEFAULT '',
      bank_reference TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      confirmed_at INTEGER,
      cancelled_at INTEGER,
      refunded_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_payments_beneficiary ON payments (beneficiary_id, module, status);
    CREATE INDEX IF NOT EXISTS idx_payments_module_ref ON payments (module, reference_id);
    CREATE INDEX IF NOT EXISTS idx_payments_status ON payments (status, created_at DESC);

    -- Imutabilidade de transações (§5.1, §7, §9, §17.5)
    CREATE TRIGGER IF NOT EXISTS trg_payments_no_delete
    BEFORE DELETE ON payments
    BEGIN
      SELECT RAISE(ABORT, 'Transações financeiras não podem ser excluídas.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_payments_lock_confirmed_values
    BEFORE UPDATE ON payments
    WHEN OLD.confirmed_at IS NOT NULL AND (
      NEW.amount != OLD.amount OR
      NEW.gross_amount != OLD.gross_amount OR
      NEW.commission_rate_bps != OLD.commission_rate_bps OR
      NEW.commission_amount != OLD.commission_amount OR
      NEW.net_amount != OLD.net_amount OR
      NEW.transaction_code != OLD.transaction_code OR
      NEW.module != OLD.module OR
      NEW.reference_id != OLD.reference_id OR
      NEW.confirmed_at IS NULL OR
      NEW.confirmed_at != OLD.confirmed_at
    )
    BEGIN
      SELECT RAISE(ABORT, 'Valores e dados centrais de transações confirmadas são imutáveis.');
    END;

    -- 5.2. payment_receipts
    CREATE TABLE IF NOT EXISTS payment_receipts (
      id TEXT PRIMARY KEY,
      payment_id TEXT NOT NULL REFERENCES payments(id),
      user_id TEXT NOT NULL,
      file_path TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      mime_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      file_size INTEGER NOT NULL DEFAULT 0,
      file_hash TEXT NOT NULL,
      submitted_at INTEGER NOT NULL,
      review_status TEXT NOT NULL DEFAULT 'pending' CHECK (review_status IN ('pending','under_review','approved','rejected')),
      reviewed_by TEXT,
      reviewed_at INTEGER,
      rejection_reason TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_receipts_payment ON payment_receipts (payment_id, submitted_at DESC);
    CREATE INDEX IF NOT EXISTS idx_receipts_hash ON payment_receipts (file_hash);
    CREATE INDEX IF NOT EXISTS idx_receipts_status ON payment_receipts (review_status, submitted_at DESC);

    -- 5.3. financial_accounts
    CREATE TABLE IF NOT EXISTS financial_accounts (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      account_type TEXT NOT NULL CHECK (account_type IN ('asset','liability','revenue','expense')),
      module TEXT NOT NULL DEFAULT 'geral',
      description TEXT NOT NULL DEFAULT '',
      active INTEGER NOT NULL DEFAULT 1,
      created_at INTEGER NOT NULL
    );

    -- 5.4. financial_ledger (Livro financeiro imutável de partidas dobradas)
    CREATE TABLE IF NOT EXISTS financial_ledger (
      id TEXT PRIMARY KEY,
      journal_code TEXT NOT NULL,
      transaction_id TEXT,
      account_id TEXT NOT NULL REFERENCES financial_accounts(id),
      entry_type TEXT NOT NULL CHECK (entry_type IN ('debit','credit')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      module TEXT NOT NULL,
      reference_id TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_ledger_journal ON financial_ledger (journal_code);
    CREATE INDEX IF NOT EXISTS idx_ledger_tx ON financial_ledger (transaction_id);
    CREATE INDEX IF NOT EXISTS idx_ledger_account ON financial_ledger (account_id, module, created_at DESC);

    CREATE TRIGGER IF NOT EXISTS trg_ledger_no_delete
    BEFORE DELETE ON financial_ledger
    BEGIN
      SELECT RAISE(ABORT, 'Lançamentos do livro financeiro não podem ser excluídos. Utilize estorno ou ajuste.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_ledger_no_update
    BEFORE UPDATE ON financial_ledger
    BEGIN
      SELECT RAISE(ABORT, 'Lançamentos confirmados do livro financeiro são imutáveis.');
    END;

    -- 5.5. financial_balances
    CREATE TABLE IF NOT EXISTS financial_balances (
      id TEXT PRIMARY KEY,
      account_id TEXT NOT NULL REFERENCES financial_accounts(id),
      module TEXT NOT NULL,
      available_amount INTEGER NOT NULL DEFAULT 0,
      pending_amount INTEGER NOT NULL DEFAULT 0,
      reserved_amount INTEGER NOT NULL DEFAULT 0,
      updated_at INTEGER NOT NULL,
      UNIQUE(account_id, module)
    );

    -- 5.6. payouts
    CREATE TABLE IF NOT EXISTS payouts (
      id TEXT PRIMARY KEY,
      payout_code TEXT NOT NULL UNIQUE,
      beneficiary_id TEXT NOT NULL,
      beneficiary_name TEXT NOT NULL DEFAULT '',
      bank_details_enc TEXT NOT NULL DEFAULT '',
      module TEXT NOT NULL CHECK (module IN ('mercado','coleta','eventos','servicos')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      status TEXT NOT NULL CHECK (status IN ('requested','approved','paid','rejected','cancelled')),
      requested_by TEXT NOT NULL,
      approved_by TEXT,
      executed_by TEXT,
      requested_at INTEGER NOT NULL,
      approved_at INTEGER,
      paid_at INTEGER,
      transfer_receipt TEXT NOT NULL DEFAULT '',
      rejection_reason TEXT NOT NULL DEFAULT '',
      justification TEXT NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_payouts_beneficiary ON payouts (beneficiary_id, module, status);
    CREATE INDEX IF NOT EXISTS idx_payouts_status ON payouts (status, requested_at DESC);

    CREATE TRIGGER IF NOT EXISTS trg_payouts_no_delete
    BEFORE DELETE ON payouts
    BEGIN
      SELECT RAISE(ABORT, 'Registros de repasses não podem ser excluídos.');
    END;

    -- 5.7. financial_audit_logs
    CREATE TABLE IF NOT EXISTS financial_audit_logs (
      id TEXT PRIMARY KEY,
      admin_id TEXT NOT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      old_value TEXT,
      new_value TEXT,
      justification TEXT NOT NULL DEFAULT '',
      ip_address TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON financial_audit_logs (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_audit_entity ON financial_audit_logs (entity_type, entity_id);

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
    BEFORE DELETE ON financial_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Registros de auditoria financeira são imutáveis e não podem ser apagados.');
    END;

    CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
    BEFORE UPDATE ON financial_audit_logs
    BEGIN
      SELECT RAISE(ABORT, 'Registros de auditoria financeira são imutáveis.');
    END;

    -- 5.8. payment_settings
    CREATE TABLE IF NOT EXISTS payment_settings (
      id TEXT PRIMARY KEY,
      setting_name TEXT NOT NULL,
      setting_value TEXT NOT NULL,
      module TEXT NOT NULL DEFAULT 'geral',
      is_sensitive INTEGER NOT NULL DEFAULT 0,
      updated_by TEXT NOT NULL DEFAULT 'system',
      updated_at INTEGER NOT NULL,
      UNIQUE(setting_name, module)
    );

    -- 8. Conciliação bancária
    CREATE TABLE IF NOT EXISTS bank_reconciliations (
      id TEXT PRIMARY KEY,
      period_label TEXT NOT NULL,
      opening_balance INTEGER NOT NULL DEFAULT 0,
      closing_bank_balance INTEGER NOT NULL DEFAULT 0,
      ledger_balance INTEGER NOT NULL DEFAULT 0,
      divergence_amount INTEGER NOT NULL DEFAULT 0,
      justification TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      closed_at INTEGER
    );

    CREATE TABLE IF NOT EXISTS bank_statement_entries (
      id TEXT PRIMARY KEY,
      reconciliation_id TEXT REFERENCES bank_reconciliations(id),
      entry_kind TEXT NOT NULL CHECK (entry_kind IN ('credit_matched','credit_unidentified','credit_duplicate','bank_fee','payout_outflow','refund_outflow','adjustment')),
      direction TEXT NOT NULL CHECK (direction IN ('in','out')),
      amount INTEGER NOT NULL CHECK (amount > 0),
      bank_date TEXT NOT NULL DEFAULT '',
      bank_ref TEXT NOT NULL DEFAULT '',
      payment_id TEXT REFERENCES payments(id),
      payout_id TEXT REFERENCES payouts(id),
      description TEXT NOT NULL,
      justification TEXT NOT NULL DEFAULT '',
      resolved INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_bank_stmt_created ON bank_statement_entries (created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_bank_stmt_payment ON bank_statement_entries (payment_id);

    -- 9. Histórico contratual de comissões
    CREATE TABLE IF NOT EXISTS commission_history (
      id TEXT PRIMARY KEY,
      module TEXT NOT NULL,
      scope_id TEXT NOT NULL DEFAULT 'default',
      old_rate_bps INTEGER NOT NULL,
      new_rate_bps INTEGER NOT NULL,
      justification TEXT NOT NULL,
      changed_by TEXT NOT NULL,
      created_at INTEGER NOT NULL
    );
  `);

  // Seed contas contábeis canônicas e configurações iniciais (idempotente)
  const now = Date.now();
  const insAcc = db.prepare(`
    INSERT OR IGNORE INTO financial_accounts (id, code, name, account_type, module, description, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const a of CANONICAL_ACCOUNTS) {
    insAcc.run(a.id, a.code, a.name, a.account_type, a.module, a.description, now);
  }
  const insSet = db.prepare(`
    INSERT OR IGNORE INTO payment_settings (id, setting_name, setting_value, module, is_sensitive, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, 'system', ?)
  `);
  for (const s of DEFAULT_SETTINGS) {
    const val = s.sensitive && s.value ? encryptSensitive(s.value) : s.value;
    insSet.run(`set_${s.module}_${s.name}`, s.name, val, s.module, s.sensitive, now);
  }

  const handle = { db, dbPath, dir, receiptsDir: join(dir, 'private-receipts') };
  dbCache.set(dbPath, handle);
  return handle;
}

export function closePaymentsDb(baseDir) {
  const dir = resolvePaymentsDir(baseDir);
  const dbPath = join(dir, 'payments.sqlite');
  const handle = dbCache.get(dbPath);
  if (handle) {
    try { handle.db.close(); } catch {}
    dbCache.delete(dbPath);
  }
}

// Executa operação atômica no SQLite (rollback automático em erro)
export function withTx(db, fn) {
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

// Registra trilha de auditoria imutável (§5.7)
export function writeAudit(db, { adminId, action, entityType, entityId, oldValue = null, newValue = null, justification = '', ipAddress = '' }, now = Date.now()) {
  const id = randomUUID();
  db.prepare(`
    INSERT INTO financial_audit_logs (id, admin_id, action, entity_type, entity_id, old_value, new_value, justification, ip_address, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(adminId || 'system'),
    String(action || 'unknown'),
    String(entityType || 'system'),
    String(entityId || ''),
    oldValue !== null && oldValue !== undefined ? JSON.stringify(oldValue) : null,
    newValue !== null && newValue !== undefined ? JSON.stringify(newValue) : null,
    String(justification || '').slice(0, 500),
    String(ipAddress || '').slice(0, 80),
    now
  );
  return id;
}

// Partidas dobradas atômicas (§5.4) + derivação consistente de financial_balances (§5.5)
export function postDoubleEntry(db, entries, { transactionId = null, module = 'geral', referenceId = '', createdBy = 'system', now = Date.now() } = {}) {
  if (!Array.isArray(entries) || entries.length < 2) {
    throw Object.assign(new Error('Lançamento contábil exige ao menos um débito e um crédito.'), { status: 400 });
  }
  let debits = 0;
  let credits = 0;
  for (const e of entries) {
    const amt = Math.round(Number(e.amount) || 0);
    if (amt <= 0) throw Object.assign(new Error('Valor do lançamento contábil deve ser maior que zero.'), { status: 400 });
    if (e.entryType === 'debit') debits += amt;
    else if (e.entryType === 'credit') credits += amt;
    else throw Object.assign(new Error('Tipo de lançamento inválido (use debit ou credit).'), { status: 400 });
  }
  if (debits !== credits || debits <= 0) {
    throw Object.assign(new Error(`Partidas dobradas desbalanceadas: débito (${debits}) != crédito (${credits}).`), { status: 500 });
  }
  const journalCode = `JRN-${new Date(now).toISOString().slice(0, 10).replace(/-/g, '')}-${randomUUID().slice(0, 8).toUpperCase()}`;
  const ins = db.prepare(`
    INSERT INTO financial_ledger (id, journal_code, transaction_id, account_id, entry_type, amount, module, reference_id, description, created_by, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const touched = new Set();
  for (const e of entries) {
    const amt = Math.round(Number(e.amount));
    const entryMod = e.module || module || 'geral';
    ins.run(
      randomUUID(),
      journalCode,
      transactionId || null,
      e.accountId,
      e.entryType,
      amt,
      entryMod,
      String(e.referenceId ?? referenceId ?? ''),
      String(e.description || '').slice(0, 300),
      String(createdBy || 'system'),
      now
    );
    touched.add(`${e.accountId}|${entryMod}`);
  }
  recalculateBalances(db, [...touched], now);
  return { journalCode, totalAmount: debits, entriesCount: entries.length };
}

// Recalcula financial_balances diretamente do livro financeiro e obrigações pendentes/reservadas (§5.5)
export function recalculateBalances(db, accountModulePairs = null, now = Date.now()) {
  const accounts = db.prepare('SELECT id, account_type, module FROM financial_accounts').all();
  const accTypeById = new Map(accounts.map(a => [a.id, a.account_type]));

  // Agrega débitos e créditos do livro financeiro por (account_id, module)
  const rows = db.prepare(`
    SELECT account_id, module,
      COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE 0 END), 0) AS debits,
      COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE 0 END), 0) AS credits
    FROM financial_ledger
    GROUP BY account_id, module
  `).all();

  // Pendentes (pagamentos ainda não confirmados) por módulo
  const pendingRows = db.prepare(`
    SELECT module, COALESCE(SUM(net_amount), 0) AS net_pending, COALESCE(SUM(commission_amount), 0) AS comm_pending, COALESCE(SUM(gross_amount), 0) AS gross_pending
    FROM payments
    WHERE status IN ('pending','proof_submitted','under_review')
    GROUP BY module
  `).all();
  const pendingByMod = new Map(pendingRows.map(r => [r.module, r]));

  // Reservados (repasses solicitados/aprovados ainda não pagos) por módulo
  const reservedRows = db.prepare(`
    SELECT module, COALESCE(SUM(amount), 0) AS reserved
    FROM payouts
    WHERE status IN ('requested','approved')
    GROUP BY module
  `).all();
  const reservedByMod = new Map(reservedRows.map(r => [r.module, Number(r.reserved || 0)]));

  const ledgerMap = new Map();
  for (const r of rows) {
    const type = accTypeById.get(r.account_id) || 'asset';
    // Ativo e Despesa têm natureza devedora (débito - crédito); Passivo e Receita têm natureza credora (crédito - débito)
    const net = (type === 'asset' || type === 'expense')
      ? Number(r.debits) - Number(r.credits)
      : Number(r.credits) - Number(r.debits);
    ledgerMap.set(`${r.account_id}|${r.module}`, net);
  }

  const pairKeys = new Set(ledgerMap.keys());
  for (const a of accounts) pairKeys.add(`${a.id}|${a.module}`);
  if (Array.isArray(accountModulePairs)) for (const k of accountModulePairs) pairKeys.add(k);

  const upsert = db.prepare(`
    INSERT INTO financial_balances (id, account_id, module, available_amount, pending_amount, reserved_amount, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(account_id, module) DO UPDATE SET
      available_amount = excluded.available_amount,
      pending_amount = excluded.pending_amount,
      reserved_amount = excluded.reserved_amount,
      updated_at = excluded.updated_at
  `);

  for (const key of pairKeys) {
    const [accountId, mod] = key.split('|');
    if (!accTypeById.has(accountId)) continue;
    const ledgerBal = ledgerMap.get(key) || 0;
    let pendingAmt = 0;
    let reservedAmt = 0;
    if (accountId === 'acc_vendedores_pagar' && mod === 'mercado') {
      pendingAmt = Number(pendingByMod.get('mercado')?.net_pending || 0);
      reservedAmt = reservedByMod.get('mercado') || 0;
    } else if (accountId === 'acc_projetos_destinar' && mod === 'coleta') {
      pendingAmt = Number(pendingByMod.get('coleta')?.net_pending || 0);
      reservedAmt = reservedByMod.get('coleta') || 0;
    } else if (accountId === 'acc_eventos_repassar' && mod === 'eventos') {
      pendingAmt = Number(pendingByMod.get('eventos')?.net_pending || 0);
      reservedAmt = reservedByMod.get('eventos') || 0;
    } else if (accountId === 'acc_receita_propria' && mod === 'servicos') {
      pendingAmt = Number(pendingByMod.get('servicos')?.gross_pending || 0);
    } else if (accountId === 'acc_comissoes') {
      pendingAmt = Number(pendingByMod.get(mod)?.comm_pending || 0);
    } else if (accountId === 'acc_banco_central' && mod === 'geral') {
      pendingAmt = [...pendingByMod.values()].reduce((s, r) => s + Number(r.gross_pending || 0), 0);
      reservedAmt = [...reservedByMod.values()].reduce((s, n) => s + n, 0);
    }
    const availableAmt = (accountId === 'acc_vendedores_pagar' || accountId === 'acc_projetos_destinar' || accountId === 'acc_eventos_repassar')
      ? Math.max(0, ledgerBal - reservedAmt)
      : ledgerBal;
    upsert.run(`bal_${accountId}_${mod}`, accountId, mod, availableAmt, pendingAmt, reservedAmt, now);
  }
}

export function readAllSettings(db, { revealSensitive = false } = {}) {
  const rows = db.prepare('SELECT * FROM payment_settings').all();
  const map = {};
  for (const r of rows) {
    const k = r.module === 'geral' ? r.setting_name : `${r.module}.${r.setting_name}`;
    const raw = r.is_sensitive ? decryptSensitive(r.setting_value) : r.setting_value;
    map[k] = revealSensitive ? raw : (r.is_sensitive && raw ? `${raw.slice(0, 3)}•••${raw.slice(-3)}` : raw);
    if (r.module === 'geral') map[r.setting_name] = map[k];
  }
  return map;
}

export function getSetting(db, settingName, module = 'geral') {
  const row = db.prepare('SELECT setting_value, is_sensitive FROM payment_settings WHERE setting_name = ? AND module = ?').get(settingName, module);
  if (!row) return '';
  return row.is_sensitive ? decryptSensitive(row.setting_value) : row.setting_value;
}

export function setSetting(db, { settingName, value, module = 'geral', isSensitive = false, updatedBy = 'system', now = Date.now() }) {
  const stored = isSensitive && value ? encryptSensitive(String(value)) : String(value ?? '');
  db.prepare(`
    INSERT INTO payment_settings (id, setting_name, setting_value, module, is_sensitive, updated_by, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(setting_name, module) DO UPDATE SET
      setting_value = excluded.setting_value,
      is_sensitive = excluded.is_sensitive,
      updated_by = excluded.updated_by,
      updated_at = excluded.updated_at
  `).run(`set_${module}_${settingName}`, settingName, stored, module, isSensitive ? 1 : 0, String(updatedBy), now);
}

// Backup atômico (VACUUM INTO) + teste de integridade/restauração (§13, §16)
export function backupAndVerifyPaymentsDb(baseDir, backupFilePath) {
  const { db, dir } = getPaymentsDb(baseDir);
  const target = backupFilePath || join(dir, `payments-backup-${Date.now()}.sqlite`);
  const safeTarget = target.replace(/'/g, "''");
  db.exec(`VACUUM INTO '${safeTarget}'`);
  const verifyDb = new DatabaseSync(target, { readOnly: true });
  try {
    const check = verifyDb.prepare('PRAGMA integrity_check').get();
    const paymentsCount = verifyDb.prepare('SELECT COUNT(*) AS c FROM payments').get().c;
    const ledgerCount = verifyDb.prepare('SELECT COUNT(*) AS c FROM financial_ledger').get().c;
    const auditCount = verifyDb.prepare('SELECT COUNT(*) AS c FROM financial_audit_logs').get().c;
    const size = existsSync(target) ? statSync(target).size : 0;
    return {
      ok: check?.integrity_check === 'ok',
      integrity: check?.integrity_check || 'unknown',
      filePath: target,
      sizeBytes: size,
      counts: { payments: paymentsCount, ledger: ledgerCount, auditLogs: auditCount }
    };
  } finally {
    verifyDb.close();
  }
}
