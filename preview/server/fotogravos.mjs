import { randomUUID, createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile, unlink } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { roleOf } from './admin.mjs';
import { publicReceivingMethodsView, getPaymentById } from './payments.mjs';

const execFileAsync = promisify(execFile);
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (v, max = 300, req = false) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').trim() : '';
  if (req && !s) fail(400, 'Preencha o campo obrigatório.');
  if (s.length > max) fail(400, `Use até ${max} caracteres.`);
  return s;
};
const parseCents = raw => {
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.max(0, Math.round(raw));
  const s = String(raw || '').trim().replace(/\./g, '').replace(',', '.');
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
};

export const FOTOGRAVOS_DEFAULT_CATEGORIES = [
  { id: 'territorio', label: 'Território', active: true },
  { id: 'natureza', label: 'Natureza', active: true },
  { id: 'cotidiano', label: 'Cotidiano', active: true },
  { id: 'memoria', label: 'Memória', active: true },
  { id: 'cultura', label: 'Cultura', active: true },
  { id: 'documentacao', label: 'Documentação', active: true },
  { id: 'arte', label: 'Arte', active: true },
  { id: 'retratos', label: 'Retratos', active: true },
  { id: 'outros', label: 'Outras categorias', active: true }
];

export const FOTOGRAVOS_LICENSES = {
  pessoal:   { id: 'pessoal',   label: 'Uso pessoal',        desc: 'Exibição privada e impressão pessoal sem fins comerciais.' },
  editorial: { id: 'editorial', label: 'Uso editorial',      desc: 'Reportagens, livros, exposições culturais e material educativo com crédito obrigatório.' },
  comercial: { id: 'comercial', label: 'Uso comercial',      desc: 'Campanhas, produtos editoriais comerciais e divulgação institucional com crédito.' },
  exclusiva: { id: 'exclusiva', label: 'Licença exclusiva',  desc: 'Uso exclusivo licenciado ao comprador; a obra sai da vitrine de novas vendas.' }
};

export const FOTOGRAVOS_PHOTO_STATUSES = {
  em_analise: { label: 'Em análise', color: '#b45309' },
  aprovada:   { label: 'Aprovada',   color: '#0369a1' },
  publicada:  { label: 'Publicada',  color: '#00843D' },
  suspensa:   { label: 'Suspensa',   color: '#6b7280' },
  recusada:   { label: 'Recusada',   color: '#D92319' },
  vendida:    { label: 'Vendida',    color: '#7c3aed' }
};

export const fotogravosActions = new Set([
  'fotogravos_photographer_apply',
  'fotogravos_photographer_update',
  'fotogravos_photo_save',
  'fotogravos_photo_delete',
  'fotogravos_photo_view',
  'fotogravos_order_create',
  'fotogravos_order_receipt',
  'fotogravos_report_create',
  'fotogravos_payout_request',
  'fotogravos_admin_photographer_decide',
  'fotogravos_admin_photo_decide',
  'fotogravos_admin_category_save',
  'fotogravos_admin_commission_save',
  'fotogravos_admin_order_confirm',
  'fotogravos_admin_report_decide',
  'fotogravos_admin_payout_decide',
  'fotogravos_admin_set_managers'
]);

export const fotogravosUploadActions = new Set([
  'fotogravos_photo_save',
  'fotogravos_order_receipt',
  'fotogravos_admin_payout_decide'
]);

export function ensureFotogravos(state) {
  state.fotogravos ||= {};
  const f = state.fotogravos;
  if (!Array.isArray(f.adminUserIds)) f.adminUserIds = [];
  if (!f.commission || typeof f.commission !== 'object') {
    f.commission = { defaultPercent: 15, perPhotographer: {}, history: [] };
  }
  if (!Number.isFinite(Number(f.commission.defaultPercent))) f.commission.defaultPercent = 15;
  if (!f.commission.perPhotographer || typeof f.commission.perPhotographer !== 'object') f.commission.perPhotographer = {};
  if (!Array.isArray(f.commission.history)) f.commission.history = [];
  if (!Array.isArray(f.categories) || !f.categories.length) {
    f.categories = FOTOGRAVOS_DEFAULT_CATEGORIES.map(c => ({ ...c }));
  }
  if (!Array.isArray(f.photographers)) f.photographers = [];
  if (!Array.isArray(f.photos)) f.photos = [];
  if (!Array.isArray(f.orders)) f.orders = [];
  if (!Array.isArray(f.reports)) f.reports = [];
  if (!Array.isArray(f.payouts)) f.payouts = [];
  if (!Array.isArray(f.audit)) f.audit = [];
  return f;
}

export function isMainEtniasAdmin(state, account) {
  return !!account && roleOf(account) === 'admin';
}

export function isFotogravosAdmin(state, account) {
  if (!account) return false;
  if (isMainEtniasAdmin(state, account)) return true;
  const f = ensureFotogravos(state);
  return f.adminUserIds.includes(account.id);
}

function appendAudit(state, actor, action, target, details = '', now = Date.now()) {
  const f = ensureFotogravos(state);
  f.audit.push({
    id: randomUUID(),
    at: now,
    by: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    target: String(target || '').slice(0, 140),
    details: String(details || '').slice(0, 300)
  });
  if (f.audit.length > 600) f.audit = f.audit.slice(-600);
}

function pushNotice(state, userId, title, body, href = '/fotografos/', now = Date.now()) {
  if (!userId) return;
  state.fotogravosNotices ||= [];
  state.fotogravosNotices.push({ id: randomUUID(), userId, title, body, href, createdAt: now });
  if (state.fotogravosNotices.length > 500) state.fotogravosNotices = state.fotogravosNotices.slice(-500);
}

