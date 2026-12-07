import { randomUUID, createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { activeTeamEntry, effectiveLevel, isEnvAdmin } from './rbac.mjs';

export const coletaAdminActions = [
  'admin_coleta_decision',
  'admin_coleta_accountability_decision',
  'admin_coleta_payout_decision',
  'admin_coleta_refund_decision',
  'admin_coleta_payment_config',
  'admin_coleta_category_save',
  'admin_coleta_permissions_save',
  'admin_coleta_report_resolve'
];

export const COLETA_STATUS_LABELS = {
  pendente_aprovacao: 'Pendente de aprovação',
  em_analise: 'Em análise',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  necessita_correcao: 'Necessita de correção',
  suspensa: 'Suspensa',
  concluida: 'Concluída',
  encerrada: 'Encerrada',
  cancelada: 'Cancelada'
};

export const ACCOUNTABILITY_STATUS_LABELS = {
  nao_iniciada: 'Não iniciada',
  pendente: 'Pendente',
  parcial: 'Parcialmente apresentada',
  em_analise: 'Em análise',
  aprovada: 'Aprovada',
  reprovada: 'Reprovada',
  complementacao: 'Necessita de complementação'
};

export const DEFAULT_COLETA_CATEGORIES = [
  { id: 'saude', name: 'Saúde e tratamentos', emergencial: false, active: true },
  { id: 'alimentacao', name: 'Alimentação', emergencial: false, active: true },
  { id: 'moradia', name: 'Moradia', emergencial: false, active: true },
  { id: 'educacao', name: 'Educação', emergencial: false, active: true },
  { id: 'apoio_comunitario', name: 'Apoio às comunidades', emergencial: false, active: true },
  { id: 'emergencial', name: 'Emergências e desastres', emergencial: true, active: true },
  { id: 'ambiental', name: 'Proteção territorial e ambiental', emergencial: false, active: true },
  { id: 'projetos_sociais', name: 'Projetos sociais', emergencial: false, active: true },
  { id: 'cultura', name: 'Cultura e iniciativas comunitárias', emergencial: false, active: true },
  { id: 'ajuda_humanitaria', name: 'Ajuda humanitária', emergencial: true, active: true },
  { id: 'outras', name: 'Outras finalidades autorizadas', emergencial: false, active: true }
];

const DEFAULT_PAYMENT_CONFIG = {
  environment: 'production',
  pixEnabled: true,
  bankTransferEnabled: true,
  internationalEnabled: true,
  creditCardEnabled: false,
  maxInstallments: 6,
  autoConfirmPix: false,
  minAmount: 5,
  maxAmount: 50000,
  gatewayFeePixPct: 0,
  gatewayFeeCardPct: 3.99,
  partnerName: 'Etnias Pagamentos 2.0 (Central)',
  partnerIntegrationId: 'etnias-pagamentos-central',
  webhookUrl: '',
  connectionStatus: 'ok',
  lastSyncAt: 0,
  account: {
    bankCode: '0260',
    institution: 'Nu Pagamentos S.A. - Instituição de Pagamento',
    holderName: 'Etnias Tecnologia',
    holderDoc: '62.583.352/0001-74',
    agency: '0001',
    accountNumber: '800869156-0',
    accountType: 'Conta de Pagamento / Corrente',
    accountId: 'Agência 0001 · Conta 800869156-0',
    pixKey: '62.583.352/0001-74',
    pixKeyType: 'cnpj',
    validated: true
  },
  international: {
    paypalUsdUrl: 'https://www.paypal.com/ncp/payment/RARJ5H8WYCB9W',
    paypalEurUrl: 'https://www.paypal.com/ncp/payment/XY5XWR8ZS986J',
    paypalBrlUrl: 'https://www.paypal.com/ncp/payment/72GZJ89MPCJT6',
    stripeUrl: ''
  },
  credentials: {
    publicKey: '',
    secretKeyTestEnc: '',
    secretKeyProdEnc: ''
  }
};

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (v, max, required = false, label = 'campo') => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
};
const keyOf = a => `id:${a.id}`;

