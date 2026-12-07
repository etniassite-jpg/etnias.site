// Controle de estoque, visibilidade na vitrine, movimentações e métricas por produto do Mercado.
import { randomUUID } from 'node:crypto';

export const DEFAULT_LOW_STOCK_THRESHOLD = 2;
const MAX_STOCK_HISTORY = 40;

export function effectiveStockOf(prod) {
  if (!prod) return 0;
  if (Array.isArray(prod.variations) && prod.variations.length) {
    return prod.variations.reduce((s, v) => s + Math.max(0, Number(v?.stock) || 0), 0);
  }
  return Number.isInteger(prod.stock) ? Math.max(0, prod.stock) : 10;
}

export function lowStockThresholdOf(prod) {
  const n = Number(prod?.lowStockThreshold);
  return Number.isInteger(n) && n >= 0 && n <= 999 ? n : DEFAULT_LOW_STOCK_THRESHOLD;
}

export function isProductInStorefront(prod) {
  if (!prod || prod.suspended) return false;
  if (prod.available === false) return false;
  return effectiveStockOf(prod) > 0;
}

export function recordStockMovement(prod, entry, now = Date.now()) {
  if (!prod) return null;
  prod.stockHistory ||= [];
  const item = {
    id: randomUUID(),
    at: now,
    delta: Math.trunc(Number(entry?.delta) || 0),
    after: Math.max(0, Math.trunc(Number(entry?.after ?? effectiveStockOf(prod)))),
    reason: String(entry?.reason || 'Atualização de estoque').slice(0, 140),
    orderId: String(entry?.orderId || '').slice(0, 64),
    variationId: String(entry?.variationId || '').slice(0, 64),
    variationLabel: String(entry?.variationLabel || '').slice(0, 80),
    byName: String(entry?.byName || '').slice(0, 80)
  };
  prod.stockHistory.push(item);
  if (prod.stockHistory.length > MAX_STOCK_HISTORY) {
    prod.stockHistory = prod.stockHistory.slice(-MAX_STOCK_HISTORY);
  }
  return item;
}

function pushStockNotice(state, userId, title, body, href, now) {
  if (!state || !userId) return;
  state.marketNotices ||= [];
  state.marketNotices.push({
    id: randomUUID(),
    userId,
    title,
    body,
    href: href || '/paginas/',
    createdAt: now
  });
  if (state.marketNotices.length > 500) {
    state.marketNotices = state.marketNotices.slice(-500);
  }
}

export function deductItemsStock(state, { items = [], orderId = '', buyerName = '', pageId = '', sellerId = '', now = Date.now() }) {
  const changed = [];
  const storeHref = pageId ? `/paginas/?p=${encodeURIComponent(pageId)}#loja` : '/paginas/';

  for (const line of items) {
    const prod = (state.market || []).find(m => m.id === line.productId);
    if (!prod) continue;
    const prevTotal = effectiveStockOf(prod);
    const qty = Math.max(1, Math.trunc(Number(line.qty) || 1));

    if (line.variationId && Array.isArray(prod.variations) && prod.variations.length) {
      const v = prod.variations.find(x => x.id === line.variationId);
      if (v) v.stock = Math.max(0, Number(v.stock || 0) - qty);
      prod.stock = prod.variations.reduce((s, x) => s + Math.max(0, Number(x.stock) || 0), 0);
    } else {
      const cur = Number.isInteger(prod.stock) ? prod.stock : 10;
      prod.stock = Math.max(0, cur - qty);
    }
    prod.updatedAt = now;

    recordStockMovement(prod, {
      delta: -qty,
      after: prod.stock,
      reason: `Venda #${String(orderId || '').slice(0, 8)}${buyerName ? ` · ${buyerName}` : ''}`,
      orderId,
      variationId: line.variationId || '',
      variationLabel: line.variationLabel || '',
      byName: buyerName || 'Comprador'
    }, now);

    const targetSeller = prod.sellerId || sellerId;
    const threshold = lowStockThresholdOf(prod);
    if (prevTotal > 0 && prod.stock === 0) {
      pushStockNotice(
        state,
        targetSeller,
        'Produto esgotado — saiu da vitrine',
        `"${prod.title}" chegou a 0 unidade(s) e foi retirado automaticamente da vitrine do Mercado. Repõe o estoque em Minha Loja para voltar a vender.`,
        storeHref,
        now
      );
    } else if (prod.stock > 0 && prod.stock <= threshold && prevTotal > prod.stock) {
      pushStockNotice(
        state,
        targetSeller,
        'Estoque baixo na sua loja',
        `"${prod.title}"${line.variationLabel ? ` (${line.variationLabel})` : ''} restam apenas ${prod.stock} unidade(s) em estoque.`,
        storeHref,
        now
      );
    }

    changed.push({ productId: prod.id, prevStock: prevTotal, stock: prod.stock });
  }
  return changed;
}

