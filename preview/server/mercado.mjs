// Mercado: anúncios dos membros (sem carrinho nem pagamento; o preço é texto livre e a conversa segue pelo chat).
// Quem anuncia edita e remove os seus; a equipe remove qualquer um (fica no registro da gestão).
// Avaliações: nota de 1 a 5 e comentário curto, uma por conta por anúncio (editável); quem vende não avalia o próprio.
// Bloqueio ou conta desativada escondem o anúncio e as avaliações dessa pessoa, como nas áreas do 1.0.
import { randomUUID } from 'node:crypto';
import { profileAccess } from './account.mjs';
import { log } from './admin.mjs';
import { canPostAsPage, pageAvatar } from './pages.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';
import { activeMarketCategories, ensureMarketConfig, isStoreCommerciallyApproved } from './market-admin.mjs';

export const marketActions = ['market_save', 'market_delete', 'market_review'];
export const MARKET_CATEGORIES = ['Artesanato', 'Arte e grafismo', 'Alimentos', 'Livros e música', 'Serviços', 'Outros'];
export const MAX_MARKET_PHOTOS = 5;
const MAX_LISTINGS = 2000, MAX_PER_SELLER = 30;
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
const pageOfListing = (state, x) => x.pageId ? (state.pages || []).find(p => p.id === x.pageId) : null;
const visible = (state, me, x) => {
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
export function marketList(state, me) {
  return listOf(state).filter(x => visible(state, me, x)).map(x => ({
    id: x.id, member: true, title: x.title, excerpt: x.description.replace(/\s+/g, ' ').slice(0, 180), description: x.description, category: x.category, price: x.price,
    priceCents: x.priceCents || 0, promoPriceCents: x.promoPriceCents || 0, promoPrice: x.promoPrice || '',
    available: x.available !== false && (x.stock === undefined || x.stock > 0), stock: x.stock ?? 10, extraInfo: x.extraInfo || '',
    location: x.location, images: x.photos.map(photoUrl), createdAt: x.createdAt, author: person(state, x.sellerId), page: pageBadge(state, x), rating: rating(x)
  }));
}
export function marketDetail(state, me, id) {
  const x = findVisible(state, me, id);
  const own = x.sellerId === me.id;
  const reviews = Object.entries(x.reviews || {}).filter(([who]) => profileAccess(state, me.id, who) !== 'none')
    .map(([who, r]) => ({ ...person(state, who), stars: r.stars, text: r.text, at: r.at, own: who === me.id })).filter(r => r.key).sort((a, b) => b.at - a.at);
  return {
    item: {
      id: x.id, member: true, title: x.title, description: x.description, price: x.price,
      priceCents: x.priceCents || 0, promoPriceCents: x.promoPriceCents || 0, promoPrice: x.promoPrice || '',
      available: x.available !== false && (x.stock === undefined || x.stock > 0), stock: x.stock ?? 10, extraInfo: x.extraInfo || '',
      category: x.category, location: x.location, pageId: x.pageId || '', page: pageBadge(state, x),
      images: x.photos.map(photoUrl), photoIds: own ? x.photos.map(m => m.id) : [], createdAt: x.createdAt, updatedAt: x.updatedAt
    },
    author: person(state, x.sellerId), own, canRemove: own || isStaff(me), rating: rating(x), reviews, myReview: x.reviews?.[me.id] || null, categoriesFixed: MARKET_CATEGORIES
  };
}
export function marketMedia(state, me, id) {
  const x = listOf(state).find(l => l.photos.some(m => m.id === id));
  return x && visible(state, me, x) ? x.photos.find(m => m.id === id) : null;
}
// uploads: fotos novas já validadas (imagens) e salvas por community.mjs.
export function marketAction(state, me, body, uploads = []) {
  const removedIds = [];
  if (body.action === 'market_save') {
    const editing = body.id ? findVisible(state, me, body.id) : null;
    if (editing && editing.sellerId !== me.id) fail(403, 'Somente quem anunciou pode editar este anúncio.');
    if (!editing && listOf(state).length >= MAX_LISTINGS) fail(409, 'O Mercado atingiu o limite de anúncios deste servidor.');
    if (!editing && listOf(state).filter(x => x.sellerId === me.id).length >= MAX_PER_SELLER) fail(409, `Cada conta mantém até ${MAX_PER_SELLER} anúncios. Remova um antigo para anunciar.`);
    const allowedCategories = new Set([...MARKET_CATEGORIES, ...activeMarketCategories(state)]);
    const category = String(body.category || '');
    if (!allowedCategories.has(category)) fail(400, 'Escolha uma categoria da lista.');
    if (body.keepPhotos != null && !Array.isArray(body.keepPhotos)) fail(400, 'Confira as fotos do anúncio.');
    const keptMap = editing ? new Map(editing.photos.map(m => [m.id, m])) : new Map();
    const kept = editing ? (body.keepPhotos || []).map(id => keptMap.get(id)).filter(Boolean) : [];
    if (kept.length + uploads.length > MAX_MARKET_PHOTOS) fail(400, `Escolha até ${MAX_MARKET_PHOTOS} fotos por produto.`);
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
    const stock = body.stock !== undefined ? Math.max(0, Math.min(99999, Math.trunc(Number(body.stock) || 0))) : (editing?.stock ?? 10);
    let combinedPhotos = [...kept, ...uploads.map(u => ({ id: u.id, kind: u.kind, name: u.name }))];
    if (Number.isInteger(body.mainIndex) && body.mainIndex > 0 && body.mainIndex < combinedPhotos.length) {
      const [main] = combinedPhotos.splice(body.mainIndex, 1);
      combinedPhotos.unshift(main);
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
      promoPriceCents, promoPrice, available, extraInfo,
      stock, commissionPct, commissionStatus,
      category, location: text(body.location, 80, 'cidade/UF', false), ...(pageId ? { pageId } : { pageId: '' }),
      photos: combinedPhotos
    };
    const now = Date.now();
    if (editing) {
      removedIds.push(...editing.photos.filter(m => !kept.includes(m)).map(m => m.id));
      Object.assign(editing, fields, { updatedAt: now });
      return { id: editing.id, removedIds };
    }
    const x = { id: randomUUID(), sellerId: me.id, ...fields, reviews: {}, createdAt: now, updatedAt: now };
    listOf(state).unshift(x);
    return { id: x.id, removedIds };
  }
  const x = findVisible(state, me, body.id);
  if (body.action === 'market_delete') {
    if (x.sellerId !== me.id && !isStaff(me)) fail(403, 'Somente quem anunciou ou a equipe pode remover este anúncio.');
    if (x.sellerId !== me.id) log(state, me, 'Anúncio removido do Mercado', person(state, x.sellerId)?.name || 'Conta removida', text(body.reason, 300, 'motivo', false) || 'Moderação do Mercado', { excerpt: x.title });
    state.market = listOf(state).filter(l => l !== x);
    removedIds.push(...x.photos.map(m => m.id));
    return { id: '', removedIds };
  }
  // market_review
  if (x.sellerId === me.id) fail(400, 'Quem anunciou não avalia o próprio anúncio.');
  const stars = Number(body.stars);
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) fail(400, 'Escolha uma nota de 1 a 5 estrelas.');
  x.reviews ||= {};
  x.reviews[me.id] = { stars, text: text(body.text, 300, 'comentário', false), at: Date.now() };
  return { id: x.id, removedIds };
}