function cipherKey(env = process.env) {
  return createHash('sha256').update(String(env.OPY_SECRET || env.SESSION_SECRET || 'etnias-coleta-dev-key')).digest();
}
function encryptSecret(plainText, env = process.env) {
  if (!plainText) return '';
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(env), iv);
  const enc = Buffer.concat([cipher.update(String(plainText), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}
function decryptSecret(payload, env = process.env) {
  if (!payload || !String(payload).includes(':')) return '';
  try {
    const [ivHex, tagHex, encHex] = String(payload).split(':');
    const decipher = createDecipheriv('aes-256-gcm', cipherKey(env), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}
function maskSecret(enc, env = process.env) {
  const raw = decryptSecret(enc, env);
  if (!raw) return '';
  if (raw.length <= 6) return '••••••';
  return `${raw.slice(0, 3)}••••••${raw.slice(-4)}`;
}

export function ensureColetaConfig(state) {
  state.coletaConfig ||= {};
  if (!Array.isArray(state.coletaConfig.categories) || !state.coletaConfig.categories.length) {
    state.coletaConfig.categories = DEFAULT_COLETA_CATEGORIES.map(c => ({ ...c }));
  }
  if (!state.coletaConfig.payment) {
    state.coletaConfig.payment = JSON.parse(JSON.stringify(DEFAULT_PAYMENT_CONFIG));
  }
  state.coletaConfig.permissions ||= {};
  state.coletas ||= [];
  state.coletaContributions ||= [];
  state.coletaPayouts ||= [];
  state.coletaRefunds ||= [];
  state.coletaNotices ||= [];
  state.coletaReports ||= [];
  state.coletaAdminLog ||= [];
  state.coletaPaymentAudit ||= [];
  return state.coletaConfig;
}

export function activeColetaCategories(state) {
  const cfg = ensureColetaConfig(state);
  return cfg.categories.filter(c => c.active !== false);
}

export function isAdminRole(state, actor, env = process.env) {
  if (!actor) return false;
  if (isEnvAdmin(actor, env) || actor.role === 'admin') return true;
  const entry = activeTeamEntry(state, actor.id);
  return entry?.level === 'admin_master' || entry?.level === 'admin';
}

export function hasColetaPermission(state, actor, perm, env = process.env) {
  if (!actor) return false;
  if (isAdminRole(state, actor, env)) return true;
  const level = effectiveLevel(state, actor, env);
  if (!level) return false;
  const cfg = ensureColetaConfig(state);
  const custom = cfg.permissions?.[keyOf(actor)];
  if (custom && typeof custom[perm] === 'boolean') return custom[perm];
  // Moderadores podem aprovar/suspender/analisar prestação por padrão, mas nunca configurar pagamentos/autorizar repasses sem permissão explícita.
  if (['approveCampaigns', 'suspendCampaigns', 'reviewAccountability', 'viewReports'].includes(perm)) return true;
  return false;
}

function logColetaAdmin(state, actor, action, targetId, targetTitle, reason = '', extra = {}) {
  state.coletaAdminLog ||= [];
  state.coletaAdminLog.push({
    id: randomUUID(),
    at: Date.now(),
    by: keyOf(actor),
    byName: actor.name,
    action,
    targetId,
    targetTitle,
    reason,
    ...extra
  });
  if (state.coletaAdminLog.length > 2000) state.coletaAdminLog = state.coletaAdminLog.slice(-2000);
}

export function pushColetaNotice(state, toKey, type, campaignId, title, message) {
  if (!toKey) return;
  state.coletaNotices ||= [];
  state.coletaNotices.push({
    id: randomUUID(),
    toKey,
    type,
    campaignId,
    title,
    message,
    at: Date.now(),
    read: false
  });
  if (state.coletaNotices.length > 3000) state.coletaNotices = state.coletaNotices.slice(-3000);
}

export function isColetaPublic(c) {
  return c && c.status === 'aprovada';
}

export function coletaAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  ensureColetaConfig(state);
  const level = effectiveLevel(state, actor, env);
  if (!level) fail(403, 'Acesso restrito à equipe administrativa.');

  const act = body.action;

  if (act === 'admin_coleta_decision') {
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || '', 500);

    if (['suspend', 'close'].includes(decision)) {
      if (!hasColetaPermission(state, actor, 'suspendCampaigns', env)) fail(403, 'Sem permissão para suspender/encerrar campanhas.');
    } else {
      if (!hasColetaPermission(state, actor, 'approveCampaigns', env)) fail(403, 'Sem permissão para analisar/aprovar campanhas.');
    }

    if (decision === 'approve') {
      c.status = 'aprovada';
      c.approvedAt = now;
      c.approvedBy = keyOf(actor);
      c.decisionReason = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_aprovada', c.id, c.title, 'Sua campanha no Coleta foi aprovada e já está no ar!');
    } else if (decision === 'review') {
      c.status = 'em_analise';
      c.decisionReason = reason;
    } else if (decision === 'request_fix') {
      if (!reason) fail(400, 'Informe o que precisa ser corrigido.');
      c.status = 'necessita_correcao';
      c.correctionNote = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_correcao', c.id, c.title, `A Maloca solicitou correções: ${reason}`);
    } else if (decision === 'reject') {
      if (!reason) fail(400, 'Informe o motivo da reprovação.');
      c.status = 'reprovada';
      c.decisionReason = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_reprovada', c.id, c.title, `Campanha reprovada: ${reason}`);
    } else if (decision === 'suspend') {
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      c.status = 'suspensa';
      c.decisionReason = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_suspensa', c.id, c.title, `Campanha suspensa pela moderação: ${reason}`);
    } else if (decision === 'close') {
      c.status = 'encerrada';
      c.closedAt = now;
      c.closedReason = reason || 'Encerrada pela administração';
      pushColetaNotice(state, c.ownerKey, 'coleta_encerrada', c.id, c.title, `Campanha encerrada: ${c.closedReason}`);
    } else if (decision === 'reopen') {
      c.status = 'aprovada';
      c.closedAt = 0;
      c.decisionReason = reason;
    } else if (decision === 'feature') {
      c.featured = true;
    } else if (decision === 'unfeature') {
      c.featured = false;
    } else {
      fail(400, 'Decisão inválida.');
    }
    c.updatedAt = now;
    logColetaAdmin(state, actor, `coleta_${decision}`, c.id, c.title, reason);
    return { ok: true, campaignId: c.id, status: c.status };
  }

  if (act === 'admin_coleta_accountability_decision') {
    if (!hasColetaPermission(state, actor, 'reviewAccountability', env)) fail(403, 'Sem permissão para analisar prestações de contas.');
    const c = state.coletas.find(x => x.id === body.campaignId);
    if (!c) fail(404, 'Campanha não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || '', 500);

    if (decision === 'approve') {
      c.accountability ||= {};
      c.accountability.status = 'aprovada';
      c.accountability.reviewedAt = now;
      c.accountability.reviewedBy = keyOf(actor);
      c.accountability.reviewNote = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_prestacao_aprovada', c.id, c.title, 'A prestação de contas da sua campanha foi aprovada!');
    } else if (decision === 'reject') {
      if (!reason) fail(400, 'Informe o motivo da reprovação da prestação de contas.');
      c.accountability ||= {};
      c.accountability.status = 'reprovada';
      c.accountability.reviewedAt = now;
      c.accountability.reviewedBy = keyOf(actor);
      c.accountability.reviewNote = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_prestacao_reprovada', c.id, c.title, `Prestação de contas reprovada: ${reason}`);
    } else if (decision === 'request_complement') {
      if (!reason) fail(400, 'Informe quais documentos ou informações faltam.');
      c.accountability ||= {};
      c.accountability.status = 'complementacao';
      c.accountability.reviewedAt = now;
      c.accountability.reviewedBy = keyOf(actor);
      c.accountability.reviewNote = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_prestacao_complemento', c.id, c.title, `Complementação solicitada na prestação de contas: ${reason}`);
    } else {
      fail(400, 'Decisão inválida.');
    }
    c.accountability.history ||= [];
    c.accountability.history.push({ at: now, by: keyOf(actor), byName: actor.name, decision, note: reason });
    logColetaAdmin(state, actor, `accountability_${decision}`, c.id, c.title, reason);
    return { ok: true, accountabilityStatus: c.accountability.status };
  }

  if (act === 'admin_coleta_payout_decision') {
    if (!hasColetaPermission(state, actor, 'authorizePayouts', env)) fail(403, 'Apenas administradores autorizados podem liberar repasses.');
    const p = state.coletaPayouts.find(x => x.id === body.payoutId);
    if (!p) fail(404, 'Solicitação de repasse não encontrada.');
    const c = state.coletas.find(x => x.id === p.campaignId);
    if (!c) fail(404, 'Campanha vinculada não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || '', 400);

    if (decision === 'approve' || decision === 'mark_paid') {
      if (p.status === 'pago') fail(400, 'Repasse já foi pago.');
      const avail = Number(c.ledger?.availableBalance || 0);
      if (p.amount > avail + 0.001) fail(400, 'Saldo disponível na campanha insuficiente para este repasse.');
      p.status = decision === 'mark_paid' ? 'pago' : 'autorizado';
      p.decidedAt = now;
      p.decidedBy = keyOf(actor);
      p.receiptRef = clean(body.receiptRef || '', 120);
      if (decision === 'mark_paid') {
        p.paidAt = now;
        c.ledger.availableBalance = Math.max(0, Number((avail - p.amount).toFixed(2)));
        c.ledger.transferredAmount = Number(((c.ledger.transferredAmount || 0) + p.amount).toFixed(2));
        c.ledger.pendingPayoutAmount = Math.max(0, Number(((c.ledger.pendingPayoutAmount || 0) - p.amount).toFixed(2)));
        c.ledger.movements ||= [];
        c.ledger.movements.push({ id: randomUUID(), type: 'repasse', amount: -p.amount, at: now, ref: p.id, note: `Repasse realizado (${p.receiptRef || 'PIX/Transferência'})` });
        pushColetaNotice(state, c.ownerKey, 'coleta_repasse_realizado', c.id, c.title, `Repasse de R$ ${p.amount.toFixed(2)} realizado para o beneficiário.`);
      }
    } else if (decision === 'reject') {
      if (!reason) fail(400, 'Informe o motivo da recusa do repasse.');
      if (p.status === 'pendente') {
        c.ledger.pendingPayoutAmount = Math.max(0, Number(((c.ledger.pendingPayoutAmount || 0) - p.amount).toFixed(2)));
      }
      p.status = 'recusado';
      p.decidedAt = now;
      p.decidedBy = keyOf(actor);
      p.reason = reason;
      pushColetaNotice(state, c.ownerKey, 'coleta_repasse_recusado', c.id, c.title, `Solicitação de repasse recusada: ${reason}`);
    } else {
      fail(400, 'Decisão inválida.');
    }
    logColetaAdmin(state, actor, `payout_${decision}`, c.id, c.title, reason, { payoutId: p.id, amount: p.amount });
    return { ok: true, payoutId: p.id, status: p.status };
  }

  if (act === 'admin_coleta_refund_decision') {
    if (!hasColetaPermission(state, actor, 'authorizePayouts', env) && !hasColetaPermission(state, actor, 'managePayments', env)) {
      fail(403, 'Sem permissão para gerenciar estornos e devoluções.');
    }
    const r = state.coletaRefunds.find(x => x.id === body.refundId);
    if (!r) fail(404, 'Solicitação de estorno não encontrada.');
    const contrib = state.coletaContributions.find(x => x.id === r.contributionId);
    const c = state.coletas.find(x => x.id === r.campaignId);
    if (!contrib || !c) fail(404, 'Contribuição ou campanha não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || '', 400);

    if (decision === 'process') {
      if (contrib.refunded) fail(409, 'Esta contribuição já foi estornada anteriormente.');
      contrib.refunded = true;
      contrib.status = 'estornado';
      contrib.refundedAt = now;
      r.status = 'estornado';
      r.processedAt = now;
      r.processedBy = keyOf(actor);
      c.ledger.refundedAmount = Number(((c.ledger.refundedAmount || 0) + contrib.amount).toFixed(2));
      c.ledger.availableBalance = Math.max(0, Number(((c.ledger.availableBalance || 0) - contrib.netAmount).toFixed(2)));
      c.ledger.movements ||= [];
      c.ledger.movements.push({ id: randomUUID(), type: 'estorno', amount: -contrib.amount, at: now, ref: contrib.id, note: `Estorno processado: ${r.reason}` });
      pushColetaNotice(state, contrib.contributorKey, 'coleta_estorno', c.id, c.title, `Seu estorno de R$ ${contrib.amount.toFixed(2)} foi processado.`);
    } else if (decision === 'reject') {
      if (!reason) fail(400, 'Informe o motivo da recusa do estorno.');
      r.status = 'recusado';
      r.processedAt = now;
      r.processedBy = keyOf(actor);
      r.adminNote = reason;
    } else {
      fail(400, 'Decisão inválida.');
    }
    logColetaAdmin(state, actor, `refund_${decision}`, c.id, c.title, reason, { refundId: r.id, contributionId: contrib.id });
    return { ok: true, refundId: r.id, status: r.status };
  }

  if (act === 'admin_coleta_payment_config') {
    if (!isAdminRole(state, actor, env) && !hasColetaPermission(state, actor, 'managePayments', env)) {
      fail(403, 'Área restrita a administradores autorizados para configuração de pagamentos.');
    }
    const cfg = ensureColetaConfig(state);
    const p = cfg.payment;
    const prevSnapshot = { environment: p.environment, pixEnabled: p.pixEnabled, creditCardEnabled: p.creditCardEnabled, pixKey: p.account.pixKey };

    if (body.testConnection) {
      p.lastSyncAt = now;
      p.connectionStatus = p.environment === 'production' && !p.credentials.secretKeyProdEnc ? 'missing_credentials' : 'ok';
      logColetaAdmin(state, actor, 'payment_test_connection', 'payment', p.partnerName, p.connectionStatus);
      return { ok: true, connectionStatus: p.connectionStatus, lastSyncAt: p.lastSyncAt };
    }

    const accountChanged = body.account && (
      body.account.pixKey !== p.account.pixKey ||
      body.account.holderDoc !== p.account.holderDoc ||
      body.account.accountId !== p.account.accountId ||
      body.account.agency !== p.account.agency ||
      body.account.accountNumber !== p.account.accountNumber ||
      body.account.bankCode !== p.account.bankCode ||
      body.account.institution !== p.account.institution
    );
    if (accountChanged && !body.confirmChange) {
      fail(400, 'Alterações na conta recebedora oficial exigem confirmação adicional.');
    }

    if (body.environment && ['sandbox', 'production'].includes(body.environment)) p.environment = body.environment;
    if (typeof body.pixEnabled === 'boolean') p.pixEnabled = body.pixEnabled;
    if (typeof body.bankTransferEnabled === 'boolean') p.bankTransferEnabled = body.bankTransferEnabled;
    if (typeof body.internationalEnabled === 'boolean') p.internationalEnabled = body.internationalEnabled;
    if (typeof body.creditCardEnabled === 'boolean') p.creditCardEnabled = body.creditCardEnabled;
    if (typeof body.autoConfirmPix === 'boolean') p.autoConfirmPix = body.autoConfirmPix;
    if (body.maxInstallments !== undefined) p.maxInstallments = Math.min(12, Math.max(1, Number(body.maxInstallments) || 1));
    if (body.minAmount !== undefined) p.minAmount = Math.max(1, Number(body.minAmount) || 5);
    if (body.maxAmount !== undefined) p.maxAmount = Math.max(p.minAmount, Number(body.maxAmount) || 50000);
    if (body.partnerName !== undefined) p.partnerName = clean(body.partnerName, 80, true, 'nome do parceiro');
    if (body.partnerIntegrationId !== undefined) p.partnerIntegrationId = clean(body.partnerIntegrationId, 80);
    if (body.webhookUrl !== undefined) p.webhookUrl = clean(body.webhookUrl, 240);

    if (body.account) {
      const bankCode = clean(body.account.bankCode ?? p.account.bankCode ?? '', 16);
      const agency = clean(body.account.agency ?? p.account.agency ?? '', 24);
      const accountNumber = clean(body.account.accountNumber ?? p.account.accountNumber ?? '', 40);
      const accountType = clean(body.account.accountType ?? p.account.accountType ?? 'Conta de Pagamento / Corrente', 60);
      const derivedAccId = agency && accountNumber ? `Agência ${agency} · Conta ${accountNumber}` : clean(body.account.accountId ?? p.account.accountId, 60, true, 'identificação da conta');
      p.account = {
        bankCode,
        institution: clean(body.account.institution ?? p.account.institution, 120, true, 'instituição financeira'),
        holderName: clean(body.account.holderName ?? p.account.holderName, 120, true, 'titular da conta'),
        holderDoc: clean(body.account.holderDoc ?? p.account.holderDoc, 30, true, 'CNPJ ou CPF do titular'),
        agency,
        accountNumber,
        accountType,
        accountId: derivedAccId,
        pixKey: clean(body.account.pixKey ?? p.account.pixKey, 120, true, 'chave PIX'),
        pixKeyType: clean(body.account.pixKeyType ?? p.account.pixKeyType, 20) || 'cnpj',
        validated: true
      };
    }

    if (body.international && typeof body.international === 'object') {
      const chkUrl = (v, lbl) => {
        const s = String(v || '').trim();
        if (!s) return '';
        if (!/^https:\/\/[^\s<>"]{5,300}$/i.test(s)) fail(400, `URL HTTPS inválida em ${lbl}.`);
        return s;
      };
      p.international = {
        paypalUsdUrl: chkUrl(body.international.paypalUsdUrl ?? p.international?.paypalUsdUrl ?? '', 'PayPal USD'),
        paypalEurUrl: chkUrl(body.international.paypalEurUrl ?? p.international?.paypalEurUrl ?? '', 'PayPal EUR'),
        paypalBrlUrl: chkUrl(body.international.paypalBrlUrl ?? p.international?.paypalBrlUrl ?? '', 'PayPal BRL'),
        stripeUrl: chkUrl(body.international.stripeUrl ?? p.international?.stripeUrl ?? '', 'Stripe')
      };
    }

    if (body.credentials) {
      if (body.credentials.publicKey !== undefined && !String(body.credentials.publicKey).includes('••••')) {
        p.credentials.publicKey = clean(body.credentials.publicKey, 200);
      }
      if (body.credentials.secretKeyTest && !String(body.credentials.secretKeyTest).includes('••••')) {
        p.credentials.secretKeyTestEnc = encryptSecret(clean(body.credentials.secretKeyTest, 300), env);
      }
      if (body.credentials.secretKeyProd && !String(body.credentials.secretKeyProd).includes('••••')) {
        p.credentials.secretKeyProdEnc = encryptSecret(clean(body.credentials.secretKeyProd, 300), env);
      }
    }

    state.coletaPaymentAudit.push({
      id: randomUUID(),
      at: now,
      by: keyOf(actor),
      byName: actor.name,
      prev: prevSnapshot,
      next: { environment: p.environment, pixEnabled: p.pixEnabled, creditCardEnabled: p.creditCardEnabled, pixKey: p.account.pixKey }
    });
    if (state.coletaPaymentAudit.length > 500) state.coletaPaymentAudit = state.coletaPaymentAudit.slice(-500);
    logColetaAdmin(state, actor, 'payment_config_update', 'payment', p.partnerName, `Ambiente: ${p.environment}`);
    return { ok: true };
  }

  if (act === 'admin_coleta_category_save') {
    if (!isAdminRole(state, actor, env)) fail(403, 'Apenas administradores podem gerenciar categorias do Coleta.');
    const cfg = ensureColetaConfig(state);
    const id = clean(body.id || '', 40).toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const name = clean(body.name || '', 80, true, 'nome da categoria');
    if (!id) fail(400, 'ID da categoria inválido.');
    const existing = cfg.categories.find(c => c.id === id);
    if (existing) {
      existing.name = name;
      existing.emergencial = !!body.emergencial;
      existing.active = body.active !== false;
    } else {
      cfg.categories.push({ id, name, emergencial: !!body.emergencial, active: body.active !== false });
    }
    logColetaAdmin(state, actor, 'category_save', id, name);
    return { ok: true };
  }

  if (act === 'admin_coleta_permissions_save') {
    if (!isAdminRole(state, actor, env)) fail(403, 'Apenas administradores podem definir permissões do Coleta.');
    const cfg = ensureColetaConfig(state);
    const targetKey = clean(body.targetKey || '', 80, true, 'membro da equipe');
    cfg.permissions[targetKey] = {
      approveCampaigns: !!body.approveCampaigns,
      suspendCampaigns: !!body.suspendCampaigns,
      viewFinancials: !!body.viewFinancials,
      authorizePayouts: !!body.authorizePayouts,
      reviewAccountability: !!body.reviewAccountability,
      managePayments: !!body.managePayments,
      viewReports: !!body.viewReports
    };
    logColetaAdmin(state, actor, 'permissions_save', targetKey, targetKey);
    return { ok: true };
  }

  if (act === 'admin_coleta_report_resolve') {
    if (!hasColetaPermission(state, actor, 'suspendCampaigns', env)) fail(403, 'Sem permissão para tratar denúncias.');
    const r = state.coletaReports.find(x => x.id === body.reportId);
    if (!r) fail(404, 'Denúncia não encontrada.');
    r.status = body.status === 'dismissed' ? 'descartada' : 'resolvida';
    r.resolvedAt = now;
    r.resolvedBy = keyOf(actor);
    r.note = clean(body.note || '', 300);
    logColetaAdmin(state, actor, 'report_resolve', r.campaignId, r.status, r.note);
    return { ok: true };
  }

  return null;
}

export function coletaAdminView(state, viewer, env = process.env, now = Date.now()) {
  const cfg = ensureColetaConfig(state);
  const canFinancial = hasColetaPermission(state, viewer, 'viewFinancials', env);
  const canManagePayments = isAdminRole(state, viewer, env) || hasColetaPermission(state, viewer, 'managePayments', env);
  const campaigns = state.coletas || [];
  const contribs = state.coletaContributions || [];
  const confirmed = contribs.filter(c => c.status === 'confirmado' && !c.refunded);

  const totalGross = confirmed.reduce((s, c) => s + Number(c.amount || 0), 0);
  const totalFees = confirmed.reduce((s, c) => s + Number(c.feeAmount || 0), 0);
  const totalNet = confirmed.reduce((s, c) => s + Number(c.netAmount || 0), 0);
  const totalTransferred = campaigns.reduce((s, c) => s + Number(c.ledger?.transferredAmount || 0), 0);
  const totalAvailable = campaigns.reduce((s, c) => s + Number(c.ledger?.availableBalance || 0), 0);

  const pendingCampaigns = campaigns.filter(c => ['pendente_aprovacao', 'em_analise', 'necessita_correcao'].includes(c.status));
  const pendingAccountability = campaigns.filter(c => ['em_analise', 'complementacao'].includes(c.accountability?.status));
  const pendingPayouts = (state.coletaPayouts || []).filter(p => p.status === 'pendente' || p.status === 'autorizado');
  const pendingRefunds = (state.coletaRefunds || []).filter(r => r.status === 'solicitado');
  const openReports = (state.coletaReports || []).filter(r => r.status === 'aberta');

  const p = cfg.payment;
  const paymentView = canManagePayments ? {
    environment: p.environment,
    pixEnabled: p.pixEnabled,
    bankTransferEnabled: p.bankTransferEnabled !== false,
    internationalEnabled: p.internationalEnabled !== false,
    creditCardEnabled: p.creditCardEnabled,
    maxInstallments: p.maxInstallments,
    autoConfirmPix: p.autoConfirmPix,
    minAmount: p.minAmount,
    maxAmount: p.maxAmount,
    gatewayFeePixPct: p.gatewayFeePixPct,
    gatewayFeeCardPct: p.gatewayFeeCardPct,
    partnerName: p.partnerName,
    partnerIntegrationId: p.partnerIntegrationId,
    webhookUrl: p.webhookUrl,
    connectionStatus: p.connectionStatus,
    lastSyncAt: p.lastSyncAt,
    account: p.account,
    international: p.international || { paypalUsdUrl: '', paypalEurUrl: '', paypalBrlUrl: '', stripeUrl: '' },
    credentials: {
      publicKey: p.credentials.publicKey || '',
      secretKeyTestMasked: maskSecret(p.credentials.secretKeyTestEnc, env),
      secretKeyProdMasked: maskSecret(p.credentials.secretKeyProdEnc, env)
    },
    audit: (state.coletaPaymentAudit || []).slice(-30).reverse()
  } : null;

  return {
    overview: {
      total: campaigns.length,
      pendingApproval: pendingCampaigns.length,
      approved: campaigns.filter(c => c.status === 'aprovada').length,
      rejected: campaigns.filter(c => c.status === 'reprovada').length,
      completed: campaigns.filter(c => ['concluida', 'encerrada'].includes(c.status)).length,
      emergencial: campaigns.filter(c => c.emergencial).length,
      pendingAccountability: pendingAccountability.length,
      approvedAccountability: campaigns.filter(c => c.accountability?.status === 'aprovada').length,
      pendingPayouts: pendingPayouts.length,
      pendingRefunds: pendingRefunds.length,
      openReports: openReports.length,
      contributionsCount: confirmed.length,
      avgContribution: confirmed.length ? Number((totalGross / confirmed.length).toFixed(2)) : 0,
      totalGross: Number(totalGross.toFixed(2)),
      totalFees: Number(totalFees.toFixed(2)),
      totalNet: Number(totalNet.toFixed(2)),
      totalTransferred: Number(totalTransferred.toFixed(2)),
      totalAvailable: Number(totalAvailable.toFixed(2))
    },
    permissions: {
      isAdmin: isAdminRole(state, viewer, env),
      approveCampaigns: hasColetaPermission(state, viewer, 'approveCampaigns', env),
      suspendCampaigns: hasColetaPermission(state, viewer, 'suspendCampaigns', env),
      viewFinancials: canFinancial,
      authorizePayouts: hasColetaPermission(state, viewer, 'authorizePayouts', env),
      reviewAccountability: hasColetaPermission(state, viewer, 'reviewAccountability', env),
      managePayments: canManagePayments,
      matrix: cfg.permissions || {}
    },
    categories: cfg.categories,
    campaigns: campaigns.slice().sort((a, b) => (b.emergencial ? 1 : 0) - (a.emergencial ? 1 : 0) || (b.createdAt || 0) - (a.createdAt || 0)).map(c => ({
      id: c.id,
      title: c.title,
      category: c.category,
      emergencial: !!c.emergencial,
      status: c.status,
      statusLabel: COLETA_STATUS_LABELS[c.status] || c.status,
      featured: !!c.featured,
      ownerKey: c.ownerKey,
      ownerName: c.ownerName,
      responsibleName: c.responsibleName,
      beneficiaryName: c.beneficiaryName,
      goalAmount: c.goalAmount,
      grossRaised: c.ledger?.grossRaised || 0,
      availableBalance: c.ledger?.availableBalance || 0,
      transferredAmount: c.ledger?.transferredAmount || 0,
      accountabilityStatus: c.accountability?.status || 'nao_iniciada',
      accountabilityLabel: ACCOUNTABILITY_STATUS_LABELS[c.accountability?.status || 'nao_iniciada'],
      accountabilitySummary: c.accountability || null,
      createdAt: c.createdAt,
      deadline: c.deadline
    })),
    contributions: canFinancial ? contribs.slice(-100).reverse() : [],
    payouts: (state.coletaPayouts || []).slice().reverse(),
    refunds: (state.coletaRefunds || []).slice().reverse(),
    reports: (state.coletaReports || []).slice().reverse(),
    paymentConfig: paymentView,
    log: (state.coletaAdminLog || []).slice(-60).reverse()
  };
}
