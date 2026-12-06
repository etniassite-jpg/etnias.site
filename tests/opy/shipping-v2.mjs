// Testes automatizados completos — ETNIAS ENTREGAS 2.0 (Integração Melhor Envio + Mercado + Etnias Pagamentos).
// Cobre todos os itens do Checklist de Aceite Técnico (§18) com servidor HTTP mock fiel à API Melhor Envio v2.
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHmac } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tmpDir = mkdtempSync(join(tmpdir(), 'opy-shipping-v2-'));
process.env.OPY_SHIPPING_DATA_DIR = tmpDir;
process.env.OPY_PAYMENTS_DATA_DIR = tmpDir;
process.env.OPY_LOCAL_DATA_DIR = tmpDir;
process.env.OPY_SESSION_SECRET = 'test-secret-etnias-entregas-v2-32chars!!';

// Servidor HTTP mock fiel à API oficial Melhor Envio v2 + CEP
const mockCalls = [];
let mockFail503 = false;
const mockServer = http.createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const raw = Buffer.concat(chunks).toString('utf8');
  let body = {};
  try { body = raw ? JSON.parse(raw) : {}; } catch {}
  mockCalls.push({ method: req.method, url: req.url, auth: req.headers.authorization || '', ua: req.headers['user-agent'] || '', body });

  res.setHeader('Content-Type', 'application/json');

  if (req.url.startsWith('/cep/')) {
    const cep = req.url.replace('/cep/', '').replace('.json', '');
    return res.end(JSON.stringify({
      cep,
      logradouro: cep.startsWith('66') ? 'Av. Presidente Vargas' : 'Av. Paulista',
      bairro: cep.startsWith('66') ? 'Campina' : 'Bela Vista',
      localidade: cep.startsWith('66') ? 'Belém' : 'São Paulo',
      uf: cep.startsWith('66') ? 'PA' : 'SP'
    }));
  }

  if (mockFail503 && req.url.startsWith('/api/v2/me/cart')) {
    res.statusCode = 503;
    return res.end(JSON.stringify({ message: 'Serviço temporariamente indisponível' }));
  }

  if (req.url === '/oauth/token' && req.method === 'POST') {
    if (body.grant_type === 'authorization_code') {
      return res.end(JSON.stringify({
        token_type: 'Bearer',
        expires_in: 2592000,
        access_token: 'me_access_token_initial_123',
        refresh_token: 'me_refresh_token_initial_456'
      }));
    }
    if (body.grant_type === 'refresh_token') {
      return res.end(JSON.stringify({
        token_type: 'Bearer',
        expires_in: 2592000,
        access_token: 'me_access_token_refreshed_789',
        refresh_token: 'me_refresh_token_refreshed_012'
      }));
    }
  }

  if (req.url === '/api/v2/me/shipment/calculate' && req.method === 'POST') {
    const fromCep = body.from?.postal_code || '';
    const isPara = fromCep.startsWith('66');
    const qtyTotal = (body.products || []).reduce((s, p) => s + Number(p.quantity || 1), 0);
    const pacPrice = (isPara ? 32.5 : 18.9) + (qtyTotal > 1 ? 4.0 : 0);
    const sedexPrice = pacPrice + 15.0;
    return res.end(JSON.stringify([
      { id: 1, name: 'PAC', price: pacPrice.toFixed(2), custom_price: pacPrice.toFixed(2), delivery_time: isPara ? 7 : 4, currency: 'R$', company: { id: 1, name: 'Correios', picture: '' }, packages: [{}] },
      { id: 2, name: 'SEDEX', price: sedexPrice.toFixed(2), custom_price: sedexPrice.toFixed(2), delivery_time: isPara ? 3 : 2, currency: 'R$', company: { id: 1, name: 'Correios', picture: '' }, packages: [{}] },
      { id: 3, name: '.Package', error: 'Serviço indisponível para trecho', company: { id: 2, name: 'Jadlog' } }
    ]));
  }

  if (req.url === '/api/v2/me/cart' && req.method === 'POST') {
    return res.end(JSON.stringify({
      id: 'me-order-uuid-' + mockCalls.length,
      protocol: 'ORD-2026-' + mockCalls.length,
      price: '34.00',
      status: 'pending'
    }));
  }

  if (req.url === '/api/v2/me/shipment/checkout' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order-uuid';
    return res.end(JSON.stringify({
      purchase: {
        id: 'purch-1',
        total: '34.00',
        status: 'paid',
        orders: [{ id, price: '34.00', status: 'released' }]
      }
    }));
  }

  if (req.url === '/api/v2/me/shipment/generate' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order-uuid';
    return res.end(JSON.stringify({ [id]: { status: true, message: 'Envio gerado com sucesso' } }));
  }

  if (req.url === '/api/v2/me/shipment/print' && req.method === 'POST') {
    const id = body.orders?.[0] || 'me-order-uuid';
    return res.end(JSON.stringify({ url: `https://sandbox.melhorenvio.com.br/imprimir/privado/${id}` }));
  }

  if (req.url === '/api/v2/me/shipment/tracking' && req.method === 'POST') {
    const out = {};
    for (const id of (body.orders || [])) {
      out[id] = {
        id,
        protocol: 'ORD-2026',
        status: 'posted',
        tracking: 'BR998877665ETN',
        posted_at: '2026-12-05T18:00:00Z',
        tracking_events: [
          { code: 'BDE_01', status: 'posted', description: 'Objeto postado na agência Belém', city: 'Belém', state: 'PA', date: '2026-12-05T18:00:00Z' },
          { code: 'RO_02', status: 'posted', description: 'Objeto em trânsito para unidade de destino', city: 'Brasília', state: 'DF', date: '2026-12-05T20:00:00Z' }
        ]
      };
    }
    return res.end(JSON.stringify(out));
  }

  if (req.url === '/api/v2/me/shipment/cancel' && req.method === 'POST') {
    const id = body.order?.id || 'me-order-uuid';
    return res.end(JSON.stringify({ [id]: { canceled: true } }));
  }

  if (req.url === '/api/v2/me/balance' && req.method === 'GET') {
    return res.end(JSON.stringify({ balance: 450.75 }));
  }

  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Mock route not found: ' + req.url }));
});