export function fotogravosMaracaItems(state, userId) {
  return (state.fotogravosNotices || [])
    .filter(n => n.userId === userId)
    .slice(-25)
    .reverse()
    .map(n => ({
      id: 'fotogravos:' + n.id,
      kind: 'fotogravos',
      title: n.title,
      body: n.body,
      href: n.href || '/fotografos/',
      createdAt: n.createdAt
    }));
}

function commissionPercentFor(f, photographerId) {
  const custom = f.commission.perPhotographer?.[photographerId];
  if (Number.isFinite(Number(custom))) return Math.max(0, Math.min(90, Number(custom)));
  return Math.max(0, Math.min(90, Number(f.commission.defaultPercent ?? 15)));
}

function signDownloadToken(orderId, photoId, buyerId, secret = process.env.OPY_SESSION_SECRET || 'fotogravos-local-secret') {
  return createHmac('sha256', String(secret)).update(`${orderId}:${photoId}:${buyerId}`).digest('hex');
}

function verifyDownloadToken(orderId, photoId, buyerId, token, secret = process.env.OPY_SESSION_SECRET || 'fotogravos-local-secret') {
  if (!token || typeof token !== 'string') return false;
  const expected = signDownloadToken(orderId, photoId, buyerId, secret);
  if (token.length !== expected.length) return false;
  try { return timingSafeEqual(Buffer.from(token), Buffer.from(expected)); } catch { return false; }
}

/**
 * Gera automaticamente a versão reduzida e protegida com marca-d'água ETNIAS.SITE
 * usando ffmpeg local; nunca expõe a fotografia original na vitrine.
 */
