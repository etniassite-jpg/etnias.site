// Mercado: anúncios dos membros (sem carrinho nem pagamento; o preço é texto livre e a conversa segue pelo chat).
// Quem anuncia edita e remove os seus; a equipe remove qualquer um (fica no registro da gestão).
// Avaliações: nota de 1 a 5 e comentário curto, uma por conta por anúncio (editável); quem vende não avalia o próprio.
// Bloqueio ou conta desativada escondem o anúncio e as avaliações dessa pessoa, como nas áreas do 1.0.
// Ciclo de vida (MEGA-UTAC4): todo anúncio vale 30 dias (expiresAt). Estados: ativo, vendido (o vendedor marca com
// market_sold) e expirado (prazo vencido; só quem anunciou e a equipe ainda o veem). Salvar um anúncio expirado
// republica por mais 30 dias. Sem teto global: o limite é por conta (ativos e total guardado).
import { randomUUID } from 'node:crypto';
import { profileAccess } from './account.mjs';
import { log } from './admin.mjs';
import { canPostAsPage, pageAvatar } from './pages.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';
import { activeMarketCategories, ensureMarketConfig, isStoreCommerciallyApproved } from './market-admin.mjs';
import { effectiveStockOf, isProductInStorefront, lowStockThresholdOf, recordStockMovement } from './market-stock.mjs';
import { upsertProductPackage, getProductPackage, getPackagesMap } from './shipping.mjs';
import { localDataDir } from './store.mjs';

