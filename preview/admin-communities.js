(() => {
'use strict';
// Painel Administrativo Central — OPY Comunidades v1.2
// Paridade completa com OPY Páginas e OPY Blogs + Complementação da Parte III (§§16.1–16.11).
let sub = 'visao';
let reqFilterStatus = 'pendentes';
let reqFilterCat = '';
let reqQuery = '';

let mgQuery = '';
let mgCat = '';
let mgTheme = '';
let mgStatus = '';
let mgVis = '';

let postQuery = '';
let postFilter = '';

let repQuery = '';
let repStatus = '';

let statPeriod = 'month';

let teamSub = 'integrantes';
let teamQuery = '';
let teamLvlFilter = '';
let teamStFilter = '';

let audQuery = '';
let audAdmin = '';
let audComm = '';
let audType = '';
let audPeriod = 'all';

const SUBTABS = [
  ['visao', 'Visão geral'],
  ['solicitacoes', 'Solicitações de comunidades'],
  ['gerenciamento', 'Comunidades cadastradas'],
  ['publicacoes', 'Publicações'],
  ['suspensoes', 'Suspensões e bloqueios'],
  ['responsaveis', 'Responsáveis'],
  ['categorias', 'Categorias e temas'],
  ['denuncias', 'Denúncias e avaliação'],
  ['estatisticas', 'Estatísticas e relatórios'],
  ['equipe', 'Equipe e permissões'],
  ['configuracoes', 'Configurações gerais'],
  ['historico', 'Histórico administrativo']
];

const STATUS_CLS = {
  aguardando_aprovacao: 'is-warn',
  em_analise: 'is-warn',
  correcao_solicitada: 'is-warn',
  aprovada: 'is-ok',
  ativa: 'is-ok',
  rejeitada: 'is-danger',
  suspensa: 'is-danger',
  bloqueada: 'is-danger'
};

const REPORT_LABELS = {
  aberta: ['Aberta', 'is-danger'],
  em_analise: ['Em análise', 'is-warn'],
  esclarecimento: ['Esclarecimento solicitado', 'is-warn'],
  advertencia: ['Advertência aplicada', 'is-danger'],
  correcao: ['Correção determinada', 'is-warn'],
  medida_administrativa: ['Medida administrativa', 'is-warn'],
  encaminhar_superior: ['Encaminhada superior', 'is-danger'],
  suspensa: ['Comunidade suspensa', 'is-danger'],
  arquivada: ['Arquivada', 'is-muted']
};

const OP_TYPE_LABELS = {
  solicitacao: 'Solicitação',
  gerenciamento: 'Gerenciamento',
  categoria: 'Categorias e temas',
  denuncia: 'Denúncia e avaliação',
  configuracao: 'Configurações gerais',
  equipe: 'Equipe e permissões',
  geral: 'Operação geral'
};

window.OpyAdminCommunitiesView = function renderOpyCommunitiesAdmin(ctx) {
  const { data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render } = ctx;
  const oc = data.opyCommunities;
  const perms = oc?.perms || {};
  const can = p => data.level === 'superadmin' || !!perms[p];

  const root = el('div', undefined, 'opy-adm');
  if (!oc) { root.append(el('p', 'Dados do módulo Comunidades indisponíveis.', 'adm-empty')); return root; }
  const o = oc.overview || {};

  const subnav = el('nav', undefined, 'opy-adm-subnav');
  subnav.setAttribute('aria-label', 'Menu administrativo de OPY Comunidades');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'solicitacoes' && (o.pendingCount + o.correctionCount)) b.append(el('span', String(o.pendingCount + o.correctionCount), 'adm-count'));
    if (id === 'suspensoes' && (o.suspendedCount + o.blockedCount)) b.append(el('span', String(o.suspendedCount + o.blockedCount), 'adm-count'));
    if (id === 'denuncias' && o.openReports) b.append(el('span', String(o.openReports), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function redrawKeepFocus(id) {
    const ae = document.activeElement;
    const fInfo = ae && ae.id === id ? { id: ae.id, start: ae.selectionStart, end: ae.selectionEnd } : null;
    render();
    if (fInfo) {
      requestAnimationFrame(() => {
        const next = document.getElementById(fInfo.id);
        if (next) { next.focus(); if (typeof fInfo.start === 'number') try { next.setSelectionRange(fInfo.start, fInfo.end); } catch {} }
      });
    }
  }

  function kpi(title, value, note) {
    const c = el('section', undefined, 'adm-kpi');
    c.append(el('h3', title), el('p', String(value ?? 0), 'adm-kpi-value'));
    if (note) c.append(el('p', note, 'adm-muted'));
    return c;
  }

  function statusBadge(c) {
    if (c.blocked) return pill('Bloqueada', 'is-danger');
    if (c.suspended) return pill(c.suspended.until ? 'Suspensa até ' + fmtDay(c.suspended.until) : 'Suspensa', 'is-danger');
    return pill(c.statusLabel || c.status, STATUS_CLS[c.status] || '');
  }

  /* ===================== MODAIS (§16.3 e §16.4 + PARIDADE PÁGINAS/BLOGS) ===================== */
  function openRequestModal(c) {
    const d = el('dialog', undefined, 'adm-dialog opy-adm-modal');
    d.append(
      el('h3', c.name),
      el('p', `${c.visibility === 'private' ? 'Privada' : 'Pública'} · ${c.category}${c.theme ? ' / ' + c.theme : ''} · ${c.statusLabel}`, 'adm-muted')
    );
    if (c.cover) { const im = el('img'); im.src = c.cover; im.alt = ''; im.className = 'adm-blog-img'; d.append(im); }

    const dl = el('dl', undefined, 'adm-details opy-dl');
    const rowDl = (k, v) => {
      const wrap = el('div'); const dd = el('dd');
      if (typeof v === 'string') dd.textContent = v; else dd.append(v);
      wrap.append(el('dt', k), dd); dl.append(wrap);
    };
    const ownerBox = el('div');
    ownerBox.append(personLink(c.owner.name, c.owner.key));
    if (c.owner.username) ownerBox.append(el('small', ` · @${c.owner.username}`, 'adm-muted'));
    if (c.owner.affiliation) ownerBox.append(el('div', `Povo / organização: ${c.owner.affiliation}`, 'adm-muted'));
    if (c.owner.bio) ownerBox.append(el('div', c.owner.bio, 'adm-muted'));

    rowDl('Responsável', ownerBox);
    rowDl('Solicitada em', fmtDate(c.submittedAt || c.createdAt));
    rowDl('Categoria / Tema', `${c.category}${c.theme ? ' / ' + c.theme : ''}`);
    rowDl('Bio / apresentação', c.bio || '—');
    rowDl('Finalidade e descrição', c.description || '—');
    rowDl('Regras de convivência', c.rules || '—');
    if (c.analystNote) rowDl('Parecer técnico', c.analystNote);
    if (c.correctionNote) rowDl('Última correção pedida', c.correctionNote);
    if (c.rejectedReason) rowDl('Motivo da recusa', c.rejectedReason);
    d.append(dl);

    const acts = el('div', undefined, 'adm-actions');
    const run = async (action, titleAsk, danger = false, needReason = true) => {
      let reason = '';
      if (needReason) {
        const r = await ask({ title: titleAsk, confirm: 'Confirmar decisão', danger, needReason: true });
        if (!r) return;
        reason = r.reason;
      }
      d.close();
      await act({ action, communityId: c.id, reason, note: reason }, 'Decisão administrativa registrada.');
    };
    if (c.status === 'aguardando_aprovacao' && (can('analyzeRequests') || can('view'))) {
      acts.append(btn('Iniciar análise', () => run('opy_comm_start_review', '', false, false)));
    }
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada', 'rejeitada'].includes(c.status) && can('approve')) {
      acts.append(btn('Aprovar comunidade', () => run('opy_comm_approve', '', false, false), 'is-primary'));
    }
    if (['aguardando_aprovacao', 'em_analise'].includes(c.status) && (can('requestCorrection') || can('analyzeRequests'))) {
      acts.append(btn('Solicitar correção', () => run('opy_comm_request_correction', `Solicitar correção em "${c.name}"`)));
    }
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(c.status) && can('reject')) {
      acts.append(btn('Recusar solicitação', () => run('opy_comm_reject', `Recusar "${c.name}"`, true), 'is-danger'));
    }
    if (can('analyzeRequests') || can('view')) {
      acts.append(btn('Registrar parecer', () => run('opy_comm_analyst_note', `Parecer técnico para "${c.name}"`)));
    }
    if (can('block')) {
      acts.append(btn('Excluir comunidade', async () => {
        const r = await ask({
          title: `Excluir comunidade "${c.name}"`,
          help: 'Remove permanentemente o grupo/comunidade e o chat vinculado. A justificativa fica registrada na auditoria e não dá para desfazer.',
          confirm: 'Excluir permanentemente',
          danger: true
        });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_delete', communityId: c.id, reason: r.reason }, 'Comunidade excluída permanentemente.');
      }, 'is-danger'));
    }
    acts.append(btn('Fechar', () => d.close()));
    d.append(acts);

    if (c.adminHistory?.length) {
      d.append(el('h4', 'Histórico da solicitação e decisões'));
      const ul = el('ol', undefined, 'adm-log');
      c.adminHistory.forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action} (${h.byName})${h.note ? ' — ' + h.note : ''}`)));
      d.append(ul);
    }
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  function openManageModal(c) {
    const d = el('dialog', undefined, 'adm-dialog opy-adm-modal');
    d.append(
      el('h3', `${c.name}${c.featured ? ' ★' : ''} — Controle Administrativo`),
      el('p', `${c.visibility === 'private' ? 'Privada' : 'Pública'} · ${c.statusLabel} (${c.functioningStatus}) · Criada em ${fmtDate(c.createdAt)}`, 'adm-muted')
    );

    const dl = el('dl', undefined, 'adm-details opy-dl');
    const rowDl = (k, v) => {
      const wrap = el('div'); const dd = el('dd');
      if (typeof v === 'string') dd.textContent = v; else dd.append(v);
      wrap.append(el('dt', k), dd); dl.append(wrap);
    };
    rowDl('Responsável', personLink(c.owner.name, c.owner.key));
    rowDl('Classificação atual', `${c.category}${c.theme ? ' / ' + c.theme : ''}`);
    rowDl('Membros / Posts / Acessos', `${c.membersCount} participantes · ${c.postsCount} posts · ${c.totalViews} visualizações`);
    rowDl('Denúncias / Advertências', `${c.reportsCount || 0} ocorrência(s) (${c.openReports} em aberto) · ${c.warningsCount} advertência(s)`);
    if (c.suspended) rowDl('Suspensão ativa', `${c.suspended.reason}${c.suspended.until ? ' · até ' + fmtDay(c.suspended.until) : ' · sem prazo'} (${c.suspended.byName})`);
    if (c.blocked) rowDl('Bloqueio ativo', `${c.blocked.reason} (${c.blocked.by} em ${fmtDate(c.blocked.at)})`);
    d.append(dl);

    if (can('categories') || can('approve')) {
      const rf = el('form', undefined, 'adm-card adm-form');
      rf.append(el('h4', 'Editar classificação administrativa'));
      const catSel = el('select');
      oc.categories.forEach(cat => catSel.append(new Option(cat.name + (cat.active === false ? ' (inativa)' : ''), cat.name)));
      catSel.value = c.category;
      const thSel = el('select');
      const syncTh = () => {
        const found = oc.categories.find(x => x.name === catSel.value);
        const list = (found?.themes || []).map(t => t.name);
        thSel.replaceChildren(new Option('Sem tema específico', ''), ...list.map(t => new Option(t, t)));
        if (c.theme && list.includes(c.theme)) thSel.value = c.theme;
      };
      catSel.onchange = syncTh; syncTh();
      const noteIn = el('input'); noteIn.maxLength = 240; noteIn.placeholder = 'Justificativa da reclassificação (opcional)…';
      const saveBtn = btn('Salvar classificação', () => {}, 'is-primary'); saveBtn.type = 'submit';
      rf.append(el('label', 'Categoria'), catSel, el('label', 'Tema'), thSel, noteIn, saveBtn);
      rf.onsubmit = async e => {
        e.preventDefault();
        d.close();
        await act({ action: 'opy_comm_admin_edit', communityId: c.id, category: catSel.value, theme: thSel.value, reason: noteIn.value }, 'Classificação da comunidade atualizada.');
      };
      d.append(rf);
    }

    if (c.membersList?.length) {
      d.append(el('h4', `Participantes (${c.membersCount}${c.membersCount > c.membersList.length ? `, exibindo ${c.membersList.length}` : ''})`));
      const ul = el('ul', undefined, 'adm-log');
      c.membersList.forEach(m => {
        const li = el('li');
        li.append(personLink(m.name, m.key), document.createTextNode(` · ${m.role}${m.username ? ' (@' + m.username + ')' : ''}`));
        ul.append(li);
      });
      d.append(ul);
    }

    if (c.recentPosts?.length) {
      d.append(el('h4', `Publicações recentes (${c.recentPosts.length})`));
      const ul = el('ul', undefined, 'adm-log');
      c.recentPosts.forEach(p => {
        const li = el('li');
        li.append(el('strong', p.author + (p.hidden ? ' [oculta]' : '')), document.createTextNode(` · ${fmtDate(p.createdAt)}: "${p.text}"`));
        ul.append(li);
      });
      d.append(ul);
    }

    const acts = el('div', undefined, 'adm-actions');
    const aLink = el('a', 'Abrir no Etnias', 'adm-btn'); aLink.href = '/grupos/?c=' + encodeURIComponent(c.id);
    acts.append(aLink);
    if (can('feature') && !c.suspended && !c.blocked && ['ativa', 'aprovada'].includes(c.status)) {
      acts.append(btn(c.featured ? 'Remover destaque ★' : 'Destacar na vitrine ★', async () => {
        d.close();
        await act({ action: 'opy_comm_feature', communityId: c.id }, c.featured ? 'Destaque removido.' : 'Comunidade destacada na vitrine.');
      }));
    }
    if (!c.suspended && can('suspend')) {
      acts.append(btn('Suspender comunidade', async () => {
        const r = await ask({ title: `Suspender "${c.name}"`, help: 'A comunidade sai do ar temporariamente conforme o prazo escolhido, preservando o histórico.', confirm: 'Suspender', danger: true, needDays: true, allowForever: true });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_suspend', communityId: c.id, days: r.days, reason: r.reason }, 'Comunidade suspensa.');
      }, 'is-danger'));
    }
    if (c.suspended && can('suspend')) {
      acts.append(btn('Restabelecer comunidade', async () => {
        const r = await ask({ title: `Restabelecer "${c.name}"`, confirm: 'Restabelecer', needReason: false });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_reactivate', communityId: c.id, reason: r.reason || 'Reativação administrativa' }, 'Comunidade restabelecida.');
      }, 'is-primary'));
    }
    if (!c.blocked && can('block')) {
      acts.append(btn('Bloquear comunidade', async () => {
        const r = await ask({ title: `Bloquear "${c.name}"`, help: 'Bloqueio administrativo completo com registro de transparência.', confirm: 'Bloquear', danger: true });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_block', communityId: c.id, reason: r.reason }, 'Comunidade bloqueada.');
      }, 'is-danger'));
    }
    if (c.blocked && can('block')) {
      acts.append(btn('Desbloquear comunidade', async () => {
        const r = await ask({ title: `Desbloquear "${c.name}"`, confirm: 'Desbloquear', needReason: false });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_unblock', communityId: c.id, reason: r.reason || 'Desbloqueio administrativo' }, 'Comunidade desbloqueada.');
      }, 'is-primary'));
    }
    if (can('block')) {
      acts.append(btn('Excluir comunidade', async () => {
        const r = await ask({
          title: `Excluir comunidade "${c.name}"`,
          help: 'Remove permanentemente o grupo/comunidade e o chat vinculado. A justificativa fica registrada na auditoria e não dá para desfazer.',
          confirm: 'Excluir permanentemente',
          danger: true
        });
        if (!r) return;
        d.close();
        await act({ action: 'opy_comm_delete', communityId: c.id, reason: r.reason }, 'Comunidade excluída permanentemente.');
      }, 'is-danger'));
    }
    acts.append(btn('Fechar', () => d.close()));
    d.append(acts);

    if (c.adminHistory?.length) {
      d.append(el('h4', 'Histórico administrativo da comunidade'));
      const ul = el('ol', undefined, 'adm-log');
      c.adminHistory.forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action} (${h.byName})${h.note ? ' — ' + h.note : ''}`)));
      d.append(ul);
    }
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  /* ===================== 1. VISÃO GERAL ===================== */
  function renderOverview() {
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Comunidades cadastradas', o.total, `${o.publicCount} públicas · ${o.privateCount} privadas`),
      kpi('Ativas / Destaques ★', o.activeCount, `${o.featuredCount || 0} em destaque na vitrine`),
      kpi('Solicitações pendentes', (o.pendingCount || 0) + (o.correctionCount || 0), `${o.pendingCount || 0} novas · ${o.correctionCount || 0} em correção`),
      kpi('Suspensas / Bloqueadas', (o.suspendedCount || 0) + (o.blockedCount || 0), `${o.suspendedCount || 0} suspensas · ${o.blockedCount || 0} bloqueadas`),
      kpi('Publicações e participantes', o.postsTotal || 0, `${o.totalMembers || 0} participantes · ${o.creatorsCount || 0} responsáveis`),
      kpi('Denúncias em análise', o.openReports, 'Sem suspensão automática (§16.6)')
    );
    body.append(grid);

    const two = el('div', undefined, 'adm-two');
    const missionCard = el('section', undefined, 'adm-card');
    missionCard.append(el('h3', 'Finalidade social e coletiva do módulo (§16.1)'));
    missionCard.append(el('p', 'Espaço coletivo da Grande Aldeia Digital estruturado para acolher, representar e fortalecer diferentes organizações e movimentos:', 'adm-muted'));
    const ul = el('ul', undefined, 'opy-mission-list');
    (oc.missionSegments || []).forEach(s => ul.append(el('li', s)));
    missionCard.append(ul);

    const prinCard = el('section', undefined, 'adm-card');
    prinCard.append(el('h3', oc.autonomyPrinciple?.title || 'Autonomia e supervisão (§16.11)'));
    prinCard.append(el('p', oc.autonomyPrinciple?.summary || ''));
    prinCard.append(el('p', oc.autonomyPrinciple?.supervision || '', 'adm-muted'));
    const shortcuts = el('div', undefined, 'adm-actions');
    [
      ['solicitacoes', 'Analisar solicitações'],
      ['gerenciamento', 'Gerenciar comunidades'],
      ['publicacoes', 'Moderar publicações'],
      ['configuracoes', 'Configurações gerais']
    ].forEach(([id, label]) => shortcuts.append(btn(label, () => { sub = id; render(); }, id === 'solicitacoes' && o.pendingCount ? 'is-primary' : '')));
    prinCard.append(shortcuts);

    two.append(missionCard, prinCard);
    body.append(two);
  }

  /* ===================== 2. SOLICITAÇÕES (§16.3) ===================== */
  function renderSolicitacoes() {
    body.append(el('h2', 'Solicitações de criação de comunidades (§16.3)'));
    body.append(el('p', 'Nenhuma comunidade é ativada publicamente antes da aprovação central. Avalie finalidade, apresentação, parecer técnico e responsável antes de decidir.', 'adm-muted'));

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-req-q', type: 'search', value: reqQuery, placeholder: 'Buscar comunidade ou responsável…' });
    qIn.oninput = () => { reqQuery = qIn.value; redrawKeepFocus('opy-comm-req-q'); };
    const stSel = el('select');
    [
      ['pendentes', 'Fila pendente (aguardando / análise / correção)'],
      ['todas', 'Todas as solicitações (inclui anteriores)'],
      ['aguardando_aprovacao', 'Somente aguardando aprovação'],
      ['em_analise', 'Em análise'],
      ['correcao_solicitada', 'Correção solicitada'],
      ['aprovadas', 'Aprovadas anteriormente'],
      ['rejeitada', 'Recusadas']
    ].forEach(([v, l]) => stSel.append(new Option(l, v)));
    stSel.value = reqFilterStatus; stSel.onchange = () => { reqFilterStatus = stSel.value; render(); };
    const catSel = el('select');
    catSel.append(new Option('Todas as categorias', ''));
    oc.categories.forEach(cat => catSel.append(new Option(cat.name, cat.name)));
    catSel.value = reqFilterCat; catSel.onchange = () => { reqFilterCat = catSel.value; render(); };
    bar.append(qIn, stSel, catSel);
    body.append(bar);

    const q = reqQuery.trim().toLowerCase();
    const list = (oc.requests || []).filter(c => {
      if (reqFilterStatus === 'pendentes' && !['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(c.status)) return false;
      if (reqFilterStatus === 'aprovadas' && !['ativa', 'aprovada'].includes(c.status)) return false;
      if (!['todas', 'pendentes', 'aprovadas'].includes(reqFilterStatus) && c.status !== reqFilterStatus) return false;
      if (reqFilterCat && c.category !== reqFilterCat) return false;
      if (q && !`${c.name} ${c.category} ${c.owner.name} ${c.owner.username}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) { body.append(el('p', 'Nenhuma solicitação encontrada para este filtro.', 'adm-empty')); return; }
    body.append(table(['Comunidade', 'Responsável', 'Categoria / Tema', 'Enviada em', 'Status', 'Ações'], list.map(c => [
      c.name,
      personLink(c.owner.name, c.owner.key),
      `${c.category}${c.theme ? ' / ' + c.theme : ''}`,
      fmtDate(c.submittedAt || c.createdAt),
      statusBadge(c),
      btn('Avaliar solicitação', () => openRequestModal(c), 'is-primary')
    ])));
  }

  /* ===================== 3. COMUNIDADES CADASTRADAS (§16.4) ===================== */
  function renderGerenciamento() {
    body.append(el('h2', `Comunidades cadastradas (${oc.communities.length})`));

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-mg-q', type: 'search', value: mgQuery, placeholder: 'Pesquisar pelo nome ou responsável…' });
    qIn.oninput = () => { mgQuery = qIn.value; redrawKeepFocus('opy-comm-mg-q'); };
    const catSel = el('select');
    catSel.append(new Option('Todas as categorias', ''));
    oc.categories.forEach(c => catSel.append(new Option(c.name, c.name)));
    catSel.value = mgCat; catSel.onchange = () => { mgCat = catSel.value; mgTheme = ''; render(); };

    const thSel = el('select');
    thSel.append(new Option('Todos os temas', ''));
    const themeNames = new Set();
    oc.categories.filter(c => !mgCat || c.name === mgCat).forEach(c => (c.themes || []).forEach(t => themeNames.add(t.name)));
    oc.communities.filter(c => c.theme && (!mgCat || c.category === mgCat)).forEach(c => themeNames.add(c.theme));
    [...themeNames].sort((a, b) => a.localeCompare(b, 'pt-BR')).forEach(t => thSel.append(new Option(t, t)));
    thSel.value = mgTheme; thSel.onchange = () => { mgTheme = thSel.value; render(); };

    const stSel = el('select');
    [
      ['', 'Todas as situações'],
      ['ativa', 'Ativas / Aprovadas'],
      ['aguardando_aprovacao', 'Aguardando aprovação'],
      ['em_analise', 'Em análise'],
      ['correcao_solicitada', 'Correção solicitada'],
      ['rejeitada', 'Recusadas'],
      ['suspensa', 'Suspensas'],
      ['bloqueada', 'Bloqueadas']
    ].forEach(([v, l]) => stSel.append(new Option(l, v)));
    stSel.value = mgStatus; stSel.onchange = () => { mgStatus = stSel.value; render(); };

    const visSel = el('select');
    visSel.append(new Option('Públicas e privadas', ''), new Option('Públicas', 'public'), new Option('Privadas', 'private'));
    visSel.value = mgVis; visSel.onchange = () => { mgVis = visSel.value; render(); };

    bar.append(qIn, catSel, thSel, stSel, visSel);
    body.append(bar);

    const q = mgQuery.trim().toLowerCase();
    const list = oc.communities.filter(c => {
      if (mgCat && c.category !== mgCat) return false;
      if (mgTheme && c.theme !== mgTheme) return false;
      if (mgVis && c.visibility !== mgVis) return false;
      if (mgStatus) {
        if (mgStatus === 'ativa' && !['ativa', 'aprovada'].includes(c.status)) return false;
        if (mgStatus !== 'ativa' && c.status !== mgStatus) return false;
      }
      if (q && !`${c.name} ${c.category} ${c.theme} ${c.owner.name}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) { body.append(el('p', 'Nenhuma comunidade corresponde aos filtros.', 'adm-empty')); return; }
    // Tabela compacta de 7 colunas para caber sem recorte horizontal do botão Gerenciar em 1280px.
    body.append(table(
      ['Comunidade', 'Responsável', 'Categoria / Tema', 'Membros / Posts', 'Privacidade', 'Situação', 'Ações'],
      list.map(c => {
        const nameCell = el('div', undefined, 'opy-comm-cell');
        if (c.avatar) { const im = el('img'); im.src = c.avatar; im.alt = ''; im.className = 'opy-comm-thumb'; nameCell.append(im); }
        const link = el('a', c.name + (c.featured ? ' ★' : '')); link.href = '/grupos/?c=' + encodeURIComponent(c.id);
        nameCell.append(link);
        const acts = el('div', undefined, 'adm-actions');
        acts.append(btn('Gerenciar', () => openManageModal(c), 'is-primary'));
        if (can('block')) {
          acts.append(btn('Excluir', async () => {
            const r = await ask({
              title: `Excluir comunidade "${c.name}"`,
              help: 'Remove permanentemente o grupo/comunidade e o chat vinculado. A justificativa fica registrada na auditoria e não dá para desfazer.',
              confirm: 'Excluir permanentemente',
              danger: true
            });
            if (r) act({ action: 'opy_comm_delete', communityId: c.id, reason: r.reason }, 'Comunidade excluída permanentemente.');
          }, 'is-danger-ghost'));
        }
        return [
          nameCell,
          personLink(c.owner.name, c.owner.key),
          `${c.category}${c.theme ? ' / ' + c.theme : ''}`,
          `${c.membersCount} / ${c.postsCount} · ${fmtDay(c.createdAt)}`,
          c.visibility === 'private' ? 'Privada' : 'Pública',
          statusBadge(c),
          acts
        ];
      })
    ));
  }

  /* ===================== 4. PUBLICAÇÕES EM COMUNIDADES (PARIDADE BLOGS) ===================== */
  function renderPublicacoes() {
    const all = oc.posts || [];
    body.append(el('h2', `Publicações em comunidades (${all.length})`));

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-post-q', type: 'search', value: postQuery, placeholder: 'Buscar por conteúdo, autor ou comunidade…' });
    qIn.oninput = () => { postQuery = qIn.value; redrawKeepFocus('opy-comm-post-q'); };
    const fSel = el('select');
    [['', 'Todas as publicações'], ['reported', 'Com denúncia'], ['hidden', 'Ocultadas'], ['private', 'Somente membros']].forEach(([v, l]) => fSel.append(new Option(l, v)));
    fSel.value = postFilter; fSel.onchange = () => { postFilter = fSel.value; render(); };
    bar.append(qIn, fSel);
    body.append(bar);

    const q = postQuery.trim().toLowerCase();
    const list = all.filter(p => {
      if (postFilter === 'reported' && !p.reported) return false;
      if (postFilter === 'hidden' && !p.hidden) return false;
      if (postFilter === 'private' && p.visibility !== 'private') return false;
      if (q && !`${p.text} ${p.author} ${p.communityName}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) { body.append(el('p', 'Nenhuma publicação encontrada.', 'adm-empty')); return; }
    body.append(table(
      ['Autor', 'Comunidade', 'Resumo', 'Status', 'Interações', 'Ações'],
      list.map(p => {
        const acts = el('div', undefined, 'adm-actions');
        if (can('reports') || can('suspend')) {
          acts.append(btn(p.hidden ? 'Exibir' : 'Ocultar', () => act({ action: 'opy_comm_post_toggle_hide', postId: p.id }, p.hidden ? 'Publicação exibida novamente.' : 'Publicação ocultada.')));
          acts.append(btn('Remover', async () => {
            const r = await ask({ title: `Remover publicação de ${p.author}`, confirm: 'Remover publicação', danger: true });
            if (r) act({ action: 'opy_comm_post_remove', postId: p.id, reason: r.reason }, 'Publicação removida.');
          }, 'is-danger-ghost'));
        }
        const stPill = p.hidden ? pill('Oculta', 'is-warn') : p.reported ? pill('Denunciada', 'is-danger') : pill(p.visibility === 'private' ? 'Privada' : 'Pública', 'is-ok');
        return [
          p.authorKey ? personLink(p.author, p.authorKey) : p.author,
          p.communityName,
          p.text,
          stPill,
          `${p.reactionsCount} reações · ${p.commentsCount} coment.`,
          acts.children.length ? acts : '—'
        ];
      })
    ));
  }

  /* ===================== 5. SUSPENSÕES E BLOQUEIOS (PARIDADE PÁGINAS) ===================== */
  function renderSuspensoes() {
    const list = oc.suspensions || [];
    body.append(el('h2', `Suspensões e bloqueios (${list.length})`));
    if (!list.length) { body.append(el('p', 'Nenhuma comunidade suspensa ou bloqueada.', 'adm-empty')); return; }
    list.forEach(c => {
      const card = el('section', undefined, 'adm-alert' + (!c.suspended && !c.blocked ? ' is-closed' : ''));
      const head = el('div', undefined, 'adm-alert-head');
      head.append(el('strong', c.name), statusBadge(c), el('small', 'Responsável: ' + c.owner.name, 'adm-muted'));
      card.append(head);
      if (c.suspended) card.append(el('p', `Suspensão: ${c.suspended.reason} · Aplicada em ${fmtDate(c.suspended.at)}${c.suspended.until ? ' · Até ' + fmtDate(c.suspended.until) : ' · Sem prazo definido'}`));
      if (c.blocked) card.append(el('p', `Bloqueio: ${c.blocked.reason} · Em ${fmtDate(c.blocked.at)} por ${c.blocked.by}`));
      const acts = el('div', undefined, 'adm-actions');
      if (c.suspended && can('suspend')) {
        acts.append(btn('Restabelecer comunidade', async () => {
          const r = await ask({ title: 'Restabelecer ' + c.name, confirm: 'Restabelecer', needReason: false });
          if (r) act({ action: 'opy_comm_reactivate', communityId: c.id, reason: r.reason || 'Suspensão encerrada' }, 'Comunidade restabelecida.');
        }, 'is-primary'));
      }
      if (c.blocked && can('block')) {
        acts.append(btn('Desbloquear comunidade', async () => {
          const r = await ask({ title: 'Desbloquear ' + c.name, confirm: 'Desbloquear', needReason: false });
          if (r) act({ action: 'opy_comm_unblock', communityId: c.id, reason: r.reason || 'Desbloqueio administrativo' }, 'Comunidade desbloqueada.');
        }, 'is-primary'));
      }
      card.append(acts);
      if (c.suspensionHistory?.length) {
        const ul = el('ol', undefined, 'adm-log');
        c.suspensionHistory.forEach(h => ul.append(el('li', `${h.type} · ${h.by} · ${fmtDate(h.at)} — ${h.reason}`)));
        card.append(ul);
      }
      body.append(card);
    });
  }

  /* ===================== 6. RESPONSÁVEIS (PARIDADE BLOGS AUTORES) ===================== */
  function renderResponsaveis() {
    const list = oc.creators || [];
    body.append(el('h2', `Responsáveis por comunidades (${list.length})`));
    if (!list.length) { body.append(el('p', 'Nenhum responsável cadastrado ainda.', 'adm-empty')); return; }
    body.append(table(
      ['Responsável', 'Comunidades', 'Ativas / Pendentes', 'Suspensas / Bloq.', 'Participantes', 'Publicações', 'Visualizações'],
      list.map(a => [
        personLink(a.name, a.key),
        String(a.communitiesCount),
        `${a.activeCount} / ${a.pendingCount}`,
        String(a.suspendedOrBlockedCount),
        String(a.totalMembers),
        String(a.totalPosts),
        String(a.totalViews)
      ])
    ));
  }

  /* ===================== 7. CATEGORIAS E TEMAS (§16.5) ===================== */
  function openCatEditModal(cat) {
    const d = el('dialog', undefined, 'adm-dialog');
    const f = el('form'); f.method = 'dialog';
    f.append(el('h3', 'Editar categoria: ' + cat.name));
    const nm = Object.assign(el('input'), { required: true, maxLength: 60, value: cat.name });
    const desc = Object.assign(el('textarea'), { rows: 3, maxLength: 240, value: cat.description || '', placeholder: 'Descrição dos coletivos atendidos por esta categoria…' });
    const row = el('div', undefined, 'adm-dialog-actions');
    const sv = Object.assign(el('button', 'Salvar categoria', 'adm-btn is-primary'), { type: 'submit' });
    row.append(btn('Cancelar', () => d.close()), sv);
    f.append(el('label', 'Nome da categoria'), nm, el('label', 'Descrição'), desc, row);
    f.onsubmit = async e => {
      e.preventDefault(); d.close();
      await act({ action: 'opy_comm_cat_save', id: cat.id, name: nm.value, description: desc.value }, 'Categoria atualizada.');
    };
    d.addEventListener('close', () => d.remove());
    d.append(f); document.body.append(d); d.showModal();
  }

  function openThemeEditModal(cat, th) {
    const d = el('dialog', undefined, 'adm-dialog');
    const f = el('form'); f.method = 'dialog';
    f.append(el('h3', `Editar tema em ${cat.name}`));
    const nm = Object.assign(el('input'), { required: true, maxLength: 60, value: th.name });
    const row = el('div', undefined, 'adm-dialog-actions');
    const sv = Object.assign(el('button', 'Salvar tema', 'adm-btn is-primary'), { type: 'submit' });
    row.append(btn('Cancelar', () => d.close()), sv);
    f.append(el('label', 'Nome do tema'), nm, row);
    f.onsubmit = async e => {
      e.preventDefault(); d.close();
      await act({ action: 'opy_comm_theme_save', categoryId: cat.id, themeId: th.id, name: nm.value }, 'Tema atualizado.');
    };
    d.addEventListener('close', () => d.remove());
    d.append(f); document.body.append(d); d.showModal();
  }

  function renderCategorias() {
    body.append(el('h2', 'Categorias e temas de Comunidades (§16.5)'));
    body.append(el('p', 'Organize categorias, temas e ordem de exibição para representar a diversidade dos coletivos na plataforma. Categorias com comunidades vinculadas não podem ser excluídas antes da desvinculação.', 'adm-muted'));

    if (can('categories')) {
      const f = el('form', undefined, 'adm-card adm-form');
      f.append(el('h3', 'Adicionar nova categoria'));
      const row = el('div', undefined, 'adm-inline');
      const inp = Object.assign(el('input'), { required: true, maxLength: 60, placeholder: 'Nome da categoria…' });
      const desc = Object.assign(el('input'), { maxLength: 240, placeholder: 'Descrição da categoria (opcional)…' });
      const thms = Object.assign(el('input'), { maxLength: 240, placeholder: 'Temas iniciais separados por vírgula…' });
      const add = Object.assign(el('button', 'Criar categoria', 'adm-btn is-primary'), { type: 'submit' });
      row.append(inp, desc, thms, add);
      f.append(row);
      f.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'opy_comm_cat_save', name: inp.value, description: desc.value, themes: thms.value }, 'Categoria criada.');
      };
      body.append(f);
    }

    oc.categories.forEach((cat, idx) => {
      const card = el('section', undefined, 'adm-card opy-cat-card');
      const head = el('div', undefined, 'adm-alert-head');
      const titleWrap = el('div');
      titleWrap.append(
        el('strong', `${cat.order || idx + 1}. ${cat.name}`),
        document.createTextNode(' '),
        pill(cat.active !== false ? 'Ativa' : 'Inativa', cat.active !== false ? 'is-ok' : 'is-muted'),
        document.createTextNode(' '),
        el('small', `${cat.linkedCount || 0} comunidade(s)`, 'adm-muted')
      );
      if (cat.description) titleWrap.append(el('p', cat.description, 'adm-muted'));

      const acts = el('div', undefined, 'adm-actions');
      if (can('categories')) {
        const up = btn('↑', () => act({ action: 'opy_comm_cat_reorder', id: cat.id, direction: -1 }, 'Ordem atualizada.'));
        up.disabled = idx === 0; up.setAttribute('aria-label', `Subir ${cat.name}`);
        const dn = btn('↓', () => act({ action: 'opy_comm_cat_reorder', id: cat.id, direction: 1 }, 'Ordem atualizada.'));
        dn.disabled = idx === oc.categories.length - 1; dn.setAttribute('aria-label', `Descer ${cat.name}`);
        acts.append(
          up, dn,
          btn('Editar', () => openCatEditModal(cat)),
          btn(cat.active !== false ? 'Desativar' : 'Ativar', () => act({ action: 'opy_comm_cat_toggle', id: cat.id }, 'Categoria atualizada.')),
          btn('Excluir', async () => {
            if (cat.linkedCount > 0) {
              toast(`Não é possível excluir: há ${cat.linkedCount} comunidade(s) vinculada(s). Desative ou reclassifique antes.`, 'error');
              return;
            }
            const r = await ask({ title: `Excluir categoria "${cat.name}"`, confirm: 'Excluir categoria', danger: true, needReason: false });
            if (r) await act({ action: 'opy_comm_cat_delete', id: cat.id, reason: r.reason || 'Exclusão administrativa' }, 'Categoria excluída.');
          }, 'is-danger-ghost')
        );
      }
      head.append(titleWrap, acts);
      card.append(head);

      const tlist = el('div', undefined, 'opy-theme-chips');
      (cat.themes || []).forEach(th => {
        const chip = el('span', undefined, 'opy-theme-chip' + (th.active === false ? ' is-off' : ''));
        chip.append(el('span', th.name));
        if (can('categories')) {
          const ed = btn('✎', () => openThemeEditModal(cat, th), 'opy-mini-btn'); ed.setAttribute('aria-label', 'Editar tema ' + th.name);
          const tg = btn(th.active === false ? 'Ativar' : 'Ocultar', () => act({ action: 'opy_comm_theme_save', categoryId: cat.id, themeId: th.id, toggle: true }, 'Tema atualizado.'), 'opy-mini-btn');
          const rm = btn('×', () => act({ action: 'opy_comm_theme_save', categoryId: cat.id, themeId: th.id, remove: true }, 'Tema removido.'), 'opy-mini-btn'); rm.setAttribute('aria-label', 'Excluir tema ' + th.name);
          chip.append(ed, tg, rm);
        }
        tlist.append(chip);
      });
      if (!tlist.children.length) tlist.append(el('span', 'Nenhum tema associado.', 'adm-muted'));
      card.append(tlist);

      if (can('categories')) {
        const tf = el('form', undefined, 'adm-inline');
        const ti = Object.assign(el('input'), { required: true, maxLength: 60, placeholder: 'Novo tema para ' + cat.name + '…' });
        const tb = Object.assign(el('button', '+ Tema', 'adm-btn'), { type: 'submit' });
        tf.append(ti, tb);
        tf.onsubmit = async e => {
          e.preventDefault();
          await act({ action: 'opy_comm_theme_save', categoryId: cat.id, name: ti.value }, 'Tema adicionado.');
        };
        card.append(tf);
      }
      body.append(card);
    });
  }

  /* ===================== 8. DENÚNCIAS E AVALIAÇÃO (§16.6) ===================== */
  function renderDenuncias() {
    body.append(el('h2', `Denúncias e avaliação administrativa (${oc.reports.length})`));
    body.append(el('p', 'A denúncia não gera suspensão automática. Toda medida exige análise prévia, justificativa obrigatória e registro no histórico administrativo.', 'adm-alert'));

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-rep-q', type: 'search', value: repQuery, placeholder: 'Buscar comunidade, denunciante ou motivo…' });
    qIn.oninput = () => { repQuery = qIn.value; redrawKeepFocus('opy-comm-rep-q'); };
    const stSel = el('select');
    [
      ['', 'Todas as denúncias'],
      ['aberta', 'Abertas'],
      ['em_analise', 'Em análise / observação'],
      ['encaminhar_superior', 'Encaminhadas p/ análise superior'],
      ['advertencia', 'Advertência aplicada'],
      ['suspensa', 'Suspensa'],
      ['arquivada', 'Arquivadas']
    ].forEach(([v, l]) => stSel.append(new Option(l, v)));
    stSel.value = repStatus; stSel.onchange = () => { repStatus = stSel.value; render(); };
    bar.append(qIn, stSel);
    body.append(bar);

    const q = repQuery.trim().toLowerCase();
    const list = (oc.reports || []).filter(r => {
      if (repStatus && r.status !== repStatus) return false;
      if (q && !`${r.communityName} ${r.reporterName} ${r.reason} ${r.details}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) { body.append(el('p', 'Nenhuma denúncia registrada neste filtro.', 'adm-empty')); return; }
    list.forEach(r => {
      const [lbl, cls] = REPORT_LABELS[r.status] || [r.status || 'Aberta', 'is-warn'];
      const card = el('article', undefined, 'adm-alert' + (r.status === 'arquivada' ? ' is-closed' : ''));
      const head = el('div', undefined, 'adm-alert-head');
      head.append(pill(lbl, cls), el('strong', `${r.communityName} · ${r.reason}`), el('small', fmtDate(r.createdAt), 'adm-muted'));
      card.append(head);

      const meta = el('p');
      meta.append('Responsável: ', personLink(r.owner?.name || '—', r.owner?.key || ''), ' · Denunciante: ', personLink(r.reporterName, r.reporterKey), ` · Histórico: ${r.communityReportsCount || 1} denúncia(s) / ${r.communityWarningsCount || 0} advertência(s)`);
      card.append(meta);
      if (r.details) card.append(el('p', 'Descrição da ocorrência: ' + r.details));
      if (r.relatedPost) card.append(el('blockquote', `Publicação relacionada (${r.relatedPost.author} · ${fmtDate(r.relatedPost.createdAt)}): "${r.relatedPost.text}"`));
      if (r.resolutionNote) card.append(el('p', `Última decisão (${r.resolvedBy} · ${fmtDate(r.resolvedAt)}): ${r.resolutionNote}`, 'adm-muted'));

      if (r.history?.length) {
        const ul = el('ol', undefined, 'adm-log');
        r.history.forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.decision} por ${h.byName} — ${h.note}`)));
        card.append(ul);
      }

      if (can('reports') && r.status !== 'arquivada') {
        const acts = el('div', undefined, 'adm-actions');
        const askDec = (decision, title, danger = false, needDays = false) => async () => {
          const a = await ask({ title: `${title} — ${r.communityName}`, confirm: 'Registrar decisão', danger, needDays, allowForever: needDays, needReason: true });
          if (a) await act({ action: 'opy_comm_report_decide', reportId: r.id, decision, days: a.days, reason: a.reason }, 'Avaliação registrada.');
        };
        acts.append(
          btn('Registrar observação', askDec('observacao', 'Registrar observação administrativa')),
          btn('Solicitar esclarecimento', askDec('esclarecimento', 'Solicitar esclarecimento ao responsável')),
          btn('Advertir responsável', askDec('advertencia', 'Advertir responsável pela comunidade', true), 'is-danger-ghost'),
          btn('Solicitar correção', askDec('correcao', 'Determinar correções na comunidade')),
          btn('Medida administrativa', askDec('medida_administrativa', 'Determinar medida administrativa')),
          btn('Encaminhar superior', askDec('encaminhar_superior', 'Encaminhar caso grave para análise superior', true)),
          btn('Arquivar denúncia', askDec('arquivar', 'Arquivar denúncia com justificativa'))
        );
        if (can('suspend') && !r.communitySuspended) {
          acts.append(btn('Suspender comunidade', askDec('suspender', 'Suspender comunidade após avaliação', true, true), 'is-danger'));
        }
        if (can('suspend') && r.communitySuspended) {
          acts.append(btn('Reativar comunidade', async () => {
            const a = await ask({ title: `Reativar "${r.communityName}"`, confirm: 'Reativar', needReason: false });
            if (a) await act({ action: 'opy_comm_reactivate', communityId: r.communityId, reason: a.reason || 'Reativação após análise' }, 'Comunidade reativada.');
          }, 'is-primary'));
        }
        card.append(acts);
      }
      body.append(card);
    });
  }

  /* ===================== 9. ESTATÍSTICAS E RELATÓRIOS (§16.7) ===================== */
  function renderEstatisticas() {
    if (!can('stats')) { body.append(el('p', 'Sem permissão para consultar estatísticas e relatórios.', 'adm-empty')); return; }
    const periodBar = el('div', undefined, 'adm-actions');
    const pLabels = { day: 'Dia (24h)', week: 'Semana (7d)', month: 'Mês (30d)', year: 'Ano (365d)', all: 'Todo o período' };
    Object.entries(pLabels).forEach(([k, lbl]) => {
      periodBar.append(btn(lbl, () => { statPeriod = k; render(); }, statPeriod === k ? 'is-primary' : ''));
    });

    const st = oc.stats?.periods?.[statPeriod] || oc.stats || {};
    periodBar.append(btn('Exportar relatório CSV', () => {
      const esc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const rows = [
        ['Indicador', `Valor (${pLabels[statPeriod]})`],
        ['Total de comunidades cadastradas', st.total ?? o.total],
        ['Comunidades ativas', st.activeCount ?? o.activeCount],
        ['Comunidades suspensas', st.suspendedCount ?? o.suspendedCount],
        ['Públicas', st.publicCount ?? o.publicCount],
        ['Privadas', st.privateCount ?? o.privateCount],
        ['Solicitações recebidas no período', st.requestsReceived ?? 0],
        ['Aprovadas no período', st.requestsApproved ?? 0],
        ['Recusadas no período', st.requestsRejected ?? 0],
        ['Total de participantes', st.totalMembers ?? o.totalMembers],
        ['Novos participantes no período', st.newMembers ?? 0],
        ['Denúncias recebidas no período', st.reportsReceived ?? 0],
        ['Denúncias analisadas no período', st.reportsAnalyzed ?? 0]
      ];
      const csv = '\uFEFF' + rows.map(r => r.map(esc).join(',')).join('\r\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = `comunidades-relatorio-${statPeriod}.csv`;
      document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
      toast('Relatório CSV exportado.');
    }));
    body.append(periodBar);

    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Comunidades cadastradas', st.total ?? 0, `${st.newCommunities ?? 0} novas em ${pLabels[statPeriod]}`),
      kpi('Ativas / Suspensas', `${st.activeCount ?? 0} / ${st.suspendedCount ?? 0}`),
      kpi('Públicas / Privadas', `${st.publicCount ?? 0} / ${st.privateCount ?? 0}`),
      kpi('Solicitações recebidas', st.requestsReceived ?? 0, `${st.requestsApproved ?? 0} aprovadas · ${st.requestsRejected ?? 0} recusadas`),
      kpi('Participantes', st.totalMembers ?? 0, `+${st.newMembers ?? 0} novos no período`),
      kpi('Denúncias (rec. / anal.)', `${st.reportsReceived ?? 0} / ${st.reportsAnalyzed ?? 0}`, `${st.reportsOpen ?? 0} pendentes`)
    );
    body.append(grid);

    const chartCard = el('section', undefined, 'adm-card');
    chartCard.append(el('h3', `Crescimento de comunidades (${pLabels[statPeriod]})`));
    const series = st.series || [];
    const maxC = Math.max(1, ...series.map(x => x.newComms || 0));
    const ch = el('div', undefined, 'pg-chart');
    ch.setAttribute('role', 'img');
    ch.setAttribute('aria-label', 'Gráfico de novas comunidades');
    series.forEach(x => {
      const sp = el('span');
      sp.style.setProperty('--h', Math.round(((x.newComms || 0) / maxC) * 100) + '%');
      sp.title = `${fmtDay(x.day)}: ${x.newComms || 0} comunidade(s), ${x.reportsCount || 0} denúncia(s)`;
      ch.append(sp);
    });
    chartCard.append(ch);
    body.append(chartCard);

    const two = el('div', undefined, 'adm-two');
    const c1 = el('section', undefined, 'adm-card');
    c1.append(el('h3', 'Distribuição por categorias e temas'));
    c1.append((st.categoriesDistribution || []).length
      ? table(['Categoria', 'Comunidades'], st.categoriesDistribution.map(x => [x.name, String(x.count)]))
      : el('p', 'Sem dados no período.', 'adm-empty'));
    if ((st.themesDistribution || []).length) {
      c1.append(el('h4', 'Temas mais utilizados'));
      c1.append(table(['Categoria · Tema', 'Comunidades'], st.themesDistribution.map(x => [x.name, String(x.count)])));
    }

    const c2 = el('section', undefined, 'adm-card');
    c2.append(el('h3', 'Comunidades com maior participação'));
    c2.append((st.topByMembers || []).length
      ? table(['Comunidade', 'Participantes', 'Publicações'], st.topByMembers.map(x => [x.name, String(x.membersCount), String(x.postsCount)]))
      : el('p', 'Sem dados.', 'adm-empty'));
    c2.append(el('h4', 'Maior número de publicações'));
    c2.append((st.topByPosts || []).length
      ? table(['Comunidade', 'Publicações', 'Visualizações'], st.topByPosts.map(x => [x.name, String(x.postsCount), String(x.totalViews)]))
      : el('p', 'Sem dados.', 'adm-empty'));
    two.append(c1, c2);
    body.append(two);
  }

  /* ===================== 10. EQUIPE E PERMISSÕES (§16.8) ===================== */
  function openTeamMemberDialog(existing) {
    const t = oc.team;
    if (!t) return;
    const d = el('dialog', undefined, 'adm-dialog opy-team-dialog');
    const form = el('form'); form.method = 'dialog';
    form.append(el('h3', existing ? 'Editar integrante: ' + existing.name : 'Adicionar administrador ou moderador central'));
    form.append(el('p', 'Cada integrante recebe apenas as permissões concedidas pela administração responsável. Bloqueio administrativo não afeta a conta pessoal.', 'adm-muted'));

    let userSel = null, userInput = null;
    if (!existing) {
      const l = el('label', 'Usuário autorizado já cadastrado no Etnias');
      if (t.candidates?.length) {
        userSel = el('select');
        t.candidates.forEach(c => userSel.append(new Option(`${c.name} (@${c.username || 'sem-user'})`, c.id)));
        l.append(userSel);
      } else {
        userInput = Object.assign(el('input'), { placeholder: '@usuario', required: true });
        l.append(userInput);
      }
      form.append(l);
    }

    const lLvl = el('label', 'Nível de acesso');
    const lvl = el('select');
    t.levels.forEach(lv => lvl.append(new Option(`${lv.label} — ${lv.description}`, lv.id)));
    lvl.value = existing ? existing.level : 'moderator';
    lLvl.append(lvl);

    const lRole = el('label', 'Função / papel no módulo Comunidades');
    const roleTitle = Object.assign(el('input'), { maxLength: 80, value: existing?.roleTitle || '', placeholder: 'Ex.: Moderador Central de Comunidades' });
    lRole.append(roleTitle);
    form.append(lLvl, lRole);

    const checkboxes = new Map();
    const permsBox = el('div', undefined, 'opy-perms-box');
    const sortedGroups = [...(t.permissionGroups || [])].sort((a, b) => (b.id === 'communities' ? 1 : 0) - (a.id === 'communities' ? 1 : 0));
    sortedGroups.forEach(grp => {
      const fs = el('fieldset', undefined, 'opy-perm-group');
      fs.append(el('legend', grp.label));
      grp.items.forEach(item => {
        const lb = el('label', undefined, 'opy-perm-item');
        const cb = Object.assign(el('input'), { type: 'checkbox', checked: existing ? !!existing.perms[item.id] : !!t.presets[lvl.value]?.[item.id] });
        if (!can('teamGrantPerms')) cb.disabled = true;
        checkboxes.set(item.id, cb);
        lb.append(cb, el('span', item.label));
        fs.append(lb);
      });
      permsBox.append(fs);
    });
    lvl.onchange = () => {
      const preset = t.presets[lvl.value] || {};
      for (const [pid, cb] of checkboxes) cb.checked = !!preset[pid];
    };
    const note = Object.assign(el('textarea'), { maxLength: 300, rows: 2, value: existing?.note || '', placeholder: 'Observação administrativa…' });
    form.append(permsBox, el('label', 'Observação / justificativa'), note);

    const row = el('div', undefined, 'adm-dialog-actions');
    row.append(btn('Cancelar', () => d.close()), Object.assign(el('button', existing ? 'Salvar permissões' : 'Adicionar integrante', 'adm-btn is-primary'), { type: 'submit' }));
    form.append(row);
    form.onsubmit = async e => {
      e.preventDefault();
      const base = t.presets[lvl.value] || {};
      const overrides = {};
      for (const [pid, cb] of checkboxes) if (cb.checked !== !!base[pid]) overrides[pid] = cb.checked;
      const payload = existing
        ? { action: 'admin_team_update', accountId: existing.accountId, level: lvl.value, roleTitle: roleTitle.value, overrides, note: note.value, reason: note.value }
        : { action: 'admin_team_add', ...(userSel ? { accountId: userSel.value } : { username: userInput.value }), level: lvl.value, status: 'ativo', roleTitle: roleTitle.value, overrides, note: note.value };
      d.close();
      await act(payload, existing ? 'Permissões da equipe atualizadas.' : 'Integrante adicionado.');
    };
    d.addEventListener('close', () => d.remove());
    d.append(form); document.body.append(d); d.showModal();
  }

  function renderEquipe() {
    body.append(el('h2', 'Equipe e permissões centrais de Comunidades (§16.8)'));
    const t = oc.team;
    if (!t) { body.append(el('p', 'Sem permissão para consultar dados da equipe.', 'adm-empty')); return; }

    const top = el('div', undefined, 'adm-actions');
    [['integrantes', 'Administradores e moderadores'], ['matriz', 'Matriz de permissões (Comunidades)'], ['atividades', 'Atividades da equipe']].forEach(([k, l]) => {
      top.append(btn(l, () => { teamSub = k; render(); }, teamSub === k ? 'is-primary' : ''));
    });
    if (can('teamAdd')) top.append(btn('+ Adicionar integrante', () => openTeamMemberDialog(null), 'is-primary'));
    body.append(top);

    if (teamSub === 'matriz') {
      const grp = t.communitiesGroup || (t.permissionGroups || []).find(g => g.id === 'communities');
      if (!grp) return;
      body.append(table(['Permissão em Comunidades', ...t.levels.map(l => l.label)], grp.items.map(it => [
        it.label,
        ...t.levels.map(l => t.presets[l.id]?.[it.id] ? '✓' : '—')
      ])));
      return;
    }

    if (teamSub === 'atividades') {
      t.members.forEach(m => {
        const s = el('section', undefined, 'adm-card opy-cat-card');
        s.append(el('h3', `${m.name} (${m.levelLabel}) — ${m.history.length} ação(ões)`));
        if (!m.history.length) s.append(el('p', 'Nenhuma atividade registrada.', 'adm-muted'));
        else {
          const ul = el('ol', undefined, 'adm-log');
          m.history.slice(0, 12).forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action}${h.target ? ' · ' + h.target : ''}${h.reason ? ' — ' + h.reason : ''}`)));
          s.append(ul);
        }
        body.append(s);
      });
      return;
    }

    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-team-q', type: 'search', value: teamQuery, placeholder: 'Buscar integrante por nome ou @…' });
    qIn.oninput = () => { teamQuery = qIn.value; redrawKeepFocus('opy-comm-team-q'); };
    const lvSel = el('select'); lvSel.append(new Option('Todos os níveis', ''));
    t.levels.forEach(l => lvSel.append(new Option(l.label, l.id)));
    lvSel.value = teamLvlFilter; lvSel.onchange = () => { teamLvlFilter = lvSel.value; render(); };
    const stSel = el('select');
    [['', 'Todas situações'], ['ativo', 'Ativos'], ['bloqueado', 'Suspensos/Bloqueados']].forEach(([v, l]) => stSel.append(new Option(l, v)));
    stSel.value = teamStFilter; stSel.onchange = () => { teamStFilter = stSel.value; render(); };
    bar.append(qIn, lvSel, stSel);
    body.append(bar);

    const q = teamQuery.trim().toLowerCase();
    const list = t.members.filter(m =>
      (!teamLvlFilter || m.level === teamLvlFilter) &&
      (!teamStFilter || m.status === teamStFilter) &&
      (!q || `${m.name} ${m.username} ${m.roleTitle}`.toLowerCase().includes(q))
    );
    const commPermIds = (t.communitiesGroup?.items || []).map(x => x.id);
    body.append(table(['Integrante', 'Nível', 'Permissões Comunidades', 'Último acesso', 'Situação', 'Ações'], list.map(m => {
      const enabledComm = commPermIds.filter(pid => !!m.perms?.[pid]).length;
      const acts = el('div', undefined, 'adm-actions');
      const isSelf = m.userKey === data.viewer?.key;
      if (!m.envAdmin && !isSelf) {
        if (can('teamEditLevel') || can('teamGrantPerms')) acts.append(btn('Configurar permissões', () => openTeamMemberDialog(m)));
        if (m.status === 'bloqueado' && can('teamReactivate')) {
          acts.append(btn('Reativar acesso', async () => {
            const r = await ask({ title: 'Reativar acesso de ' + m.name, confirm: 'Reativar', needReason: false });
            if (r) act({ action: 'admin_team_reactivate', accountId: m.accountId, reason: r.reason || 'Reativação administrativa' }, 'Acesso reativado.');
          }, 'is-primary'));
        } else if (m.status !== 'bloqueado' && can('teamBlock')) {
          acts.append(btn('Suspender / Revogar', async () => {
            const r = await ask({ title: 'Suspender/revogar acesso administrativo de ' + m.name, help: 'Histórico de auditoria permanece preservado (§16.10).', confirm: 'Revogar acesso', danger: true, needReason: true });
            if (r) act({ action: 'admin_team_block', accountId: m.accountId, reason: r.reason }, 'Acesso revogado.');
          }, 'is-danger-ghost'));
        }
      } else {
        acts.append(pill(m.envAdmin ? 'Servidor' : 'Você', 'is-muted'));
      }
      return [
        personLink(m.name, m.userKey),
        m.levelLabel,
        `${enabledComm}/${commPermIds.length || 12} em Comunidades`,
        m.lastAccessAt ? fmtDate(m.lastAccessAt) : '—',
        pill(m.status === 'bloqueado' ? 'Suspenso' : 'Ativo', m.status === 'bloqueado' ? 'is-danger' : 'is-ok'),
        acts
      ];
    })));
  }

  /* ===================== 11. CONFIGURAÇÕES GERAIS (§16.9 + PARIDADE OPY PÁGINAS/BLOGS) ===================== */
  function renderConfiguracoes() {
    body.append(el('h2', 'Configurações gerais de OPY Comunidades (§16.9)'));
    const s = oc.settings || {};
    const canEdit = can('settings');
    const f = el('form', undefined, 'adm-form opy-cfg-grid');
    const ctrls = {};

    const mkSec = (title) => {
      const fs = el('fieldset', undefined, 'adm-card opy-cfg-block');
      fs.append(el('legend', title));
      f.append(fs);
      return fs;
    };
    const chk = (sec, key, label) => {
      const l = el('label', undefined, 'opy-perm-item');
      const cb = Object.assign(el('input'), { type: 'checkbox', checked: !!s[key], disabled: !canEdit });
      ctrls[key] = cb;
      l.append(cb, el('span', label));
      sec.append(l);
    };
    const num = (sec, key, label, min, max) => {
      const l = el('label', label);
      const inp = Object.assign(el('input'), { type: 'number', min, max, value: String(s[key] ?? min), disabled: !canEdit });
      ctrls[key] = inp;
      l.append(inp);
      sec.append(l);
    };
    const txt = (sec, key, label, rows = 2, max = 600) => {
      const l = el('label', label);
      const ta = Object.assign(el('textarea'), { rows, maxLength: max, value: s[key] || '', disabled: !canEdit });
      ctrls[key] = ta;
      l.append(ta);
      sec.append(l);
    };

    const s1 = mkSec('1. Configurações gerais');
    chk(s1, 'moduleEnabled', 'Módulo Comunidades habilitado para novas criações');
    num(s1, 'maxCommunitiesTotal', 'Capacidade máxima global de comunidades', 10, 50000);
    txt(s1, 'institutionalNote', 'Descrição institucional do módulo', 2, 400);

    const s2 = mkSec('2. Regras de criação');
    num(s2, 'maxCommunitiesPerUser', 'Limite de comunidades criadas por usuário', 1, 100);
    num(s2, 'minNameLength', 'Tamanho mínimo do nome da comunidade', 2, 15);
    chk(s2, 'requireDescription', 'Exigir finalidade e descrição na criação');

    const s3 = mkSec('3. Critérios de aprovação');
    chk(s3, 'requireApproval', 'Exigir aprovação administrativa central antes de publicar');
    chk(s3, 'autoApproveAdmins', 'Permitir que administradores criem comunidades já aprovadas');
    num(s3, 'approvalSlaDays', 'Prazo de referência para análise (dias)', 1, 60);
    txt(s3, 'approvalGuidelines', 'Critérios de aprovação da equipe central', 3, 600);

    const s4 = mkSec('4. Categorias e temas');
    chk(s4, 'requireActiveCategory', 'Exigir categoria ativa cadastrada pela administração');
    chk(s4, 'allowCustomTheme', 'Permitir informar tema complementar');

    const s5 = mkSec('5. Privacidade e acesso');
    chk(s5, 'allowPrivateCommunities', 'Permitir criação de comunidades privadas');
    chk(s5, 'defaultRequireJoinApproval', 'Exigir aprovação de entrada por padrão em novas comunidades');
    chk(s5, 'allowInviteLinks', 'Permitir links de convite nas comunidades');
    chk(s5, 'allowGuestRead', 'Permitir visualização pública conforme política geral do portal');

    const s6 = mkSec('6. Publicações e interações');
    const lPm = el('label', 'Regra padrão de quem publica em novas comunidades');
    const pmSel = el('select'); pmSel.disabled = !canEdit;
    pmSel.append(new Option('Aberta a todos os participantes', 'open'), new Option('Somente equipe e moderação', 'staff'));
    pmSel.value = s.defaultPostingMode || 'open';
    ctrls.defaultPostingMode = pmSel; lPm.append(pmSel); s6.append(lPm);
    chk(s6, 'allowCommentsDefault', 'Permitir comentários por padrão nas publicações');
    chk(s6, 'allowShareToFeed', 'Exibir publicações públicas de comunidades no Feed geral');
    chk(s6, 'allowPrivatePostsInPublic', 'Permitir publicações restritas a membros em comunidades públicas');
    num(s6, 'maxPostsPerCommunity', 'Limite técnico de publicações por comunidade', 10, 50000);

    const s7 = mkSec('7. Participantes e convites');
    chk(s7, 'allowMemberInvitesDefault', 'Permitir convites feitos por participantes por padrão');
    num(s7, 'maxInviteLinksPerCommunity', 'Limite de links de convite ativos por comunidade', 1, 50);

    const s8 = mkSec('8. Moderação e diretrizes');
    chk(s8, 'allowInternalModerators', 'Permitir nomeação e convite de moderadores internos (§24–35)');
    num(s8, 'maxModeratorsPerCommunity', 'Limite de moderadores por comunidade', 1, 100);
    chk(s8, 'requireModerationReason', 'Exigir justificativa em advertências e suspensões');
    txt(s8, 'editorialGuidelines', 'Diretrizes editoriais e comunitárias', 3, 1200);
    txt(s8, 'reportRules', 'Regras de denúncia, advertência, bloqueio e suspensão', 3, 1200);

    const s9 = mkSec('9. Notificações');
    chk(s9, 'notifyApprovalDecisions', 'Notificar responsável sobre aprovação, correções e recusa');
    chk(s9, 'notifyAdminMeasures', 'Notificar responsável sobre medidas administrativas e suspensões');

    const s10 = mkSec('10. Estatísticas');
    chk(s10, 'trackVisits', 'Registrar contadores diários de visualização nas comunidades');
    num(s10, 'statsRetentionDays', 'Janela de retenção histórica (dias)', 30, 1825);

    const s11 = mkSec('11. Segurança, auditoria e autonomia (§16.11)');
    s11.append(el('p', 'Proteção permanente: denúncias nunca geram suspensão automática e todas as alterações ficam registradas no histórico administrativo.', 'adm-muted'));
    chk(s11, 'requireAuditJustification', 'Exigir justificativa nas decisões administrativas');
    txt(s11, 'autonomyPolicyText', 'Diretriz de autonomia e supervisão', 3, 500);

    if (canEdit) {
      const saveBar = el('div', undefined, 'adm-actions');
      const sv = Object.assign(el('button', 'Salvar configurações gerais', 'adm-btn is-primary'), { type: 'submit' });
      saveBar.append(sv);
      f.append(saveBar);
      f.onsubmit = async e => {
        e.preventDefault();
        const payload = { action: 'opy_comm_settings_save' };
        Object.entries(ctrls).forEach(([k, ctrl]) => {
          payload[k] = ctrl.type === 'checkbox' ? ctrl.checked : ctrl.type === 'number' ? Number(ctrl.value) : ctrl.value;
        });
        await act(payload, 'Configurações gerais de Comunidades salvas.');
      };
    }
    body.append(f);
  }

  /* ===================== 12. HISTÓRICO ADMINISTRATIVO (§16.10) ===================== */
  function renderHistorico() {
    body.append(el('h2', 'Histórico administrativo de Comunidades (§16.10)'));
    body.append(el('p', 'Os registros de auditoria permanecem preservados mesmo que um administrador tenha suas permissões revogadas.', 'adm-muted'));

    const allAudit = oc.audit || [];
    const bar = el('div', undefined, 'opy-adm-filters');
    const qIn = Object.assign(el('input'), { id: 'opy-comm-aud-q', type: 'search', value: audQuery, placeholder: 'Buscar ação, justificativa ou resultado…' });
    qIn.oninput = () => { audQuery = qIn.value; redrawKeepFocus('opy-comm-aud-q'); };

    const admSel = el('select'); admSel.append(new Option('Todos os administradores', ''));
    [...new Set(allAudit.map(l => l.byName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).forEach(n => admSel.append(new Option(n, n)));
    admSel.value = audAdmin; admSel.onchange = () => { audAdmin = admSel.value; render(); };

    const commSel = el('select'); commSel.append(new Option('Todas as comunidades / alvos', ''));
    [...new Set(allAudit.map(l => l.targetName).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')).forEach(n => commSel.append(new Option(n, n)));
    commSel.value = audComm; commSel.onchange = () => { audComm = commSel.value; render(); };

    const tpSel = el('select'); tpSel.append(new Option('Todos os tipos de operação', ''));
    Object.entries(OP_TYPE_LABELS).forEach(([v, l]) => tpSel.append(new Option(l, v)));
    tpSel.value = audType; tpSel.onchange = () => { audType = tpSel.value; render(); };

    const perSel = el('select');
    [['all', 'Todo o período'], ['1', 'Últimas 24h'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias']].forEach(([v, l]) => perSel.append(new Option(l, v)));
    perSel.value = audPeriod; perSel.onchange = () => { audPeriod = perSel.value; render(); };

    bar.append(qIn, admSel, commSel, tpSel, perSel);
    body.append(bar);

    const minAt = audPeriod !== 'all' ? Date.now() - Number(audPeriod) * 864e5 : 0;
    const q = audQuery.trim().toLowerCase();
    const list = allAudit.filter(l => {
      if (audAdmin && l.byName !== audAdmin) return false;
      if (audComm && l.targetName !== audComm) return false;
      if (audType && (l.operationType || 'geral') !== audType) return false;
      if (minAt && (l.at || 0) < minAt) return false;
      if (q && !`${l.byName} ${l.action} ${l.targetName} ${l.reason} ${l.before} ${l.after} ${l.result}`.toLowerCase().includes(q)) return false;
      return true;
    });

    if (!list.length) { body.append(el('p', 'Nenhuma operação encontrada para este filtro.', 'adm-empty')); return; }
    body.append(table(
      ['Data / hora', 'Administrador', 'Tipo', 'Ação executada', 'Comunidade / Alvo', 'Antes → Depois', 'Justificativa', 'Resultado'],
      list.map(l => [
        fmtDate(l.at),
        l.byName || 'Sistema',
        OP_TYPE_LABELS[l.operationType] || l.operationType || 'Geral',
        l.action,
        l.targetName || '—',
        (l.before || l.after) ? `${l.before || '—'} → ${l.after || '—'}` : '—',
        l.reason || '—',
        l.result || l.decision || 'Concluído'
      ])
    ));
  }

  const map = {
    visao: renderOverview,
    solicitacoes: renderSolicitacoes,
    gerenciamento: renderGerenciamento,
    publicacoes: renderPublicacoes,
    suspensoes: renderSuspensoes,
    responsaveis: renderResponsaveis,
    categorias: renderCategorias,
    denuncias: renderDenuncias,
    estatisticas: renderEstatisticas,
    equipe: renderEquipe,
    configuracoes: renderConfiguracoes,
    historico: renderHistorico
  };
  (map[sub] || renderOverview)();
  return root;
};
})();
