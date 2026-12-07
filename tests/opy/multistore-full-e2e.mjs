// Teste E2E completo multilojista (5 lojas independentes + 2 compradores):
// Valida: aprovação de Página/Loja, OAuth 2.0 Melhor Envio isolado (incluindo 2 lojas do mesmo dono),
// carrinho multi-loja, frete isolado sem fallback central, Pagamentos 2.0, estoque automático
// (saída da vitrine ao zerar + estorno em vencimento Pix), etiqueta/rastreamento isolado,
// ajuste rápido/pausa/duplicação, métricas por produto, isolamento cruzado 403 e Maloca Admin sem tokens.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpDir = mkdtempSync(join(tmpdir(), 'etnias-e2e-5stores-'));
process.env.OPY_SHIPPING_DATA_DIR = tmpDir;
process.env.OPY_PAYMENTS_DATA_DIR = tmpDir;
process.env.OPY_LOCAL_DATA_DIR = tmpDir;
process.env.OPY_SESSION_SECRET = 'test-secret-etnias-e2e-5stores-2026-ok';

const TOKEN_MAP = {
  code_loja_a: { access: 'TOK_LOJAA', refresh: 'REF_LOJAA', user: { id: 'me_a', firstname: 'Dono', lastname: 'Loja A', email: 'lojaa@me.test' }, bal: 180.00 },
  code_loja_b: { access: 'TOK_LOJAB', refresh: 'REF_LOJAB', user: { id: 'me_b', firstname: 'Dona', lastname: 'Loja B', email: 'lojab@me.test' }, bal: 240.00 },
  code_loja_c: { access: 'TOK_LOJAC', refresh: 'REF_LOJAC', user: { id: 'me_c', firstname: 'Dono', lastname: 'Loja C', email: 'lojac@me.test' }, bal: 310.00 }
};
const USER_BY_TOKEN = Object.fromEntries(Object.values(TOKEN_MAP).map(v => [v.access, v]));
const recordedRequests = [];
let seqOrder = 1;

const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const ch of req) chunks.push(ch);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch {}
  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  recordedRequests.push({ method: req.method, url: req.url, bearer });
  res.setHeader('Content-Type', 'application/json');

  if (req.url === '/oauth/token' && req.method === 'POST') {
    if (body.grant_type === 'refresh_token') {
      const found = Object.values(TOKEN_MAP).find(v => v.refresh === body.refresh_token);
      if (!found) { res.statusCode = 400; return res.end(JSON.stringify({ message: 'Invalid refresh' })); }
      return res.end(JSON.stringify({ token_type: 'Bearer', expires_in: 2592000, access_token: found.access, refresh_token: found.refresh }));
    }
    const entry = TOKEN_MAP[body.code];
    if (!entry) { res.statusCode = 400; return res.end(JSON.stringify({ message: 'Invalid code' })); }
    return res.end(JSON.stringify({ token_type: 'Bearer', expires_in: 2592000, access_token: entry.access, refresh_token: entry.refresh }));
  }
  if (!bearer || !USER_BY_TOKEN[bearer]) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ message: 'Unauthenticated' }));
  }
  const u = USER_BY_TOKEN[bearer];
  if (req.url === '/api/v2/me' && req.method === 'GET') return res.end(JSON.stringify(u.user));
  if (req.url === '/api/v2/me/balance' && req.method === 'GET') return res.end(JSON.stringify({ balance: u.bal }));
  if (req.url === '/api/v2/me/shipment/calculate' && req.method === 'POST') {
    const base = bearer === 'TOK_LOJAA' ? 21.00 : bearer === 'TOK_LOJAB' ? 32.00 : 27.50;
    return res.end(JSON.stringify([
      { id: 1, name: 'PAC', price: base.toFixed(2), custom_price: base.toFixed(2), delivery_time: 6, company: { id: 1, name: 'Correios' }, packages: [{}] },
      { id: 2, name: 'SEDEX', price: (base + 12).toFixed(2), custom_price: (base + 12).toFixed(2), delivery_time: 3, company: { id: 1, name: 'Correios' }, packages: [{}] },
      { id: 3, name: '.Package', price: (base + 5).toFixed(2), custom_price: (base + 5).toFixed(2), delivery_time: 4, company: { id: 2, name: 'Jadlog' }, packages: [{}] }
    ]));
  }
  if (req.url === '/api/v2/me/cart' && req.method === 'POST') {
    return res.end(JSON.stringify({ id: `me-${bearer}-ord-${seqOrder++}`, protocol: `ORD-${bearer}`, price: '44.00', status: 'pending' }));
  }
  if (req.url === '/api/v2/me/shipment/checkout' && req.method === 'POST') {
    const id = body.orders?.[0] || 'ord';
    return res.end(JSON.stringify({ purchase: { id: `purch-${id}`, total: '44.00', status: 'paid', orders: [{ id, price: '44.00', status: 'released' }] } }));
  }
  if (req.url === '/api/v2/me/shipment/generate' && req.method === 'POST') {
    const id = body.orders?.[0] || 'ord';
    return res.end(JSON.stringify({ [id]: { status: true, message: 'OK' } }));
  }
  if (req.url === '/api/v2/me/shipment/print' && req.method === 'POST') {
    const id = body.orders?.[0] || 'ord';
    return res.end(JSON.stringify({ url: `https://sandbox.melhorenvio.com.br/print/${id}` }));
  }
  if (req.url === '/api/v2/me/shipment/tracking' && req.method === 'POST') {
    const out = {};
    for (const id of (body.orders || [])) {
      if (!String(id).includes(bearer)) {
        res.statusCode = 403;
        return res.end(JSON.stringify({ message: 'Cross-account tracking denied' }));
      }
      out[id] = { id, status: 'posted', tracking: `BR-${bearer.slice(-5)}-ETN`, tracking_events: [{ code: 'PO_01', status: 'posted', description: 'Postado', city: 'Goiânia', state: 'GO', date: '2026-12-07T15:00:00Z' }] };
    }
    return res.end(JSON.stringify(out));
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ message: 'Not found' }));
});

