(() => {
'use strict';
// Etnias Pagamentos 2.0 — Tela unificada de Pagamento Pix + QR Code + Envio de Comprovante Privado (§6)
// + renderizador de Histórico Financeiro do Usuário (§14).
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined && text !== null) e.textContent = text; if (cls) e.className = cls; return e; };
const fmtBRL = c => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format((Number(c) || 0) / 100);
const fmtDate = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(t)) : '—';

async function payFetch(url, body) {
  const res = await fetch(url, {
    method: body ? 'POST' : 'GET',
    credentials: 'same-origin',
    cache: 'no-store',
    ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {})
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || 'Não foi possível concluir a operação.');
  return json;
}

function statusBadge(st, label) {
  const cls = st === 'confirmed' || st === 'paid' ? 'is-ok'
    : (st === 'rejected' || st === 'cancelled' || st === 'expired' ? 'is-bad' : 'is-warn');
  return el('span', label || st, 'pay-badge ' + cls);
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result || ''));
    fr.onerror = () => reject(new Error('Não foi possível ler o arquivo selecionado.'));
    fr.readAsDataURL(file);
  });
}

async function openCheckout(paymentOrId, { onUpdated } = {}) {
  let payment = typeof paymentOrId === 'string'
    ? (await payFetch('/api/community?view=payment&id=' + encodeURIComponent(paymentOrId))).payment
    : paymentOrId;
  if (!payment) return;

  const dlg = el('dialog', undefined, 'opy-dialog pay-checkout-dlg');
  let activeMethodTab = payment.paymentMethod === 'international' && payment.international?.configured
    ? 'intl'
    : (payment.paymentMethod === 'transfer_manual' && payment.bankTransfer?.configured ? 'bank' : 'pix');
  const copyText = async (btn, text, origLabel) => {
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copiado ✓'; setTimeout(() => { btn.textContent = origLabel; }, 2000); }
    catch {
      const ta = el('textarea'); ta.value = text; document.body.append(ta); ta.select();
      try { document.execCommand('copy'); btn.textContent = 'Copiado ✓'; setTimeout(() => { btn.textContent = origLabel; }, 2000); } catch {}
      ta.remove();
    }
  };
  const paint = () => {
    dlg.replaceChildren();
    const head = el('header', undefined, 'pay-dlg-head');
    const titleWrap = el('div');
    titleWrap.append(el('h2', 'Etnias Pagamentos · Pix, Conta e Internacional'), el('small', `${payment.moduleLabel || payment.module} · Código ${payment.transactionCode}`, 'pay-muted'));
    const closeBtn = el('button', '✕', 'preview-secondary pay-dlg-close');
    closeBtn.type = 'button'; closeBtn.setAttribute('aria-label', 'Fechar'); closeBtn.onclick = () => dlg.close();
    head.append(titleWrap, closeBtn);
    dlg.append(head);

    const summary = el('div', undefined, 'pay-summary-box');
    summary.append(
      el('strong', payment.amountFormatted || fmtBRL(payment.amount), 'pay-amount'),
      statusBadge(payment.status, payment.statusLabel),
      el('p', payment.description || '', 'pay-desc')
    );
    if (payment.expiresAt && payment.status === 'pending') {
      summary.append(el('small', `Vencimento: ${fmtDate(payment.expiresAt)}`, 'pay-muted'));
    }
    if (payment.rejectionReason) {
      summary.append(el('p', `Motivo da recusa: ${payment.rejectionReason}`, 'pay-alert-bad'));
    }
    dlg.append(summary);

    const canPay = ['pending', 'proof_submitted', 'under_review', 'rejected'].includes(payment.status);
    if (canPay && (payment.pix || payment.bankTransfer || payment.international)) {
      const hasPix = payment.pix?.enabled !== false && payment.pix?.configured;
      const hasBank = payment.bankTransfer?.enabled !== false && payment.bankTransfer?.configured;
      const hasIntl = payment.international?.enabled !== false && payment.international?.configured;
      const availTabs = [...(hasPix ? ['pix'] : []), ...(hasBank ? ['bank'] : []), ...(hasIntl ? ['intl'] : [])];
      if (availTabs.length && !availTabs.includes(activeMethodTab)) activeMethodTab = availTabs[0];

      if (availTabs.length > 1) {
        const tabs = el('div', undefined, 'pay-method-tabs');
        if (hasPix) {
          const tPix = el('button', 'PIX (CNPJ · QR Code)', 'pg-chip');
          tPix.type = 'button'; tPix.setAttribute('aria-pressed', String(activeMethodTab === 'pix'));
          tPix.onclick = () => { activeMethodTab = 'pix'; paint(); };
          tabs.append(tPix);
        }
        if (hasBank) {
          const tBank = el('button', 'Conta Bancária (TED / Transferência)', 'pg-chip');
          tBank.type = 'button'; tBank.setAttribute('aria-pressed', String(activeMethodTab === 'bank'));
          tBank.onclick = () => { activeMethodTab = 'bank'; paint(); };
          tabs.append(tBank);
        }
        if (hasIntl) {
          const tIntl = el('button', 'Internacional · PayPal (USD / EUR)', 'pg-chip');
          tIntl.type = 'button'; tIntl.setAttribute('aria-pressed', String(activeMethodTab === 'intl'));
          tIntl.onclick = () => { activeMethodTab = 'intl'; paint(); };
          tabs.append(tIntl);
        }
        dlg.append(tabs);
      }

      if (activeMethodTab === 'pix') {
        const pixBox = el('section', undefined, 'pay-pix-box');
        if (payment.pix?.configured) {
          if (payment.pix.qrDataUrl) {
            const qr = el('img', undefined, 'pay-qr-img');
            qr.src = payment.pix.qrDataUrl;
            qr.alt = 'QR Code Pix Etnias Pagamentos';
            qr.width = 210; qr.height = 210;
            pixBox.append(qr);
          }
          const info = el('div', undefined, 'pay-pix-info');
          info.append(
            el('p', `Recebedor: ${payment.pix.receiverName} (${payment.pix.receiverCity})`)
          );
          const keyRow = el('div', undefined, 'pay-key-row');
          const keyLabel = (payment.pix.pixKeyType || 'cnpj').toUpperCase();
          keyRow.append(el('span', `Chave Pix (${keyLabel}): ${payment.pix.pixKeyDisplay || payment.pix.pixKey}`));
          const cpKey = el('button', 'Copiar chave', 'preview-secondary cx-mini-btn');
          cpKey.type = 'button';
          cpKey.onclick = () => copyText(cpKey, payment.pix.pixKey, 'Copiar chave');
          keyRow.append(cpKey);
          info.append(keyRow);
          if (payment.pix.payload) {
            const codeBox = el('textarea', undefined, 'pay-brcode');
            codeBox.readOnly = true; codeBox.rows = 3; codeBox.value = payment.pix.payload;
            const copyBtn = el('button', 'Copiar Pix Copia e Cola', 'opy-primary');
            copyBtn.type = 'button';
            copyBtn.onclick = () => copyText(copyBtn, payment.pix.payload, 'Copiar Pix Copia e Cola');
            info.append(codeBox, copyBtn);
          }
          if (payment.pix.instructions) info.append(el('small', payment.pix.instructions, 'pay-muted'));
          pixBox.append(info);
        } else {
          pixBox.append(el('p', 'A chave Pix da conta central ainda está sendo configurada na Maloca dos Caciques. Aguarde a ativação ou consulte a equipe.', 'pay-alert-warn'));
        }
        dlg.append(pixBox);
      } else if (hasBank) {
        const b = payment.bankTransfer;
        const bankBox = el('section', undefined, 'pay-bank-box');
        bankBox.append(el('h3', 'Dados Bancários para Transferência / TED / Depósito'));
        const grid = el('dl', undefined, 'pay-bank-grid');
        const addRow = (k, v) => { if (!v) return; grid.append(el('dt', k), el('dd', v)); };
        addRow('Banco', `${b.bankCode}${b.bankName ? ` — ${b.bankName}` : ''}`);
        addRow('Agência', b.agency);
        addRow('Conta', b.account);
        addRow('Tipo de conta', b.accountType);
        addRow('Favorecido', b.holderName);
        addRow('CNPJ', b.holderDocument);
        addRow('Valor exato', payment.amountFormatted || fmtBRL(payment.amount));
        addRow('Identificação', payment.transactionCode);
        const bankPlain = [
          `Banco: ${b.bankCode}${b.bankName ? ` - ${b.bankName}` : ''}`,
          `Agência: ${b.agency}`,
          `Conta: ${b.account}`,
          b.accountType ? `Tipo: ${b.accountType}` : '',
          `Favorecido: ${b.holderName}`,
          b.holderDocument ? `CNPJ: ${b.holderDocument}` : '',
          `Valor: ${payment.amountFormatted || fmtBRL(payment.amount)}`,
          `Código: ${payment.transactionCode}`
        ].filter(Boolean).join('\n');
        const cpBank = el('button', 'Copiar dados bancários', 'opy-primary');
        cpBank.type = 'button';
        cpBank.onclick = () => copyText(cpBank, bankPlain, 'Copiar dados bancários');
        bankBox.append(grid, cpBank);
        if (b.instructions) bankBox.append(el('small', b.instructions, 'pay-muted'));
        dlg.append(bankBox);
      } else if (activeMethodTab === 'intl' && hasIntl) {
        const it = payment.international;
        const intlBox = el('section', undefined, 'pay-bank-box');
        intlBox.append(
          el('h3', 'Doação Internacional · International Donation (PayPal)'),
          el('p', 'Escolha a moeda desejada para concluir no ambiente seguro do PayPal. Choose your currency to donate securely via PayPal:', 'pay-muted')
        );
        const btnRow = el('div', undefined, 'pay-intl-links');
        const addExtBtn = (label, href, cls = 'opy-primary') => {
          if (!href) return;
          const a = el('a', label, cls + ' pay-intl-btn');
          a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
          btnRow.append(a);
        };
        addExtBtn('PayPal · USD ($ Dólar)', it.paypalUsdUrl, 'opy-primary');
        addExtBtn('PayPal · EUR (€ Euro)', it.paypalEurUrl, 'opy-primary');
        addExtBtn('PayPal · BRL (R$ Real)', it.paypalBrlUrl, 'preview-secondary');
        addExtBtn('Cartão Internacional · Stripe', it.stripeUrl, 'preview-secondary');
        addExtBtn('Wise / Remessa Online', it.wiseUrl, 'preview-secondary');
        intlBox.append(btnRow);
        if (it.swiftBic && it.iban) {
          const dl = el('dl', undefined, 'pay-bank-grid');
          dl.append(el('dt', 'SWIFT / BIC'), el('dd', it.swiftBic), el('dt', 'IBAN'), el('dd', it.iban));
          if (it.bankName) dl.append(el('dt', 'Banco'), el('dd', it.bankName));
          intlBox.append(dl);
        }
        if (it.instructions) intlBox.append(el('small', it.instructions, 'pay-muted'));
        dlg.append(intlBox);
      }

      // Envio de comprovante privado (§5.2, §6)
      const rcptBox = el('section', undefined, 'pay-receipt-box');
      rcptBox.append(
        el('h3', 'Anexar comprovante (Pix, Transferência ou PayPal)'),
        el('p', 'O comprovante fica em armazenamento privado. A confirmação final ocorre após a conferência do crédito no extrato bancário da Etnias Tecnologia.', 'pay-muted')
      );
      const fileInp = el('input');
      fileInp.type = 'file';
      fileInp.accept = 'image/png,image/jpeg,image/webp,application/pdf';
      const statusMsg = el('p', '', 'pay-status-msg');
      const sendBtn = el('button', 'Enviar comprovante', 'opy-primary');
      sendBtn.type = 'button';
      sendBtn.onclick = async () => {
        const f = fileInp.files?.[0];
        if (!f) { statusMsg.textContent = 'Escolha uma imagem (PNG, JPG, WebP) ou PDF do comprovante.'; return; }
        if (f.size > 6 * 1024 * 1024) { statusMsg.textContent = 'Arquivo maior que 6 MB.'; return; }
        sendBtn.disabled = true; statusMsg.textContent = 'Enviando comprovante com segurança…';
        try {
          const dataUrl = await readAsDataUrl(f);
          const res = await payFetch('/api/community', {
            action: 'payment_submit_receipt',
            paymentId: payment.id,
            fileName: f.name,
            dataUrl
          });
          payment = res.payment;
          if (typeof onUpdated === 'function') onUpdated(res);
          paint();
        } catch (err) {
          statusMsg.textContent = err.message;
          sendBtn.disabled = false;
        }
      };
      const row = el('div', undefined, 'pay-receipt-row');
      row.append(fileInp, sendBtn);
      rcptBox.append(row, statusMsg);
      dlg.append(rcptBox);
    }

    if (payment.receipts?.length) {
      const list = el('div', undefined, 'pay-receipts-list');
      list.append(el('strong', `Comprovantes enviados (${payment.receipts.length})`));
      for (const r of payment.receipts) {
        const line = el('div', undefined, 'pay-receipt-item');
        const a = el('a', r.fileName || 'Ver comprovante', 'preview-text-link');
        a.href = r.downloadUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
        line.append(a, el('small', ` · ${fmtDate(r.submittedAt)} · ${r.reviewStatus}`, 'pay-muted'));
        list.append(line);
      }
      dlg.append(list);
    }

    const foot = el('footer', undefined, 'pay-dlg-foot');
    const refreshBtn = el('button', 'Atualizar status', 'preview-secondary');
    refreshBtn.type = 'button';
    refreshBtn.onclick = async () => {
      refreshBtn.disabled = true;
      try {
        const r = await payFetch('/api/community?view=payment&id=' + encodeURIComponent(payment.id));
        if (r.payment) payment = r.payment;
        paint();
      } catch {} finally { refreshBtn.disabled = false; }
    };
    foot.append(refreshBtn);
    if (['pending', 'rejected'].includes(payment.status)) {
      const cancelBtn = el('button', 'Cancelar cobrança', 'preview-secondary');
      cancelBtn.type = 'button';
      cancelBtn.onclick = async () => {
        if (!confirm('Deseja cancelar esta cobrança?')) return;
        try {
          const r = await payFetch('/api/community', { action: 'payment_cancel', paymentId: payment.id });
          if (r.payment) payment = r.payment;
          if (typeof onUpdated === 'function') onUpdated(r);
          paint();
        } catch (err) { alert(err.message); }
      };
      foot.append(cancelBtn);
    }
    const doneBtn = el('button', 'Fechar', 'opy-primary'); doneBtn.type = 'button'; doneBtn.onclick = () => dlg.close();
    foot.append(doneBtn);
    dlg.append(foot);
  };

  paint();
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
}