await new Promise(resolve => mockServer.listen(0, '127.0.0.1', resolve));
const port = mockServer.address().port;
process.env.MELHOR_ENVIO_API_BASE = `http://127.0.0.1:${port}`;
process.env.OPY_CEP_API_BASE = `http://127.0.0.1:${port}/cep`;

const { getShippingDb, closeShippingDbCache } = await import('../../preview/server/shipping-db.mjs');
const { getPaymentsDb } = await import('../../preview/server/payments-db.mjs');
const { confirmPayment } = await import('../../preview/server/payments.mjs');
const { marketStoreAction, marketHubView } = await import('../../preview/server/market-admin.mjs');
const {
  saveShippingSettings,
  startOAuthFlow,
  startSellerOAuthFlow,
  completeOAuthCallback,
  ensureValidAccessToken,
  ensureSellerAccessToken,
  saveSellerAddress,
  upsertProductPackage,
  quoteProductShipping,
  quoteCartShipments,
  markShipmentPreparing,
  purchaseAndGenerateLabel,
  markLabelPrinted,
  cancelShipmentOrder,
  syncShipmentTracking,
  processMelhorEnvioWebhook,
  buyerDeliveriesView,
  sellerDeliveriesView,
  shippingAdminView,
  exportShippingTransactionsCsv
} = await import('../../preview/server/shipping.mjs');
const { lookupPostalCode } = await import('../../preview/server/shipping-melhor-envio.mjs');

const adminAcc = { id: 'adm-1', username: 'cacique', name: 'Cacique Admin', role: 'admin' };
const sellerPaAcc = { id: 'sel-pa', username: 'artesaopa', name: 'Artesão Pará', role: 'member', phone: '91988887777' };
const sellerSpAcc = { id: 'sel-sp', username: 'lojasampa', name: 'Coletivo SP', role: 'member', phone: '11977776666' };
const buyerAcc = { id: 'buy-1', username: 'comprador', name: 'Aline Compradora', role: 'member', googleKey: 'aline@etnias.site', phone: '61999990000' };

