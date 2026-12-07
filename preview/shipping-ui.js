(() => {
'use strict';
// Etnias Entregas 2.0 — Componentes de UI compartilhados:
// 1) Calculadora de frete em tempo real por CEP no produto (§5)
// 2) Cadastro de endereços de origem do vendedor (Minha Loja → Configurações → Entregas, §4.2)
// 3) Acompanhamento de entrega e histórico de rastreamento dentro do Etnias (§10, §11)
// 4) Botões operacionais do vendedor (preparar, comprar/gerar etiqueta, imprimir, rastrear, cancelar, §8, §9)
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = text; if (cls) e.className = cls; return e; };
const fmtDate = ts => ts ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(ts)) : '—';
const BR_UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

async function shipApi(body) {
  const res = await fetch('/api/community', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Não foi possível concluir a operação logística.');
  return json;
}

function notify(msg, isErr = false) {
  if (window.OpyShared?.toast && !isErr) return window.OpyShared.toast(msg);
  if (window.OpyShared?.showError && isErr) return window.OpyShared.showError(msg);
  const t = el('p', msg, 'adm-toast' + (isErr ? ' is-bad' : ''));
  t.setAttribute('role', isErr ? 'alert' : 'status');
  document.body.append(t);
  setTimeout(() => t.remove(), 4200);
}

function statusTone(st) {
  if (st === 'entregue') return 'is-ok';
  if (st === 'cancelado' || st === 'problema_no_envio' || st === 'devolucao') return 'is-bad';
  return 'is-warn';
}

function formatCepInput(v) {
  const d = String(v || '').replace(/\D/g, '').slice(0, 8);
  return d.length > 5 ? `${d.slice(0, 5)}-${d.slice(5)}` : d;
}

// --- 1. Modal de Rastreamento dentro do Etnias (§10, §11) ---
function openTrackingModal(shipment, { onSynced } = {}) {
  if (!shipment) return;
  let cur = shipment;
  const dlg = el('dialog', undefined, 'opy-dialog ship-track-dlg');

  const paint = () => {
    dlg.replaceChildren();
    const head = el('header', undefined, 'pay-dlg-head');
    const titleBox = el('div');
    titleBox.append(
      el('h2', 'Acompanhar entrega · Etnias Entregas'),
      el('small', `Pedido #${String(cur.orderId || '').slice(0, 8)} · ${cur.companyName || 'Transportadora'} ${cur.serviceName || ''}`, 'pay-muted')
    );
    const closeBtn = el('button', '✕', 'preview-secondary pay-dlg-close');
    closeBtn.type = 'button'; closeBtn.setAttribute('aria-label', 'Fechar'); closeBtn.onclick = () => dlg.close();
    head.append(titleBox, closeBtn);
    dlg.append(head);

    const meta = el('div', undefined, 'ship-track-summary');
    meta.append(
      el('span', cur.statusLabel || cur.status, 'pay-badge ' + statusTone(cur.status)),
      el('p', `Transportadora: ${cur.companyName || '—'} · ${cur.serviceName || '—'} · Frete: ${cur.freightFormatted || '—'}`),
      el('p', `Código de rastreamento: ${cur.trackingCode || 'Aguardando geração / postagem'}`),
      cur.origin ? el('p', `Origem: ${cur.origin.city}/${cur.origin.state} (CEP ${cur.origin.postalCode})`) : '',
      cur.destination?.city ? el('p', `Destino: ${cur.destination.city}/${cur.destination.uf} (CEP ${cur.destination.cep})`) : '',
      cur.estimatedDeliveryDays ? el('p', `Previsão informada pela transportadora: ${cur.estimatedDeliveryDays} dia(s) útil(eis) após postagem`) : ''
    );
    dlg.append(meta);

    if (cur.providerShipmentId && !['cancelado', 'entregue'].includes(cur.status)) {
      const syncBtn = el('button', 'Atualizar rastreamento agora', 'preview-secondary');
      syncBtn.type = 'button';
      syncBtn.onclick = async () => {
        syncBtn.disabled = true; syncBtn.textContent = 'Consultando transportadora…';
        try {
          await shipApi({ action: 'shipping_track_sync', shippingOrderId: cur.id });
          notify('Rastreamento consultado.');
          if (onSynced) await onSynced();
          dlg.close();
        } catch (err) {
          notify(err.message, true);
          syncBtn.disabled = false; syncBtn.textContent = 'Atualizar rastreamento agora';
        }
      };
      dlg.append(syncBtn);
    }

    const timelineTitle = el('h3', 'Histórico de movimentações', 'ship-subhead');
    dlg.append(timelineTitle);
    const events = Array.isArray(cur.trackingEvents) ? cur.trackingEvents : [];
    if (!events.length) {
      dlg.append(el('p', 'Ainda não há movimentações registradas pela transportadora. Assim que o objeto for postado, cada etapa aparecerá aqui automaticamente.', 'pay-muted'));
    } else {
      const ul = el('ol', undefined, 'ship-timeline');
      for (const ev of events) {
        const li = el('li', undefined, 'ship-timeline-item');
        li.append(
          el('strong', ev.description || ev.code),
          el('small', `${fmtDate(ev.date)}${ev.location ? ` · ${ev.location}` : ''}`, 'pay-muted')
        );
        ul.append(li);
      }
      dlg.append(ul);
    }
  };

  paint();
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

// --- 2. Calculadora de Frete no Produto (§5) ---
function renderProductFreightCalc(container, { product, getQty = () => 1, initialCep = '' } = {}) {
  if (!container || !product) return;
  container.replaceChildren();
  const box = el('section', undefined, 'ship-calc-box');
  box.append(el('h4', 'Calcular frete e prazo (Etnias Entregas · Melhor Envio)'));

  if (product.shipping && product.shipping.isPhysical === false) {
    box.append(el('p', 'Produto digital / serviço sem necessidade de envio físico.', 'pay-muted'));
    container.append(box);
    return;
  }
  if (!product.shipping || !product.shipping.ready) {
    box.append(el('p', 'A loja ainda não cadastrou peso e dimensões da embalagem para cotação automática de frete deste produto.', 'pay-muted'));
    container.append(box);
    return;
  }

  const row = el('div', undefined, 'ship-calc-row');
  const cepIn = el('input');
  cepIn.type = 'text';
  cepIn.inputMode = 'numeric';
  cepIn.maxLength = 9;
  cepIn.placeholder = 'Digite seu CEP (ex.: 66010-000)';
  cepIn.value = formatCepInput(initialCep);
  cepIn.oninput = () => { cepIn.value = formatCepInput(cepIn.value); };

  const calcBtn = el('button', 'Calcular frete', 'preview-secondary');
  calcBtn.type = 'button';
  row.append(cepIn, calcBtn);
  box.append(row);

  const out = el('div', undefined, 'ship-calc-results');
  box.append(out);

  calcBtn.onclick = async () => {
    const digits = cepIn.value.replace(/\D/g, '');
    if (digits.length !== 8) return notify('Informe um CEP válido com 8 dígitos.', true);
    calcBtn.disabled = true; calcBtn.textContent = 'Calculando…';
    out.replaceChildren(el('p', 'Consultando transportadoras em tempo real…', 'pay-muted'));
    try {
      const [cepRes, quoteRes] = await Promise.all([
        shipApi({ action: 'shipping_cep_lookup', cep: digits }).catch(() => null),
        shipApi({ action: 'shipping_quote_product', productId: product.id, cep: digits, qty: Math.max(1, Number(getQty() || 1)) })
      ]);
      out.replaceChildren();
      if (cepRes?.address?.city) {
        out.append(el('p', `Destino: ${cepRes.address.street ? `${cepRes.address.street}, ` : ''}${cepRes.address.city}/${cepRes.address.state}`, 'pay-muted'));
      }
      if (quoteRes.origin) {
        out.append(el('p', `Origem da loja: ${quoteRes.origin.city}/${quoteRes.origin.state}`, 'pay-muted'));
      }
      const opts = quoteRes.options || [];
      if (!opts.length) {
        out.append(el('p', 'Nenhuma transportadora disponível para este CEP.', 'pay-muted'));
      } else {
        const list = el('ul', undefined, 'ship-options-list');
        for (const o of opts) {
          const li = el('li', undefined, 'ship-option-row');
          const left = el('div');
          left.append(el('strong', `${o.companyName} · ${o.serviceName}`), el('small', `Prazo estimado: ${o.deliveryLabel}`, 'pay-muted'));
          li.append(left, el('strong', o.priceFormatted, 'ship-price'));
          list.append(li);
        }
        out.append(list);
      }
    } catch (err) {
      out.replaceChildren(el('p', err.message, 'pay-alert-bad'));
    } finally {
      calcBtn.disabled = false; calcBtn.textContent = 'Calcular frete';
    }
  };

  container.append(box);
}

// --- 3. Cadastro de Endereços de Origem (Minha Loja → Configurações → Entregas, §4.2) ---
function renderSellerAddressesSection(container, { pageId = '', addresses = [], onReload } = {}) {
  if (!container) return;
  container.replaceChildren();
  const sec = el('section', undefined, 'ship-addr-section');
  sec.append(
    el('h4', 'Configurações → Entregas · Endereços de origem da loja'),
    el('p', 'Cadastre um ou mais endereços de postagem. CPF/CNPJ e dados fiscais ficam criptografados com acesso restrito.', 'pay-muted')
  );

  const listWrap = el('div', undefined, 'ship-addr-list');
  const myAddrs = (addresses || []).filter(a => !pageId || a.pageId === pageId || !a.pageId);
  if (!myAddrs.length) {
    listWrap.append(el('p', 'Nenhum endereço de origem cadastrado ainda. Cadastre o primeiro abaixo para habilitar o cálculo de frete nos produtos.', 'pay-muted'));
  } else {
    for (const a of myAddrs) {
      const card = el('article', undefined, 'ship-addr-card' + (a.active ? '' : ' is-inactive'));
      const top = el('div', undefined, 'ship-addr-top');
      top.append(
        el('strong', `${a.addressName}${a.isDefault ? ' (Padrão)' : ''}`),
        el('span', a.active ? 'Ativo' : 'Inativo', 'pay-badge ' + (a.active ? 'is-ok' : 'is-bad'))
      );
      card.append(
        top,
        el('p', `${a.senderName} · Doc: ${a.documentMasked || '—'} · Tel: ${a.phone}`),
        el('p', `${a.street}, ${a.number}${a.complement ? ` (${a.complement})` : ''} · ${a.neighborhood ? `${a.neighborhood} · ` : ''}${a.city}/${a.state} · CEP ${a.postalCode}`, 'pay-muted')
      );
      const row = el('div', undefined, 'ship-btn-row');
      if (!a.isDefault && a.active) {
        const defBtn = el('button', 'Definir como padrão', 'preview-secondary');
        defBtn.type = 'button';
        defBtn.onclick = async () => {
          try { await shipApi({ action: 'shipping_address_toggle', id: a.id, setDefault: true }); notify('Endereço padrão atualizado.'); if (onReload) await onReload(); }
          catch (err) { notify(err.message, true); }
        };
        row.append(defBtn);
      }
      const togBtn = el('button', a.active ? 'Desativar' : 'Reativar', 'preview-secondary');
      togBtn.type = 'button';
      togBtn.onclick = async () => {
        try { await shipApi({ action: 'shipping_address_toggle', id: a.id, active: !a.active }); notify('Endereço atualizado.'); if (onReload) await onReload(); }
        catch (err) { notify(err.message, true); }
      };
      row.append(togBtn);
      card.append(row);
      listWrap.append(card);
    }
  }
  sec.append(listWrap);

  const det = el('details', undefined, 'ship-addr-details');
  if (!myAddrs.length) det.open = true;
  det.append(el('summary', '+ Adicionar novo endereço de origem'));

  const form = el('form', undefined, 'ship-addr-form');
  const mk = (lbl, inp) => { const l = el('label', lbl); l.append(inp); return l; };
  const nameIn = el('input'); nameIn.required = true; nameIn.placeholder = 'Ex.: Atelier Belém / Depósito SP';
  const senderIn = el('input'); senderIn.required = true; senderIn.placeholder = 'Nome completo ou Razão Social';
  const docIn = el('input'); docIn.required = true; docIn.placeholder = 'CPF (11 dígitos) ou CNPJ (14 dígitos)';
  const ieIn = el('input'); ieIn.placeholder = 'Inscrição Estadual (opcional)';
  const phoneIn = el('input'); phoneIn.required = true; phoneIn.placeholder = '(DDD) 90000-0000';
  const emailIn = el('input'); emailIn.type = 'email'; emailIn.placeholder = 'contato@loja.com';

  const cepWrap = el('div', undefined, 'ship-cep-row');
  const cepIn = el('input'); cepIn.required = true; cepIn.maxLength = 9; cepIn.placeholder = '00000-000';
  cepIn.oninput = () => { cepIn.value = formatCepInput(cepIn.value); };
  const cepBtn = el('button', 'Buscar CEP', 'preview-secondary'); cepBtn.type = 'button';
  cepWrap.append(cepIn, cepBtn);

  const streetIn = el('input'); streetIn.required = true; streetIn.placeholder = 'Rua / Avenida';
  const numIn = el('input'); numIn.required = true; numIn.placeholder = 'Número';
  const compIn = el('input'); compIn.placeholder = 'Complemento (opcional)';
  const neighIn = el('input'); neighIn.placeholder = 'Bairro';
  const cityIn = el('input'); cityIn.required = true; cityIn.placeholder = 'Cidade';
  const ufSel = el('select'); ufSel.required = true;
  ufSel.append(el('option', 'UF')); ufSel.firstChild.value = '';
  for (const u of BR_UFS) { const o = el('option', u); o.value = u; ufSel.append(o); }
  const defCb = el('input'); defCb.type = 'checkbox'; defCb.checked = myAddrs.length === 0;
  const defLbl = el('label', undefined, 'ship-check-inline'); defLbl.append(defCb, el('span', 'Usar como endereço de origem padrão desta loja'));

  cepBtn.onclick = async () => {
    const d = cepIn.value.replace(/\D/g, '');
    if (d.length !== 8) return notify('Informe 8 dígitos no CEP.', true);
    cepBtn.disabled = true; cepBtn.textContent = 'Buscando…';
    try {
      const r = await shipApi({ action: 'shipping_cep_lookup', cep: d });
      const ad = r.address || {};
      if (ad.street) streetIn.value = ad.street;
      if (ad.neighborhood) neighIn.value = ad.neighborhood;
      if (ad.city) cityIn.value = ad.city;
      if (ad.state) ufSel.value = ad.state;
      notify(ad.city ? `CEP localizado: ${ad.city}/${ad.state}` : 'Preencha o endereço manualmente.');
    } catch (err) { notify(err.message, true); }
    finally { cepBtn.disabled = false; cepBtn.textContent = 'Buscar CEP'; }
  };

  const grid = el('div', undefined, 'ship-form-grid');
  grid.append(
    mk('Nome do endereço*', nameIn),
    mk('Nome do remetente*', senderIn),
    mk('CPF ou CNPJ*', docIn),
    mk('Inscrição Estadual / Fiscal (opcional)', ieIn),
    mk('Telefone de contato*', phoneIn),
    mk('E-mail de contato', emailIn),
    mk('CEP de origem*', cepWrap),
    mk('Rua / Logradouro*', streetIn),
    mk('Número*', numIn),
    mk('Complemento', compIn),
    mk('Bairro', neighIn),
    mk('Cidade*', cityIn),
    mk('Estado (UF)*', ufSel)
  );
  const saveBtn = el('button', 'Salvar endereço de origem', 'opy-primary');
  saveBtn.type = 'submit';
  form.append(grid, defLbl, saveBtn);

  form.onsubmit = async e => {
    e.preventDefault();
    saveBtn.disabled = true;
    try {
      await shipApi({
        action: 'shipping_address_save',
        pageId,
        addressName: nameIn.value.trim(),
        senderName: senderIn.value.trim(),
        document: docIn.value.trim(),
        stateRegistration: ieIn.value.trim(),
        phone: phoneIn.value.trim(),
        email: emailIn.value.trim(),
        postalCode: cepIn.value.trim(),
        street: streetIn.value.trim(),
        number: numIn.value.trim(),
        complement: compIn.value.trim(),
        neighborhood: neighIn.value.trim(),
        city: cityIn.value.trim(),
        state: ufSel.value,
        isDefault: defCb.checked
      });
      notify('Endereço de origem salvo com segurança!');
      if (onReload) await onReload();
    } catch (err) {
      notify(err.message, true);
    } finally {
      saveBtn.disabled = false;
    }
  };

  det.append(form);
  sec.append(det);
  container.append(sec);
}

// --- 3B. Painel do Vendedor: Minha Loja → Entregas → Melhor Envio (§4 Multilojista Completo) ---
function renderSellerMelhorEnvioSection(container, { pageId = '', storeName = '', integration = null, preferences = null, shipments = [], onReload } = {}) {
  if (!container) return;
  container.replaceChildren();
  const me = integration || { connected: false, status: 'disconnected', environment: 'sandbox', appConfigured: true, availableCarriers: [] };
  const prefs = preferences || { extraHandlingDays: 0, disabledServiceIds: [], useInsurance: true, useReceipt: false, useOwnHand: false, nonCommercial: true };

  const sec = el('section', undefined, 'ship-addr-section ship-me-panel');
  const head = el('div', undefined, 'ship-addr-top');
  head.append(el('h4', 'Minha Loja → Entregas → Melhor Envio'));
  const badgeText = me.connected
    ? `Conectado (${me.environment === 'production' ? 'Produção' : 'Sandbox'})`
    : me.status === 'token_expired'
      ? 'Token expirado'
      : me.status === 'error'
        ? 'Erro na autorização'
        : 'Desconectado';
  const badgeCls = me.connected ? 'is-ok' : (me.status === 'disconnected' ? 'is-warn' : 'is-bad');
  head.append(el('span', badgeText, 'pay-badge ' + badgeCls));
  sec.append(head);

  sec.append(el('p',
    me.connected
      ? 'Esta loja opera com sua própria conta Melhor Envio para cotações, compra e pagamento de etiquetas (com seu próprio saldo), postagem e rastreamento.'
      : 'Conecte sua própria conta Melhor Envio para habilitar cálculo de frete em tempo real e emissão de etiquetas desta loja. Cada lojista administra sua conta, saldo e postagens.',
    'pay-muted'
  ));

  const meta = el('ul', undefined, 'adm-list ship-me-meta');
  meta.append(
    el('li', `Status da conexão: ${badgeText}`),
    el('li', `Ambiente da plataforma: ${me.environment === 'production' ? 'Produção (melhorenvio.com.br)' : 'Sandbox (sandbox.melhorenvio.com.br)'}`)
  );
  if (me.providerUserName || me.providerUserEmail) {
    meta.append(el('li', `Conta Melhor Envio vinculada: ${[me.providerUserName, me.providerUserEmail].filter(Boolean).join(' · ')}`));
  }
  if (me.connectedAt) meta.append(el('li', `Conectada em: ${fmtDate(me.connectedAt)}`));
  if (me.expiresAt) meta.append(el('li', `Validade do token (renovação automática): ${fmtDate(me.expiresAt)}`));
  if (me.lastSyncAt) meta.append(el('li', `Última sincronização: ${fmtDate(me.lastSyncAt)}`));
  if (me.lastError) meta.append(el('li', `Último aviso: ${me.lastError}`, 'pay-alert-bad'));
  sec.append(meta);

  const balanceBox = el('div', undefined, 'ship-me-balance');
  sec.append(balanceBox);

  const btnRow = el('div', undefined, 'ship-btn-row');
  const connectBtn = el('button', me.connected ? 'Reconectar conta Melhor Envio' : 'Conectar conta Melhor Envio', me.connected ? 'preview-secondary' : 'opy-primary');
  connectBtn.type = 'button';
  connectBtn.onclick = async () => {
    connectBtn.disabled = true;
    try {
      const r = await shipApi({ action: 'shipping_seller_oauth_start', pageId });
      if (r.authorizeUrl) {
        window.location.href = r.authorizeUrl;
      } else {
        throw new Error('URL de autorização do Melhor Envio não foi gerada.');
      }
    } catch (err) {
      notify(err.message, true);
      connectBtn.disabled = false;
    }
  };
  btnRow.append(connectBtn);

  if (me.connected || me.hasRefreshToken) {
    const syncBtn = el('button', 'Atualizar saldo e transportadoras', 'preview-secondary');
    syncBtn.type = 'button';
    syncBtn.onclick = async () => {
      syncBtn.disabled = true; syncBtn.textContent = 'Consultando…';
      try {
        const r = await shipApi({ action: 'shipping_seller_sync_info', pageId });
        if (r.balance && r.balance.balance !== undefined) {
          balanceBox.replaceChildren(el('p', `Saldo na sua carteira Melhor Envio: R$ ${Number(r.balance.balance || 0).toFixed(2).replace('.', ',')}`, 'pay-badge is-ok'));
        }
        notify('Dados da sua conta Melhor Envio atualizados.');
        if (onReload) await onReload();
      } catch (err) {
        notify(err.message, true);
        syncBtn.disabled = false; syncBtn.textContent = 'Atualizar saldo e transportadoras';
      }
    };
    btnRow.append(syncBtn);

    if (me.hasRefreshToken) {
      const refBtn = el('button', 'Renovar token', 'preview-secondary');
      refBtn.type = 'button';
      refBtn.onclick = async () => {
        refBtn.disabled = true;
        try {
          await shipApi({ action: 'shipping_seller_token_refresh', pageId });
          notify('Token da sua conta Melhor Envio renovado.');
          if (onReload) await onReload();
        } catch (err) {
          notify(err.message, true);
          refBtn.disabled = false;
        }
      };
      btnRow.append(refBtn);
    }

    const discBtn = el('button', 'Desconectar conta', 'preview-secondary');
    discBtn.type = 'button';
    discBtn.onclick = async () => {
      if (!window.confirm(`Desconectar a conta Melhor Envio da loja ${storeName || ''}? As cotações e emissão de novas etiquetas ficarão pausadas até reconectar, mas pedidos e etiquetas já emitidas permanecem preservados.`)) return;
      discBtn.disabled = true;
      try {
        await shipApi({ action: 'shipping_seller_disconnect', pageId });
        notify('Conta Melhor Envio desconectada desta loja.');
        if (onReload) await onReload();
      } catch (err) {
        notify(err.message, true);
        discBtn.disabled = false;
      }
    };
    btnRow.append(discBtn);
  }
  sec.append(btnRow);

  // Transportadoras disponíveis na conta da loja (§4)
  const carriers = Array.isArray(me.availableCarriers) ? me.availableCarriers : [];
  if (me.connected) {
    const cDet = el('details', undefined, 'ship-addr-details');
    cDet.append(el('summary', `Transportadoras disponíveis (${carriers.length})`));
    if (!carriers.length) {
      cDet.append(el('p', 'Clique em "Atualizar saldo e transportadoras" para listar as transportadoras habilitadas na sua conta Melhor Envio.', 'pay-muted'));
    } else {
      const ul = el('ul', undefined, 'ship-options-list');
      for (const c of carriers) {
        const li = el('li', undefined, 'ship-option-row');
        const svcs = (c.services || []).map(s => s.name).filter(Boolean).join(', ');
        const left = el('div');
        left.append(el('strong', c.name || 'Transportadora'), el('small', svcs || 'Serviços disponíveis na cotação', 'pay-muted'));
        li.append(left);
        ul.append(li);
      }
      cDet.append(ul);
    }
    sec.append(cDet);
  }

  // Preferências de envio da loja (§4)
  if (pageId) {
    const prefDet = el('details', undefined, 'ship-addr-details');
    prefDet.append(el('summary', `Preferências de envio desta loja${prefs.extraHandlingDays > 0 ? ` (+${prefs.extraHandlingDays}d preparo)` : ''}`));
    const pForm = el('form', undefined, 'ship-addr-form');
    const daysIn = el('input');
    daysIn.type = 'number'; daysIn.min = '0'; daysIn.max = '30';
    daysIn.value = String(prefs.extraHandlingDays || 0);
    const daysLbl = el('label', 'Prazo adicional de preparação/embalagem (dias úteis)');
    daysLbl.append(daysIn);

    const mkChk = (label, checked) => {
      const cb = el('input'); cb.type = 'checkbox'; cb.checked = !!checked;
      const l = el('label', undefined, 'ship-check-inline');
      l.append(cb, el('span', label));
      return [l, cb];
    };
    const [insWrap, insCb] = mkChk('Usar seguro / valor declarado nas cotações e etiquetas', prefs.useInsurance !== false);
    const [recWrap, recCb] = mkChk('Solicitar Aviso de Recebimento (AR)', !!prefs.useReceipt);
    const [handWrap, handCb] = mkChk('Solicitar Mão Própria (entrega somente ao destinatário)', !!prefs.useOwnHand);
    const [nonComWrap, nonComCb] = mkChk('Emitir com Declaração de Conteúdo (envio não comercial)', prefs.nonCommercial !== false);

    pForm.append(daysLbl, insWrap, recWrap, handWrap, nonComWrap);

    // Seleção opcional de serviços ativos/desabilitados pela loja
    const disabledSet = new Set((prefs.disabledServiceIds || []).map(String));
    const svcChecks = [];
    const allServices = carriers.flatMap(c => (c.services || []).map(s => ({ id: String(s.id), label: `${c.name} · ${s.name}` })));
    if (allServices.length) {
      const svcBox = el('div', undefined, 'ship-pref-svcs');
      svcBox.append(el('strong', 'Serviços habilitados na cotação desta loja:'));
      for (const sv of allServices) {
        const [sl, scb] = mkChk(sv.label, !disabledSet.has(sv.id));
        svcChecks.push({ id: sv.id, cb: scb });
        svcBox.append(sl);
      }
      pForm.append(svcBox);
    }

    const savePrefBtn = el('button', 'Salvar preferências de envio', 'opy-primary');
    savePrefBtn.type = 'submit';
    pForm.append(savePrefBtn);
    pForm.onsubmit = async e => {
      e.preventDefault();
      savePrefBtn.disabled = true;
      try {
        const nextDisabled = svcChecks.length
          ? svcChecks.filter(x => !x.cb.checked).map(x => x.id)
          : (prefs.disabledServiceIds || []);
        await shipApi({
          action: 'shipping_store_preferences_save',
          pageId,
          extraHandlingDays: Math.max(0, Math.min(30, Number(daysIn.value) || 0)),
          disabledServiceIds: nextDisabled,
          useInsurance: insCb.checked,
          useReceipt: recCb.checked,
          useOwnHand: handCb.checked,
          nonCommercial: nonComCb.checked
        });
        notify('Preferências de envio desta loja salvas!');
        if (onReload) await onReload();
      } catch (err) {
        notify(err.message, true);
      } finally {
        savePrefBtn.disabled = false;
      }
    };
    prefDet.append(pForm);
    sec.append(prefDet);
  }

  // Filas operacionais separadas (§4): Pedidos aguardando postagem, Pedidos enviados e Histórico de etiquetas
  const storeShipments = Array.isArray(shipments) ? shipments : [];
  const awaitingPost = storeShipments.filter(s => ['aguardando_preparacao', 'aguardando_etiqueta', 'etiqueta_gerada', 'aguardando_postagem'].includes(s.status));
  const sentShipments = storeShipments.filter(s => ['postado', 'em_transito', 'saiu_para_entrega', 'tentativa_de_entrega', 'entregue', 'problema_no_envio', 'devolucao'].includes(s.status));
  const withLabels = storeShipments.filter(s => !!s.label || !!s.providerShipmentId);

  const addQueueBlock = (title, items, emptyText, openDefault = false) => {
    const det = el('details', undefined, 'ship-addr-details');
    if (openDefault && items.length) det.open = true;
    det.append(el('summary', `${title} (${items.length})`));
    if (!items.length) {
      det.append(el('p', emptyText, 'pay-muted'));
    } else {
      const listWrap = el('div', undefined, 'ship-deliv-list');
      for (const sh of items.slice(0, 25)) {
        listWrap.append(renderShipmentCard(sh, { isSeller: true, onReload }));
      }
      det.append(listWrap);
    }
    sec.append(det);
  };

  addQueueBlock('Pedidos aguardando postagem', awaitingPost, 'Nenhum pedido aguardando preparação, etiqueta ou postagem nesta loja.', true);
  addQueueBlock('Pedidos enviados e rastreamento', sentShipments, 'Nenhum pedido postado ou em trânsito nesta loja ainda.');
  addQueueBlock('Histórico de etiquetas desta loja', withLabels, 'Nenhuma etiqueta emitida para esta loja ainda.');

  container.append(sec);
}

// --- 4. Painel do Comprador: Meus Pedidos → Minhas Entregas (§10) ---
function renderBuyerDeliveries(container, deliveries = [], { onReload } = {}) {
  if (!container) return;
  container.replaceChildren();
  const list = Array.isArray(deliveries) ? deliveries : [];
  if (!list.length) {
    container.append(el('p', 'Você ainda não possui entregas registradas no Etnias Entregas.', 'pay-muted'));
    return;
  }
  const wrap = el('div', undefined, 'ship-deliv-list');
  for (const d of list) {
    const card = el('article', undefined, 'ship-deliv-card');
    const top = el('div', undefined, 'ship-addr-top');
    top.append(
      el('strong', `Pedido #${String(d.orderId || '').slice(0, 8)}${d.storeName ? ` · ${d.storeName}` : ''}`),
      el('span', d.statusLabel || d.status, 'pay-badge ' + statusTone(d.status))
    );
    const productsSummary = (d.items || []).map(i => `${i.qty}x ${i.title}`).join(', ');
    card.append(
      top,
      productsSummary ? el('p', productsSummary) : '',
      el('p', `${d.companyName || 'Transportadora'} (${d.serviceName || ''}) · Frete ${d.freightFormatted || '—'} · Compra em ${fmtDate(d.orderCreatedAt || d.createdAt)}`, 'pay-muted'),
      el('p', `Rastreamento: ${d.trackingCode || 'Aguardando postagem'}${d.estimatedDeliveryDays ? ` · Previsão: ${d.estimatedDeliveryDays} dia(s) útil(eis)` : ''}`, 'pay-muted')
    );
    const row = el('div', undefined, 'ship-btn-row');
    const trackBtn = el('button', 'Acompanhar entrega', 'opy-primary');
    trackBtn.type = 'button';
    trackBtn.onclick = () => openTrackingModal(d, { onSynced: onReload });
    row.append(trackBtn);
    card.append(row);
    wrap.append(card);
  }
  container.append(wrap);
}

// --- 5. Bloco de envio e botões operacionais (Vendedor e Comprador) (§8, §9, §10) ---
function renderShipmentCard(shipment, { isSeller = false, onReload } = {}) {
  const card = el('div', undefined, 'ship-inline-card');
  const top = el('div', undefined, 'ship-addr-top');
  top.append(
    el('strong', `🚚 ${shipment.companyName || 'Etnias Entregas'} · ${shipment.serviceName || ''} (${shipment.freightFormatted || '—'})`),
    el('span', shipment.statusLabel || shipment.status, 'pay-badge ' + statusTone(shipment.status))
  );
  card.append(top);
  if (shipment.origin) {
    card.append(el('small', `Origem: ${shipment.origin.addressName} (${shipment.origin.city}/${shipment.origin.state})`, 'pay-muted'));
  }
  if (shipment.trackingCode) {
    card.append(el('p', `Código de rastreamento: ${shipment.trackingCode}`, 'ship-track-code'));
  }
  if (shipment.lastError) {
    card.append(el('p', `Aviso logístico: ${shipment.lastError}`, 'pay-alert-bad'));
  }

  const row = el('div', undefined, 'ship-btn-row');
  const trackBtn = el('button', 'Acompanhar entrega', 'preview-secondary');
  trackBtn.type = 'button';
  trackBtn.onclick = () => openTrackingModal(shipment, { onSynced: onReload });
  row.append(trackBtn);

  if (isSeller) {
    if (shipment.status === 'aguardando_preparacao') {
      const prepBtn = el('button', 'Iniciar preparação', 'preview-secondary');
      prepBtn.type = 'button';
      prepBtn.onclick = async () => {
        prepBtn.disabled = true;
        try { await shipApi({ action: 'shipping_order_prepare', shippingOrderId: shipment.id }); notify('Pedido marcado em preparação!'); if (onReload) await onReload(); }
        catch (err) { notify(err.message, true); prepBtn.disabled = false; }
      };
      row.append(prepBtn);
    }
    if (['aguardando_preparacao', 'aguardando_etiqueta'].includes(shipment.status)) {
      const buyBtn = el('button', 'Gerar etiqueta Melhor Envio', 'opy-primary');
      buyBtn.type = 'button';
      buyBtn.onclick = async () => {
        buyBtn.disabled = true; buyBtn.textContent = 'Gerando etiqueta…';
        try {
          await shipApi({ action: 'shipping_label_buy', shippingOrderId: shipment.id });
          notify('Etiqueta gerada e pronta para impressão!');
          if (onReload) await onReload();
        } catch (err) {
          notify(err.message, true);
          buyBtn.disabled = false; buyBtn.textContent = 'Gerar etiqueta Melhor Envio';
        }
      };
      row.append(buyBtn);
    }
    if (shipment.label?.labelUrl && ['etiqueta_gerada', 'aguardando_postagem'].includes(shipment.status)) {
      const printBtn = el('button', 'Imprimir etiqueta', 'opy-primary');
      printBtn.type = 'button';
      printBtn.onclick = async () => {
        try {
          const r = await shipApi({ action: 'shipping_label_print', shippingOrderId: shipment.id });
          window.open(r.labelUrl || shipment.label.labelUrl, '_blank', 'noopener');
          notify('Etiqueta aberta para impressão.');
          if (onReload) await onReload();
        } catch (err) { notify(err.message, true); }
      };
      row.append(printBtn);
    }
    if (!['postado', 'em_transito', 'saiu_para_entrega', 'entregue', 'cancelado'].includes(shipment.status)) {
      const cancelBtn = el('button', 'Cancelar envio', 'preview-secondary');
      cancelBtn.type = 'button';
      cancelBtn.onclick = async () => {
        const reason = window.prompt('Motivo do cancelamento do envio:', 'Cancelado pela loja');
        if (!reason) return;
        try { await shipApi({ action: 'shipping_order_cancel', shippingOrderId: shipment.id, reason }); notify('Envio cancelado.'); if (onReload) await onReload(); }
        catch (err) { notify(err.message, true); }
      };
      row.append(cancelBtn);
    }
  }

  card.append(row);
  return card;
}

window.OpyShipping = {
  shipApi,
  formatCepInput,
  openTrackingModal,
  renderProductFreightCalc,
  renderSellerAddressesSection,
  renderSellerMelhorEnvioSection,
  renderBuyerDeliveries,
  renderShipmentCard
};
})();