export function restoreOrderStock(state, order, reason = 'Pedido cancelado', now = Date.now()) {
  if (!state || !order || order.stockRestored) return { restored: false, items: [] };
  const items = Array.isArray(order.items) ? order.items : [];
  const restoredItems = [];
  const storeHref = order.pageId ? `/paginas/?p=${encodeURIComponent(order.pageId)}#loja` : '/paginas/';

  for (const line of items) {
    const prod = (state.market || []).find(m => m.id === line.productId);
    if (!prod) continue;
    const qty = Math.max(1, Math.trunc(Number(line.qty) || 1));
    const prevTotal = effectiveStockOf(prod);

    if (line.variationId && Array.isArray(prod.variations) && prod.variations.length) {
      const v = prod.variations.find(x => x.id === line.variationId);
      if (v) v.stock = Math.min(99999, Math.max(0, Number(v.stock || 0)) + qty);
      prod.stock = prod.variations.reduce((s, x) => s + Math.max(0, Number(x.stock) || 0), 0);
    } else {
      const cur = Number.isInteger(prod.stock) ? Math.max(0, prod.stock) : 0;
      prod.stock = Math.min(99999, cur + qty);
    }
    prod.updatedAt = now;

    recordStockMovement(prod, {
      delta: qty,
      after: prod.stock,
      reason: `${reason} (#${String(order.id || '').slice(0, 8)})`,
      orderId: order.id || '',
      variationId: line.variationId || '',
      variationLabel: line.variationLabel || '',
      byName: 'Sistema'
    }, now);

    if (prevTotal === 0 && prod.stock > 0 && prod.available !== false && !prod.suspended) {
      pushStockNotice(
        state,
        prod.sellerId || order.sellerId,
        'Estoque devolvido — produto voltou à vitrine',
        `"${prod.title}" recebeu +${qty} unidade(s) (${reason}) e voltou automaticamente para a vitrine.`,
        storeHref,
        now
      );
    }
    restoredItems.push({ productId: prod.id, qty, stock: prod.stock });
  }

  order.stockRestored = true;
  order.stockRestoredAt = now;
  return { restored: true, items: restoredItems };
}

export function buildProductMetricsMap(state, productIds = null) {
  const idSet = productIds ? new Set(productIds) : null;
  const likesCount = new Map();
  const favsCount = new Map();
  const salesMap = new Map();

  for (const arr of Object.values(state.marketLikes || {})) {
    if (!Array.isArray(arr)) continue;
    for (const pid of arr) {
      if (idSet && !idSet.has(pid)) continue;
      likesCount.set(pid, (likesCount.get(pid) || 0) + 1);
    }
  }
  for (const arr of Object.values(state.marketInterests || {})) {
    if (!Array.isArray(arr)) continue;
    for (const pid of arr) {
      if (idSet && !idSet.has(pid)) continue;
      favsCount.set(pid, (favsCount.get(pid) || 0) + 1);
    }
  }
  for (const ord of (state.marketOrders || [])) {
    if (ord.status === 'cancelado') continue;
    for (const it of (ord.items || [])) {
      if (idSet && !idSet.has(it.productId)) continue;
      const cur = salesMap.get(it.productId) || { soldQty: 0, revenueCents: 0 };
      cur.soldQty += Math.max(0, Number(it.qty) || 0);
      cur.revenueCents += Math.max(0, Number(it.lineCents) || 0);
      salesMap.set(it.productId, cur);
    }
  }

  const out = new Map();
  for (const m of (state.market || [])) {
    if (idSet && !idSet.has(m.id)) continue;
    const s = salesMap.get(m.id) || { soldQty: 0, revenueCents: 0 };
    out.set(m.id, {
      views: Math.max(0, Number(m.views || 0)),
      likes: likesCount.get(m.id) || 0,
      favorites: favsCount.get(m.id) || 0,
      soldQty: s.soldQty,
      revenueCents: s.revenueCents
    });
  }
  return out;
}