export const marketActions = ['market_save', 'market_delete', 'market_review', 'market_sold'];
export const MARKET_CATEGORIES = ['Artesanato', 'Arte e grafismo', 'Alimentos', 'Livros e música', 'Serviços', 'Outros'];
export const MAX_MARKET_PHOTOS = 10;
export const MAX_MARKET_VARIATIONS = 15;
export const MAX_VARIATION_PHOTOS = 5;
const MAX_LISTINGS = 2000, MAX_PER_SELLER = 30;
export const MARKET_TTL_MS = 30 * 864e5;
// Por conta: até 30 anúncios ativos e até 100 guardados (ativos + vendidos + expirados), para o arquivo do banco não crescer sem fim.
export const MAX_ACTIVE_PER_SELLER = 30, MAX_STORED_PER_SELLER = 100;
function fail(status, message) { throw Object.assign(new Error(message), { status }); }
function text(value, max, label, required = true) {
  if (value != null && typeof value !== 'string') fail(400, `Confira o campo ${label}.`);
  const v = (value || '').trim();
  if (required && !v) fail(400, `Preencha o campo ${label}.`);
  if (v.length > max) fail(400, `O campo ${label} aceita até ${max} caracteres.`);
  return v;
}
const listOf = state => (state.market ||= []);
const isStaff = me => me.role === 'admin' || me.role === 'moderator';
// Anúncios gravados antes do MEGA-UTAC4 não têm expiresAt: valem 30 dias a partir da última edição.
const expiresOf = x => Number(x.expiresAt) || (Number(x.updatedAt || x.createdAt) || 0) + MARKET_TTL_MS;
export const marketStatus = (x, now = Date.now()) => x.soldAt ? 'vendido' : expiresOf(x) <= now ? 'expirado' : 'ativo';
// Marca como "expirado" o que venceu. Chamado dentro da transação de escrita (o estado gravado acompanha a leitura).
export function settleMarket(state, now = Date.now()) {
  let changed = 0;
  for (const x of listOf(state)) if (!x.soldAt && !x.expiredAt && expiresOf(x) <= now) { x.expiredAt = now; x.status = 'expirado'; changed++; }
  return changed;
}
const canSeeHidden = (me, x) => x.sellerId === me.id || isStaff(me);
const pageOfListing = (state, x) => x.pageId ? (state.pages || []).find(p => p.id === x.pageId) : null;
const visible = (state, me, x) => {
  if (marketStatus(x) === 'expirado' && !canSeeHidden(me, x)) return false;
  if (x.suspended && x.sellerId !== me.id && !isStaff(me)) return false;
  if (x.pageId) {
    const pg = pageOfListing(state, x);
    if (!pg || !isPagePublic(pg)) return false;
    if (!isStoreCommerciallyApproved(pg) && x.sellerId !== me.id && !isStaff(me)) return false;
  }
  return profileAccess(state, me.id, x.sellerId) !== 'none';
};
const pageBadge = (state, x) => { const pg = pageOfListing(state, x); return pg ? { id: pg.id, name: pg.name, avatar: pageAvatar(pg), href: `/paginas/?p=${encodeURIComponent(pg.id)}` } : null; };
const photoUrl = m => `/api/media?id=${m.id}`;
const mapVideo = v => v?.id ? { id: v.id, name: v.name || 'video.mp4', url: `/api/media?id=${v.id}`, coverId: v.coverId || '', coverUrl: v.coverId ? `/api/media?id=${v.coverId}` : '' } : null;
const mapVariations = list => Array.isArray(list) ? list.map(v => ({
  id: v.id,
  label: v.label || [v.model, v.color, v.size].filter(Boolean).join(' · ') || 'Padrão',
  model: v.model || '',
  color: v.color || '',
  size: v.size || '',
  sku: v.sku || '',
  priceCents: Number(v.priceCents || 0),
  stock: Number.isInteger(v.stock) ? v.stock : 0,
  photos: (v.photos || []).map(ph => ({ id: ph.id, url: photoUrl(ph), name: ph.name || '' })),
  images: (v.photos || []).map(photoUrl)
})) : [];
function person(state, id) {
  const a = (state.accounts || []).find(x => x.id === id);
  return a ? { key: 'id:' + a.id, name: a.name, avatar: a.avatarUrl || (a.avatarId ? `/api/media?id=${a.avatarId}` : '') } : null;
}
function rating(x) {
  const all = Object.values(x.reviews || {});
  return { avg: all.length ? Math.round(all.reduce((t, r) => t + r.stars, 0) / all.length * 10) / 10 : 0, count: all.length };
}
function findVisible(state, me, id) {
  const x = typeof id === 'string' && listOf(state).find(l => l.id === id);
  if (!x || !visible(state, me, x)) fail(404, 'Este anúncio não existe mais ou não está disponível para você.');
  return x;
}
// Cartões da lista, no formato das áreas do 1.0 (o cliente usa o mesmo renderizador).
// Produtos com estoque zerado ou pausados saem automaticamente da vitrine pública (visíveis apenas para dono/equipe).
export function marketList(state, me) {
  let pkgMap = new Map();
  try { pkgMap = getPackagesMap(localDataDir()); } catch {}
  return listOf(state).filter(x => visible(state, me, x) && (isProductInStorefront(x) || x.sellerId === me.id || isStaff(me))).map(x => {
    const stock = effectiveStockOf(x);
    return {
      id: x.id, member: true, title: x.title, excerpt: x.description.replace(/\s+/g, ' ').slice(0, 180), description: x.description, category: x.category, price: x.price,
      priceCents: x.priceCents || 0, promoPriceCents: x.promoPriceCents || 0, promoPrice: x.promoPrice || '',
      available: x.available !== false && stock > 0, inStorefront: isProductInStorefront(x), stock, lowStockThreshold: lowStockThresholdOf(x), extraInfo: x.extraInfo || '', mediaQuality: x.mediaQuality || 'original',
      location: x.location, images: x.photos.map(photoUrl), video: mapVideo(x.video), variations: mapVariations(x.variations),
      shipping: pkgMap.get(x.id) || null,
      createdAt: x.createdAt, expiresAt: expiresOf(x), status: marketStatus(x), sold: marketStatus(x) === 'vendido', author: person(state, x.sellerId), page: pageBadge(state, x), rating: rating(x)
    };
  });
}
export function marketDetail(state, me, id) {
  const x = findVisible(state, me, id);
  const own = x.sellerId === me.id;
  const stock = effectiveStockOf(x);
  let shipPkg = null;
  try { shipPkg = getProductPackage({ baseDir: localDataDir(), productId: x.id }); } catch {}
  const reviews = Object.entries(x.reviews || {}).filter(([who]) => profileAccess(state, me.id, who) !== 'none')
    .map(([who, r]) => ({ ...person(state, who), stars: r.stars, text: r.text, at: r.at, own: who === me.id })).filter(r => r.key).sort((a, b) => b.at - a.at);
  return {
    item: { id: x.id, member: true, title: x.title, description: x.description, price: x.price, category: x.category, location: x.location, images: x.photos.map(photoUrl), photoIds: own ? x.photos.map(m => m.id) : [], createdAt: x.createdAt, updatedAt: x.updatedAt, expiresAt: expiresOf(x), status: marketStatus(x), sold: marketStatus(x) === 'vendido', expiresAt: expiresOf(x), status: marketStatus(x), sold: marketStatus(x) === 'vendido' },
    item: {
      id: x.id, member: true, title: x.title, description: x.description, price: x.price,
      priceCents: x.priceCents || 0, promoPriceCents: x.promoPriceCents || 0, promoPrice: x.promoPrice || '',
      available: x.available !== false && stock > 0, stock, extraInfo: x.extraInfo || '', mediaQuality: x.mediaQuality || 'original',
      category: x.category, location: x.location, pageId: x.pageId || '', page: pageBadge(state, x),
      images: x.photos.map(photoUrl), photoIds: own ? x.photos.map(m => m.id) : [],
      video: mapVideo(x.video), variations: mapVariations(x.variations),
      shipping: shipPkg,
      createdAt: x.createdAt, updatedAt: x.updatedAt, expiresAt: expiresOf(x), status: marketStatus(x), sold: marketStatus(x) === 'vendido'
    },
    author: person(state, x.sellerId), own, canRemove: own || isStaff(me), rating: rating(x), reviews, myReview: x.reviews?.[me.id] || null, categoriesFixed: MARKET_CATEGORIES, maxPhotos: MAX_MARKET_PHOTOS
  };
}
export function marketMedia(state, me, id) {
  for (const l of listOf(state)) {
    const p = (l.photos || []).find(m => m.id === id);
    if (p) return visible(state, me, l) ? p : null;
    if (l.video?.id === id) return visible(state, me, l) ? { id: l.video.id, kind: 'video', name: l.video.name || 'video.mp4' } : null;
    if (l.video?.coverId === id) return visible(state, me, l) ? { id: l.video.coverId, kind: 'image', name: 'capa.jpg' } : null;
    for (const v of (l.variations || [])) {
      const vp = (v.photos || []).find(m => m.id === id);
      if (vp) return visible(state, me, l) ? vp : null;
    }
  }
  return null;
}
// uploads: fotos novas já validadas (imagens) e salvas por community.mjs; extras: { video, videoCover, variationUploads }.
export function marketAction(state, me, body, uploads = [], extras = {}) {
  const removedIds = [];
  const now = Date.now();
  settleMarket(state, now);
  if (body.action === 'market_save') {
    const editing = body.id ? findVisible(state, me, body.id) : null;
    if (editing && editing.sellerId !== me.id) fail(403, 'Somente quem anunciou pode editar este anúncio.');
    if (!editing && listOf(state).length >= MAX_LISTINGS) fail(409, 'O Mercado atingiu o limite de anúncios deste servidor.');
    if (!editing && listOf(state).filter(x => x.sellerId === me.id).length >= MAX_PER_SELLER) fail(409, `Cada conta mantém até ${MAX_PER_SELLER} anúncios. Remova um antigo para anunciar.`);
    const allowedCategories = new Set([...MARKET_CATEGORIES, ...activeMarketCategories(state)]);
    const nowLim = Date.now();
    const mineLim = listOf(state).filter(x => x.sellerId === me.id);
    if (!editing && mineLim.length >= MAX_STORED_PER_SELLER) fail(409, `Cada conta guarda até ${MAX_STORED_PER_SELLER} anúncios (ativos, vendidos e expirados). Remova um antigo para anunciar.`);
    const reactivating = !editing || marketStatus(editing, nowLim) === 'expirado';
    if (reactivating && mineLim.filter(x => marketStatus(x, nowLim) === 'ativo').length >= MAX_ACTIVE_PER_SELLER) fail(409, `Cada conta mantém até ${MAX_ACTIVE_PER_SELLER} anúncios ativos. Marque um como vendido ou remova um para anunciar.`);
    const category = String(body.category || '');
    if (!allowedCategories.has(category)) fail(400, 'Escolha uma categoria da lista.');
    if (body.keepPhotos != null && !Array.isArray(body.keepPhotos)) fail(400, 'Confira as fotos do anúncio.');
    const keptMap = editing ? new Map(editing.photos.map(m => [m.id, m])) : new Map();
    const kept = editing ? (body.keepPhotos || []).map(id => keptMap.get(id)).filter(Boolean) : [];
    if (kept.length + uploads.length > MAX_MARKET_PHOTOS) fail(400, `Escolha até ${MAX_MARKET_PHOTOS} fotos gerais por produto (além de até ${MAX_VARIATION_PHOTOS} fotos por variação).`);
    let pageId = editing?.pageId || '';
    if (body.pageId !== undefined) {
      const pid = String(body.pageId || '').trim();
      if (pid) {
        const pg = (state.pages || []).find(p => p.id === pid);
        const acc = (state.accounts || []).find(a => a.id === me.id);
        if (!pg || !canPostAsPage(pg, acc)) fail(403, 'Só quem administra uma Página aprovada pode vincular produtos a ela.');
        if (!pg.shopEnabled) fail(400, 'Ative o modo Loja nas configurações da página antes de cadastrar produtos.');
        // Validação obrigatória no servidor (§7.1): loja sem aprovação comercial vigente não cria nem edita produtos.
        if (!isStoreCommerciallyApproved(pg)) fail(403, 'Esta loja ainda não possui autorização comercial aprovada no Mercado.');
        pageId = pg.id;
      } else pageId = '';
    } else if (editing && editing.pageId) {
      const pg = (state.pages || []).find(p => p.id === editing.pageId);
      if (!pg || !isStoreCommerciallyApproved(pg)) fail(403, 'Autorização comercial da loja pendente ou suspensa: edição comercial bloqueada.');
    }
    const cfgSettings = ensureMarketConfig(state).settings;
    const rawPriceCents = body.priceCents !== undefined ? Math.max(0, Math.round(Number(body.priceCents) || 0)) : undefined;
    const rawPromoCents = body.promoPriceCents !== undefined ? Math.max(0, Math.round(Number(body.promoPriceCents) || 0)) : (editing?.promoPriceCents ?? 0);
    const effectiveBase = rawPriceCents ?? editing?.priceCents ?? 0;
    const promoPriceCents = rawPromoCents > 0 && (!effectiveBase || rawPromoCents < effectiveBase) ? rawPromoCents : 0;
    const promoPrice = promoPriceCents > 0 ? `R$ ${(promoPriceCents / 100).toFixed(2).replace('.', ',')}` : '';
    const available = body.available !== undefined ? !!body.available : (editing?.available ?? true);
    const extraInfo = body.extraInfo !== undefined ? text(body.extraInfo, 1000, 'informações adicionais', false) : (editing?.extraInfo ?? '');
    const mediaQuality = ['original', 'hd'].includes(body.mediaQuality) ? body.mediaQuality : (editing?.mediaQuality || 'original');
    const lowStockThreshold = body.lowStockThreshold !== undefined
      ? Math.max(0, Math.min(999, Math.trunc(Number(body.lowStockThreshold) || 0)))
      : lowStockThresholdOf(editing);
    let stock = body.stock !== undefined ? Math.max(0, Math.min(99999, Math.trunc(Number(body.stock) || 0))) : (editing?.stock ?? 10);
    let combinedPhotos = [...kept, ...uploads.map(u => ({ id: u.id, kind: u.kind || 'image', name: u.name || 'foto.jpg' }))];
    if (Number.isInteger(body.mainIndex) && body.mainIndex > 0 && body.mainIndex < combinedPhotos.length) {
      const [main] = combinedPhotos.splice(body.mainIndex, 1);
      combinedPhotos.unshift(main);
    }

    // Variações de produto (modelos, cores, tamanhos) com até 5 fotos por variação (§5 e §6).
    const oldVarPhotoMap = new Map();
    for (const ov of (editing?.variations || [])) {
      for (const ph of (ov.photos || [])) oldVarPhotoMap.set(ph.id, ph);
    }
    let nextVariations = editing?.variations || [];
    if (Array.isArray(body.variations)) {
      if (body.variations.length > MAX_MARKET_VARIATIONS) fail(400, `Cadastre até ${MAX_MARKET_VARIATIONS} variações por produto.`);
      const varUploads = Array.isArray(extras.variationUploads) ? extras.variationUploads : [];
      nextVariations = body.variations.map((v, idx) => {
        const model = text(v?.model ?? '', 60, 'modelo da variação', false);
        const color = text(v?.color ?? '', 40, 'cor da variação', false);
        const size = text(v?.size ?? '', 30, 'tamanho da variação', false);
        const sku = text(v?.sku ?? '', 40, 'código SKU', false);
        const customLabel = text(v?.label ?? '', 80, 'nome da variação', false);
        const label = customLabel || [model, color, size].filter(Boolean).join(' · ');
        if (!label) fail(400, `Informe modelo, cor ou tamanho na variação ${idx + 1}.`);
        const vPrice = Math.max(0, Math.round(Number(v?.priceCents || 0)));
        const vStock = Math.max(0, Math.min(99999, Math.trunc(Number(v?.stock ?? 0))));
        const keepVarIds = Array.isArray(v?.keepPhotos) ? v.keepPhotos : [];
        const keptVar = keepVarIds.map(id => oldVarPhotoMap.get(id)).filter(Boolean);
        const addedVar = (varUploads[idx] || []).map(u => ({ id: u.id, kind: u.kind || 'image', name: u.name || 'variacao.jpg' }));
        const vPhotos = [...keptVar, ...addedVar];
        if (vPhotos.length > MAX_VARIATION_PHOTOS) fail(400, `A variação "${label}" aceita até ${MAX_VARIATION_PHOTOS} fotos.`);
        const vid = (typeof v?.id === 'string' && v.id.length >= 8 && v.id.length <= 64) ? v.id : randomUUID();
        return { id: vid, label, model, color, size, sku, priceCents: vPrice, stock: vStock, photos: vPhotos };
      });
    }
    if (nextVariations.length) {
      stock = nextVariations.reduce((s, v) => s + Math.max(0, Number(v.stock) || 0), 0);
    }

    // Vídeo do produto + capa/banner (frame automático ou upload manual) (§2).
    let nextVideo = editing?.video ? { ...editing.video } : null;
    if (body.removeVideo) {
      if (nextVideo?.id) removedIds.push(nextVideo.id);
      if (nextVideo?.coverId) removedIds.push(nextVideo.coverId);
      nextVideo = null;
    }
    if (extras.video?.id) {
      if (nextVideo?.id && nextVideo.id !== extras.video.id) removedIds.push(nextVideo.id);
      nextVideo = { id: extras.video.id, name: extras.video.name || 'produto.mp4', coverId: nextVideo?.coverId || '' };
    }
    if (nextVideo && body.removeVideoCover && !extras.videoCover?.id) {
      if (nextVideo.coverId) removedIds.push(nextVideo.coverId);
      nextVideo.coverId = '';
    }
    if (nextVideo && extras.videoCover?.id) {
      if (nextVideo.coverId && nextVideo.coverId !== extras.videoCover.id) removedIds.push(nextVideo.coverId);
      nextVideo.coverId = extras.videoCover.id;
    }

    if (!combinedPhotos.length && !nextVariations.some(v => v.photos.length) && !nextVideo?.id) {
      fail(400, 'Adicione pelo menos 1 fotografia ou vídeo do produto.');
    }

    let commissionPct = editing?.commissionPct ?? 0;
    let commissionStatus = editing?.commissionStatus ?? (commissionPct > 0 ? 'pendente' : 'nenhuma');
    if (body.commissionPct !== undefined && body.commissionPct !== '' && body.commissionPct !== null) {
      const pct = Number(body.commissionPct);
      if (!Number.isFinite(pct) || pct < 0 || pct > cfgSettings.maxCommissionPct) fail(400, `Informe uma comissão entre 0% e ${cfgSettings.maxCommissionPct}%.`);
      if (pct > 0 && pct < cfgSettings.minCommissionPct) fail(400, `A comissão mínima para divulgadores é ${cfgSettings.minCommissionPct}%.`);
      commissionPct = Math.round(pct * 10) / 10;
      commissionStatus = commissionPct > 0 ? 'pendente' : 'nenhuma';
    }
    const priceLabel = text(body.price !== undefined ? body.price : (rawPriceCents ? `R$ ${(rawPriceCents / 100).toFixed(2).replace('.', ',')}` : editing?.price || ''), 40, 'preço');
    const fields = {
      title: text(body.title, 100, 'título'), description: text(body.description, 2000, 'descrição'), price: priceLabel,
      ...(rawPriceCents !== undefined ? { priceCents: rawPriceCents } : {}),
      promoPriceCents, promoPrice, available, extraInfo, mediaQuality,
      stock, lowStockThreshold, commissionPct, commissionStatus,
      category, location: text(body.location, 80, 'cidade/UF', false), ...(pageId ? { pageId } : { pageId: '' }),
      photos: combinedPhotos,
      variations: nextVariations,
      video: nextVideo
    };
    const now = Date.now();
    const savePkg = (prodId, sellerId, pid) => {
      const sh = body.shipping && typeof body.shipping === 'object' ? body.shipping : null;
      if (!sh) return;
      const hasAny = sh.weight !== undefined || sh.height !== undefined || sh.width !== undefined || sh.length !== undefined || sh.originAddressId !== undefined || sh.isPhysical === false;
      if (!hasAny) return;
      if (sh.isPhysical === false || (Number(String(sh.weight || '').replace(',', '.')) > 0 && Number(String(sh.height || '').replace(',', '.')) > 0 && Number(String(sh.width || '').replace(',', '.')) > 0 && Number(String(sh.length || '').replace(',', '.')) > 0)) {
        upsertProductPackage({
          baseDir: localDataDir(),
          productId: prodId,
          sellerId,
          pageId: pid || '',
          pkg: sh,
          now
        });
      }
    };
    if (editing) {
      const prevStock = effectiveStockOf(editing);
      const keptVarIdsSet = new Set(nextVariations.flatMap(v => v.photos.map(ph => ph.id)));
      const otherMediaIds = new Set(
        listOf(state).filter(l => l !== editing).flatMap(l => [
          ...(l.photos || []).map(p => p.id),
          ...(l.variations || []).flatMap(v => (v.photos || []).map(p => p.id)),
          l.video?.id,
          l.video?.coverId
        ].filter(Boolean))
      );
      removedIds.push(...editing.photos.filter(m => !kept.includes(m) && !otherMediaIds.has(m.id)).map(m => m.id));
      for (const oldId of oldVarPhotoMap.keys()) if (!keptVarIdsSet.has(oldId) && !otherMediaIds.has(oldId)) removedIds.push(oldId);
      Object.assign(editing, fields, { updatedAt: now });
      // Editar um anúncio expirado o republica por mais 30 dias; vendido continua vendido.
      if (reactivating) { editing.expiresAt = now + MARKET_TTL_MS; delete editing.expiredAt; editing.status = 'ativo'; }
      if (stock !== prevStock) {
        recordStockMovement(editing, {
          delta: stock - prevStock,
          after: stock,
          reason: 'Edição do produto',
          byName: person(state, me.id)?.name || 'Lojista'
        }, now);
      }
      savePkg(editing.id, editing.sellerId, editing.pageId);
      return { id: editing.id, removedIds };
    }
    const x = { id: randomUUID(), sellerId: me.id, ...fields, status: 'ativo', expiresAt: now + MARKET_TTL_MS, views: 0, stockHistory: [], reviews: {}, createdAt: now, updatedAt: now };
    recordStockMovement(x, {
      delta: stock,
      after: stock,
      reason: 'Estoque inicial no cadastro',
      byName: person(state, me.id)?.name || 'Lojista'
    }, now);
    listOf(state).unshift(x);
    savePkg(x.id, x.sellerId, x.pageId);
    return { id: x.id, removedIds };
  }
  const x = findVisible(state, me, body.id);
  if (body.action === 'market_delete') {
    if (x.sellerId !== me.id && !isStaff(me)) fail(403, 'Somente quem anunciou ou a equipe pode remover este anúncio.');
    if (x.sellerId !== me.id) log(state, me, 'Anúncio removido do Mercado', person(state, x.sellerId)?.name || 'Conta removida', text(body.reason, 300, 'motivo', false) || 'Moderação do Mercado', { excerpt: x.title });
    state.market = listOf(state).filter(l => l !== x);
    const stillUsed = new Set(
      state.market.flatMap(l => [
        ...(l.photos || []).map(p => p.id),
        ...(l.variations || []).flatMap(v => (v.photos || []).map(p => p.id)),
        l.video?.id,
        l.video?.coverId
      ].filter(Boolean))
    );
    const maybeRemove = id => { if (id && !stillUsed.has(id)) removedIds.push(id); };
    for (const m of (x.photos || [])) maybeRemove(m.id);
    for (const v of (x.variations || [])) for (const m of (v.photos || [])) maybeRemove(m.id);
    maybeRemove(x.video?.id);
    maybeRemove(x.video?.coverId);
    return { id: '', removedIds };
  }
  if (body.action === 'market_sold') {
    if (x.sellerId !== me.id) fail(403, 'Somente quem anunciou pode marcar o anúncio como vendido.');
    // sold: false desfaz (engano ao marcar); volta a ativo se ainda estiver no prazo.
    if (body.sold === false) { delete x.soldAt; x.status = marketStatus(x, now); if (x.status === 'expirado') x.expiredAt ||= now; }
    else { x.soldAt ||= now; x.status = 'vendido'; }
    x.updatedAt = now;
    return { id: x.id, removedIds };
  }
  // market_review
  if (x.sellerId === me.id) fail(400, 'Quem anunciou não avalia o próprio anúncio.');
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail(400, 'Escolha uma nota de 1 a 5 estrelas.');
  x.reviews ||= {};
  x.reviews[me.id] = { stars, text: text(body.text, 300, 'comentário', false), at: Date.now() };
  return { id: x.id, removedIds };
}
