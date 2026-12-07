import test from 'node:test';
import assert from 'node:assert/strict';
import { pageAction, pageView } from '../../preview/server/pages.mjs';
import { opyPagesAdminAction } from '../../preview/server/opy-pages-admin.mjs';
import { marketAction, marketList, marketMedia, MAX_MARKET_PHOTOS, MAX_VARIATION_PHOTOS } from '../../preview/server/mercado.mjs';
import { marketStoreAction, marketAdminAction, marketHubView } from '../../preview/server/market-admin.mjs';

function makeState() {
  return {
    accounts: [
      { id: '11111111-1111-4111-8111-111111111111', name: 'Vendedora Kauana', username: 'kauana', role: 'member', googleKey: 'kauana@etnias.site', createdAt: 1000 },
      { id: '22222222-2222-4222-8222-222222222222', name: 'Comprador Tupa', username: 'tupa', role: 'member', googleKey: 'tupa@etnias.site', createdAt: 1000 },
      { id: '33333333-3333-4333-8333-333333333333', name: 'Admin Etnias', username: 'admin', role: 'admin', createdAt: 1000 }
    ],
    pages: [],
    market: [],
    marketOrders: [],
    marketCarts: {},
    follows: {},
    friends: {}
  };
}

const VALID_BUYER = {
  fullName: 'Tupa Guajajara',
  cpf: '12345678901',
  cep: '69000000',
  street: 'Rua das Flores',
  number: '120',
  complement: 'Casa 2',
  neighborhood: 'Centro',
  city: 'Manaus',
  uf: 'AM',
  phone: '(92) 99123-4567',
  email: 'tupa@etnias.site'
};

test('§2 Aprovação obrigatória da Página pelo administrador antes de habilitar loja comercial e vender', () => {
  const st = makeState();
  const seller = st.accounts[0];
  const admin = st.accounts[2];
  const created = pageAction(st, seller, {
    action: 'page_create',
    name: 'Atelie Indigena',
    category: 'Loja e empreendimento',
    shopEnabled: true
  });
  assert.equal(created.status, 'aguardando_aprovacao', 'Nova página criada por membro deve aguardar aprovação do administrador');
  const pg = st.pages.find(p => p.id === created.pageId);
  assert.equal(pg.status, 'aguardando_aprovacao');
  // Antes da aprovação da Página, não pode solicitar ativação comercial nem criar produto!
  assert.throws(() => marketStoreAction(st, seller, {
    action: 'market_store_apply',
    pageId: pg.id,
    fullName: seller.name,
    city: 'Manaus',
    uf: 'AM',
    category: 'Artesanato',
    activityDescription: 'Artesanato tradicional'
  }), /Página precisa ser aprovada/i);
  assert.throws(() => marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save',
    pageId: pg.id,
    title: 'Colar',
    description: 'Colar artesanal',
    price: 'R$ 80,00',
    priceCents: 8000,
    category: 'Artesanato'
  }, [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', kind: 'image', name: 'a.jpg' }]), /Página aprovada/i);

  // Após aprovação da Página pelo administrador, ainda exige aprovação comercial antes de cadastrar produto
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId: pg.id });
  assert.equal(pg.status, 'aprovada');
  assert.throws(() => marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save',
    pageId: pg.id,
    title: 'Colar',
    description: 'Colar artesanal',
    price: 'R$ 80,00',
    priceCents: 8000,
    category: 'Artesanato'
  }, [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', kind: 'image', name: 'a.jpg' }]), /autorização comercial aprovada/i);
});

