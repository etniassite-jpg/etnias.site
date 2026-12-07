(function () {
'use strict';
const S = window.OpyShared;
if (!S) return;
const { make, button, api, apiGet, change, toast, showError, emptyState, shrinkPhoto } = S;

const MAX_GENERAL_PHOTOS = 10;
const MAX_VARIATIONS = 15;
const MAX_VAR_PHOTOS = 5;
const BR_UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
const PAYMENT_LABELS = {
  teste_pix: 'PIX (homologação)',
  teste_cartao: 'Cartão (homologação)',
  combinar_loja: 'Combinar direto com a loja'
};

let hubData = null;
let activeTab = 'vitrine'; // vitrine | carrinho | pedidos | vendas | divulgador | lojas
let searchQ = '';
let catFilter = '';
let salesStatusFilter = '';
let salesSearchQ = '';
let highlightOrderId = '';
const selectedCartKeys = new Set();
let cartSelectionInitialized = false;
let refCodeSession = new URLSearchParams(location.search).get('ref') || '';
if (refCodeSession) {
  try { sessionStorage.setItem('opy_market_ref', refCodeSession); } catch {}
} else {
  try { refCodeSession = sessionStorage.getItem('opy_market_ref') || ''; } catch {}
}

const fmtDate = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ts)) : '—';
const money = cents => `R$ ${(Number(cents || 0) / 100).toFixed(2).replace('.', ',')}`;
const parseCents = raw => {
  const norm = String(raw || '').replace(/[^\d.,]/g, '').replace(/\./g, '').replace(',', '.');
  return Math.round((Number(norm) || 0) * 100);
};

async function loadHub() {
  hubData = await apiGet({ view: 'market_hub' });
  const currentKeys = new Set((hubData?.cart || []).map(ci => ci.key || `${ci.productId}::${ci.variationId || ''}`));
  if (!cartSelectionInitialized) {
    currentKeys.forEach(k => selectedCartKeys.add(k));
    cartSelectionInitialized = true;
  } else {
    for (const k of [...selectedCartKeys]) if (!currentKeys.has(k)) selectedCartKeys.delete(k);
    for (const k of currentKeys) {
      if (!selectedCartKeys.has(k) && (hubData?.cart || []).length === 1) selectedCartKeys.add(k);
    }
  }
  return hubData;
}

// Disparo padronizado de eventos de rastreamento/pixels (§7: PageView, ProductView, Checkout, Purchase).
function trackMarketEvent(eventName, { pageId = '', productId = '', detail = '', valueCents = 0, tracking = null } = {}) {
  const value = Number((Math.max(0, Number(valueCents || 0)) / 100).toFixed(2));
  try {
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ event: `market_${eventName}`, marketEvent: eventName, pageId, productId, detail, value, currency: 'BRL', tracking });
    window.dispatchEvent(new CustomEvent('opy:market:track', { detail: { event: eventName, pageId, productId, detail, value, currency: 'BRL', tracking } }));
    const metaMap = { PageView: 'PageView', ProductView: 'ViewContent', Checkout: 'InitiateCheckout', Purchase: 'Purchase' };
    const gaMap = { PageView: 'page_view', ProductView: 'view_item', Checkout: 'begin_checkout', Purchase: 'purchase' };
    if (typeof window.fbq === 'function' && tracking?.metaPixelId) {
      window.fbq('track', metaMap[eventName] || eventName, { content_ids: productId ? [productId] : [], content_name: detail, value, currency: 'BRL' });
    }
    if (typeof window.gtag === 'function' && tracking?.ga4MeasurementId) {
      window.gtag('event', gaMap[eventName] || eventName, { send_to: tracking.ga4MeasurementId, currency: 'BRL', value, item_id: productId, item_name: detail });
    }
    if (typeof window.ttq?.track === 'function' && tracking?.tiktokPixelId) {
      window.ttq.track(metaMap[eventName] || eventName, { content_id: productId, content_name: detail, value, currency: 'BRL' });
    }
  } catch {}
  if (pageId || productId) {
    api({ action: 'market_track_event', event: eventName, pageId, productId, detail, valueCents }).catch(() => {});
  }
}

function readFileDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(Error('Não foi possível ler o arquivo.'));
    r.readAsDataURL(file);
  });
}

// Qualidade de mídia opcional (§1): 'original' (sem limite rígido / sem redução forçada) ou 'hd' (opcional máx. 1920px).
async function prepareProductImage(file, qualityMode = 'original') {
  if (qualityMode === 'hd') {
    const MAX_SIDE = 1920;
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = reject;
        i.src = url;
      });
      URL.revokeObjectURL(url);
      const maxDim = Math.max(img.naturalWidth || 1, img.naturalHeight || 1);
      if (maxDim > MAX_SIDE) {
        const scale = MAX_SIDE / maxDim;
        const w = Math.max(1, Math.round((img.naturalWidth || 1280) * scale));
        const h = Math.max(1, Math.round((img.naturalHeight || 1280) * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w; canvas.height = h;
        canvas.getContext('2d').drawImage(img, 0, 0, w, h);
        const blob = await new Promise(resolve => canvas.toBlob(b => resolve(b), 'image/webp', 0.92));
        if (blob) {
          const outName = (file.name || 'produto').replace(/\.[^.]+$/, '') + '.webp';
          const outFile = new File([blob], outName, { type: 'image/webp' });
          return await finalizeImageForTransfer(outFile);
        }
      }
    } catch {}
  }
  // Qualidade original preservada! Arquivos > 1.8 MB usam upload fragmentado (/api/uploads/*) sem limite rígido no JSON.
  return await finalizeImageForTransfer(file);
}

async function finalizeImageForTransfer(file) {
  if (file.size > 1.8 * 1024 * 1024 && window.OpyVideoUploader?.uploadFile) {
    const up = await window.OpyVideoUploader.uploadFile(file, { kind: 'image', context: 'mercado', waitForReady: false });
    const previewUrl = URL.createObjectURL(file);
    return { kind: 'uploaded', id: up.mediaId, name: file.name || 'foto.jpg', preview: previewUrl, size: file.size };
  }
  const data = await readFileDataUrl(file);
  return { kind: 'new', name: file.name || 'foto.jpg', data, preview: data, size: file.size };
}

