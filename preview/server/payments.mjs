// Etnias Pagamentos 2.0 — Núcleo Financeiro Centralizado do Ecossistema OPY.
// Implementa cobranças Pix, comprovantes privados, máquina de estados (§7), partidas dobradas (§5.4),
// conciliação bancária (§8), comissões (§9), repasses 4-olhos (§10), endpoints internos (§11),
// notificações Maracá (§14) e painel completo da Maloca dos Caciques (§12).
import { createHash, randomUUID } from 'node:crypto';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import {
  PAYMENT_MODULES,
  PAYMENT_STATUSES,
  PAYOUT_STATUSES,
  getPaymentsDb,
  withTx,
  writeAudit,
  postDoubleEntry,
  recalculateBalances,
  readAllSettings,
  getSetting,
  setSetting,
  backupAndVerifyPaymentsDb
} from './payments-db.mjs';
import {
  encryptSensitive,
  decryptSensitive,
  maskPixKey,
  generateQrDataUrl,
  getPaymentProviderAdapter
} from './payments-pix.mjs';
import { hasPerm as hasPermission, activeTeamEntry } from './rbac.mjs';
import { onMarketPaymentStatusChanged } from './shipping.mjs';
import { restoreOrderStock } from './market-stock.mjs';

export const paymentUserActions = [
  'payment_create',
  'payment_submit_receipt',
  'payment_cancel'
];

export const paymentAdminActions = [
  'admin_payment_review',
  'admin_payment_confirm',
  'admin_payment_reject',
  'admin_payment_cancel',
  'admin_payment_refund',
  'admin_payment_expire_sweep',
  'admin_payment_settings_save',
  'admin_payment_commission_save',
  'admin_payment_payout_request',
  'admin_payment_payout_approve',
  'admin_payment_payout_reject',
  'admin_payment_payout_complete',
  'admin_payment_recon_open',
  'admin_payment_recon_entry',
  'admin_payment_recon_link',
  'admin_payment_recon_close',
  'admin_payment_ledger_adjust',
  'admin_payment_backup_verify'
];

export const MODULE_LABELS = {
  mercado: 'Mercado',
  coleta: 'Coleta',
  servicos: 'Serviços Etnias',
  eventos: 'Eventos',
  fotografos: 'Fotogravos Indígenas'
};

export const STATUS_LABELS = {
  pending: 'Aguardando pagamento',
  proof_submitted: 'Comprovante enviado',
  under_review: 'Em conferência',
  confirmed: 'Pagamento confirmado',
  rejected: 'Pagamento não validado',
  expired: 'Cobrança vencida',
  cancelled: 'Cobrança cancelada',
  refunded: 'Valor devolvido'
};

export const PAYOUT_STATUS_LABELS = {
  requested: 'Solicitado',
  approved: 'Aprovado (aguardando transferência)',
  paid: 'Repasse concluído',
  rejected: 'Recusado',
  cancelled: 'Cancelado'
};

const OBLIGATION_ACCOUNT_BY_MODULE = {
  mercado: 'acc_vendedores_pagar',
  coleta: 'acc_projetos_destinar',
  eventos: 'acc_eventos_repassar',
  servicos: 'acc_receita_propria',
  fotografos: 'acc_vendedores_pagar'
};

const ALLOWED_RECEIPT_MIMES = new Map([
  ['image/png', '.png'],
  ['image/jpeg', '.jpg'],
  ['image/webp', '.webp'],
  ['application/pdf', '.pdf']
]);
const MAX_RECEIPT_BYTES = 6 * 1024 * 1024;

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function clean(v, max = 300, required = false, label = 'campo') {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
}

export function formatBRL(cents) {
  const val = (Number(cents) || 0) / 100;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(val);
}

export function parseCents(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.round(raw);
  const s = String(raw || '').trim().replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const norm = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  const n = Number(norm);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

function generateTransactionCode(now = Date.now()) {
  const d = new Date(now).toISOString().slice(0, 10).replace(/-/g, '');
  return `ETN${d}${randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

function generatePayoutCode(now = Date.now()) {
  const d = new Date(now).toISOString().slice(0, 10).replace(/-/g, '');
  return `REP${d}${randomUUID().replace(/-/g, '').slice(0, 6).toUpperCase()}`;
}

function verifyMagicBytes(buf, mime) {
  if (!Buffer.isBuffer(buf) || buf.length < 8) return false;
  if (mime === 'image/png') return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47;
  if (mime === 'image/jpeg') return buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF;
  if (mime === 'image/webp') return buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP';
  if (mime === 'application/pdf') return buf.slice(0, 4).toString('ascii') === '%PDF';
  return false;
}

// Notificações Maracá do núcleo financeiro (§14)
export function pushPaymentNotice(state, userId, title, body, href = '/configuracoes/#pagamentos', now = Date.now()) {
  if (!state || !userId) return;
  state.paymentNotices ||= [];
  state.paymentNotices.unshift({
    id: randomUUID(),
    userId: String(userId),
    title: String(title || 'Etnias Pagamentos').slice(0, 120),
    body: String(body || '').slice(0, 260),
    href: String(href || '/configuracoes/#pagamentos'),
    createdAt: now
  });
  if (state.paymentNotices.length > 600) state.paymentNotices.length = 600;
}

export function paymentsMaracaItems(state, me) {
  if (!me?.id) return [];
  return (state.paymentNotices || [])
    .filter(n => n.userId === me.id)
    .slice(0, 25)
    .map(n => ({
      id: `payment:${n.id}`,
      kind: 'payment',
      destination_type: 'payment',
      destination_id: n.id,
      text: `${n.title} — ${n.body}`,
      avatar: '',
      href: n.href || '/configuracoes/#pagamentos',
      createdAt: n.createdAt
    }));
}

function checkAdminPerm(state, account, perm, env = process.env) {
  if (!account) fail(401, 'Autenticação obrigatória.');
  if (!hasPermission(state, account, perm, env)) {
    fail(403, 'Sem permissão financeira para executar esta ação.');
  }
  return activeTeamEntry(state, account, env);
}

function moduleCommissionBps(db, mod) {
  const keyMap = {
    mercado: 'market_commission_bps',
    coleta: 'coleta_commission_bps',
    eventos: 'eventos_commission_bps',
    servicos: 'servicos_commission_bps'
  };
  const raw = getSetting(db, keyMap[mod] || 'market_commission_bps', mod);
  const bps = Math.round(Number(raw) || 0);
  return Math.max(0, Math.min(5000, bps));
}

function formatPaymentRow(db, row, { includePix = false, includeReceipts = false } = {}) {
  if (!row) return null;
  let meta = {};
  try { meta = JSON.parse(row.metadata_json || '{}'); } catch {}
  const out = {
    id: row.id,
    transactionCode: row.transaction_code,
    userId: row.user_id,
    beneficiaryId: row.beneficiary_id || '',
    module: row.module,
    moduleLabel: MODULE_LABELS[row.module] || row.module,
    referenceId: row.reference_id,
    amount: row.amount,
    amountFormatted: formatBRL(row.amount),
    grossAmount: row.gross_amount,
    grossFormatted: formatBRL(row.gross_amount),
    commissionRateBps: row.commission_rate_bps,
    commissionPercent: Number((row.commission_rate_bps / 100).toFixed(2)),
    commissionAmount: row.commission_amount,
    commissionFormatted: formatBRL(row.commission_amount),
    netAmount: row.net_amount,
    netFormatted: formatBRL(row.net_amount),
    currency: row.currency,
    paymentMethod: row.payment_method,
    status: row.status,
    statusLabel: STATUS_LABELS[row.status] || row.status,
    description: row.description,
    metadata: meta,
    bankReference: row.bank_reference || '',
    rejectionReason: row.rejection_reason || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    expiresAt: row.expires_at,
    confirmedAt: row.confirmed_at || null,
    cancelledAt: row.cancelled_at || null,
    refundedAt: row.refunded_at || null
  };
  if (includePix) {
    const pixKeyRaw = getSetting(db, 'pix_key', 'geral');
    const pixKeyType = getSetting(db, 'pix_key_type', 'geral') || 'cnpj';
    const pixKey = pixKeyType === 'cnpj' ? String(pixKeyRaw || '').replace(/\D/g, '') : String(pixKeyRaw || '').trim();
    const pixKeyDisplay = pixKeyType === 'cnpj' && pixKey.length === 14
      ? `${pixKey.slice(0, 2)}.${pixKey.slice(2, 5)}.${pixKey.slice(5, 8)}/${pixKey.slice(8, 12)}-${pixKey.slice(12)}`
      : pixKey;
    const receiverName = getSetting(db, 'receiver_name', 'geral') || 'Etnias Tecnologia';
    const receiverCity = getSetting(db, 'receiver_city', 'geral') || 'Brasilia';
    const receiverDocRaw = getSetting(db, 'receiver_document', 'geral') || (pixKeyType === 'cnpj' ? pixKey : '');
    const docDigits = String(receiverDocRaw || '').replace(/\D/g, '');
    const receiverDocDisplay = docDigits.length === 14
      ? `${docDigits.slice(0, 2)}.${docDigits.slice(2, 5)}.${docDigits.slice(5, 8)}/${docDigits.slice(8, 12)}-${docDigits.slice(12)}`
      : (receiverDocRaw || '');
    const instructions = getSetting(db, 'display_instructions', 'geral');
    let methodsCfg = { pix: true, transfer_manual: true };
    try { methodsCfg = { ...methodsCfg, ...JSON.parse(getSetting(db, 'methods_enabled', 'geral') || '{}') }; } catch {}

    let pixPayload = row.pix_payload || '';
    if (!pixPayload && pixKey) {
      const adapter = getPaymentProviderAdapter(getSetting(db, 'provider_mode', 'geral'));
      pixPayload = adapter.generateCharge({
        pixKey,
        receiverName,
        receiverCity,
        amountCents: row.amount,
        transactionCode: row.transaction_code,
        description: row.description
      }).pixPayload;
    }
    out.pix = {
      enabled: methodsCfg.pix !== false,
      configured: !!pixKey,
      pixKey: pixKey || '',
      pixKeyDisplay: pixKeyDisplay || '',
      pixKeyType,
      receiverName,
      receiverCity,
      receiverDocument: receiverDocDisplay,
      instructions,
      payload: pixPayload,
      qrDataUrl: pixPayload ? generateQrDataUrl(pixPayload) : ''
    };
    const bankCode = getSetting(db, 'bank_code', 'geral') || '';
    const bankName = getSetting(db, 'bank_name', 'geral') || '';
    const bankAgency = getSetting(db, 'bank_agency', 'geral') || '';
    const bankAccount = getSetting(db, 'bank_account', 'geral') || '';
    const bankAccountType = getSetting(db, 'bank_account_type', 'geral') || 'Conta de Pagamento / Corrente';
    const bankHolderName = getSetting(db, 'bank_holder_name', 'geral') || receiverName;
    out.bankTransfer = {
      enabled: methodsCfg.transfer_manual !== false,
      configured: !!(bankCode && bankAgency && bankAccount),
      bankCode,
      bankName,
      agency: bankAgency,
      account: bankAccount,
      accountType: bankAccountType,
      holderName: bankHolderName,
      holderDocument: receiverDocDisplay,
      instructions
    };
    const paypalUsdUrl = getSetting(db, 'intl_paypal_usd_url', 'geral') || '';
    const paypalEurUrl = getSetting(db, 'intl_paypal_eur_url', 'geral') || '';
    const paypalBrlUrl = getSetting(db, 'intl_paypal_brl_url', 'geral') || '';
    const stripeUrl = getSetting(db, 'intl_stripe_url', 'geral') || '';
    const wiseUrl = getSetting(db, 'intl_wise_url', 'geral') || '';
    const swiftBic = getSetting(db, 'intl_swift_bic', 'geral') || '';
    const iban = getSetting(db, 'intl_iban', 'geral') || '';
    const intlBankName = getSetting(db, 'intl_bank_name', 'geral') || '';
    const intlInstructions = getSetting(db, 'intl_instructions', 'geral') || '';
    out.international = {
      enabled: methodsCfg.international !== false,
      configured: !!(paypalUsdUrl || paypalEurUrl || paypalBrlUrl || stripeUrl || wiseUrl || (swiftBic && iban)),
      paypalUsdUrl,
      paypalEurUrl,
      paypalBrlUrl,
      stripeUrl,
      wiseUrl,
      swiftBic,
      iban,
      bankName: intlBankName,
      instructions: intlInstructions
    };
  }
  if (includeReceipts) {
    const receipts = db.prepare(`
      SELECT id, payment_id, user_id, file_name, mime_type, file_size, file_hash, submitted_at, review_status, reviewed_by, reviewed_at, rejection_reason
      FROM payment_receipts WHERE payment_id = ? ORDER BY submitted_at DESC
    `).all(row.id);
    out.receipts = receipts.map(r => {
      const dupCount = db.prepare('SELECT COUNT(*) AS c FROM payment_receipts WHERE file_hash = ? AND payment_id != ?').get(r.file_hash, r.payment_id).c;
      return {
        id: r.id,
        paymentId: r.payment_id,
        userId: r.user_id,
        fileName: r.file_name,
        mimeType: r.mime_type,
        fileSize: r.file_size,
        fileHash: r.file_hash,
        duplicateHashElsewhere: dupCount > 0,
        submittedAt: r.submitted_at,
        reviewStatus: r.review_status,
        reviewedBy: r.reviewed_by || '',
        reviewedAt: r.reviewed_at || null,
        rejectionReason: r.rejection_reason || '',
        downloadUrl: `/internal/payments/receipt/${encodeURIComponent(r.id)}`
      };
    });
  }
  return out;
}

// --- 1. Criação de cobrança centralizada (§5.1, §6, §11) ---
export function createPayment({
  baseDir,
  state = null,
  userId,
  beneficiaryId = '',
  module,
  referenceId,
  amountCents,
  freightCents = 0,
  paymentMethod = 'pix',
  description,
  metadata = {},
  idempotencyKey = '',
  commissionRateBpsOverride = null,
  ipAddress = '',
  now = Date.now()
}) {
  if (!userId) fail(401, 'Usuário obrigatório para criar cobrança.');
  if (!PAYMENT_MODULES.includes(module)) fail(400, 'Módulo de origem inválido. Use mercado, coleta, servicos ou eventos.');
  const ref = clean(String(referenceId || ''), 120, true, 'referência do módulo');
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'O valor da cobrança deve ser maior que zero.');
  const desc = clean(String(description || `Pagamento ${MODULE_LABELS[module]}`), 240, true, 'descrição');
  const method = ['pix', 'transfer_manual'].includes(paymentMethod) ? paymentMethod : 'pix';

  const { db } = getPaymentsDb(baseDir);

  // Proteção contra duplicidade por idempotencyKey (§11, §13)
  const idem = idempotencyKey ? clean(String(idempotencyKey), 120) : '';
  if (idem) {
    const existing = db.prepare('SELECT * FROM payments WHERE idempotency_key = ?').get(idem);
    if (existing) {
      return { payment: formatPaymentRow(db, existing, { includePix: true, includeReceipts: true }), duplicate: true };
    }
  }

  // Verifica se já existe cobrança ativa para (module, reference_id, user_id)
  const existingActive = db.prepare(`
    SELECT * FROM payments
    WHERE module = ? AND reference_id = ? AND user_id = ? AND status IN ('pending','proof_submitted','under_review','confirmed')
    ORDER BY created_at DESC LIMIT 1
  `).get(module, ref, String(userId));
  if (existingActive) {
    return { payment: formatPaymentRow(db, existingActive, { includePix: true, includeReceipts: true }), duplicate: true };
  }

  // Regra de métodos ativos (§5.8)
  let methodsCfg = { pix: true, transfer_manual: true, international: true };
  try { methodsCfg = { ...methodsCfg, ...JSON.parse(getSetting(db, 'methods_enabled', 'geral') || '{}') }; } catch {}
  if (method === 'pix' && methodsCfg.pix === false) fail(409, 'Pagamentos via Pix estão temporariamente desativados nas configurações.');
  if (method === 'transfer_manual' && methodsCfg.transfer_manual === false) fail(409, 'Pagamentos via transferência bancária estão temporariamente desativados nas configurações.');
  if (method === 'international' && methodsCfg.international === false) fail(409, 'Pagamentos internacionais estão temporariamente desativados nas configurações.');

  // Regra comercial de comissão no momento da venda (§9 — nunca alterada retroativamente!)
  // Regra Etnias Entregas §7: o frete possui identificação separada dos produtos e das comissões.
  const safeFreight = module === 'mercado' ? Math.max(0, Math.min(amt, Math.round(Number(freightCents || metadata?.freightCents || 0)))) : 0;
  const productBaseCents = Math.max(0, amt - safeFreight);
  const commBps = commissionRateBpsOverride !== null && commissionRateBpsOverride !== undefined
    ? Math.max(0, Math.min(5000, Math.round(Number(commissionRateBpsOverride) || 0)))
    : moduleCommissionBps(db, module);
  const commissionAmount = module === 'servicos' ? 0 : Math.round((productBaseCents * commBps) / 10000);
  const netAmount = Math.max(0, productBaseCents - commissionAmount);
  const enrichedMetadata = {
    ...(metadata || {}),
    ...(safeFreight > 0 ? { freightCents: safeFreight, productSubtotalCents: productBaseCents } : {})
  };

  const expHours = Math.max(1, Math.min(720, Number(getSetting(db, 'expiration_hours', 'geral')) || 48));
  const expiresAt = now + expHours * 3600_000;
  const id = randomUUID();
  const txCode = generateTransactionCode(now);

  const pixKeyRaw = getSetting(db, 'pix_key', 'geral');
  const pixKeyType = getSetting(db, 'pix_key_type', 'geral') || 'cnpj';
  const pixKey = pixKeyType === 'cnpj' ? String(pixKeyRaw || '').replace(/\D/g, '') : String(pixKeyRaw || '').trim();
  const receiverName = getSetting(db, 'receiver_name', 'geral') || 'Etnias Tecnologia';
  const receiverCity = getSetting(db, 'receiver_city', 'geral') || 'Brasilia';
  const adapter = getPaymentProviderAdapter(getSetting(db, 'provider_mode', 'geral'));
  const charge = adapter.generateCharge({
    pixKey,
    receiverName,
    receiverCity,
    amountCents: amt,
    transactionCode: txCode,
    description: desc
  });

  const row = withTx(db, () => {
    db.prepare(`
      INSERT INTO payments (
        id, transaction_code, idempotency_key, user_id, beneficiary_id, module, reference_id,
        amount, gross_amount, commission_rate_bps, commission_amount, net_amount,
        currency, payment_method, status, description, metadata_json, pix_payload,
        created_at, updated_at, expires_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'BRL', ?, 'pending', ?, ?, ?, ?, ?, ?)
    `).run(
      id, txCode, idem || null, String(userId), String(beneficiaryId || ''), module, ref,
      amt, amt, commBps, commissionAmount, netAmount,
      method, desc, JSON.stringify(enrichedMetadata), charge.pixPayload || '',
      now, now, expiresAt
    );
    recalculateBalances(db, null, now);
    writeAudit(db, {
      adminId: String(userId),
      action: 'payment.created',
      entityType: 'payment',
      entityId: id,
      newValue: { transactionCode: txCode, module, referenceId: ref, amount: amt, commissionRateBps: commBps, commissionAmount, netAmount },
      justification: `Cobrança criada pelo módulo ${MODULE_LABELS[module]}`,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payments WHERE id = ?').get(id);
  });

  if (state) {
    pushPaymentNotice(
      state,
      userId,
      'Pagamento aguardando confirmação',
      `Cobrança ${txCode} (${formatBRL(amt)}) criada para ${desc}. Realize o Pix e anexe o comprovante.`,
      `/configuracoes/#pagamentos`,
      now
    );
  }
  return { payment: formatPaymentRow(db, row, { includePix: true, includeReceipts: true }), duplicate: false };
}