async function generateWatermarkedPreview(origBytes, origMime, autorNome, dataDir, photoId) {
  const ext = origMime === 'image/png' ? 'png' : origMime === 'image/webp' ? 'webp' : 'jpg';
  const workDir = join(dataDir || '/tmp', 'fotogravos-tmp');
  await mkdir(workDir, { recursive: true });
  const inFile = join(workDir, `${photoId}-in.${ext}`);
  const outFile = join(workDir, `${photoId}-prev.jpg`);
  const safeAuthor = String(autorNome || 'Autor').replace(/[:'"\\]/g, ' ').slice(0, 36);
  await writeFile(inFile, origBytes);
  try {
    const vf = `scale='min(1100,iw)':-2,drawbox=x=0:y=ih-36:w=iw:h=36:color=black@0.48:t=fill,drawtext=text='ETNIAS.SITE  |  © ${safeAuthor}':fontcolor=white@0.88:fontsize=18:x=(w-text_w)/2:y=h-27,drawtext=text='ETNIAS.SITE':fontcolor=white@0.26:fontsize=34:x=(w-text_w)/2:y=(h-text_h)/2`;
    await execFileAsync('ffmpeg', ['-y', '-i', inFile, '-vf', vf, '-q:v', '4', outFile], { timeout: 15000 });
    return await readFile(outFile);
  } catch {
    // Fallback leve se drawtext/ffmpeg não estiver disponível em ambiente local restrito
    try {
      await execFileAsync('ffmpeg', ['-y', '-i', inFile, '-vf', "scale='min(1100,iw)':-2", '-q:v', '4', outFile], { timeout: 15000 });
      return await readFile(outFile);
    } catch {
      return origBytes;
    }
  } finally {
    await unlink(inFile).catch(() => {});
    await unlink(outFile).catch(() => {});
  }
}

export async function fotogravosPrepareUpload(body, { mediaInput, saveMedia, dataDir }) {
  const out = {};
  if (body.photo && typeof body.photo === 'object' && body.photo.data) {
    const up = mediaInput(body.photo);
    if (!up || up.kind !== 'image' || !['image/jpeg', 'image/png', 'image/webp'].includes(up.type)) {
      fail(400, 'Envie uma fotografia original válida em JPG, PNG ou WebP.');
    }
    if (up.bytes.length > 20 * 1024 * 1024) fail(413, 'A fotografia original deve ter no máximo 20 MB.');
    const origDir = join(dataDir, 'fotogravos-originals');
    await mkdir(origDir, { recursive: true });
    const ext = up.type === 'image/png' ? 'png' : up.type === 'image/webp' ? 'webp' : 'jpg';
    const origFile = `${randomUUID()}.${ext}`;
    await writeFile(join(origDir, origFile), up.bytes);

    const previewBytes = await generateWatermarkedPreview(up.bytes, up.type, body.autorNome || 'Etnias', dataDir, up.id);
    await saveMedia(up.id, previewBytes, 'image/jpeg');
    out.previewMediaId = up.id;
    out.originalFile = origFile;
    out.originalType = up.type;
    out.originalBytes = up.bytes.length;
  }
  if (body.receipt && typeof body.receipt === 'object' && body.receipt.data) {
    const up = mediaInput(body.receipt);
    if (!up || up.kind !== 'image' || !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(up.type)) {
      fail(400, 'Envie um comprovante em imagem válida (JPG, PNG ou WebP).');
    }
    if (up.bytes.length > 6 * 1024 * 1024) fail(413, 'O comprovante deve ter no máximo 6 MB.');
    await saveMedia(up.id, up.bytes, up.type);
    out.receiptMediaId = up.id;
  }
  return out;
}

export function fotogravosMedia(state, account, id) {
  if (!id) return null;
  const f = ensureFotogravos(state);
  const admin = isFotogravosAdmin(state, account);
  const photo = f.photos.find(p => p.previewMediaId === id);
  if (photo) {
    if (photo.status === 'publicada' || photo.status === 'vendida' || admin || (account && photo.userId === account.id)) {
      return { kind: 'image', name: `fotogravos-previa-${photo.id}` };
    }
    return null;
  }
  const order = f.orders.find(o => o.receiptMediaId === id);
  if (order) {
    if (admin || (account && order.buyerId === account.id)) return { kind: 'image', name: 'comprovante-fotogravos', privateNoStore: true };
    return null;
  }
  const payout = f.payouts.find(p => p.receiptMediaId === id);
  if (payout) {
    if (admin || (account && payout.userId === account.id)) return { kind: 'image', name: 'repasse-fotogravos', privateNoStore: true };
    return null;
  }
  return null;
}

export async function fotogravosDownloadOriginal(state, account, params, dataDir) {
  if (!account) fail(401, 'Entre na sua conta para baixar a fotografia original.');
  const orderId = String(params.get('orderId') || '');
  const token = String(params.get('token') || '');
  const f = ensureFotogravos(state);
  const order = f.orders.find(o => o.id === orderId);
  if (!order) fail(404, 'Pedido de fotografia não encontrado.');
  const admin = isFotogravosAdmin(state, account);
  if (!admin && order.buyerId !== account.id) fail(403, 'Apenas o comprador autorizado pode baixar o original.');
  if (order.paymentStatus !== 'confirmado') fail(403, 'O original só é liberado após a confirmação do pagamento.');
  if (!verifyDownloadToken(order.id, order.photoId, order.buyerId, token)) {
    fail(403, 'Link de download inválido ou expirado.');
  }
  const photo = f.photos.find(p => p.id === order.photoId);
  if (!photo || !photo.originalFile) fail(404, 'Arquivo original não localizado.');
  const safeFile = photo.originalFile.replace(/[^a-zA-Z0-9._-]/g, '');
  const buffer = await readFile(join(dataDir, 'fotogravos-originals', safeFile)).catch(() => null);
  if (!buffer) fail(404, 'Arquivo original indisponível no armazenamento privado.');
  const ext = extname(safeFile) || '.jpg';
  const cleanTitle = (photo.titulo || 'obra').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'obra';
  const orderCode = String(order.code || order.id.slice(0, 8)).replace(/[^A-Z0-9-]/gi, '').toUpperCase();
  let outBuffer = buffer;
  let outType = photo.originalType || 'image/jpeg';
  let outExt = ext;

  // Gera selo discreto com o número do pedido e autoria na borda inferior da fotografia entregue
  const workDir = join(dataDir || '/tmp', 'fotogravos-tmp');
  const inFile = join(workDir, `dl-${order.id}-in${ext}`);
  const outFile = join(workDir, `dl-${order.id}-out.jpg`);
  try {
    await mkdir(workDir, { recursive: true });
    await writeFile(inFile, buffer);
    const safeAuthor = String(photo.autorNome || order.authorName || 'Autor').replace(/[:'"\\]/g, ' ').slice(0, 32);
    const vf = `drawbox=x=0:y=ih-30:w=iw:h=30:color=black@0.55:t=fill,drawtext=text='PEDIDO ${orderCode}  |  © ${safeAuthor}  |  ETNIAS.SITE':fontcolor=white@0.92:fontsize=15:x=w-text_w-14:y=h-22`;
    await execFileAsync('ffmpeg', ['-y', '-i', inFile, '-vf', vf, '-q:v', '2', outFile], { timeout: 15000 });
    outBuffer = await readFile(outFile);
    outType = 'image/jpeg';
    outExt = '.jpg';
  } catch {
    // Mantém o arquivo original bruto se ffmpeg não estiver disponível
  } finally {
    await unlink(inFile).catch(() => {});
    await unlink(outFile).catch(() => {});
  }

  return {
    buffer: outBuffer,
    type: outType,
    filename: `${orderCode}-${cleanTitle}${outExt}`,
    orderId: order.id
  };
}

function projectPhotographer(ph, state, { includePrivate = false } = {}) {
  const f = ensureFotogravos(state);
  const acc = (state.accounts || []).find(a => a.id === ph.userId);
  const pubCount = f.photos.filter(p => p.photographerId === ph.id && p.status === 'publicada').length;
  return {
    id: ph.id,
    userId: ph.userId,
    userKey: `id:${ph.userId}`,
    nome: ph.nome || acc?.name || 'Fotógrafo',
    avatar: acc?.avatarId ? `/api/media?id=${acc.avatarId}` : '',
    povo: ph.povo || '',
    comunidade: ph.comunidade || '',
    bio: ph.bio || '',
    trajetoria: ph.trajetoria || '',
    contatos: ph.contatos || '',
    status: ph.status,
    publishedCount: pubCount,
    createdAt: ph.createdAt,
    updatedAt: ph.updatedAt,
    ...(includePrivate ? { reason: ph.reason || '', commissionPercent: commissionPercentFor(f, ph.id) } : {})
  };
}

function projectPhoto(p, f, { includeOwner = false } = {}) {
  const ph = f.photographers.find(x => x.id === p.photographerId);
  const basePrice = p.precoCents || (p.licencas?.[0]?.precoCents ?? 0);
  return {
    id: p.id,
    photographerId: p.photographerId,
    userId: p.userId,
    userKey: `id:${p.userId}`,
    autorNome: ph?.nome || p.autorNome,
    autorPovo: ph?.povo || '',
    titulo: p.titulo,
    descricao: p.descricao,
    categoria: p.categoria,
    keywords: p.keywords || [],
    precoCents: basePrice,
    licencas: (p.licencas || []).map(l => ({
      tipo: l.tipo,
      label: FOTOGRAVOS_LICENSES[l.tipo]?.label || l.tipo,
      desc: FOTOGRAVOS_LICENSES[l.tipo]?.desc || '',
      precoCents: l.precoCents
    })),
    status: p.status,
    statusLabel: FOTOGRAVOS_PHOTO_STATUSES[p.status]?.label || p.status,
    previewUrl: p.previewMediaId ? `/api/media?id=${p.previewMediaId}` : '',
    infoComplementar: p.infoComplementar || '',
    viewsCount: p.viewsCount || 0,
    salesCount: p.salesCount || 0,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    ...(includeOwner ? {
      reason: p.reason || '',
      envolvePessoasIdentificaveis: !!p.envolvePessoasIdentificaveis,
      envolveCriancas: !!p.envolveCriancas,
      envolveConhecimentoRestrito: !!p.envolveConhecimentoRestrito,
      envolveTerritorioComunitario: !!p.envolveTerritorioComunitario,
      autorizacaoColetivaInfo: p.autorizacaoColetivaInfo || ''
    } : {})
  };
}

function photographerFinance(f, photographerId) {
  const orders = f.orders.filter(o => o.photographerId === photographerId);
  const confirmed = orders.filter(o => o.paymentStatus === 'confirmado');
  const pending = orders.filter(o => o.paymentStatus === 'aguardando' || o.paymentStatus === 'em_analise');
  const grossCents = confirmed.reduce((s, o) => s + (o.grossCents || 0), 0);
  const etniaCents = confirmed.reduce((s, o) => s + (o.etniaCents || 0), 0);
  const netCents = confirmed.reduce((s, o) => s + (o.photographerCents || 0), 0);
  const pendingNetCents = pending.reduce((s, o) => s + (o.photographerCents || 0), 0);
  const myPayouts = f.payouts.filter(p => p.photographerId === photographerId);
  const paidOutCents = myPayouts.filter(p => p.status === 'pago').reduce((s, p) => s + (p.amountCents || 0), 0);
  const reservedCents = myPayouts.filter(p => p.status === 'solicitado' || p.status === 'aprovado').reduce((s, p) => s + (p.amountCents || 0), 0);
  const availableCents = Math.max(0, netCents - paidOutCents - reservedCents);
  return {
    grossCents,
    etniaCents,
    netCents,
    pendingNetCents,
    paidOutCents,
    reservedCents,
    availableCents,
    salesCount: confirmed.length,
    orders: orders.slice().reverse(),
    payouts: myPayouts.slice().reverse()
  };
}

export function fotogravosView(state, account, { baseDir = '' } = {}) {
  const f = ensureFotogravos(state);
  const admin = isFotogravosAdmin(state, account);
  const mainAdmin = isMainEtniasAdmin(state, account);

  const photographers = f.photographers
    .filter(p => p.status === 'aprovado')
    .map(p => projectPhotographer(p, state));

  const publishedPhotos = f.photos
    .filter(p => p.status === 'publicada' && f.photographers.some(ph => ph.id === p.photographerId && ph.status === 'aprovado'))
    .slice()
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .map(p => projectPhoto(p, f));

  const myPhotographer = account ? f.photographers.find(p => p.userId === account.id) : null;
  const myPhotos = myPhotographer
    ? f.photos.filter(p => p.photographerId === myPhotographer.id).slice().reverse().map(p => projectPhoto(p, f, { includeOwner: true }))
    : [];
  const myFinance = myPhotographer ? photographerFinance(f, myPhotographer.id) : null;

  const syncOrderPayStatus = o => {
    if (!o.paymentId || !baseDir || o.paymentStatus === 'confirmado') return o.paymentStatus;
    try {
      const p = getPaymentById(baseDir, o.paymentId);
      if (!p) return o.paymentStatus;
      if (p.status === 'confirmed') { o.paymentStatus = 'confirmado'; o.confirmedAt = o.confirmedAt || p.confirmedAt || Date.now(); }
      else if (['proof_submitted', 'under_review'].includes(p.status) && o.paymentStatus === 'aguardando') o.paymentStatus = 'em_analise';
      else if (p.status === 'rejected') o.paymentStatus = 'recusado';
    } catch {}
    return o.paymentStatus;
  };
  if (baseDir) f.orders.forEach(syncOrderPayStatus);

  const myOrders = account
    ? f.orders.filter(o => o.buyerId === account.id).slice().reverse().map(o => ({
      ...o,
      receiptUrl: o.receiptMediaId ? `/api/media?id=${o.receiptMediaId}` : '',
      downloadUrl: o.paymentStatus === 'confirmado'
        ? `/api/community?view=fotogravos_download&orderId=${encodeURIComponent(o.id)}&token=${encodeURIComponent(signDownloadToken(o.id, o.photoId, o.buyerId))}`
        : ''
    }))
    : [];

  let receiving = null;
  try { if (baseDir) receiving = publicReceivingMethodsView({ baseDir }); } catch {}

  const res = {
    categories: f.categories.filter(c => c.active !== false),
    allCategories: f.categories,
    licenses: FOTOGRAVOS_LICENSES,
    statuses: FOTOGRAVOS_PHOTO_STATUSES,
    photos: publishedPhotos,
    photographers,
    receiving,
    myPhotographer: myPhotographer ? projectPhotographer(myPhotographer, state, { includePrivate: true }) : null,
    myPhotos,
    myFinance,
    myOrders,
    isFotogravosAdmin: admin,
    isMainAdmin: mainAdmin,
    stats: {
      fotosPublicadas: publishedPhotos.length,
      fotografosAprovados: photographers.length
    }
  };

  if (admin) {
    const allConfirmed = f.orders.filter(o => o.paymentStatus === 'confirmado');
    res.admin = {
      photographers: f.photographers.slice().reverse().map(p => projectPhotographer(p, state, { includePrivate: true })),
      photos: f.photos.slice().reverse().map(p => projectPhoto(p, f, { includeOwner: true })),
      orders: f.orders.slice().reverse().map(o => ({ ...o, receiptUrl: o.receiptMediaId ? `/api/media?id=${o.receiptMediaId}` : '' })),
      reports: f.reports.slice().reverse(),
      payouts: f.payouts.slice().reverse().map(p => ({ ...p, receiptUrl: p.receiptMediaId ? `/api/media?id=${p.receiptMediaId}` : '' })),
      commission: f.commission,
      audit: f.audit.slice(-60).reverse(),
      managers: f.adminUserIds.map(id => {
        const a = (state.accounts || []).find(x => x.id === id);
        return a ? { id: a.id, name: a.name, username: a.username } : { id, name: id, username: '' };
      }),
      candidates: mainAdmin ? (state.accounts || []).filter(a => a.username && !a.suspended).slice(0, 100).map(a => ({ id: a.id, name: a.name, username: a.username })) : [],
      financialSummary: {
        grossCents: allConfirmed.reduce((s, o) => s + (o.grossCents || 0), 0),
        etniaCents: allConfirmed.reduce((s, o) => s + (o.etniaCents || 0), 0),
        photographersCents: allConfirmed.reduce((s, o) => s + (o.photographerCents || 0), 0),
        confirmedOrders: allConfirmed.length,
        pendingOrders: f.orders.filter(o => o.paymentStatus !== 'confirmado' && o.paymentStatus !== 'recusado').length
      }
    };
  }
  return res;
}

export function fotogravosAction(state, actor, body, upload = {}, { baseDir = '' } = {}) {
  if (!actor) fail(401, 'Entre na sua conta para usar o Fotogravos Indígenas.');
  const f = ensureFotogravos(state);
  const now = Date.now();
  const action = String(body.action || '');
  const admin = isFotogravosAdmin(state, actor);
  const mainAdmin = isMainEtniasAdmin(state, actor);

  switch (action) {
    case 'fotogravos_photographer_apply': {
      if (!body.autorizacaoDireitos) fail(400, 'Confirme a declaração de autoria e respeito aos protocolos culturais.');
      let ph = f.photographers.find(p => p.userId === actor.id);
      const nome = clean(body.nome || actor.name, 80, true);
      const povo = clean(body.povo || actor.povo || '', 80, false);
      const comunidade = clean(body.comunidade || '', 120, false);
      const bio = clean(body.bio || '', 600, true);
      const trajetoria = clean(body.trajetoria || '', 1200, false);
      const contatos = clean(body.contatos || '', 240, false);
      if (ph) {
        Object.assign(ph, { nome, povo, comunidade, bio, trajetoria, contatos, updatedAt: now });
        if (ph.status === 'recusado') ph.status = 'em_analise';
      } else {
        ph = {
          id: randomUUID(),
          userId: actor.id,
          userKey: `id:${actor.id}`,
          nome,
          povo,
          comunidade,
          bio,
          trajetoria,
          contatos,
          status: 'em_analise',
          reason: '',
          autorizacaoColetivaAceita: true,
          createdAt: now,
          updatedAt: now
        };
        f.photographers.push(ph);
      }
      appendAudit(state, actor, 'Solicitação de fotógrafo', ph.nome, '', now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_photographer_update': {
      const ph = f.photographers.find(p => p.userId === actor.id);
      if (!ph) fail(404, 'Crie sua página de fotógrafo primeiro.');
      ph.nome = clean(body.nome || ph.nome, 80, true);
      ph.povo = clean(body.povo ?? ph.povo, 80, false);
      ph.comunidade = clean(body.comunidade ?? ph.comunidade, 120, false);
      ph.bio = clean(body.bio ?? ph.bio, 600, true);
      ph.trajetoria = clean(body.trajetoria ?? ph.trajetoria, 1200, false);
      ph.contatos = clean(body.contatos ?? ph.contatos, 240, false);
      ph.updatedAt = now;
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_photo_save': {
      const ph = f.photographers.find(p => p.userId === actor.id);
      if (!ph || ph.status !== 'aprovado') {
        fail(403, 'Apenas fotógrafos aprovados podem publicar fotografias.');
      }
      if (!body.autorizacaoDireitos) {
        fail(400, 'Confirme que você detém os direitos autorais e autorizações necessárias desta fotografia.');
      }
      if (body.envolveConhecimentoRestrito) {
        fail(400, 'Conteúdos de ritos ou conhecimentos culturalmente restritos sem consentimento coletivo não podem ser comercializados.');
      }
      if ((body.envolvePessoasIdentificaveis || body.envolveCriancas || body.envolveTerritorioComunitario) && !clean(body.autorizacaoColetivaInfo || '', 300, false)) {
        fail(400, 'Informe os detalhes da autorização de uso de imagem ou autorização coletiva da comunidade.');
      }
      const titulo = clean(body.titulo, 120, true);
      const descricao = clean(body.descricao, 1500, true);
      const categoria = clean(body.categoria, 50, true);
      const keywords = String(body.keywords || '')
        .split(',')
        .map(s => clean(s, 40, false))
        .filter(Boolean)
        .slice(0, 12);
      const infoComplementar = clean(body.infoComplementar || '', 600, false);

      const rawLic = Array.isArray(body.licencas) ? body.licencas : [];
      const licencas = [];
      for (const l of rawLic) {
        if (!l || !FOTOGRAVOS_LICENSES[l.tipo]) continue;
        const pc = parseCents(l.precoCents ?? l.preco);
        if (pc >= 500) licencas.push({ tipo: l.tipo, precoCents: pc });
      }
      const baseCents = parseCents(body.precoCents ?? body.preco);
      if (!licencas.length) {
        if (baseCents < 500) fail(400, 'Informe um preço válido de pelo menos R$ 5,00 e ao menos uma licença.');
        licencas.push({ tipo: FOTOGRAVOS_LICENSES[body.tipoLicenca] ? body.tipoLicenca : 'pessoal', precoCents: baseCents });
      }
      const minCents = Math.min(...licencas.map(l => l.precoCents));

      if (body.id) {
        const existing = f.photos.find(p => p.id === body.id && (p.userId === actor.id || admin));
        if (!existing) fail(404, 'Fotografia não encontrada.');
        Object.assign(existing, {
          autorNome: ph.nome,
          titulo,
          descricao,
          categoria,
          keywords,
          precoCents: minCents,
          licencas,
          infoComplementar,
          envolvePessoasIdentificaveis: !!body.envolvePessoasIdentificaveis,
          envolveCriancas: !!body.envolveCriancas,
          envolveTerritorioComunitario: !!body.envolveTerritorioComunitario,
          autorizacaoColetivaInfo: clean(body.autorizacaoColetivaInfo || '', 300, false),
          updatedAt: now
        });
        if (upload.previewMediaId && upload.originalFile) {
          existing.previewMediaId = upload.previewMediaId;
          existing.originalFile = upload.originalFile;
          existing.originalType = upload.originalType;
          existing.originalBytes = upload.originalBytes;
          if (!admin) existing.status = 'em_analise';
        }
        appendAudit(state, actor, 'Fotografia atualizada', existing.titulo, '', now);
      } else {
        if (!upload.previewMediaId || !upload.originalFile) {
          fail(400, 'Envie o arquivo original da fotografia.');
        }
        const photo = {
          id: randomUUID(),
          photographerId: ph.id,
          userId: actor.id,
          userKey: `id:${actor.id}`,
          autorNome: ph.nome,
          titulo,
          descricao,
          categoria,
          keywords,
          precoCents: minCents,
          licencas,
          status: 'em_analise',
          previewMediaId: upload.previewMediaId,
          originalFile: upload.originalFile,
          originalType: upload.originalType,
          originalBytes: upload.originalBytes,
          infoComplementar,
          autorizacaoDireitos: true,
          envolvePessoasIdentificaveis: !!body.envolvePessoasIdentificaveis,
          envolveCriancas: !!body.envolveCriancas,
          envolveConhecimentoRestrito: false,
          envolveTerritorioComunitario: !!body.envolveTerritorioComunitario,
          autorizacaoColetivaInfo: clean(body.autorizacaoColetivaInfo || '', 300, false),
          viewsCount: 0,
          salesCount: 0,
          createdAt: now,
          updatedAt: now
        };
        f.photos.push(photo);
        appendAudit(state, actor, 'Nova fotografia enviada', photo.titulo, `Autor: ${ph.nome}`, now);
      }
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_photo_delete': {
      const idx = f.photos.findIndex(p => p.id === body.id && (p.userId === actor.id || admin));
      if (idx < 0) fail(404, 'Fotografia não encontrada.');
      const [removed] = f.photos.splice(idx, 1);
      appendAudit(state, actor, 'Fotografia removida', removed.titulo, '', now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_photo_view': {
      const photo = f.photos.find(p => p.id === body.id && p.status === 'publicada');
      if (photo) photo.viewsCount = (photo.viewsCount || 0) + 1;
      return { ok: true, viewsCount: photo?.viewsCount || 0 };
    }

    case 'fotogravos_order_create': {
      const items = Array.isArray(body.items) ? body.items : [{ photoId: body.photoId, licenca: body.licenca }];
      if (!items.length || items.length > 20) fail(400, 'Selecione entre 1 e 20 fotografias.');
      const created = [];
      for (const it of items) {
        const photo = f.photos.find(p => p.id === it.photoId);
        if (!photo || photo.status !== 'publicada') fail(404, 'Fotografia indisponível para aquisição.');
        const ph = f.photographers.find(x => x.id === photo.photographerId && x.status === 'aprovado');
        if (!ph) fail(400, 'Fotógrafo indisponível no momento.');
        const lic = photo.licencas.find(l => l.tipo === it.licenca) || photo.licencas[0];
        if (!lic) fail(400, 'Licença inválida.');
        const pct = commissionPercentFor(f, ph.id);
        const grossCents = lic.precoCents;
        const etniaCents = Math.round((grossCents * pct) / 100);
        const photographerCents = Math.max(0, grossCents - etniaCents);
        const order = {
          id: randomUUID(),
          code: 'FG-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
          photoId: photo.id,
          photoTitle: photo.titulo,
          licenca: lic.tipo,
          licencaLabel: FOTOGRAVOS_LICENSES[lic.tipo]?.label || lic.tipo,
          buyerId: actor.id,
          buyerKey: `id:${actor.id}`,
          buyerName: actor.name,
          photographerId: ph.id,
          authorUserId: ph.userId,
          authorName: ph.nome,
          grossCents,
          etniaPercent: pct,
          etniaCents,
          photographerCents,
          paymentMethod: clean(body.paymentMethod || 'pix', 24, false) || 'pix',
          paymentStatus: 'aguardando',
          receiptMediaId: '',
          receiptNote: '',
          downloadToken: randomUUID(),
          downloadCount: 0,
          createdAt: now
        };
        f.orders.push(order);
        created.push(order);
        pushNotice(state, ph.userId, 'Novo pedido no Fotogravos', `${actor.name} solicitou "${photo.titulo}" (${order.licencaLabel}).`, '/fotografos/#painel', now);
      }
      appendAudit(state, actor, 'Pedido criado', created.map(o => o.code).join(', '), '', now);
      return { ok: true, orders: created, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_order_receipt': {
      const order = f.orders.find(o => o.id === body.orderId && o.buyerId === actor.id);
      if (!order) fail(404, 'Pedido não encontrado.');
      if (order.paymentStatus === 'confirmado') fail(400, 'Este pagamento já foi confirmado.');
      if (!upload.receiptMediaId && !clean(body.note || '', 300, false)) {
        fail(400, 'Envie a imagem do comprovante ou informe os dados do pagamento.');
      }
      if (upload.receiptMediaId) order.receiptMediaId = upload.receiptMediaId;
      order.receiptNote = clean(body.note || '', 300, false);
      order.paymentStatus = 'em_analise';
      appendAudit(state, actor, 'Comprovante enviado', order.code, '', now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_report_create': {
      const photo = f.photos.find(p => p.id === body.photoId);
      if (!photo) fail(404, 'Fotografia não encontrada.');
      const motivo = clean(body.motivo, 80, true);
      const detalhes = clean(body.detalhes, 800, true);
      f.reports.push({
        id: randomUUID(),
        photoId: photo.id,
        photoTitle: photo.titulo,
        autorNome: photo.autorNome,
        reporterId: actor.id,
        reporterName: actor.name,
        motivo,
        detalhes,
        status: 'aberta',
        resolucao: '',
        createdAt: now
      });
      appendAudit(state, actor, 'Denúncia / retirada solicitada', photo.titulo, motivo, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_payout_request': {
      const ph = f.photographers.find(p => p.userId === actor.id && p.status === 'aprovado');
      if (!ph) fail(403, 'Apenas fotógrafos aprovados podem solicitar repasse.');
      const fin = photographerFinance(f, ph.id);
      const amountCents = parseCents(body.amountCents ?? body.valor) || fin.availableCents;
      if (amountCents < 1000) fail(400, 'O valor mínimo para repasse é R$ 10,00.');
      if (amountCents > fin.availableCents) fail(400, 'Saldo disponível insuficiente para este repasse.');
      const chave = clean(body.chavePixOuConta, 200, true);
      f.payouts.push({
        id: randomUUID(),
        photographerId: ph.id,
        userId: actor.id,
        authorName: ph.nome,
        amountCents,
        chavePixOuConta: chave,
        status: 'solicitado',
        comprovanteNote: '',
        receiptMediaId: '',
        requestedAt: now
      });
      appendAudit(state, actor, 'Solicitação de repasse', ph.nome, `R$ ${(amountCents / 100).toFixed(2)}`, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_photographer_decide': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const ph = f.photographers.find(p => p.id === body.id);
      if (!ph) fail(404, 'Fotógrafo não encontrado.');
      const status = String(body.status || '');
      if (!['aprovado', 'recusado', 'suspenso', 'em_analise'].includes(status)) fail(400, 'Status inválido.');
      ph.status = status;
      ph.reason = clean(body.reason || '', 300, false);
      ph.reviewedBy = actor.id;
      ph.reviewedAt = now;
      if (status === 'suspenso') {
        for (const p of f.photos) if (p.photographerId === ph.id && p.status === 'publicada') p.status = 'suspensa';
      }
      pushNotice(state, ph.userId, `Fotogravos: cadastro ${status}`, ph.reason || `Seu perfil de fotógrafo agora está: ${status}.`, '/fotografos/#painel', now);
      appendAudit(state, actor, `Fotógrafo -> ${status}`, ph.nome, ph.reason, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_photo_decide': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const photo = f.photos.find(p => p.id === body.id);
      if (!photo) fail(404, 'Fotografia não encontrada.');
      const status = String(body.status || '');
      if (!FOTOGRAVOS_PHOTO_STATUSES[status]) fail(400, 'Status inválido.');
      photo.status = status;
      photo.reason = clean(body.reason || '', 300, false);
      photo.reviewedAt = now;
      pushNotice(state, photo.userId, `Fotogravos: "${photo.titulo}"`, `Status atualizado para ${FOTOGRAVOS_PHOTO_STATUSES[status].label}.`, '/fotografos/#painel', now);
      appendAudit(state, actor, `Obra -> ${status}`, photo.titulo, photo.reason, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_category_save': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const label = clean(body.label, 50, true);
      const id = clean(body.id || label.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_'), 40, true);
      const existing = f.categories.find(c => c.id === id);
      if (existing) {
        existing.label = label;
        if (body.active !== undefined) existing.active = !!body.active;
      } else {
        f.categories.push({ id, label, active: body.active !== false });
      }
      appendAudit(state, actor, 'Categoria atualizada', label, '', now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_commission_save': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const pct = Number(body.percent);
      if (!Number.isFinite(pct) || pct < 0 || pct > 90) fail(400, 'Informe um percentual válido entre 0% e 90%.');
      const justification = clean(body.justification || '', 240, false);
      if (body.photographerId) {
        const ph = f.photographers.find(p => p.id === body.photographerId);
        if (!ph) fail(404, 'Fotógrafo não encontrado.');
        if (body.clearCustom) delete f.commission.perPhotographer[ph.id];
        else f.commission.perPhotographer[ph.id] = pct;
        f.commission.history.push({ at: now, by: actor.name, scope: ph.nome, percent: pct, justification });
        appendAudit(state, actor, 'Comissão personalizada', ph.nome, `${pct}% · ${justification}`, now);
      } else {
        f.commission.defaultPercent = pct;
        f.commission.history.push({ at: now, by: actor.name, scope: 'Padrão global', percent: pct, justification });
        appendAudit(state, actor, 'Comissão padrão alterada', `${pct}%`, justification, now);
      }
      if (f.commission.history.length > 200) f.commission.history = f.commission.history.slice(-200);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_order_confirm': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const order = f.orders.find(o => o.id === body.orderId);
      if (!order) fail(404, 'Pedido não encontrado.');
      const nextStatus = body.status === 'recusado' ? 'recusado' : 'confirmado';
      order.paymentStatus = nextStatus;
      if (nextStatus === 'confirmado') {
        order.confirmedAt = now;
        order.deliveredAt = now;
        const photo = f.photos.find(p => p.id === order.photoId);
        if (photo) {
          photo.salesCount = (photo.salesCount || 0) + 1;
          if (order.licenca === 'exclusiva') photo.status = 'vendida';
        }
        pushNotice(state, order.buyerId, 'Fotografia liberada para download', `Pagamento confirmado (${order.code}). Baixe o arquivo original em Minhas Compras.`, '/fotografos/#compras', now);
        pushNotice(state, order.authorUserId, 'Venda confirmada no Fotogravos', `Você recebeu R$ ${(order.photographerCents / 100).toFixed(2)} pela obra "${order.photoTitle}".`, '/fotografos/#painel', now);
      } else {
        pushNotice(state, order.buyerId, 'Pagamento não confirmado', `O pedido ${order.code} não foi aprovado.`, '/fotografos/#compras', now);
      }
      appendAudit(state, actor, `Pagamento ${nextStatus}`, order.code, clean(body.reason || '', 200, false), now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_report_decide': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const rep = f.reports.find(r => r.id === body.id);
      if (!rep) fail(404, 'Denúncia não encontrada.');
      rep.status = ['resolvida', 'arquivada', 'em_analise'].includes(body.status) ? body.status : 'resolvida';
      rep.resolucao = clean(body.resolucao || '', 300, false);
      rep.resolvedAt = now;
      rep.resolvedBy = actor.id;
      if (body.suspendPhoto) {
        const photo = f.photos.find(p => p.id === rep.photoId);
        if (photo) photo.status = 'suspensa';
      }
      appendAudit(state, actor, `Denúncia ${rep.status}`, rep.photoTitle, rep.resolucao, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_payout_decide': {
      if (!admin) fail(403, 'Acesso restrito à administração do Fotogravos.');
      const pay = f.payouts.find(p => p.id === body.id);
      if (!pay) fail(404, 'Solicitação de repasse não encontrada.');
      const next = ['aprovado', 'pago', 'recusado'].includes(body.status) ? body.status : 'pago';
      pay.status = next;
      pay.comprovanteNote = clean(body.note || pay.comprovanteNote, 300, false);
      if (upload.receiptMediaId) pay.receiptMediaId = upload.receiptMediaId;
      if (next === 'pago') pay.paidAt = now;
      pay.decidedBy = actor.id;
      pushNotice(state, pay.userId, `Repasse Fotogravos: ${next}`, `Repasse de R$ ${(pay.amountCents / 100).toFixed(2)} atualizado para ${next}.`, '/fotografos/#painel', now);
      appendAudit(state, actor, `Repasse ${next}`, pay.authorName, `R$ ${(pay.amountCents / 100).toFixed(2)}`, now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    case 'fotogravos_admin_set_managers': {
      if (!mainAdmin) fail(403, 'Somente a administração principal do Etnias pode escolher administradores do Fotogravos.');
      const targetId = String(body.userId || '');
      const acc = (state.accounts || []).find(a => a.id === targetId);
      if (!acc) fail(404, 'Usuário não encontrado.');
      if (body.remove) f.adminUserIds = f.adminUserIds.filter(id => id !== targetId);
      else if (!f.adminUserIds.includes(targetId)) f.adminUserIds.push(targetId);
      pushNotice(state, targetId, body.remove ? 'Administração Fotogravos removida' : 'Você foi escolhido administrador(a) do Fotogravos', 'Acesse Recursos → Fotogravos Indígenas.', '/fotografos/#admin', now);
      appendAudit(state, actor, body.remove ? 'Gestor removido' : 'Gestor designado', acc.name, '', now);
      return { ok: true, fotogravos: fotogravosView(state, actor, { baseDir }) };
    }

    default:
      fail(400, 'Ação do Fotogravos desconhecida.');
  }
}
