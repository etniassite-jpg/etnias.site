// Testes obrigatórios de isolamento Multilojista (§10 — LOJA A, LOJA B, LOJA C + LOJA D desconectada).
// Verifica rigorosamente que cada loja utiliza EXCLUSIVAMENTE o próprio token OAuth 2.0 no Melhor Envio,
// sem fallback automático para a conta central da Etnias, sem acesso cruzado entre vendedores,
// com renovação independente de tokens, desconexão isolada e preservação de histórico legado.
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpDir = mkdtempSync(join(tmpdir(), 'opy-shipping-multistore-'));
process.env.OPY_SHIPPING_DATA_DIR = tmpDir;
process.env.OPY_PAYMENTS_DATA_DIR = tmpDir;
process.env.OPY_LOCAL_DATA_DIR = tmpDir;
process.env.OPY_SESSION_SECRET = 'test-secret-multistore-isolation-32chars!!';

// Tokens únicos por conta Melhor Envio (cada loja recebe credenciais distintas e auditáveis)
const TOKEN_MAP = {
  code_loja_a: { access: 'tok_loja_a_v1', refresh: 'ref_loja_a_v1', user: { id: 'me_u_a', firstname: 'Ana', lastname: 'Loja A', email: 'lojaa@me.test' }, bal: 120.50 },
  code_loja_b: { access: 'tok_loja_b_v1', refresh: 'ref_loja_b_v1', user: { id: 'me_u_b', firstname: 'Beto', lastname: 'Loja B', email: 'lojab@me.test' }, bal: 250.00 },
  code_loja_c: { access: 'tok_loja_c_v1', refresh: 'ref_loja_c_v1', user: { id: 'me_u_c', firstname: 'Clara', lastname: 'Loja C', email: 'lojac@me.test' }, bal: 390.25 },
  code_central: { access: 'tok_central_etnias_ONLY', refresh: 'ref_central_ONLY', user: { id: 'me_u_central', firstname: 'Etnias', lastname: 'Central', email: 'central@me.test' }, bal: 999.00 }
};

const REFRESH_MAP = {
  ref_loja_a_v1: { access: 'tok_loja_a_v2', refresh: 'ref_loja_a_v2' },
  ref_loja_b_v1: { access: 'tok_loja_b_v2', refresh: 'ref_loja_b_v2' },
  ref_loja_c_v1: { access: 'tok_loja_c_v2', refresh: 'ref_loja_c_v2' }
};

const USER_BY_TOKEN = {
  tok_loja_a_v1: TOKEN_MAP.code_loja_a,
  tok_loja_a_v2: TOKEN_MAP.code_loja_a,
  tok_loja_b_v1: TOKEN_MAP.code_loja_b,
  tok_loja_b_v2: TOKEN_MAP.code_loja_b,
  tok_loja_c_v1: TOKEN_MAP.code_loja_c,
  tok_loja_c_v2: TOKEN_MAP.code_loja_c,
  tok_central_etnias_ONLY: TOKEN_MAP.code_central
};

const recordedRequests = [];
let seqOrder = 1;