test('§1, §2, §5, §6 Produto com qualidade original, vídeo+capa, 8 fotos gerais e variações com fotos próprias', () => {
  const st = makeState();
  const seller = st.accounts[0];
  const admin = st.accounts[2];
  const { pageId } = pageAction(st, seller, { action: 'page_create', name: 'Loja Raiz', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId });
  marketStoreAction(st, seller, {
    action: 'market_store_apply',
    pageId,
    fullName: seller.name,
    city: 'Manaus',
    uf: 'AM',
    category: 'Artesanato',
    activityDescription: 'Artesanato tradicional'
  });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId, decision: 'aprovar' });

  const generalUploads = Array.from({ length: 8 }, (_, i) => ({
    id: `10000000-0000-4000-8000-00000000000${i}`,
    kind: 'image',
    name: `foto${i}.webp`
  }));
  const var1Uploads = Array.from({ length: 5 }, (_, i) => ({
    id: `20000000-0000-4000-8000-00000000000${i}`,
    kind: 'image',
    name: `vermelho${i}.jpg`
  }));
  const var2Uploads = [{ id: '30000000-0000-4000-8000-000000000001', kind: 'image', name: 'azul.jpg' }];

  assert.equal(MAX_MARKET_PHOTOS, 10);
  assert.equal(MAX_VARIATION_PHOTOS, 5);

  const saved = marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save',
    pageId,
    title: 'Cesto Aruma',
    description: 'Cesto de fibra natural trançado à mão',
    price: 'R$ 150,00',
    priceCents: 15000,
    mediaQuality: 'original',
    category: 'Artesanato',
    variations: [
      { model: 'Tradicional', color: 'Vermelho', size: 'M', priceCents: 15000, stock: 4 },
      { model: 'Tradicional', color: 'Azul', size: 'G', priceCents: 18000, stock: 3 }
    ]
  }, generalUploads, {
    video: { id: '40000000-0000-4000-8000-000000000001', kind: 'video', name: 'cesto.mp4' },
    videoCover: { id: '40000000-0000-4000-8000-000000000002', kind: 'image', name: 'capa.jpg' },
    variationUploads: [var1Uploads, var2Uploads]
  });

  const prod = st.market.find(m => m.id === saved.id);
  assert.equal(prod.photos.length, 8);
  assert.equal(prod.mediaQuality, 'original');
  assert.equal(prod.video.id, '40000000-0000-4000-8000-000000000001');
  assert.equal(prod.video.coverId, '40000000-0000-4000-8000-000000000002');
  assert.equal(prod.variations.length, 2);
  assert.equal(prod.variations[0].photos.length, 5);
  assert.equal(prod.stock, 7, 'Estoque total deve somar variações (4 + 3 = 7)');

  // Verifica autorização de mídia (foto geral, foto de variação, vídeo e capa)
  const buyerMe = { id: st.accounts[1].id, role: 'member' };
  assert.ok(marketMedia(st, buyerMe, generalUploads[7].id));
  assert.ok(marketMedia(st, buyerMe, var1Uploads[4].id));
  assert.ok(marketMedia(st, buyerMe, '40000000-0000-4000-8000-000000000001'));
  assert.ok(marketMedia(st, buyerMe, '40000000-0000-4000-8000-000000000002'));
});