function renderUserHistory(container, hist, { onReload } = {}) {
  container.replaceChildren();
  if (!hist) { container.append(el('p', 'Carregando seu histórico financeiro…', 'pf-empty')); return; }

  const kpis = el('div', undefined, 'pay-user-kpis');
  const k = (lbl, val) => { const c = el('div', undefined, 'pay-user-kpi'); c.append(el('small', lbl), el('strong', val)); return c; };
  kpis.append(
    k('Total pago confirmado', fmtBRL(hist.totals?.paidCents || 0)),
    k('Aguardando confirmação', fmtBRL(hist.totals?.pendingCents || 0)),
    k('Disponível a receber', fmtBRL(hist.totals?.receivableAvailableCents || 0))
  );
  container.append(kpis);

  container.append(el('h3', `Meus pagamentos (${hist.payments?.length || 0})`));
  if (!hist.payments?.length) {
    container.append(el('p', 'Você ainda não realizou cobranças pelo Etnias Pagamentos.', 'pf-empty'));
  } else {
    const ul = el('ul', undefined, 'pay-history-list');
    for (const p of hist.payments) {
      const li = el('li', undefined, 'pay-history-item');
      const left = el('div');
      left.append(
        el('strong', `${p.moduleLabel} · ${p.amountFormatted}`),
        el('p', p.description || '', 'pay-desc'),
        el('small', `Código ${p.transactionCode} · ${fmtDate(p.createdAt)}`, 'pay-muted')
      );
      const right = el('div', undefined, 'pay-history-right');
      right.append(statusBadge(p.status, p.statusLabel));
      const openBtn = el('button', ['pending', 'proof_submitted', 'under_review', 'rejected'].includes(p.status) ? 'Pagar / Comprovante' : 'Ver detalhes', 'preview-secondary');
      openBtn.type = 'button';
      openBtn.onclick = () => openCheckout(p.id, { onUpdated: onReload });
      right.append(openBtn);
      li.append(left, right);
      ul.append(li);
    }
    container.append(ul);
  }

  if (hist.receivedPayments?.length || hist.payouts?.length) {
    container.append(el('h3', `Valores recebidos e repasses (${hist.payouts?.length || 0})`));
    if (hist.payouts?.length) {
      const ul = el('ul', undefined, 'pay-history-list');
      for (const po of hist.payouts) {
        const li = el('li', undefined, 'pay-history-item');
        const left = el('div');
        left.append(
          el('strong', `Repasse ${po.payoutCode} · ${po.amountFormatted}`),
          el('small', `${po.moduleLabel} · solicitado em ${fmtDate(po.requestedAt)}${po.paidAt ? ` · pago em ${fmtDate(po.paidAt)}` : ''}`, 'pay-muted')
        );
        li.append(left, statusBadge(po.status, po.statusLabel));
        ul.append(li);
      }
      container.append(ul);
    }
  }
}