const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch {}

  const auth = String(req.headers.authorization || '');
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  recordedRequests.push({ method: req.method, url: req.url, bearer, body });

  res.setHeader('Content-Type', 'application/json');

  if (req.url === '/oauth/token' && req.method === 'POST') {
    if (body.grant_type === 'authorization_code') {
      const entry = TOKEN_MAP[body.code];
      if (!entry) { res.statusCode = 400; return res.end(JSON.stringify({ message: 'Invalid code' })); }
      return res.end(JSON.stringify({
        token_type: 'Bearer',
        expires_in: 2592000,
        access_token: entry.access,
        refresh_token: entry.refresh
      }));
    }
    if (body.grant_type === 'refresh_token') {
      const next = REFRESH_MAP[body.refresh_token];
      if (!next) { res.statusCode = 401; return res.end(JSON.stringify({ message: 'Invalid refresh token' })); }
      return res.end(JSON.stringify({
        token_type: 'Bearer',
        expires_in: 2592000,
        access_token: next.access,
        refresh_token: next.refresh
      }));
    }
  }

  // Exige Bearer válido em todos os endpoints autenticados
  if (!USER_BY_TOKEN[bearer]) {
    res.statusCode = 401;
    return res.end(JSON.stringify({ message: 'Unauthenticated' }));
  }

  if (req.url === '/api/v2/me' && req.method === 'GET') {
    return res.end(JSON.stringify(USER_BY_TOKEN[bearer].user));
  }

  if (req.url === '/api/v2/me/balance' && req.method === 'GET') {
    return res.end(JSON.stringify({ balance: USER_BY_TOKEN[bearer].bal }));
  }

  if (req.url === '/api/v2/me/shipment/companies' && req.method === 'GET') {
    return res.end(JSON.stringify([
      { id: 1, name: 'Correios', picture: '', services: [{ id: 1, name: 'PAC' }, { id: 2, name: 'SEDEX' }] },
      { id: 2, name: 'Jadlog', picture: '', services: [{ id: 3, name: '.Package' }] }
    ]));
  }

  if (req.url === '/api/v2/me/shipment/calculate' && req.method === 'POST') {
    const basePrice = bearer.includes('loja_a') ? 21.10 : bearer.includes('loja_b') ? 32.20 : 43.30;
    return res.end(JSON.stringify([
      { id: 1, name: 'PAC', price: basePrice.toFixed(2), custom_price: basePrice.toFixed(2), delivery_time: 5, company: { id: 1, name: 'Correios', picture: '' }, packages: [{}] },
      { id: 2, name: 'SEDEX', price: (basePrice + 10).toFixed(2), custom_price: (basePrice + 10).toFixed(2), delivery_time: 2, company: { id: 1, name: 'Correios', picture: '' }, packages: [{}] }
    ]));
  }

  if (req.url === '/api/v2/me/cart' && req.method === 'POST') {
    const ownerTag = bearer.includes('loja_a') ? 'A' : bearer.includes('loja_b') ? 'B' : 'C';
    return res.end(JSON.stringify({
      id: `me-${ownerTag}-order-${seqOrder++}`,
      protocol: `ORD-${ownerTag}-${seqOrder}`,
      price: ownerTag === 'A' ? '21.10' : ownerTag === 'B' ? '32.20' : '43.30',
      status: 'pending'
    }));
  }

  if (req.url === '/api/v2/me/shipment/checkout' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order';
    return res.end(JSON.stringify({
      purchase: { id: `purch-${id}`, total: '25.00', status: 'paid', orders: [{ id, price: '25.00', status: 'released' }] }
    }));
  }

  if (req.url === '/api/v2/me/shipment/generate' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order';
    return res.end(JSON.stringify({ [id]: { status: true, message: 'OK' } }));
  }

  if (req.url === '/api/v2/me/shipment/print' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order';
    return res.end(JSON.stringify({ url: `https://sandbox.melhorenvio.com.br/print/${id}` }));
  }

  if (req.url === '/api/v2/me/shipment/tracking' && req.method === 'POST') {
    const out = {};
    for (const id of (body.orders || [])) {
      // Valida no próprio provedor que a loja só consegue rastrear os envios da sua própria conta!
      const expectedTag = bearer.includes('loja_a') ? 'me-A-' : bearer.includes('loja_b') ? 'me-B-' : 'me-C-';
      if (!String(id).startsWith(expectedTag)) {
        res.statusCode = 403;
        return res.end(JSON.stringify({ message: `Cross-account tracking denied: ${bearer} tried to track ${id}` }));
      }
      out[id] = {
        id,
        status: 'posted',
        tracking: `TRK-${id}`,
        posted_at: '2026-12-06T12:00:00Z',
        tracking_events: [
          { code: 'PO_01', status: 'posted', description: `Postado pela conta ${expectedTag}`, city: 'Belém', state: 'PA', date: '2026-12-06T12:00:00Z' }
        ]
      };
    }
    return res.end(JSON.stringify(out));
  }

  if (req.url === '/api/v2/me/shipment/cancel' && req.method === 'POST') {
    const id = body.order?.id || '';
    const expectedTag = bearer.includes('loja_a') ? 'me-A-' : bearer.includes('loja_b') ? 'me-B-' : 'me-C-';
    if (!String(id).startsWith(expectedTag)) {
      res.statusCode = 403;
      return res.end(JSON.stringify({ message: 'Cross-account cancel denied' }));
    }
    return res.end(JSON.stringify({ [id]: { canceled: true } }));
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found: ' + req.url }));
});

await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
const port = mockServer.address().port;
process.env.MELHOR_ENVIO_API_BASE = `http://127.0.0.1:${port}`;