// --- 2. Consulta de transação / status (§11) ---
export function getPaymentById({ baseDir, id, viewerId, isAdmin = false }) {
  const { db } = getPaymentsDb(baseDir);
  const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(id || ''), String(id || ''));
  if (!row) fail(404, 'Transação não encontrada.');
  if (!isAdmin && row.user_id !== String(viewerId) && row.beneficiary_id !== String(viewerId)) {
    fail(403, 'Acesso negado a esta transação.');
  }
  return formatPaymentRow(db, row, { includePix: true, includeReceipts: true });
}

export function getPaymentStatusByCode({ baseDir, code, viewerId, isAdmin = false }) {
  const { db } = getPaymentsDb(baseDir);
  const row = db.prepare('SELECT * FROM payments WHERE transaction_code = ?').get(String(code || '').trim());
  if (!row) fail(404, 'Cobrança não encontrada.');
  if (!isAdmin && row.user_id !== String(viewerId) && row.beneficiary_id !== String(viewerId)) {
    fail(403, 'Acesso negado a esta cobrança.');
  }
  return {
    id: row.id,
    transactionCode: row.transaction_code,
    module: row.module,
    referenceId: row.reference_id,
    amount: row.amount,
    amountFormatted: formatBRL(row.amount),
    status: row.status,
    statusLabel: STATUS_LABELS[row.status] || row.status,
    confirmedAt: row.confirmed_at || null,
    expiresAt: row.expires_at
  };
}

// --- 3. Envio de comprovante privado (§5.2, §6 — NUNCA confirma pagamento!) ---
export function submitPaymentReceipt({
  baseDir,
  state = null,
  paymentId,
  userId,
  fileName = 'comprovante.png',
  dataUrl = '',
  buffer = null,
  mimeType = '',
  ipAddress = '',
  now = Date.now()
}) {
  const { db, receiptsDir } = getPaymentsDb(baseDir);
  const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
  if (!row) fail(404, 'Transação não encontrada.');
  if (row.user_id !== String(userId)) fail(403, 'Apenas o pagador pode enviar comprovante desta cobrança.');
  if (['confirmed', 'cancelled', 'expired', 'refunded'].includes(row.status)) {
    fail(409, `Não é possível anexar comprovante em transação com status "${STATUS_LABELS[row.status]}".`);
  }
  if (row.status === 'pending' && row.expires_at < now) {
    expireOverduePayments({ baseDir, state, now });
    fail(409, 'Esta cobrança venceu. Gere uma nova cobrança.');
  }

  let bytes = buffer;
  let mime = String(mimeType || '').toLowerCase();
  if (!bytes && dataUrl) {
    const m = /^data:(image\/(?:png|jpeg|jpg|webp)|application\/pdf);base64,([A-Za-z0-9+/=]+)$/i.exec(String(dataUrl).trim());
    if (!m) fail(400, 'Formato inválido. Envie PNG, JPG, WebP ou PDF.');
    mime = m[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : m[1].toLowerCase();
    bytes = Buffer.from(m[2], 'base64');
  }
  if (!Buffer.isBuffer(bytes) || !bytes.length) fail(400, 'Arquivo de comprovante vazio.');
  if (bytes.length > MAX_RECEIPT_BYTES) fail(413, 'Comprovante excede o limite de 6 MB.');
  if (!ALLOWED_RECEIPT_MIMES.has(mime)) fail(400, 'Tipo de arquivo não permitido. Use PNG, JPG, WebP ou PDF.');
  if (!verifyMagicBytes(bytes, mime)) fail(400, 'Arquivo corrompido ou assinatura inválida para o formato informado.');

  const fileHash = createHash('sha256').update(bytes).digest('hex');
  const receiptId = randomUUID();
  const ext = ALLOWED_RECEIPT_MIMES.get(mime);
  const storedFileName = `${receiptId}${ext}`;
  const filePath = join(receiptsDir, storedFileName);
  writeFileSync(filePath, bytes, { mode: 0o600 });

  const safeOriginalName = clean(String(fileName || `comprovante${ext}`), 120) || `comprovante${ext}`;

  const updated = withTx(db, () => {
    db.prepare(`
      INSERT INTO payment_receipts (id, payment_id, user_id, file_path, file_name, mime_type, file_size, file_hash, submitted_at, review_status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
    `).run(receiptId, row.id, String(userId), storedFileName, safeOriginalName, mime, bytes.length, fileHash, now);

    // REGRA FUNDAMENTAL (§6): envio de comprovante muda apenas para proof_submitted, NUNCA confirmed!
    db.prepare(`
      UPDATE payments SET status = 'proof_submitted', rejection_reason = '', updated_at = ?
      WHERE id = ? AND status IN ('pending','rejected','proof_submitted','under_review')
    `).run(now, row.id);

    writeAudit(db, {
      adminId: String(userId),
      action: 'payment.receipt_submitted',
      entityType: 'payment_receipt',
      entityId: receiptId,
      oldValue: { status: row.status },
      newValue: { status: 'proof_submitted', paymentId: row.id, fileHash, fileSize: bytes.length },
      justification: 'Comprovante enviado pelo pagador para conferência bancária manual',
      ipAddress
    }, now);

    return db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id);
  });

  if (state) {
    pushPaymentNotice(
      state,
      row.user_id,
      'Comprovante recebido',
      `Recebemos o comprovante da cobrança ${row.transaction_code}. Nossa equipe fará a conferência no extrato bancário.`,
      '/configuracoes/#pagamentos',
      now
    );
  }

  return { payment: formatPaymentRow(db, updated, { includePix: true, includeReceipts: true }), receiptId };
}

export function readPrivateReceipt({ baseDir, receiptId, viewerId, isAdmin = false }) {
  const { db, receiptsDir } = getPaymentsDb(baseDir);
  const r = db.prepare('SELECT * FROM payment_receipts WHERE id = ?').get(String(receiptId || ''));
  if (!r) fail(404, 'Comprovante não encontrado.');
  if (!isAdmin && r.user_id !== String(viewerId)) {
    fail(403, 'Comprovante protegido: acesso restrito ao titular ou administração financeira.');
  }
  const fullPath = join(receiptsDir, r.file_path);
  if (!existsSync(fullPath)) fail(404, 'Arquivo de comprovante indisponível no disco privado.');
  return {
    bytes: readFileSync(fullPath),
    mimeType: r.mime_type || 'application/octet-stream',
    fileName: r.file_name || `comprovante${extname(r.file_path)}`
  };
}