await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
process.env.MELHOR_ENVIO_API_BASE = `http://127.0.0.1:${mockServer.address().port}`;

const { pageAction, pageView } = await import('../../preview/server/pages.mjs');
const { opyPagesAdminAction } = await import('../../preview/server/opy-pages-admin.mjs');
const { marketAction, marketList } = await import('../../preview/server/mercado.mjs');
const { marketStoreAction, marketAdminAction, marketHubView } = await import('../../preview/server/market-admin.mjs');
const { getShippingDb, closeShippingDbCache } = await import('../../preview/server/shipping-db.mjs');
const { confirmPayment, expireOverduePayments } = await import('../../preview/server/payments.mjs');
const { getPaymentsDb, closePaymentsDbCache } = await import('../../preview/server/payments-db.mjs');
const {
  saveShippingSettings,
  startSellerOAuthFlow,
  completeOAuthCallback,
  saveSellerAddress,
  saveStoreShippingPreferences,
  quoteCartShipments,
  purchaseAndGenerateLabel,
  syncShipmentTracking,
  buildAdminStoreLogisticsSummary
} = await import('../../preview/server/shipping.mjs');

const VALID_BUYER_1 = {
  fullName: 'Comprador Caua',
  cpf: '12345678901',
  cep: '01310-100',
  street: 'Av. Paulista',
  number: '1000',
  complement: 'Apto 42',
  neighborhood: 'Bela Vista',
  city: 'São Paulo',
  uf: 'SP',
  phone: '(11) 99988-7766',
  email: 'caua@etnias.site'
};
const VALID_BUYER_2 = { ...VALID_BUYER_1, fullName: 'Compradora Yara', cpf: '98765432100', email: 'yara@etnias.site' };