const { getShippingDb, closeShippingDbCache } = await import('../../preview/server/shipping-db.mjs');
const { confirmPayment } = await import('../../preview/server/payments.mjs');
const { marketStoreAction, marketHubView, marketAdminView } = await import('../../preview/server/market-admin.mjs');
const { pageAction, pageView } = await import('../../preview/server/pages.mjs');
const { opyPagesAdminAction } = await import('../../preview/server/opy-pages-admin.mjs');
const { marketAction } = await import('../../preview/server/mercado.mjs');
const {
  saveShippingSettings,
  startOAuthFlow,
  startSellerOAuthFlow,
  completeOAuthCallback,
  ensureSellerAccessToken,
  disconnectSellerIntegration,
  syncSellerMelhorEnvioInfo,
  migrateCentralTokenToSeller,
  saveStoreShippingPreferences,
  getStoreShippingPreferences,
  buildAdminStoreLogisticsSummary,
  saveSellerAddress,
  upsertProductPackage,
  quoteCartShipments,
  purchaseAndGenerateLabel,
  cancelShipmentOrder,
  syncShipmentTracking,
  shippingAdminView,
  sellerDeliveriesView
} = await import('../../preview/server/shipping.mjs');

const adminAcc = { id: 'adm-etnias', username: 'cacique', name: 'Admin Etnias', role: 'admin' };
const sellerA = { id: 'seller-a', username: 'lojaa', name: 'Ana Loja A', role: 'member', phone: '91911111111' };
const sellerB = { id: 'seller-b', username: 'lojab', name: 'Beto Loja B', role: 'member', phone: '11922222222' };
const sellerC = { id: 'seller-c', username: 'lojac', name: 'Clara Loja C', role: 'member', phone: '21933333333' };
const sellerD = { id: 'seller-d', username: 'lojad', name: 'Davi Sem Conexão', role: 'member', phone: '31944444444' };
const buyerAcc = { id: 'buyer-1', username: 'comprador', name: 'Comprador Teste', role: 'member', googleKey: 'buyer@etnias.site', phone: '61999998888' };