// --- 4. Vencimento automático de cobranças expiradas (§7, §14) ---
export function expireOverduePayments({ baseDir, state = null, now = Date.now() }) {
  const { db } = getPaymentsDb(baseDir);
  const overdue = db.prepare(`SELECT * FROM payments WHERE status = 'pending' AND expires_at < ?`).all(now);
  if (!overdue.length) return { expiredCount: 0 };

  withTx(db, () => {
    for (const row of overdue) {
      db.prepare(`UPDATE payments SET status = 'expired', updated_at = ? WHERE id = ? AND status = 'pending'`).run(now, row.id);
      writeAudit(db, {
        adminId: 'system',
        action: 'payment.expired',
        entityType: 'payment',
        entityId: row.id,
        oldValue: { status: 'pending' },
        newValue: { status: 'expired' },
        justification: 'Prazo de vencimento expirado sem identificação de pagamento'
      }, now);
    }
    recalculateBalances(db, null, now);
  });

  if (state) {
    for (const row of overdue) {
      pushPaymentNotice(
        state,
        row.user_id,
        'Cobrança vencida',
        `A cobrança ${row.transaction_code} (${formatBRL(row.amount)}) venceu sem confirmação.`,
        '/configuracoes/#pagamentos',
        now
      );
      try { notifyOriginModule(state, row, 'expired', now, baseDir); } catch {}
    }
  }
  return { expiredCount: overdue.length };
}

