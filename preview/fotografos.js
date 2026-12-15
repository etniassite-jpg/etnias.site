/* Fotógrafos Indígenas — Etnias 2.0
   Vitrine coletiva, portfólio individual, licenças, proteção com marca-d'água, comissões e painel administrativo. */
(() => {
'use strict';

const root = document.getElementById('fotografos-app');
if (!root) return;

const CART_KEY = 'opy_fg_cart_v1';
const el = (tag, text, cls) => {
  const n = document.createElement(tag);
  if (text !== undefined && text !== null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
};
const btn = (text, fn, cls = 'preview-secondary') => {
  const b = el('button', text, cls);
  b.type = 'button';
  b.onclick = fn;
  return b;
};
const fmtBRL = cents => 'R$ ' + ((Number(cents || 0) / 100).toFixed(2)).replace('.', ',');
const fmtDate = ms => ms ? new Date(ms).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';

function toast(msg, bad = false) {
  let t = document.querySelector('.fg-toast');
  if (!t) {
    t = el('p', '', 'fg-toast');
    t.setAttribute('role', 'status');
    document.body.append(t);
  }
  t.textContent = msg;
  t.classList.toggle('is-bad', !!bad);
  t.hidden = false;
  clearTimeout(toast._tm);
  toast._tm = setTimeout(() => { t.hidden = true; }, 3500);
}

async function apiGet() {
  const r = await fetch('/api/community?view=fotografos', { credentials: 'same-origin' });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Não foi possível carregar o Fotógrafos Indígenas.');
  return d;
}

async function apiPost(payload) {
  const r = await fetch('/api/community', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || 'Falha na operação.');
  return d;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onload = () => resolve({ name: file.name, type: file.type, data: rd.result });
    rd.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    rd.readAsDataURL(file);
  });
}

function loadCart() {
  try { return JSON.parse(localStorage.getItem(CART_KEY) || '[]') || []; } catch { return []; }
}
function saveCart(items) {
  try { localStorage.setItem(CART_KEY, JSON.stringify(items)); } catch {}
}

let data = null;
let tab = 'vitrine';
let activeCat = 'todas';
let searchQ = '';
let selectedPhotographerId = '';
let selectedPhotoId = '';
let adminSubTab = 'fotografos';
let cart = loadCart();

function parseHash() {
  const h = (location.hash || '').replace(/^#/, '');
  if (h === 'admin') {
    location.replace('/admin/#fotografos');
    return;
  }
  if (h === 'compras') {
    location.replace('/mercado/?tab=pedidos');
    return;
  }
  if (h.startsWith('fotografo=')) {
    selectedPhotographerId = h.slice(10);
    tab = 'fotografo';
  } else if (['vitrine', 'fotografos', 'painel'].includes(h)) {
    tab = h;
  }
}

function go(nextTab, extra = '') {
  tab = nextTab;
  if (nextTab === 'fotografo' && extra) {
    selectedPhotographerId = extra;
    history.replaceState(null, '', '#fotografo=' + encodeURIComponent(extra));
  } else {
    history.replaceState(null, '', '#' + nextTab);
  }
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function addToCart(photo, licTipo) {
  const lic = (photo.licencas || []).find(l => l.tipo === licTipo) || photo.licencas?.[0];
  if (!lic) return toast('Modalidade de licença indisponível.', true);
  if (cart.some(c => c.photoId === photo.id && c.licenca === lic.tipo)) {
    toast('Esta obra com esta licença já está no seu carrinho.');
    return;
  }
  cart.push({
    photoId: photo.id,
    titulo: photo.titulo,
    autorNome: photo.autorNome,
    previewUrl: photo.previewUrl,
    licenca: lic.tipo,
    licencaLabel: lic.label,
    precoCents: lic.precoCents
  });
  saveCart(cart);
  toast('Obra adicionada ao seu carrinho! Finalize em Meu carrinho.');
  render();
}

function openPhotoModal(photo) {
  if (!photo) return;
  apiPost({ action: 'fotogravos_photo_view', id: photo.id }).catch(() => {});
  const dlg = el('dialog', undefined, 'fg-dialog');
  dlg.setAttribute('aria-label', photo.titulo);

  const box = el('div', undefined, 'fg-dialog-card');
  const head = el('div', undefined, 'fg-dialog-head');
  const backBtn = btn('← Voltar ao acervo', () => dlg.close(), 'fg-back-link');
  head.append(backBtn, btn('✕', () => dlg.close(), 'fg-close-btn'));

  const grid = el('div', undefined, 'fg-detail-grid');
  const mediaCol = el('div', undefined, 'fg-detail-media');
  const mediaFrame = el('div', undefined, 'fg-detail-frame');
  const img = el('img', undefined, 'fg-protected-img');
  img.src = photo.previewUrl;
  img.alt = `${photo.titulo} — Fotografia de ${photo.autorNome}`;
  img.draggable = false;
  img.addEventListener('contextmenu', e => e.preventDefault());
  mediaFrame.append(img);
  mediaCol.append(
    mediaFrame,
    el('p', 'Prévia protegida com marca-d’água ETNIAS.SITE. O arquivo original em alta resolução é liberado após a confirmação do pagamento.', 'fg-muted-note')
  );

  const infoCol = el('div', undefined, 'fg-detail-info');
  const catName = (data.allCategories || []).find(c => c.id === photo.categoria)?.label || photo.categoria;
  infoCol.append(
    el('span', catName, 'fg-cat-pill'),
    el('h2', photo.titulo, 'fg-detail-title'),
    el('p', photo.descricao, 'fg-detail-desc')
  );
  if (photo.infoComplementar) infoCol.append(el('p', `Sobre a obra: ${photo.infoComplementar}`, 'fg-muted-note'));
  if (photo.keywords?.length) {
    const kw = el('div', undefined, 'fg-kw-row');
    photo.keywords.forEach(k => kw.append(el('span', `#${k}`, 'fg-kw-chip')));
    infoCol.append(kw);
  }

  const authorBox = el('div', undefined, 'fg-author-card');
  const authorBadge = el('span', (photo.autorNome || 'F').slice(0, 1).toUpperCase(), 'fg-author-badge');
  const authorMeta = el('div', undefined, 'fg-author-meta');
  authorMeta.append(
    el('span', 'FOTÓGRAFO', 'fg-eyebrow-sm'),
    btn(photo.autorNome + (photo.autorPovo ? ` · ${photo.autorPovo}` : ''), () => {
      dlg.close();
      go('fotografo', photo.photographerId);
    }, 'fg-link-btn')
  );
  authorBox.append(authorBadge, authorMeta);
  infoCol.append(authorBox);

  let selectedLic = photo.licencas?.[0]?.tipo || 'pessoal';
  const licBox = el('div', undefined, 'fg-lic-box');
  const licHead = el('div', undefined, 'fg-lic-head');
  const priceDisplay = el('div', fmtBRL(photo.licencas?.[0]?.precoCents || photo.precoCents), 'fg-detail-price');
  licHead.append(el('span', 'LICENÇA E VALOR', 'fg-eyebrow-sm'), priceDisplay);
  const licDesc = el('p', photo.licencas?.[0]?.desc || '', 'fg-muted-note');

  const licPills = el('div', undefined, 'fg-lic-pills');
  const paintLics = () => {
    licPills.replaceChildren();
    for (const l of photo.licencas || []) {
      const b = btn(`${l.label} · ${fmtBRL(l.precoCents)}`, () => {
        selectedLic = l.tipo;
        priceDisplay.textContent = fmtBRL(l.precoCents);
        licDesc.textContent = l.desc;
        paintLics();
      }, 'fg-chip' + (selectedLic === l.tipo ? ' is-on' : ''));
      licPills.append(b);
    }
  };
  paintLics();
  licBox.append(licHead, licPills, licDesc);

  const legalNote = el('p', '⚖️ A aquisição da fotografia não transfere direitos autorais. A autoria permanece integralmente com o fotógrafo indígena.', 'fg-legal-box');

  const ctaRow = el('div', undefined, 'fg-detail-actions');
  ctaRow.append(
    btn('🛒 Adicionar ao carrinho', () => { addToCart(photo, selectedLic); dlg.close(); }, 'preview-secondary'),
    btn('💳 Adquirir licença', async () => {
      try {
        const res = await apiPost({ action: 'fotogravos_order_create', photoId: photo.id, licenca: selectedLic });
        data = res.fotogravos;
        dlg.close();
        if (res.payment && window.OpyPayments?.openCheckout) {
          window.OpyPayments.openCheckout(res.payment, {
            onUpdated: () => { location.href = '/mercado/?tab=pedidos'; }
          });
        } else {
          location.href = '/mercado/?tab=pedidos';
        }
        go('compras');
      } catch (err) { toast(err.message, true); }
    }, 'opy-primary')
  );

  // Denúncia / solicitação de retirada
  const repDetails = el('details', undefined, 'fg-report-box');
  const repSum = el('summary', '⚠️ Denunciar imagem ou solicitar retirada');
  const repForm = el('form', undefined, 'fg-form');
  const motivoSel = el('select');
  [
    ['direito_autoral', 'Violação de direito autoral'],
    ['imagem_pessoal', 'Uso de imagem pessoal sem consentimento'],
    ['crianca_adolescente', 'Exposição indevida de criança/adolescente'],
    ['conhecimento_restrito', 'Rito ou conhecimento culturalmente protegido'],
    ['outro', 'Outro motivo']
  ].forEach(([v, l]) => motivoSel.append(new Option(l, v)));
  const detTxt = el('textarea');
  detTxt.rows = 2; detTxt.required = true; detTxt.placeholder = 'Descreva o motivo e a solicitação…';
  const repSubmit = el('button', 'Enviar solicitação à curadoria', 'preview-secondary');
  repSubmit.type = 'submit';
  repForm.append(motivoSel, detTxt, repSubmit);
  repForm.onsubmit = async e => {
    e.preventDefault();
    try {
      const res = await apiPost({ action: 'fotogravos_report_create', photoId: photo.id, motivo: motivoSel.value, detalhes: detTxt.value });
      data = res.fotogravos;
      repDetails.open = false;
      toast('Solicitação enviada para análise administrativa.');
    } catch (err) { toast(err.message, true); }
  };
  repDetails.append(repSum, repForm);

  infoCol.append(licBox, legalNote, ctaRow, repDetails);
  grid.append(mediaCol, infoCol);
  box.append(head, grid);
  dlg.append(box);
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function photoCard(photo) {
  const card = el('article', undefined, 'fg-card');
  const picWrap = el('div', undefined, 'fg-card-media');
  const img = el('img', undefined, 'fg-protected-img');
  img.src = photo.previewUrl;
  img.alt = `${photo.titulo} — ${photo.autorNome}`;
  img.loading = 'lazy';
  img.draggable = false;
  img.addEventListener('contextmenu', e => e.preventDefault());
  picWrap.onclick = () => openPhotoModal(photo);

  const catLabel = (data.allCategories || []).find(c => c.id === photo.categoria)?.label || photo.categoria;
  const hoverOverlay = el('div', undefined, 'fg-card-overlay');
  const hoverBar = el('div', undefined, 'fg-card-hoverbar');
  hoverBar.append(
    el('span', `por ${photo.autorNome}`, 'fg-hover-author'),
    el('strong', fmtBRL(photo.precoCents), 'fg-hover-price')
  );
  picWrap.append(img, hoverOverlay, el('span', catLabel, 'fg-card-cat'), hoverBar);

  const body = el('div', undefined, 'fg-card-body');
  const titleEl = el('h3', photo.titulo, 'fg-card-title');
  titleEl.onclick = () => openPhotoModal(photo);
  const foot = el('div', undefined, 'fg-card-foot');
  const authorBtn = btn(`${photo.autorNome}${photo.autorPovo ? ` · ${photo.autorPovo}` : ''}`, () => go('fotografo', photo.photographerId), 'fg-author-link');
  foot.append(authorBtn, el('strong', fmtBRL(photo.precoCents), 'fg-price'));
  body.append(titleEl, foot);
  card.append(picWrap, body);
  return card;
}

/* ==================== ABA 1: VITRINE COLETIVA ==================== */
function renderVitrine(host) {
  const intro = el('div', undefined, 'fg-section-head');
  intro.append(
    el('p', 'ACERVO COLETIVO', 'fg-eyebrow'),
    el('h2', 'Exposição Digital', 'fg-section-title'),
    el('p', 'Explore o acervo de fotografias indígenas. Filtre por categoria, busque por título ou autor e adquira licenças diretamente.', 'fg-section-sub')
  );

  const bar = el('div', undefined, 'fg-toolbar');
  const searchWrap = el('div', undefined, 'fg-search-wrap');
  searchWrap.append(el('span', '🔍', 'fg-search-ico'));
  const searchInp = el('input', undefined, 'fg-search-inp');
  searchInp.type = 'search';
  searchInp.placeholder = 'Buscar por título, fotógrafo ou tema…';
  searchInp.value = searchQ;
  searchInp.oninput = () => {
    searchQ = searchInp.value;
    paintGrid();
  };
  searchWrap.append(searchInp);
  bar.append(searchWrap);

  const filterBar = el('div', undefined, 'fg-filter-bar');
  const catsRow = el('div', undefined, 'fg-cat-bar');
  const catSel = el('select', undefined, 'pg-cat-select fg-select');
  catSel.setAttribute('aria-label', 'Filtrar fotografias por categoria');
  catSel.append(new Option('Todas as categorias', 'todas'));
  for (const c of data.categories || []) {
    catSel.append(new Option(c.label, c.id));
  }
  catSel.value = activeCat || 'todas';
  catSel.onchange = () => {
    activeCat = catSel.value;
    paintGrid();
  };
  catsRow.append(catSel);
  const countEl = el('span', '', 'fg-count-label');
  filterBar.append(catsRow, countEl);

  const grid = el('div', undefined, 'fg-grid');
  const paintGrid = () => {
    grid.replaceChildren();
    const q = searchQ.trim().toLowerCase();
    const list = (data.photos || []).filter(p => {
      if (activeCat !== 'todas' && p.categoria !== activeCat) return false;
      if (!q) return true;
      const hay = `${p.titulo} ${p.autorNome} ${p.autorPovo} ${p.descricao} ${p.categoria} ${(p.keywords || []).join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
    countEl.textContent = `${list.length} ${list.length === 1 ? 'imagem' : 'imagens'}`;
    if (!list.length) {
      const emptyBox = el('div', undefined, 'fg-empty-box');
      emptyBox.append(
        el('p', 'Nenhuma fotografia encontrada', 'fg-empty-title'),
        el('p', 'Tente ajustar os filtros ou volte mais tarde.', 'fg-muted-note')
      );
      grid.append(emptyBox);
      return;
    }
    list.forEach(p => grid.append(photoCard(p)));
  };
  paintGrid();

  const statsStrip = el('section', undefined, 'fg-stats-strip');
  [
    [String(data.stats?.fotosPublicadas || 0), 'Imagens'],
    [String(data.stats?.fotografosAprovados || 0), 'Autores'],
    [String((data.categories || []).length || 0), 'Categorias']
  ].forEach(([val, lbl]) => {
    const cell = el('div', undefined, 'fg-stat-cell');
    cell.append(el('strong', val, 'fg-stat-num'), el('span', lbl, 'fg-stat-lbl'));
    statsStrip.append(cell);
  });

  const ctaBox = el('section', undefined, 'fg-cta-card');
  const ctaBand = el('div', undefined, 'fg-pattern-band');
  ctaBox.append(
    ctaBand,
    el('p', 'FAÇA PARTE', 'fg-eyebrow'),
    el('h3', 'Sua visão também merece estar aqui', 'fg-cta-title'),
    el('p', 'Fotógrafos indígenas interessados em participar do arquivo coletivo e comercializar suas obras podem solicitar aprovação pelo seu perfil no Etnias.', 'fg-cta-desc'),
    btn('Acessar Painel do Fotógrafo', () => go('painel'), 'fg-btn-warm')
  );

  host.append(intro, bar, filterBar, grid, statsStrip, ctaBox);
}

/* ==================== ABA 2: FOTÓGRAFOS ==================== */
function renderFotografosList(host) {
  const intro = el('div', undefined, 'fg-section-head');
  intro.append(
    el('p', 'COMUNIDADE', 'fg-eyebrow'),
    el('h2', 'Fotógrafos', 'fg-section-title'),
    el('p', 'Conheça os autores das imagens. Cada perfil representa um olhar único sobre território, cultura e identidade.', 'fg-section-sub')
  );
  host.append(intro);

  const list = data.photographers || [];
  if (!list.length) {
    const emptyBox = el('div', undefined, 'fg-empty-box');
    emptyBox.append(
      el('p', 'Em breve', 'fg-empty-title'),
      el('p', 'Nenhum fotógrafo aprovado cadastrado ainda.', 'fg-muted-note')
    );
    host.append(emptyBox);
    return;
  }
  const grid = el('div', undefined, 'fg-photog-grid');
  for (const ph of list) {
    const card = el('article', undefined, 'fg-photog-card');
    card.append(el('div', undefined, 'fg-pattern-band is-hover'));
    const top = el('div', undefined, 'fg-photog-top');
    const av = ph.avatar ? el('img', undefined, 'fg-photog-av') : el('span', ph.nome.slice(0, 1).toUpperCase(), 'fg-photog-av is-init');
    if (ph.avatar) { av.src = ph.avatar; av.alt = ph.nome; }
    const meta = el('div', undefined, 'fg-photog-meta');
    meta.append(
      el('strong', ph.nome, 'fg-photog-name'),
      el('small', [ph.povo, ph.comunidade].filter(Boolean).join(' · ') || 'Fotógrafo indígena', 'fg-photog-role'),
      el('span', `${ph.publishedCount || 0} obra(s) na exposição`, 'fg-muted-note')
    );
    top.append(av, meta);
    card.append(top, el('p', ph.bio, 'fg-photog-bio'), btn('Abrir portfólio', () => go('fotografo', ph.id), 'fg-btn-warm fg-mini-btn'));
    grid.append(card);
  }
  host.append(grid);
}

/* ==================== ABA 3: PÁGINA INDIVIDUAL DO FOTÓGRAFO ==================== */
function renderFotografoPage(host) {
  const ph = (data.photographers || []).find(p => p.id === selectedPhotographerId);
  if (!ph) {
    host.append(el('p', 'Fotógrafo não encontrado.', 'fg-empty'), btn('Voltar à exposição coletiva', () => go('vitrine'), 'preview-secondary'));
    return;
  }
  const backRow = el('div', undefined, 'fg-back-row');
  backRow.append(
    btn('← Voltar à vitrine coletiva', () => go('vitrine'), 'preview-secondary'),
    btn('Ver perfil no Etnias', () => { location.href = '/perfil/?u=' + encodeURIComponent(ph.userKey); }, 'preview-secondary')
  );

  const hero = el('section', undefined, 'fg-author-hero');
  const av = ph.avatar ? el('img', undefined, 'fg-author-av') : el('span', ph.nome.slice(0, 1).toUpperCase(), 'fg-author-av is-init');
  if (ph.avatar) { av.src = ph.avatar; av.alt = ph.nome; }
  const info = el('div', undefined, 'fg-author-info');
  info.append(el('h2', ph.nome));
  if (ph.povo || ph.comunidade) info.append(el('p', `Povo / Comunidade: ${[ph.povo, ph.comunidade].filter(Boolean).join(' · ')}`, 'fg-author-povo'));
  info.append(el('p', ph.bio));
  if (ph.trajetoria) info.append(el('p', `Trajetória: ${ph.trajetoria}`, 'fg-muted-note'));
  if (ph.contatos) info.append(el('p', `Contato autorizado: ${ph.contatos}`, 'fg-muted-note'));
  hero.append(av, info);

  const works = (data.photos || []).filter(p => p.photographerId === ph.id);
  const grid = el('div', undefined, 'fg-grid');
  if (!works.length) grid.append(el('p', 'Este fotógrafo ainda não publicou obras na vitrine.', 'fg-empty'));
  else works.forEach(p => grid.append(photoCard(p)));

  host.append(backRow, hero, el('h3', `Coleção autoral (${works.length})`, 'fg-sec-title'), grid);
}

/* ==================== ABA 4: CARRINHO & MINHAS COMPRAS ==================== */
function renderCompras(host) {
  const secCart = el('section', undefined, 'fg-box');
  secCart.append(el('h2', `🛒 Carrinho de Fotografias (${cart.length})`));
  if (!cart.length) {
    secCart.append(el('p', 'Seu carrinho do Fotógrafos está vazio. Escolha uma obra na exposição coletiva.', 'fg-muted-note'));
  } else {
    let total = 0;
    const ul = el('div', undefined, 'fg-mini-list');
    cart.forEach((item, idx) => {
      total += item.precoCents || 0;
      const row = el('div', undefined, 'fg-mini-item');
      row.append(
        el('div', `${item.titulo} — Autor: ${item.autorNome} (${item.licencaLabel})`),
        el('strong', fmtBRL(item.precoCents)),
        btn('Remover', () => { cart.splice(idx, 1); saveCart(cart); render(); }, 'preview-secondary fg-mini-btn')
      );
      ul.append(row);
    });
    const payRow = el('div', undefined, 'fg-checkout-row');
    payRow.append(
      el('strong', `Total: ${fmtBRL(total)}`),
      btn('Finalizar compra (Etnias Pagamentos)', async () => {
        try {
          const res = await apiPost({ action: 'fotogravos_order_create', items: cart.map(c => ({ photoId: c.photoId, licenca: c.licenca })) });
          data = res.fotogravos;
          cart = [];
          saveCart(cart);
          toast('Pedido registrado! Conclua o pagamento no Etnias Pagamentos.');
          render();
          if (res.payment && window.OpyPayments?.openCheckout) {
            window.OpyPayments.openCheckout(res.payment, {
              onUpdated: async () => { data = await apiGet(); render(); }
            });
          }
        } catch (err) { toast(err.message, true); }
      }, 'opy-primary')
    );
    secCart.append(ul, payRow);
  }

  host.append(secCart);

  const secOrders = el('section', undefined, 'fg-box');
  const orders = data.myOrders || [];
  secOrders.append(el('h2', `📦 Minhas Aquisições (${orders.length})`));
  if (!orders.length) {
    secOrders.append(el('p', 'Você ainda não realizou compras no Fotógrafos.', 'fg-muted-note'));
  } else {
    const list = el('div', undefined, 'fg-mini-list');
    for (const o of orders) {
      const card = el('div', undefined, 'fg-order-card');
      card.append(
        el('div', `${o.code} · ${o.photoTitle} — Autor: ${o.authorName} · Licença: ${o.licencaLabel}`),
        el('div', `Valor: ${fmtBRL(o.grossCents)} · Status do pagamento: ${o.paymentStatus.toUpperCase()} · ${fmtDate(o.createdAt)}`, 'fg-muted-note'),
        el('p', '⚖️ Direito autoral reservado ao fotógrafo indígena.', 'fg-muted-note')
      );
      if (o.paymentStatus === 'confirmado' && o.downloadUrl) {
        const dl = el('a', '⬇️ Baixar fotografia original protegida', 'opy-primary fg-dl-btn');
        dl.href = o.downloadUrl;
        dl.setAttribute('download', '');
        card.append(dl);
      } else if (o.paymentId && o.paymentStatus !== 'recusado' && window.OpyPayments?.openCheckout) {
        card.append(
          btn('💳 Pagar Pix / Enviar comprovante', () => {
            window.OpyPayments.openCheckout(o.paymentId, {
              onUpdated: async () => { data = await apiGet(); render(); }
            });
          }, 'opy-primary fg-mini-btn')
        );
      } else if (o.paymentStatus !== 'recusado') {
        const upForm = el('form', undefined, 'fg-inline-form');
        const noteInp = el('input'); noteInp.placeholder = 'Observação ou ID do PIX';
        const fileInp = el('input'); fileInp.type = 'file'; fileInp.accept = 'image/jpeg,image/png,image/webp';
        const sub = el('button', o.paymentStatus === 'em_analise' ? 'Atualizar comprovante' : 'Enviar comprovante', 'preview-secondary fg-mini-btn');
        sub.type = 'submit';
        upForm.append(noteInp, fileInp, sub);
        upForm.onsubmit = async e => {
          e.preventDefault();
          try {
            let receipt = null;
            if (fileInp.files?.[0]) receipt = await readFileAsDataUrl(fileInp.files[0]);
            const res = await apiPost({ action: 'fotogravos_order_receipt', orderId: o.id, note: noteInp.value, ...(receipt ? { receipt } : {}) });
            data = res.fotogravos;
            toast('Comprovante enviado para conferência.');
            render();
          } catch (err) { toast(err.message, true); }
        };
        card.append(upForm);
      }
      list.append(card);
    }
    secOrders.append(list);
  }
  host.append(secOrders);
}

/* ==================== ABA 5: PAINEL DO FOTÓGRAFO ==================== */
function renderPainel(host) {
  const me = data.myPhotographer;
  if (!me || me.status !== 'aprovado') {
    const box = el('section', undefined, 'fg-box');
    if (me) {
      box.append(el('p', `Status do seu cadastro de fotógrafo: ${me.status.toUpperCase()}${me.reason ? ` — ${me.reason}` : ''}`, 'fg-status-banner'));
    }
    box.append(el('h2', me ? 'Atualizar solicitação de fotógrafo indígena' : 'Tornar-se Fotógrafo no Fotógrafos Indígenas'));
    const f = el('form', undefined, 'fg-form');
    const nome = el('input'); nome.required = true; nome.value = me?.nome || ''; nome.placeholder = 'Seu nome artístico ou completo';
    const povo = el('input'); povo.value = me?.povo || ''; povo.placeholder = 'Povo indígena (opcional, informado voluntariamente)';
    const com = el('input'); com.value = me?.comunidade || ''; com.placeholder = 'Comunidade / aldeia / região (opcional)';
    const bio = el('textarea'); bio.rows = 3; bio.required = true; bio.value = me?.bio || ''; bio.placeholder = 'Apresentação e biografia profissional';
    const traj = el('textarea'); traj.rows = 3; traj.value = me?.trajetoria || ''; traj.placeholder = 'Trajetória profissional, exposições e projetos';
    const cont = el('input'); cont.value = me?.contatos || ''; cont.placeholder = 'Contatos ou links autorizados (opcional)';
    const chkWrap = el('label', undefined, 'fg-check');
    const chk = el('input'); chk.type = 'checkbox'; chk.required = true; chk.checked = !!me;
    chkWrap.append(chk, el('span', 'Declaro que as fotografias publicadas serão de minha autoria e que respeitarei direitos de imagem, crianças/adolescentes, territórios e conhecimentos culturalmente protegidos.'));
    const sub = el('button', me ? 'Atualizar solicitação' : 'Enviar cadastro para aprovação', 'opy-primary');
    sub.type = 'submit';
    f.append(
      el('label', 'Nome *', 'fg-lbl'), nome,
      el('label', 'Povo (opcional)', 'fg-lbl'), povo,
      el('label', 'Comunidade (opcional)', 'fg-lbl'), com,
      el('label', 'Apresentação e biografia *', 'fg-lbl'), bio,
      el('label', 'Trajetória profissional', 'fg-lbl'), traj,
      el('label', 'Contatos / links autorizados', 'fg-lbl'), cont,
      chkWrap, sub
    );
    f.onsubmit = async e => {
      e.preventDefault();
      try {
        const res = await apiPost({
          action: 'fotogravos_photographer_apply',
          nome: nome.value, povo: povo.value, comunidade: com.value,
          bio: bio.value, trajetoria: traj.value, contatos: cont.value,
          autorizacaoDireitos: chk.checked
        });
        data = res.fotogravos;
        toast('Cadastro enviado para análise da equipe Fotógrafos!');
        render();
      } catch (err) { toast(err.message, true); }
    };
    box.append(f);
    host.append(box);
    return;
  }

  // Fotógrafo aprovado: Resumo financeiro + Publicar obra + Minha galeria + Repasses + Editar página
  const fin = data.myFinance || {};
  const kpis = el('div', undefined, 'fg-stat-strip');
  [
    [fmtBRL(fin.availableCents || 0), 'Saldo disponível'],
    [fmtBRL(fin.pendingNetCents || 0), 'A receber (aguardando)'],
    [fmtBRL(fin.paidOutCents || 0), 'Já repassado'],
    [fmtBRL(fin.etniaCents || 0), 'Destinado ao Etnias'],
    [String(fin.salesCount || 0), 'Vendas confirmadas']
  ].forEach(([v, l]) => {
    const k = el('div', undefined, 'fg-stat-box');
    k.append(el('strong', v), el('span', l));
    kpis.append(k);
  });

  // 1. Formulário Publicar Fotografia
  const pubBox = el('section', undefined, 'fg-box');
  pubBox.append(el('h2', '📤 Publicar nova fotografia'));
  const pf = el('form', undefined, 'fg-form');
  const fileInp = el('input'); fileInp.type = 'file'; fileInp.accept = 'image/jpeg,image/png,image/webp'; fileInp.required = true;
  const titulo = el('input'); titulo.required = true; titulo.placeholder = 'Título da obra';
  const desc = el('textarea'); desc.rows = 3; desc.required = true; desc.placeholder = 'Descrição e contexto da fotografia';
  const catSel = el('select');
  (data.categories || []).forEach(c => catSel.append(new Option(c.label, c.id)));
  const keywords = el('input'); keywords.placeholder = 'Palavras-chave separadas por vírgula';
  const infoComp = el('input'); infoComp.placeholder = 'Informações técnicas ou complementares (local, ano, câmera)';

  // Preços por modalidade de licença
  const licGrid = el('div', undefined, 'fg-lic-form-grid');
  const licInputs = {};
  Object.values(data.licenses || {}).forEach(l => {
    const wrap = el('label', `${l.label} (R$)`, 'fg-lbl');
    const inp = el('input'); inp.placeholder = l.id === 'pessoal' ? '100,00' : 'Opcional';
    if (l.id === 'pessoal') inp.value = '100,00';
    licInputs[l.id] = inp;
    wrap.append(inp);
    licGrid.append(wrap);
  });

  const c1 = el('input'); c1.type = 'checkbox'; c1.required = true;
  const l1 = el('label', undefined, 'fg-check'); l1.append(c1, el('span', 'Declaro que sou o(a) autor(a) e possuo todos os direitos e autorizações necessárias para comercializar esta fotografia.'));
  const cPessoas = el('input'); cPessoas.type = 'checkbox';
  const lPessoas = el('label', undefined, 'fg-check'); lPessoas.append(cPessoas, el('span', 'Envolve pessoas identificáveis'));
  const cCriancas = el('input'); cCriancas.type = 'checkbox';
  const lCriancas = el('label', undefined, 'fg-check'); lCriancas.append(cCriancas, el('span', 'Envolve crianças ou adolescentes'));
  const cTerr = el('input'); cTerr.type = 'checkbox';
  const lTerr = el('label', undefined, 'fg-check'); lTerr.append(cTerr, el('span', 'Envolve território ou espaço comunitário'));
  const autInfo = el('input'); autInfo.placeholder = 'Se marcou alguma opção acima, informe quem autorizou o uso';

  const pubBtn = el('button', 'Enviar fotografia protegida para curadoria', 'opy-primary');
  pubBtn.type = 'submit';
  pf.append(
    el('label', 'Arquivo original (protegido; nunca exposto na vitrine) *', 'fg-lbl'), fileInp,
    el('label', 'Título *', 'fg-lbl'), titulo,
    el('label', 'Descrição *', 'fg-lbl'), desc,
    el('label', 'Categoria *', 'fg-lbl'), catSel,
    el('label', 'Palavras-chave', 'fg-lbl'), keywords,
    el('label', 'Informações complementares', 'fg-lbl'), infoComp,
    el('strong', 'Preços por modalidade de licença (mínimo R$ 5,00):'),
    licGrid, l1, lPessoas, lCriancas, lTerr, autInfo, pubBtn
  );
  pf.onsubmit = async e => {
    e.preventDefault();
    pubBtn.disabled = true;
    try {
      const fObj = fileInp.files?.[0];
      if (!fObj) throw new Error('Selecione o arquivo original.');
      const photo = await readFileAsDataUrl(fObj);
      const licencas = Object.entries(licInputs)
        .map(([tipo, inp]) => ({ tipo, preco: inp.value.trim() }))
        .filter(x => x.preco);
      const res = await apiPost({
        action: 'fotogravos_photo_save',
        autorNome: me.nome,
        photo,
        titulo: titulo.value,
        descricao: desc.value,
        categoria: catSel.value,
        keywords: keywords.value,
        infoComplementar: infoComp.value,
        licencas,
        autorizacaoDireitos: c1.checked,
        envolvePessoasIdentificaveis: cPessoas.checked,
        envolveCriancas: cCriancas.checked,
        envolveTerritorioComunitario: cTerr.checked,
        autorizacaoColetivaInfo: autInfo.value
      });
      data = res.fotogravos;
      toast('Fotografia enviada! Prévia com marca-d’água gerada e original protegido.');
      render();
    } catch (err) { toast(err.message, true); }
    finally { pubBtn.disabled = false; }
  };
  pubBox.append(pf);

  // 2. Minhas fotografias
  const galBox = el('section', undefined, 'fg-box');
  const myPics = data.myPhotos || [];
  galBox.append(el('h2', `🖼️ Minhas Fotografias (${myPics.length})`));
  if (!myPics.length) galBox.append(el('p', 'Você ainda não enviou fotografias.', 'fg-muted-note'));
  else {
    const list = el('div', undefined, 'fg-mini-list');
    for (const p of myPics) {
      const row = el('div', undefined, 'fg-mini-item');
      const thumb = el('img', undefined, 'fg-mini-thumb'); thumb.src = p.previewUrl; thumb.alt = p.titulo;
      row.append(
        thumb,
        el('div', `${p.titulo} · ${fmtBRL(p.precoCents)} · ${p.statusLabel} · 👁️ ${p.viewsCount || 0} · 🛒 ${p.salesCount || 0}`),
        btn('Excluir', async () => {
          if (!confirm(`Excluir "${p.titulo}"?`)) return;
          try {
            const res = await apiPost({ action: 'fotogravos_photo_delete', id: p.id });
            data = res.fotogravos;
            render();
          } catch (err) { toast(err.message, true); }
        }, 'preview-secondary fg-mini-btn')
      );
      list.append(row);
    }
    galBox.append(list);
  }

  // 3. Solicitar repasse + histórico
  const payBox = el('section', undefined, 'fg-box');
  payBox.append(el('h2', '💸 Solicitar repasse e histórico financeiro'));
  const payForm = el('form', undefined, 'fg-inline-form');
  const chaveInp = el('input'); chaveInp.required = true; chaveInp.placeholder = 'Sua chave PIX ou dados bancários';
  const valInp = el('input'); valInp.placeholder = `Valor (disponível: ${fmtBRL(fin.availableCents || 0)})`;
  const reqBtn = el('button', 'Solicitar repasse', 'opy-primary fg-mini-btn'); reqBtn.type = 'submit';
  payForm.append(chaveInp, valInp, reqBtn);
  payForm.onsubmit = async e => {
    e.preventDefault();
    try {
      const res = await apiPost({ action: 'fotogravos_payout_request', chavePixOuConta: chaveInp.value, valor: valInp.value });
      data = res.fotogravos;
      toast('Solicitação de repasse enviada.');
      render();
    } catch (err) { toast(err.message, true); }
  };
  payBox.append(payForm);
  if ((fin.payouts || []).length) {
    const ul = el('div', undefined, 'fg-mini-list');
    for (const py of fin.payouts) {
      ul.append(el('div', `${fmtBRL(py.amountCents)} · ${py.status.toUpperCase()} · ${py.chavePixOuConta} · ${fmtDate(py.requestedAt)}${py.comprovanteNote ? ` (${py.comprovanteNote})` : ''}`, 'fg-mini-item'));
    }
    payBox.append(ul);
  }

  // 4. Editar Minha Página
  const pageBox = el('section', undefined, 'fg-box');
  pageBox.append(el('h2', '🪪 Minha página autoral'), btn('Visualizar minha página pública', () => go('fotografo', me.id), 'preview-secondary fg-mini-btn'));
  const ef = el('form', undefined, 'fg-form');
  const eBio = el('textarea'); eBio.rows = 2; eBio.value = me.bio || '';
  const eTraj = el('textarea'); eTraj.rows = 2; eTraj.value = me.trajetoria || '';
  const eCont = el('input'); eCont.value = me.contatos || '';
  const eSub = el('button', 'Salvar dados da página', 'preview-secondary'); eSub.type = 'submit';
  ef.append(el('label', 'Biografia', 'fg-lbl'), eBio, el('label', 'Trajetória', 'fg-lbl'), eTraj, el('label', 'Contatos', 'fg-lbl'), eCont, eSub);
  ef.onsubmit = async e => {
    e.preventDefault();
    try {
      const res = await apiPost({ action: 'fotogravos_photographer_update', bio: eBio.value, trajetoria: eTraj.value, contatos: eCont.value });
      data = res.fotogravos;
      toast('Página autoral atualizada!');
      render();
    } catch (err) { toast(err.message, true); }
  };
  pageBox.append(ef);

  host.append(kpis, pubBox, galBox, payBox, pageBox);
}

/* ==================== RENDER PRINCIPAL ==================== */
function render() {
  if (!data) return;
  const shell = el('div', undefined, 'fg-shell');

  const hero = el('header', undefined, 'fg-hero-cinema');
  const heroBg = el('img', undefined, 'fg-hero-bg');
  heroBg.src = '/assets/opy/fotografos/hero-bg.jpg';
  heroBg.alt = '';
  heroBg.setAttribute('aria-hidden', 'true');
  const heroScrim = el('div', undefined, 'fg-hero-scrim');

  const heroInner = el('div', undefined, 'fg-hero-inner');
  const heroLogo = el('img', undefined, 'fg-hero-logo');
  heroLogo.src = '/assets/opy/fotografos/logo-fotografos-indigenas-light.png';
  heroLogo.alt = 'Fotógrafos Indígenas';
  heroInner.append(
    heroLogo,
    el('h1', 'Fotógrafo Indígena', 'fg-hero-title'),
    el('p', 'PLATAFORMA DE FOTÓGRAFOS INDÍGENAS', 'fg-hero-sub'),
    el('p', 'Valorização, proteção com marca-d’água e comercialização direta — cada obra na vitrine coletiva, com autoria visível e retorno ao autor.', 'fg-hero-lead')
  );

  const nav = el('nav', undefined, 'fg-tabs');
  nav.setAttribute('aria-label', 'Navegação do Fotógrafos Indígenas');
  const navItems = [
    ['vitrine', 'Exposição'],
    ['fotografos', 'Fotógrafos'],
    ['painel', 'Painel do Fotógrafo']
  ];
  navItems.forEach(([id, lbl]) => {
    const b = btn(lbl, () => go(id), 'fg-tab' + (tab === id ? ' is-on' : ''));
    b.setAttribute('aria-current', tab === id ? 'page' : 'false');
    nav.append(b);
  });
  const cartLink = el('a', `Meu carrinho${cart.length ? ` (${cart.length})` : ''}`, 'fg-tab');
  cartLink.href = '/mercado/?tab=carrinho';
  nav.append(cartLink);
  heroInner.append(nav);
  hero.append(heroBg, heroScrim, heroInner);

  const stage = el('div', undefined, 'fg-stage');
  if (tab === 'fotografos') renderFotografosList(stage);
  else if (tab === 'fotografo') renderFotografoPage(stage);
  else if (tab === 'painel') renderPainel(stage);
  else renderVitrine(stage);

  shell.append(hero, stage);
  root.replaceChildren(shell);
}

parseHash();
apiGet().then(d => { data = d; render(); }).catch(err => {
  root.replaceChildren(el('p', err.message, 'pf-empty'));
});
window.addEventListener('hashchange', () => { parseHash(); render(); });
})();