const state = {
  accounts: [adminAcc, sellerPaAcc, sellerSpAcc, buyerAcc],
  pages: [
    { id: 'pg-pa', name: 'Atelier Belém', ownerId: 'sel-pa', shopEnabled: true, status: 'publicada', store: { commercialStatus: 'aprovada' } },
    { id: 'pg-sp', name: 'Galeria SP', ownerId: 'sel-sp', shopEnabled: true, status: 'publicada', store: { commercialStatus: 'aprovada' } }
  ],
  market: [
    { id: 'prod-a', sellerId: 'sel-pa', pageId: 'pg-pa', title: 'Cesto Arumã PA', description: 'Trançado', category: 'Artesanato', price: 'R$ 100,00', priceCents: 10000, stock: 10, photos: [{ id: 'f1' }] },
    { id: 'prod-b', sellerId: 'sel-sp', pageId: 'pg-sp', title: 'Livro Indígena SP', description: 'Edição especial', category: 'Livros e música', price: 'R$ 80,00', priceCents: 8000, stock: 10, photos: [{ id: 'f2' }] },
    { id: 'prod-c', sellerId: 'sel-pa', pageId: 'pg-pa', title: 'Colar Sementes PA', description: 'Sementes naturais', category: 'Artesanato', price: 'R$ 100,00', priceCents: 10000, stock: 10, photos: [{ id: 'f3' }] },
    { id: 'prod-nodim', sellerId: 'sel-pa', pageId: 'pg-pa', title: 'Produto Sem Dimensão', description: 'Teste bloqueio', category: 'Outros', price: 'R$ 50,00', priceCents: 5000, stock: 5, photos: [{ id: 'f4' }] }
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
  console.log('Executando suite Etnias Entregas 2.0...');

  // 1. OAuth 2.0 + Criptografia AES-256-GCM (§13.1, §14)
  await test('1. Configuração Sandbox, OAuth 2.0 e armazenamento criptografado (zero texto aberto)', async () => {
    const saved = saveShippingSettings({
      baseDir: tmpDir,
      state,
      actor: adminAcc,
      body: {
        environment: 'sandbox',
        clientId: '991122',
        clientSecret: 'super-secret-me-client-secret',
        redirectUri: 'https://homolog.etnias.site/api/shipping/oauth/callback',
        webhookSecret: 'wh-secret-etnias-2026',
        userAgentEmail: 'logistica@etnias.site'
      }
    });
    assert.equal(saved.settings.environment, 'sandbox');
    assert.equal(saved.settings.hasClientSecret, true);
    assert.equal(saved.settings.integrationStatus, 'disconnected');

    const start = startOAuthFlow({ baseDir: tmpDir, state, actor: adminAcc, origin: 'https://homolog.etnias.site' });
    assert.ok(start.authorizeUrl.includes('/oauth/authorize?'));
    assert.ok(start.authorizeUrl.includes('client_id=991122'));

    const done = await completeOAuthCallback({ baseDir: tmpDir, code: 'auth-code-ok', stateParam: start.state, actorId: adminAcc.id });
    assert.equal(done.settings.integrationStatus, 'connected');
    assert.equal(done.settings.hasAccessToken, true);
    assert.equal(done.settings.hasRefreshToken, true);

    // Garante que nem client_secret nem access_token existem em texto aberto no SQLite
    const { db } = getShippingDb(tmpDir);
    const rawRow = db.prepare('SELECT encrypted_credentials_reference FROM shipping_settings WHERE id = ?').get('melhor_envio_central');
    assert.ok(rawRow.encrypted_credentials_reference.startsWith('enc:v1:'));
    assert.ok(!rawRow.encrypted_credentials_reference.includes('me_access_token_initial_123'));
    assert.ok(!rawRow.encrypted_credentials_reference.includes('super-secret-me-client-secret'));
  });

  // 2. Renovação automática proativa de token + OAuth individual dos vendedores PA e SP (§4, §14)
  await test('2. Renovação automática proativa de access_token e conexão OAuth individual das lojas PA e SP', async () => {
    const futureNearExpiry = Date.now() + 29.5 * 864e5; // faltando 12h para vencer 30d
    const ctx = await ensureValidAccessToken({ baseDir: tmpDir, now: futureNearExpiry });
    assert.equal(ctx.accessToken, 'me_access_token_refreshed_789');

    // Conecta as contas individuais das lojas PA e SP (no modelo multilojista, cada vendedor usa seu próprio token!)
    const stPa = startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerPaAcc, pageId: 'pg-pa', origin: 'https://homolog.etnias.site' });
    const donePa = await completeOAuthCallback({ baseDir: tmpDir, code: 'auth-code-pa', stateParam: stPa.state, actorId: sellerPaAcc.id });
    assert.equal(donePa.scopeType, 'seller');
    assert.equal(donePa.integration.connected, true);

    const stSp = startSellerOAuthFlow({ baseDir: tmpDir, state, account: sellerSpAcc, pageId: 'pg-sp', origin: 'https://homolog.etnias.site' });
    const doneSp = await completeOAuthCallback({ baseDir: tmpDir, code: 'auth-code-sp', stateParam: stSp.state, actorId: sellerSpAcc.id });
    assert.equal(doneSp.scopeType, 'seller');
    assert.equal(doneSp.integration.connected, true);

    const ctxPa = await ensureSellerAccessToken({ baseDir: tmpDir, sellerId: sellerPaAcc.id, now: futureNearExpiry });
    assert.equal(ctxPa.accessToken, 'me_access_token_refreshed_789');
  });

  // 3. Cadastro de múltiplos endereços de origem + consulta CEP + criptografia CPF/CNPJ (§4.2)
  let addrPa1, addrSp1;
  await test('3. Endereços de origem por loja (PA + SP), consulta CEP e CPF/CNPJ criptografado', async () => {
    const cepRes = await lookupPostalCode('66010-000');
    assert.equal(cepRes.city, 'Belém');
    assert.equal(cepRes.state, 'PA');

    const r1 = saveSellerAddress({
      baseDir: tmpDir, state, account: sellerPaAcc,
      body: {
        pageId: 'pg-pa', addressName: 'Atelier Belém', senderName: 'Artesão Pará',
        document: '12345678901', phone: '(91) 98888-7777', email: 'pa@etnias.site',
        postalCode: '66010-000', street: 'Av. Presidente Vargas', number: '100',
        neighborhood: 'Campina', city: 'Belém', state: 'PA', isDefault: true
      }
    });
    addrPa1 = r1.address;
    assert.equal(addrPa1.state, 'PA');
    assert.equal(addrPa1.documentMasked, '123.***.***-01');

    // Segundo endereço na mesma loja (§4.2 "Permitir mais de um endereço de origem por loja")
    const r1b = saveSellerAddress({
      baseDir: tmpDir, state, account: sellerPaAcc,
      body: {
        pageId: 'pg-pa', addressName: 'Depósito Santarém', senderName: 'Artesão Pará',
        document: '12345678901', phone: '(91) 98888-7777',
        postalCode: '68005-000', street: 'Av. Tapajós', number: '50',
        city: 'Santarém', state: 'PA', isDefault: false
      }
    });
    assert.ok(r1b.address.id !== addrPa1.id);

    const r2 = saveSellerAddress({
      baseDir: tmpDir, state, account: sellerSpAcc,
      body: {
        pageId: 'pg-sp', addressName: 'Galeria Paulista', senderName: 'Coletivo SP',
        document: '11222333000181', phone: '(11) 97777-6666',
        postalCode: '01310-100', street: 'Av. Paulista', number: '900',
        neighborhood: 'Bela Vista', city: 'São Paulo', state: 'SP', isDefault: true
      }
    });
    addrSp1 = r2.address;
    assert.equal(addrSp1.state, 'SP');

    // Verifica criptografia do documento no banco
    const { db } = getShippingDb(tmpDir);
    const rawAddr = db.prepare('SELECT document_reference FROM shipping_seller_addresses WHERE id = ?').get(addrPa1.id);
    assert.ok(rawAddr.document_reference.startsWith('enc:v1:'));
    assert.ok(!rawAddr.document_reference.includes('12345678901'));
  });

  // 4. Cadastro de peso/dimensões e bloqueio para produto físico sem dimensões (§4.1)
  await test('4. Peso/dimensões da embalagem e bloqueio de cotação sem dados logísticos', async () => {
    await assert.rejects(
      () => quoteProductShipping({ baseDir: tmpDir, state, productId: 'prod-nodim', destinationCep: '70040-010' }),
      /peso e dimensões/i
    );
    upsertProductPackage({ baseDir: tmpDir, productId: 'prod-a', sellerId: 'sel-pa', pageId: 'pg-pa', pkg: { weight: 0.6, height: 15, width: 20, length: 25, declaredValue: 100, originAddressId: addrPa1.id } });
    upsertProductPackage({ baseDir: tmpDir, productId: 'prod-b', sellerId: 'sel-sp', pageId: 'pg-sp', pkg: { weight: 0.4, height: 5, width: 16, length: 23, declaredValue: 80, originAddressId: addrSp1.id } });
    upsertProductPackage({ baseDir: tmpDir, productId: 'prod-c', sellerId: 'sel-pa', pageId: 'pg-pa', pkg: { weight: 0.2, height: 6, width: 12, length: 15, declaredValue: 100, originAddressId: addrPa1.id } });

    const single = await quoteProductShipping({ baseDir: tmpDir, state, productId: 'prod-a', destinationCep: '70040-010' });
    assert.equal(single.options.length, 2); // PAC e SEDEX (Jadlog com erro filtrada)
    assert.equal(single.options[0].serviceName, 'PAC');
    assert.equal(single.options[0].price, '32.50');
  });

  // 5. Carrinho multi-vendedor & multi-origem (§6: A+C do PA no Envio 1, B de SP no Envio 2!)
  let multiQuote;
  await test('5. Carrinho multi-vendedor separa corretamente Envio 1 (PA: A+C) e Envio 2 (SP: B)', async () => {
    multiQuote = await quoteCartShipments({
      baseDir: tmpDir,
      state,
      destinationCep: '70040-010',
      items: [
        { productId: 'prod-a', qty: 1 },
        { productId: 'prod-b', qty: 1 },
        { productId: 'prod-c', qty: 1 }
      ]
    });
    assert.equal(multiQuote.groups.length, 2);
    const paGroup = multiQuote.groups.find(g => g.origin.state === 'PA');
    const spGroup = multiQuote.groups.find(g => g.origin.state === 'SP');
    assert.ok(paGroup && spGroup);
    assert.equal(paGroup.items.length, 2); // Produtos A e C juntos no Envio PA
    assert.equal(spGroup.items.length, 1); // Produto B separado no Envio SP
    assert.equal(paGroup.options[0].price, '36.50'); // PAC PA 2 volumes
    assert.equal(spGroup.options[0].price, '18.90'); // PAC SP 1 volume
  });

  // 6. Checkout no Mercado + Integração Etnias Pagamentos (frete separado de produtos e comissões §7)
  let orderPa, orderSp, shipPa, shipSp, payPa;
  await test('6. Checkout integra Etnias Pagamentos separando produto, comissão (10%) e frete (conta 2005)', async () => {
    // Adiciona A, B, C ao carrinho do comprador
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'prod-a', qty: 1 });
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'prod-b', qty: 1 });
    marketStoreAction(state, buyerAcc, { action: 'market_cart_set', productId: 'prod-c', qty: 1 });

    const paGroup = multiQuote.groups.find(g => g.origin.state === 'PA');
    const spGroup = multiQuote.groups.find(g => g.origin.state === 'SP');

    const res = marketStoreAction(state, buyerAcc, {
      action: 'market_order_create',
      paymentMethod: 'teste_pix',
      shippingSelections: {
        [paGroup.groupKey]: paGroup.options[0].quoteId, // R$ 36,50
        [spGroup.groupKey]: spGroup.options[0].quoteId  // R$ 18,90
      },
      buyerInfo: {
        fullName: 'Aline Compradora', cpf: '98765432100', email: 'aline@etnias.site', phone: '(61) 99999-0000',
        cep: '70040-010', street: 'SBS Quadra 1', number: '40', neighborhood: 'Asa Sul', city: 'Brasília', uf: 'DF'
      }
    });

    assert.equal(res.orders.length, 2);
    assert.equal(res.shipments.length, 2);
    orderPa = res.orders.find(o => o.pageId === 'pg-pa');
    orderSp = res.orders.find(o => o.pageId === 'pg-sp');
    shipPa = orderPa.shipments[0];
    shipSp = orderSp.shipments[0];

    // Pedido PA: R$ 200,00 produtos + R$ 36,50 frete = R$ 236,50 total
    assert.equal(orderPa.productSubtotalCents, 20000);
    assert.equal(orderPa.freightCents, 3650);
    assert.equal(orderPa.totalCents, 23650);
    // Comissão 10% incide APENAS sobre os produtos (R$ 20,00), NUNCA sobre o frete!
    assert.equal(orderPa.commissionCents, 2000);
    assert.equal(orderPa.sellerNetCents, 18000);
    assert.equal(shipPa.status, 'aguardando_pagamento');

    // Bloqueio §16.11: não pode gerar etiqueta antes da confirmação do pagamento!
    await assert.rejects(
      () => purchaseAndGenerateLabel({ baseDir: tmpDir, state, actor: sellerPaAcc, shippingOrderId: shipPa.id }),
      /ainda não foi confirmado/i
    );

    // Confirma pagamento no Etnias Pagamentos → partidas dobradas separando 2001, 3002 e 2005!
    payPa = confirmPayment({
      baseDir: tmpDir,
      state,
      actor: adminAcc,
      paymentId: orderPa.paymentId,
      bankReference: 'E2E-TESTE-ENTREGAS-001',
      justification: 'Crédito conferido no extrato'
    });
    assert.equal(payPa.payment.status, 'confirmed');

    // Verifica partidas dobradas exatas no payments.sqlite
    const { db: payDb } = getPaymentsDb(tmpDir);
    const ledgerRows = payDb.prepare('SELECT account_id, entry_type, amount FROM financial_ledger WHERE transaction_id = ?').all(orderPa.paymentId);
    const byAcc = Object.fromEntries(ledgerRows.map(r => [`${r.account_id}:${r.entry_type}`, r.amount]));
    assert.equal(byAcc['acc_banco_central:debit'], 23650);
    assert.equal(byAcc['acc_vendedores_pagar:credit'], 18000);
    assert.equal(byAcc['acc_comissoes:credit'], 2000);
    assert.equal(byAcc['acc_fretes_pagar:credit'], 3650);

    // Verifica transição automática do envio para aguardando_preparacao + avisos Maracá
    const { db: shipDb } = getShippingDb(tmpDir);
    const shipAfterPay = shipDb.prepare('SELECT status FROM shipping_orders WHERE id = ?').get(shipPa.id);
    assert.equal(shipAfterPay.status, 'aguardando_preparacao');
    assert.ok(state.shippingNotices.some(n => n.userId === buyerAcc.id && n.title === 'Pedido confirmado'));
    assert.ok(state.shippingNotices.some(n => n.userId === sellerPaAcc.id && n.title.includes('preparação')));
  });

  // 7. Preparação, Compra, Geração, Impressão, Proteção contra duplicidade e Controle Financeiro Logístico (§8, §16)
  await test('7. Preparação, compra/geração/impressão de etiqueta, bloqueio de duplicidade e diferença de frete', async () => {
    const prep = markShipmentPreparing({ baseDir: tmpDir, state, actor: sellerPaAcc, shippingOrderId: shipPa.id });
    assert.equal(prep.shipment.status, 'aguardando_etiqueta');

    const bought = await purchaseAndGenerateLabel({ baseDir: tmpDir, state, actor: sellerPaAcc, shippingOrderId: shipPa.id });
    assert.equal(bought.shipment.status, 'etiqueta_gerada');
    assert.ok(bought.labelUrl.includes('sandbox.melhorenvio.com.br/imprimir'));
    assert.equal(bought.shipment.trackingCode, 'BR998877665ETN');
    // Frete cobrado R$ 36,50 - Custo etiqueta R$ 34,00 = Diferença R$ 2,50 (DECIMAL exato!)
    assert.equal(bought.shipment.transaction.freightCharged, '36.50');
    assert.equal(bought.shipment.transaction.labelCost, '34.00');
    assert.equal(bought.shipment.transaction.differenceAmount, '2.50');

    // Proteção contra etiqueta duplicada (§8, §16.6)
    await assert.rejects(
      () => purchaseAndGenerateLabel({ baseDir: tmpDir, state, actor: sellerPaAcc, shippingOrderId: shipPa.id }),
      /Já existe uma etiqueta/i
    );

    const printed = markLabelPrinted({ baseDir: tmpDir, state, actor: sellerPaAcc, shippingOrderId: shipPa.id });
    assert.equal(printed.shipment.status, 'aguardando_postagem');
    assert.equal(printed.shipment.label.labelStatus, 'printed');
    assert.ok(printed.shipment.label.printedAt > 0);
  });

  // 8. Rastreamento por Polling + Webhook HMAC com deduplicação + Maracá (§11, §12, §13.8)
  await test('8. Rastreamento automático (polling + webhook HMAC deduplicado) e notificações Maracá', async () => {
    const synced = await syncShipmentTracking({ baseDir: tmpDir, state, actor: adminAcc, shippingOrderId: shipPa.id });
    assert.equal(synced.synced, 1);
    assert.equal(synced.updated, 1);

    const { db } = getShippingDb(tmpDir);
    const updatedRow = db.prepare('SELECT * FROM shipping_orders WHERE id = ?').get(shipPa.id);
    assert.equal(updatedRow.status, 'em_transito');

    // Webhook de entrega assinado com HMAC SHA-256
    const whBody = JSON.stringify({
      id: 'wh-evt-delivered-001',
      event: 'order.delivered',
      data: {
        id: updatedRow.provider_shipment_id,
        status: 'delivered',
        tracking: 'BR998877665ETN',
        description: 'Objeto entregue ao destinatário em Brasília/DF',
        city: 'Brasília',
        state: 'DF',
        delivered_at: '2026-12-06T14:30:00Z'
      }
    });
    // Assinatura inválida deve ser bloqueada (401)
    assert.throws(
      () => processMelhorEnvioWebhook({ baseDir: tmpDir, state, rawBody: whBody, signatureHeader: 'assinatura-falsa' }),
      /Assinatura/i
    );

    const validSig = createHmac('sha256', 'wh-secret-etnias-2026').update(whBody).digest('base64');
    const wh1 = processMelhorEnvioWebhook({ baseDir: tmpDir, state, rawBody: whBody, signatureHeader: validSig });
    assert.equal(wh1.duplicate, false);
    assert.equal(wh1.status, 'processed');
    assert.equal(wh1.nextStatus, 'entregue');

    // Reenvio duplicado do mesmo event_id deve ser ignorado sem duplicar eventos (§13.8)
    const wh2 = processMelhorEnvioWebhook({ baseDir: tmpDir, state, rawBody: whBody, signatureHeader: validSig });
    assert.equal(wh2.duplicate, true);

    assert.ok(state.shippingNotices.some(n => n.userId === buyerAcc.id && n.title === 'Produto entregue'));
    assert.ok(state.shippingNotices.some(n => n.userId === sellerPaAcc.id && n.title === 'Entrega concluída'));
  });

  // 9. Fila resiliente em falha 503 + Cancelamento com preservação + Triggers no-delete (§16.8–§16.14)
  await test('9. Fila resiliente em indisponibilidade 503, cancelamento e triggers anti-exclusão', async () => {
    // Confirma pagamento do pedido SP
    confirmPayment({ baseDir: tmpDir, state, actor: adminAcc, paymentId: orderSp.paymentId, bankReference: 'E2E-TESTE-SP-002' });

    // Simula API Melhor Envio fora do ar (503) → não perde pedido e enfileira tarefa
    mockFail503 = true;
    await assert.rejects(
      () => purchaseAndGenerateLabel({ baseDir: tmpDir, state, actor: sellerSpAcc, shippingOrderId: shipSp.id }),
      /indisponível|503/i
    );
    mockFail503 = false;

    const { db } = getShippingDb(tmpDir);
    const qRows = db.prepare('SELECT * FROM shipping_queue WHERE shipping_order_id = ?').all(shipSp.id);
    assert.equal(qRows.length, 1);
    assert.equal(qRows[0].status, 'pending');

    // Cancelamento preserva registro (§16.14)
    const cancelled = await cancelShipmentOrder({ baseDir: tmpDir, state, actor: sellerSpAcc, shippingOrderId: shipSp.id, reason: 'Desistência do comprador' });
    assert.equal(cancelled.shipment.status, 'cancelado');

    // Triggers bloqueiam exclusão de envios, etiquetas, rastreamento e auditoria
    assert.throws(() => db.prepare('DELETE FROM shipping_orders WHERE id = ?').run(shipSp.id), /não podem ser excluídos/i);
    assert.throws(() => db.prepare('DELETE FROM shipping_tracking_events WHERE shipping_order_id = ?').run(shipPa.id), /não pode ser excluído/i);
    assert.throws(() => db.prepare('DELETE FROM shipping_audit_logs').run(), /imutáveis/i);
  });

  // 10. Painéis do Comprador, Vendedor, Maloca dos Caciques e Exportação CSV (§9, §10, §12, §18)
  await test('10. Painéis do Comprador, Vendedor, Maloca dos Caciques e CSV financeiro logístico', async () => {
    const buyerView = buyerDeliveriesView({ baseDir: tmpDir, state, userId: buyerAcc.id });
    assert.equal(buyerView.deliveries.length, 2);
    const delivered = buyerView.deliveries.find(d => d.id === shipPa.id);
    assert.equal(delivered.status, 'entregue');
    assert.ok(delivered.trackingEvents.length >= 2);

    const sellerView = sellerDeliveriesView({ baseDir: tmpDir, state, account: sellerPaAcc });
    assert.equal(sellerView.shipments.length, 1);
    assert.equal(sellerView.addresses.length, 2);

    const admView = shippingAdminView(state, adminAcc, process.env, tmpDir);
    assert.equal(admView.kpis.totalOrders, 2);
    assert.equal(admView.kpis.delivered, 1);
    assert.equal(admView.kpis.cancelled, 1);
    assert.equal(admView.kpis.totalChargedCents, 3650);
    assert.equal(admView.kpis.totalLabelCostCents, 3400);
    assert.equal(admView.kpis.totalDifferenceCents, 250);

    // Usuário sem permissão não acessa painel administrativo
    assert.equal(shippingAdminView(state, buyerAcc, process.env, tmpDir), null);

    const hub = marketHubView(state, buyerAcc);
    assert.equal(hub.orders.length, 2);
    assert.ok(hub.orders.every(o => Array.isArray(o.shipments) && o.shipments.length === 1));

    const csv = exportShippingTransactionsCsv(tmpDir);
    assert.ok(csv.includes('frete_cobrado_brl'));
    assert.ok(csv.includes('36.50'));
    assert.ok(csv.includes('34.00'));
    assert.ok(csv.includes('2.50'));
  });

  console.log(`\n✅ Todos os ${passed} testes do Etnias Entregas 2.0 passaram!`);
} finally {
  closeShippingDbCache();
  mockServer.close();
  try { rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}