test('§4, §7, §8, §9 Pixels, cadastro do comprador, compra individual sem esvaziar carrinho e relatório de vendas', () => {
  const st = makeState();
  const seller = st.accounts[0];
  const buyer = st.accounts[1];
  const admin = st.accounts[2];
  const { pageId } = pageAction(st, seller, { action: 'page_create', name: 'Loja Floresta', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId });
  marketStoreAction(st, seller, { action: 'market_store_apply', pageId, fullName: seller.name, city: 'Manaus', uf: 'AM', category: 'Artesanato', activityDescription: 'Arte indigena' });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId, decision: 'aprovar' });

  // §7 Pixels e eventos
  marketStoreAction(st, seller, {
    action: 'market_store_pixels_save',
    pageId,
    enabled: true,
    metaPixelId: '123456789012345',
    ga4MeasurementId: 'G-ETNIAS2026',
    gtmId: 'GTM-ETN1234',
    tiktokPixelId: 'TTPIXEL12345'
  });
  marketStoreAction(st, buyer, { action: 'market_track_event', event: 'PageView', pageId });
  marketStoreAction(st, buyer, { action: 'market_track_event', event: 'ProductView', pageId, detail: 'Cesto' });
  marketStoreAction(st, buyer, { action: 'market_track_event', event: 'Checkout', pageId, valueCents: 10000 });

  // Cria 2 produtos (um com variações)
  const p1 = marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save', pageId, title: 'Colar A', description: 'Colar de sementes', price: 'R$ 100,00', priceCents: 10000, category: 'Artesanato',
    variations: [{ color: 'Preto', size: 'U', priceCents: 10000, stock: 5 }, { color: 'Vermelho', size: 'U', priceCents: 12000, stock: 2 }]
  }, [{ id: '50000000-0000-4000-8000-000000000001', kind: 'image', name: 'c1.jpg' }]);
  const p2 = marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save', pageId, title: 'Cesto B', description: 'Cesto natural', price: 'R$ 200,00', priceCents: 20000, stock: 5, category: 'Artesanato'
  }, [{ id: '50000000-0000-4000-8000-000000000002', kind: 'image', name: 'c2.jpg' }]);

  const prod1 = st.market.find(m => m.id === p1.id);
  const varPreto = prod1.variations[0];
  const varVermelho = prod1.variations[1];

  // Adiciona p1 (Preto) e p2 ao carrinho
  marketStoreAction(st, buyer, { action: 'market_cart_set', productId: p1.id, variationId: varPreto.id, qty: 1 });
  marketStoreAction(st, buyer, { action: 'market_cart_set', productId: p2.id, qty: 1 });
  assert.equal(st.marketCarts[buyer.id].length, 2);

  // §8 Validação: sem dados do comprador deve falhar
  assert.throws(() => marketStoreAction(st, buyer, {
    action: 'market_order_create',
    directItem: { productId: p1.id, variationId: varVermelho.id, qty: 1 },
    buyerInfo: { fullName: 'Sem CEP' }
  }), /CEP/i);

  // §9 Compra individual direta (directItem) de p1 (Vermelho) NÃO mexe no carrinho!
  const directRes = marketStoreAction(st, buyer, {
    action: 'market_order_create',
    directItem: { productId: p1.id, variationId: varVermelho.id, qty: 1 },
    paymentMethod: 'teste_pix',
    buyerInfo: VALID_BUYER
  });
  assert.equal(directRes.orders.length, 1);
  assert.equal(directRes.orders[0].totalCents, 12000);
  assert.equal(directRes.orders[0].items[0].variationLabel, 'Vermelho · U');
  assert.equal(st.marketCarts[buyer.id].length, 2, 'Carrinho deve permanecer intacto após compra individual direta');
  assert.equal(varVermelho.stock, 1, 'Estoque da variação comprada deve diminuir');

  // §9 Compra parcial do carrinho (selectedKeys: somente p1 Preto) mantém p2 salvo no carrinho!
  const selRes = marketStoreAction(st, buyer, {
    action: 'market_order_create',
    selectedKeys: [`${p1.id}::${varPreto.id}`],
    paymentMethod: 'teste_cartao',
    buyerInfo: VALID_BUYER
  });
  assert.equal(selRes.orders.length, 1);
  assert.equal(st.marketCarts[buyer.id].length, 1, 'Item não selecionado (p2) deve permanecer salvo no carrinho');
  assert.equal(st.marketCarts[buyer.id][0].productId, p2.id);

  // §4 Relatório de vendas do vendedor + notificação com link direto para ?tab=vendas&pedido=
  const sellerHub = marketHubView(st, { id: seller.id });
  assert.equal(sellerHub.sellerReport.ordersCount, 2);
  assert.equal(sellerHub.sellerReport.totalRevenueCents, 22000);
  assert.equal(sellerHub.sellerReport.orders[0].buyerInfo.cep, '69000-000');
  assert.equal(sellerHub.sellerReport.orders[0].buyerInfo.cpf, '123.456.789-01');
  assert.equal(sellerHub.myStores[0].analytics.purchases, 2);
  assert.equal(sellerHub.myStores[0].analytics.pageViews, 1);
  assert.ok(st.marketNotices.some(n => n.userId === seller.id && n.href.includes('/mercado/?tab=vendas&pedido=')));
});

