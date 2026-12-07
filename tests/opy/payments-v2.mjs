import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  getPaymentsDb,
  closePaymentsDb,
  backupAndVerifyPaymentsDb
} from '../../preview/server/payments-db.mjs';
import { crc16Ccitt, buildPixBrCode, generateQrSvg, encryptSensitive, decryptSensitive } from '../../preview/server/payments-pix.mjs';
import {
  createPayment,
  submitPaymentReceipt,
  readPrivateReceipt,
  confirmPayment,
  rejectPayment,
  refundPayment,
  savePaymentSettings,
  saveCommissionRule,
  requestPayout,
  approvePayout,
  completePayout,
  openReconciliation,
  addBankStatementEntry,
  closeReconciliation,
  paymentsAdminView,
  userFinancialHistory,
  paymentsMaracaItems,
  publicReceivingMethodsView
} from '../../preview/server/payments.mjs';
import { marketStoreAction } from '../../preview/server/market-admin.mjs';
import { coletaAction } from '../../preview/server/coleta.mjs';
import { planAction } from '../../preview/server/planos.mjs';
import { eventAction } from '../../preview/server/events.mjs';

const VALID_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64'
);
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG.toString('base64')}`;

function makeAccountsAndState() {
  const admin1 = { id: 'adm-1', name: 'Cacique Financeiro 1', username: 'adm_fin_1', role: 'admin' };
  const admin2 = { id: 'adm-2', name: 'Cacique Financeiro 2', username: 'adm_fin_2', role: 'admin' };
  const buyer = { id: 'usr-buyer', name: 'Kauê Comprador', username: 'kaue_b', role: 'member' };
  const seller = { id: 'usr-seller', name: 'Iara Artesã', username: 'iara_s', role: 'member' };
  const intruder = { id: 'usr-intruder', name: 'Terceiro Curioso', username: 'intruder', role: 'member' };

  const state = {
    accounts: [admin1, admin2, buyer, seller, intruder],
    adminTeam: {
      [admin1.id]: { level: 'superadmin', status: 'ativo' },
      [admin2.id]: { level: 'admin', status: 'ativo' }
    },
    pages: [{ id: 'pg-loja-1', name: 'Ateliê Iara', ownerId: seller.id, status: 'aprovada', store: { active: true, commercialStatus: 'aprovada' }, members: [{ userId: seller.id, role: 'owner' }] }],
    market: [{ id: 'prod-1', pageId: 'pg-loja-1', sellerId: seller.id, authorId: seller.id, title: 'Cesto Tucum', priceCents: 20000, stock: 10, status: 'ativo' }],
    marketCarts: {},
    marketOrders: [],
    coletas: [{
      id: 'col-1',
      title: 'Casa de Sementes',
      ownerKey: `id:${seller.id}`,
      status: 'aprovada',
      goalAmount: 1000,
      deadline: Date.now() + 864e5 * 10,
      ledger: { grossRaised: 0, totalFees: 0, netAvailable: 0, availableBalance: 0, movements: [] }
    }],
    coletaContributions: [],
    events: [{
      id: 'ev-1',
      title: 'Encontro de Saberes',
      ownerId: seller.id,
      status: 'aprovado',
      visibility: 'publico',
      startsAt: Date.now() + 864e5 * 2,
      endsAt: Date.now() + 864e5 * 3,
      isPaid: true,
      priceCents: 5000,
      priceLabel: 'R$ 50,00',
      registrationMode: 'formal',
      capacity: 50,
      registrations: [],
      going: []
    }],
    planRequests: [],
    paymentNotices: []
  };
  return { state, admin1, admin2, buyer, seller, intruder };
}

test('Etnias Pagamentos 2.0: Pix EMVCo + CRC16 + QR SVG + AES-256-GCM', () => {
  const brcode = buildPixBrCode({
    pixKey: '12345678000199',
    receiverName: 'Etnias Tecnologia',
    receiverCity: 'Brasilia',
    amountCents: 20000,
    txid: 'ETN20261205TEST01'
  });
  assert.ok(brcode.startsWith('000201'));
  assert.ok(brcode.includes('br.gov.bcb.pix'));
  assert.ok(brcode.includes('5406200.00'));
  const body = brcode.slice(0, -4);
  assert.equal(brcode.slice(-4), crc16Ccitt(body), 'CRC16-CCITT do BR Code Pix deve ser válido');

  const svg = generateQrSvg(brcode);
  assert.ok(svg.startsWith('<svg') && svg.includes('<path d="M'));

  const cipher = encryptSensitive('chave-pix-secreta@etnias.site', 'test-secret');
  assert.ok(cipher.startsWith('enc:v1:'));
  assert.notEqual(cipher, 'chave-pix-secreta@etnias.site');
  assert.equal(decryptSensitive(cipher, 'test-secret'), 'chave-pix-secreta@etnias.site');
});

test('Etnias Pagamentos 2.0: Fluxo completo, partidas dobradas, 4-olhos, conciliação, imutabilidade, segurança e backup/restore', () => {
  const tmpDir = mkdtempSync(join(tmpdir(), 'etnias-pay-test-'));
  process.env.OPY_PAYMENTS_DATA_DIR = tmpDir;
  const { state, admin1, admin2, buyer, seller, intruder } = makeAccountsAndState();

  try {
    // 1. Configurar Pix central (armazenado cifrado em payment_settings)
    savePaymentSettings({
      baseDir: tmpDir,
      state,
      actor: admin1,
      body: {
        pixKey: 'financeiro@etnias.site',
        pixKeyType: 'email',
        receiverName: 'Etnias Tecnologia',
        receiverCity: 'Brasilia',
        expirationHours: 48
      }
    });
    const { db } = getPaymentsDb(tmpDir);
    const rawKeyRow = db.prepare("SELECT setting_value FROM payment_settings WHERE setting_name = 'pix_key'").get();
    assert.ok(rawKeyRow.setting_value.startsWith('enc:v1:'), 'Chave Pix deve estar criptografada no banco');

    // 2. Criar cobrança R$ 200,00 Mercado (10% comissão) + proteção de duplicidade
    const c1 = createPayment({
      baseDir: tmpDir,
      state,
      userId: buyer.id,
      beneficiaryId: seller.id,
      module: 'mercado',
      referenceId: 'ord-test-1',
      amountCents: 20000,
      description: 'Compra Cesto Tucum',
      idempotencyKey: 'idem-ord-1'
    });
    assert.equal(c1.duplicate, false);
    assert.equal(c1.payment.status, 'pending');
    assert.equal(c1.payment.grossAmount, 20000);
    assert.equal(c1.payment.commissionAmount, 2000);
    assert.equal(c1.payment.netAmount, 18000);
    assert.ok(c1.payment.pix.payload.includes('financeiro@etnias.site'));
    assert.ok(c1.payment.pix.qrDataUrl.startsWith('data:image/svg+xml;base64,'));

    // Duplicidade bloqueada (idempotencyKey)
    const cDup = createPayment({
      baseDir: tmpDir,
      state,
      userId: buyer.id,
      beneficiaryId: seller.id,
      module: 'mercado',
      referenceId: 'ord-test-1',
      amountCents: 20000,
      description: 'Compra Cesto Tucum',
      idempotencyKey: 'idem-ord-1'
    });
    assert.equal(cDup.duplicate, true);
    assert.equal(cDup.payment.id, c1.payment.id);

    // 3. Comprovante privado: envio NÃO confirma pagamento + validação de assinatura + controle de acesso
    assert.throws(() => submitPaymentReceipt({
      baseDir: tmpDir,
      state,
      paymentId: c1.payment.id,
      userId: buyer.id,
      fileName: 'falso.png',
      dataUrl: 'data:image/png;base64,' + Buffer.from('not-a-png-file').toString('base64')
    }), /assinatura inválida|corrompido/i);

    const rcpt = submitPaymentReceipt({
      baseDir: tmpDir,
      state,
      paymentId: c1.payment.id,
      userId: buyer.id,
      fileName: 'comprovante-pix.png',
      dataUrl: VALID_PNG_DATA_URL
    });
    assert.equal(rcpt.payment.status, 'proof_submitted', 'Enviar comprovante NUNCA pode confirmar o pagamento!');
    // Terceiro não autorizado não lê o comprovante privado
    assert.throws(() => readPrivateReceipt({ baseDir: tmpDir, receiptId: rcpt.receiptId, viewerId: intruder.id, isAdmin: false }), /acesso restrito/i);
    // Titular e admin conseguem ler
    assert.equal(readPrivateReceipt({ baseDir: tmpDir, receiptId: rcpt.receiptId, viewerId: buyer.id, isAdmin: false }).mimeType, 'image/png');
    assert.equal(readPrivateReceipt({ baseDir: tmpDir, receiptId: rcpt.receiptId, viewerId: admin1.id, isAdmin: true }).mimeType, 'image/png');

    // 4. Usuário comum não pode confirmar pagamento; admin confirma atomicamente com partidas dobradas
    assert.throws(() => confirmPayment({ baseDir: tmpDir, state, actor: buyer, paymentId: c1.payment.id, bankReference: 'E2E-FAIL' }), /permissão/i);

    const conf = confirmPayment({
      baseDir: tmpDir,
      state,
      actor: admin1,
      paymentId: c1.payment.id,
      bankReference: 'E12345678202612050001',
      justification: 'Crédito conferido no extrato bancário'
    });
    assert.equal(conf.payment.status, 'confirmed');
    assert.equal(conf.journal.totalAmount, 20000);

    // Bloqueia dupla confirmação (§5.1, §7)
    assert.throws(() => confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: c1.payment.id, bankReference: 'E2E-DUP' }), /duas vezes|já foi confirmada/i);

    // Imutabilidade SQLite: bloqueia DELETE em payments, ledger e audit_logs e alteração de valor confirmado
    assert.throws(() => db.prepare('DELETE FROM payments WHERE id = ?').run(c1.payment.id), /não podem ser excluídas/i);
    assert.throws(() => db.prepare('UPDATE payments SET amount = 99999 WHERE id = ?').run(c1.payment.id), /imutáveis/i);
    assert.throws(() => db.prepare('DELETE FROM financial_ledger').run(), /não podem ser excluídos/i);
    assert.throws(() => db.prepare('DELETE FROM financial_audit_logs').run(), /imutáveis/i);

    // 5. Alterar comissão para 15% registra histórico e NÃO altera venda já confirmada (§9)
    saveCommissionRule({ baseDir: tmpDir, state, actor: admin1, module: 'mercado', ratePercent: 15, justification: 'Nova política comercial Q1' });
    const checkPast = db.prepare('SELECT commission_amount, net_amount FROM payments WHERE id = ?').get(c1.payment.id);
    assert.equal(checkPast.commission_amount, 2000);
    assert.equal(checkPast.net_amount, 18000);

    // 6. Repasse manual com regra 4-olhos (§10)
    // Não permite repasse acima do saldo disponível (R$ 180,00)
    assert.throws(() => requestPayout({
      baseDir: tmpDir, state, actor: admin1, beneficiaryId: seller.id, module: 'mercado', amountCents: 18500, bankDetails: 'pix-iara@etnias.site'
    }), /excede o saldo disponível/i);

    const pReq = requestPayout({
      baseDir: tmpDir, state, actor: admin1, beneficiaryId: seller.id, beneficiaryName: seller.name, module: 'mercado', amountCents: 18000, bankDetails: 'pix-iara@etnias.site', justification: 'Repasse venda Cesto Tucum'
    });
    assert.equal(pReq.payout.status, 'requested');

    // Separação de permissões: quem solicitou (admin1) NÃO pode aprovar sozinho!
    assert.throws(() => approvePayout({ baseDir: tmpDir, state, actor: admin1, payoutId: pReq.payout.id }), /4-olhos|não pode aprová-lo/i);

    // Segundo administrador (admin2) aprova e conclui transferência manual
    const pApp = approvePayout({ baseDir: tmpDir, state, actor: admin2, payoutId: pReq.payout.id, justification: 'Dados conferidos' });
    assert.equal(pApp.payout.status, 'approved');
    const pPaid = completePayout({ baseDir: tmpDir, state, actor: admin2, payoutId: pReq.payout.id, transferReceipt: 'TED-20261205-999' });
    assert.equal(pPaid.payout.status, 'paid');

    // 7. Conciliação bancária (§8): tarifa bancária + fechamento com justificativa obrigatória em divergência
    const recOpen = openReconciliation({ baseDir: tmpDir, state, actor: admin1, periodLabel: '2026-12', openingBalanceCents: 0 });
    addBankStatementEntry({ baseDir: tmpDir, state, actor: admin1, reconciliationId: recOpen.reconciliation.id, entryKind: 'bank_fee', amountCents: 500, bankRef: 'TAR-01', description: 'Tarifa DOC/TED' });
    assert.throws(() => closeReconciliation({ baseDir: tmpDir, state, actor: admin1, reconciliationId: recOpen.reconciliation.id, closingBankBalanceCents: 1000, justification: '' }), /justificativa obrigatória/i);
    const recClosed = closeReconciliation({ baseDir: tmpDir, state, actor: admin1, reconciliationId: recOpen.reconciliation.id, closingBankBalanceCents: 1500, justification: 'Fechado sem divergência' });
    assert.equal(recClosed.reconciliation.divergence_amount, 0);

    // 8. Devolução/estorno com partidas dobradas (§7)
    const cRef = createPayment({ baseDir: tmpDir, state, userId: buyer.id, module: 'servicos', referenceId: 'svc-1', amountCents: 4990, description: 'Serviço Teste' });
    confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: cRef.payment.id, bankReference: 'E2E-SVC-1' });
    const refunded = refundPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: cRef.payment.id, justification: 'Desistência em 7 dias', bankReference: 'DEV-01' });
    assert.equal(refunded.payment.status, 'refunded');

    // 9. Integração real com todos os 4 módulos OPY (Mercado, Coleta, Serviços, Eventos)
    // 9a. Mercado
    const mkRes = marketStoreAction(state, buyer, {
      action: 'market_order_create',
      directItem: { productId: 'prod-1', qty: 1 },
      paymentMethod: 'pix',
      buyerInfo: { fullName: 'Kauê Comprador', cpf: '12345678901', cep: '01001000', street: 'Rua Teste', number: '10', neighborhood: 'Centro', city: 'São Paulo', uf: 'SP', phone: '11999999999', email: 'kaue@etnias.site' }
    });
    assert.equal(mkRes.orders[0].status, 'aguardando_pagamento', 'Pedido Mercado não pode nascer pago!');
    assert.ok(mkRes.payments[0]?.id);
    confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: mkRes.payments[0].id, bankReference: 'E2E-MK-1' });
    assert.equal(state.marketOrders.find(o => o.id === mkRes.orders[0].id).status, 'pago');

    // 9b. Coleta (PIX CNPJ + Conta Bancária / TED)
    savePaymentSettings({
      baseDir: tmpDir,
      state,
      actor: admin1,
      body: {
        pixKey: '62.583.352/0001-74',
        pixKeyType: 'cnpj',
        receiverName: 'Etnias Tecnologia',
        receiverCity: 'Brasilia',
        receiverDocument: '62.583.352/0001-74',
        bankCode: '0260',
        bankName: 'Nu Pagamentos S.A. - Instituição de Pagamento',
        bankAgency: '0001',
        bankAccount: '800869156-0',
        bankAccountType: 'Conta de Pagamento / Corrente',
        bankHolderName: 'Etnias Tecnologia',
        intlPaypalUsdUrl: 'https://www.paypal.com/ncp/payment/RARJ5H8WYCB9W',
        intlPaypalEurUrl: 'https://www.paypal.com/ncp/payment/XY5XWR8ZS986J',
        intlPaypalBrlUrl: 'https://www.paypal.com/ncp/payment/72GZJ89MPCJT6',
        methodsEnabled: { pix: true, transfer_manual: true, international: true }
      }
    });
    assert.throws(() => savePaymentSettings({ baseDir: tmpDir, state, actor: admin1, body: { intlPaypalUsdUrl: 'javascript:alert(1)' } }), /URL inválida/i);
    const recv = publicReceivingMethodsView({ baseDir: tmpDir });
    assert.equal(recv.pix.configured, true);
    assert.equal(recv.pix.pixKey, '62583352000174', 'Chave Pix CNPJ deve ser normalizada para 14 dígitos puros no EMVCo');
    assert.equal(recv.pix.pixKeyDisplay, '62.583.352/0001-74');
    assert.ok(recv.pix.payload.includes('62583352000174'));
    assert.ok(recv.pix.qrDataUrl.startsWith('data:image/svg+xml'));
    assert.equal(recv.bankTransfer.configured, true);
    assert.equal(recv.bankTransfer.bankCode, '0260');
    assert.equal(recv.bankTransfer.agency, '0001');
    assert.equal(recv.bankTransfer.account, '800869156-0');
    assert.equal(recv.international.configured, true);
    assert.equal(recv.international.paypalUsdUrl, 'https://www.paypal.com/ncp/payment/RARJ5H8WYCB9W');
    assert.equal(recv.international.paypalEurUrl, 'https://www.paypal.com/ncp/payment/XY5XWR8ZS986J');
    assert.equal(recv.international.paypalBrlUrl, 'https://www.paypal.com/ncp/payment/72GZJ89MPCJT6');

    const colRes = coletaAction(state, buyer, { action: 'coleta_contribute', campaignId: 'col-1', amount: 100, method: 'transfer_manual' });
    assert.equal(colRes.status, 'pendente');
    assert.equal(colRes.payment.paymentMethod, 'transfer_manual');
    assert.equal(colRes.payment.bankTransfer.bankCode, '0260');
    assert.equal(colRes.payment.bankTransfer.account, '800869156-0');
    assert.equal(colRes.payment.pix.pixKey, '62583352000174');
    // Módulo Coleta NÃO pode confirmar pagamento por conta própria (§17.3)
    assert.throws(() => coletaAction(state, buyer, { action: 'coleta_confirm_payment', contributionId: colRes.contributionId }), /exclusiva do núcleo Etnias Pagamentos/i);
    confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: colRes.payment.id, bankReference: 'E2E-COL-1' });
    assert.equal(state.coletaContributions.find(x => x.id === colRes.contributionId).status, 'confirmado');
    assert.equal(state.coletas[0].ledger.grossRaised, 100);

    // 9c. Serviços (Planos)
    const planRes = planAction(state, buyer, { action: 'plan_request', planId: 'star' }, { OPY_PLANS_OPEN: '1' });
    assert.ok(planRes.payment?.id);
    assert.equal(state.planRequests[0].status, 'aguardando_pagamento');
    confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: planRes.payment.id, bankReference: 'E2E-PLAN-1' });
    assert.equal(state.planRequests[0].status, 'ativo');
    assert.equal(buyer.plan?.id, 'star');

    // 9d. Eventos pagos
    const evRes = eventAction(state, buyer, { action: 'event_register', eventId: 'ev-1', name: buyer.name });
    assert.equal(evRes.registration.status, 'pending_payment');
    assert.ok(evRes.payment?.id);
    // Check-in bloqueado enquanto pagamento pendente (§7)
    assert.throws(() => eventAction(state, seller, { action: 'event_checkin', eventId: 'ev-1', code: evRes.registration.shortCode }), /aguarda confirmação de pagamento/i);
    confirmPayment({ baseDir: tmpDir, state, actor: admin1, paymentId: evRes.payment.id, bankReference: 'E2E-EV-1' });
    assert.equal(state.events[0].registrations[0].status, 'confirmed');
    const chk = eventAction(state, seller, { action: 'event_checkin', eventId: 'ev-1', code: evRes.registration.shortCode });
    assert.ok(chk.checkin?.checkedInAt > 0);

    // 10. Balancete final equilibrado + Histórico do usuário + Maracá + Backup/Restauração
    const adminDash = paymentsAdminView({ baseDir: tmpDir, state, actor: admin1 });
    assert.equal(adminDash.trialBalance.balanced, true, 'Livro financeiro deve fechar Débito === Crédito');
    assert.ok(adminDash.trialBalance.totalDebits > 0);
    assert.ok(adminDash.auditLogs.length >= 10);

    const hist = userFinancialHistory({ baseDir: tmpDir, userId: buyer.id });
    assert.ok(hist.payments.length >= 5);
    assert.ok(paymentsMaracaItems(state, buyer).length >= 5);

    const bkp = backupAndVerifyPaymentsDb(tmpDir);
    assert.equal(bkp.ok, true, 'Backup SQLite VACUUM INTO deve passar PRAGMA integrity_check');
    assert.ok(bkp.counts.payments >= 5);
    assert.ok(bkp.counts.ledger >= 10);
    assert.ok(bkp.counts.auditLogs >= 10);
  } finally {
    delete process.env.OPY_PAYMENTS_DATA_DIR;
    closePaymentsDb(tmpDir);
    rmSync(tmpDir, { recursive: true, force: true });
  }
});
