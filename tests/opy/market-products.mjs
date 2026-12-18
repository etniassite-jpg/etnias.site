import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { marketAction, marketDetail, MAX_MARKET_PHOTOS } from '../../preview/server/mercado.mjs';
import { marketHubView } from '../../preview/server/market-admin.mjs';

function makeState() {
  const sellerId = '11111111-1111-4111-8111-111111111111';
  const buyerId = '22222222-2222-4222-8222-222222222222';
  const pageId = '33333333-3333-4333-8333-333333333333';
  return {
    accounts: [
      { id: sellerId, name: 'Lojista OPY', username: 'lojista', role: 'member' },
      { id: buyerId, name: 'Compradora OPY', username: 'compradora', role: 'member' }
    ],
    pages: [
      {
        id: pageId,
        name: 'Loja Arumã',
        ownerId: sellerId,
        ownerKey: `id:${sellerId}`,
        status: 'aprovada',
        shopEnabled: true,
        store: { commercialStatus: 'aprovada' },
        roles: {}
      }
    ],
    market: [],
    marketCarts: {},
    marketOrders: [],
    marketLikes: {},
    marketInterests: {}
  };
}

// UTAC 037: o teto passou de 5 para 10 fotos (mercado.mjs:17, MEGA-UTAC4); o teste segue o valor exportado.
describe('Mercado — Produtos com até MAX_MARKET_PHOTOS fotos, preço promocional e disponibilidade', () => {
  it('aceita de 1 a MAX_MARKET_PHOTOS fotos, rejeita uma a mais e reordena foto principal', () => {
    assert.equal(MAX_MARKET_PHOTOS, 10);
    const state = makeState();
    const seller = state.accounts[0];
    const buyer = state.accounts[1];
    const pageId = state.pages[0].id;

    const mkUploads = n => Array.from({ length: n }, (_, i) => ({ id: `00000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`, kind: 'image', name: `f${i + 1}.webp` }));

    // Rejeita MAX_MARKET_PHOTOS + 1 fotos
    assert.throws(() => marketAction(state, seller, {
      action: 'market_save',
      pageId,
      title: 'Cesto Grande',
      description: 'Cesto trançado à mão.',
      category: 'Artesanato',
      priceCents: 15000,
      stock: 5
    }, mkUploads(MAX_MARKET_PHOTOS + 1)), /até 10 fotos/i);

    // Aceita 5 fotos + preço promocional + extraInfo
    const created = marketAction(state, seller, {
      action: 'market_save',
      pageId,
      title: 'Cesto Grande',
      description: 'Cesto trançado à mão.',
      extraInfo: 'Diâmetro 40cm · Fibra natural',
      category: 'Artesanato',
      priceCents: 15000,
      promoPriceCents: 12000,
      available: true,
      stock: 5,
      mainIndex: 2
    }, mkUploads(5));

    const detail = marketDetail(state, buyer, created.id);
    assert.equal(detail.item.images.length, 5);
    assert.ok(detail.item.images[0].endsWith('000000000003'));
    assert.equal(detail.item.promoPriceCents, 12000);
    assert.equal(detail.item.extraInfo, 'Diâmetro 40cm · Fibra natural');

    const hub = marketHubView(state, buyer);
    assert.equal(hub.catalog.length, 1);
    assert.equal(hub.catalog[0].effectivePriceCents, 12000);
    assert.equal(hub.catalog[0].available, true);

    // Edição mantendo 2 fotos em ordem invertida e marcando indisponível
    marketAction(state, seller, {
      action: 'market_save',
      id: created.id,
      pageId,
      title: 'Cesto Grande',
      description: 'Cesto trançado à mão.',
      category: 'Artesanato',
      priceCents: 15000,
      available: false,
      keepPhotos: ['00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001']
    }, []);

    // UTAC 037: produto indisponível agora sai da vitrine do hub (estoque automático); a reordenação confere-se no detalhe.
    const hubAfter = marketHubView(state, buyer);
    assert.equal(hubAfter.catalog.length, 0, 'indisponível sai da vitrine');
    const detailAfter = marketDetail(state, buyer, created.id);
    assert.equal(detailAfter.item.images.length, 2);
    assert.ok(detailAfter.item.images[0].endsWith('000000000005'), 'foto escolhida passa a ser a principal');
    assert.equal(detailAfter.item.available, false);
  });
});