test('Estoque automático: sai da vitrine ao zerar, estorna no cancelamento, pausa, duplica e calcula métricas', () => {
  const st = makeState();
  const seller = st.accounts[0];
  const buyer = st.accounts[1];
  const admin = st.accounts[2];
  const { pageId } = pageAction(st, seller, { action: 'page_create', name: 'Loja Raiz Viva', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId });
  marketStoreAction(st, seller, { action: 'market_store_apply', pageId, fullName: seller.name, city: 'Manaus', uf: 'AM', category: 'Artesanato', activityDescription: 'Arte indigena' });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId, decision: 'aprovar' });

  // Produto com 1 unidade em estoque
  const saved = marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save',
    pageId,
    title: 'Arco Cerimonial Único',
    description: 'Peça única artesanal',
    price: 'R$ 250,00',
    priceCents: 25000,
    stock: 1,
    lowStockThreshold: 2,
    category: 'Artesanato'
  }, [{ id: '60000000-0000-4000-8000-000000000001', kind: 'image', name: 'arco.jpg' }]);

  // Antes da venda: aparece na vitrine do Mercado, na lista pública e na Página para o comprador
  assert.ok(marketHubView(st, { id: buyer.id }).catalog.some(p => p.id === saved.id), 'Produto com estoque 1 deve aparecer no Mercado');
  assert.ok(pageView(st, { id: buyer.id, role: 'member' }, pageId).products.some(p => p.id === saved.id), 'Produto com estoque 1 deve aparecer na aba Loja para visitantes');
  assert.ok(marketList(st, { id: buyer.id, role: 'member' }).some(p => p.id === saved.id));

  // Visualizações e interações (do comprador contam; do vendedor não infla views)
  marketStoreAction(st, buyer, { action: 'market_track_event', event: 'ProductView', pageId, productId: saved.id });
  marketStoreAction(st, seller, { action: 'market_track_event', event: 'ProductView', pageId, productId: saved.id });
  marketStoreAction(st, buyer, { action: 'market_like_toggle', productId: saved.id });
  marketStoreAction(st, buyer, { action: 'market_interest_toggle', productId: saved.id });

  // Comprador adquire a última unidade
  const orderRes = marketStoreAction(st, buyer, {
    action: 'market_order_create',
    directItem: { productId: saved.id, qty: 1 },
    paymentMethod: 'combinar_loja',
    buyerInfo: VALID_BUYER
  });
  const orderId = orderRes.orders[0].id;

  // Ao chegar em 0: sai AUTOMATICAMENTE da vitrine pública (Mercado e Página), mas segue visível ao dono!
  assert.equal(marketHubView(st, { id: buyer.id }).catalog.some(p => p.id === saved.id), false, 'Produto esgotado deve sair do Mercado');
  assert.equal(pageView(st, { id: buyer.id, role: 'member' }, pageId).products.some(p => p.id === saved.id), false, 'Produto esgotado deve sair da Loja pública');
  assert.equal(marketList(st, { id: buyer.id, role: 'member' }).some(p => p.id === saved.id), false, 'Produto esgotado deve sair de marketList');

  const ownerPage = pageView(st, { id: seller.id, role: 'member' }, pageId);
  const ownerProd = ownerPage.products.find(p => p.id === saved.id);
  assert.ok(ownerProd, 'Dono da loja deve continuar vendo o produto esgotado no painel');
  assert.equal(ownerProd.stock, 0);
  assert.equal(ownerProd.inStorefront, false);
  assert.equal(ownerProd.metrics.views, 1);
  assert.equal(ownerProd.metrics.likes, 1);
  assert.equal(ownerProd.metrics.favorites, 1);
  assert.equal(ownerProd.metrics.soldQty, 1);
  assert.equal(ownerProd.metrics.revenueCents, 25000);
  assert.ok(ownerProd.stockHistory.some(h => h.delta === -1), 'Movimentação de venda deve estar registrada');
  assert.ok(st.marketNotices.some(n => n.userId === seller.id && /esgotado/i.test(n.title)), 'Dono deve receber aviso de produto esgotado no Maracá');

  // Cancelamento do pedido devolve o estoque automaticamente (com idempotência) e recoloca o produto na vitrine!
  marketStoreAction(st, seller, { action: 'market_order_status', orderId, status: 'cancelado' });
  marketStoreAction(st, seller, { action: 'market_order_status', orderId, status: 'cancelado' }); // 2a vez não pode duplicar!
  const restored = st.market.find(m => m.id === saved.id);
  assert.equal(restored.stock, 1, 'Cancelamento deve devolver exatamente 1 unidade sem duplicar');
  assert.ok(marketHubView(st, { id: buyer.id }).catalog.some(p => p.id === saved.id), 'Produto deve voltar à vitrine após devolução do estoque');

  // Controle rápido: comprador não pode ajustar estoque nem duplicar (403)
  assert.throws(() => marketStoreAction(st, buyer, { action: 'market_product_stock', productId: saved.id, delta: 5 }), /equipe da loja/i);
  assert.throws(() => marketStoreAction(st, buyer, { action: 'market_product_duplicate', productId: saved.id }), /equipe da loja/i);

  // Dono pausa o produto em 1 clique -> sai da vitrine e bloqueia compra/carrinho
  marketStoreAction(st, seller, { action: 'market_product_stock', productId: saved.id, available: false });
  assert.equal(marketHubView(st, { id: buyer.id }).catalog.some(p => p.id === saved.id), false, 'Produto pausado deve sair da vitrine');
  assert.throws(() => marketStoreAction(st, buyer, { action: 'market_cart_set', productId: saved.id, qty: 1 }), /pausado/i);

  // Dono reativa e repõe +4 unidades via ajuste rápido
  const stockUp = marketStoreAction(st, seller, { action: 'market_product_stock', productId: saved.id, available: true, delta: 4 });
  assert.equal(stockUp.product.stock, 5);
  assert.equal(stockUp.product.inStorefront, true);

  // Dono duplica produto (criado pausado) e exclui cópia sem apagar a foto do original!
  const dup = marketStoreAction(st, seller, { action: 'market_product_duplicate', productId: saved.id });
  const copyProd = st.market.find(m => m.id === dup.productId);
  assert.ok(copyProd);
  assert.equal(copyProd.available, false, 'Produto duplicado nasce pausado para revisão');
  assert.equal(copyProd.stock, 5);
  const delRes = marketAction(st, { id: seller.id, role: 'member' }, { action: 'market_delete', id: copyProd.id });
  assert.equal(delRes.removedIds.length, 0, 'Excluir cópia não deve apagar mídia ainda usada pelo produto original');
});