const state = {
  accounts: [adminAcc, sellerA, sellerB, sellerC, sellerD, buyerAcc],
  pages: [
    { id: 'pg-a', name: 'Loja A · Artesanato PA', ownerId: 'seller-a', shopEnabled: true, status: 'aprovada', store: { commercialStatus: 'aprovada' } },
    { id: 'pg-b', name: 'Loja B · Grafismo SP', ownerId: 'seller-b', shopEnabled: true, status: 'aprovada', store: { commercialStatus: 'aprovada' } },
    { id: 'pg-c', name: 'Loja C · Cerâmica RJ', ownerId: 'seller-c', shopEnabled: true, status: 'aprovada', store: { commercialStatus: 'aprovada' } },
    { id: 'pg-d', name: 'Loja D · Desconectada MG', ownerId: 'seller-d', shopEnabled: true, status: 'aprovada', store: { commercialStatus: 'aprovada' } }
  ],
  market: [
    { id: 'p-a', sellerId: 'seller-a', pageId: 'pg-a', title: 'Cesto Loja A', description: 'A', category: 'Artesanato', price: 'R$ 100,00', priceCents: 10000, stock: 10, photos: [{ id: 'fa' }] },
    { id: 'p-b', sellerId: 'seller-b', pageId: 'pg-b', title: 'Quadro Loja B', description: 'B', category: 'Arte e grafismo', price: 'R$ 150,00', priceCents: 15000, stock: 10, photos: [{ id: 'fb' }] },
    { id: 'p-c', sellerId: 'seller-c', pageId: 'pg-c', title: 'Vaso Loja C', description: 'C', category: 'Artesanato', price: 'R$ 200,00', priceCents: 20000, stock: 10, photos: [{ id: 'fc' }] },
    { id: 'p-d', sellerId: 'seller-d', pageId: 'pg-d', title: 'Colar Loja D', description: 'D', category: 'Artesanato', price: 'R$ 80,00', priceCents: 8000, stock: 10, photos: [{ id: 'fd' }] }
  ],
  marketOrders: [],
  marketCarts: {},
  shippingNotices: [],
  paymentNotices: [],
  marketNotices: []
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

try {
  console.log('Executando suite de isolamento Multilojista (Loja A, Loja B, Loja C + Loja D)...');

  // 1. Configurar ÚNICA aplicação OAuth Etnias + conectar conta central legada (para provar zero fallback!)
  await test('1. App OAuth único da Etnias configurado e conta central isolada (nunca usada como fallback)', async () => {
    saveShippingSettings({
      baseDir: tmpDir,
      state,
      actor: adminAcc,
      body: {
        environment: 'sandbox',
        clientId: '9002410',
        clientSecret: 'etnias-app-secret-only',
        redirectUri: 'https://homolog.etnias.site/api/shipping/oauth/callback',
        userAgentEmail: 'logistica@etnias.site'
      }
    });
    // Conecta conta central legada em shipping_settings para provar que ela NUNCA substitui token de vendedor
    const centralStart = startOAuthFlow({ baseDir: tmpDir, state, actor: adminAcc });
    const centralDone = await completeOAuthCallback({ baseDir: tmpDir, code: 'code_central', stateParam: centralStart.state, actorId: adminAcc.id });
    assert.equal(centralDone.scopeType, 'central');
    assert.equal(centralDone.settings.integrationStatus, 'connected');
  });

  // 2. Conectar simultaneamente Loja A, Loja B e Loja C com estados OAuth concorrentes e tokens AES-256-GCM distintos
  await test('2. OAuth 2.0 concorrente para Loja A, Loja B e Loja C com criptografia AES-256-GCM por seller_id', async () => {
    // Inicia os 3 fluxos OAuth ao mesmo tempo (testando shipping_oauth_states sem colisão!)
    const startA = startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerA, pageId: 'pg-a' });
    const startB = startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerB, pageId: 'pg-b' });
    const startC = startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerC, pageId: 'pg-c' });
    assert.ok(startA.state !== startB.state && startB.state !== startC.state);

    // Conclui em ordem fora de sequência (C, A, B)
    const doneC = await completeOAuthCallback({ baseDir: tmpDir, code: 'code_loja_c', stateParam: startC.state, actorId: sellerC.id });
    const doneA = await completeOAuthCallback({ baseDir: tmpDir, code: 'code_loja_a', stateParam: startA.state, actorId: sellerA.id });
    const doneB = await completeOAuthCallback({ baseDir: tmpDir, code: 'code_loja_b', stateParam: startB.state, actorId: sellerB.id });

    assert.equal(doneA.integration.providerUserEmail, 'lojaa@me.test');
    assert.equal(doneB.integration.providerUserEmail, 'lojab@me.test');
    assert.equal(doneC.integration.providerUserEmail, 'lojac@me.test');
    assert.ok(doneA.redirectTo.startsWith('/paginas/?p=pg-a&me_connected=1#loja'));

    // Reutilização do mesmo state OAuth deve falhar (one-time token)
    await assert.rejects(() => completeOAuthCallback({ baseDir: tmpDir, code: 'code_loja_a', stateParam: startA.state }), /inválido ou expirado/i);

    // Verifica no SQLite que os 3 registros existem com tokens AES-256-GCM (zero texto aberto!)
    const { db } = getShippingDb(tmpDir);
    const rows = db.prepare('SELECT seller_id, encrypted_access_token, encrypted_refresh_token, status FROM shipping_seller_integrations').all();
    assert.equal(rows.length, 3);
    for (const r of rows) {
      assert.equal(r.status, 'connected');
      assert.ok(r.encrypted_access_token.startsWith('enc:v1:'));
      assert.ok(r.encrypted_refresh_token.startsWith('enc:v1:'));
      assert.ok(!r.encrypted_access_token.includes('tok_loja_'));
      assert.ok(!r.encrypted_refresh_token.includes('ref_loja_'));
    }

    // Proteção contra acesso cruzado no início do OAuth (Seller B não pode iniciar OAuth da Loja A)
    assert.throws(
      () => startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerB, pageId: 'pg-a' }),
      /proprietário ou administrador desta loja/i
    );
  });

  // 3. Cadastrar endereços e dimensões para Lojas A, B, C e D (desconectada)
  await test('3. Endereços de origem e embalagens cadastrados para Lojas A, B, C e D', async () => {
    const setupStore = (acc, pgId, prodId, cep, city, uf, doc) => {
      const addr = saveSellerAddress({
        baseDir: tmpDir, state, account: acc,
        body: {
          pageId: pgId, addressName: `Origem ${city}`, senderName: acc.name,
          document: doc, phone: acc.phone, postalCode: cep,
          street: 'Rua Central', number: '100', neighborhood: 'Centro', city, state: uf, isDefault: true
        }
      }).address;
      upsertProductPackage({
        baseDir: tmpDir, productId: prodId, sellerId: acc.id, pageId: pgId,
        pkg: { weight: 0.5, height: 10, width: 15, length: 20, declaredValue: 100, originAddressId: addr.id }
      });
    };
    setupStore(sellerA, 'pg-a', 'p-a', '66010-000', 'Belém', 'PA', '11111111111');
    setupStore(sellerB, 'pg-b', 'p-b', '01310-100', 'São Paulo', 'SP', '22222222222');
    setupStore(sellerC, 'pg-c', 'p-c', '20040-020', 'Rio de Janeiro', 'RJ', '33333333333');
    setupStore(sellerD, 'pg-d', 'p-d', '30110-001', 'Belo Horizonte', 'MG', '44444444444');
  });

  // 4. Carrinho multi-loja (A + B + C + D desconectada): cada loja usa EXCLUSIVAMENTE o próprio token e D NUNCA usa token central!
  let multiQuote;
  await test('4. Cotação multi-loja usa token exclusivo de A, B e C e bloqueia D (zero fallback para token central)', async () => {
    recordedRequests.length = 0;
    multiQuote = await quoteCartShipments({
      baseDir: tmpDir,
      state,
      destinationCep: '70040-010',
      items: [
        { productId: 'p-a', qty: 1 },
        { productId: 'p-b', qty: 1 },
        { productId: 'p-c', qty: 1 },
        { productId: 'p-d', qty: 1 }
      ]
    });
    assert.equal(multiQuote.groups.length, 4);

    const gA = multiQuote.groups.find(g => g.sellerId === 'seller-a');
    const gB = multiQuote.groups.find(g => g.sellerId === 'seller-b');
    const gC = multiQuote.groups.find(g => g.sellerId === 'seller-c');
    const gD = multiQuote.groups.find(g => g.sellerId === 'seller-d');

    assert.equal(gA.options[0].price, '21.10');
    assert.equal(gB.options[0].price, '32.20');
    assert.equal(gC.options[0].price, '43.30');
    assert.equal(gD.options.length, 0);
    assert.equal(gD.sellerDisconnected, true);
    assert.match(gD.error, /ainda não conectou sua própria conta Melhor Envio/i);

    // Verifica nos logs HTTP reais do mock:
    const calcCalls = recordedRequests.filter(r => r.url === '/api/v2/me/shipment/calculate');
    assert.equal(calcCalls.length, 3);
    assert.deepEqual(calcCalls.map(c => c.bearer).sort(), ['tok_loja_a_v1', 'tok_loja_b_v1', 'tok_loja_c_v1']);
    // Prova definitiva: NENHUMA chamada usou o token central da Etnias!
    assert.equal(calcCalls.some(c => c.bearer === 'tok_central_etnias_ONLY'), false);
  });

  // 5. Checkout multi-loja + pagamento Pix + emissão de etiquetas de A, B e C com tokens estritamente isolados
  let shipA, shipB, shipC;
  await test('5. Compra e geração de etiquetas de Loja A, B e C usam EXCLUSIVAMENTE o token do respectivo vendedor', async () => {
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'p-a', qty: 1 });
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'p-b', qty: 1 });
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'p-c', qty: 1 });

    const gA = multiQuote.groups.find(g => g.sellerId === 'seller-a');
    const gB = multiQuote.groups.find(g => g.sellerId === 'seller-b');
    const gC = multiQuote.groups.find(g => g.sellerId === 'seller-c');

    const created = marketStoreAction(state, buyerAcc, {
      action: 'market_order_create',
      paymentMethod: 'teste_pix',
      shippingSelections: {
        [gA.groupKey]: gA.options[0].quoteId,
        [gB.groupKey]: gB.options[0].quoteId,
        [gC.groupKey]: gC.options[0].quoteId
      },
      buyerInfo: {
        fullName: 'Comprador Teste', cpf: '98765432100', email: 'buyer@etnias.site', phone: '(61) 99999-8888',
        cep: '70040-010', street: 'SCS Quadra 2', number: '10', neighborhood: 'Asa Sul', city: 'Brasília', uf: 'DF'
      }
    });
    assert.equal(created.orders.length, 3);

    // Confirma os 3 pagamentos no Etnias Pagamentos 2.0 (recebimento centralizado mantido!)
    for (const ord of created.orders) {
      confirmPayment({ baseDir: tmpDir, state, actor: adminAcc, paymentId: ord.paymentId, bankReference: `PIX-${ord.id.slice(0, 6)}`, justification: 'OK' });
    }

    shipA = created.orders.find(o => o.sellerId === 'seller-a').shipments[0];
    shipB = created.orders.find(o => o.sellerId === 'seller-b').shipments[0];
    shipC = created.orders.find(o => o.sellerId === 'seller-c').shipments[0];

    // Cada vendedor gera sua própria etiqueta e provamos o Bearer exato em cada chamada
    const runAndAssertBearer = async (sellerAcc, shipId, expectedBearer) => {
      recordedRequests.length = 0;
      const out = await purchaseAndGenerateLabel({ baseDir: tmpDir, state, actor: sellerAcc, shippingOrderId: shipId });
      assert.equal(out.shipment.status, 'etiqueta_gerada');
      assert.equal(out.shipment.tokenOwnerSellerId, sellerAcc.id);
      assert.ok(recordedRequests.length >= 4);
      assert.ok(recordedRequests.every(r => r.bearer === expectedBearer), `Esperava ${expectedBearer}, recebeu ${recordedRequests.map(r => r.bearer).join(',')}`);
      return out.shipment;
    };

    shipA = await runAndAssertBearer(sellerA, shipA.id, 'tok_loja_a_v1');
    shipB = await runAndAssertBearer(sellerB, shipB.id, 'tok_loja_b_v1');
    shipC = await runAndAssertBearer(sellerC, shipC.id, 'tok_loja_c_v1');
  });

  // 6. Segurança: proteção contra acesso cruzado entre lojas (403)
  await test('6. Proteção rigorosa contra acesso cruzado entre Loja A, Loja B e Loja C', async () => {
    // Loja B NÃO pode gerar, cancelar, sincronizar, desconectar ou consultar saldo da Loja A
    await assert.rejects(() => cancelShipmentOrder({ baseDir: tmpDir, state, actor: sellerB, shippingOrderId: shipA.id }), /Sem permissão/i);
    await assert.rejects(() => syncShipmentTracking({ baseDir: tmpDir, state, actor: sellerB, shippingOrderId: shipA.id }), /Sem permissão/i);
    assert.throws(() => disconnectSellerIntegration({ baseDir: tmpDir, state, actor: sellerB, pageId: 'pg-a' }), /proprietário ou administrador/i);
    await assert.rejects(() => syncSellerMelhorEnvioInfo({ baseDir: tmpDir, state, account: sellerC, pageId: 'pg-a' }), /proprietário ou administrador/i);

    // Visão do vendedor retorna APENAS envios e integração da própria loja (zero tokens!)
    const viewA = sellerDeliveriesView({ baseDir: tmpDir, state, account: sellerA });
    assert.equal(viewA.shipments.length, 1);
    assert.equal(viewA.shipments[0].id, shipA.id);
    assert.equal(JSON.stringify(viewA).includes('tok_loja_'), false);
    assert.equal(JSON.stringify(viewA).includes('ref_loja_'), false);

    // Saldo consultado por Loja A e Loja C retorna carteira independente de cada uma
    const syncA = await syncSellerMelhorEnvioInfo({ baseDir: tmpDir, state, account: sellerA, pageId: 'pg-a' });
    const syncC = await syncSellerMelhorEnvioInfo({ baseDir: tmpDir, state, account: sellerC, pageId: 'pg-c' });
    assert.equal(syncA.balance.balance, 120.50);
    assert.equal(syncC.balance.balance, 390.25);
    assert.equal(syncA.integration.availableCarriers.length, 2);
  });

  // 7. Desconectar Loja B NÃO afeta Loja A nem Loja C; tracking em lote continua para A e C!
  await test('7. Desconexão da Loja B isola apenas B; Loja A e Loja C seguem operando, renovando token e rastreando', async () => {
    const disc = disconnectSellerIntegration({ baseDir: tmpDir, state, actor: sellerB, pageId: 'pg-b' });
    assert.equal(disc.integration.status, 'disconnected');
    assert.equal(disc.integration.hasAccessToken, false);

    // Loja B não consegue mais obter token (e não cai no central!)
    await assert.rejects(() => ensureSellerAccessToken({ baseDir: tmpDir, sellerId: 'seller-b' }), /ainda não conectou/i);

    // Renovação automática apenas da Loja A (simula 29.5 dias depois) NÃO altera token da Loja C
    const futureNearExpiry = Date.now() + 29.5 * 864e5;
    const ctxA = await ensureSellerAccessToken({ baseDir: tmpDir, sellerId: 'seller-a', now: futureNearExpiry });
    assert.equal(ctxA.accessToken, 'tok_loja_a_v2');
    const ctxCNow = await ensureSellerAccessToken({ baseDir: tmpDir, sellerId: 'seller-c', now: Date.now() });
    assert.equal(ctxCNow.accessToken, 'tok_loja_c_v1');

    // Tracking em lote agrupa por seller_id: sincroniza A (com tok_loja_a_v2) e C (com tok_loja_c_v1) e reporta erro isolado de B
    recordedRequests.length = 0;
    const trkRes = await syncShipmentTracking({ baseDir: tmpDir, state });
    assert.equal(trkRes.synced, 2); // A e C sincronizados!
    assert.equal(trkRes.errors.length, 1); // apenas B reportou desconectado
    assert.equal(trkRes.errors[0].sellerId, 'seller-b');

    const trackCalls = recordedRequests.filter(r => r.url === '/api/v2/me/shipment/tracking');
    assert.equal(trackCalls.length, 2);
    const callA = trackCalls.find(c => c.bearer === 'tok_loja_a_v2');
    const callC = trackCalls.find(c => c.bearer === 'tok_loja_c_v1');
    assert.deepEqual(callA.body.orders, [shipA.providerShipmentId]);
    assert.deepEqual(callC.body.orders, [shipC.providerShipmentId]);
  });

  // 8. Preservação do legado (§7) + migração explícita admin-only + painel da Maloca sem exposição de tokens
  await test('8. Histórico legado preservado, migração explícita admin-only e Maloca Admin sem tokens', async () => {
    const mig = await migrateCentralTokenToSeller({ baseDir: tmpDir, state, actor: adminAcc, targetSellerId: 'adm-etnias' });
    assert.equal(mig.integration.connected, true);
    assert.equal(mig.integration.providerUserEmail, 'central@me.test');

    // Admin view exibe lojas conectadas e KPIs sem vazar tokens
    const adm = shippingAdminView(state, adminAcc, process.env, tmpDir);
    assert.equal(adm.kpis.connectedSellersCount, 3); // A, C e admin migrado (B desconectado)
    assert.equal(adm.sellerIntegrations.length, 4);
    assert.equal(adm.shipments.length, 3); // inclusive envio da Loja B preservado!
    assert.equal(JSON.stringify(adm).includes('tok_loja_'), false);
    assert.equal(JSON.stringify(adm).includes('tok_central_'), false);

    // Market hub view entrega status melhorEnvio em cada loja do vendedor
    const hubA = marketHubView(state, sellerA);
    assert.equal(hubA.myStores[0].melhorEnvio.connected, true);
    const hubB = marketHubView(state, sellerB);
    assert.equal(hubB.myStores[0].melhorEnvio.connected, false);
  });

  // 9. Página ainda não aprovada NÃO pode vender nem solicitar ativação comercial (§2, §12)
  await test('9. Página ainda não aprovada fica bloqueada de ativar loja comercial e vender até aprovação admin', async () => {
    const created = pageAction(state, sellerD, {
      action: 'page_create',
      name: 'Loja Pendente Aprovação',
      category: 'Loja e empreendimento',
      shopEnabled: true
    });
    assert.equal(created.status, 'aguardando_aprovacao');
    assert.throws(() => marketStoreAction(state, sellerD, {
      action: 'market_store_apply',
      pageId: created.pageId,
      fullName: sellerD.name,
      city: 'BH',
      uf: 'MG',
      category: 'Artesanato',
      activityDescription: 'Teste bloqueio'
    }), /Página precisa ser aprovada/i);
    assert.throws(() => marketAction(state, { id: sellerD.id, role: 'member' }, {
      action: 'market_save',
      pageId: created.pageId,
      title: 'Item Bloqueado',
      description: 'Nao deve publicar',
      price: 'R$ 50,00',
      priceCents: 5000,
      category: 'Artesanato'
    }, [{ id: '99999999-9999-4999-8999-999999999999', kind: 'image', name: 'x.jpg' }]), /Página aprovada/i);

    // Após aprovação do admin, a página é liberada para solicitar habilitação comercial
    opyPagesAdminAction(state, adminAcc, { action: 'opy_page_approve', pageId: created.pageId });
    const appRes = marketStoreAction(state, sellerD, {
      action: 'market_store_apply',
      pageId: created.pageId,
      fullName: sellerD.name,
      city: 'BH',
      uf: 'MG',
      category: 'Artesanato',
      activityDescription: 'Aprovada agora'
    });
    assert.equal(appRes.store.commercialStatus, 'aguardando_analise');
  });

  // 10. Preferências de envio por loja (§4) + isolamento entre 2 lojas do mesmo proprietário (§3)
  await test('10. Preferências de envio isoladas por loja (prazo extra + filtro de serviços) e 2ª loja do mesmo dono isolada', async () => {
    // Loja A desabilita SEDEX (serviceId='2') e adiciona +2 dias úteis de preparo
    const prefRes = saveStoreShippingPreferences({
      baseDir: tmpDir, state, account: sellerA,
      body: { pageId: 'pg-a', extraHandlingDays: 2, disabledServiceIds: ['2'], useInsurance: true, useReceipt: true, useOwnHand: false, nonCommercial: true }
    });
    assert.equal(prefRes.preferences.extraHandlingDays, 2);
    assert.deepEqual(prefRes.preferences.disabledServiceIds, ['2']);

    // Proteção contra acesso cruzado em preferências (Loja B não altera preferências da Loja A)
    assert.throws(() => saveStoreShippingPreferences({
      baseDir: tmpDir, state, account: sellerB,
      body: { pageId: 'pg-a', extraHandlingDays: 10 }
    }), /proprietário ou administrador/i);

    // Cotação da Loja A vs Loja C: Loja A retorna só PAC com 5+2=7 dias; Loja C retorna PAC (5d) e SEDEX (2d)
    const qAC = await quoteCartShipments({
      baseDir: tmpDir, state, destinationCep: '70040-010',
      items: [{ productId: 'p-a', qty: 1 }, { productId: 'p-c', qty: 1 }]
    });
    const gA = qAC.groups.find(g => g.pageId === 'pg-a');
    const gC = qAC.groups.find(g => g.pageId === 'pg-c');
    assert.equal(gA.options.length, 1);
    assert.equal(gA.options[0].serviceName, 'PAC');
    assert.equal(gA.options[0].deliveryTime, 7);
    assert.equal(gC.options.length, 2);
    assert.equal(gC.options[0].deliveryTime, 5);

    // 2ª loja do mesmo proprietário A (pg-a2) desconectada NÃO usa token da pg-a!
    state.pages.push({ id: 'pg-a2', name: 'Loja A Filial', ownerId: 'seller-a', shopEnabled: true, status: 'aprovada', store: { commercialStatus: 'aprovada' } });
    await assert.rejects(
      () => ensureSellerAccessToken({ baseDir: tmpDir, sellerId: 'seller-a', pageId: 'pg-a2' }),
      /ainda não conectou/i
    );
  });

  // 11. Visão integrada em Páginas (/paginas/?p=ID#loja) + Administração → Mercado → Lojas → Logística (§4, §8)
  await test('11. pageView entrega logística apenas ao dono/equipe e Administração → Mercado → Lojas → Logística consolida todas as lojas', async () => {
    const pvOwner = pageView(state, sellerA, 'pg-a');
    assert.equal(pvOwner.melhorEnvio.connected, true);
    assert.equal(pvOwner.shippingPreferences.extraHandlingDays, 2);
    assert.ok(pvOwner.shippingAddresses.length >= 1);
    assert.equal(pvOwner.orders.length, 1);
    assert.equal(pvOwner.orders[0].shipments.length, 1);
    assert.equal(JSON.stringify(pvOwner).includes('tok_loja_'), false);

    // Visitante comum (comprador) NÃO vê dados privados de logística/integração da página
    const pvVisitor = pageView(state, buyerAcc, 'pg-a');
    assert.equal(pvVisitor.melhorEnvio, undefined);
    assert.equal(pvVisitor.shippingPreferences, undefined);
    assert.equal(pvVisitor.orders.length, 0);

    // Administração → Mercado → Lojas → Logística (§8)
    const mkAdm = marketAdminView(state, adminAcc);
    assert.ok(mkAdm.allowedSections.includes('logistica'));
    const sl = mkAdm.storeLogistics;
    assert.ok(sl && sl.kpis);
    assert.equal(sl.kpis.storesConnected, 2); // pg-a e pg-c (pg-b desconectada, pg-d sem integração, pg-a2 sem integração)
    assert.ok(sl.kpis.storesWithoutIntegration >= 3);
    assert.equal(JSON.stringify(mkAdm).includes('tok_loja_'), false);
    assert.equal(JSON.stringify(mkAdm).includes('tok_central_'), false);
  });

  console.log(`\n✅ Todos os ${passed} cenários de isolamento Multilojista (Loja A, B, C + D + §2/§4/§8) passaram com sucesso!`);
} finally {
  closeShippingDbCache();
  mockServer.close();
  rmSync(tmpDir, { recursive: true, force: true });
}