async function renderReceivingMethodsCard(container, opts = {}) {
  if (!container) return;
  try {
    const data = await payFetch('/api/community?view=payment_methods');
    const pix = data?.pix || {};
    const bank = data?.bankTransfer || {};
    const intl = data?.international || {};
    if (!pix.configured && !bank.configured && !intl.configured) return;

    const copyBtn = (label, text, cls = 'preview-secondary cx-mini-btn') => {
      const b = el('button', label, cls);
      b.type = 'button';
      b.onclick = async () => {
        try { await navigator.clipboard.writeText(text); b.textContent = 'Copiado ✓'; setTimeout(() => { b.textContent = label; }, 2000); }
        catch {
          const ta = el('textarea'); ta.value = text; document.body.append(ta); ta.select();
          try { document.execCommand('copy'); b.textContent = 'Copiado ✓'; setTimeout(() => { b.textContent = label; }, 2000); } catch {}
          ta.remove();
        }
      };
      return b;
    };

    const sec = el('section', undefined, 'pf-card pay-doar-card');
    sec.append(
      el('h2', opts.title || 'Formas oficiais de recebimento · Doações e Coleta'),
      el('p', 'Você pode contribuir pelo Brasil via PIX (CNPJ) ou Conta Bancária, ou do exterior via PayPal Internacional (USD / EUR).', 'pay-muted')
    );

    const grid = el('div', undefined, 'pay-doar-grid');
    if (pix.enabled !== false && pix.configured) {
      const pCard = el('article', undefined, 'pay-doar-box');
      pCard.append(el('h3', 'PIX (Chave CNPJ)'));
      if (pix.qrDataUrl) {
        const qr = el('img', undefined, 'pay-qr-img');
        qr.src = pix.qrDataUrl; qr.alt = 'QR Code Pix CNPJ Etnias'; qr.width = 180; qr.height = 180;
        pCard.append(qr);
      }
      pCard.append(
        el('p', `Chave Pix (${(pix.pixKeyType || 'cnpj').toUpperCase()}): ${pix.pixKeyDisplay || pix.pixKey}`),
        el('p', `Favorecido: ${pix.receiverName}${pix.receiverCity ? ` · ${pix.receiverCity}` : ''}`)
      );
      const acts = el('div', undefined, 'pay-doar-acts');
      acts.append(copyBtn('Copiar chave CNPJ', pix.pixKey, 'opy-primary'));
      if (pix.payload) acts.append(copyBtn('Copiar Pix Copia e Cola', pix.payload, 'preview-secondary'));
      pCard.append(acts);
      grid.append(pCard);
    }

    if (bank.enabled !== false && bank.configured) {
      const bCard = el('article', undefined, 'pay-doar-box');
      bCard.append(el('h3', 'Conta Bancária (Transferência / TED)'));
      const dl = el('dl', undefined, 'pay-bank-grid');
      const row = (k, v) => { if (!v) return; dl.append(el('dt', k), el('dd', v)); };
      row('Banco', `${bank.bankCode}${bank.bankName ? ` — ${bank.bankName}` : ''}`);
      row('Agência', bank.agency);
      row('Conta', bank.account);
      row('Tipo', bank.accountType);
      row('Favorecido', bank.holderName);
      row('CNPJ', bank.holderDocument);
      const bankPlain = [
        `Banco: ${bank.bankCode}${bank.bankName ? ` - ${bank.bankName}` : ''}`,
        `Agência: ${bank.agency}`,
        `Conta: ${bank.account}`,
        bank.accountType ? `Tipo: ${bank.accountType}` : '',
        `Favorecido: ${bank.holderName}`,
        bank.holderDocument ? `CNPJ: ${bank.holderDocument}` : ''
      ].filter(Boolean).join('\n');
      const acts = el('div', undefined, 'pay-doar-acts');
      acts.append(copyBtn('Copiar dados bancários', bankPlain, 'opy-primary'));
      bCard.append(dl, acts);
      grid.append(bCard);
    }

    if (intl.enabled !== false && intl.configured) {
      const iCard = el('article', undefined, 'pay-doar-box');
      iCard.append(
        el('h3', 'Doação Internacional · International (PayPal)'),
        el('p', 'Apoie o Etnias de qualquer país com cartão internacional ou saldo PayPal em Dólar (USD), Euro (EUR) ou Real (BRL).')
      );
      const links = el('div', undefined, 'pay-intl-links');
      const addLink = (label, href, cls = 'opy-primary') => {
        if (!href) return;
        const a = el('a', label, cls + ' pay-intl-btn');
        a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer';
        links.append(a);
      };
      addLink('Doar em USD ($ · PayPal)', intl.paypalUsdUrl, 'opy-primary');
      addLink('Doar em EUR (€ · PayPal)', intl.paypalEurUrl, 'opy-primary');
      addLink('Doar em BRL (R$ · PayPal)', intl.paypalBrlUrl, 'preview-secondary');
      addLink('Cartão Internacional (Stripe)', intl.stripeUrl, 'preview-secondary');
      addLink('Wise / Remessa Online', intl.wiseUrl, 'preview-secondary');
      iCard.append(links);
      if (intl.swiftBic && intl.iban) {
        const dl = el('dl', undefined, 'pay-bank-grid');
        dl.append(el('dt', 'SWIFT/BIC'), el('dd', intl.swiftBic), el('dt', 'IBAN'), el('dd', intl.iban));
        if (intl.bankName) dl.append(el('dt', 'Banco'), el('dd', intl.bankName));
        iCard.append(dl);
      }
      grid.append(iCard);
    }
    sec.append(grid);

    if (opts.allowQuickDonate) {
      const qForm = el('form', undefined, 'pay-quick-donate');
      qForm.append(el('h3', 'Gerar doação com código e comprovante oficial'));
      const qRow = el('div', undefined, 'pay-quick-donate-row');
      const amtInp = el('input');
      amtInp.type = 'number'; amtInp.min = '5'; amtInp.step = '1'; amtInp.value = '50'; amtInp.required = true;
      amtInp.placeholder = 'Valor (R$)';
      const methSel = el('select');
      if (pix.enabled !== false && pix.configured) methSel.append(new Option('PIX (CNPJ · QR Code)', 'pix'));
      if (bank.enabled !== false && bank.configured) methSel.append(new Option('Conta Bancária (Transferência / TED)', 'transfer_manual'));
      if (intl.enabled !== false && intl.configured) methSel.append(new Option('Internacional — PayPal (USD / EUR / BRL)', 'international'));
      const goBtn = el('button', 'Gerar cobrança e enviar comprovante', 'opy-primary');
      goBtn.type = 'submit';
      const msg = el('p', '', 'pay-status-msg');
      qRow.append(amtInp, methSel, goBtn);
      qForm.append(qRow, msg);
      qForm.onsubmit = async e => {
        e.preventDefault();
        const val = Number(amtInp.value);
        if (!Number.isFinite(val) || val < 5) { msg.textContent = 'Informe um valor a partir de R$ 5,00.'; return; }
        goBtn.disabled = true; msg.textContent = 'Gerando código de doação…';
        try {
          const res = await payFetch('/api/community', {
            action: 'payment_create',
            module: 'coleta',
            referenceId: 'doacao-etnias-' + Date.now(),
            amountCents: Math.round(val * 100),
            paymentMethod: methSel.value || 'pix',
            description: 'Doação Institucional · Doe para o Etnias'
          });
          msg.textContent = '';
          if (res?.payment) openCheckout(res.payment);
        } catch (err) {
          msg.textContent = err.message;
        } finally {
          goBtn.disabled = false;
        }
      };
      sec.append(qForm);
    }

    container.replaceChildren(sec);
  } catch {}
}

// Auto-monta os dados oficiais de PIX CNPJ e Conta Bancária na página /doar/
document.addEventListener('DOMContentLoaded', () => {
  const doarRoot = document.querySelector('[data-opy-module="doar"]');
  if (doarRoot) {
    const slot = el('div', undefined, 'pay-doar-mount');
    const hdr = doarRoot.querySelector('.opy-module-header');
    if (hdr && hdr.nextSibling) doarRoot.insertBefore(slot, hdr.nextSibling);
    else doarRoot.prepend(slot);
    renderReceivingMethodsCard(slot, { title: 'Doe agora · PIX (CNPJ), Conta Bancária ou PayPal Internacional', allowQuickDonate: true });
  }
});

window.OpyPayments = { openCheckout, renderUserHistory, renderReceivingMethodsCard };
})();