// --- 5. Fluxo Administrativo: Conferência, Confirmação Atômica, Rejeição, Cancelamento e Devolução (§6, §7) ---
export function markPaymentUnderReview({ baseDir, state, actor, paymentId, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_review');
  const { db } = getPaymentsDb(baseDir);
  const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
  if (!row) fail(404, 'Transação não encontrada.');
  if (!['pending', 'proof_submitted', 'rejected'].includes(row.status)) {
    fail(409, `Transação no status "${STATUS_LABELS[row.status]}" não pode entrar em conferência.`);
  }
  const updated = withTx(db, () => {
    db.prepare(`UPDATE payments SET status = 'under_review', updated_at = ? WHERE id = ?`).run(now, row.id);
    db.prepare(`UPDATE payment_receipts SET review_status = 'under_review', reviewed_by = ?, reviewed_at = ? WHERE payment_id = ? AND review_status = 'pending'`).run(actor.id, now, row.id);
    writeAudit(db, {
      adminId: actor.id,
      action: 'payment.under_review',
      entityType: 'payment',
      entityId: row.id,
      oldValue: { status: row.status },
      newValue: { status: 'under_review' },
      justification: 'Transação colocada em conferência bancária manual',
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id);
  });
  return { payment: formatPaymentRow(db, updated, { includePix: true, includeReceipts: true }) };
}

// Notifica módulo de origem na confirmação ou devolução (§4, §6 passo 12–13, §17.3)
function notifyOriginModule(state, paymentRow, eventType, now = Date.now(), baseDir = undefined) {
  if (!state || !paymentRow) return;
  const mod = paymentRow.module;
  const refId = paymentRow.reference_id;

  if (mod === 'mercado') {
    const order = (state.marketOrders || []).find(o => o.id === refId);
    if (order) {
      if (eventType === 'confirmed') {
        order.status = 'pago';
        order.paymentId = paymentRow.id;
        order.transactionCode = paymentRow.transaction_code;
        order.paidAt = now;
        order.commissionCents = paymentRow.commission_amount;
        order.sellerNetCents = paymentRow.net_amount;
        order.updatedAt = now;
        if (order.sellerId) {
          pushPaymentNotice(
            state,
            order.sellerId,
            'Venda paga e confirmada',
            `O pagamento ${paymentRow.transaction_code} do pedido #${order.id.slice(0, 8)} foi confirmado (${formatBRL(paymentRow.gross_amount)} bruto · ${formatBRL(paymentRow.net_amount)} líquido).`,
            `/mercado/?tab=vendas&pedido=${encodeURIComponent(order.id)}`,
            now
          );
        }
      } else if (eventType === 'refunded' || eventType === 'cancelled' || eventType === 'expired') {
        order.status = 'cancelado';
        order.updatedAt = now;
        const restoreReason = eventType === 'expired'
          ? 'Cobrança vencida sem pagamento'
          : (eventType === 'refunded' ? 'Pagamento devolvido/estornado' : 'Pagamento cancelado');
        try { restoreOrderStock(state, order, restoreReason, now); } catch {}
      }
    }
    try {
      onMarketPaymentStatusChanged({ baseDir, state, orderId: refId, paymentId: paymentRow.id, eventType, now });
    } catch {}
  } else if (mod === 'coleta') {
    const contrib = (state.coletaContributions || []).find(x => x.id === refId);
    const c = contrib ? (state.coletas || []).find(x => x.id === contrib.campaignId) : null;
    if (contrib && c) {
      c.ledger ||= { grossRaised: 0, totalFees: 0, netAvailable: 0, availableBalance: 0, movements: [] };
      const grossReais = Number((paymentRow.gross_amount / 100).toFixed(2));
      const feeReais = Number((paymentRow.commission_amount / 100).toFixed(2));
      const netReais = Number((paymentRow.net_amount / 100).toFixed(2));
      if (eventType === 'confirmed' && contrib.status !== 'confirmado') {
        contrib.status = 'confirmado';
        contrib.confirmedAt = now;
        contrib.paymentId = paymentRow.id;
        contrib.txId = paymentRow.transaction_code;
        c.contributionsCount = (c.contributionsCount || 0) + 1;
        c.ledger.grossRaised = Number(((c.ledger.grossRaised || 0) + grossReais).toFixed(2));
        c.ledger.totalFees = Number(((c.ledger.totalFees || 0) + feeReais).toFixed(2));
        c.ledger.netAvailable = Number(((c.ledger.netAvailable || 0) + netReais).toFixed(2));
        c.ledger.availableBalance = Number(((c.ledger.availableBalance || 0) + netReais).toFixed(2));
        c.ledger.movements ||= [];
        c.ledger.movements.push({ id: randomUUID(), type: 'contribuicao', amount: netReais, gross: grossReais, fee: feeReais, at: now, ref: paymentRow.transaction_code, note: 'Contribuição confirmada via Etnias Pagamentos' });
        c.updatedAt = now;
        const ownerId = String(c.ownerKey || '').replace(/^id:/, '');
        if (ownerId) {
          pushPaymentNotice(state, ownerId, 'Contribuição confirmada na Coleta', `Contribuição ${paymentRow.transaction_code} (${formatBRL(paymentRow.amount)}) confirmada para "${c.title}".`, `/coleta/?id=${encodeURIComponent(c.id)}`, now);
        }
      } else if (eventType === 'refunded' && contrib.status === 'confirmado') {
        contrib.status = 'estornado';
        contrib.refunded = true;
        c.ledger.grossRaised = Math.max(0, Number(((c.ledger.grossRaised || 0) - grossReais).toFixed(2)));
        c.ledger.netAvailable = Math.max(0, Number(((c.ledger.netAvailable || 0) - netReais).toFixed(2)));
        c.ledger.availableBalance = Math.max(0, Number(((c.ledger.availableBalance || 0) - netReais).toFixed(2)));
        c.updatedAt = now;
      } else if (eventType === 'cancelled' && contrib.status === 'pendente') {
        contrib.status = 'cancelado';
      }
    }
  } else if (mod === 'servicos') {
    const reqItem = (state.planRequests || []).find(r => r.id === refId);
    if (reqItem) {
      const target = (state.accounts || []).find(a => a.id === reqItem.userId);
      if (eventType === 'confirmed' && reqItem.status !== 'ativo') {
        reqItem.status = 'ativo';
        reqItem.decidedAt = now;
        reqItem.paymentId = paymentRow.id;
        if (target) {
          const days = reqItem.periodDays || 30;
          target.plan = {
            id: reqItem.planId,
            since: now,
            until: reqItem.lifetime ? null : now + days * 864e5,
            source: 'etnias_pagamentos',
            requestId: reqItem.id,
            paymentId: paymentRow.id
          };
        }
      } else if (eventType === 'refunded') {
        reqItem.status = 'estornado';
        if (target?.plan?.requestId === reqItem.id) delete target.plan;
      } else if (eventType === 'cancelled') {
        reqItem.status = 'cancelado';
        reqItem.decidedAt = now;
      }
    }
  } else if (mod === 'eventos') {
    for (const ev of state.events || []) {
      const reg = (ev.registrations || []).find(r => r.id === refId);
      if (reg) {
        if (eventType === 'confirmed') {
          reg.status = 'confirmed';
          reg.paymentStatus = 'confirmed';
          reg.paymentId = paymentRow.id;
          reg.confirmedAt = now;
          if (ev.ownerId && ev.ownerId !== reg.userId) {
            pushPaymentNotice(
              state,
              ev.ownerId,
              'Inscrição paga confirmada',
              `Inscrição de ${reg.name || 'participante'} no evento "${ev.title}" confirmada (${formatBRL(paymentRow.amount)}).`,
              `/eventos/?e=${encodeURIComponent(ev.id)}`,
              now
            );
          }
        } else if (eventType === 'refunded' || eventType === 'cancelled') {
          reg.status = 'cancelled';
          reg.paymentStatus = eventType;
        }
        break;
      }
    }
  }
}

export function confirmPayment({
  baseDir,
  state,
  actor,
  paymentId,
  bankReference,
  justification = '',
  reconciliationId = null,
  ipAddress = '',
  now = Date.now()
}) {
  checkAdminPerm(state, actor, 'payments_confirm');
  const bankRef = clean(String(bankReference || ''), 120, true, 'identificador do crédito no extrato bancário');
  const just = clean(String(justification || 'Crédito conferido no extrato bancário central'), 300);

  const { db } = getPaymentsDb(baseDir);

  const result = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
    if (!row) fail(404, 'Transação não encontrada.');
    if (row.status === 'confirmed' || row.confirmed_at) {
      fail(409, 'Esta transação já foi confirmada. Não é permitido confirmar duas vezes.');
    }
    if (['cancelled', 'refunded'].includes(row.status)) {
      fail(409, `Não é possível confirmar transação com status "${STATUS_LABELS[row.status]}".`);
    }

    const oldStatus = row.status;
    db.prepare(`
      UPDATE payments
      SET status = 'confirmed', bank_reference = ?, confirmed_at = ?, updated_at = ?, rejection_reason = ''
      WHERE id = ? AND confirmed_at IS NULL
    `).run(bankRef, now, now, row.id);

    // Aprova comprovantes pendentes vinculados
    db.prepare(`
      UPDATE payment_receipts
      SET review_status = 'approved', reviewed_by = ?, reviewed_at = ?
      WHERE payment_id = ? AND review_status IN ('pending','under_review')
    `).run(actor.id, now, row.id);

    // Partidas dobradas (§5.4, §9): Débito no Banco Central = Crédito Obrigação/Receita + Crédito Comissão
    const destAccount = OBLIGATION_ACCOUNT_BY_MODULE[row.module] || 'acc_receita_propria';
    const entries = [
      {
        accountId: 'acc_banco_central',
        entryType: 'debit',
        amount: row.gross_amount,
        module: 'geral',
        referenceId: row.reference_id,
        description: `Recebimento confirmado ${row.transaction_code} (${MODULE_LABELS[row.module]}) · extrato ${bankRef}`
      }
    ];
    if (row.net_amount > 0) {
      entries.push({
        accountId: destAccount,
        entryType: 'credit',
        amount: row.net_amount,
        module: row.module,
        referenceId: row.reference_id,
        description: row.module === 'servicos'
          ? `Receita própria confirmada ${row.transaction_code}`
          : `Valor líquido destinado (${MODULE_LABELS[row.module]}) · ${row.transaction_code}`
      });
    }
    if (row.commission_amount > 0) {
      entries.push({
        accountId: 'acc_comissoes',
        entryType: 'credit',
        amount: row.commission_amount,
        module: row.module,
        referenceId: row.reference_id,
        description: `Comissão plataforma (${(row.commission_rate_bps / 100).toFixed(2)}%) · ${row.transaction_code}`
      });
    }
    // Etnias Entregas §7: frete contabilizado separadamente dos produtos e comissões (2005 Valores de frete a liquidar)
    let metaParsed = {};
    try { metaParsed = JSON.parse(row.metadata_json || '{}'); } catch {}
    const freightCredit = row.module === 'mercado'
      ? Math.max(0, row.gross_amount - row.net_amount - row.commission_amount)
      : 0;
    if (freightCredit > 0) {
      entries.push({
        accountId: 'acc_fretes_pagar',
        entryType: 'credit',
        amount: freightCredit,
        module: 'mercado',
        referenceId: row.reference_id,
        description: `Frete separado do pedido (${metaParsed.freightCents ? formatBRL(freightCredit) : ''}) · ${row.transaction_code}`
      });
    }
    const journal = postDoubleEntry(db, entries, {
      transactionId: row.id,
      module: row.module,
      referenceId: row.reference_id,
      createdBy: actor.id,
      now
    });

    // Registra entrada bancária conciliada automaticamente
    db.prepare(`
      INSERT INTO bank_statement_entries (
        id, reconciliation_id, entry_kind, direction, amount, bank_date, bank_ref,
        payment_id, description, justification, resolved, created_by, created_at
      ) VALUES (?, ?, 'credit_matched', 'in', ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      randomUUID(),
      reconciliationId || null,
      row.gross_amount,
      new Date(now).toISOString().slice(0, 10),
      bankRef,
      row.id,
      `Crédito Pix confirmado · ${row.transaction_code}`,
      just,
      actor.id,
      now
    );

    writeAudit(db, {
      adminId: actor.id,
      action: 'payment.confirmed',
      entityType: 'payment',
      entityId: row.id,
      oldValue: { status: oldStatus },
      newValue: { status: 'confirmed', bankReference: bankRef, journalCode: journal.journalCode, grossAmount: row.gross_amount, commissionAmount: row.commission_amount, netAmount: row.net_amount },
      justification: just,
      ipAddress
    }, now);

    return { row: db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id), journal };
  });

  // Notifica módulo de origem e pagador (§6 passo 12–13, §14)
  notifyOriginModule(state, result.row, 'confirmed', now, baseDir);
  if (state) {
    pushPaymentNotice(
      state,
      result.row.user_id,
      'Pagamento aprovado',
      `Seu pagamento ${result.row.transaction_code} (${formatBRL(result.row.amount)}) foi confirmado! ${result.row.description} liberado.`,
      '/configuracoes/#pagamentos',
      now
    );
  }

  return {
    payment: formatPaymentRow(db, result.row, { includePix: true, includeReceipts: true }),
    journal: result.journal
  };
}

export function rejectPayment({ baseDir, state, actor, paymentId, reason, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_confirm');
  const why = clean(String(reason || ''), 300, true, 'justificativa da recusa');
  const { db } = getPaymentsDb(baseDir);

  const updated = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
    if (!row) fail(404, 'Transação não encontrada.');
    if (row.status === 'confirmed' || row.status === 'refunded') {
      fail(409, 'Transações confirmadas não podem ser rejeitadas; utilize o fluxo de devolução/estorno.');
    }
    const oldStatus = row.status;
    db.prepare(`UPDATE payments SET status = 'rejected', rejection_reason = ?, updated_at = ? WHERE id = ?`).run(why, now, row.id);
    db.prepare(`
      UPDATE payment_receipts SET review_status = 'rejected', reviewed_by = ?, reviewed_at = ?, rejection_reason = ?
      WHERE payment_id = ? AND review_status IN ('pending','under_review')
    `).run(actor.id, now, why, row.id);
    recalculateBalances(db, null, now);
    writeAudit(db, {
      adminId: actor.id,
      action: 'payment.rejected',
      entityType: 'payment',
      entityId: row.id,
      oldValue: { status: oldStatus },
      newValue: { status: 'rejected', reason: why },
      justification: why,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id);
  });

  if (state) {
    pushPaymentNotice(
      state,
      updated.user_id,
      'Pagamento recusado',
      `A cobrança ${updated.transaction_code} não foi validada: ${why}. Você pode enviar um novo comprovante.`,
      '/configuracoes/#pagamentos',
      now
    );
  }
  return { payment: formatPaymentRow(db, updated, { includePix: true, includeReceipts: true }) };
}

export function cancelPayment({ baseDir, state, actor, paymentId, justification = '', isAdmin = false, ipAddress = '', now = Date.now() }) {
  const { db } = getPaymentsDb(baseDir);
  const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
  if (!row) fail(404, 'Transação não encontrada.');
  if (isAdmin) checkAdminPerm(state, actor, 'payments_confirm');
  else if (row.user_id !== String(actor?.id)) fail(403, 'Apenas o titular ou administração pode cancelar esta cobrança.');

  if (['confirmed', 'refunded'].includes(row.status)) {
    fail(409, 'Pagamentos confirmados não podem ser cancelados; use devolução/estorno.');
  }
  if (row.status === 'cancelled') {
    return { payment: formatPaymentRow(db, row, { includePix: true, includeReceipts: true }) };
  }
  const just = clean(String(justification || (isAdmin ? 'Cancelado pela administração' : 'Cancelado pelo usuário')), 300);

  const updated = withTx(db, () => {
    db.prepare(`UPDATE payments SET status = 'cancelled', cancelled_at = ?, updated_at = ? WHERE id = ?`).run(now, now, row.id);
    recalculateBalances(db, null, now);
    writeAudit(db, {
      adminId: String(actor?.id || 'system'),
      action: 'payment.cancelled',
      entityType: 'payment',
      entityId: row.id,
      oldValue: { status: row.status },
      newValue: { status: 'cancelled' },
      justification: just,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id);
  });

  notifyOriginModule(state, updated, 'cancelled', now, baseDir);
  return { payment: formatPaymentRow(db, updated, { includePix: true, includeReceipts: true }) };
}

export function refundPayment({ baseDir, state, actor, paymentId, justification, bankReference = '', ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_refund');
  const just = clean(String(justification || ''), 300, true, 'justificativa da devolução');
  const bankRef = clean(String(bankReference || ''), 120);
  const { db } = getPaymentsDb(baseDir);

  const result = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payments WHERE id = ? OR transaction_code = ?').get(String(paymentId || ''), String(paymentId || ''));
    if (!row) fail(404, 'Transação não encontrada.');
    if (row.status !== 'confirmed') fail(409, 'Somente pagamentos confirmados podem ser devolvidos/estornados.');

    db.prepare(`UPDATE payments SET status = 'refunded', refunded_at = ?, updated_at = ? WHERE id = ?`).run(now, now, row.id);

    // Estorno exato por partidas dobradas (§5.4, §7) — nunca exclui lançamentos anteriores!
    const destAccount = OBLIGATION_ACCOUNT_BY_MODULE[row.module] || 'acc_receita_propria';
    const entries = [
      {
        accountId: 'acc_banco_central',
        entryType: 'credit',
        amount: row.gross_amount,
        module: 'geral',
        referenceId: row.reference_id,
        description: `Devolução / estorno ${row.transaction_code}${bankRef ? ` · ref ${bankRef}` : ''}`
      }
    ];
    if (row.net_amount > 0) {
      entries.push({
        accountId: destAccount,
        entryType: 'debit',
        amount: row.net_amount,
        module: row.module,
        referenceId: row.reference_id,
        description: `Estorno obrigação/receita (${MODULE_LABELS[row.module]}) · ${row.transaction_code}`
      });
    }
    if (row.commission_amount > 0) {
      entries.push({
        accountId: 'acc_comissoes',
        entryType: 'debit',
        amount: row.commission_amount,
        module: row.module,
        referenceId: row.reference_id,
        description: `Estorno de comissão · ${row.transaction_code}`
      });
    }
    const freightDebit = row.module === 'mercado'
      ? Math.max(0, row.gross_amount - row.net_amount - row.commission_amount)
      : 0;
    if (freightDebit > 0) {
      entries.push({
        accountId: 'acc_fretes_pagar',
        entryType: 'debit',
        amount: freightDebit,
        module: 'mercado',
        referenceId: row.reference_id,
        description: `Estorno de frete · ${row.transaction_code}`
      });
    }
    const journal = postDoubleEntry(db, entries, {
      transactionId: row.id,
      module: row.module,
      referenceId: row.reference_id,
      createdBy: actor.id,
      now
    });

    db.prepare(`
      INSERT INTO bank_statement_entries (
        id, entry_kind, direction, amount, bank_date, bank_ref, payment_id,
        description, justification, resolved, created_by, created_at
      ) VALUES (?, 'refund_outflow', 'out', ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      randomUUID(), row.gross_amount, new Date(now).toISOString().slice(0, 10), bankRef, row.id,
      `Devolução ao pagador · ${row.transaction_code}`, just, actor.id, now
    );

    writeAudit(db, {
      adminId: actor.id,
      action: 'payment.refunded',
      entityType: 'payment',
      entityId: row.id,
      oldValue: { status: 'confirmed' },
      newValue: { status: 'refunded', journalCode: journal.journalCode, bankReference: bankRef },
      justification: just,
      ipAddress
    }, now);

    return { row: db.prepare('SELECT * FROM payments WHERE id = ?').get(row.id), journal };
  });

  notifyOriginModule(state, result.row, 'refunded', now, baseDir);
  if (state) {
    pushPaymentNotice(
      state,
      result.row.user_id,
      'Devolução registrada',
      `Foi registrada a devolução de ${formatBRL(result.row.amount)} referente à cobrança ${result.row.transaction_code}. Motivo: ${just}`,
      '/configuracoes/#pagamentos',
      now
    );
  }
  return { payment: formatPaymentRow(db, result.row, { includePix: true, includeReceipts: true }), journal: result.journal };
}

// --- 6. Repasses Manuais com Separação de Permissões 4-Olhos (§5.6, §10) ---
export function beneficiaryBalance(db, beneficiaryId, module) {
  const confirmed = db.prepare(`
    SELECT COALESCE(SUM(net_amount), 0) AS total
    FROM payments
    WHERE beneficiary_id = ? AND module = ? AND status = 'confirmed'
  `).get(String(beneficiaryId), module).total || 0;

  const reservedOrPaid = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM payouts
    WHERE beneficiary_id = ? AND module = ? AND status IN ('requested','approved','paid')
  `).get(String(beneficiaryId), module).total || 0;

  const paid = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM payouts
    WHERE beneficiary_id = ? AND module = ? AND status = 'paid'
  `).get(String(beneficiaryId), module).total || 0;

  // Verifica teto global disponível no Banco Central (nunca repassar acima do saldo conciliado!)
  const bankRow = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END), 0) AS bal
    FROM financial_ledger WHERE account_id = 'acc_banco_central'
  `).get();
  const centralBankAvailable = Math.max(0, Number(bankRow?.bal || 0));
  const rawAvailable = Math.max(0, Number(confirmed) - Number(reservedOrPaid));
  return {
    confirmedNet: Number(confirmed),
    paidOut: Number(paid),
    reserved: Math.max(0, Number(reservedOrPaid) - Number(paid)),
    available: Math.min(rawAvailable, centralBankAvailable),
    centralBankAvailable
  };
}

export function requestPayout({
  baseDir,
  state,
  actor,
  beneficiaryId,
  beneficiaryName = '',
  module,
  amountCents,
  bankDetails = '',
  justification = '',
  ipAddress = '',
  now = Date.now()
}) {
  checkAdminPerm(state, actor, 'payments_payout_request');
  if (!['mercado', 'coleta', 'eventos'].includes(module)) {
    fail(400, 'Módulo inválido para repasse a terceiros (use mercado, coleta ou eventos).');
  }
  const benId = clean(String(beneficiaryId || ''), 120, true, 'beneficiário');
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'Valor do repasse deve ser maior que zero.');
  const bankInfo = clean(String(bankDetails || ''), 400, true, 'dados bancários / chave Pix do beneficiário');
  const just = clean(String(justification || 'Solicitação de repasse manual'), 300);

  const { db } = getPaymentsDb(baseDir);
  const bal = beneficiaryBalance(db, benId, module);
  if (amt > bal.available) {
    fail(409, `Valor solicitado (${formatBRL(amt)}) excede o saldo disponível e conciliado do beneficiário (${formatBRL(bal.available)}).`);
  }

  const accName = beneficiaryName || (state?.accounts || []).find(a => a.id === benId)?.name || benId;
  const id = randomUUID();
  const payoutCode = generatePayoutCode(now);

  const row = withTx(db, () => {
    db.prepare(`
      INSERT INTO payouts (
        id, payout_code, beneficiary_id, beneficiary_name, bank_details_enc, module,
        amount, status, requested_by, requested_at, justification
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'requested', ?, ?, ?)
    `).run(id, payoutCode, benId, clean(accName, 120), encryptSensitive(bankInfo), module, amt, actor.id, now, just);
    recalculateBalances(db, null, now);
    writeAudit(db, {
      adminId: actor.id,
      action: 'payout.requested',
      entityType: 'payout',
      entityId: id,
      newValue: { payoutCode, beneficiaryId: benId, module, amount: amt },
      justification: just,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payouts WHERE id = ?').get(id);
  });

  if (state) {
    pushPaymentNotice(
      state,
      benId,
      'Repasse solicitado',
      `Solicitação de repasse ${payoutCode} (${formatBRL(amt)} · ${MODULE_LABELS[module]}) registrada para conferência e aprovação.`,
      '/configuracoes/#pagamentos',
      now
    );
  }
  return { payout: formatPayoutRow(row) };
}

export function approvePayout({ baseDir, state, actor, payoutId, justification = '', ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_payout_approve');
  const just = clean(String(justification || 'Dados bancários conferidos e saldo validado'), 300);
  const { db } = getPaymentsDb(baseDir);

  const updated = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payouts WHERE id = ? OR payout_code = ?').get(String(payoutId || ''), String(payoutId || ''));
    if (!row) fail(404, 'Repasse não encontrado.');
    if (row.status !== 'requested') fail(409, `Repasse no status "${PAYOUT_STATUS_LABELS[row.status]}" não pode ser aprovado.`);
    // REGRA §10: separação de permissões (4-olhos) — quem solicita não pode ser o único aprovador!
    if (row.requested_by === actor.id) {
      fail(403, 'Separação de permissões (4-olhos): quem solicitou o repasse não pode aprová-lo sozinho. Outro administrador financeiro precisa aprovar.');
    }
    db.prepare(`UPDATE payouts SET status = 'approved', approved_by = ?, approved_at = ? WHERE id = ?`).run(actor.id, now, row.id);
    writeAudit(db, {
      adminId: actor.id,
      action: 'payout.approved',
      entityType: 'payout',
      entityId: row.id,
      oldValue: { status: 'requested' },
      newValue: { status: 'approved', approvedBy: actor.id },
      justification: just,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payouts WHERE id = ?').get(row.id);
  });

  if (state) {
    pushPaymentNotice(
      state,
      updated.beneficiary_id,
      'Repasse aprovado',
      `O repasse ${updated.payout_code} (${formatBRL(updated.amount)}) foi aprovado e aguarda a transferência bancária.`,
      '/configuracoes/#pagamentos',
      now
    );
  }
  return { payout: formatPayoutRow(updated) };
}

export function rejectPayout({ baseDir, state, actor, payoutId, reason, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_payout_approve');
  const why = clean(String(reason || ''), 300, true, 'motivo da recusa do repasse');
  const { db } = getPaymentsDb(baseDir);

  const updated = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payouts WHERE id = ? OR payout_code = ?').get(String(payoutId || ''), String(payoutId || ''));
    if (!row) fail(404, 'Repasse não encontrado.');
    if (!['requested', 'approved'].includes(row.status)) fail(409, 'Este repasse já foi finalizado.');
    db.prepare(`UPDATE payouts SET status = 'rejected', rejection_reason = ? WHERE id = ?`).run(why, row.id);
    recalculateBalances(db, null, now);
    writeAudit(db, {
      adminId: actor.id,
      action: 'payout.rejected',
      entityType: 'payout',
      entityId: row.id,
      oldValue: { status: row.status },
      newValue: { status: 'rejected', reason: why },
      justification: why,
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM payouts WHERE id = ?').get(row.id);
  });
  return { payout: formatPayoutRow(updated) };
}

export function completePayout({ baseDir, state, actor, payoutId, transferReceipt, justification = '', ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_payout_execute');
  const receiptRef = clean(String(transferReceipt || ''), 240, true, 'identificador ou comprovante da transferência bancária');
  const just = clean(String(justification || 'Transferência bancária manual concluída'), 300);
  const { db } = getPaymentsDb(baseDir);

  const result = withTx(db, () => {
    const row = db.prepare('SELECT * FROM payouts WHERE id = ? OR payout_code = ?').get(String(payoutId || ''), String(payoutId || ''));
    if (!row) fail(404, 'Repasse não encontrado.');
    if (row.status !== 'approved') {
      fail(409, 'O repasse precisa estar APROVADO por outro responsável antes de ser executado.');
    }

    const bankBal = db.prepare(`
      SELECT COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END), 0) AS bal
      FROM financial_ledger WHERE account_id = 'acc_banco_central'
    `).get().bal || 0;
    if (row.amount > Number(bankBal)) {
      fail(409, `Saldo do Banco Central (${formatBRL(bankBal)}) insuficiente para concluir o repasse (${formatBRL(row.amount)}).`);
    }

    db.prepare(`
      UPDATE payouts SET status = 'paid', executed_by = ?, paid_at = ?, transfer_receipt = ?
      WHERE id = ? AND status = 'approved'
    `).run(actor.id, now, receiptRef, row.id);

    const obligationAcc = OBLIGATION_ACCOUNT_BY_MODULE[row.module] || 'acc_vendedores_pagar';
    const journal = postDoubleEntry(db, [
      {
        accountId: obligationAcc,
        entryType: 'debit',
        amount: row.amount,
        module: row.module,
        referenceId: row.payout_code,
        description: `Liquidação de repasse ${row.payout_code} para ${row.beneficiary_name}`
      },
      {
        accountId: 'acc_banco_central',
        entryType: 'credit',
        amount: row.amount,
        module: 'geral',
        referenceId: row.payout_code,
        description: `Saída bancária repasse ${row.payout_code} · comp. ${receiptRef}`
      }
    ], {
      transactionId: row.id,
      module: row.module,
      referenceId: row.payout_code,
      createdBy: actor.id,
      now
    });

    db.prepare(`
      INSERT INTO bank_statement_entries (
        id, entry_kind, direction, amount, bank_date, bank_ref, payout_id,
        description, justification, resolved, created_by, created_at
      ) VALUES (?, 'payout_outflow', 'out', ?, ?, ?, ?, ?, ?, 1, ?, ?)
    `).run(
      randomUUID(), row.amount, new Date(now).toISOString().slice(0, 10), receiptRef, row.id,
      `Repasse manual ${row.payout_code} · ${row.beneficiary_name}`, just, actor.id, now
    );

    writeAudit(db, {
      adminId: actor.id,
      action: 'payout.completed',
      entityType: 'payout',
      entityId: row.id,
      oldValue: { status: 'approved' },
      newValue: { status: 'paid', transferReceipt: receiptRef, journalCode: journal.journalCode },
      justification: just,
      ipAddress
    }, now);

    return { row: db.prepare('SELECT * FROM payouts WHERE id = ?').get(row.id), journal };
  });

  if (state) {
    pushPaymentNotice(
      state,
      result.row.beneficiary_id,
      'Repasse concluído',
      `Seu repasse ${result.row.payout_code} no valor de ${formatBRL(result.row.amount)} foi transferido (comprovante: ${receiptRef}).`,
      '/configuracoes/#pagamentos',
      now
    );
  }
  return { payout: formatPayoutRow(result.row), journal: result.journal };
}

function formatPayoutRow(row, { revealBank = false } = {}) {
  const bankPlain = decryptSensitive(row.bank_details_enc || '');
  return {
    id: row.id,
    payoutCode: row.payout_code,
    beneficiaryId: row.beneficiary_id,
    beneficiaryName: row.beneficiary_name,
    bankDetails: revealBank ? bankPlain : maskPixKey(bankPlain),
    module: row.module,
    moduleLabel: MODULE_LABELS[row.module] || row.module,
    amount: row.amount,
    amountFormatted: formatBRL(row.amount),
    status: row.status,
    statusLabel: PAYOUT_STATUS_LABELS[row.status] || row.status,
    requestedBy: row.requested_by,
    approvedBy: row.approved_by || '',
    executedBy: row.executed_by || '',
    requestedAt: row.requested_at,
    approvedAt: row.approved_at || null,
    paidAt: row.paid_at || null,
    transferReceipt: row.transfer_receipt || '',
    rejectionReason: row.rejection_reason || '',
    justification: row.justification || ''
  };
}

// --- 7. Conciliação Bancária Manual (§8) ---
export function openReconciliation({ baseDir, state, actor, periodLabel, openingBalanceCents, justification = '', ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_reconcile');
  const label = clean(String(periodLabel || new Date(now).toISOString().slice(0, 7)), 60, true, 'período da conciliação');
  const opening = Math.round(Number(openingBalanceCents) || 0);
  const { db } = getPaymentsDb(baseDir);

  const ledgerBal = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END), 0) AS bal
    FROM financial_ledger WHERE account_id = 'acc_banco_central'
  `).get().bal || 0;

  const id = randomUUID();
  const row = withTx(db, () => {
    db.prepare(`
      INSERT INTO bank_reconciliations (id, period_label, opening_balance, closing_bank_balance, ledger_balance, divergence_amount, justification, status, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)
    `).run(id, label, opening, opening, Number(ledgerBal), opening - Number(ledgerBal), clean(justification, 300), actor.id, now);
    writeAudit(db, {
      adminId: actor.id,
      action: 'reconciliation.opened',
      entityType: 'bank_reconciliation',
      entityId: id,
      newValue: { periodLabel: label, openingBalance: opening, ledgerBalance: Number(ledgerBal) },
      justification: clean(justification || 'Abertura de conciliação bancária', 300),
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM bank_reconciliations WHERE id = ?').get(id);
  });
  return { reconciliation: row };
}

export function addBankStatementEntry({
  baseDir,
  state,
  actor,
  reconciliationId = null,
  entryKind,
  amountCents,
  bankDate = '',
  bankRef = '',
  paymentId = null,
  description,
  justification = '',
  ipAddress = '',
  now = Date.now()
}) {
  checkAdminPerm(state, actor, 'payments_reconcile');
  const validKinds = ['credit_matched', 'credit_unidentified', 'credit_duplicate', 'bank_fee', 'payout_outflow', 'refund_outflow', 'adjustment'];
  if (!validKinds.includes(entryKind)) fail(400, 'Tipo de lançamento bancário inválido.');
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'O valor do lançamento bancário deve ser maior que zero.');
  const desc = clean(String(description || ''), 240, true, 'descrição do lançamento bancário');
  const just = clean(String(justification || ''), 300);
  const direction = ['credit_matched', 'credit_unidentified', 'credit_duplicate'].includes(entryKind) ? 'in' : 'out';

  const { db } = getPaymentsDb(baseDir);
  const id = randomUUID();

  const res = withTx(db, () => {
    let journal = null;
    if (entryKind === 'bank_fee') {
      journal = postDoubleEntry(db, [
        { accountId: 'acc_tarifas_bancarias', entryType: 'debit', amount: amt, module: 'geral', referenceId: bankRef || id, description: `Tarifa bancária: ${desc}` },
        { accountId: 'acc_banco_central', entryType: 'credit', amount: amt, module: 'geral', referenceId: bankRef || id, description: `Débito tarifa bancária: ${desc}` }
      ], { module: 'geral', referenceId: bankRef || id, createdBy: actor.id, now });
    } else if (entryKind === 'credit_unidentified' || entryKind === 'credit_duplicate') {
      const targetAcc = entryKind === 'credit_duplicate' ? 'acc_valores_devolucao' : 'acc_valores_identificar';
      journal = postDoubleEntry(db, [
        { accountId: 'acc_banco_central', entryType: 'debit', amount: amt, module: 'geral', referenceId: bankRef || id, description: `Entrada bancária (${entryKind}): ${desc}` },
        { accountId: targetAcc, entryType: 'credit', amount: amt, module: 'geral', referenceId: bankRef || id, description: desc }
      ], { module: 'geral', referenceId: bankRef || id, createdBy: actor.id, now });
    }

    db.prepare(`
      INSERT INTO bank_statement_entries (
        id, reconciliation_id, entry_kind, direction, amount, bank_date, bank_ref,
        payment_id, description, justification, resolved, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, reconciliationId || null, entryKind, direction, amt,
      clean(bankDate || new Date(now).toISOString().slice(0, 10), 20),
      clean(bankRef, 120), paymentId || null, desc, just,
      entryKind === 'credit_unidentified' || entryKind === 'credit_duplicate' ? 0 : 1,
      actor.id, now
    );

    writeAudit(db, {
      adminId: actor.id,
      action: `reconciliation.entry.${entryKind}`,
      entityType: 'bank_statement_entry',
      entityId: id,
      newValue: { entryKind, direction, amount: amt, bankRef, journalCode: journal?.journalCode || '' },
      justification: just || desc,
      ipAddress
    }, now);
    return { entry: db.prepare('SELECT * FROM bank_statement_entries WHERE id = ?').get(id), journal };
  });
  return res;
}

export function closeReconciliation({ baseDir, state, actor, reconciliationId, closingBankBalanceCents, justification = '', ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_reconcile');
  const { db } = getPaymentsDb(baseDir);
  const rec = db.prepare('SELECT * FROM bank_reconciliations WHERE id = ?').get(String(reconciliationId || ''));
  if (!rec) fail(404, 'Sessão de conciliação não encontrada.');
  const closing = Math.round(Number(closingBankBalanceCents));
  if (!Number.isFinite(closing)) fail(400, 'Informe o saldo final do extrato bancário.');

  const ledgerBal = Number(db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END), 0) AS bal
    FROM financial_ledger WHERE account_id = 'acc_banco_central'
  `).get().bal || 0);
  const diff = closing - ledgerBal;
  const just = clean(String(justification || ''), 400);
  if (diff !== 0 && !just) {
    fail(400, `Existe divergência de ${formatBRL(diff)} entre o extrato e o livro financeiro. Informe a justificativa obrigatória para auditoria.`);
  }

  const updated = withTx(db, () => {
    db.prepare(`
      UPDATE bank_reconciliations
      SET closing_bank_balance = ?, ledger_balance = ?, divergence_amount = ?, justification = ?, status = 'closed', closed_at = ?
      WHERE id = ?
    `).run(closing, ledgerBal, diff, just, now, rec.id);
    writeAudit(db, {
      adminId: actor.id,
      action: 'reconciliation.closed',
      entityType: 'bank_reconciliation',
      entityId: rec.id,
      oldValue: { status: rec.status },
      newValue: { closingBankBalance: closing, ledgerBalance: ledgerBal, divergenceAmount: diff },
      justification: just || 'Conciliação fechada sem divergências',
      ipAddress
    }, now);
    return db.prepare('SELECT * FROM bank_reconciliations WHERE id = ?').get(rec.id);
  });
  return { reconciliation: updated };
}

export function reconciliationSummary({ baseDir }) {
  const { db } = getPaymentsDb(baseDir);
  const sessions = db.prepare('SELECT * FROM bank_reconciliations ORDER BY created_at DESC LIMIT 20').all();
  const entries = db.prepare('SELECT * FROM bank_statement_entries ORDER BY created_at DESC LIMIT 120').all();
  const ledgerBankBalance = Number(db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE -amount END), 0) AS bal
    FROM financial_ledger WHERE account_id = 'acc_banco_central'
  `).get().bal || 0);
  const totalIn = entries.filter(e => e.direction === 'in').reduce((s, e) => s + Number(e.amount), 0);
  const totalOut = entries.filter(e => e.direction === 'out').reduce((s, e) => s + Number(e.amount), 0);
  const opening = sessions[0]?.opening_balance || 0;
  const calculatedBankBalance = opening + totalIn - totalOut;
  const unidentified = entries.filter(e => e.entry_kind === 'credit_unidentified' && !e.resolved);
  const duplicates = entries.filter(e => e.entry_kind === 'credit_duplicate' && !e.resolved);
  const feesTotal = entries.filter(e => e.entry_kind === 'bank_fee').reduce((s, e) => s + Number(e.amount), 0);
  return {
    ledgerBankBalance,
    ledgerBankFormatted: formatBRL(ledgerBankBalance),
    calculatedBankBalance,
    calculatedBankFormatted: formatBRL(calculatedBankBalance),
    divergenceAmount: calculatedBankBalance - ledgerBankBalance,
    divergenceFormatted: formatBRL(calculatedBankBalance - ledgerBankBalance),
    totalIn,
    totalOut,
    feesTotal,
    unidentifiedCount: unidentified.length,
    duplicatesCount: duplicates.length,
    sessions,
    entries
  };
}

// --- 8. Ajuste / Estorno Contábil Controlado (§5.4 — nunca edita nem apaga lançamentos!) ---
export function postManualLedgerAdjustment({ baseDir, state, actor, debitAccountId, creditAccountId, amountCents, module = 'geral', description, justification, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_reconcile');
  const amt = Math.round(Number(amountCents) || 0);
  if (amt <= 0) fail(400, 'Valor do ajuste deve ser maior que zero.');
  if (!debitAccountId || !creditAccountId || debitAccountId === creditAccountId) fail(400, 'Escolha contas distintas para débito e crédito.');
  const desc = clean(String(description || ''), 240, true, 'descrição do ajuste');
  const just = clean(String(justification || ''), 300, true, 'justificativa do ajuste/estorno');
  const { db } = getPaymentsDb(baseDir);

  return withTx(db, () => {
    const journal = postDoubleEntry(db, [
      { accountId: debitAccountId, entryType: 'debit', amount: amt, module, description: `[AJUSTE] ${desc}` },
      { accountId: creditAccountId, entryType: 'credit', amount: amt, module, description: `[AJUSTE] ${desc}` }
    ], { module, createdBy: actor.id, now });
    writeAudit(db, {
      adminId: actor.id,
      action: 'ledger.adjustment',
      entityType: 'financial_ledger',
      entityId: journal.journalCode,
      newValue: { debitAccountId, creditAccountId, amount: amt, module, description: desc },
      justification: just,
      ipAddress
    }, now);
    return { journal };
  });
}

// --- 9. Configurações e Regras Comerciais de Comissão (§5.8, §9) ---
export function savePaymentSettings({ baseDir, state, actor, body, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_settings');
  const { db } = getPaymentsDb(baseDir);
  const just = clean(String(body.justification || 'Atualização de configurações financeiras'), 300);

  return withTx(db, () => {
    const before = readAllSettings(db, { revealSensitive: false });
    if (body.pixKeyType !== undefined) setSetting(db, { settingName: 'pix_key_type', value: clean(String(body.pixKeyType), 30), module: 'geral', updatedBy: actor.id, now });
    const effPixType = body.pixKeyType !== undefined ? clean(String(body.pixKeyType), 30) : (getSetting(db, 'pix_key_type', 'geral') || 'cnpj');
    if (body.pixKey !== undefined && String(body.pixKey).trim() !== '' && !String(body.pixKey).includes('•••')) {
      const cleanedPix = effPixType === 'cnpj' ? String(body.pixKey).replace(/\D/g, '') : clean(String(body.pixKey), 140);
      if (effPixType === 'cnpj' && cleanedPix.length !== 14) fail(400, 'Informe os 14 dígitos do CNPJ para a chave Pix.');
      setSetting(db, { settingName: 'pix_key', value: cleanedPix, module: 'geral', isSensitive: true, updatedBy: actor.id, now });
    }
    if (body.receiverName !== undefined) setSetting(db, { settingName: 'receiver_name', value: clean(String(body.receiverName), 80, true, 'identificação do recebedor'), module: 'geral', updatedBy: actor.id, now });
    if (body.receiverCity !== undefined) setSetting(db, { settingName: 'receiver_city', value: clean(String(body.receiverCity), 40, true, 'cidade do recebedor'), module: 'geral', updatedBy: actor.id, now });
    if (body.receiverDocument !== undefined && !String(body.receiverDocument).includes('•••')) {
      setSetting(db, { settingName: 'receiver_document', value: clean(String(body.receiverDocument), 40), module: 'geral', isSensitive: true, updatedBy: actor.id, now });
    }
    if (body.bankCode !== undefined) setSetting(db, { settingName: 'bank_code', value: clean(String(body.bankCode), 16), module: 'geral', updatedBy: actor.id, now });
    if (body.bankName !== undefined) setSetting(db, { settingName: 'bank_name', value: clean(String(body.bankName), 120), module: 'geral', updatedBy: actor.id, now });
    if (body.bankAgency !== undefined) setSetting(db, { settingName: 'bank_agency', value: clean(String(body.bankAgency), 24), module: 'geral', updatedBy: actor.id, now });
    if (body.bankAccount !== undefined) setSetting(db, { settingName: 'bank_account', value: clean(String(body.bankAccount), 40), module: 'geral', updatedBy: actor.id, now });
    if (body.bankAccountType !== undefined) setSetting(db, { settingName: 'bank_account_type', value: clean(String(body.bankAccountType), 60), module: 'geral', updatedBy: actor.id, now });
    if (body.bankHolderName !== undefined) setSetting(db, { settingName: 'bank_holder_name', value: clean(String(body.bankHolderName), 100), module: 'geral', updatedBy: actor.id, now });
    const cleanHttpsUrl = (raw, label) => {
      const u = String(raw || '').trim();
      if (!u) return '';
      if (!/^https:\/\/[^\s<>"]{5,300}$/i.test(u)) fail(400, `URL inválida em ${label}. Informe um link HTTPS válido.`);
      return u;
    };
    if (body.intlPaypalUsdUrl !== undefined) setSetting(db, { settingName: 'intl_paypal_usd_url', value: cleanHttpsUrl(body.intlPaypalUsdUrl, 'PayPal USD'), module: 'geral', updatedBy: actor.id, now });
    if (body.intlPaypalEurUrl !== undefined) setSetting(db, { settingName: 'intl_paypal_eur_url', value: cleanHttpsUrl(body.intlPaypalEurUrl, 'PayPal EUR'), module: 'geral', updatedBy: actor.id, now });
    if (body.intlPaypalBrlUrl !== undefined) setSetting(db, { settingName: 'intl_paypal_brl_url', value: cleanHttpsUrl(body.intlPaypalBrlUrl, 'PayPal BRL'), module: 'geral', updatedBy: actor.id, now });
    if (body.intlStripeUrl !== undefined) setSetting(db, { settingName: 'intl_stripe_url', value: cleanHttpsUrl(body.intlStripeUrl, 'Stripe'), module: 'geral', updatedBy: actor.id, now });
    if (body.intlWiseUrl !== undefined) setSetting(db, { settingName: 'intl_wise_url', value: cleanHttpsUrl(body.intlWiseUrl, 'Wise / Remessa'), module: 'geral', updatedBy: actor.id, now });
    if (body.intlSwiftBic !== undefined) setSetting(db, { settingName: 'intl_swift_bic', value: clean(String(body.intlSwiftBic), 32).toUpperCase(), module: 'geral', updatedBy: actor.id, now });
    if (body.intlIban !== undefined) setSetting(db, { settingName: 'intl_iban', value: clean(String(body.intlIban), 64).toUpperCase(), module: 'geral', updatedBy: actor.id, now });
    if (body.intlBankName !== undefined) setSetting(db, { settingName: 'intl_bank_name', value: clean(String(body.intlBankName), 120), module: 'geral', updatedBy: actor.id, now });
    if (body.intlInstructions !== undefined) setSetting(db, { settingName: 'intl_instructions', value: clean(String(body.intlInstructions), 600), module: 'geral', updatedBy: actor.id, now });
    if (body.displayInstructions !== undefined) setSetting(db, { settingName: 'display_instructions', value: clean(String(body.displayInstructions), 600), module: 'geral', updatedBy: actor.id, now });
    if (body.expirationHours !== undefined) {
      const h = Math.max(1, Math.min(720, Math.round(Number(body.expirationHours) || 48)));
      setSetting(db, { settingName: 'expiration_hours', value: String(h), module: 'geral', updatedBy: actor.id, now });
    }
    if (body.methodsEnabled && typeof body.methodsEnabled === 'object') {
      setSetting(db, {
        settingName: 'methods_enabled',
        value: JSON.stringify({
          pix: body.methodsEnabled.pix !== false,
          transfer_manual: body.methodsEnabled.transfer_manual !== false,
          international: body.methodsEnabled.international !== false
        }),
        module: 'geral',
        updatedBy: actor.id,
        now
      });
    }
    if (body.notifyRules && typeof body.notifyRules === 'object') {
      setSetting(db, { settingName: 'notify_rules', value: JSON.stringify(body.notifyRules), module: 'geral', updatedBy: actor.id, now });
    }
    const after = readAllSettings(db, { revealSensitive: false });
    writeAudit(db, {
      adminId: actor.id,
      action: 'settings.updated',
      entityType: 'payment_settings',
      entityId: 'geral',
      oldValue: before,
      newValue: after,
      justification: just,
      ipAddress
    }, now);
    return { settings: after };
  });
}

export function saveCommissionRule({ baseDir, state, actor, module = 'mercado', ratePercent, justification, ipAddress = '', now = Date.now() }) {
  checkAdminPerm(state, actor, 'payments_commissions');
  if (!['mercado', 'coleta', 'eventos'].includes(module)) fail(400, 'Módulo inválido para comissão.');
  const pct = Number(ratePercent);
  if (!Number.isFinite(pct) || pct < 0 || pct > 50) fail(400, 'Percentual de comissão deve estar entre 0% e 50%.');
  const newBps = Math.round(pct * 100);
  const just = clean(String(justification || ''), 300, true, 'justificativa contratual da alteração de comissão');
  const settingName = module === 'mercado' ? 'market_commission_bps' : `${module}_commission_bps`;

  const { db } = getPaymentsDb(baseDir);
  return withTx(db, () => {
    const oldBps = moduleCommissionBps(db, module);
    setSetting(db, { settingName, value: String(newBps), module, updatedBy: actor.id, now });
    db.prepare(`
      INSERT INTO commission_history (id, module, scope_id, old_rate_bps, new_rate_bps, justification, changed_by, created_at)
      VALUES (?, ?, 'default', ?, ?, ?, ?, ?)
    `).run(randomUUID(), module, oldBps, newBps, just, actor.id, now);
    writeAudit(db, {
      adminId: actor.id,
      action: 'commission.updated',
      entityType: 'commission_rule',
      entityId: module,
      oldValue: { rateBps: oldBps, ratePercent: oldBps / 100 },
      newValue: { rateBps: newBps, ratePercent: newBps / 100 },
      justification: just,
      ipAddress
    }, now);
    return { module, oldRatePercent: oldBps / 100, newRatePercent: newBps / 100 };
  });
}

// --- 10. Histórico Financeiro do Usuário (§14) ---
export function userFinancialHistory({ baseDir, userId }) {
  const { db } = getPaymentsDb(baseDir);
  expireOverduePayments({ baseDir });
  const asPayer = db.prepare(`SELECT * FROM payments WHERE user_id = ? ORDER BY created_at DESC LIMIT 80`).all(String(userId));
  const asBeneficiary = db.prepare(`SELECT * FROM payments WHERE beneficiary_id = ? AND user_id != ? ORDER BY created_at DESC LIMIT 80`).all(String(userId), String(userId));
  const payouts = db.prepare(`SELECT * FROM payouts WHERE beneficiary_id = ? ORDER BY requested_at DESC LIMIT 50`).all(String(userId));

  const receivableByModule = {};
  for (const mod of ['mercado', 'coleta', 'eventos']) {
    receivableByModule[mod] = beneficiaryBalance(db, String(userId), mod);
  }
  return {
    payments: asPayer.map(r => formatPaymentRow(db, r, { includePix: ['pending', 'proof_submitted', 'under_review', 'rejected'].includes(r.status), includeReceipts: true })),
    receivedPayments: asBeneficiary.map(r => formatPaymentRow(db, r, { includePix: false, includeReceipts: false })),
    payouts: payouts.map(p => formatPayoutRow(p, { revealBank: false })),
    receivableByModule,
    totals: {
      paidCents: asPayer.filter(r => r.status === 'confirmed').reduce((s, r) => s + r.amount, 0),
      pendingCents: asPayer.filter(r => ['pending', 'proof_submitted', 'under_review'].includes(r.status)).reduce((s, r) => s + r.amount, 0),
      receivableAvailableCents: Object.values(receivableByModule).reduce((s, b) => s + b.available, 0)
    }
  };
}

// --- 11. Painel Administrativo Completo — Maloca dos Caciques (16 Seções §12) ---
export function paymentsAdminView({ baseDir, state, actor, env = process.env }) {
  if (!hasPermission(state, actor, 'payments_view', env)) return null;
  const { db } = getPaymentsDb(baseDir);
  expireOverduePayments({ baseDir, state });
  recalculateBalances(db);

  const nameById = new Map((state?.accounts || []).map(a => [a.id, a.name || a.username || a.id]));
  const nameOf = id => (id === 'system' ? 'Sistema' : (nameById.get(id) || id || '—'));

  const allPayments = db.prepare('SELECT * FROM payments ORDER BY created_at DESC LIMIT 300').all();
  const formattedPayments = allPayments.map(r => ({
    ...formatPaymentRow(db, r, { includePix: false, includeReceipts: true }),
    userName: nameOf(r.user_id),
    beneficiaryName: r.beneficiary_id ? nameOf(r.beneficiary_id) : 'Etnias Tecnologia'
  }));

  const receipts = db.prepare(`
    SELECT r.*, p.transaction_code, p.module, p.amount, p.status AS payment_status, p.description
    FROM payment_receipts r
    JOIN payments p ON p.id = r.payment_id
    ORDER BY r.submitted_at DESC LIMIT 200
  `).all().map(r => {
    const dup = db.prepare('SELECT COUNT(*) AS c FROM payment_receipts WHERE file_hash = ? AND payment_id != ?').get(r.file_hash, r.payment_id).c;
    return {
      id: r.id,
      paymentId: r.payment_id,
      transactionCode: r.transaction_code,
      module: r.module,
      moduleLabel: MODULE_LABELS[r.module] || r.module,
      amount: r.amount,
      amountFormatted: formatBRL(r.amount),
      paymentStatus: r.payment_status,
      description: r.description,
      userId: r.user_id,
      userName: nameOf(r.user_id),
      fileName: r.file_name,
      mimeType: r.mime_type,
      fileSize: r.file_size,
      fileHash: r.file_hash,
      duplicateHashElsewhere: dup > 0,
      submittedAt: r.submitted_at,
      reviewStatus: r.review_status,
      reviewedBy: r.reviewed_by ? nameOf(r.reviewed_by) : '',
      reviewedAt: r.reviewed_at || null,
      rejectionReason: r.rejection_reason || '',
      downloadUrl: `/internal/payments/receipt/${encodeURIComponent(r.id)}`
    };
  });

  const accounts = db.prepare('SELECT * FROM financial_accounts ORDER BY code ASC').all();
  const balances = db.prepare(`
    SELECT b.*, a.code, a.name, a.account_type
    FROM financial_balances b
    JOIN financial_accounts a ON a.id = b.account_id
    ORDER BY a.code ASC, b.module ASC
  `).all();

  const ledger = db.prepare(`
    SELECT l.*, a.code AS account_code, a.name AS account_name
    FROM financial_ledger l
    JOIN financial_accounts a ON a.id = l.account_id
    ORDER BY l.created_at DESC, l.id DESC LIMIT 250
  `).all().map(l => ({ ...l, createdByName: nameOf(l.created_by), amountFormatted: formatBRL(l.amount) }));

  const trial = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN entry_type = 'debit' THEN amount ELSE 0 END), 0) AS total_debits,
      COALESCE(SUM(CASE WHEN entry_type = 'credit' THEN amount ELSE 0 END), 0) AS total_credits,
      COUNT(*) AS total_entries
    FROM financial_ledger
  `).get();

  const payouts = db.prepare('SELECT * FROM payouts ORDER BY requested_at DESC LIMIT 200').all().map(p => ({
    ...formatPayoutRow(p, { revealBank: hasPermission(state, actor, 'payments_payout_execute', env) || hasPermission(state, actor, 'payments_payout_approve', env) }),
    requestedByName: nameOf(p.requested_by),
    approvedByName: p.approved_by ? nameOf(p.approved_by) : '',
    executedByName: p.executed_by ? nameOf(p.executed_by) : ''
  }));

  // Beneficiários com saldo confirmado para repasse (§10)
  const benRows = db.prepare(`
    SELECT DISTINCT beneficiary_id, module
    FROM payments
    WHERE beneficiary_id != '' AND status = 'confirmed' AND module IN ('mercado','coleta','eventos')
  `).all();
  const beneficiaries = benRows.map(b => {
    const bal = beneficiaryBalance(db, b.beneficiary_id, b.module);
    return {
      beneficiaryId: b.beneficiary_id,
      beneficiaryName: nameOf(b.beneficiary_id),
      module: b.module,
      moduleLabel: MODULE_LABELS[b.module] || b.module,
      ...bal
    };
  }).filter(b => b.confirmedNet > 0);

  const commissionHistory = db.prepare('SELECT * FROM commission_history ORDER BY created_at DESC LIMIT 60').all().map(c => ({
    ...c,
    changedByName: nameOf(c.changed_by)
  }));

  const auditLogs = hasPermission(state, actor, 'payments_audit', env)
    ? db.prepare('SELECT * FROM financial_audit_logs ORDER BY created_at DESC LIMIT 200').all().map(a => ({ ...a, adminName: nameOf(a.admin_id) }))
    : [];

  const recon = reconciliationSummary({ baseDir });
  const settings = readAllSettings(db, { revealSensitive: false });
  const pixConfigured = !!getSetting(db, 'pix_key', 'geral');

  // KPIs 100% reais derivados do banco (§12)
  const byModule = {};
  for (const mod of PAYMENT_MODULES) {
    const mRows = allPayments.filter(r => r.module === mod);
    const mConf = mRows.filter(r => r.status === 'confirmed');
    byModule[mod] = {
      label: MODULE_LABELS[mod],
      totalCount: mRows.length,
      confirmedCount: mConf.length,
      pendingCount: mRows.filter(r => ['pending', 'proof_submitted', 'under_review'].includes(r.status)).length,
      grossConfirmed: mConf.reduce((s, r) => s + r.gross_amount, 0),
      commissionConfirmed: mConf.reduce((s, r) => s + r.commission_amount, 0),
      netConfirmed: mConf.reduce((s, r) => s + r.net_amount, 0)
    };
  }

  const confirmedRows = allPayments.filter(r => r.status === 'confirmed');
  const pendingRows = allPayments.filter(r => ['pending', 'proof_submitted', 'under_review'].includes(r.status));
  const kpis = {
    totalConfirmedCents: confirmedRows.reduce((s, r) => s + r.gross_amount, 0),
    totalConfirmedCount: confirmedRows.length,
    totalPendingCents: pendingRows.reduce((s, r) => s + r.gross_amount, 0),
    totalPendingCount: pendingRows.length,
    proofsPendingCount: receipts.filter(r => ['pending', 'under_review'].includes(r.reviewStatus)).length,
    centralBankBalanceCents: recon.ledgerBankBalance,
    thirdPartyObligationsCents: balances.filter(b => ['acc_vendedores_pagar', 'acc_projetos_destinar', 'acc_eventos_repassar'].includes(b.account_id)).reduce((s, b) => s + Number(b.available_amount) + Number(b.reserved_amount), 0),
    platformRevenueCents: balances.filter(b => ['acc_receita_propria', 'acc_comissoes'].includes(b.account_id)).reduce((s, b) => s + Number(b.available_amount), 0),
    commissionsTotalCents: confirmedRows.reduce((s, r) => s + r.commission_amount, 0),
    payoutsPendingCount: payouts.filter(p => ['requested', 'approved'].includes(p.status)).length,
    payoutsPaidCents: payouts.filter(p => p.status === 'paid').reduce((s, p) => s + p.amount, 0),
    divergenceCents: recon.divergenceAmount,
    ledgerBalanced: Number(trial.total_debits) === Number(trial.total_credits)
  };

  return {
    viewerId: actor.id,
    pixConfigured,
    providerMode: getSetting(db, 'provider_mode', 'geral') || 'manual_pix_v1',
    perms: {
      view: hasPermission(state, actor, 'payments_view', env),
      review: hasPermission(state, actor, 'payments_review', env),
      confirm: hasPermission(state, actor, 'payments_confirm', env),
      refund: hasPermission(state, actor, 'payments_refund', env),
      reconcile: hasPermission(state, actor, 'payments_reconcile', env),
      commissions: hasPermission(state, actor, 'payments_commissions', env),
      payoutRequest: hasPermission(state, actor, 'payments_payout_request', env),
      payoutApprove: hasPermission(state, actor, 'payments_payout_approve', env),
      payoutExecute: hasPermission(state, actor, 'payments_payout_execute', env),
      audit: hasPermission(state, actor, 'payments_audit', env),
      settings: hasPermission(state, actor, 'payments_settings', env)
    },
    kpis,
    byModule,
    payments: formattedPayments,
    receipts,
    accounts,
    balances,
    ledger,
    trialBalance: {
      totalDebits: Number(trial.total_debits),
      totalCredits: Number(trial.total_credits),
      balanced: Number(trial.total_debits) === Number(trial.total_credits),
      entriesCount: Number(trial.total_entries)
    },
    payouts,
    beneficiaries,
    commissionRates: {
      mercado: moduleCommissionBps(db, 'mercado') / 100,
      coleta: moduleCommissionBps(db, 'coleta') / 100,
      eventos: moduleCommissionBps(db, 'eventos') / 100
    },
    commissionHistory,
    reconciliation: recon,
    auditLogs,
    settings,
    legalNotice: 'Aviso jurídico e operacional (§18): antes da operação comercial em escala, validar com assessoria contábil e jurídica contratos, tributação, emissão fiscal e regras regulatórias de custódia/repasse de valores de terceiros.'
  };
}

