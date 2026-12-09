(() => {
  'use strict';

  let subTab = 'fotografos';
  let fgData = null;
  let fgLoading = false;
  let fgError = '';

  const fmtBRL = cents => 'R$ ' + ((Number(cents || 0) / 100).toFixed(2)).replace('.', ',');

  async function fgGet() {
    const r = await fetch('/api/community?view=fotografos', { credentials: 'same-origin', cache: 'no-store' });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Não foi possível carregar o Fotogravos Indígenas.');
    return d;
  }

  async function fgPost(payload) {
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

  window.OpyAdminFotografosView = function ({ el, btn, pill, fmtDate, toast, render }) {
    const box = el('div', undefined, 'adm-fotografos');

    if (!fgData && !fgLoading && !fgError) {
      fgLoading = true;
      fgGet()
        .then(d => { fgData = d; fgLoading = false; render(); })
        .catch(err => { fgError = err.message; fgLoading = false; render(); });
    }

    if (fgLoading && !fgData) {
      box.append(el('p', 'Carregando painel do Fotogravos Indígenas…', 'adm-muted'));
      return box;
    }
    if (fgError) {
      box.append(
        el('p', fgError, 'adm-empty'),
        btn('Tentar novamente', () => { fgError = ''; fgData = null; render(); }, 'adm-btn is-primary')
      );
      return box;
    }
    if (!fgData || !fgData.isFotogravosAdmin || !fgData.admin) {
      box.append(el('p', 'Acesso restrito aos administradores do Fotogravos Indígenas.', 'adm-empty'));
      return box;
    }

    const adm = fgData.admin;
    const doAction = async (payload, okMsg) => {
      try {
        const res = await fgPost(payload);
        fgData = res.fotogravos;
        if (okMsg) toast(okMsg);
        render();
      } catch (err) {
        toast(err.message, true);
      }
    };

    const head = el('section', undefined, 'adm-card');
    const hRow = el('div', undefined, 'adm-card-head');
    const hTxt = el('div');
    hTxt.append(
      el('h3', 'Fotogravos Indígenas · Gestão, Curadoria e Usuários'),
      el('p', 'Aprove fotógrafos, faça curadoria de obras, configure administradores do módulo, comissões, categorias e repasses.', 'adm-muted')
    );
    const openLink = el('a', 'Abrir Fotogravos público ↗', 'adm-btn is-primary');
    openLink.href = '/fotografos/';
    openLink.target = '_blank';
    openLink.rel = 'noopener noreferrer';
    hRow.append(hTxt, openLink);
    head.append(hRow);

    const pendingPh = adm.photographers.filter(p => p.status === 'pendente').length;
    const pendingPhotos = adm.photos.filter(p => p.status === 'em_analise').length;
    const openReports = adm.reports.filter(r => r.status === 'aberta').length;
    const openPayouts = adm.payouts.filter(p => p.status === 'solicitado').length;

    const kpis = el('div', undefined, 'adm-kpi-row');
    [
      ['📷 Fotógrafos pendentes', pendingPh],
      ['🖼️ Obras em análise', pendingPhotos],
      ['💳 Vendas totais', adm.orders.length],
      ['🚨 Denúncias abertas', openReports],
      ['💸 Repasses solicitados', openPayouts]
    ].forEach(([lbl, val]) => {
      const tile = el('div', undefined, 'adm-kpi-tile');
      tile.append(el('strong', String(val), 'adm-kpi-num'), el('span', lbl, 'adm-kpi-lbl'));
      kpis.append(tile);
    });
    head.append(kpis);
    box.append(head);

    const nav = el('div', undefined, 'adm-filter-bar');
    [
      ['fotografos', `Fotógrafos (${adm.photographers.length})`],
      ['obras', `Curadoria (${adm.photos.length})`],
      ['vendas', `Vendas (${adm.orders.length})`],
      ['comissoes', 'Comissões'],
      ['categorias', 'Categorias'],
      ['denuncias', `Denúncias (${openReports})`],
      ['repasses', `Repasses (${openPayouts})`],
      ...(fgData.isMainAdmin ? [['gestores', 'Configurar Usuários / Admins']] : [])
    ].forEach(([id, lbl]) => {
      nav.append(btn(lbl, () => { subTab = id; render(); }, 'adm-btn' + (subTab === id ? ' is-primary' : '')));
    });
    box.append(nav);

    const body = el('section', undefined, 'adm-card');

    if (subTab === 'fotografos') {
      body.append(el('h3', 'Aprovação e status de fotógrafos'));
      if (!adm.photographers.length) {
        body.append(el('p', 'Nenhuma solicitação de fotógrafo registrada.', 'adm-muted'));
      } else {
        for (const ph of adm.photographers) {
          const row = el('div', undefined, 'adm-list-item');
          const info = el('div');
          info.append(
            el('strong', ph.nome),
            el('p', `${ph.povo || 'Sem povo informado'}${ph.comunidade ? ` · ${ph.comunidade}` : ''} · Comissão: ${ph.commissionPercent}%`, 'adm-muted'),
            pill(ph.status.toUpperCase(), ph.status === 'aprovado' ? 'is-ok' : ph.status === 'pendente' ? 'is-warn' : 'is-danger')
          );
          const grp = el('div', undefined, 'adm-actions');
          [['aprovado', 'Aprovar'], ['recusado', 'Recusar'], ['suspenso', 'Suspender']].forEach(([st, lb]) => {
            grp.append(btn(lb, async () => {
              const reason = st === 'aprovado' ? '' : (prompt(`Motivo (${lb}):`) || '');
              await doAction({ action: 'fotogravos_admin_photographer_decide', id: ph.id, status: st, reason }, `Fotógrafo atualizado: ${lb}`);
            }, st === 'aprovado' ? 'adm-btn is-primary' : 'adm-btn'));
          });
          row.append(info, grp);
          body.append(row);
        }
      }
    } else if (subTab === 'obras') {
      body.append(el('h3', 'Curadoria de fotografias'));
      if (!adm.photos.length) {
        body.append(el('p', 'Nenhuma fotografia enviada ainda.', 'adm-muted'));
      } else {
        for (const p of adm.photos) {
          const row = el('div', undefined, 'adm-list-item');
          const left = el('div', undefined, 'adm-inline');
          const thumb = el('img');
          thumb.src = p.previewUrl;
          thumb.alt = p.titulo;
          thumb.width = 56;
          thumb.height = 56;
          const info = el('div');
          info.append(
            el('strong', `${p.titulo} — ${p.autorNome}`),
            el('p', `${fmtBRL(p.precoCents)} · ${p.statusLabel}`, 'adm-muted')
          );
          left.append(thumb, info);
          const grp = el('div', undefined, 'adm-actions');
          [['publicada', 'Publicar'], ['aprovada', 'Aprovar'], ['suspensa', 'Suspender'], ['recusada', 'Recusar']].forEach(([st, lb]) => {
            grp.append(btn(lb, async () => {
              const reason = (st === 'suspensa' || st === 'recusada') ? (prompt(`Motivo (${lb}):`) || '') : '';
              await doAction({ action: 'fotogravos_admin_photo_decide', id: p.id, status: st, reason }, `Obra atualizada: ${lb}`);
            }, st === 'publicada' ? 'adm-btn is-primary' : 'adm-btn'));
          });
          row.append(left, grp);
          body.append(row);
        }
      }
    } else if (subTab === 'vendas') {
      const fs = adm.financialSummary || {};
      body.append(
        el('h3', 'Vendas e Relatório Financeiro'),
        el('p', `Bruto confirmado: ${fmtBRL(fs.grossCents)} · Comissão Etnias: ${fmtBRL(fs.etniaCents)} · Fotógrafos: ${fmtBRL(fs.photographersCents)}`, 'adm-muted')
      );
      if (!adm.orders.length) {
        body.append(el('p', 'Nenhum pedido registrado.', 'adm-muted'));
      } else {
        for (const o of adm.orders) {
          const row = el('div', undefined, 'adm-list-item');
          const info = el('div');
          info.append(
            el('strong', `${o.code} · ${o.photoTitle}`),
            el('p', `Comprador: ${o.buyerName} → Autor: ${o.authorName} · Bruto ${fmtBRL(o.grossCents)} (Etnias ${o.etniaPercent}%: ${fmtBRL(o.etniaCents)} / Fotógrafo: ${fmtBRL(o.photographerCents)}) · ${o.paymentStatus.toUpperCase()}`, 'adm-muted')
          );
          const grp = el('div', undefined, 'adm-actions');
          if (o.receiptUrl) {
            const a = el('a', 'Ver comprovante', 'adm-btn');
            a.href = o.receiptUrl;
            a.target = '_blank';
            a.rel = 'noopener noreferrer';
            grp.append(a);
          }
          if (o.paymentStatus !== 'confirmado') {
            grp.append(btn('Confirmar pagamento', () => doAction({ action: 'fotogravos_admin_order_confirm', orderId: o.id, status: 'confirmado' }, 'Pagamento confirmado e original liberado!'), 'adm-btn is-primary'));
          }
          if (o.paymentStatus !== 'recusado') {
            grp.append(btn('Recusar', () => doAction({ action: 'fotogravos_admin_order_confirm', orderId: o.id, status: 'recusado' }, 'Pedido recusado.'), 'adm-btn'));
          }
          row.append(info, grp);
          body.append(row);
        }
      }
    } else if (subTab === 'comissoes') {
      body.append(el('h3', `Comissão padrão atual do Etnias: ${adm.commission.defaultPercent}%`));
      const cf = el('form', undefined, 'adm-inline');
      const phSel = el('select');
      phSel.append(new Option('Padrão global (todos)', ''));
      adm.photographers.forEach(ph => phSel.append(new Option(`${ph.nome} (atual ${ph.commissionPercent}%)`, ph.id)));
      const pctInp = el('input');
      pctInp.type = 'number'; pctInp.min = '0'; pctInp.max = '90'; pctInp.step = '0.5'; pctInp.required = true;
      pctInp.value = String(adm.commission.defaultPercent);
      const justInp = el('input'); justInp.placeholder = 'Motivo / observação';
      const sub = el('button', 'Salvar percentual', 'adm-btn is-primary'); sub.type = 'submit';
      cf.append(phSel, pctInp, justInp, sub);
      cf.onsubmit = async e => {
        e.preventDefault();
        await doAction({ action: 'fotogravos_admin_commission_save', photographerId: phSel.value, percent: Number(pctInp.value), justification: justInp.value }, 'Comissão atualizada.');
      };
      body.append(cf);
      for (const h of (adm.commission.history || []).slice().reverse().slice(0, 15)) {
        body.append(el('p', `${fmtDate(h.at)} · ${h.scope}: ${h.percent}% (por ${h.by})${h.justification ? ` — ${h.justification}` : ''}`, 'adm-muted'));
      }
    } else if (subTab === 'categorias') {
      body.append(el('h3', 'Administrar categorias'));
      const cf = el('form', undefined, 'adm-inline');
      const lbl = el('input'); lbl.required = true; lbl.placeholder = 'Nova categoria (ex.: Arquitetura indígena)';
      const sub = el('button', 'Adicionar', 'adm-btn is-primary'); sub.type = 'submit';
      cf.append(lbl, sub);
      cf.onsubmit = async e => {
        e.preventDefault();
        await doAction({ action: 'fotogravos_admin_category_save', label: lbl.value }, 'Categoria adicionada.');
      };
      body.append(cf);
      for (const c of fgData.allCategories || []) {
        const row = el('div', undefined, 'adm-list-item');
        row.append(
          el('span', `${c.label} (${c.active !== false ? 'Ativa' : 'Oculta'})`),
          btn(c.active !== false ? 'Ocultar' : 'Ativar', () => doAction({ action: 'fotogravos_admin_category_save', id: c.id, label: c.label, active: c.active === false }, 'Categoria atualizada.'), 'adm-btn')
        );
        body.append(row);
      }
    } else if (subTab === 'denuncias') {
      body.append(el('h3', 'Denúncias e solicitações de retirada'));
      if (!adm.reports.length) body.append(el('p', 'Nenhuma denúncia registrada.', 'adm-muted'));
      for (const r of adm.reports) {
        const row = el('div', undefined, 'adm-list-item');
        row.append(
          el('div', `${r.photoTitle} · Por: ${r.reporterName} · ${r.motivo} — ${r.detalhes} (${r.status.toUpperCase()})`),
          el('div', undefined, 'adm-actions')
        );
        row.lastChild.append(
          btn('Suspender obra e resolver', () => doAction({ action: 'fotogravos_admin_report_decide', id: r.id, status: 'resolvida', suspendPhoto: true, resolucao: 'Obra suspensa pela curadoria.' }, 'Denúncia resolvida.'), 'adm-btn is-primary'),
          btn('Arquivar', () => doAction({ action: 'fotogravos_admin_report_decide', id: r.id, status: 'arquivada' }, 'Denúncia arquivada.'), 'adm-btn')
        );
        body.append(row);
      }
    } else if (subTab === 'repasses') {
      body.append(el('h3', 'Gerenciar repasses aos fotógrafos'));
      if (!adm.payouts.length) body.append(el('p', 'Nenhum repasse solicitado.', 'adm-muted'));
      for (const py of adm.payouts) {
        const row = el('div', undefined, 'adm-list-item');
        row.append(
          el('div', `${py.authorName} · ${fmtBRL(py.amountCents)} · ${py.chavePixOuConta} · ${py.status.toUpperCase()}`),
          el('div', undefined, 'adm-actions')
        );
        if (py.status !== 'pago') {
          row.lastChild.append(btn('Marcar como pago', async () => {
            const note = prompt('Identificador / observação do comprovante de repasse:') || '';
            await doAction({ action: 'fotogravos_admin_payout_decide', id: py.id, status: 'pago', note }, 'Repasse registrado como pago!');
          }, 'adm-btn is-primary'));
        }
        body.append(row);
      }
    } else if (subTab === 'gestores' && fgData.isMainAdmin) {
      body.append(
        el('h3', 'Configurar usuários administradores do Fotogravos Indígenas'),
        el('p', 'Usuários designados aqui poderão administrar exclusivamente o módulo Fotogravos Indígenas sem acesso às demais áreas da Maloca dos Caciques.', 'adm-muted')
      );
      const mf = el('form', undefined, 'adm-inline');
      const sel = el('select');
      (adm.candidates || []).forEach(c => sel.append(new Option(`${c.name} (@${c.username})`, c.id)));
      const sub = el('button', 'Designar administrador do Fotogravos', 'adm-btn is-primary'); sub.type = 'submit';
      mf.append(sel, sub);
      mf.onsubmit = async e => {
        e.preventDefault();
        if (!sel.value) return;
        await doAction({ action: 'fotogravos_admin_set_managers', userId: sel.value }, 'Administrador do Fotogravos adicionado.');
      };
      body.append(mf);
      if (!(adm.managers || []).length) {
        body.append(el('p', 'Nenhum administrador exclusivo designado ainda.', 'adm-muted'));
      }
      for (const m of adm.managers || []) {
        const row = el('div', undefined, 'adm-list-item');
        row.append(
          el('span', `${m.name} (@${m.username})`),
          btn('Remover', () => doAction({ action: 'fotogravos_admin_set_managers', userId: m.id, remove: true }, 'Administrador removido.'), 'adm-btn')
        );
        body.append(row);
      }
    }

    box.append(body);
    return box;
  };
})();
