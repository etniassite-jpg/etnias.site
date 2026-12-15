// Módulo Coleta 2.0 — Arrecadação Solidária, Mobilização Comunitária e Apoio Humanitário (etnias.site)
(() => {
  const esc = v => String(v || '').replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const el = (tag, text, cls) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  };
  const money = v => {
    try { return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(v || 0)); }
    catch { return 'R$ ' + Number(v || 0).toFixed(2); }
  };
  const fmtDate = ms => ms ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(ms)) : '—';
  const apiGet = params => {
    const u = new URL('/api/community', location.origin);
    for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== '') u.searchParams.set(k, v);
    return fetch(u.toString(), { credentials: 'same-origin' }).then(async r => {
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || 'Erro ao carregar.');
      return d;
    });
  };
  const apiPost = body => fetch('/api/community', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  }).then(async r => {
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Não foi possível concluir.');
    return d;
  });
  const readFileAsDataUrl = file => new Promise((resolve, reject) => {
    const rd = new FileReader();
    rd.onload = () => resolve(String(rd.result || ''));
    rd.onerror = () => reject(new Error('Falha ao ler arquivo.'));
    rd.readAsDataURL(file);
  });
  const toast = msg => {
    let t = document.getElementById('col-toast');
    if (!t) { t = el('div', '', 'col-toast'); t.id = 'col-toast'; document.body.append(t); }
    t.textContent = msg;
    t.classList.add('is-on');
    clearTimeout(t._tm);
    t._tm = setTimeout(() => t.classList.remove('is-on'), 4200);
  };

  function campaignCard(c) {
    const a = el('a', '', 'col-card' + (c.emergencial ? ' is-emergencial' : ''));
    a.href = '/coletas/?c=' + encodeURIComponent(c.id);
    const media = el('div', '', 'col-card-media');
    if (c.cover) {
      const img = el('img');
      img.src = c.cover;
      img.alt = '';
      img.loading = 'lazy';
      media.append(img);
    } else {
      media.classList.add('is-empty');
      media.append(el('span', (c.title || 'C').slice(0, 1).toUpperCase(), 'col-card-initial'));
    }
    const badges = el('div', '', 'col-card-badges');
    if (c.emergencial) badges.append(el('span', 'Emergencial', 'col-badge is-urgent'));
    if (c.featured) badges.append(el('span', 'Destaque', 'col-badge is-feat'));
    if (badges.children.length) media.append(badges);

    const body = el('div', '', 'col-card-body');
    body.append(el('small', c.categoryName || c.category, 'col-card-cat'));
    body.append(el('strong', c.title, 'col-card-title'));
    body.append(el('p', c.objective, 'col-card-obj'));

    const prog = el('div', '', 'col-prog');
    const bar = el('div', '', 'col-prog-bar');
    const fill = el('span');
    fill.style.width = Math.min(100, c.pct || 0) + '%';
    bar.append(fill);
    const stats = el('div', '', 'col-prog-stats');
    stats.append(
      el('strong', `${money(c.grossRaised)} (${c.pct}%)`),
      el('span', `Meta ${money(c.goalAmount)}`)
    );
    prog.append(bar, stats);
    body.append(prog);

    const foot = el('div', '', 'col-card-foot');
    foot.append(
      el('span', c.daysLeft !== null ? `${c.daysLeft} dias restantes` : 'Prazo aberto'),
      el('span', `${c.contributionsCount || 0} apoio(s)`)
    );
    body.append(foot);
    a.append(media, body);
    return a;
  }

  function openCreateModal(opts = {}) {
    const dlg = document.createElement('dialog');
    dlg.className = 'col-modal';
    dlg.innerHTML = `
      <form class="col-form" method="dialog">
        <header class="col-modal-head">
          <h2>Criar campanha no Coleta</h2>
          <button type="button" class="col-close" aria-label="Fechar">✕</button>
        </header>
        <p class="col-notice">Toda campanha passa pela análise da <strong>Maloca dos Caciques</strong> antes de ser publicada (§4.1).</p>
        <div class="col-grid-2">
          <label>Título da campanha *<input name="title" required maxlength="120" placeholder="Ex.: Apoio alimentar para aldeia…"></label>
          <label>Categoria *<select name="category" required>
            <option value="saude">Saúde e tratamentos</option>
            <option value="alimentacao">Alimentação</option>
            <option value="moradia">Moradia</option>
            <option value="educacao">Educação</option>
            <option value="apoio_comunitario">Apoio às comunidades</option>
            <option value="emergencial">Emergências e desastres</option>
            <option value="ambiental">Proteção territorial e ambiental</option>
            <option value="projetos_sociais">Projetos sociais</option>
            <option value="cultura">Cultura e iniciativas comunitárias</option>
            <option value="ajuda_humanitaria">Ajuda humanitária</option>
            <option value="outras">Outras finalidades autorizadas</option>
          </select></label>
        </div>
        <label>Objetivo resumido *<input name="objective" required maxlength="200" placeholder="O que esta arrecadação vai viabilizar?"></label>
        <label>Descrição completa *<textarea name="description" required rows="4" maxlength="4000" placeholder="Conte a história, a necessidade e o impacto esperado…"></textarea></label>
        <div class="col-grid-3">
          <label>Meta financeira (R$) *<input name="goalAmount" type="number" min="50" max="5000000" step="1" required placeholder="5000"></label>
          <label>Prazo da campanha *<input name="deadline" type="date" required></label>
          <label>Ao atingir 100% da meta<select name="onGoalReached">
            <option value="continue">Continuar arrecadando até o prazo</option>
            <option value="close_early">Encerrar automaticamente ao atingir</option>
          </select></label>
        </div>
        <div class="col-grid-2">
          <label>Quem está criando<select name="creatorType">
            <option value="pessoa">Pessoa cadastrada</option>
            <option value="comunidade">Comunidade</option>
            <option value="organizacao">Organização</option>
            <option value="associacao">Associação / movimento</option>
            <option value="pagina_opy">Página do OPY</option>
            <option value="iniciativa">Iniciativa humanitária</option>
          </select></label>
          <label>Identificação do responsável *<input name="responsibleName" required maxlength="100" placeholder="Nome completo ou entidade"></label>
        </div>
        <div class="col-grid-2">
          <label>Documento do responsável (CPF/CNPJ)<input name="responsibleDoc" maxlength="30" placeholder="Opcional na prévia"></label>
          <label>Identificação do beneficiário *<input name="beneficiaryName" required maxlength="120" placeholder="Pessoa, comunidade ou organização"></label>
        </div>
        <div class="col-grid-2">
          <label>Privacidade do beneficiário<select name="beneficiaryPrivacy">
            <option value="public">Exibir nome na página da campanha</option>
            <option value="restricted">Proteger nome publicamente (LGPD)</option>
          </select></label>
          <label>Imagem de apresentação (até 3 MB)<input name="cover" type="file" accept="image/png,image/jpeg,image/webp"></label>
        </div>
        <label>Destinação dos recursos *<textarea name="fundsDestination" required rows="2" maxlength="1000" placeholder="Detalhe como os valores serão aplicados…"></textarea></label>
        <label>Vídeo de apresentação (URL opcional)<input name="videoUrl" type="url" maxlength="240" placeholder="https://…"></label>
        <label>Documentos comprobatórios (opcional, PDF/imagem até 5 MB)<input name="docs" type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp"></label>
        <label class="col-check"><input type="checkbox" name="emergencial"> <span>Classificar como campanha emergencial (sujeita à aprovação da Maloca)</span></label>
        <label class="col-check"><input type="checkbox" name="acceptedTerms" required> <span>Declaro a veracidade das informações, comprometo-me com a prestação de contas obrigatória e aceito as regras do Coleta.</span></label>
        <p class="col-err" hidden></p>
        <footer class="col-modal-foot">
          <button type="button" class="preview-secondary col-cancel">Cancelar</button>
          <button type="submit" class="opy-primary">Enviar para aprovação</button>
        </footer>
      </form>
    `;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    if (opts.creatorType) form.creatorType.value = opts.creatorType;
    const minDate = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
    form.deadline.min = minDate;
    form.deadline.value = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);

    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('.col-close').onclick = close;
    dlg.querySelector('.col-cancel').onclick = close;
    dlg.showModal();

    form.onsubmit = async e => {
      e.preventDefault();
      const errEl = form.querySelector('.col-err');
      const btn = form.querySelector('button[type="submit"]');
      errEl.hidden = true;
      btn.disabled = true;
      try {
        const fd = new FormData(form);
        const payload = {
          action: 'coleta_create',
          title: fd.get('title'),
          category: fd.get('category'),
          objective: fd.get('objective'),
          description: fd.get('description'),
          goalAmount: Number(fd.get('goalAmount')),
          deadline: fd.get('deadline'),
          onGoalReached: fd.get('onGoalReached'),
          creatorType: fd.get('creatorType'),
          pageId: opts.pageId || '',
          responsibleName: fd.get('responsibleName'),
          responsibleDoc: fd.get('responsibleDoc'),
          beneficiaryName: fd.get('beneficiaryName'),
          beneficiaryPrivacy: fd.get('beneficiaryPrivacy'),
          fundsDestination: fd.get('fundsDestination'),
          videoUrl: fd.get('videoUrl'),
          emergencial: !!form.emergencial.checked,
          acceptedTerms: !!form.acceptedTerms.checked
        };
        const coverFile = form.cover.files[0];
        if (coverFile) payload.coverDataUrl = await readFileAsDataUrl(coverFile);
        const docFiles = Array.from(form.docs.files || []).slice(0, 4);
        if (docFiles.length) {
          payload.documents = [];
          for (const f of docFiles) {
            payload.documents.push({ name: f.name, docType: 'comprovante_inicial', dataUrl: await readFileAsDataUrl(f) });
          }
        }
        const res = await apiPost(payload);
        close();
        toast('Campanha enviada para análise da Maloca dos Caciques!');
        if (opts.onSaved) opts.onSaved(res);
        else location.href = '/coletas/?c=' + encodeURIComponent(res.campaignId);
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
      }
    };
  }

  function openContributeModal(c, payInfo, onDone) {
    const dlg = document.createElement('dialog');
    dlg.className = 'col-modal';
    dlg.innerHTML = `
      <form class="col-form" method="dialog">
        <header class="col-modal-head">
          <h2>Contribuir: ${esc(c.title)}</h2>
          <button type="button" class="col-close" aria-label="Fechar">✕</button>
        </header>
        <p class="col-notice">Recebimento centralizado pelo Coleta (${esc(payInfo.environment === 'production' ? 'Produção' : 'Ambiente de Homologação/Sandbox')}). Valores sugeridos:</p>
        <div class="col-presets">
          <button type="button" class="preview-secondary" data-amt="25">R$ 25</button>
          <button type="button" class="preview-secondary" data-amt="50">R$ 50</button>
          <button type="button" class="preview-secondary" data-amt="100">R$ 100</button>
          <button type="button" class="preview-secondary" data-amt="250">R$ 250</button>
        </div>
        <div class="col-grid-2">
          <label>Valor da contribuição (R$) *<input name="amount" type="number" min="${payInfo.minAmount || 5}" max="${payInfo.maxAmount || 50000}" step="1" value="50" required></label>
          <label>Forma de pagamento *<select name="method" required>
            ${payInfo.pixEnabled ? '<option value="pix">PIX (CNPJ · QR Code / Copia e Cola)</option>' : ''}
            <option value="transfer_manual">Transferência bancária / TED (Conta bancária)</option>
            <option value="international">Internacional — PayPal (USD / EUR / BRL)</option>
            ${payInfo.creditCardEnabled ? '<option value="cartao">Cartão de crédito</option>' : ''}
          </select></label>
        </div>
        <label class="col-inst-wrap" hidden>Parcelamento<select name="installments">
          ${Array.from({ length: payInfo.maxInstallments || 6 }, (_, i) => `<option value="${i + 1}">${i + 1}x sem juros</option>`).join('')}
        </select></label>
        <label>Mensagem de apoio (opcional)<input name="message" maxlength="280" placeholder="Deixe uma palavra de incentivo…"></label>
        <label class="col-check"><input type="checkbox" name="anonymous"> <span>Contribuir de forma anônima (oculta meu nome na página pública)</span></label>
        <p class="col-err" hidden></p>
        <div class="col-pix-result" hidden></div>
        <footer class="col-modal-foot">
          <button type="button" class="preview-secondary col-cancel">Fechar</button>
          <button type="submit" class="opy-primary">Confirmar contribuição</button>
        </footer>
      </form>
    `;
    document.body.append(dlg);
    const form = dlg.querySelector('form');
    const instWrap = form.querySelector('.col-inst-wrap');
    form.querySelectorAll('[data-amt]').forEach(b => { b.onclick = () => { form.amount.value = b.dataset.amt; }; });
    form.method.onchange = () => { instWrap.hidden = form.method.value !== 'cartao'; };
    const close = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('.col-close').onclick = close;
    dlg.querySelector('.col-cancel').onclick = close;
    dlg.showModal();

    form.onsubmit = async e => {
      e.preventDefault();
      const errEl = form.querySelector('.col-err');
      const pixBox = form.querySelector('.col-pix-result');
      const btn = form.querySelector('button[type="submit"]');
      errEl.hidden = true;
      btn.disabled = true;
      try {
        const res = await apiPost({
          action: 'coleta_contribute',
          campaignId: c.id,
          amount: Number(form.amount.value),
          method: form.method.value,
          installments: Number(form.installments.value || 1),
          message: form.message.value,
          anonymous: !!form.anonymous.checked,
          idempotencyKey: 'col-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8)
        });
        if (res.payment && window.OpyPayments?.openCheckout) {
          close();
          window.OpyPayments.openCheckout(res.payment, { onUpdated: () => { if (onDone) onDone(); } });
        } else {
          pixBox.hidden = false;
          pixBox.innerHTML = `<p><strong>Cobrança Pix gerada (${esc(res.txId)})</strong> — status: Aguardando conferência bancária na Maloca dos Caciques.</p><code>${esc(res.pixCode)}</code>`;
        }
      } catch (err) {
        errEl.textContent = err.message;
        errEl.hidden = false;
      } finally {
        btn.disabled = false;
      }
    };
  }

  function renderDetail(root, id) {
    root.replaceChildren(el('p', 'Carregando campanha…', 'pf-loading'));
    apiGet({ view: 'coleta', id }).then(d => {
      const c = d.campaign;
      const box = el('div', '', 'col-detail');
      const back = el('a', '← Voltar para Coletas', 'area-back');
      back.href = '/coletas/';
      box.append(back);

      if (c.status !== 'aprovada') {
        const stBanner = el('div', `Status administrativo: ${c.statusLabel}${c.correctionNote ? ' — Correção solicitada: ' + c.correctionNote : ''}${c.decisionReason ? ' — ' + c.decisionReason : ''}`, 'col-banner-warn');
        box.append(stBanner);
      }

      if (c.cover) {
        const img = el('img', '', 'col-detail-cover');
        img.src = c.cover;
        img.alt = '';
        box.append(img);
      }

      const head = el('header', '', 'col-detail-head');
      const tags = el('div', '', 'col-tags');
      tags.append(el('span', c.categoryName, 'col-tag'));
      if (c.emergencial) tags.append(el('span', 'Emergencial', 'col-tag is-urgent'));
      tags.append(el('span', c.statusLabel, 'col-tag'));
      head.append(tags, el('h1', c.title), el('p', c.objective, 'col-detail-obj'));

      const meta = el('div', '', 'col-meta-grid');
      meta.append(
        el('div', `Responsável: ${c.responsibleName}`),
        el('div', `Beneficiário: ${c.beneficiaryName}`),
        el('div', `Prazo: ${fmtDate(c.deadline)} (${c.daysLeft ?? 0} dias)`),
        el('div', c.onGoalReached === 'close_early' ? 'Regra: encerra ao atingir 100%' : 'Regra: continua até o prazo final')
      );
      head.append(meta);

      const progBox = el('section', '', 'col-prog-box');
      const bar = el('div', '', 'col-prog-bar is-lg');
      const fill = el('span');
      fill.style.width = Math.min(100, c.pct || 0) + '%';
      bar.append(fill);
      const nums = el('div', '', 'col-prog-nums');
      nums.append(
        el('div', `${money(c.grossRaised)} arrecadados (${c.pct}%)`),
        el('div', `Meta: ${money(c.goalAmount)} · ${c.contributionsCount} apoio(s)`)
      );
      progBox.append(bar, nums);

      const acts = el('div', '', 'col-detail-actions');
      if (c.status === 'aprovada') {
        const cb = el('button', 'Contribuir agora (PIX / Conta / Internacional)', 'opy-primary');
        cb.type = 'button';
        cb.onclick = () => openContributeModal(c, d.paymentInfo, () => renderDetail(root, id));
        acts.append(cb);
      }
      const shareBtn = el('button', 'Compartilhar campanha', 'preview-secondary');
      shareBtn.type = 'button';
      shareBtn.onclick = () => { navigator.clipboard?.writeText(location.href).catch(() => {}); toast('Link da campanha copiado!'); };
      const repBtn = el('button', 'Denunciar', 'preview-secondary');
      repBtn.type = 'button';
      repBtn.onclick = async () => {
        const reason = prompt('Informe o motivo da denúncia ou suspeita de irregularidade:');
        if (!reason) return;
        await apiPost({ action: 'coleta_report', campaignId: c.id, reason });
        toast('Denúncia enviada para análise da Maloca dos Caciques.');
      };
      acts.append(shareBtn, repBtn);
      progBox.append(acts);
      head.append(progBox);
      box.append(head);

      const descSec = el('section', '', 'col-section');
      descSec.append(el('h2', 'Sobre a campanha'), el('p', c.description, 'col-pre'), el('h3', 'Destinação dos recursos'), el('p', c.fundsDestination, 'col-pre'));
      if (c.additionalInfo) descSec.append(el('h3', 'Informações adicionais'), el('p', c.additionalInfo, 'col-pre'));
      box.append(descSec);

      const updSec = el('section', '', 'col-section');
      updSec.append(el('h2', `Atualizações (${(c.updates || []).length})`));
      if (d.own) {
        const uf = el('form', '', 'col-inline-form');
        uf.innerHTML = `<input name="text" maxlength="2000" required placeholder="Publique uma atualização para quem apoia…"><button class="opy-primary" type="submit">Publicar</button>`;
        uf.onsubmit = async e => {
          e.preventDefault();
          await apiPost({ action: 'coleta_update_post', campaignId: c.id, text: uf.text.value });
          toast('Atualização publicada.');
          renderDetail(root, id);
        };
        updSec.append(uf);
      }
      if (!c.updates?.length) updSec.append(el('p', 'Nenhuma atualização publicada ainda.', 'pf-empty'));
      else for (const u of c.updates) updSec.append(el('div', `${fmtDate(u.at)} — ${u.text}`, 'col-update-item'));
      box.append(updSec);

      const accSec = el('section', '', 'col-section');
      accSec.append(el('h2', 'Prestação de contas obrigatória'));
      if (c.accountability) {
        const a = c.accountability;
        accSec.append(
          el('p', `Situação: ${a.statusLabel}`),
          el('p', `Arrecadado: ${money(a.amountRaised)} · Repassado: ${money(a.amountReceived)} · Utilizado: ${money(a.amountUsed)} · Saldo: ${money(a.remainingBalance)}`),
          el('p', `Finalidade aplicada: ${a.usagePurpose}`),
          el('p', `Despesas realizadas: ${a.expensesSummary}`)
        );
      } else {
        accSec.append(el('p', 'Prestação de contas ainda não apresentada pelo responsável.', 'pf-empty'));
      }
      box.append(accSec);

      if (d.own) {
        const ownSec = el('section', '', 'col-section col-owner-panel');
        ownSec.append(el('h2', 'Painel do Responsável — Controle Financeiro'));
        const lg = c.ledger || {};
        ownSec.append(el('div', `Bruto: ${money(lg.grossRaised)} · Taxas: ${money(lg.totalFees)} · Líquido: ${money(lg.netAvailable)} · Repassado: ${money(lg.transferredAmount)} · Saldo disponível: ${money(lg.availableBalance)}`, 'col-ledger-bar'));

        const payForm = el('form', '', 'col-inline-form');
        payForm.innerHTML = `<input name="amount" type="number" min="1" step="0.01" required placeholder="Valor do repasse (R$)"><input name="destinationInfo" required maxlength="200" placeholder="Dados do beneficiário (PIX/Conta)"><button class="opy-primary" type="submit">Solicitar repasse</button>`;
        payForm.onsubmit = async e => {
          e.preventDefault();
          try {
            await apiPost({ action: 'coleta_request_payout', campaignId: c.id, amount: Number(payForm.amount.value), destinationInfo: payForm.destinationInfo.value });
            toast('Solicitação de repasse enviada para a Maloca!');
            renderDetail(root, id);
          } catch (err) { toast(err.message); }
        };

        const accForm = el('form', '', 'col-form-box');
        accForm.innerHTML = `
          <h3>Enviar prestação de contas</h3>
          <div class="col-grid-2">
            <label>Valor utilizado (R$) *<input name="amountUsed" type="number" min="0" step="0.01" required></label>
            <label>Comprovantes (notas fiscais, recibos, fotos)<input name="docs" type="file" multiple accept="application/pdf,image/png,image/jpeg,image/webp"></label>
          </div>
          <label>Finalidade da utilização *<textarea name="usagePurpose" rows="2" required></textarea></label>
          <label>Despesas realizadas *<textarea name="expensesSummary" rows="2" required></textarea></label>
          <button class="opy-primary" type="submit">Enviar prestação de contas</button>
        `;
        accForm.onsubmit = async e => {
          e.preventDefault();
          try {
            const docFiles = Array.from(accForm.docs.files || []).slice(0, 6);
            const docs = [];
            for (const f of docFiles) docs.push({ name: f.name, docType: 'prestacao_contas', dataUrl: await readFileAsDataUrl(f) });
            await apiPost({
              action: 'coleta_submit_accountability',
              campaignId: c.id,
              amountUsed: Number(accForm.amountUsed.value),
              usagePurpose: accForm.usagePurpose.value,
              expensesSummary: accForm.expensesSummary.value,
              documents: docs
            });
            toast('Prestação de contas enviada para análise!');
            renderDetail(root, id);
          } catch (err) { toast(err.message); }
        };
        ownSec.append(payForm, accForm);
        box.append(ownSec);
      }

      const supSec = el('section', '', 'col-section');
      supSec.append(el('h2', `Apoiadores recentes (${d.contributions.length})`));
      if (!d.contributions.length) supSec.append(el('p', 'Seja a primeira pessoa a apoiar esta campanha!', 'pf-empty'));
      else {
        const ul = el('ul', '', 'col-sup-list');
        for (const ct of d.contributions) {
          const li = el('li');
          li.append(el('strong', ct.donorName), el('span', ` — ${money(ct.amount)} (${ct.method.toUpperCase()})`), ct.message ? el('p', `“${ct.message}”`) : '');
          ul.append(li);
        }
        supSec.append(ul);
      }
      box.append(supSec);
      root.replaceChildren(box);
    }).catch(err => {
      root.replaceChildren(el('p', err.message, 'pf-empty'));
    });
  }

  function renderPortal(root) {
    root.replaceChildren(el('p', 'Carregando seu portal no Coleta…', 'pf-loading'));
    apiGet({ view: 'coleta_portal' }).then(d => {
      const box = el('div', '', 'col-portal');
      const back = el('a', '← Vitrine do Coleta', 'area-back'); back.href = '/coletas/';
      box.append(back, el('h1', 'Meu Painel no Coleta'));

      box.append(el('h2', `Minhas campanhas (${d.myCampaigns.length})`));
      if (!d.myCampaigns.length) box.append(el('p', 'Você ainda não criou campanhas.', 'pf-empty'));
      else {
        const grid = el('div', '', 'col-grid');
        for (const c of d.myCampaigns) grid.append(campaignCard(c));
        box.append(grid);
      }

      box.append(el('h2', `Minhas contribuições (${d.myContributions.length})`));
      if (!d.myContributions.length) box.append(el('p', 'Nenhuma contribuição realizada.', 'pf-empty'));
      else {
        const ul = el('ul', '', 'col-sup-list');
        for (const ct of d.myContributions) {
          const li = el('li');
          li.append(el('strong', `${ct.campaignTitle} — ${money(ct.amount)} (${ct.status})`), el('span', ` · ${ct.txId} · ${fmtDate(ct.createdAt)}`));
          if (ct.status === 'confirmado' && !ct.refunded) {
            const rb = el('button', 'Solicitar estorno', 'preview-secondary');
            rb.type = 'button';
            rb.onclick = async () => {
              const reason = prompt('Informe o motivo do estorno:');
              if (!reason) return;
              try {
                await apiPost({ action: 'coleta_request_refund', contributionId: ct.id, reason });
                toast('Solicitação de estorno enviada.');
              } catch (err) { toast(err.message); }
            };
            li.append(' ', rb);
          }
          ul.append(li);
        }
        box.append(ul);
      }
      root.replaceChildren(box);
    }).catch(err => root.replaceChildren(el('p', err.message, 'pf-empty')));
  }

  function renderColetaPage(root) {
    const params = new URLSearchParams(location.search);
    const cid = params.get('c');
    const tab = params.get('tab');
    if (cid) return renderDetail(root, cid);
    if (tab === 'portal') return renderPortal(root);

    root.replaceChildren(el('p', 'Carregando Coleta…', 'pf-loading'));
    const q = params.get('q') || '';
    const cat = params.get('categoria') || '';
    const filtro = params.get('filtro') || '';

    apiGet({ view: 'coletas', q, categoria: cat, filtro }).then(d => {
      const wrap = el('div', '', 'col-home');
      const hero = el('header', '', 'col-hero');
      const heroText = el('div');
      heroText.append(
        el('h1', 'Coleta Solidária OPY'),
        el('p', 'Arrecadação solidária, mobilização comunitária e apoio humanitário com prestação de contas obrigatória e acompanhamento da Maloca dos Caciques.')
      );
      const heroActs = el('div', '', 'col-hero-acts');
      const newBtn = el('button', '+ Criar campanha', 'opy-primary');
      newBtn.type = 'button';
      newBtn.onclick = () => openCreateModal();
      const portalA = el('a', 'Meu painel', 'preview-secondary');
      portalA.href = '/coletas/?tab=portal';
      const legacyA = el('a', 'Acervo 1.0', 'preview-secondary');
      legacyA.href = '/coletas/?legacy=1';
      heroActs.append(newBtn, portalA, legacyA);
      hero.append(heroText, heroActs);
      wrap.append(hero);

      const searchForm = el('form', '', 'area-search');
      searchForm.innerHTML = `<input type="search" name="q" value="${esc(q)}" placeholder="Buscar campanhas solidárias…"><button type="submit" class="preview-secondary">Buscar</button>`;
      searchForm.onsubmit = e => {
        e.preventDefault();
        location.href = '/coletas/?q=' + encodeURIComponent(searchForm.q.value.trim());
      };
      wrap.append(searchForm);

      const chips = el('div', '', 'area-chips');
      const catSel = el('select', '', 'pg-cat-select');
      catSel.setAttribute('aria-label', 'Filtrar campanhas por categoria');
      catSel.append(new Option('Todas as categorias', ''));
      catSel.append(new Option('Emergenciais', '__emergencial__'));
      for (const c of d.categories || []) {
        catSel.append(new Option(c.name, c.id));
      }
      catSel.value = filtro === 'emergencial' ? '__emergencial__' : (cat || '');
      catSel.onchange = () => {
        if (catSel.value === '__emergencial__') location.href = '/coletas/?filtro=emergencial';
        else if (catSel.value) location.href = '/coletas/?categoria=' + encodeURIComponent(catSel.value);
        else location.href = '/coletas/';
      };
      chips.append(catSel);
      wrap.append(chips);

      if (d.emergencial?.length && !cat && !q) {
        const sec = el('section', '', 'col-sec');
        sec.append(el('h2', 'Campanhas Emergenciais'));
        const g = el('div', '', 'col-grid');
        for (const c of d.emergencial) g.append(campaignCard(c));
        sec.append(g);
        wrap.append(sec);
      }

      if (d.featured?.length && !cat && !q) {
        const sec = el('section', '', 'col-sec');
        sec.append(el('h2', 'Campanhas em Destaque'));
        const g = el('div', '', 'col-grid');
        for (const c of d.featured) g.append(campaignCard(c));
        sec.append(g);
        wrap.append(sec);
      }

      if (d.nearGoal?.length && !cat && !q) {
        const sec = el('section', '', 'col-sec');
        sec.append(el('h2', 'Perto de atingir a meta'));
        const g = el('div', '', 'col-grid');
        for (const c of d.nearGoal) g.append(campaignCard(c));
        sec.append(g);
        wrap.append(sec);
      }

      const mainSec = el('section', '', 'col-sec');
      mainSec.append(el('h2', `Campanhas em andamento (${d.inProgress?.length || 0})`));
      if (!d.inProgress?.length) {
        mainSec.append(el('p', 'Nenhuma campanha ativa encontrada nesta seleção. Crie uma campanha ou confira o acervo do Etnias 1.0.', 'pf-empty'));
      } else {
        const g = el('div', '', 'col-grid');
        for (const c of d.inProgress) g.append(campaignCard(c));
        mainSec.append(g);
      }
      wrap.append(mainSec);
      root.replaceChildren(wrap);
    }).catch(err => root.replaceChildren(el('p', err.message, 'pf-empty')));
  }

  window.OpyColeta = { renderColetaPage, openCreateModal };
})();