// --- 12. Dispatcher de Ações do Painel Administrativo (via /api/community POST) ---
export function handlePaymentAdminAction({ baseDir, state, actor, body, ipAddress = '', now = Date.now() }) {
  switch (body.action) {
    case 'admin_payment_review':
      return markPaymentUnderReview({ baseDir, state, actor, paymentId: body.paymentId, ipAddress, now });
    case 'admin_payment_confirm':
      return confirmPayment({ baseDir, state, actor, paymentId: body.paymentId, bankReference: body.bankReference, justification: body.justification, reconciliationId: body.reconciliationId, ipAddress, now });
    case 'admin_payment_reject':
      return rejectPayment({ baseDir, state, actor, paymentId: body.paymentId, reason: body.reason, ipAddress, now });
    case 'admin_payment_cancel':
      return cancelPayment({ baseDir, state, actor, paymentId: body.paymentId, justification: body.justification, isAdmin: true, ipAddress, now });
    case 'admin_payment_refund':
      return refundPayment({ baseDir, state, actor, paymentId: body.paymentId, justification: body.justification, bankReference: body.bankReference, ipAddress, now });
    case 'admin_payment_expire_sweep':
      checkAdminPerm(state, actor, 'payments_review');
      return expireOverduePayments({ baseDir, state, now });
    case 'admin_payment_settings_save':
      return savePaymentSettings({ baseDir, state, actor, body, ipAddress, now });
    case 'admin_payment_commission_save':
      return saveCommissionRule({ baseDir, state, actor, module: body.module || 'mercado', ratePercent: body.ratePercent, justification: body.justification, ipAddress, now });
    case 'admin_payment_payout_request':
      return requestPayout({ baseDir, state, actor, beneficiaryId: body.beneficiaryId, beneficiaryName: body.beneficiaryName, module: body.module, amountCents: body.amountCents ?? parseCents(body.amount), bankDetails: body.bankDetails, justification: body.justification, ipAddress, now });
    case 'admin_payment_payout_approve':
      return approvePayout({ baseDir, state, actor, payoutId: body.payoutId, justification: body.justification, ipAddress, now });
    case 'admin_payment_payout_reject':
      return rejectPayout({ baseDir, state, actor, payoutId: body.payoutId, reason: body.reason, ipAddress, now });
    case 'admin_payment_payout_complete':
      return completePayout({ baseDir, state, actor, payoutId: body.payoutId, transferReceipt: body.transferReceipt, justification: body.justification, ipAddress, now });
    case 'admin_payment_recon_open':
      return openReconciliation({ baseDir, state, actor, periodLabel: body.periodLabel, openingBalanceCents: body.openingBalanceCents ?? parseCents(body.openingBalance), justification: body.justification, ipAddress, now });
    case 'admin_payment_recon_entry':
      return addBankStatementEntry({ baseDir, state, actor, reconciliationId: body.reconciliationId, entryKind: body.entryKind, amountCents: body.amountCents ?? parseCents(body.amount), bankDate: body.bankDate, bankRef: body.bankRef, paymentId: body.paymentId, description: body.description, justification: body.justification, ipAddress, now });
    case 'admin_payment_recon_link':
      return confirmPayment({ baseDir, state, actor, paymentId: body.paymentId, bankReference: body.bankRef || body.bankReference, justification: body.justification || 'Crédito vinculado na conciliação bancária', reconciliationId: body.reconciliationId, ipAddress, now });
    case 'admin_payment_recon_close':
      return closeReconciliation({ baseDir, state, actor, reconciliationId: body.reconciliationId, closingBankBalanceCents: body.closingBankBalanceCents ?? parseCents(body.closingBankBalance), justification: body.justification, ipAddress, now });
    case 'admin_payment_ledger_adjust':
      return postManualLedgerAdjustment({ baseDir, state, actor, debitAccountId: body.debitAccountId, creditAccountId: body.creditAccountId, amountCents: body.amountCents ?? parseCents(body.amount), module: body.module || 'geral', description: body.description, justification: body.justification, ipAddress, now });
    case 'admin_payment_backup_verify':
      checkAdminPerm(state, actor, 'payments_settings');
      return { backup: backupAndVerifyPaymentsDb(baseDir) };
    default:
      fail(400, 'Ação financeira desconhecida.');
  }
}

