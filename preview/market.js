(function () {
'use strict';
const S = window.OpyShared;
if (!S) return;
const { make, button, api, apiGet, change, toast, showError, emptyState, shrinkPhoto } = S;

let hubData = null;
let activeTab = 'vitrine'; // vitrine | carrinho | pedidos | divulgador | lojas
let searchQ = '';
let catFilter = '';
let refCodeSession = new URLSearchParams(location.search).get('ref') || '';
if (refCodeSession) {
  try { sessionStorage.setItem('opy_market_ref', refCodeSession); } catch {}
} else {
  try { refCodeSession = sessionStorage.getItem('opy_market_ref') || ''; } catch {}
}

const fmtDate = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ts)) : '—';
const money = cents => `R$ ${(Number(cents || 0) / 100).toFixed(2).replace('.', ',')}`;

async function loadHub() {
  hubData = await apiGet({ view: 'market_hub' });
  return hubData;
}

function readFileDataUrl(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(Error('Não foi possível ler o arquivo.'));
    r.readAsDataURL(file);
  });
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
    ? 'Autorização comercial aprovada! Você pode cadastrar produtos, gerenciar estoque, pedidos e campanhas comerciais.'
    : 'Sua Página institucional continua funcionando normalmente. Para cadastrar e publicar produtos no Mercado, envie seus dados comerciais e aguarde a aprovação da equipe Etnias.site.', 'set-desc'));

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
      const imgUrl = pr.image || pr.images?.[0];
      if (imgUrl) { const im = make('img'); im.src = imgUrl; im.alt = pr.title; im.loading = 'lazy'; pic.append(im); }
      else pic.append(make('span', pr.title.slice(0, 1).toUpperCase(), 'mk-card-init'));
      if (pr.suspended) pic.append(make('span', 'Suspenso', 'mk-badge is-danger'));
      const b = make('div', undefined, 'mk-card-body');
      b.append(make('small', pr.category), make('strong', pr.title), make('p', `${pr.price} · Estoque: ${pr.stock ?? 10}`, 'mk-price'));
      if (pr.commissionPct > 0) b.append(make('small', `Comissão divulgadores: ${pr.commissionPct}% (${pr.commissionStatus})`));
      const acts = make('div', undefined, 'mk-card-acts');
      const viewA = make('a', 'Abrir', 'preview-secondary cx-mini-btn'); viewA.href = '/mercado/?id=' + encodeURIComponent(pr.id);
      acts.append(viewA);
      if (canManage) {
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

  if (canManage && Array.isArray(pg.orders) && pg.orders.length) {
    const ordCard = make('section', undefined, 'pf-card');
    ordCard.append(make('h3', `Pedidos recebidos (${pg.orders.length})`));
    const ul = make('ul', undefined, 'mk-order-list');
    pg.orders.forEach(o => {
      const li = make('li', undefined, 'mk-order-item');
      li.append(make('strong', `Pedido #${o.id.slice(0, 8)} · ${o.buyerName} · ${o.totalFormatted}`), make('small', `${o.statusLabel} · ${fmtDate(o.createdAt)}`));
      const sel = make('select');
      for (const [k, v] of [['aguardando_pagamento', 'Aguardando pagamento'], ['pago', 'Pago'], ['em_separacao', 'Em separação'], ['enviado', 'Enviado / Retirada'], ['entregue', 'Entregue'], ['cancelado', 'Cancelado']]) {
        sel.append(new Option(v, k));
      }
      sel.value = o.status;
      sel.onchange = async () => {
        try { await change({ action: 'market_order_status', orderId: o.id, status: sel.value }); toast('Status do pedido atualizado.'); await onReload(); } catch (err) { showError(err.message); }
      };
      li.append(sel);
      ul.append(li);
    });
    ordCard.append(ul);
    wrap.append(ordCard);
  }

  mountEl.replaceChildren(wrap);
}

