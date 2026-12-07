import test from 'node:test';
import assert from 'node:assert/strict';
import { pageAction } from '../../preview/server/pages.mjs';
import { opyPagesAdminAction } from '../../preview/server/opy-pages-admin.mjs';
import { marketAction, marketMedia, MAX_MARKET_PHOTOS, MAX_VARIATION_PHOTOS } from '../../preview/server/mercado.mjs';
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