test('Exclusão segura de loja: bloqueia com pedido em andamento, preserva histórico e suporta excluir só loja ou Página inteira', () => {
  const st = makeState();
  const seller = st.accounts[0];
  const buyer = st.accounts[1];
  const admin = st.accounts[2];

  // Cria Loja 1 (excluir somente a loja, preservando a Página)
  const { pageId: p1Id } = pageAction(st, seller, { action: 'page_create', name: 'Loja Temporária', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId: p1Id });
  marketStoreAction(st, seller, { action: 'market_store_apply', pageId: p1Id, fullName: seller.name, city: 'Manaus', uf: 'AM', category: 'Artesanato', activityDescription: 'Arte indígena' });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId: p1Id, decision: 'aprovar' });

  const prod1 = marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save',
    pageId: p1Id,
    title: 'Colar de Tucumã',
    description: 'Colar artesanal',
    price: 'R$ 90,00',
    priceCents: 9000,
    stock: 5,
    category: 'Artesanato'
  }, [{ id: '70000000-0000-4000-8000-000000000001', kind: 'image', name: 'tucuma.jpg' }]);

  // Cria campanha e coloca produto no carrinho do comprador
  marketStoreAction(st, seller, { action: 'market_campaign_create', pageId: p1Id, productId: prod1.id, days: 7, budget: '50,00' });
  marketStoreAction(st, buyer, { action: 'market_cart_set', productId: prod1.id, qty: 1 });

  // Cria pedido e avança para "pago" (em andamento -> deve bloquear exclusão!)
  const ordRes = marketStoreAction(st, buyer, {
    action: 'market_order_create',
    directItem: { productId: prod1.id, qty: 1 },
    paymentMethod: 'combinar_loja',
    buyerInfo: VALID_BUYER
  });
  const orderId = ordRes.orders[0].id;
  marketStoreAction(st, seller, { action: 'market_order_status', orderId, status: 'pago' });

  // 1) Comprador (não-proprietário) não pode excluir loja (403)
  assert.throws(() => marketStoreAction(st, buyer, { action: 'market_store_delete', pageId: p1Id }), /proprietário da página ou um administrador/i);

  // 2) Com pedido em andamento ("pago"), tanto exclusão de loja quanto exclusão da página e exclusão pela Maloca são bloqueadas (409)
  assert.throws(() => marketStoreAction(st, seller, { action: 'market_store_delete', pageId: p1Id }), /pedido\(s\) em andamento/i);
  assert.throws(() => pageAction(st, seller, { action: 'page_delete', pageId: p1Id }), /pedido\(s\) em andamento/i);
  assert.throws(() => marketAdminAction(st, admin, { action: 'market_admin_store_delete', pageId: p1Id, reason: 'Teste bloqueio' }), /pedido\(s\) em andamento/i);

  // 3) Após pedido concluído ("entregue"), proprietário pode excluir apenas a loja mantendo a Página institucional
  marketStoreAction(st, seller, { action: 'market_order_status', orderId, status: 'entregue' });
  const delOnlyStore = marketStoreAction(st, seller, { action: 'market_store_delete', pageId: p1Id, deletePage: false });
  assert.equal(delOnlyStore.deleted, true);
  assert.equal(delOnlyStore.deletePage, false);
  assert.equal(delOnlyStore.removedProducts, 1);
  assert.ok(delOnlyStore.removedIds.includes('70000000-0000-4000-8000-000000000001'));

  const pg1 = st.pages.find(p => p.id === p1Id);
  assert.ok(pg1, 'Página institucional deve ser preservada quando deletePage=false');
  assert.equal(pg1.shopEnabled, false);
  assert.equal(pg1.store, undefined);
  assert.equal(st.market.filter(m => m.pageId === p1Id).length, 0, 'Produtos da loja devem ser removidos');
  assert.equal(st.marketCarts[buyer.id].length, 0, 'Itens da loja excluída devem sair do carrinho');
  assert.equal(st.marketOrders.length, 1, 'Histórico de pedidos deve ser preservado');
  assert.equal(st.marketCampaigns.find(c => c.pageId === p1Id).status, 'encerrada', 'Campanhas da loja devem ser encerradas');
  assert.ok(st.marketAudit.some(a => a.action === 'store_deleted'), 'Auditoria de exclusão deve ser registrada');

  // 4) Loja 2: excluir loja + Página inteira (deletePage: true)
  const { pageId: p2Id } = pageAction(st, seller, { action: 'page_create', name: 'Loja Completa Apagar', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId: p2Id });
  marketStoreAction(st, seller, { action: 'market_store_apply', pageId: p2Id, fullName: seller.name, city: 'Manaus', uf: 'AM', category: 'Artesanato', activityDescription: 'Arte indígena' });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId: p2Id, decision: 'aprovar' });
  marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save', pageId: p2Id, title: 'Bracelete', description: 'Bracelete de miçanga', price: 'R$ 60,00', priceCents: 6000, stock: 3, category: 'Artesanato'
  }, [{ id: '70000000-0000-4000-8000-000000000002', kind: 'image', name: 'brac.jpg' }]);

  const delWithPage = marketStoreAction(st, seller, { action: 'market_store_delete', pageId: p2Id, deletePage: true });
  assert.equal(delWithPage.deleted, true);
  assert.equal(delWithPage.deletePage, true);
  assert.equal(delWithPage.removedProducts, 1);
  assert.equal(st.pages.some(p => p.id === p2Id), false, 'Página deve ser removida quando deletePage=true');
  assert.equal(st.market.filter(m => m.pageId === p2Id).length, 0);

  // 5) Loja 3: exclusão administrativa pela Maloca (exige motivo, preserva Página e notifica proprietário)
  const { pageId: p3Id } = pageAction(st, seller, { action: 'page_create', name: 'Loja Maloca Remove', category: 'Loja e empreendimento', shopEnabled: true });
  opyPagesAdminAction(st, admin, { action: 'opy_page_approve', pageId: p3Id });
  marketStoreAction(st, seller, { action: 'market_store_apply', pageId: p3Id, fullName: seller.name, city: 'Manaus', uf: 'AM', category: 'Artesanato', activityDescription: 'Arte indígena' });
  marketAdminAction(st, admin, { action: 'market_admin_store_decide', pageId: p3Id, decision: 'aprovar' });
  marketAction(st, { id: seller.id, role: 'member' }, {
    action: 'market_save', pageId: p3Id, title: 'Maracá', description: 'Maracá artesanal', price: 'R$ 120,00', priceCents: 12000, stock: 2, category: 'Artesanato'
  }, [{ id: '70000000-0000-4000-8000-000000000003', kind: 'image', name: 'maraca.jpg' }]);

  assert.throws(() => marketAdminAction(st, admin, { action: 'market_admin_store_delete', pageId: p3Id, reason: '' }), /motivo da exclusão da loja/i);
  const admDel = marketAdminAction(st, admin, { action: 'market_admin_store_delete', pageId: p3Id, reason: 'Solicitação do lojista via suporte' });
  assert.equal(admDel.deleted, true);
  assert.equal(admDel.removedProducts, 1);
  const pg3 = st.pages.find(p => p.id === p3Id);
  assert.ok(pg3, 'Exclusão pela Maloca deve preservar a Página institucional');
  assert.equal(pg3.shopEnabled, false);
  assert.equal(pg3.store, undefined);
  assert.ok(st.marketNotices.some(n => n.userId === seller.id && /excluída pela administração/i.test(n.title)), 'Proprietário deve ser notificado no Maracá');
});
