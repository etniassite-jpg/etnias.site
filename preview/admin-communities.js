(() => {
'use strict';
// Painel Administrativo Central — Comunidades v1.2 (Parte III §§16–22).
// Renderizado na aba #comunidades da Maloca dos Caciques (/admin/).
let sub = 'visao';
let qFilter = '';
let visFilter = '';

const SUBTABS = [
  ['visao', 'Visão geral e Estatísticas'],
  ['aprovacao', 'Aprovação de comunidades'],
  ['todas', 'Todas as comunidades'],
  ['categorias', 'Categorias e temas'],
  ['denuncias', 'Denúncias e moderação'],
  ['auditoria', 'Auditoria']
];

const STATUS_CLS = {
  aguardando_aprovacao: 'is-warn',
  em_analise: 'is-warn',
  correcao_solicitada: 'is-warn',
  aprovada: 'is-ok',
  ativa: 'is-ok',
  rejeitada: 'is-danger',
  suspensa: 'is-danger'
};

window.OpyAdminCommunitiesView = function renderOpyCommunitiesAdmin(ctx) {
  const { data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, render } = ctx;
  const oc = data.opyCommunities;
  const perms = oc?.perms || {};
  const can = p => data.level === 'superadmin' || !!perms[p];

  const root = el('div', undefined, 'opy-adm');
  if (!oc) { root.append(el('p', 'Dados do módulo Comunidades indisponíveis.', 'adm-empty')); return root; }
  const o = oc.overview;

  const subnav = el('nav', undefined, 'opy-adm-subnav');
  subnav.setAttribute('aria-label', 'Menu administrativo de Comunidades');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'aprovacao' && (o.pendingCount + o.correctionCount)) b.append(el('span', String(o.pendingCount + o.correctionCount), 'adm-count'));
    if (id === 'denuncias' && o.openReports) b.append(el('span', String(o.openReports), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function redrawKeepFocus() {
    const ae = document.activeElement;
    const fInfo = ae && ae.id === 'opy-comm-adm-q' ? { start: ae.selectionStart, end: ae.selectionEnd } : null;
    render();
    if (fInfo) {
      requestAnimationFrame(() => {
        const next = document.getElementById('opy-comm-adm-q');
        if (next) { next.focus(); try { next.setSelectionRange(fInfo.start, fInfo.end); } catch {} }
      });
    }
  }

  function openCommModal(c) {
    const d = document.createElement('dialog'); d.className = 'adm-dialog opy-adm-modal';
    d.append(el('h3', c.name), el('p', `${c.visibility === 'private' ? 'Privada' : 'Pública'} · ${c.category}${c.theme ? ' / ' + c.theme : ''} · ${c.statusLabel}`, 'adm-muted'));
    if (c.cover) { const im = el('img'); im.src = c.cover; im.alt = ''; im.className = 'adm-blog-img'; d.append(im); }
    const dl = el('dl', undefined, 'adm-details');
    [
      ['Responsável', personLink(c.owner.name, c.owner.key)],
      ['Solicitada em', fmtDate(c.submittedAt || c.createdAt)],
      ['Bio', c.bio || '—'],
      ['Descrição e finalidade', c.description || '—'],
      ['Regras', c.rules || '—'],
      ['Participantes / Publicações', `${c.membersCount} / ${c.postsCount}`]
    ].forEach(([k, v]) => {
      const dt = el('dt', k); const dd = el('dd');
      if (typeof v === 'string') dd.textContent = v; else dd.append(v);
      dl.append(dt, dd);
    });
    d.append(dl);

    const acts = el('div', undefined, 'adm-actions');
    const run = async (action, titleAsk, danger = false, needReason = true) => {
      let reason = '';
      if (needReason) {
        const r = await ask({ title: titleAsk, confirm: 'Confirmar', danger, needReason: true });
        if (!r) return;
        reason = r.reason;
      }
      d.close();
      await act({ action, communityId: c.id, reason }, 'Decisão registrada.');
    };
    if (c.status === 'aguardando_aprovacao' && can('view')) acts.append(btn('Iniciar análise', () => run('opy_comm_start_review', '', false, false)));
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada', 'rejeitada'].includes(c.status) && can('approve')) acts.append(btn('Aprovar comunidade', () => run('opy_comm_approve', '', false, false), 'is-primary'));
    if (['aguardando_aprovacao', 'em_analise'].includes(c.status) && can('requestCorrection')) acts.append(btn('Solicitar correção', () => run('opy_comm_request_correction', `Solicitar correção em ${c.name}`)));
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(c.status) && can('reject')) acts.append(btn('Recusar solicitação', () => run('opy_comm_reject', `Recusar ${c.name}`, true), 'is-danger'));
    if (!c.suspended && can('suspend')) acts.append(btn('Suspender comunidade', () => run('opy_comm_suspend', `Suspender ${c.name}`, true), 'is-danger'));
    if (c.suspended && can('suspend')) acts.append(btn('Reativar comunidade', () => run('opy_comm_reactivate', '', false, false), 'is-primary'));
    acts.append(btn('Fechar', () => d.close()));
    d.append(acts);

    if (c.adminHistory?.length) {
      d.append(el('h4', 'Histórico administrativo'));
      const ul = el('ol', undefined, 'adm-log');
      c.adminHistory.forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action} (${h.byName})${h.note ? ' — ' + h.note : ''}`)));
      d.append(ul);
    }
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  if (sub === 'visao') {
    const grid = el('div', undefined, 'adm-kpis');
    const kpi = (t, v, n) => { const c = el('section', undefined, 'adm-kpi'); c.append(el('h3', t), el('p', String(v), 'adm-kpi-value')); if (n) c.append(el('p', n, 'adm-muted')); return c; };
    grid.append(
      kpi('Total de comunidades', o.total, `${o.publicCount} públicas · ${o.privateCount} privadas`),
      kpi('Comunidades ativas', o.activeCount, `${o.suspendedCount} suspensas`),
      kpi('Aguardando aprovação', o.pendingCount, `${o.correctionCount} em correção`),
      kpi('Total de participantes', o.totalMembers),
      kpi('Denúncias / escaladas', o.openReports)
    );
    body.append(grid);

    if (oc.stats?.categoriesDistribution?.length) {
      const catCard = el('section', undefined, 'adm-card');
      catCard.append(el('h3', 'Distribuição por categorias'));
      catCard.append(table(['Categoria', 'Comunidades'], oc.stats.categoriesDistribution.map(x => [x.name, String(x.count)])));
      body.append(catCard);
    }
    if (oc.stats?.topByMembers?.length) {
      const topCard = el('section', undefined, 'adm-card');
      topCard.append(el('h3', 'Comunidades com maior participação'));
      topCard.append(table(['Comunidade', 'Categoria', 'Participantes', 'Publicações', 'Acessos'], oc.stats.topByMembers.map(c => [c.name, c.category, String(c.membersCount), String(c.postsCount), String(c.totalViews)])));
      body.append(topCard);
    }
  } else if (sub === 'aprovacao' || sub === 'todas') {
    const src = sub === 'aprovacao' ? oc.requests : oc.communities;
    const q = qFilter.trim().toLowerCase();
    const list = src.filter(c => (!visFilter || c.visibility === visFilter) && (!q || `${c.name} ${c.category} ${c.owner.name}`.toLowerCase().includes(q)));
    body.append(el('h2', `${sub === 'aprovacao' ? 'Aprovação de novas comunidades' : 'Todas as comunidades cadastradas'} (${list.length})`));

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = el('input'); qIn.id = 'opy-comm-adm-q'; qIn.type = 'search'; qIn.value = qFilter; qIn.placeholder = 'Buscar por nome, categoria ou dono…';
    qIn.oninput = () => { qFilter = qIn.value; redrawKeepFocus(); };
    const vSel = el('select'); vSel.append(new Option('Todas as visibilidades', ''), new Option('Públicas', 'public'), new Option('Privadas', 'private')); vSel.value = visFilter;
    vSel.onchange = () => { visFilter = vSel.value; render(); };
    bar.append(qIn, vSel);
    body.append(bar);

    if (!list.length) body.append(el('p', 'Nenhuma comunidade encontrada nesta lista.', 'adm-empty'));
    else body.append(table(['Comunidade', 'Responsável', 'Categoria', 'Visibilidade', 'Membros', 'Status', 'Ações'], list.map(c => {
      const a = el('a', c.name); a.href = '/grupos/?c=' + encodeURIComponent(c.id);
      return [a, personLink(c.owner.name, c.owner.key), c.category, c.visibility === 'private' ? 'Privada' : 'Pública', String(c.membersCount), pill(c.statusLabel, STATUS_CLS[c.status] || ''), btn('Analisar / Gerenciar', () => openCommModal(c), 'is-primary')];
    })));
  } else if (sub === 'categorias') {
    body.append(el('h2', 'Categorias e temas de Comunidades (§19)'));
    if (can('categories')) {
      const f = el('form', undefined, 'adm-inline');
      const inp = el('input'); inp.required = true; inp.maxLength = 60; inp.placeholder = 'Nova categoria…';
      const add = btn('Criar categoria', () => {}, 'is-primary'); add.type = 'submit';
      f.append(inp, add);
      f.onsubmit = async e => { e.preventDefault(); await act({ action: 'opy_comm_cat_save', name: inp.value }, 'Categoria criada.'); inp.value = ''; };
      body.append(f);
    }
    body.append(table(['Categoria', 'Temas', 'Status', 'Ações'], oc.categories.map(c => [
      c.name,
      (c.themes || []).map(t => t.name).join(', ') || '—',
      pill(c.active !== false ? 'Ativa' : 'Inativa', c.active !== false ? 'is-ok' : 'is-muted'),
      can('categories') ? (() => {
        const w = el('div', undefined, 'adm-actions');
        w.append(btn(c.active !== false ? 'Desativar' : 'Ativar', () => act({ action: 'opy_comm_cat_toggle', id: c.id }, 'Categoria atualizada.')));
        w.append(btn('+ Tema', async () => {
          const r = await ask({ title: `Novo tema em ${c.name}`, confirm: 'Adicionar tema', needReason: false });
          if (!r) return;
          const tn = prompt(`Nome do novo tema em ${c.name}:`);
          if (tn) await act({ action: 'opy_comm_theme_save', categoryId: c.id, name: tn }, 'Tema adicionado.');
        }));
        return w;
      })() : '—'
    ])));
  } else if (sub === 'denuncias') {
    body.append(el('h2', `Denúncias e moderação central (${oc.reports.length})`));
    if (!oc.reports.length) body.append(el('p', 'Nenhuma denúncia registrada.', 'adm-empty'));
    else oc.reports.forEach(r => {
      const card = el('article', undefined, 'adm-alert');
      card.append(el('strong', `${r.communityName} · ${r.reason}`), pill(r.status || 'aberta', r.escalatedToCentral || r.status === 'aberta' ? 'is-danger' : 'is-muted'));
      card.append(el('small', `Por ${r.reporterName} em ${fmtDate(r.createdAt)}${r.escalatedToCentral ? ' · Encaminhada à administração central' : ''}`, 'adm-muted'));
      if (can('reports') && !['arquivada', 'suspensa'].includes(r.status)) {
        const acts = el('div', undefined, 'adm-actions');
        acts.append(
          btn('Solicitar esclarecimento', async () => { const a = await ask({ title: 'Solicitar esclarecimento ao responsável', confirm: 'Enviar', needReason: true }); if (a) act({ action: 'opy_comm_report_decide', reportId: r.id, decision: 'esclarecimento', reason: a.reason }, 'Solicitação enviada.'); }),
          btn('Advertir responsável', async () => { const a = await ask({ title: 'Advertir responsável pela comunidade', confirm: 'Advertir', danger: true, needReason: true }); if (a) act({ action: 'opy_comm_report_decide', reportId: r.id, decision: 'advertencia', reason: a.reason }, 'Advertência aplicada.'); }),
          btn('Suspender comunidade', async () => { const a = await ask({ title: 'Suspender comunidade denunciada', confirm: 'Suspender', danger: true, needReason: true }); if (a) act({ action: 'opy_comm_report_decide', reportId: r.id, decision: 'suspender', reason: a.reason }, 'Comunidade suspensa.'); }, 'is-danger'),
          btn('Arquivar', () => act({ action: 'opy_comm_report_decide', reportId: r.id, decision: 'arquivar', reason: 'Arquivada pela moderação central.' }, 'Denúncia arquivada.'))
        );
        card.append(acts);
      }
      body.append(card);
    });
  } else if (sub === 'auditoria') {
    body.append(el('h2', 'Histórico administrativo de Comunidades'));
    if (!oc.audit.length) body.append(el('p', 'Nenhuma ação registrada ainda.', 'adm-empty'));
    else body.append(table(['Data', 'Responsável', 'Ação', 'Comunidade', 'Justificativa'], oc.audit.map(l => [
      fmtDate(l.at), l.byName, l.action, l.targetName, l.reason || '—'
    ])));
  }

  return root;
};
})();