function captureVideoFrameDataUrl(videoEl) {
  try {
    const w = videoEl.videoWidth || 1280;
    const h = videoEl.videoHeight || 720;
    const scale = Math.min(1, 1280 / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d').drawImage(videoEl, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.9);
  } catch {
    return '';
  }
}

function priceNode(p, overrideCents = 0) {
  const wrap = make('div', undefined, 'mk-price-wrap');
  if (overrideCents > 0) {
    wrap.append(make('strong', money(overrideCents), 'mk-price'));
    return wrap;
  }
  const hasPromo = p.promoPriceCents > 0 && (!p.priceCents || p.promoPriceCents < p.priceCents);
  if (hasPromo) {
    wrap.append(make('s', p.price, 'mk-price-old'), make('strong', p.promoPrice || money(p.promoPriceCents), 'mk-price mk-price-promo'));
    if (p.priceCents > 0) {
      const off = Math.round((1 - p.promoPriceCents / p.priceCents) * 100);
      if (off > 0) wrap.append(make('span', `-${off}%`, 'mk-promo-tag'));
    }
  } else {
    wrap.append(make('strong', p.price, 'mk-price'));
  }
  return wrap;
}

// Painel detalhado de um pedido para o Vendedor (usado tanto na aba Vendas quanto na aba Loja) (§4).
function buildSellerOrderCard(o, onReload, highlighted = false) {
  const li = make('li', undefined, 'mk-sale-card' + (highlighted ? ' is-highlighted' : ''));
  const head = make('div', undefined, 'mk-sale-head');
  const titleWrap = make('div');
  titleWrap.append(
    make('strong', `Pedido #${o.id.slice(0, 8)} · ${o.totalFormatted}`),
    make('small', `${o.storeName} · ${fmtDate(o.createdAt)} · ${PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod || 'PIX'}`)
  );
  const statusPill = make('span', o.statusLabel || o.status, 'mk-pill ' + (
    o.status === 'entregue' || o.status === 'pago' ? 'is-ok' :
    o.status === 'cancelado' ? 'is-danger' : 'is-warn'
  ));
  head.append(titleWrap, statusPill);
  li.append(head);

  const det = make('details', undefined, 'mk-sale-details');
  if (highlighted) det.open = true;
  det.append(make('summary', `Ver detalhes da transação (${(o.items || []).reduce((s, i) => s + (i.qty || 1), 0)} item(ns) · Comprador: ${o.buyerName})`));

  const body = make('div', undefined, 'mk-sale-body');
  // Itens do pedido
  const itemsSec = make('div', undefined, 'mk-sale-sec');
  itemsSec.append(make('h4', 'Itens comprados'));
  const itUl = make('ul', undefined, 'mk-sale-items');
  (o.items || []).forEach(it => {
    const row = make('li');
    const varTxt = it.variationLabel ? ` — Variação: ${it.variationLabel}` : '';
    row.append(
      make('span', `${it.qty}x ${it.title}${varTxt}`),
      make('strong', money(it.lineCents))
    );
    itUl.append(row);
  });
  itemsSec.append(itUl);
  body.append(itemsSec);

  // Dados completos do comprador (§8)
  const bi = o.buyerInfo || {};
  const buyerSec = make('div', undefined, 'mk-sale-sec');
  buyerSec.append(make('h4', 'Dados do comprador e entrega'));
  const infoLines = [
    ['Nome completo', bi.fullName || o.buyerName || '—'],
    bi.cpf ? ['CPF (nota fiscal)', bi.cpf] : null,
    bi.email ? ['E-mail', bi.email] : null,
    bi.phone ? ['Telefone / WhatsApp', bi.phone] : null,
    (bi.street || bi.cep) ? ['Endereço', [
      [bi.street, bi.number].filter(Boolean).join(', '),
      bi.complement,
      bi.neighborhood,
      [bi.city, bi.uf].filter(Boolean).join('/'),
      bi.cep ? `CEP ${bi.cep}` : ''
    ].filter(Boolean).join(' · ')] : null,
    o.notes ? ['Observações', o.notes] : null
  ].filter(Boolean);
  const dl = make('dl', undefined, 'mk-sale-dl');
  infoLines.forEach(([k, v]) => { dl.append(make('dt', k), make('dd', v)); });
  buyerSec.append(dl);
  body.append(buyerSec);

  // Entregas vinculadas (Etnias Entregas 2.0 · Melhor Envio) (§8, §9)
  if (Array.isArray(o.shipments) && o.shipments.length && window.OpyShipping?.renderShipmentCard) {
    const shipSec = make('div', undefined, 'mk-sale-sec');
    shipSec.append(make('h4', `Logística e etiquetas (${o.shipments.length} envio${o.shipments.length > 1 ? 's' : ''})`));
    if (o.freightCents > 0) {
      shipSec.append(make('small', `Produtos: ${o.productSubtotalFormatted || money(o.productSubtotalCents)} · Frete: ${o.freightFormatted || money(o.freightCents)} · Total: ${o.totalFormatted}`, 'set-desc'));
    }
    o.shipments.forEach(sh => shipSec.append(window.OpyShipping.renderShipmentCard(sh, { isSeller: true, onReload })));
    body.append(shipSec);
  }

  // Atualização de status e código de rastreio
  const ctrl = make('div', undefined, 'mk-sale-controls');
  const sel = make('select');
  sel.setAttribute('aria-label', 'Status do pedido');
  for (const [k, v] of [['aguardando_pagamento', 'Aguardando pagamento'], ['pago', 'Pago'], ['em_separacao', 'Em separação'], ['enviado', 'Enviado / Retirada liberada'], ['entregue', 'Entregue'], ['cancelado', 'Cancelado']]) {
    sel.append(new Option(v, k));
  }
  sel.value = o.status;
  const trackInp = make('input');
  trackInp.type = 'text';
  trackInp.maxLength = 80;
  trackInp.placeholder = 'Código de rastreio (opcional)';
  trackInp.value = o.trackingCode || '';
  const saveBtn = button('Atualizar pedido', async () => {
    saveBtn.disabled = true;
    try {
      await change({ action: 'market_order_status', orderId: o.id, status: sel.value, trackingCode: trackInp.value.trim() });
      toast('Status e rastreio do pedido atualizados!');
      await onReload();
    } catch (err) { showError(err.message); } finally { saveBtn.disabled = false; }
  }, ctrl);
  saveBtn.className = 'opy-primary cx-mini-btn';
  ctrl.prepend(sel, trackInp);
  body.append(ctrl);

  det.append(body);
  li.append(det);
  return li;
}

// Seção de Pixels e Ferramentas de Rastreamento de Marketing na loja (§7).
function renderPixelsSection(pg, onReload) {
  const st = pg.store || {};
  const tr = st.tracking || { enabled: false, metaPixelId: '', ga4MeasurementId: '', gtmId: '', tiktokPixelId: '' };
  const an = st.analytics || { pageViews: 0, productViews: 0, checkouts: 0, purchases: 0, revenueCents: 0, recentEvents: [] };

  const card = make('section', undefined, 'pf-card mk-pixels-card');
  card.append(
    make('h3', 'Pixels e rastreamento de marketing'),
    make('p', 'Configure seus identificadores de rastreamento para monitorar Page View, Product View, Checkout e Purchase com segurança.', 'set-desc')
  );

  // Funil de eventos nativo da loja em tempo real
  const kpiRow = make('div', undefined, 'mk-kpi-grid');
  const convRate = an.productViews > 0 ? `${((an.purchases / an.productViews) * 100).toFixed(1).replace('.', ',')}%` : '0%';
  for (const [label, val] of [
    ['Page View', String(an.pageViews || 0)],
    ['Product View', String(an.productViews || 0)],
    ['Checkout', String(an.checkouts || 0)],
    ['Purchase (Vendas)', `${an.purchases || 0} (${convRate})`]
  ]) {
    const k = make('div', undefined, 'mk-kpi-box');
    k.append(make('small', label), make('strong', val));
    kpiRow.append(k);
  }
  card.append(kpiRow);

  const form = make('form', undefined, 'mk-form');
  const grid = make('div', undefined, 'mk-form-grid');
  const field = (lbl, el) => { const l = make('label', lbl); l.append(el); return l; };

  const metaInp = make('input'); metaInp.maxLength = 20; metaInp.placeholder = 'Ex.: 123456789012345 (10 a 20 dígitos)'; metaInp.value = tr.metaPixelId || '';
  const ga4Inp = make('input'); ga4Inp.maxLength = 24; ga4Inp.placeholder = 'Ex.: G-XXXXXXXXXX'; ga4Inp.value = tr.ga4MeasurementId || '';
  const gtmInp = make('input'); gtmInp.maxLength = 20; gtmInp.placeholder = 'Ex.: GTM-XXXXXXX'; gtmInp.value = tr.gtmId || '';
  const ttInp = make('input'); ttInp.maxLength = 30; ttInp.placeholder = 'Ex.: C1234567890ABCDEF'; ttInp.value = tr.tiktokPixelId || '';
  const enWrap = make('label', undefined, 'mk-check-row');
  const enChk = make('input'); enChk.type = 'checkbox'; enChk.checked = tr.enabled !== false && !!(tr.metaPixelId || tr.ga4MeasurementId || tr.gtmId || tr.tiktokPixelId);
  enWrap.append(enChk, make('span', 'Ativar disparo de eventos (Page View, Product View, Checkout e Purchase)'));

  grid.append(
    field('Meta Pixel ID (Facebook / Instagram)', metaInp),
    field('Google Analytics 4 (Measurement ID)', ga4Inp),
    field('Google Tag Manager (GTM ID)', gtmInp),
    field('TikTok Pixel ID', ttInp)
  );
  const saveBtn = make('button', 'Salvar pixels e rastreamento', 'opy-primary');
  saveBtn.type = 'submit';
  form.append(grid, enWrap, saveBtn);
  form.onsubmit = async e => {
    e.preventDefault(); saveBtn.disabled = true;
    try {
      await change({
        action: 'market_store_pixels_save',
        pageId: pg.id || pg.pageId,
        enabled: enChk.checked || !!(metaInp.value.trim() || ga4Inp.value.trim() || gtmInp.value.trim() || ttInp.value.trim()),
        metaPixelId: metaInp.value.trim(),
        ga4MeasurementId: ga4Inp.value.trim(),
        gtmId: gtmInp.value.trim(),
        tiktokPixelId: ttInp.value.trim()
      });
      toast('Configurações de pixels e rastreamento salvas!');
      await onReload();
    } catch (err) { showError(err.message); } finally { saveBtn.disabled = false; }
  };
  card.append(form);

  if ((an.recentEvents || []).length) {
    const evDet = make('details', undefined, 'mk-sale-details');
    evDet.append(make('summary', `Últimos eventos registrados (${an.recentEvents.length})`));
    const ul = make('ul', undefined, 'mk-sale-items');
    an.recentEvents.slice(0, 12).forEach(ev => {
      const li = make('li');
      li.append(make('span', `${ev.event}${ev.detail ? ' · ' + ev.detail : ''}`), make('small', fmtDate(ev.at)));
      ul.append(li);
    });
    evDet.append(ul);
    card.append(evDet);
  }
  return card;
}

function renderStoreTab(pg, mountEl, hooks = {}) {
  if (!mountEl) return;
  const onReload = hooks.onReload || (() => {});
  const st = pg.store || { commercialStatus: 'nao_solicitada', commercialLabel: 'Não solicitada', approved: false, responsible: {}, documents: [], history: [] };
  const wrap = make('div', undefined, 'mk-store-panel');

  const topCard = make('section', undefined, 'pf-card mk-status-card');
  const head = make('div', undefined, 'pf-card-head');
  head.append(make('h2', `Loja · ${pg.name || pg.pageName}`));
  const pills = make('div', undefined, 'mk-pill-row');
  pills.append(
    make('span', `Página: ${pg.isPublic || pg.pagePublic ? 'Publicada' : (pg.statusLabel || pg.pageStatus)}`, 'mk-pill ' + ((pg.isPublic || pg.pagePublic) ? 'is-ok' : 'is-muted')),
    make('span', `Comercial: ${st.commercialLabel || st.commercialStatus}`, 'mk-pill ' + (st.approved ? 'is-ok' : ['recusada', 'suspensa'].includes(st.commercialStatus) ? 'is-danger' : 'is-warn'))
  );
  head.append(pills);
  topCard.append(head);
  topCard.append(make('p', st.approved
    ? 'Página e autorização comercial aprovadas! Gerencie produtos, variações, vendas, logística (Melhor Envio individual) e pixels de rastreamento desta loja.'
    : !(pg.isPublic || pg.pagePublic)
      ? 'A Página precisa ser aprovada pela administração antes de poder ser habilitada como loja comercial no Mercado.'
      : 'Página aprovada! Solicite abaixo a autorização comercial da Loja para liberar vendas e configurar sua conta Melhor Envio no Mercado.', 'set-desc'));

  if (st.pendingMessage) {
    const warn = make('div', undefined, 'mk-alert is-warn');
    warn.append(make('strong', 'Correção solicitada pela equipe:'), make('p', st.pendingMessage));
    topCard.append(warn);
  }
  if (st.decisionReason && ['recusada', 'suspensa'].includes(st.commercialStatus)) {
    const err = make('div', undefined, 'mk-alert is-danger');
    err.append(make('strong', st.commercialStatus === 'suspensa' ? 'Autorização comercial suspensa:' : 'Solicitação recusada:'), make('p', st.decisionReason));
    topCard.append(err);
  }
  wrap.append(topCard);

  const canManage = pg.canEdit || pg.canPostOfficial || hooks.ownerView;

  if (canManage && (!st.approved || hooks.showDocsAlways)) {
    const appCard = make('section', undefined, 'pf-card mk-app-card');
    appCard.append(
      make('h3', st.commercialStatus === 'nao_solicitada' ? 'Solicitar autorização comercial da loja' : 'Dados comerciais e documentação da loja'),
      make('p', 'Pessoas indígenas, associações, cooperativas, empreendedores e aliados podem participar. A Carteira Nacional do Artesão (número SICAB) é opcional e nunca impede a aprovação.', 'set-desc')
    );
    const resp = st.responsible || {};
    const form = make('form', undefined, 'mk-form');
    const grid = make('div', undefined, 'mk-form-grid');
    const field = (label, el) => { const l = make('label', label); l.append(el); return l; };

    const typeSel = make('select');
    for (const t of (st.responsibleTypes || [
      { id: 'pessoa_fisica', label: 'Pessoa Física' },
      { id: 'pessoa_juridica', label: 'Pessoa Jurídica (MEI / Empresa)' },
      { id: 'associacao', label: 'Associação' },
      { id: 'cooperativa', label: 'Cooperativa' },
      { id: 'outro', label: 'Outra modalidade coletiva' }
    ])) typeSel.append(new Option(t.label, t.id));
    typeSel.value = resp.type || 'pessoa_fisica';

    const nameInp = make('input'); nameInp.required = true; nameInp.maxLength = 100; nameInp.value = resp.fullName || S.state?.me?.name || '';
    const emailInp = make('input'); emailInp.type = 'email'; emailInp.maxLength = 100; emailInp.value = resp.email || pg.email || '';
    const phoneInp = make('input'); phoneInp.maxLength = 30; phoneInp.value = resp.phone || pg.whatsapp || pg.phone || '';
    const cityInp = make('input'); cityInp.required = true; cityInp.maxLength = 80; cityInp.value = resp.city || pg.city || '';
    const ufInp = make('input'); ufInp.maxLength = 2; ufInp.placeholder = 'UF (ex.: AM)'; ufInp.value = resp.uf || '';
    const cpfInp = make('input'); cpfInp.maxLength = 18; cpfInp.placeholder = 'Somente números (11 dígitos)'; cpfInp.value = resp.cpf || '';
    const cnpjInp = make('input'); cnpjInp.maxLength = 20; cnpjInp.placeholder = 'Opcional (14 dígitos)'; cnpjInp.value = resp.cnpj || '';
    const sicabInp = make('input'); sicabInp.maxLength = 18; sicabInp.placeholder = 'Opcional: UF + até 13 números (ex.: AM-1234567890123)'; sicabInp.value = resp.sicabNumber || '';
    const catInp = make('input'); catInp.required = true; catInp.maxLength = 60; catInp.value = resp.category || pg.category || 'Artesanato';
    const actTa = make('textarea'); actTa.rows = 3; actTa.required = true; actTa.maxLength = 800; actTa.value = resp.activityDescription || pg.about || '';

    grid.append(
      field('Tipo de responsável', typeSel),
      field('Nome completo do responsável', nameInp),
      field('E-mail de contato', emailInp),
      field('Telefone / WhatsApp', phoneInp),
      field('Cidade', cityInp),
      field('UF', ufInp),
      field('CPF', cpfInp),
      field('CNPJ (quando aplicável)', cnpjInp),
      field('Carteira Nacional do Artesão — Número SICAB (opcional)', sicabInp),
      field('Categoria comercial', catInp)
    );
    const subBtn = make('button', st.commercialStatus === 'nao_solicitada' ? 'Enviar solicitação comercial' : 'Atualizar e reenviar para análise', 'opy-primary');
    subBtn.type = 'submit';
    form.append(grid, field('Descrição da atividade comercial', actTa), subBtn);
    form.onsubmit = async e => {
      e.preventDefault(); subBtn.disabled = true;
      try {
        await change({
          action: 'market_store_apply',
          pageId: pg.id || pg.pageId,
          responsibleType: typeSel.value,
          fullName: nameInp.value,
          email: emailInp.value,
          phone: phoneInp.value,
          city: cityInp.value,
          uf: ufInp.value,
          cpf: cpfInp.value,
          cnpj: cnpjInp.value,
          sicabNumber: sicabInp.value,
          category: catInp.value,
          activityDescription: actTa.value
        });
        toast('Solicitação comercial enviada para análise da equipe Etnias.site.');
        await onReload();
      } catch (err) { showError(err.message); } finally { subBtn.disabled = false; }
    };
    appCard.append(form);

    const docBox = make('div', undefined, 'mk-doc-box');
    docBox.append(make('h4', 'Documentos da solicitação (imagem ou PDF até 2 MB)'));
    const docRow = make('div', undefined, 'mk-doc-upload');
    const docTypeSel = make('select');
    for (const dt of (st.docTypes || [
      { id: 'identificacao', label: 'Documento oficial de identificação (RG / CNH)' },
      { id: 'cpf', label: 'Cadastro de Pessoa Física (CPF)' },
      { id: 'cnpj', label: 'Comprovante CNPJ (quando aplicável)' },
      { id: 'carteira_artesao', label: 'Carteira Nacional do Artesão (SICAB)' },
      { id: 'representacao', label: 'Comprovante de vínculo ou representação' },
      { id: 'atividade_comercial', label: 'Documentação da atividade comercial' },
      { id: 'outro', label: 'Outro documento complementar' }
    ])) docTypeSel.append(new Option(dt.label, dt.id));
    const docFile = make('input'); docFile.type = 'file'; docFile.accept = 'image/png,image/jpeg,image/webp,application/pdf,.pdf';
    const docBtn = button('Enviar documento', async () => {
      let f = docFile.files[0]; if (!f) { showError('Escolha um arquivo (PNG, JPG, WebP ou PDF).'); return; }
      docBtn.disabled = true;
      try {
        if (/^image\//.test(f.type)) f = await shrinkPhoto(f, 1.8 * 1024 * 1024);
        if (f.size > 2 * 1024 * 1024) throw Error('Envie um arquivo de até 2 MB.');
        const data = await readFileDataUrl(f);
        await change({ action: 'market_store_doc_upload', pageId: pg.id || pg.pageId, docType: docTypeSel.value, docName: f.name, media: { name: f.name, data } });
        docFile.value = '';
        toast('Documento anexado com sucesso.');
        await onReload();
      } catch (err) { showError(err.message); } finally { docBtn.disabled = false; }
    }, docRow);
    docBtn.className = 'preview-secondary';
    docRow.prepend(docTypeSel, docFile);
    docBox.append(docRow);

    if ((st.documents || []).length) {
      const ul = make('ul', undefined, 'mk-doc-list');
      st.documents.forEach(d => {
        const li = make('li');
        li.append(make('strong', d.label || d.docType), make('span', `${d.name} · ${d.status}`));
        if (d.notes) li.append(make('small', d.notes));
        if (d.status !== 'conferido') {
          const rm = button('Remover', async () => {
            try { await change({ action: 'market_store_doc_remove', pageId: pg.id || pg.pageId, docId: d.id }); toast('Documento removido.'); await onReload(); } catch (err) { showError(err.message); }
          }, li);
          rm.className = 'preview-secondary cx-mini-btn';
        }
        ul.append(li);
      });
      docBox.append(ul);
    }
    appCard.append(docBox);
    wrap.append(appCard);
  }

  const prodCard = make('section', undefined, 'pf-card');
  const pHead = make('div', undefined, 'pf-card-head');
  pHead.append(make('h3', `Produtos da loja (${(pg.products || []).length})`));
  if (canManage && st.approved) {
    const newBtn = button('+ Cadastrar produto', () => openStoreProductDialog(pg, onReload), pHead);
    newBtn.className = 'opy-primary';
  }
  prodCard.append(pHead);
  if (!st.approved) {
    prodCard.append(make('p', 'O cadastro e a publicação de produtos ficam liberados assim que a autorização comercial da loja for aprovada.', 'pf-empty'));
  } else if (!(pg.products || []).length) {
    prodCard.append(make('p', canManage ? 'Nenhum produto cadastrado ainda. Clique em "+ Cadastrar produto".' : 'Nenhum produto disponível nesta loja no momento.', 'pf-empty'));
  } else {
    const grid = make('div', undefined, 'mk-grid');
    (pg.products || []).forEach(pr => {
      const card = make('article', undefined, 'mk-card');
      const pic = make('div', undefined, 'mk-card-pic');
      const imgUrl = pr.image || pr.images?.[0] || pr.variations?.find(v => v.images?.length)?.images?.[0];
      if (imgUrl) { const im = make('img'); im.src = imgUrl; im.alt = pr.title; im.loading = 'lazy'; pic.append(im); }
      else pic.append(make('span', pr.title.slice(0, 1).toUpperCase(), 'mk-card-init'));
      if (pr.video?.id) pic.append(make('span', '▶ Vídeo', 'mk-badge'));
      if (pr.suspended) pic.append(make('span', 'Suspenso', 'mk-badge is-danger'));
      const b = make('div', undefined, 'mk-card-body');
      b.append(make('small', pr.category), make('strong', pr.title), priceNode(pr), make('small', `Estoque: ${pr.stock ?? 10}${(pr.variations || []).length ? ` · ${pr.variations.length} variação(ões)` : ''}${pr.available === false ? ' · Indisponível' : ''}`));
      if (pr.commissionPct > 0) b.append(make('small', `Comissão divulgadores: ${pr.commissionPct}% (${pr.commissionStatus})`));
      const acts = make('div', undefined, 'mk-card-acts');
      const viewA = make('a', 'Abrir', 'preview-secondary cx-mini-btn'); viewA.href = '/mercado/?produto=' + encodeURIComponent(pr.id);
      acts.append(viewA);
      if (canManage) {
        const editB = button('Editar', () => openStoreProductDialog(pg, onReload, pr), acts);
        editB.className = 'preview-secondary cx-mini-btn';
        const boostB = button('Impulsionar', async () => {
          const days = prompt('Duração da campanha de impulsionamento em dias (3, 7, 14 ou 30):', '7');
          if (!days) return;
          try {
            await change({ action: 'market_campaign_create', pageId: pg.id || pg.pageId, productId: pr.id, days: Number(days), budget: '50,00' });
            toast('Campanha de impulsionamento enviada para aprovação do Gestor de Marketing.');
            await onReload();
          } catch (err) { showError(err.message); }
        }, acts);
        boostB.className = 'preview-secondary cx-mini-btn';
      }
      b.append(acts);
      card.append(pic, b);
      grid.append(card);
    });
    prodCard.append(grid);
  }
  wrap.append(prodCard);

  if (canManage && st.approved) {
    // Minha Loja → Entregas → Melhor Envio (§4 Multilojista completo)
    const meCard = make('section', undefined, 'pf-card');
    const meHost = make('div');
    meCard.append(meHost);
    if (window.OpyShipping?.renderSellerMelhorEnvioSection) {
      const storeShipments = (pg.orders || []).flatMap(o => Array.isArray(o.shipments) ? o.shipments : []);
      window.OpyShipping.renderSellerMelhorEnvioSection(meHost, {
        pageId: pg.id || pg.pageId || '',
        storeName: pg.name || pg.pageName || '',
        integration: pg.melhorEnvio || st.melhorEnvio || hubData?.sellerMelhorEnvio || null,
        preferences: pg.shippingPreferences || st.shippingPreferences || null,
        shipments: storeShipments,
        onReload
      });
    }
    wrap.append(meCard);

    // Minha Loja → Configurações → Entregas (§4.2)
    const shipAddrCard = make('section', undefined, 'pf-card');
    const shipAddrHost = make('div');
    shipAddrCard.append(shipAddrHost);
    if (window.OpyShipping?.renderSellerAddressesSection) {
      window.OpyShipping.renderSellerAddressesSection(shipAddrHost, {
        pageId: pg.id || pg.pageId || '',
        addresses: pg.shippingAddresses || st.shippingAddresses || hubData?.sellerAddresses || [],
        onReload
      });
    }
    wrap.append(shipAddrCard);
    wrap.append(renderPixelsSection(pg, onReload));
  }

  if (canManage && Array.isArray(pg.orders) && pg.orders.length) {
    const ordCard = make('section', undefined, 'pf-card');
    const oHead = make('div', undefined, 'pf-card-head');
    oHead.append(make('h3', `Pedidos recebidos (${pg.orders.length})`));
    const fullLink = make('a', 'Abrir relatório completo →', 'preview-secondary cx-mini-btn');
    fullLink.href = '/mercado/?tab=vendas';
    oHead.append(fullLink);
    ordCard.append(oHead);
    const ul = make('ul', undefined, 'mk-order-list');
    pg.orders.forEach(o => ul.append(buildSellerOrderCard(o, onReload, highlightOrderId === o.id)));
    ordCard.append(ul);
    wrap.append(ordCard);
  }

  mountEl.replaceChildren(wrap);
}

// Cadastro e edição completa de produto: Qualidade HD/Original (§1), Vídeo+Capa (§2), Variações (§5) e 10+5 fotos (§6).
function openStoreProductDialog(pg, onReload, existing = null) {
  const dlg = make('dialog', undefined, 'opy-dialog mk-dialog mk-dialog-wide');
  dlg.append(make('h2', (existing ? 'Editar produto · ' : 'Cadastrar produto na loja ') + (pg.name || pg.pageName)));
  const form = make('form', undefined, 'mk-form');
  const f = (label, el) => { const l = make('label', label); l.append(el); return l; };
  const title = make('input'); title.required = true; title.maxLength = 100; title.placeholder = 'Ex.: Cesto de arumã trançado'; title.value = existing?.title || '';
  const price = make('input'); price.required = true; price.maxLength = 30; price.placeholder = 'Ex.: 120,00'; price.value = existing?.priceCents ? (existing.priceCents / 100).toFixed(2).replace('.', ',') : (existing?.price || '');
  const promoPrice = make('input'); promoPrice.maxLength = 30; promoPrice.placeholder = 'Opcional (Ex.: 95,00)'; promoPrice.value = existing?.promoPriceCents ? (existing.promoPriceCents / 100).toFixed(2).replace('.', ',') : '';
  const stock = make('input'); stock.type = 'number'; stock.min = '0'; stock.value = String(existing?.stock ?? 10);
  const availWrap = make('label', undefined, 'mk-check-row');
  const availChk = make('input'); availChk.type = 'checkbox'; availChk.checked = existing ? existing.available !== false : true;
  availWrap.append(availChk, make('span', 'Produto disponível para venda na vitrine'));
  const comm = make('input'); comm.type = 'number'; comm.min = '0'; comm.max = '50'; comm.value = String(existing?.commissionPct ?? 0);
  const cat = make('select');
  for (const c of (hubData?.categories || ['Artesanato', 'Arte e grafismo', 'Alimentos', 'Moda e acessórios', 'Livros e música', 'Serviços', 'Outros'])) cat.append(new Option(c, c));
  if (existing?.category) cat.value = existing.category;
  const loc = make('input'); loc.maxLength = 80; loc.value = existing?.location ?? (pg.city || pg.responsible?.city || '');
  const desc = make('textarea'); desc.rows = 3; desc.required = true; desc.maxLength = 2000; desc.value = existing?.description || '';
  const extraInfo = make('textarea'); extraInfo.rows = 2; extraInfo.maxLength = 1000; extraInfo.placeholder = 'Dimensões, materiais, prazo de envio ou cuidados (opcional)'; extraInfo.value = existing?.extraInfo || '';

  // Etnias Entregas §4.1: Dados logísticos da embalagem do produto
  const exShip = existing?.shipping || {};
  const shipBox = make('div', undefined, 'mk-ship-pkg-box');
  const shipPhysWrap = make('label', undefined, 'mk-check-row');
  const shipPhysChk = make('input'); shipPhysChk.type = 'checkbox'; shipPhysChk.checked = exShip.isPhysical !== false;
  shipPhysWrap.append(shipPhysChk, make('span', 'Produto físico com entrega via Etnias Entregas (informe dimensões da embalagem)'));
  const shipWeight = make('input'); shipWeight.type = 'number'; shipWeight.step = '0.001'; shipWeight.min = '0.01'; shipWeight.max = '300'; shipWeight.placeholder = 'Ex.: 0.500'; shipWeight.value = exShip.weight ? String(exShip.weight) : '';
  const shipHeight = make('input'); shipHeight.type = 'number'; shipHeight.step = '0.1'; shipHeight.min = '1'; shipHeight.max = '200'; shipHeight.placeholder = 'Ex.: 12'; shipHeight.value = exShip.height ? String(exShip.height) : '';
  const shipWidth = make('input'); shipWidth.type = 'number'; shipWidth.step = '0.1'; shipWidth.min = '1'; shipWidth.max = '200'; shipWidth.placeholder = 'Ex.: 18'; shipWidth.value = exShip.width ? String(exShip.width) : '';
  const shipLength = make('input'); shipLength.type = 'number'; shipLength.step = '0.1'; shipLength.min = '1'; shipLength.max = '200'; shipLength.placeholder = 'Ex.: 24'; shipLength.value = exShip.length ? String(exShip.length) : '';
  const shipDeclared = make('input'); shipDeclared.type = 'number'; shipDeclared.step = '0.01'; shipDeclared.min = '0'; shipDeclared.placeholder = 'Opcional (padrão = preço)'; shipDeclared.value = exShip.declaredValue ? String(exShip.declaredValue) : '';
  const shipOriginSel = make('select');
  shipOriginSel.append(new Option('Usar endereço padrão da loja', ''));
  const availAddrs = (pg.shippingAddresses || hubData?.sellerAddresses || []).filter(a => a.active !== false);
  availAddrs.forEach(a => shipOriginSel.append(new Option(`${a.addressName} (${a.city}/${a.state} · CEP ${a.postalCode})`, a.id)));
  if (exShip.originAddressId) shipOriginSel.value = exShip.originAddressId;
  const shipGrid = make('div', undefined, 'mk-form-grid');
  shipGrid.append(
    f('Peso da embalagem (kg)', shipWeight),
    f('Altura da embalagem (cm)', shipHeight),
    f('Largura da embalagem (cm)', shipWidth),
    f('Comprimento da embalagem (cm)', shipLength),
    f('Valor declarado (R$)', shipDeclared),
    f('Endereço de origem', shipOriginSel)
  );
  shipPhysChk.onchange = () => { shipGrid.hidden = !shipPhysChk.checked; };
  shipGrid.hidden = !shipPhysChk.checked;
  shipBox.append(shipPhysWrap, shipGrid);

  // §1: Opção de qualidade das mídias (Original sem limite rígido vs HD opcional)
  const qualitySel = make('select');
  qualitySel.append(
    new Option('Qualidade original (alta resolução — sem redimensionamento rígido)', 'original'),
    new Option('Resolução máxima HD (1920px · opcional, mais leve)', 'hd')
  );
  qualitySel.value = existing?.mediaQuality || 'original';

  // §6: Galeria geral ampliada (até 10 fotos gerais + até 5 fotos por variação)
  const items = (existing?.photos || []).map(ph => ({ kind: 'kept', id: ph.id, preview: ph.url }));
  const galBox = make('div', undefined, 'mk-gal-mgr');
  const galHead = make('div', undefined, 'mk-gal-head');
  const galCount = make('strong', '', 'mk-gal-count');
  const galStatus = make('small', '', 'set-desc');
  const addInput = make('input'); addInput.type = 'file'; addInput.multiple = true; addInput.accept = 'image/png,image/jpeg,image/webp'; addInput.hidden = true;
  const replaceInput = make('input'); replaceInput.type = 'file'; replaceInput.accept = 'image/png,image/jpeg,image/webp'; replaceInput.hidden = true;
  let replaceIdx = -1;
  const addBtn = button('+ Adicionar fotos', () => addInput.click(), galHead);
  addBtn.type = 'button'; addBtn.className = 'preview-secondary';
  galHead.append(galCount);
  const galGrid = make('div', undefined, 'mk-gal-slots');

  const renderGallery = () => {
    const free = Math.max(0, MAX_GENERAL_PHOTOS - items.length);
    galCount.textContent = `${items.length} / ${MAX_GENERAL_PHOTOS} fotos gerais · ${free} vaga(s)`;
    addBtn.disabled = free === 0;
    galGrid.replaceChildren();
    items.forEach((it, idx) => {
      const tile = make('div', undefined, 'mk-gal-tile' + (idx === 0 ? ' is-main' : ''));
      const img = make('img'); img.src = it.preview; img.alt = `Foto ${idx + 1}`;
      tile.append(img);
      if (idx === 0) tile.append(make('span', 'Principal', 'mk-gal-main-badge'));
      const tools = make('div', undefined, 'mk-gal-tools');
      if (idx > 0) {
        const mkMain = button('★', () => { const [m] = items.splice(idx, 1); items.unshift(m); renderGallery(); }, tools);
        mkMain.type = 'button'; mkMain.title = 'Definir como principal';
        const left = button('←', () => { [items[idx - 1], items[idx]] = [items[idx], items[idx - 1]]; renderGallery(); }, tools);
        left.type = 'button'; left.title = 'Mover para esquerda';
      }
      if (idx < items.length - 1) {
        const right = button('→', () => { [items[idx + 1], items[idx]] = [items[idx], items[idx + 1]]; renderGallery(); }, tools);
        right.type = 'button'; right.title = 'Mover para direita';
      }
      const rep = button('↻', () => { replaceIdx = idx; replaceInput.click(); }, tools);
      rep.type = 'button'; rep.title = 'Substituir foto';
      const del = button('✕', () => { items.splice(idx, 1); renderGallery(); }, tools);
      del.type = 'button'; del.title = 'Excluir foto';
      tile.append(tools);
      galGrid.append(tile);
    });
  };
  addInput.onchange = async () => {
    const files = Array.from(addInput.files || []).slice(0, MAX_GENERAL_PHOTOS - items.length);
    if (!files.length) return;
    addBtn.disabled = true;
    galStatus.textContent = `Processando ${files.length} foto(s) em qualidade ${qualitySel.value === 'hd' ? 'HD' : 'original'}…`;
    try {
      for (const file of files) {
        const prepared = await prepareProductImage(file, qualitySel.value);
        items.push(prepared);
      }
    } catch (err) { showError(err.message); }
    galStatus.textContent = '';
    addInput.value = '';
    renderGallery();
  };
  replaceInput.onchange = async () => {
    const file = replaceInput.files?.[0];
    if (file && replaceIdx >= 0 && replaceIdx < items.length) {
      galStatus.textContent = 'Processando foto substituta…';
      try {
        items[replaceIdx] = await prepareProductImage(file, qualitySel.value);
      } catch (err) { showError(err.message); }
      galStatus.textContent = '';
      renderGallery();
    }
    replaceInput.value = '';
    replaceIdx = -1;
  };
  renderGallery();
  galBox.append(galHead, galStatus, galGrid, addInput, replaceInput);

  // §2: Vídeo do produto com Capa / Banner (seleção automática de frame ou envio manual)
  let videoState = existing?.video?.id
    ? { keptId: existing.video.id, url: existing.video.url, name: existing.video.name, uploadedId: '', removed: false, coverUrl: existing.video.coverUrl || '', coverData: '', coverName: '', coverUploadedId: '', coverRemoved: false }
    : { keptId: '', url: '', name: '', uploadedId: '', removed: false, coverUrl: '', coverData: '', coverName: '', coverUploadedId: '', coverRemoved: false };

  const vidBox = make('div', undefined, 'mk-vid-mgr');
  const vidActs = make('div', undefined, 'mk-card-acts');
  const vidFileInp = make('input'); vidFileInp.type = 'file'; vidFileInp.accept = 'video/*,.mp4,.mov,.webm,.m4v'; vidFileInp.hidden = true;
  const covFileInp = make('input'); covFileInp.type = 'file'; covFileInp.accept = 'image/png,image/jpeg,image/webp'; covFileInp.hidden = true;
  const vidStatus = make('small', '', 'set-desc');
  const vidStage = make('div', undefined, 'mk-vid-stage');

  const renderVideoUi = () => {
    vidStage.replaceChildren();
    const hasVid = !videoState.removed && !!(videoState.uploadedId || videoState.keptId);
    if (!hasVid) {
      vidStage.append(make('p', 'Nenhum vídeo adicionado. Envie um vídeo do produto para mostrar detalhes em movimento.', 'set-desc'));
      return;
    }
    const row = make('div', undefined, 'mk-vid-preview-grid');
    const vWrap = make('div', undefined, 'mk-vid-col');
    const vEl = make('video');
    vEl.src = videoState.url;
    vEl.controls = true;
    vEl.playsInline = true;
    vEl.muted = true;
    vEl.preload = 'metadata';
    if (videoState.coverUrl) vEl.poster = videoState.coverUrl;
    vWrap.append(vEl);
    const frameBtn = button('Capturar frame atual como capa', () => {
      const cap = captureVideoFrameDataUrl(vEl);
      if (!cap) { showError('Reproduza ou pause o vídeo em um instante visível para capturar o frame.'); return; }
      videoState.coverData = cap;
      videoState.coverName = 'capa-frame.jpg';
      videoState.coverUploadedId = '';
      videoState.coverUrl = cap;
      videoState.coverRemoved = false;
      toast('Frame capturado como capa do vídeo!');
      renderVideoUi();
    }, vWrap);
    frameBtn.type = 'button'; frameBtn.className = 'preview-secondary cx-mini-btn';

    const cWrap = make('div', undefined, 'mk-vid-col');
    cWrap.append(make('strong', 'Capa / banner do vídeo'));
    if (videoState.coverUrl) {
      const cImg = make('img', undefined, 'mk-vid-cover-img');
      cImg.src = videoState.coverUrl;
      cImg.alt = 'Capa do vídeo do produto';
      cWrap.append(cImg);
    } else {
      cWrap.append(make('p', 'Sem capa definida — capture um frame ou envie uma imagem.', 'set-desc'));
    }
    const cBtns = make('div', undefined, 'mk-card-acts');
    const upCovBtn = button('Enviar capa manual', () => covFileInp.click(), cBtns);
    upCovBtn.type = 'button'; upCovBtn.className = 'preview-secondary cx-mini-btn';
    if (videoState.coverUrl) {
      const rmCovBtn = button('Remover capa', () => {
        videoState.coverUrl = ''; videoState.coverData = ''; videoState.coverUploadedId = ''; videoState.coverRemoved = true;
        renderVideoUi();
      }, cBtns);
      rmCovBtn.type = 'button'; rmCovBtn.className = 'preview-secondary cx-mini-btn';
    }
    const rmVidBtn = button('Remover vídeo', () => {
      videoState = { keptId: '', url: '', name: '', uploadedId: '', removed: true, coverUrl: '', coverData: '', coverName: '', coverUploadedId: '', coverRemoved: true };
      renderVideoUi();
    }, cBtns);
    rmVidBtn.type = 'button'; rmVidBtn.className = 'preview-secondary cx-mini-btn';
    cWrap.append(cBtns);
    row.append(vWrap, cWrap);
    vidStage.append(row);

    // Captura automática de frame inicial quando o vendedor acabou de selecionar um vídeo novo e ainda não há capa.
    if (!videoState.coverUrl && videoState.url.startsWith('blob:')) {
      vEl.addEventListener('loadeddata', () => {
        try { vEl.currentTime = Math.min(0.6, (vEl.duration || 1) / 3); } catch {}
      }, { once: true });
      vEl.addEventListener('seeked', () => {
        if (videoState.coverUrl) return;
        const cap = captureVideoFrameDataUrl(vEl);
        if (cap) {
          videoState.coverData = cap;
          videoState.coverName = 'capa-auto.jpg';
          videoState.coverUrl = cap;
          renderVideoUi();
        }
      }, { once: true });
    }
  };

  const pickVidBtn = button('+ Enviar vídeo do produto', () => vidFileInp.click(), vidActs);
  pickVidBtn.type = 'button'; pickVidBtn.className = 'preview-secondary';
  vidFileInp.onchange = async () => {
    const file = vidFileInp.files?.[0];
    if (!file) return;
    if (!window.OpyVideoUploader?.uploadFile) { showError('Uploader de vídeo indisponível.'); return; }
    pickVidBtn.disabled = true;
    vidStatus.textContent = 'Enviando vídeo…';
    try {
      const up = await window.OpyVideoUploader.uploadFile(file, {
        kind: 'video',
        context: 'mercado',
        waitForReady: false,
        onProgress: p => { if (p?.label) vidStatus.textContent = p.label; }
      });
      videoState = {
        keptId: '',
        uploadedId: up.mediaId,
        url: URL.createObjectURL(file),
        name: file.name || 'produto.mp4',
        removed: false,
        coverUrl: '',
        coverData: '',
        coverName: '',
        coverUploadedId: '',
        coverRemoved: false
      };
      vidStatus.textContent = 'Vídeo enviado! Frame automático será sugerido como capa (você pode alterar).';
      renderVideoUi();
    } catch (err) {
      vidStatus.textContent = '';
      showError(err.message);
    } finally {
      pickVidBtn.disabled = false;
      vidFileInp.value = '';
    }
  };
  covFileInp.onchange = async () => {
    const file = covFileInp.files?.[0];
    if (!file) return;
    try {
      const prep = await prepareProductImage(file, qualitySel.value);
      if (prep.kind === 'uploaded') {
        videoState.coverUploadedId = prep.id;
        videoState.coverData = '';
      } else {
        videoState.coverData = prep.data;
        videoState.coverName = prep.name;
        videoState.coverUploadedId = '';
      }
      videoState.coverUrl = prep.preview;
      videoState.coverRemoved = false;
      toast('Capa manual definida!');
      renderVideoUi();
    } catch (err) { showError(err.message); } finally { covFileInp.value = ''; }
  };
  renderVideoUi();
  vidBox.append(vidActs, vidStatus, vidStage, vidFileInp, covFileInp);

  // §5 e §6: Variações de produto (modelo, cor, tamanho, preço opcional, estoque e até 5 fotos por variação)
  const variations = (existing?.variations || []).map(v => ({
    id: v.id || '',
    model: v.model || '',
    color: v.color || '',
    size: v.size || '',
    priceText: v.priceCents ? (v.priceCents / 100).toFixed(2).replace('.', ',') : '',
    stock: Number(v.stock ?? 5),
    photos: (v.photos || []).map(ph => ({ kind: 'kept', id: ph.id, preview: ph.url }))
  }));
  const varBox = make('div', undefined, 'mk-var-mgr');
  const varHead = make('div', undefined, 'mk-gal-head');
  const varCount = make('strong', '');
  const addVarBtn = button('+ Adicionar variação (cor / modelo / tamanho)', () => {
    if (variations.length >= MAX_VARIATIONS) { showError(`Limite de ${MAX_VARIATIONS} variações atingido.`); return; }
    variations.push({ id: '', model: '', color: '', size: '', priceText: '', stock: 5, photos: [] });
    renderVariations();
  }, varHead);
  addVarBtn.type = 'button'; addVarBtn.className = 'preview-secondary';
  varHead.append(varCount);
  const varList = make('div', undefined, 'mk-var-list');

  const syncStockFromVariations = () => {
    if (variations.length) {
      const sum = variations.reduce((s, v) => s + Math.max(0, Number(v.stock) || 0), 0);
      stock.value = String(sum);
      stock.disabled = true;
    } else {
      stock.disabled = false;
    }
  };

  const renderVariations = () => {
    varCount.textContent = variations.length
      ? `${variations.length} variação(ões) · até ${MAX_VAR_PHOTOS} fotos por variação`
      : 'Sem variações (produto único)';
    addVarBtn.disabled = variations.length >= MAX_VARIATIONS;
    syncStockFromVariations();
    varList.replaceChildren();
    variations.forEach((v, idx) => {
      const row = make('div', undefined, 'mk-var-card');
      const rHead = make('div', undefined, 'mk-gal-head');
      rHead.append(make('strong', `Variação #${idx + 1}`));
      const rmV = button('Remover variação', () => { variations.splice(idx, 1); renderVariations(); }, rHead);
      rmV.type = 'button'; rmV.className = 'preview-secondary cx-mini-btn';

      const g = make('div', undefined, 'mk-var-fields');
      const mInp = make('input'); mInp.placeholder = 'Modelo (ex.: Trançado)'; mInp.maxLength = 60; mInp.value = v.model; mInp.oninput = () => { v.model = mInp.value; };
      const cInp = make('input'); cInp.placeholder = 'Cor (ex.: Vermelho)'; cInp.maxLength = 40; cInp.value = v.color; cInp.oninput = () => { v.color = cInp.value; };
      const sInp = make('input'); sInp.placeholder = 'Tamanho (ex.: M, G, 40)'; sInp.maxLength = 30; sInp.value = v.size; sInp.oninput = () => { v.size = sInp.value; };
      const pInp = make('input'); pInp.placeholder = 'Preço específico (opcional)'; pInp.maxLength = 24; pInp.value = v.priceText; pInp.oninput = () => { v.priceText = pInp.value; };
      const stInp = make('input'); stInp.type = 'number'; stInp.min = '0'; stInp.placeholder = 'Estoque'; stInp.value = String(v.stock); stInp.oninput = () => { v.stock = Math.max(0, Number(stInp.value) || 0); syncStockFromVariations(); };
      g.append(f('Modelo', mInp), f('Cor', cInp), f('Tamanho', sInp), f('Preço (R$) — opcional', pInp), f('Estoque', stInp));

      // Mini-galeria de até 5 fotos desta variação (§6)
      const vPhotoWrap = make('div', undefined, 'mk-var-photos');
      const vpInp = make('input'); vpInp.type = 'file'; vpInp.multiple = true; vpInp.accept = 'image/png,image/jpeg,image/webp'; vpInp.hidden = true;
      const vpBar = make('div', undefined, 'mk-gal-head');
      const vpAdd = button(`+ Fotos desta variação (${v.photos.length}/${MAX_VAR_PHOTOS})`, () => vpInp.click(), vpBar);
      vpAdd.type = 'button'; vpAdd.className = 'preview-secondary cx-mini-btn';
      vpAdd.disabled = v.photos.length >= MAX_VAR_PHOTOS;
      vpInp.onchange = async () => {
        const files = Array.from(vpInp.files || []).slice(0, MAX_VAR_PHOTOS - v.photos.length);
        if (!files.length) return;
        vpAdd.disabled = true;
        try {
          for (const file of files) v.photos.push(await prepareProductImage(file, qualitySel.value));
        } catch (err) { showError(err.message); }
        vpInp.value = '';
        renderVariations();
      };
      const vpThumbs = make('div', undefined, 'mk-gal-slots is-compact');
      v.photos.forEach((ph, pIdx) => {
        const t = make('div', undefined, 'mk-gal-tile');
        const im = make('img'); im.src = ph.preview; im.alt = '';
        const tools = make('div', undefined, 'mk-gal-tools');
        const delP = button('✕', () => { v.photos.splice(pIdx, 1); renderVariations(); }, tools);
        delP.type = 'button'; delP.title = 'Remover foto';
        t.append(im, tools);
        vpThumbs.append(t);
      });
      vPhotoWrap.append(vpBar, vpThumbs, vpInp);
      row.append(rHead, g, vPhotoWrap);
      varList.append(row);
    });
  };
  renderVariations();
  varBox.append(varHead, varList);

  const acts = make('div', undefined, 'cx-dialog-acts');
  const cancel = button('Cancelar', () => dlg.close(), acts); cancel.type = 'button'; cancel.className = 'preview-secondary';
  const save = make('button', existing ? 'Salvar alterações' : 'Publicar produto', 'opy-primary'); save.type = 'submit'; acts.append(save);
  form.append(
    f('Nome do produto *', title),
    f('Preço (R$) *', price),
    f('Preço promocional (R$) — opcional', promoPrice),
    f('Estoque (somado automaticamente se houver variações)', stock),
    availWrap,
    f('Comissão sugerida para divulgadores (%) — opcional', comm),
    f('Categoria', cat),
    f('Cidade / UF', loc),
    f('Descrição completa *', desc),
    f('Informações adicionais (opcional)', extraInfo),
    f('Logística e dimensões da embalagem (Etnias Entregas)', shipBox),
    f('Qualidade das imagens enviadas', qualitySel),
    f(`Galeria de fotografias gerais (até ${MAX_GENERAL_PHOTOS} fotos · a primeira é a principal)`, galBox),
    f('Vídeo do produto e capa/banner (opcional)', vidBox),
    f(`Variações do produto — modelos, cores e tamanhos (até ${MAX_VAR_PHOTOS} fotos por variação)`, varBox),
    acts
  );
  form.onsubmit = async e => {
    e.preventDefault();
    const hasAnyMedia = items.length > 0 || variations.some(v => v.photos.length > 0) || (!videoState.removed && !!(videoState.uploadedId || videoState.keptId));
    if (!hasAnyMedia) { showError('Adicione pelo menos 1 fotografia ou vídeo do produto.'); return; }
    save.disabled = true;
    try {
      const priceCents = parseCents(price.value);
      const promoPriceCents = parseCents(promoPrice.value);
      const keepPhotos = items.filter(it => it.kind === 'kept').map(it => it.id);
      const photos = items.filter(it => it.kind === 'new').map(it => ({ name: it.name, data: it.data }));
      const uploadedPhotoIds = items.filter(it => it.kind === 'uploaded').map(it => it.id);
      let mainIndex = 0;
      if (items[0]?.kind === 'new') mainIndex = keepPhotos.length;
      else if (items[0]?.kind === 'uploaded') mainIndex = keepPhotos.length + photos.length;

      const variationsPayload = variations.map(v => ({
        ...(v.id ? { id: v.id } : {}),
        model: v.model.trim(),
        color: v.color.trim(),
        size: v.size.trim(),
        priceCents: parseCents(v.priceText),
        stock: Math.max(0, Number(v.stock) || 0),
        keepPhotos: v.photos.filter(ph => ph.kind === 'kept').map(ph => ph.id),
        photos: v.photos.filter(ph => ph.kind === 'new').map(ph => ({ name: ph.name, data: ph.data })),
        uploadedPhotoIds: v.photos.filter(ph => ph.kind === 'uploaded').map(ph => ph.id)
      }));

      await change({
        action: 'market_save',
        ...(existing ? { id: existing.id } : {}),
        pageId: pg.id || pg.pageId,
        title: title.value,
        price: priceCents ? money(priceCents) : price.value,
        priceCents,
        promoPriceCents,
        available: !!availChk.checked,
        extraInfo: extraInfo.value,
        mediaQuality: qualitySel.value,
        stock: Number(stock.value) || 0,
        commissionPct: Number(comm.value) || 0,
        category: cat.value,
        location: loc.value,
        description: desc.value,
        keepPhotos,
        mainIndex,
        photos,
        uploadedPhotoIds,
        variations: variationsPayload,
        shipping: {
          isPhysical: !!shipPhysChk.checked,
          ...(shipWeight.value ? { weight: shipWeight.value } : {}),
          ...(shipHeight.value ? { height: shipHeight.value } : {}),
          ...(shipWidth.value ? { width: shipWidth.value } : {}),
          ...(shipLength.value ? { length: shipLength.value } : {}),
          ...(shipDeclared.value ? { declaredValue: shipDeclared.value } : {}),
          originAddressId: shipOriginSel.value || ''
        },
        ...(videoState.removed ? { removeVideo: true } : {}),
        ...(videoState.uploadedId ? { uploadedVideoId: videoState.uploadedId } : {}),
        ...(videoState.coverRemoved ? { removeVideoCover: true } : {}),
        ...(videoState.coverUploadedId ? { uploadedVideoCoverId: videoState.coverUploadedId } : {}),
        ...(videoState.coverData ? { videoCover: { name: videoState.coverName || 'capa.jpg', data: videoState.coverData } } : {})
      });
      dlg.close();
      toast(existing ? 'Produto atualizado!' : 'Produto cadastrado na loja e publicado no Mercado!');
      await onReload();
    } catch (err) { showError(err.message); save.disabled = false; }
  };
  dlg.append(form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// Formulário reutilizável de cadastro completo do comprador (§8) + cotação multi-origem Etnias Entregas (§5, §6).
function buildBuyerCheckoutFields(profile = {}, { getItems = null, onFreightChange = null } = {}) {
  const bp = profile || {};
  const box = make('div', undefined, 'mk-buyer-form');
  box.append(make('h3', 'Dados do comprador e endereço de entrega'));
  const grid = make('div', undefined, 'mk-form-grid');
  const f = (lbl, el) => { const l = make('label', lbl); l.append(el); return l; };

  const fullName = make('input'); fullName.required = true; fullName.maxLength = 120; fullName.placeholder = 'Nome completo'; fullName.value = bp.fullName || '';
  const cpf = make('input'); cpf.maxLength = 18; cpf.placeholder = '000.000.000-00 (para nota fiscal)'; cpf.value = bp.cpf || '';
  const email = make('input'); email.type = 'email'; email.required = true; email.maxLength = 120; email.placeholder = 'seu@email.com'; email.value = bp.email || '';
  const phone = make('input'); phone.type = 'tel'; phone.required = true; phone.maxLength = 30; phone.placeholder = '(DDD) 90000-0000'; phone.value = bp.phone || '';

  const cepWrap = make('div', undefined, 'ship-cep-row');
  const cep = make('input'); cep.required = true; cep.maxLength = 10; cep.placeholder = '00000-000'; cep.value = bp.cep || '';
  const cepLookupBtn = make('button', 'Buscar CEP', 'preview-secondary');
  cepLookupBtn.type = 'button';
  cepWrap.append(cep, cepLookupBtn);

  const street = make('input'); street.required = true; street.maxLength = 140; street.placeholder = 'Rua, avenida, aldeia ou estrada'; street.value = bp.street || '';
  const number = make('input'); number.required = true; number.maxLength = 24; number.placeholder = 'Número ou S/N'; number.value = bp.number || '';
  const complement = make('input'); complement.maxLength = 80; complement.placeholder = 'Apto, bloco, referência (opcional)'; complement.value = bp.complement || '';
  const neighborhood = make('input'); neighborhood.maxLength = 80; neighborhood.placeholder = 'Bairro / comunidade (opcional)'; neighborhood.value = bp.neighborhood || '';
  const city = make('input'); city.required = true; city.maxLength = 80; city.placeholder = 'Cidade'; city.value = bp.city || '';
  const uf = make('select'); uf.required = true;
  uf.append(new Option('Selecione a UF', ''));
  BR_UFS.forEach(u => uf.append(new Option(u, u)));
  if (bp.uf) uf.value = bp.uf.toUpperCase();

  grid.append(
    f('Nome completo *', fullName),
    f('CPF (opcional / emissão fiscal)', cpf),
    f('E-mail *', email),
    f('Telefone / WhatsApp *', phone),
    f('CEP *', cepWrap),
    f('Endereço completo (rua/avenida) *', street),
    f('Número *', number),
    f('Complemento (opcional)', complement),
    f('Bairro (opcional)', neighborhood),
    f('Cidade *', city),
    f('Estado (UF) *', uf)
  );

  // Bloco de cotação multi-vendedor / multi-origem (Etnias Entregas §5, §6)
  const shipQuoteWrap = make('section', undefined, 'ship-checkout-box');
  let shippingGroups = [];
  const selectedByGroup = new Map(); // groupKey -> { quoteId, priceCents, label }
  let lastQuotedCep = '';

  const getFreightTotalCents = () => [...selectedByGroup.values()].reduce((s, x) => s + Number(x.priceCents || 0), 0);
  const getShippingSelections = () => {
    const out = {};
    for (const [gk, sel] of selectedByGroup.entries()) if (sel?.quoteId) out[gk] = sel.quoteId;
    return out;
  };
  const emitFreight = () => { if (onFreightChange) onFreightChange({ totalFreightCents: getFreightTotalCents(), groups: shippingGroups, selections: getShippingSelections() }); };

  const paintQuotes = () => {
    shipQuoteWrap.replaceChildren();
    const headRow = make('div', undefined, 'ship-addr-top');
    headRow.append(make('h4', 'Opções de frete (Etnias Entregas · Melhor Envio)'));
    const qBtn = make('button', 'Calcular frete pelo CEP', 'preview-secondary');
    qBtn.type = 'button';
    qBtn.onclick = () => runQuote();
    headRow.append(qBtn);
    shipQuoteWrap.append(headRow);

    if (!shippingGroups.length) {
      shipQuoteWrap.append(make('p', 'Informe seu CEP e clique em "Calcular frete pelo CEP" para consultar transportadoras, valores e prazos em tempo real para cada origem.', 'set-desc'));
      return;
    }

    shippingGroups.forEach(g => {
      const gCard = make('div', undefined, 'ship-group-card');
      gCard.append(
        make('strong', g.label),
        make('small', `Itens: ${(g.items || []).map(i => `${i.qty}x ${i.title}`).join(', ')}`, 'set-desc')
      );
      if (g.error) {
        gCard.append(make('p', g.error, 'pay-alert-bad'));
      } else if (!(g.options || []).length) {
        gCard.append(make('p', 'Nenhuma modalidade disponível para este trecho.', 'set-desc'));
      } else {
        const list = make('div', undefined, 'ship-radio-list');
        g.options.forEach(opt => {
          const curSel = selectedByGroup.get(g.groupKey);
          const lbl = make('label', undefined, 'ship-radio-opt' + (curSel?.quoteId === opt.quoteId ? ' is-selected' : ''));
          const rd = make('input');
          rd.type = 'radio';
          rd.name = `ship_grp_${g.shipmentNumber}`;
          rd.checked = curSel?.quoteId === opt.quoteId;
          rd.onchange = () => {
            selectedByGroup.set(g.groupKey, { quoteId: opt.quoteId, priceCents: opt.priceCents, label: `${opt.companyName} · ${opt.serviceName}` });
            paintQuotes();
            emitFreight();
          };
          const meta = make('span');
          meta.append(make('strong', `${opt.companyName} · ${opt.serviceName}`), make('small', ` · ${opt.deliveryLabel}`));
          lbl.append(rd, meta, make('strong', opt.priceFormatted, 'ship-price'));
          list.append(lbl);
        });
        gCard.append(list);
      }
      shipQuoteWrap.append(gCard);
    });
  };

  const runQuote = async () => {
    const digits = cep.value.replace(/\D/g, '');
    if (digits.length !== 8) { showError('Informe um CEP válido com 8 dígitos para calcular o frete.'); return; }
    const items = typeof getItems === 'function' ? getItems() : [];
    if (!items.length) return;
    shipQuoteWrap.replaceChildren(make('p', 'Consultando transportadoras em tempo real no Melhor Envio…', 'set-desc'));
    try {
      const r = await window.OpyShipping.shipApi({ action: 'shipping_quote_cart', cep: digits, items });
      shippingGroups = r.groups || [];
      lastQuotedCep = digits;
      selectedByGroup.clear();
      // Pré-seleciona a opção mais econômica de cada envio por conveniência
      for (const g of shippingGroups) {
        if (g.options && g.options[0]) {
          selectedByGroup.set(g.groupKey, { quoteId: g.options[0].quoteId, priceCents: g.options[0].priceCents, label: `${g.options[0].companyName} · ${g.options[0].serviceName}` });
        }
      }
      paintQuotes();
      emitFreight();
    } catch (err) {
      shippingGroups = [];
      selectedByGroup.clear();
      paintQuotes();
      shipQuoteWrap.append(make('p', err.message, 'pay-alert-bad'));
      emitFreight();
    }
  };

  cep.oninput = () => {
    if (window.OpyShipping?.formatCepInput) cep.value = window.OpyShipping.formatCepInput(cep.value);
    const digits = cep.value.replace(/\D/g, '');
    if (lastQuotedCep && digits !== lastQuotedCep) {
      shippingGroups = [];
      selectedByGroup.clear();
      paintQuotes();
      emitFreight();
    }
  };

  cepLookupBtn.onclick = async () => {
    const digits = cep.value.replace(/\D/g, '');
    if (digits.length !== 8) { showError('Informe um CEP com 8 dígitos.'); return; }
    cepLookupBtn.disabled = true; cepLookupBtn.textContent = 'Buscando…';
    try {
      const r = await window.OpyShipping.shipApi({ action: 'shipping_cep_lookup', cep: digits });
      const ad = r.address || {};
      if (ad.street) street.value = ad.street;
      if (ad.neighborhood) neighborhood.value = ad.neighborhood;
      if (ad.city) city.value = ad.city;
      if (ad.state) uf.value = ad.state;
      if (typeof getItems === 'function' && getItems().length) await runQuote();
    } catch (err) { showError(err.message); }
    finally { cepLookupBtn.disabled = false; cepLookupBtn.textContent = 'Buscar CEP'; }
  };

  paintQuotes();

  const paySel = make('select');
  paySel.append(
    new Option('Pix · Etnias Pagamentos', 'teste_pix'),
    new Option('Combinar pagamento direto com a loja', 'combinar_loja')
  );
  const notes = make('input'); notes.maxLength = 300; notes.placeholder = 'Observações de entrega ou retirada local (opcional)';
  box.append(grid, typeof getItems === 'function' ? shipQuoteWrap : '', f('Forma de pagamento', paySel), f('Observações (opcional)', notes));

  return {
    el: box,
    runQuote,
    getFreightTotalCents,
    getPayload: () => ({
      paymentMethod: paySel.value,
      notes: notes.value,
      shippingSelections: getShippingSelections(),
      buyerInfo: {
        fullName: fullName.value.trim(),
        cpf: cpf.value.trim(),
        email: email.value.trim(),
        phone: phone.value.trim(),
        cep: cep.value.trim(),
        street: street.value.trim(),
        number: number.value.trim(),
        complement: complement.value.trim(),
        neighborhood: neighborhood.value.trim(),
        city: city.value.trim(),
        uf: uf.value
      }
    })
  };
}

// Modal de Checkout Individual (§9): compra 1 produto específico sem alterar nem esvaziar o carrinho!
function openDirectCheckoutDialog({ product, variation = null, qty = 1, buyerProfile = {}, onSuccess }) {
  const unitCents = (variation && variation.priceCents > 0) ? variation.priceCents : (product.effectivePriceCents || product.priceCents || 0);
  const maxStock = variation ? variation.stock : product.stock;
  let curQty = Math.max(1, Math.min(maxStock || 1, qty));
  let curFreightCents = 0;

  trackMarketEvent('Checkout', { pageId: product.pageId, productId: product.id, detail: product.title, valueCents: unitCents * curQty, tracking: product.storeTracking });

  const dlg = make('dialog', undefined, 'opy-dialog mk-dialog mk-dialog-wide');
  dlg.append(
    make('h2', 'Finalizar compra individual'),
    make('p', 'Você está comprando apenas este item agora. Os demais produtos salvos no seu carrinho permanecem intactos.', 'set-desc')
  );
  const form = make('form', undefined, 'mk-form');

  const summary = make('div', undefined, 'mk-direct-summary');
  const totalEl = make('strong', money(unitCents * curQty), 'mk-price');
  const updateTotal = () => {
    const sub = unitCents * curQty;
    totalEl.textContent = curFreightCents > 0
      ? `Produtos: ${money(sub)} + Frete: ${money(curFreightCents)} = Total: ${money(sub + curFreightCents)}`
      : money(sub);
  };
  const qtyInp = make('input'); qtyInp.type = 'number'; qtyInp.min = '1'; qtyInp.max = String(Math.max(1, maxStock || 1)); qtyInp.value = String(curQty);
  qtyInp.oninput = () => {
    curQty = Math.max(1, Math.min(maxStock || 99, Math.trunc(Number(qtyInp.value) || 1)));
    updateTotal();
  };
  const qtyLbl = make('label', 'Quantidade');
  qtyLbl.append(qtyInp);
  summary.append(
    make('strong', `${product.title}${variation ? ` (${variation.label})` : ''}`),
    make('small', `${product.storeName || product.sellerName} · Unitário: ${money(unitCents)}`),
    qtyLbl,
    totalEl
  );
  const buyerForm = buildBuyerCheckoutFields(buyerProfile, {
    getItems: () => [{ productId: product.id, variationId: variation?.id || '', qty: curQty }],
    onFreightChange: ({ totalFreightCents }) => { curFreightCents = totalFreightCents; updateTotal(); }
  });
  const acts = make('div', undefined, 'cx-dialog-acts');
  const cancel = button('Cancelar', () => dlg.close(), acts); cancel.type = 'button'; cancel.className = 'preview-secondary';
  const submit = make('button', 'Confirmar compra individual', 'opy-primary'); submit.type = 'submit'; acts.append(submit);

  form.append(summary, buyerForm.el, acts);
  form.onsubmit = async e => {
    e.preventDefault();
    submit.disabled = true;
    try {
      const payload = buyerForm.getPayload();
      const orderRes = await change({
        action: 'market_order_create',
        directItem: { productId: product.id, ...(variation ? { variationId: variation.id } : {}), qty: curQty, refCode: refCodeSession },
        refCode: refCodeSession,
        ...payload
      });
      trackMarketEvent('Purchase', { pageId: product.pageId, productId: product.id, detail: product.title, valueCents: unitCents * curQty + curFreightCents, tracking: product.storeTracking });
      dlg.close();
      if (orderRes?.payments?.[0] && window.OpyPayments?.openCheckout) {
        window.OpyPayments.openCheckout(orderRes.payments[0]);
      }
      toast('Compra individual concluída! Seu carrinho anterior foi mantido intacto.');
      await onSuccess?.();
    } catch (err) { showError(err.message); submit.disabled = false; }
  };

  dlg.append(form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function renderProductDetailView(root, d, productId, reload) {
  const p = (d.catalog || []).find(x => x.id === productId);
  if (!p) {
    root.replaceChildren(emptyState('Produto não encontrado', 'Este produto pode ter sido removido ou estar indisponível.', [['Voltar à vitrine', () => { history.pushState(null, '', '/mercado/'); renderMarketPage(root); }]]));
    return;
  }

  trackMarketEvent('ProductView', { pageId: p.pageId, productId: p.id, detail: p.title, valueCents: p.effectivePriceCents || p.priceCents, tracking: p.storeTracking });

  const variations = Array.isArray(p.variations) ? p.variations : [];
  let selectedVar = variations.length ? (variations.find(v => v.stock > 0) || variations[0]) : null;
  let activeSlide = 0;

  const wrap = make('div', undefined, 'mk-detail-page');
  const back = button('← Voltar para o Mercado', () => {
    history.pushState(null, '', '/mercado/');
    renderMarketPage(root);
  }, wrap);
  back.className = 'area-back';

  const card = make('article', undefined, 'pf-card mk-detail-card');
  const layout = make('div', undefined, 'mk-detail-grid');

  const galCol = make('div', undefined, 'mk-detail-gallery');
  const stage = make('div', undefined, 'mk-gal-stage');
  const thumbs = make('div', undefined, 'mk-gal-thumbs');
  galCol.append(stage, thumbs);

  const infoCol = make('div', undefined, 'mk-detail-info');
  infoCol.append(make('small', [p.category, p.location].filter(Boolean).join(' · '), 'mk-detail-cat'));
  infoCol.append(make('h1', p.title));
  const priceSlot = make('div');
  const availSlot = make('div');
  const varSlot = make('div', undefined, 'mk-var-picker-slot');
  const actsSlot = make('div', undefined, 'mk-detail-actions');

  const getSlides = () => {
    const slides = [];
    const varImgs = selectedVar?.images || [];
    const seen = new Set();
    for (const src of [...varImgs, ...(p.images || [])]) {
      if (src && !seen.has(src)) { seen.add(src); slides.push({ kind: 'image', src }); }
    }
    if (p.video?.url) {
      slides.push({ kind: 'video', src: p.video.url, poster: p.video.coverUrl || '' });
    }
    return slides;
  };

  const paintGallery = () => {
    const slides = getSlides();
    if (activeSlide >= slides.length) activeSlide = 0;
    stage.replaceChildren();
    thumbs.replaceChildren();
    if (!slides.length) {
      stage.append(make('span', p.title.slice(0, 1).toUpperCase(), 'mk-card-init'));
      return;
    }
    const cur = slides[activeSlide];
    if (cur.kind === 'video') {
      const vEl = make('video', undefined, 'mk-gal-video');
      vEl.src = cur.src;
      vEl.controls = true;
      vEl.playsInline = true;
      if (cur.poster) vEl.poster = cur.poster;
      stage.append(vEl);
    } else {
      const im = make('img', undefined, 'mk-gal-main');
      im.src = cur.src;
      im.alt = p.title;
      im.loading = 'eager';
      stage.append(im);
    }
    if (slides.length > 1) {
      const prevB = button('‹', () => { activeSlide = (activeSlide - 1 + slides.length) % slides.length; paintGallery(); }, stage);
      prevB.className = 'mk-gal-nav is-prev'; prevB.setAttribute('aria-label', 'Mídia anterior');
      const nextB = button('›', () => { activeSlide = (activeSlide + 1) % slides.length; paintGallery(); }, stage);
      nextB.className = 'mk-gal-nav is-next'; nextB.setAttribute('aria-label', 'Próxima mídia');

      slides.forEach((sl, i) => {
        const tb = make('button', undefined, 'mk-gal-thumb' + (sl.kind === 'video' ? ' is-video' : ''));
        tb.type = 'button';
        tb.setAttribute('aria-current', String(i === activeSlide));
        tb.setAttribute('aria-label', sl.kind === 'video' ? 'Ver vídeo do produto' : `Foto ${i + 1}`);
        if (sl.kind === 'video') {
          if (sl.poster) { const im = make('img'); im.src = sl.poster; im.alt = ''; tb.append(im); }
          tb.append(make('span', '▶', 'mk-thumb-play'));
        } else {
          const im = make('img'); im.src = sl.src; im.alt = ''; im.loading = 'lazy';
          tb.append(im);
        }
        tb.onclick = () => { activeSlide = i; paintGallery(); };
        thumbs.append(tb);
      });
    }
  };

  let touchX = 0;
  stage.addEventListener('touchstart', e => { touchX = e.changedTouches[0]?.clientX || 0; }, { passive: true });
  stage.addEventListener('touchend', e => {
    const slides = getSlides();
    if (slides.length < 2) return;
    const dx = (e.changedTouches[0]?.clientX || 0) - touchX;
    if (Math.abs(dx) > 40) { activeSlide = (activeSlide + (dx < 0 ? 1 : -1) + slides.length) % slides.length; paintGallery(); }
  }, { passive: true });

  const paintCommercialInfo = () => {
    const varCents = selectedVar && selectedVar.priceCents > 0 ? selectedVar.priceCents : 0;
    const curStock = selectedVar ? selectedVar.stock : p.stock;
    const effCents = varCents || p.effectivePriceCents || p.priceCents;
    const canBuy = p.available !== false && curStock > 0 && effCents > 0;

    priceSlot.replaceChildren(priceNode(p, varCents));
    availSlot.replaceChildren(make('p',
      canBuy ? `Disponível (${curStock} em estoque${selectedVar ? ` · ${selectedVar.label}` : ''})` : 'Indisponível no momento',
      'mk-avail ' + (canBuy ? 'is-ok' : 'is-off')
    ));

    varSlot.replaceChildren();
    if (variations.length) {
      varSlot.append(make('strong', `Opções disponíveis (${variations.length}):`, 'mk-var-title'));
      const chips = make('div', undefined, 'mk-var-chips');
      variations.forEach(v => {
        const label = v.priceCents > 0 ? `${v.label} · ${money(v.priceCents)}` : v.label;
        const vb = button(label, () => {
          selectedVar = v;
          activeSlide = 0;
          paintGallery();
          paintCommercialInfo();
        }, chips);
        vb.className = 'pg-chip mk-var-chip' + (v.stock <= 0 ? ' is-out' : '');
        vb.setAttribute('aria-pressed', String(selectedVar?.id === v.id));
      });
      varSlot.append(chips);
    }

    actsSlot.replaceChildren();
    if (canBuy) {
      // §9: Comprar agora abre checkout individual direto SEM esvaziar o carrinho!
      const buyNow = button('Comprar agora (só este)', () => {
        openDirectCheckoutDialog({
          product: p,
          variation: selectedVar,
          qty: 1,
          buyerProfile: d.buyerProfile,
          onSuccess: async () => {
            activeTab = 'pedidos';
            history.pushState(null, '', '/mercado/?tab=pedidos');
            await reload();
          }
        });
      }, actsSlot);
      buyNow.className = 'opy-primary';

      const addCart = button('Adicionar ao carrinho', async () => {
        try {
          await change({ action: 'market_cart_set', productId: p.id, ...(selectedVar ? { variationId: selectedVar.id } : {}), qty: 1, refCode: refCodeSession });
          selectedCartKeys.add(`${p.id}::${selectedVar?.id || ''}`);
          toast('Adicionado ao carrinho!');
          await reload();
        } catch (err) { showError(err.message); }
      }, actsSlot);
      addCart.className = 'preview-secondary';
    }
    const favB = button(p.interested ? '★ Favoritado' : '☆ Favoritar', async () => {
      await api({ action: 'market_interest_toggle', productId: p.id });
      await reload();
    }, actsSlot);
    favB.className = 'preview-secondary';
    const shareB = button('Compartilhar', async () => {
      const shareUrl = `${location.origin}/mercado/?produto=${encodeURIComponent(p.id)}`;
      if (navigator.share) { try { await navigator.share({ title: p.title, url: shareUrl }); return; } catch {} }
      try { await navigator.clipboard.writeText(shareUrl); toast('Link do produto copiado!'); } catch { toast(shareUrl); }
    }, actsSlot);
    shareB.className = 'preview-secondary';
  };

  paintGallery();
  paintCommercialInfo();
  infoCol.append(priceSlot, availSlot, varSlot);

  if (p.storeName) {
    const storeBox = make('div', undefined, 'mk-store-box');
    storeBox.append(make('span', 'Loja responsável: '));
    const sLink = make('a', p.storeName + ' →', 'preview-text-link');
    sLink.href = p.storeHref || ('/paginas/?p=' + encodeURIComponent(p.pageId));
    storeBox.append(sLink);
    infoCol.append(storeBox);
  }
  infoCol.append(actsSlot);

  // Etnias Entregas §5: Calculadora de frete em tempo real por CEP no produto
  if (window.OpyShipping?.renderProductFreightCalc) {
    const freightHost = make('div');
    window.OpyShipping.renderProductFreightCalc(freightHost, {
      product: p,
      getQty: () => 1,
      initialCep: d.buyerProfile?.cep || ''
    });
    infoCol.append(freightHost);
  }

  const descSec = make('div', undefined, 'mk-detail-desc');
  descSec.append(make('h2', 'Descrição do produto'), make('p', p.description));
  if (p.extraInfo) descSec.append(make('h3', 'Informações adicionais'), make('p', p.extraInfo));
  infoCol.append(descSec);

  layout.append(galCol, infoCol);
  card.append(layout);
  wrap.append(card);
  root.replaceChildren(wrap);
}

// Aba dedicada de Relatório e Acompanhamento de Vendas do Vendedor (§4).
function renderSalesReportSection(d, reload, onFilterChange) {
  const rep = d.sellerReport || {
    totalRevenueFormatted: 'R$ 0,00', paidRevenueFormatted: 'R$ 0,00', ordersCount: 0,
    pendingCount: 0, paidCount: 0, shippedCount: 0, deliveredCount: 0, cancelledCount: 0,
    avgTicketFormatted: 'R$ 0,00', totalItemsSold: 0, topProducts: [], orders: []
  };
  const wrap = make('div', undefined, 'mk-store-panel');

  const kpiCard = make('section', undefined, 'pf-card');
  const head = make('div', undefined, 'pf-card-head');
  head.append(make('h2', 'Relatório e acompanhamento de vendas'));
  if ((rep.orders || []).length) {
    const csvBtn = button('Exportar CSV', () => {
      const rows = [['Pedido', 'Data', 'Loja', 'Status', 'Pagamento', 'Total', 'Comprador', 'CPF', 'E-mail', 'Telefone', 'CEP', 'Cidade/UF', 'Rastreio', 'Itens']];
      rep.orders.forEach(o => {
        const b = o.buyerInfo || {};
        rows.push([
          o.id.slice(0, 8),
          fmtDate(o.createdAt),
          o.storeName,
          o.statusLabel || o.status,
          PAYMENT_LABELS[o.paymentMethod] || o.paymentMethod || '',
          o.totalFormatted,
          b.fullName || o.buyerName || '',
          b.cpf || '',
          b.email || '',
          b.phone || '',
          b.cep || '',
          [b.city, b.uf].filter(Boolean).join('/'),
          o.trackingCode || '',
          (o.items || []).map(i => `${i.qty}x ${i.title}${i.variationLabel ? ` (${i.variationLabel})` : ''}`).join(' | ')
        ]);
      });
      const csv = '\uFEFF' + rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';')).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `relatorio-vendas-etnias-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      toast('Relatório CSV exportado!');
    }, head);
    csvBtn.className = 'preview-secondary cx-mini-btn';
  }
  kpiCard.append(head);

  const kpiGrid = make('div', undefined, 'mk-kpi-grid');
  for (const [lbl, val] of [
    ['Faturamento total', rep.totalRevenueFormatted],
    ['Receita confirmada', rep.paidRevenueFormatted],
    ['Pedidos recebidos', String(rep.ordersCount)],
    ['Ticket médio', rep.avgTicketFormatted],
    ['Itens vendidos', String(rep.totalItemsSold)],
    ['Entregues / Em envio', `${rep.deliveredCount} / ${rep.shippedCount}`]
  ]) {
    const k = make('div', undefined, 'mk-kpi-box');
    k.append(make('small', lbl), make('strong', val));
    kpiGrid.append(k);
  }
  kpiCard.append(kpiGrid);

  if ((rep.topProducts || []).length) {
    const topBox = make('div', undefined, 'mk-sale-sec');
    topBox.append(make('h4', 'Produtos mais vendidos'));
    const ul = make('ul', undefined, 'mk-sale-items');
    rep.topProducts.forEach(tp => {
      const li = make('li');
      li.append(make('span', `${tp.title} (${tp.qty} un.)`), make('strong', tp.revenueFormatted));
      ul.append(li);
    });
    topBox.append(ul);
    kpiCard.append(topBox);
  }
  wrap.append(kpiCard);

  const listCard = make('section', undefined, 'pf-card');
  listCard.append(make('h3', 'Transações e pedidos recebidos'));
  const fBar = make('div', undefined, 'mk-filters');
  const qInp = make('input'); qInp.type = 'search'; qInp.placeholder = 'Buscar por nº do pedido, comprador ou produto…'; qInp.value = salesSearchQ;
  qInp.oninput = () => { salesSearchQ = qInp.value; onFilterChange(); };
  const sSel = make('select');
  for (const [k, v] of [['', 'Todos os status'], ['aguardando_pagamento', 'Aguardando pagamento'], ['pago', 'Pago'], ['em_separacao', 'Em separação'], ['enviado', 'Enviado'], ['entregue', 'Entregue'], ['cancelado', 'Cancelado']]) {
    sSel.append(new Option(v, k));
  }
  sSel.value = salesStatusFilter;
  sSel.onchange = () => { salesStatusFilter = sSel.value; onFilterChange(); };
  fBar.append(qInp, sSel);
  listCard.append(fBar);

  const filtered = (rep.orders || []).filter(o => {
    if (salesStatusFilter && o.status !== salesStatusFilter) return false;
    if (salesSearchQ.trim()) {
      const needle = salesSearchQ.trim().toLowerCase();
      const hay = `${o.id} ${o.buyerName} ${o.storeName} ${o.buyerInfo?.email || ''} ${(o.items || []).map(i => i.title).join(' ')}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });

  if (!filtered.length) {
    listCard.append(make('p', rep.orders.length ? 'Nenhuma venda encontrada neste filtro.' : 'Você ainda não recebeu pedidos nas suas lojas ou anúncios.', 'pf-empty'));
  } else {
    const ul = make('ul', undefined, 'mk-order-list');
    filtered.forEach(o => ul.append(buildSellerOrderCard(o, reload, highlightOrderId === o.id)));
    listCard.append(ul);
  }
  wrap.append(listCard);
  return wrap;
}

async function renderMarketPage(root) {
  if (!root) return;
  if (!hubData) {
    root.replaceChildren(make('p', 'Carregando Mercado Etnias…', 'area-note'));
    try { await loadHub(); } catch (e) { root.replaceChildren(emptyState('Não foi possível abrir o Mercado', e.message, [['Tentar novamente', () => { hubData = null; renderMarketPage(root); }]])); return; }
    trackMarketEvent('PageView', { detail: 'Mercado Etnias' });
  }
  const d = hubData;
  const reload = async () => { await loadHub(); renderMarketPage(root); };
  const urlP = new URLSearchParams(location.search);
  const tabParam = urlP.get('tab');
  if (tabParam && ['vitrine', 'carrinho', 'pedidos', 'vendas', 'divulgador', 'lojas'].includes(tabParam)) activeTab = tabParam;
  if (urlP.get('me_connected') === '1' || urlP.get('me_error')) {
    const errMsg = urlP.get('me_error');
    const cleanU = new URL(location.href);
    cleanU.searchParams.delete('me_connected');
    cleanU.searchParams.delete('me_error');
    history.replaceState(null, '', cleanU.pathname + cleanU.search);
    if (errMsg) showError(`Autorização Melhor Envio cancelada ou recusada (${errMsg}).`);
    else toast('Conta Melhor Envio conectada à sua loja com sucesso!');
  }
  const pedParam = urlP.get('pedido');
  if (pedParam) highlightOrderId = pedParam;
  const prodParam = urlP.get('produto');
  if (prodParam) { renderProductDetailView(root, d, prodParam, reload); return; }
  const shell = make('div', undefined, 'mk-shell');

  const top = make('header', undefined, 'pf-card mk-header');
  const titleRow = make('div', undefined, 'mk-head-row');
  const tBox = make('div');
  tBox.append(make('h1', 'Mercado Etnias'), make('p', 'Lojas aprovadas, artesanato, economia criativa, variações, relatório de vendas e programa de divulgadores.', 'set-desc'));
  titleRow.append(tBox);
  top.append(titleRow);

  const nav = make('nav', undefined, 'mk-tabs');
  nav.setAttribute('aria-label', 'Navegação do Mercado');
  const cartQty = (d.cart || []).reduce((s, x) => s + (x.qty || 0), 0);
  const salesCount = d.sellerReport?.ordersCount || 0;
  for (const [id, label] of [
    ['vitrine', 'Vitrine'],
    ['carrinho', `Carrinho (${cartQty})`],
    ['pedidos', `Minhas compras (${(d.orders || []).length})`],
    ['vendas', `Vendas (${salesCount})`],
    ['divulgador', 'Divulgador'],
    ['lojas', `Minhas lojas (${(d.myStores || []).length})`]
  ]) {
    const b = button(label, () => {
      activeTab = id;
      const u = new URL(location.href);
      u.searchParams.set('tab', id);
      u.searchParams.delete('produto');
      if (id !== 'vendas') u.searchParams.delete('pedido');
      history.replaceState(null, '', u.pathname + u.search);
      renderMarketPage(root);
    }, nav);
    b.className = 'pg-chip'; b.setAttribute('aria-pressed', String(activeTab === id));
  }
  top.append(nav);
  shell.append(top);

  if (activeTab === 'vitrine') {
    const fBar = make('div', undefined, 'mk-filters');
    const qi = make('input'); qi.type = 'search'; qi.placeholder = 'Buscar produtos ou lojas…'; qi.value = searchQ;
    qi.oninput = () => { searchQ = qi.value; renderMarketPage(root); };
    const cs = make('select'); cs.append(new Option('Todas as categorias', ''));
    (d.categories || []).forEach(c => cs.append(new Option(c, c)));
    cs.value = catFilter; cs.onchange = () => { catFilter = cs.value; renderMarketPage(root); };
    fBar.append(qi, cs);
    shell.append(fBar);

    const list = (d.catalog || []).filter(p => (!catFilter || p.category === catFilter) && (!searchQ.trim() || `${p.title} ${p.storeName} ${p.description}`.toLowerCase().includes(searchQ.trim().toLowerCase())));
    if (!list.length) {
      shell.append(emptyState('Nenhum produto neste filtro', 'Lojas aprovadas comercialmente exibem seus produtos aqui. Você também pode abrir uma Página de Loja em Páginas.', [['Explorar Páginas', '/paginas/']]));
    } else {
      const grid = make('div', undefined, 'mk-grid');
      list.forEach(p => {
        const card = make('article', undefined, 'mk-card is-clickable');
        card.tabIndex = 0;
        const openDetail = () => {
          history.pushState(null, '', '/mercado/?produto=' + encodeURIComponent(p.id));
          renderProductDetailView(root, d, p.id, reload);
        };
        card.onclick = e => { if (!e.target.closest('button,a')) openDetail(); };
        card.onkeydown = e => { if ((e.key === 'Enter' || e.key === ' ') && !e.target.closest('button,a')) { e.preventDefault(); openDetail(); } };

        const pic = make('div', undefined, 'mk-card-pic');
        if (p.images[0]) { const im = make('img'); im.src = p.images[0]; im.alt = p.title; im.loading = 'lazy'; im.decoding = 'async'; pic.append(im); }
        else pic.append(make('span', p.title.slice(0, 1).toUpperCase(), 'mk-card-init'));
        if (p.storeName) pic.append(make('span', p.storeName, 'mk-badge'));
        if (p.video?.id) pic.append(make('span', '▶ Vídeo', 'mk-badge is-video'));
        if (!p.available || p.stock <= 0) pic.append(make('span', 'Indisponível', 'mk-badge is-danger'));
        const body = make('div', undefined, 'mk-card-body');
        body.append(make('small', [p.category, p.location, (p.variations || []).length ? `${p.variations.length} opções` : ''].filter(Boolean).join(' · ')), make('strong', p.title), priceNode(p), make('p', p.excerpt, 'mk-excerpt'));
        const acts = make('div', undefined, 'mk-card-acts');
        const likeB = button(p.liked ? '♥' : '♡', async () => { await api({ action: 'market_like_toggle', productId: p.id }); await reload(); }, acts);
        likeB.className = 'cx-mini-btn' + (p.liked ? ' is-on' : ''); likeB.setAttribute('aria-label', 'Curtir produto');
        const favB = button(p.interested ? '★' : '☆', async () => { await api({ action: 'market_interest_toggle', productId: p.id }); await reload(); }, acts);
        favB.className = 'cx-mini-btn' + (p.interested ? ' is-on' : ''); favB.setAttribute('aria-label', 'Favoritar produto');
        if (p.available !== false && (p.effectivePriceCents || p.priceCents) > 0 && p.stock > 0) {
          const defVar = (p.variations || []).find(v => v.stock > 0) || p.variations?.[0] || null;
          const addB = button('+ Carrinho', async () => {
            try {
              await change({ action: 'market_cart_set', productId: p.id, ...(defVar ? { variationId: defVar.id } : {}), qty: 1, refCode: refCodeSession });
              selectedCartKeys.add(`${p.id}::${defVar?.id || ''}`);
              toast('Adicionado ao carrinho!');
              await reload();
            } catch (err) { showError(err.message); }
          }, acts);
          addB.className = 'opy-primary cx-chat-mini';
        }
        if (d.affiliate?.status === 'ativo' && p.commissionPct > 0) {
          const refB = button(`Indicar (${p.commissionPct}%)`, async () => {
            const url = `${location.origin}/mercado/?produto=${encodeURIComponent(p.id)}&ref=${encodeURIComponent(d.affiliate.code)}`;
            try { await navigator.clipboard.writeText(url); toast('Link de indicação copiado!'); } catch { toast(url); }
          }, acts);
          refB.className = 'preview-secondary cx-mini-btn';
        }
        body.append(acts);
        card.append(pic, body);
        grid.append(card);
      });
      shell.append(grid);
    }
  }

  if (activeTab === 'carrinho') {
    const box = make('section', undefined, 'pf-card');
    box.append(
      make('h2', 'Carrinho de compras (multi-loja)'),
      make('p', 'Marque os produtos que deseja finalizar agora ou clique em "Comprar só este". Os itens desmarcados ficam salvos no carrinho para uma compra futura.', 'set-desc')
    );
    if (!(d.cart || []).length) {
      box.append(make('p', 'Seu carrinho está vazio. Adicione produtos de uma ou mais lojas na Vitrine.', 'pf-empty'));
    } else {
      const selBar = make('div', undefined, 'mk-card-acts');
      const allBtn = button('Marcar todos', () => { d.cart.forEach(ci => selectedCartKeys.add(ci.key)); renderMarketPage(root); }, selBar);
      allBtn.className = 'preview-secondary cx-mini-btn';
      const noneBtn = button('Desmarcar todos', () => { selectedCartKeys.clear(); renderMarketPage(root); }, selBar);
      noneBtn.className = 'preview-secondary cx-mini-btn';
      box.append(selBar);

      let selectedTotal = 0;
      let selectedCount = 0;
      const ul = make('ul', undefined, 'mk-order-list');
      d.cart.forEach(item => {
        const k = item.key || `${item.productId}::${item.variationId || ''}`;
        const isChecked = selectedCartKeys.has(k);
        if (isChecked) { selectedTotal += item.lineCents || 0; selectedCount += 1; }

        const li = make('li', undefined, 'mk-order-item mk-cart-row' + (isChecked ? ' is-selected' : ''));
        const chkWrap = make('label', undefined, 'mk-check-row');
        const chk = make('input'); chk.type = 'checkbox'; chk.checked = isChecked;
        chk.onchange = () => {
          if (chk.checked) selectedCartKeys.add(k);
          else selectedCartKeys.delete(k);
          renderMarketPage(root);
        };
        const titleTxt = `${item.product.title}${item.variationLabel ? ` (${item.variationLabel})` : ''} · ${item.product.storeName || item.product.sellerName}`;
        chkWrap.append(chk, make('strong', titleTxt));
        li.append(chkWrap, make('span', `${item.qty}x ${item.unitFormatted || item.product.price} = ${item.lineFormatted}`));

        const row = make('div', undefined, 'mk-card-acts');
        const minus = button('-', async () => { await change({ action: 'market_cart_set', productId: item.productId, ...(item.variationId ? { variationId: item.variationId } : {}), qty: item.qty - 1 }); await reload(); }, row); minus.className = 'cx-mini-btn';
        const plus = button('+', async () => { try { await change({ action: 'market_cart_set', productId: item.productId, ...(item.variationId ? { variationId: item.variationId } : {}), qty: item.qty + 1 }); await reload(); } catch (err) { showError(err.message); } }, row); plus.className = 'cx-mini-btn';
        // §9: Comprar apenas este item direto, mantendo os demais no carrinho!
        const buyOnly = button('Comprar só este', () => {
          const chosenVar = item.variationId ? (item.product.variations || []).find(v => v.id === item.variationId) : null;
          openDirectCheckoutDialog({
            product: item.product,
            variation: chosenVar,
            qty: item.qty,
            buyerProfile: d.buyerProfile,
            onSuccess: async () => {
              // Remove apenas este item do carrinho após a compra individual e mantém todos os demais!
              await change({ action: 'market_cart_set', productId: item.productId, ...(item.variationId ? { variationId: item.variationId } : {}), qty: 0 }).catch(() => {});
              activeTab = 'pedidos';
              await reload();
            }
          });
        }, row);
        buyOnly.className = 'preview-secondary cx-mini-btn';
        li.append(row);
        ul.append(li);
      });
      const cartTotalEl = make('p', `Total dos ${selectedCount} item(ns) selecionado(s): ${money(selectedTotal)}`, 'mk-price');
      box.append(ul, cartTotalEl);

      const form = make('form', undefined, 'mk-form');
      let cartFreightCents = 0;
      const buyerForm = buildBuyerCheckoutFields(d.buyerProfile, {
        getItems: () => d.cart.filter(ci => selectedCartKeys.has(ci.key)).map(ci => ({ productId: ci.productId, variationId: ci.variationId || '', qty: ci.qty })),
        onFreightChange: ({ totalFreightCents }) => {
          cartFreightCents = totalFreightCents;
          cartTotalEl.textContent = cartFreightCents > 0
            ? `Produtos (${selectedCount}): ${money(selectedTotal)} + Frete: ${money(cartFreightCents)} = Total Geral: ${money(selectedTotal + cartFreightCents)}`
            : `Total dos ${selectedCount} item(ns) selecionado(s): ${money(selectedTotal)}`;
        }
      });
      const finLabel = selectedCount === d.cart.length
        ? `Finalizar todo o carrinho (${selectedCount})`
        : `Finalizar somente selecionados (${selectedCount})`;
      const fin = make('button', finLabel, 'opy-primary');
      fin.type = 'submit';
      fin.disabled = selectedCount === 0;
      form.append(buyerForm.el, fin);
      form.onsubmit = async e => {
        e.preventDefault();
        if (!selectedCount) { showError('Marque pelo menos um item para finalizar.'); return; }
        fin.disabled = true;
        try {
          const keysToBuy = [...selectedCartKeys];
          const firstItem = d.cart.find(ci => selectedCartKeys.has(ci.key));
          trackMarketEvent('Checkout', { pageId: firstItem?.product?.pageId || '', detail: `Carrinho (${selectedCount} itens)`, valueCents: selectedTotal + cartFreightCents, tracking: firstItem?.product?.storeTracking });
          const payload = buyerForm.getPayload();
          const orderRes = await change({
            action: 'market_order_create',
            selectedKeys: keysToBuy,
            refCode: refCodeSession,
            ...payload
          });
          trackMarketEvent('Purchase', { pageId: firstItem?.product?.pageId || '', detail: `Compra (${selectedCount} itens)`, valueCents: selectedTotal + cartFreightCents, tracking: firstItem?.product?.storeTracking });
          keysToBuy.forEach(k => selectedCartKeys.delete(k));
          if (orderRes?.payments?.[0] && window.OpyPayments?.openCheckout) {
            window.OpyPayments.openCheckout(orderRes.payments[0]);
          }
          toast(selectedCount < d.cart.length ? 'Pedido finalizado! Os itens desmarcados continuam salvos no carrinho.' : 'Pedido registrado com sucesso!');
          activeTab = 'pedidos';
          await reload();
        } catch (err) { showError(err.message); fin.disabled = false; }
      };
      box.append(form);
    }
    shell.append(box);
  }

  if (activeTab === 'pedidos') {
    const box = make('section', undefined, 'pf-card');
    box.append(
      make('h2', 'Meus pedidos · Minhas entregas'),
      make('p', 'Acompanhe seus pedidos, transportadoras, fretes, códigos de rastreamento e histórico completo de movimentações dentro do Etnias.', 'set-desc')
    );
    if (!(d.orders || []).length) box.append(make('p', 'Você ainda não realizou pedidos no Mercado.', 'pf-empty'));
    else {
      const ul = make('ul', undefined, 'mk-order-list');
      d.orders.forEach(o => {
        const li = make('li', undefined, 'mk-order-item');
        li.append(
          make('strong', `Pedido #${o.id.slice(0, 8)} · ${o.storeName} · ${o.totalFormatted}`),
          make('span', `${o.statusLabel} · ${fmtDate(o.createdAt)}${o.freightCents > 0 ? ` · Frete ${o.freightFormatted}` : ''}`),
          make('small', (o.items || []).map(i => `${i.qty}x ${i.title}${i.variationLabel ? ` (${i.variationLabel})` : ''}`).join(' · '))
        );
        if (o.paymentId && o.status === 'aguardando_pagamento' && window.OpyPayments?.openCheckout) {
          const payBtn = button('Pagar Pix / Enviar comprovante', () => window.OpyPayments.openCheckout(o.paymentId, { onUpdated: reload }), li);
          payBtn.className = 'opy-primary cx-mini-btn';
        }
        if (Array.isArray(o.shipments) && o.shipments.length && window.OpyShipping?.renderShipmentCard) {
          o.shipments.forEach(sh => li.append(window.OpyShipping.renderShipmentCard(sh, { isSeller: false, onReload: reload })));
        } else if (o.trackingCode) {
          li.append(make('small', 'Rastreio: ' + o.trackingCode));
        }
        ul.append(li);
      });
      box.append(ul);
    }
    shell.append(box);
  }

  if (activeTab === 'vendas') {
    shell.append(renderSalesReportSection(d, reload, () => renderMarketPage(root)));
  }

  if (activeTab === 'divulgador') {
    const box = make('section', undefined, 'pf-card');
    box.append(make('h2', 'Programa de Divulgadores do Mercado'));
    if (!d.affiliate) {
      box.append(make('p', 'Solicite habilitação como divulgador para compartilhar links de produtos de lojas autorizadas e acompanhar comissões.', 'set-desc'));
      const reqBtn = button('Solicitar habilitação de divulgador', async () => {
        try { await change({ action: 'market_affiliate_apply', bio: 'Interesse em divulgar produtos do Mercado Etnias.' }); toast('Solicitação enviada ao Gestor de Marketing!'); await reload(); } catch (err) { showError(err.message); }
      }, box);
      reqBtn.className = 'opy-primary';
    } else {
      box.append(make('p', `Seu código de indicação: ${d.affiliate.code} · Status: ${d.affiliate.status}`, 'mk-price'));
      if (d.affiliate.status === 'ativo') {
        box.append(make('p', 'Na aba Vitrine, clique em "Indicar" em qualquer produto com comissão aprovada para copiar seu link exclusivo.', 'set-desc'));
      }
      if ((d.affiliate.sales || []).length) {
        const ul = make('ul', undefined, 'mk-order-list');
        d.affiliate.sales.forEach(s => {
          const li = make('li', undefined, 'mk-order-item');
          li.append(make('strong', `${s.productTitle} (${s.storeName})`), make('span', `Comissão: ${s.commissionFormatted} (${s.commissionPct}%) · ${s.status}`));
          ul.append(li);
        });
        box.append(ul);
      } else {
        box.append(make('p', 'Nenhuma venda atribuída ao seu código ainda.', 'pf-empty'));
      }
    }
    shell.append(box);
  }

  if (activeTab === 'lojas') {
    if (!(d.myStores || []).length) {
      shell.append(emptyState('Você ainda não administra nenhuma Página de Loja', 'Crie uma Página em OPY Páginas (publicação automática) e ative o modo Loja para solicitar autorização comercial no Mercado.', [['Ir para Páginas', '/paginas/']]));
    } else {
      d.myStores.forEach(st => {
        const holder = make('div');
        renderStoreTab({ ...st, id: st.pageId, name: st.pageName, store: st, canEdit: true }, holder, { onReload: reload, ownerView: true, showDocsAlways: true });
        shell.append(holder);
      });
    }
  }

  root.replaceChildren(shell);
}

window.OpyMarket = { renderMarketPage, renderStoreTab };
})();