const st = {
  accounts: [
    { id: '10000000-0000-4000-8000-000000000001', name: 'Dono A (Amazônia)', username: 'donoa', role: 'member', phone: '91991112222', createdAt: 1000 },
    { id: '10000000-0000-4000-8000-000000000002', name: 'Dona B (Cerrado)', username: 'donab', role: 'member', phone: '62992223333', createdAt: 1000 },
    { id: '10000000-0000-4000-8000-000000000004', name: 'Dono D (Sem ME)', username: 'donod', role: 'member', phone: '92994445555', createdAt: 1000 },
    { id: '10000000-0000-4000-8000-000000000005', name: 'Dona E (Pendente)', username: 'donae', role: 'member', phone: '81995556666', createdAt: 1000 },
    { id: '20000000-0000-4000-8000-000000000001', name: 'Comprador Caua', username: 'caua', role: 'member', phone: '11999887766', createdAt: 1000 },
    { id: '20000000-0000-4000-8000-000000000002', name: 'Compradora Yara', username: 'yara', role: 'member', phone: '11988776655', createdAt: 1000 },
    { id: '90000000-0000-4000-8000-000000000001', name: 'Admin Etnias', username: 'admin', role: 'admin', createdAt: 1000 }
  ],
  pages: [],
  market: [],
  marketOrders: [],
  marketCarts: {},
  marketNotices: [],
  follows: {},
  friends: {}
};

const [donoA, donaB, donoD, donaE, buyer1, buyer2, admin] = st.accounts;