export function publicReceivingMethodsView({ baseDir }) {
  const { db } = getPaymentsDb(baseDir);
  const pixKeyRaw = getSetting(db, 'pix_key', 'geral');
  const pixKeyType = getSetting(db, 'pix_key_type', 'geral') || 'cnpj';
  const pixKey = pixKeyType === 'cnpj' ? String(pixKeyRaw || '').replace(/\D/g, '') : String(pixKeyRaw || '').trim();
  const pixKeyDisplay = pixKeyType === 'cnpj' && pixKey.length === 14
    ? `${pixKey.slice(0, 2)}.${pixKey.slice(2, 5)}.${pixKey.slice(5, 8)}/${pixKey.slice(8, 12)}-${pixKey.slice(12)}`
    : pixKey;
  const receiverName = getSetting(db, 'receiver_name', 'geral') || 'Etnias Tecnologia';
  const receiverCity = getSetting(db, 'receiver_city', 'geral') || 'Brasilia';
  const receiverDocRaw = getSetting(db, 'receiver_document', 'geral') || (pixKeyType === 'cnpj' ? pixKey : '');
  const docDigits = String(receiverDocRaw || '').replace(/\D/g, '');
  const receiverDocDisplay = docDigits.length === 14
    ? `${docDigits.slice(0, 2)}.${docDigits.slice(2, 5)}.${docDigits.slice(5, 8)}/${docDigits.slice(8, 12)}-${docDigits.slice(12)}`
    : (receiverDocRaw || '');
  const instructions = getSetting(db, 'display_instructions', 'geral') || '';
  let methodsCfg = { pix: true, transfer_manual: true };
  try { methodsCfg = { ...methodsCfg, ...JSON.parse(getSetting(db, 'methods_enabled', 'geral') || '{}') }; } catch {}
  const bankCode = getSetting(db, 'bank_code', 'geral') || '';
  const bankName = getSetting(db, 'bank_name', 'geral') || '';
  const bankAgency = getSetting(db, 'bank_agency', 'geral') || '';
  const bankAccount = getSetting(db, 'bank_account', 'geral') || '';
  const bankAccountType = getSetting(db, 'bank_account_type', 'geral') || 'Conta de Pagamento / Corrente';
  const bankHolderName = getSetting(db, 'bank_holder_name', 'geral') || receiverName;
  const staticPayload = pixKey ? getPaymentProviderAdapter(getSetting(db, 'provider_mode', 'geral')).generateCharge({
    pixKey,
    receiverName,
    receiverCity,
    amountCents: 0,
    transactionCode: 'ETNIASDOAR',
    description: 'Doacao Etnias'
  }).pixPayload : '';
  return {
    pix: {
      enabled: methodsCfg.pix !== false,
      configured: !!pixKey,
      pixKey,
      pixKeyDisplay,
      pixKeyType,
      receiverName,
      receiverCity,
      receiverDocument: receiverDocDisplay,
      payload: staticPayload,
      qrDataUrl: staticPayload ? generateQrDataUrl(staticPayload) : '',
      instructions
    },
    bankTransfer: {
      enabled: methodsCfg.transfer_manual !== false,
      configured: !!(bankCode && bankAgency && bankAccount),
      bankCode,
      bankName,
      agency: bankAgency,
      account: bankAccount,
      accountType: bankAccountType,
      holderName: bankHolderName,
      holderDocument: receiverDocDisplay,
      instructions
    },
    international: (() => {
      const paypalUsdUrl = getSetting(db, 'intl_paypal_usd_url', 'geral') || '';
      const paypalEurUrl = getSetting(db, 'intl_paypal_eur_url', 'geral') || '';
      const paypalBrlUrl = getSetting(db, 'intl_paypal_brl_url', 'geral') || '';
      const stripeUrl = getSetting(db, 'intl_stripe_url', 'geral') || '';
      const wiseUrl = getSetting(db, 'intl_wise_url', 'geral') || '';
      const swiftBic = getSetting(db, 'intl_swift_bic', 'geral') || '';
      const iban = getSetting(db, 'intl_iban', 'geral') || '';
      const intlBankName = getSetting(db, 'intl_bank_name', 'geral') || '';
      const intlInstructions = getSetting(db, 'intl_instructions', 'geral') || '';
      return {
        enabled: methodsCfg.international !== false,
        configured: !!(paypalUsdUrl || paypalEurUrl || paypalBrlUrl || stripeUrl || wiseUrl || (swiftBic && iban)),
        paypalUsdUrl,
        paypalEurUrl,
        paypalBrlUrl,
        stripeUrl,
        wiseUrl,
        swiftBic,
        iban,
        bankName: intlBankName,
        instructions: intlInstructions
      };
    })()
  };
}