function openStoreProductDialog(pg, onReload) {
  const dlg = make('dialog', undefined, 'opy-dialog mk-dialog');
  dlg.append(make('h2', 'Cadastrar produto na loja ' + (pg.name || pg.pageName)));
  const form = make('form', undefined, 'mk-form');
  const f = (label, el) => { const l = make('label', label); l.append(el); return l; };
  const title = make('input'); title.required = true; title.maxLength = 100; title.placeholder = 'Ex.: Cesto de arumã trançado';
  const price = make('input'); price.required = true; price.maxLength = 30; price.placeholder = 'Ex.: 120,00';
  const stock = make('input'); stock.type = 'number'; stock.min = '0'; stock.value = '10';
  const comm = make('input'); comm.type = 'number'; comm.min = '0'; comm.max = '50'; comm.value = '0';
  const cat = make('select');
  for (const c of (hubData?.categories || ['Artesanato', 'Arte e grafismo', 'Alimentos', 'Moda e acessórios', 'Livros e música', 'Serviços', 'Outros'])) cat.append(new Option(c, c));
  const loc = make('input'); loc.maxLength = 80; loc.value = pg.city || pg.responsible?.city || '';
  const desc = make('textarea'); desc.rows = 3; desc.required = true; desc.maxLength = 2000;
  const pic = make('input'); pic.type = 'file'; pic.accept = 'image/png,image/jpeg,image/webp';
  const acts = make('div', undefined, 'cx-dialog-acts');
  const cancel = button('Cancelar', () => dlg.close(), acts); cancel.type = 'button'; cancel.className = 'preview-secondary';
  const save = make('button', 'Publicar produto', 'opy-primary'); save.type = 'submit'; acts.append(save);
  form.append(f('Nome do produto', title), f('Preço (R$)', price), f('Estoque inicial', stock), f('Comissão sugerida para divulgadores (%) — opcional', comm), f('Categoria', cat), f('Cidade / UF', loc), f('Descrição', desc), f('Fotografia do produto', pic), acts);
  form.onsubmit = async e => {
    e.preventDefault(); save.disabled = true;
    try {
      const photos = [];
      if (pic.files[0]) {
        const s = await shrinkPhoto(pic.files[0], 1.5 * 1024 * 1024);
        photos.push({ name: s.name, data: await readFileDataUrl(s) });
      }
      const norm = price.value.replace(/[^\d.,]/g, '').replace(/\./g, '').replace(',', '.');
      const priceCents = Math.round((Number(norm) || 0) * 100);
      await change({
        action: 'market_save',
        pageId: pg.id || pg.pageId,
        title: title.value,
        price: priceCents ? money(priceCents) : price.value,
        priceCents,
        stock: Number(stock.value) || 0,
        commissionPct: Number(comm.value) || 0,
        category: cat.value,
        location: loc.value,
        description: desc.value,
        photos
      });
      dlg.close();
      toast('Produto cadastrado na loja e publicado no Mercado!');
      await onReload();
    } catch (err) { showError(err.message); save.disabled = false; }
  };
  dlg.append(form);
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

async function renderMarketPage(root) {
  if (!root) return;
  if (!hubData) {
    root.replaceChildren(make('p', 'Carregando Mercado Etnias…', 'area-note'));
    try { await loadHub(); } catch (e) { root.replaceChildren(emptyState('Não foi possível abrir o Mercado', e.message, [['Tentar novamente', () => { hubData = null; renderMarketPage(root); }]])); return; }
  }
  const d = hubData;
  const shell = make('div', undefined, 'mk-shell');

  const top = make('header', undefined, 'pf-card mk-header');
  const titleRow = make('div', undefined, 'mk-head-row');
  const tBox = make('div');
  tBox.append(make('h1', 'Mercado Etnias'), make('p', 'Lojas aprovadas, artesanato, economia criativa e programa de divulgadores.', 'set-desc'));
  titleRow.append(tBox);
  top.append(titleRow);

  const nav = make('nav', undefined, 'mk-tabs');
  nav.setAttribute('aria-label', 'Navegação do Mercado');
  const cartQty = (d.cart || []).reduce((s, x) => s + (x.qty || 0), 0);
  for (const [id, label] of [
    ['vitrine', 'Vitrine'],
    ['carrinho', `Carrinho (${cartQty})`],
    ['pedidos', `Meus pedidos (${(d.orders || []).length})`],
    ['divulgador', 'Divulgador'],
    ['lojas', `Minhas lojas (${(d.myStores || []).length})`]
  ]) {
    const b = button(label, () => { activeTab = id; renderMarketPage(root); }, nav);
    b.className = 'pg-chip'; b.setAttribute('aria-pressed', String(activeTab === id));
  }
  top.append(nav);
  shell.append(top);

  const reload = async () => { await loadHub(); renderMarketPage(root); };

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
        const card = make('article', undefined, 'mk-card');
        const pic = make('div', undefined, 'mk-card-pic');
        if (p.images[0]) { const im = make('img'); im.src = p.images[0]; im.alt = p.title; im.loading = 'lazy'; pic.append(im); }
        else pic.append(make('span', p.title.slice(0, 1).toUpperCase(), 'mk-card-init'));
        if (p.storeName) pic.append(make('span', p.storeName, 'mk-badge'));
        const body = make('div', undefined, 'mk-card-body');
        body.append(make('small', [p.category, p.location].filter(Boolean).join(' · ')), make('strong', p.title), make('p', p.price, 'mk-price'), make('p', p.excerpt, 'mk-excerpt'));
        const acts = make('div', undefined, 'mk-card-acts');
        const likeB = button(p.liked ? '♥' : '♡', async () => { await api({ action: 'market_like_toggle', productId: p.id }); await reload(); }, acts);
        likeB.className = 'cx-mini-btn' + (p.liked ? ' is-on' : ''); likeB.setAttribute('aria-label', 'Curtir produto');
        const favB = button(p.interested ? '★' : '☆', async () => { await api({ action: 'market_interest_toggle', productId: p.id }); await reload(); }, acts);
        favB.className = 'cx-mini-btn' + (p.interested ? ' is-on' : ''); favB.setAttribute('aria-label', 'Salvar interesse');
        if (p.priceCents > 0 && p.stock > 0) {
          const addB = button('+ Carrinho', async () => {
            try { await change({ action: 'market_cart_set', productId: p.id, qty: 1, refCode: refCodeSession }); toast('Adicionado ao carrinho!'); await reload(); } catch (err) { showError(err.message); }
          }, acts);
          addB.className = 'opy-primary cx-chat-mini';
        }
        if (d.affiliate?.status === 'ativo' && p.commissionPct > 0) {
          const refB = button(`Indicar (${p.commissionPct}%)`, async () => {
            const url = `${location.origin}/mercado/?id=${encodeURIComponent(p.id)}&ref=${encodeURIComponent(d.affiliate.code)}`;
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
    box.append(make('h2', 'Carrinho de compras (multi-loja)'));
    if (!(d.cart || []).length) {
      box.append(make('p', 'Seu carrinho está vazio. Adicione produtos de uma ou mais lojas na Vitrine.', 'pf-empty'));
    } else {
      let total = 0;
      const ul = make('ul', undefined, 'mk-order-list');
      d.cart.forEach(item => {
        total += item.lineCents || 0;
        const li = make('li', undefined, 'mk-order-item');
        li.append(make('strong', `${item.product.title} · ${item.product.storeName || item.product.sellerName}`), make('span', `${item.qty}x ${item.product.price} = ${item.lineFormatted}`));
        const row = make('div', undefined, 'mk-card-acts');
        const minus = button('-', async () => { await change({ action: 'market_cart_set', productId: item.productId, qty: item.qty - 1 }); await reload(); }, row); minus.className = 'cx-mini-btn';
        const plus = button('+', async () => { try { await change({ action: 'market_cart_set', productId: item.productId, qty: item.qty + 1 }); await reload(); } catch (err) { showError(err.message); } }, row); plus.className = 'cx-mini-btn';
        li.append(row);
        ul.append(li);
      });
      box.append(ul, make('p', `Total estimado: ${money(total)}`, 'mk-price'));
      const paySel = make('select');
      paySel.append(new Option('Pagamento de teste — PIX (homologação)', 'teste_pix'), new Option('Pagamento de teste — Cartão (homologação)', 'teste_cartao'), new Option('Combinar pagamento direto com a loja', 'combinar_loja'));
      const notes = make('input'); notes.placeholder = 'Observações de entrega ou retirada local (opcional)';
      const fin = button('Finalizar pedido', async () => {
        fin.disabled = true;
        try {
          await change({ action: 'market_order_create', paymentMethod: paySel.value, notes: notes.value, refCode: refCodeSession });
          toast('Pedido registrado com sucesso!');
          activeTab = 'pedidos';
          await reload();
        } catch (err) { showError(err.message); fin.disabled = false; }
      }, box);
      fin.className = 'opy-primary';
      box.insertBefore(paySel, fin);
      box.insertBefore(notes, fin);
    }
    shell.append(box);
  }

  if (activeTab === 'pedidos') {
    const box = make('section', undefined, 'pf-card');
    box.append(make('h2', 'Histórico de compras e acompanhamento'));
    if (!(d.orders || []).length) box.append(make('p', 'Você ainda não realizou pedidos no Mercado.', 'pf-empty'));
    else {
      const ul = make('ul', undefined, 'mk-order-list');
      d.orders.forEach(o => {
        const li = make('li', undefined, 'mk-order-item');
        li.append(make('strong', `Pedido #${o.id.slice(0, 8)} · ${o.storeName} · ${o.totalFormatted}`), make('span', `${o.statusLabel} · ${fmtDate(o.createdAt)}`));
        if (o.trackingCode) li.append(make('small', 'Rastreio: ' + o.trackingCode));
        ul.append(li);
      });
      box.append(ul);
    }
    shell.append(box);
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
      shell.append(emptyState('Você ainda não administra nenhuma Página de Loja', 'Crie uma Página em OPY Páginas e ative o modo Loja para solicitar autorização comercial no Mercado.', [['Ir para Páginas', '/paginas/']]));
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