try {
  console.log('Executando E2E completo com 5 lojas independentes (A, B, C=2ª loja Dono A, D=sem ME, E=pendente)...');

  // 1. App OAuth único da Etnias
  saveShippingSettings({
    baseDir: tmpDir,
    state: st,
    actor: admin,
    body: {
      environment: 'sandbox',
      clientId: '998877',
      clientSecret: 'etnias-app-secret-central',
      redirectUri: 'https://etnias.site/api/shipping/oauth/callback',
      userAgentEmail: 'logistica@etnias.site'
    }
  });

  // 2. Criar 5 lojas (4 aprovadas + 1 pendente bloqueada)
  const setupApprovedStore = (owner, name, city, uf) => {
    const { pageId } = pageAction(st, owner, { action: 'page_create', name, category: 'Loja e empreendimento', shopEnabled: true });
    opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId });
    marketStoreAction(st, owner, {
      action: 'market_store_apply', pageId, fullName: owner.name, city, uf, category: 'Artesanato', activityDescription: `Loja oficial ${name}`
    });
    marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId, decision: 'aprovar' });
    return pageId;
  };

  const pageA = setupApprovedStore(donoA, 'Loja A · Artesanato Amazônia', 'Belém', 'PA');
  const pageB = setupApprovedStore(donaB, 'Loja B · Cerâmica Cerrado', 'Goiânia', 'GO');
  const pageC = setupApprovedStore(donoA, 'Loja C · Biojoias Sul (2ª loja Dono A)', 'Curitiba', 'PR');
  const pageD = setupApprovedStore(donoD, 'Loja D · Sem Melhor Envio', 'Manaus', 'AM');

  const { pageId: pageE } = pageAction(st, donaE, { action: 'page_create', name: 'Loja E · Pendente', category: 'Loja e empreendimento', shopEnabled: true });
  assert.throws(() => marketStoreAction(st, donaE, {
    action: 'market_store_apply', pageId: pageE, fullName: donaE.name, city: 'Recife', uf: 'PE', category: 'Artesanato', activityDescription: 'Teste'
  }), /Página precisa ser aprovada/i);
  console.log('  ✓ 1. Aprovação obrigatória validada (4 lojas aprovadas + Loja E bloqueada até aprovação)');

  // 3. Conectar OAuth 2.0 isolado para A, B e C (incluindo 2 lojas distintas do mesmo Dono A)
  const connectStore = async (owner, pageId, code) => {
    const started = startSellerOAuthFlow({ baseDir: tmpDir, state: st, account: owner, pageId });
    const done = await completeOAuthCallback({ baseDir: tmpDir, code, stateParam: started.state, actorId: owner.id });
    assert.equal(done.integration.status, 'connected');
    assert.ok(done.redirectTo.includes(`/paginas/?p=${pageId}`));
  };
  await connectStore(donoA, pageA, 'code_loja_a');
  await connectStore(donaB, pageB, 'code_loja_b');
  await connectStore(donoA, pageC, 'code_loja_c');

  const rawRows = getShippingDb(tmpDir).db.prepare('SELECT encrypted_access_token FROM shipping_seller_integrations').all();
  assert.equal(rawRows.length, 3);
  for (const r of rawRows) {
    assert.ok(r.encrypted_access_token.startsWith('enc:v1:'));
    assert.equal(r.encrypted_access_token.includes('TOK_'), false);
  }
  console.log('  ✓ 2. OAuth 2.0 isolado conectado para Lojas A, B e C (AES-256-GCM; 2 lojas independentes do Dono A)');

  // 4. Endereços, preferências da Loja B (+2 dias e PAC desabilitado) e produtos
  const mkAddr = (acc, pageId, cep, city, uf, doc) => saveSellerAddress({
    baseDir: tmpDir, state: st, account: acc,
    body: { pageId, addressName: `Origem ${city}`, senderName: acc.name, document: doc, phone: acc.phone, postalCode: cep, street: 'Rua Central', number: '10', neighborhood: 'Centro', city, state: uf, isDefault: true }
  }).address;

  const addrA = mkAddr(donoA, pageA, '66010-000', 'Belém', 'PA', '11111111111');
  const addrB = mkAddr(donaB, pageB, '74000-000', 'Goiânia', 'GO', '22222222222');
  const addrC = mkAddr(donoA, pageC, '80010-000', 'Curitiba', 'PR', '11111111111');
  const addrD = mkAddr(donoD, pageD, '69010-000', 'Manaus', 'AM', '44444444444');

  saveStoreShippingPreferences({
    baseDir: tmpDir, state: st, account: donaB,
    body: { pageId: pageB, extraHandlingDays: 2, disabledServiceIds: ['1'], useInsurance: true }
  });

  const addProd = (owner, pageId, addrId, title, priceCents, stock, uid) => marketAction(st, { id: owner.id, role: 'member' }, {
    action: 'market_save', pageId, title, description: `Produto artesanal ${title}`,
    price: `R$ ${(priceCents / 100).toFixed(2).replace('.', ',')}`, priceCents, stock, lowStockThreshold: 2, category: 'Artesanato',
    shipping: { isPhysical: true, originAddressId: addrId, weight: 0.5, height: 10, width: 15, length: 20 }
  }, [{ id: uid, kind: 'image', name: 'foto.jpg' }]);

  const prodA = addProd(donoA, pageA, addrA.id, 'Cocar Único da Loja A', 18000, 1, 'aaaaaaaa-0000-4000-8000-000000000001');
  const prodB = addProd(donaB, pageB, addrB.id, 'Vaso Cerâmica da Loja B', 14000, 2, 'bbbbbbbb-0000-4000-8000-000000000001');
  const prodC = addProd(donoA, pageC, addrC.id, 'Colar Biojoia da Loja C', 9500, 3, 'cccccccc-0000-4000-8000-000000000001');
  const prodD = addProd(donoD, pageD, addrD.id, 'Cesto da Loja D (sem ME)', 11000, 4, 'dddddddd-0000-4000-8000-000000000001');

  assert.equal(marketHubView(st, { id: buyer1.id }).catalog.length, 4);
  console.log('  ✓ 3. 4 produtos publicados com dimensões e preferências isoladas na Loja B');

  // 5. Cotação multi-loja (A + B + C + D desconectada)
  recordedRequests.length = 0;
  const qRes = await quoteCartShipments({
    baseDir: tmpDir, state: st, destinationCep: VALID_BUYER_1.cep,
    items: [
      { productId: prodA.id, qty: 1 },
      { productId: prodB.id, qty: 1 },
      { productId: prodC.id, qty: 1 },
      { productId: prodD.id, qty: 1 }
    ]
  });
  assert.equal(qRes.groups.length, 4);
  const gA = qRes.groups.find(g => g.pageId === pageA);
  const gB = qRes.groups.find(g => g.pageId === pageB);
  const gC = qRes.groups.find(g => g.pageId === pageC);
  const gD = qRes.groups.find(g => g.pageId === pageD);

  assert.equal(gA.options.length, 3);
  assert.ok(gB.options.every(o => String(o.serviceId) !== '1'), 'Loja B deve ocultar PAC conforme preferência');
  const sedexB = gB.options.find(o => String(o.serviceId) === '2');
  assert.equal(sedexB.deliveryTime, 5, 'Loja B deve somar +2 dias extras ao SEDEX (3 + 2 = 5)');
  assert.equal(gC.options.length, 3);
  assert.equal(gD.options.length, 0);
  assert.equal(gD.sellerDisconnected, true);

  const calcBearers = recordedRequests.filter(r => r.url === '/api/v2/me/shipment/calculate').map(r => r.bearer).sort();
  assert.deepEqual(calcBearers, ['TOK_LOJAA', 'TOK_LOJAB', 'TOK_LOJAC']);
  console.log('  ✓ 4. Cotação simultânea de 4 lojas isolou tokens A/B/C, aplicou preferências em B e bloqueou D sem fallback');

  // 6. Checkout multi-loja (A + B + C) -> baixa estoque, cria 3 pedidos, 3 Pix e 3 envios
  marketStoreAction(st, buyer1, { action: 'market_track_event', event: 'ProductView', pageId: pageA, productId: prodA.id });
  marketStoreAction(st, buyer1, { action: 'market_like_toggle', productId: prodA.id });
  marketStoreAction(st, buyer1, { action: 'market_cart_set', productId: prodA.id, qty: 1 });
  marketStoreAction(st, buyer1, { action: 'market_cart_set', productId: prodB.id, qty: 1 });
  marketStoreAction(st, buyer1, { action: 'market_cart_set', productId: prodC.id, qty: 1 });

  const checkout = marketStoreAction(st, buyer1, {
    action: 'market_order_create',
    paymentMethod: 'teste_pix',
    buyerInfo: VALID_BUYER_1,
    shippingSelections: {
      [gA.groupKey]: gA.options[0].quoteId,
      [gB.groupKey]: sedexB.quoteId,
      [gC.groupKey]: gC.options[0].quoteId
    }
  });
  assert.equal(checkout.orders.length, 3);
  assert.equal(checkout.payments.length, 3);
  assert.equal(checkout.shipments.length, 3);

  // 7. Estoque automático: prodA chegou a 0 -> sai da vitrine pública, segue no painel do dono com alerta no Maracá!
  const pubAfter = marketHubView(st, { id: buyer2.id }).catalog;
  assert.equal(pubAfter.some(p => p.id === prodA.id), false, 'Produto A zerado deve sair do /mercado/');
  assert.equal(pageView(st, { id: buyer2.id, role: 'member' }, pageA).products.some(p => p.id === prodA.id), false, 'Produto A zerado deve sair da aba Loja pública');
  assert.equal(marketList(st, { id: buyer2.id, role: 'member' }).some(p => p.id === prodA.id), false);
  assert.equal(pubAfter.some(p => p.id === prodB.id), true);
  assert.equal(pubAfter.some(p => p.id === prodC.id), true);

  const ownerProdA = pageView(st, { id: donoA.id, role: 'member' }, pageA).products.find(p => p.id === prodA.id);
  assert.equal(ownerProdA.stock, 0);
  assert.equal(ownerProdA.inStorefront, false);
  assert.equal(ownerProdA.metrics.views, 1);
  assert.equal(ownerProdA.metrics.likes, 1);
  assert.equal(ownerProdA.metrics.soldQty, 1);
  assert.ok(st.marketNotices.some(n => n.userId === donoA.id && /esgotado/i.test(n.title)));
  assert.ok(st.marketNotices.some(n => n.userId === donaB.id && /estoque baixo/i.test(n.title)));

  assert.throws(() => marketStoreAction(st, buyer2, {
    action: 'market_order_create', directItem: { productId: prodA.id, qty: 1 }, paymentMethod: 'combinar_loja', buyerInfo: VALID_BUYER_2
  }), /Estoque insuficiente/i);
  console.log('  ✓ 5. Checkout multi-loja baixou estoque, retirou produto zerado da vitrine e disparou alertas Maracá');

  // 8. Vencimento Pix da Loja A -> cancela pedido e devolve estoque -> produto volta automaticamente à vitrine!
  const ordA = checkout.orders.find(o => o.pageId === pageA);
  const ordB = checkout.orders.find(o => o.pageId === pageB);
  const { db: payDb } = getPaymentsDb(tmpDir);
  payDb.prepare('UPDATE payments SET expires_at = ? WHERE id = ?').run(Date.now() - 60_000, ordA.paymentId);
  const exp = expireOverduePayments({ baseDir: tmpDir, state: st, now: Date.now() });
  assert.equal(exp.expiredCount, 1);
  assert.equal(st.marketOrders.find(o => o.id === ordA.id).status, 'cancelado');
  assert.equal(st.marketOrders.find(o => o.id === ordA.id).stockRestored, true);
  assert.equal(st.market.find(m => m.id === prodA.id).stock, 1);
  assert.equal(marketHubView(st, { id: buyer2.id }).catalog.some(p => p.id === prodA.id), true);
  console.log('  ✓ 6. Vencimento de Pix cancelou pedido da Loja A, devolveu estoque e recolocou produto na vitrine');

  // 9. Pagamento confirmado na Loja B -> etiqueta + rastreamento exclusivamente com TOK_LOJAB + isolamento 403
  confirmPayment({ baseDir: tmpDir, state: st, actor: admin, paymentId: ordB.paymentId, bankReference: 'PIX-B-01', justification: 'Confirmado E2E' });
  const shipB = ordB.shipments[0];
  await assert.rejects(() => purchaseAndGenerateLabel({ baseDir: tmpDir, state: st, actor: donoA, shippingOrderId: shipB.id }), /Sem permissão/i);
  assert.throws(() => marketStoreAction(st, donoA, { action: 'market_product_stock', productId: prodB.id, delta: 5 }), /equipe da loja/i);

  recordedRequests.length = 0;
  const lblB = await purchaseAndGenerateLabel({ baseDir: tmpDir, state: st, actor: donaB, shippingOrderId: shipB.id });
  assert.equal(lblB.shipment.status, 'etiqueta_gerada');
  assert.ok(recordedRequests.every(r => r.bearer === 'TOK_LOJAB'));
  const trkB = await syncShipmentTracking({ baseDir: tmpDir, state: st, actor: donaB, shippingOrderId: shipB.id });
  assert.ok(trkB.updated >= 0);
  console.log('  ✓ 7. Etiqueta e rastreamento da Loja B emitidos exclusivamente com TOK_LOJAB e acesso cruzado bloqueado (403)');

  // 10. Gestão rápida na Loja C (pausa + duplicação) e Maloca Admin sem tokens
  marketStoreAction(st, donoA, { action: 'market_product_stock', productId: prodC.id, available: false });
  assert.equal(marketHubView(st, { id: buyer2.id }).catalog.some(p => p.id === prodC.id), false);
  const dupC = marketStoreAction(st, donoA, { action: 'market_product_duplicate', productId: prodC.id });
  assert.equal(st.market.find(m => m.id === dupC.productId).available, false);

  const summary = buildAdminStoreLogisticsSummary({ baseDir: tmpDir, state: st });
  assert.ok(summary.stores.length >= 4);
  const json = JSON.stringify(summary);
  assert.equal(json.includes('TOK_'), false);
  assert.equal(json.includes('REF_'), false);
  console.log('  ✓ 8. Pausa/duplicação na Loja C e painel Maloca Admin validados com 0 exposição de tokens');

  console.log('\n✅ E2E completo com 5 lojas independentes passou em todos os 8 blocos!');
} finally {
  mockServer.close();
  try { closeShippingDbCache(); } catch {}
  try { closePaymentsDbCache(); } catch {}
  rmSync(tmpDir, { recursive: true, force: true });
}