// --- 13. Exportação CSV para prestação de contas (§12) ---
function csvEsc(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportPaymentsCsv({ baseDir, state, actor, kind = 'transactions', env = process.env }) {
  checkAdminPerm(state, actor, 'payments_view', env);
  const { db } = getPaymentsDb(baseDir);
  if (kind === 'ledger') {
    const rows = db.prepare(`
      SELECT l.created_at, l.journal_code, a.code, a.name, l.entry_type, l.amount, l.module, l.reference_id, l.description, l.created_by
      FROM financial_ledger l JOIN financial_accounts a ON a.id = l.account_id ORDER BY l.created_at DESC
    `).all();
    const lines = ['data,diario,conta_codigo,conta_nome,tipo,valor_centavos,modulo,referencia,descricao,autor'];
    for (const r of rows) lines.push([new Date(r.created_at).toISOString(), r.journal_code, r.code, r.name, r.entry_type, r.amount, r.module, r.reference_id, r.description, r.created_by].map(csvEsc).join(','));
    return lines.join('\r\n');
  }
  if (kind === 'payouts') {
    const rows = db.prepare('SELECT payout_code, beneficiary_name, module, amount, status, requested_by, approved_by, executed_by, requested_at, paid_at, transfer_receipt FROM payouts ORDER BY requested_at DESC').all();
    const lines = ['codigo,beneficiario,modulo,valor_centavos,status,solicitado_por,aprovado_por,executado_por,solicitado_em,pago_em,comprovante'];
    for (const r of rows) lines.push([r.payout_code, r.beneficiary_name, r.module, r.amount, r.status, r.requested_by, r.approved_by || '', r.executed_by || '', new Date(r.requested_at).toISOString(), r.paid_at ? new Date(r.paid_at).toISOString() : '', r.transfer_receipt].map(csvEsc).join(','));
    return lines.join('\r\n');
  }
  const rows = db.prepare('SELECT transaction_code, module, reference_id, user_id, beneficiary_id, gross_amount, commission_amount, net_amount, status, bank_reference, created_at, confirmed_at FROM payments ORDER BY created_at DESC').all();
  const lines = ['codigo,modulo,referencia,pagador,beneficiario,bruto_centavos,comissao_centavos,liquido_centavos,status,ref_bancaria,criado_em,confirmado_em'];
  for (const r of rows) lines.push([r.transaction_code, r.module, r.reference_id, r.user_id, r.beneficiary_id, r.gross_amount, r.commission_amount, r.net_amount, r.status, r.bank_reference, new Date(r.created_at).toISOString(), r.confirmed_at ? new Date(r.confirmed_at).toISOString() : ''].map(csvEsc).join(','));
  return lines.join('\r\n');
}

// --- 14. Endpoints Privados Internos (§11) montados em /internal/... ---
export async function handlePaymentsInternalHttp(req, res, { readState, transact, verifySession, sessionCookie, sessionAccount, secret, baseDir }) {
  const proto = req.headers['x-forwarded-proto'] === 'https' ? 'https' : 'http';
  const url = new URL(req.url, `${proto}://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname.replace(/\/+$/, '');
  const method = req.method.toUpperCase();
  const ipAddress = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();

  const sendJson = (code, obj) => {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end(JSON.stringify(obj));
  };

  // Proteção CSRF em POST (§13)
  if (method === 'POST') {
    const origin = String(req.headers.origin || '');
    const host = String(req.headers.host || '');
    if (origin && host) {
      try {
        if (new URL(origin).host !== host) return sendJson(403, { error: 'Origem não autorizada (proteção CSRF).' });
      } catch {
        return sendJson(403, { error: 'Origem inválida.' });
      }
    }
  }

  // Autenticação obrigatória em todos os endpoints internos (§11, §13)
  const authHeader = String(req.headers.authorization || '');
  const tok = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : sessionCookie(req);
  const sess = await verifySession(tok, secret);
  const { data: stRead } = await readState();
  const actor = sess ? sessionAccount(stRead, sess) : null;
  if (!actor) return sendJson(401, { error: 'Autenticação obrigatória para acessar Etnias Pagamentos.' });

  const isFinAdmin = hasPermission(stRead, actor, 'payments_view');

  // Parse body JSON (até 9 MB para permitir upload de comprovante base64)
  let body = {};
  if (method === 'POST') {
    const MAX_LEN = 9 * 1024 * 1024;
    const chunks = [];
    let total = 0;
    for await (const c of req) {
      total += c.length;
      if (total > MAX_LEN) return sendJson(413, { error: 'Corpo da requisição excede o limite permitido.' });
      chunks.push(c);
    }
    const raw = Buffer.concat(chunks).toString('utf8').trim();
    if (raw) {
      try { body = JSON.parse(raw); } catch { return sendJson(400, { error: 'JSON inválido.' }); }
    }
  }

  try {
    // Download privado de comprovante (§5.2)
    const receiptMatch = /^\/internal\/payments\/receipt\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && receiptMatch) {
      const file = readPrivateReceipt({ baseDir, receiptId: decodeURIComponent(receiptMatch[1]), viewerId: actor.id, isAdmin: isFinAdmin });
      res.writeHead(200, {
        'Content-Type': file.mimeType,
        'Content-Disposition': `inline; filename="${file.fileName.replace(/["\\\r\n]/g, '')}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff'
      });
      return res.end(file.bytes);
    }

    // Export CSV (§12)
    if (method === 'GET' && pathname === '/internal/financial/export.csv') {
      const kind = url.searchParams.get('kind') || 'transactions';
      const csv = exportPaymentsCsv({ baseDir, state: stRead, actor, kind });
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="etnias-pagamentos-${kind}.csv"`,
        'Cache-Control': 'private, no-store'
      });
      return res.end('\uFEFF' + csv);
    }

    // GET /internal/payments/my-history (§14)
    if (method === 'GET' && pathname === '/internal/payments/my-history') {
      return sendJson(200, userFinancialHistory({ baseDir, userId: actor.id }));
    }

    // GET /internal/payments/status/:code (§11)
    const statusMatch = /^\/internal\/payments\/status\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && statusMatch) {
      return sendJson(200, getPaymentStatusByCode({ baseDir, code: decodeURIComponent(statusMatch[1]), viewerId: actor.id, isAdmin: isFinAdmin }));
    }

    // GET /internal/payments/:id (§11)
    const getMatch = /^\/internal\/payments\/([^/]+)$/.exec(pathname);
    if (method === 'GET' && getMatch) {
      return sendJson(200, { payment: getPaymentById({ baseDir, id: decodeURIComponent(getMatch[1]), viewerId: actor.id, isAdmin: isFinAdmin }) });
    }

    // POST /internal/payments/create (§11)
    if (method === 'POST' && pathname === '/internal/payments/create') {
      const { result } = await transact(st => createPayment({
        baseDir,
        state: st,
        userId: actor.id,
        beneficiaryId: body.beneficiaryId || '',
        module: body.module,
        referenceId: body.referenceId,
        amountCents: body.amountCents ?? parseCents(body.amount),
        paymentMethod: body.paymentMethod || 'pix',
        description: body.description,
        metadata: body.metadata || {},
        idempotencyKey: body.idempotencyKey || '',
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // POST /internal/payments/:id/receipt (§11)
    const rcptPost = /^\/internal\/payments\/([^/]+)\/receipt$/.exec(pathname);
    if (method === 'POST' && rcptPost) {
      const { result } = await transact(st => submitPaymentReceipt({
        baseDir,
        state: st,
        paymentId: decodeURIComponent(rcptPost[1]),
        userId: actor.id,
        fileName: body.fileName || 'comprovante.png',
        dataUrl: body.dataUrl || '',
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // POST /internal/payments/:id/confirm (exclusivamente administrativo §11, §17.3)
    const confPost = /^\/internal\/payments\/([^/]+)\/confirm$/.exec(pathname);
    if (method === 'POST' && confPost) {
      const { result } = await transact(st => confirmPayment({
        baseDir,
        state: st,
        actor,
        paymentId: decodeURIComponent(confPost[1]),
        bankReference: body.bankReference,
        justification: body.justification,
        reconciliationId: body.reconciliationId,
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // POST /internal/payments/:id/cancel (§11)
    const cancPost = /^\/internal\/payments\/([^/]+)\/cancel$/.exec(pathname);
    if (method === 'POST' && cancPost) {
      const { result } = await transact(st => cancelPayment({
        baseDir,
        state: st,
        actor,
        paymentId: decodeURIComponent(cancPost[1]),
        justification: body.justification,
        isAdmin: hasPermission(st, actor, 'payments_confirm'),
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // GET /internal/financial/summary (§11)
    if (method === 'GET' && pathname === '/internal/financial/summary') {
      checkAdminPerm(stRead, actor, 'payments_view');
      return sendJson(200, paymentsAdminView({ baseDir, state: stRead, actor }));
    }

    // GET /internal/financial/reconciliation (§11)
    if (method === 'GET' && pathname === '/internal/financial/reconciliation') {
      checkAdminPerm(stRead, actor, 'payments_view');
      return sendJson(200, reconciliationSummary({ baseDir }));
    }

    // POST /internal/payouts/request (§11)
    if (method === 'POST' && pathname === '/internal/payouts/request') {
      const { result } = await transact(st => requestPayout({
        baseDir, state: st, actor,
        beneficiaryId: body.beneficiaryId,
        beneficiaryName: body.beneficiaryName,
        module: body.module,
        amountCents: body.amountCents ?? parseCents(body.amount),
        bankDetails: body.bankDetails,
        justification: body.justification,
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // POST /internal/payouts/approve (§11)
    if (method === 'POST' && pathname === '/internal/payouts/approve') {
      const { result } = await transact(st => approvePayout({
        baseDir, state: st, actor,
        payoutId: body.payoutId,
        justification: body.justification,
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    // POST /internal/payouts/complete (§11)
    if (method === 'POST' && pathname === '/internal/payouts/complete') {
      const { result } = await transact(st => completePayout({
        baseDir, state: st, actor,
        payoutId: body.payoutId,
        transferReceipt: body.transferReceipt,
        justification: body.justification,
        ipAddress
      }));
      return sendJson(200, { ok: true, ...result });
    }

    return sendJson(404, { error: 'Endpoint financeiro interno não encontrado.' });
  } catch (err) {
    return sendJson(err.status || 500, { error: err.message || 'Erro interno no Etnias Pagamentos.' });
  }
}
