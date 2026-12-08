(() => {
'use strict';
// Painel Administrativo Central — OPY Páginas v1.2 (Parte II §2.1–§2.15).
// Renderizado dentro da aba #opy-paginas do Centro de Gestão (/admin/).
let sub = 'visao';
let selectedRequestId = '';
let reqFilterStatus = '';
let reqFilterCat = '';
let reqFilterPeriod = '';
let reqQuery = '';
let pageQuery = '';
let pageFilterCat = '';
let pageFilterStatus = '';
let pageFilterPeriod = '';
let teamQuery = '';
let teamFilterLevel = '';
let teamFilterStatus = '';
let teamViewMode = 'membros'; // membros | niveis | permissoes | historico

const SUBTABS = [
  ['visao', 'Visão geral'],
  ['solicitacoes', 'Solicitações'],
  ['cadastradas', 'Páginas cadastradas'],
  ['categorias', 'Categorias e temas'],
  ['denuncias', 'Denúncias'],
  ['suspensoes', 'Suspensões'],
  ['estatisticas', 'Estatísticas'],
  ['equipe', 'Equipe e Permissões'],
  ['historico', 'Histórico administrativo'],
  ['configuracoes', 'Configurações']
];

const STATUS_KIND = {
  rascunho: 'is-muted',
  aguardando_aprovacao: 'is-warn',
  em_analise: 'is-warn',
  correcao_solicitada: 'is-warn',
  aprovada: 'is-ok',
  rejeitada: 'is-danger'
};

const REPORT_LABELS = {
  aberta: ['Aberta', 'is-danger'],
  info_solicitada: ['Info solicitada', 'is-warn'],
  encaminhada: ['Encaminhada', 'is-warn'],
  orientacao: ['Orientação emitida', 'is-ok'],
  advertencia: ['Advertência aplicada', 'is-danger'],
  suspensa: ['Página suspensa', 'is-danger'],
  arquivada: ['Arquivada', 'is-muted']
};

window.OpyAdminPagesView = function renderOpyPages(ctx) {
  const { data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render } = ctx;
  const op = data.opyPages;
  const perms = data.perms || {};
  const can = p => data.level === 'superadmin' || !!perms[p];

  const root = el('div', undefined, 'opy-adm');
  if (!op) { root.append(el('p', 'Dados do OPY Páginas indisponíveis.', 'adm-empty')); return root; }

  // Submenu horizontal dos 10 itens do OPY Páginas (§2.2)
  const subnav = el('nav', undefined, 'opy-adm-subnav');
  subnav.setAttribute('aria-label', 'Menu do OPY Páginas');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; if (id !== 'solicitacoes') selectedRequestId = ''; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'solicitacoes' && op.overview.pending) b.append(el('span', String(op.overview.pending), 'adm-count'));
    if (id === 'denuncias' && op.overview.pendingReports) b.append(el('span', String(op.overview.pendingReports), 'adm-count'));
    if (id === 'suspensoes' && op.overview.suspended) b.append(el('span', String(op.overview.suspended), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function redrawKeepingFocus() {
    const ae = document.activeElement;
    const focusInfo = ae && ['opy-req-q', 'opy-page-q', 'opy-team-q'].includes(ae.id)
      ? { id: ae.id, start: ae.selectionStart, end: ae.selectionEnd } : null;
    render();
    if (focusInfo) {
      requestAnimationFrame(() => {
        const next = document.getElementById(focusInfo.id);
        if (next) {
          next.focus();
          if (typeof focusInfo.start === 'number') try { next.setSelectionRange(focusInfo.start, focusInfo.end); } catch {}
        }
      });
    }
  }

  function kpi(title, value, note) {
    const c = el('section', undefined, 'adm-kpi');
    c.append(el('h3', title), el('p', String(value), 'adm-kpi-value'));
    if (note) c.append(el('p', note, 'adm-muted'));
    return c;
  }

  function statusBadge(p) {
    if (p.blocked) return pill('Bloqueada', 'is-danger');
    if (p.suspended) return pill(p.suspended.until ? 'Suspensa até ' + fmtDay(p.suspended.until) : 'Suspensa', 'is-danger');
    return pill(p.statusLabel || p.status, STATUS_KIND[p.status] || '');
  }

  /* ================= 1. VISÃO GERAL (§2.3) ================= */
  function renderOverview() {
    const o = op.overview;
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Total de páginas', o.total, `${o.newLast7d} em 7 dias · ${o.newLast30d} em 30 dias`),
      kpi('Aguardando aprovação', o.pending, o.correctionRequested ? `${o.correctionRequested} em correção solicitada` : 'Fila de análise'),
      kpi('Aprovadas e ativas', o.approvedActive),
      kpi('Recusadas', o.rejected),
      kpi('Suspensas / bloqueadas', o.suspended),
      kpi('Denúncias pendentes', o.pendingReports),
      kpi('Publicações em páginas', op.stats.totalPosts, `${op.stats.totalInteractions} interações`),
      kpi('Equipe administrativa', op.team.members.filter(m => m.status === 'ativo').length, 'integrantes ativos')
    );
    body.append(grid);

    const two = el('div', undefined, 'adm-two');
    const pendingCard = el('section', undefined, 'adm-card');
    pendingCard.append(el('h3', 'Últimas solicitações pendentes'));
    const pend = op.requests.filter(r => ['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(r.status)).slice(0, 5);
    if (!pend.length) pendingCard.append(el('p', 'Nenhuma solicitação pendente no momento.', 'adm-empty'));
    else pend.forEach(p => {
      const a = el('article', undefined, 'adm-alert');
      const h = el('div', undefined, 'adm-alert-head');
      h.append(el('strong', p.name), statusBadge(p), el('small', fmtDate(p.submittedAt), 'adm-muted'));
      a.append(h, el('p', `${p.category}${p.theme ? ' · ' + p.theme : ''} · por ${p.owner.name}`, 'adm-muted'));
      const acts = el('div', undefined, 'adm-actions');
      acts.append(btn('Analisar solicitação', () => { sub = 'solicitacoes'; selectedRequestId = p.id; render(); }, 'is-primary'));
      a.append(acts);
      pendingCard.append(a);
    });

    const actCard = el('section', undefined, 'adm-card');
    actCard.append(el('h3', 'Atividades administrativas recentes'));
    if (!op.recentActivity.length) actCard.append(el('p', 'Nenhuma atividade registrada ainda.', 'adm-empty'));
    else {
      const ul = el('ol', undefined, 'adm-log');
      op.recentActivity.forEach(l => {
        const li = el('li');
        li.append(el('strong', l.action), document.createTextNode(l.target ? ' · ' + l.target : ''), el('small', `${l.byName} · ${fmtDate(l.at)}`, 'adm-muted'));
        if (l.reason) li.append(el('p', l.reason));
        ul.append(li);
      });
      actCard.append(ul);
    }
    two.append(pendingCard, actCard);
    body.append(two);
  }

  /* ================= 2. SOLICITAÇÕES + TELA DE ANÁLISE (§2.4, §2.12–2.13) ================= */
  function renderRequestDetail(p) {
    const top = el('div', undefined, 'adm-actions');
    top.append(btn('← Voltar à lista de solicitações', () => { selectedRequestId = ''; render(); }));
    if (p.status === 'aguardando_aprovacao' && can('pages_view')) {
      top.append(btn('Marcar como Em análise', () => act({ action: 'opy_page_start_review', pageId: p.id }, 'Solicitação marcada como Em análise.')));
    }
    body.append(top);

    const grid = el('div', undefined, 'opy-req-grid');
    const left = el('div', undefined, 'opy-req-col');
    const right = el('div', undefined, 'opy-req-col');

    const block = (title, pairs) => {
      const s = el('section', undefined, 'adm-card opy-req-block');
      s.append(el('h3', title));
      const dl = el('dl', undefined, 'opy-dl');
      for (const [k, v] of pairs) {
        const d = el('div');
        d.append(el('dt', k));
        const dd = el('dd');
        if (v instanceof Node) dd.append(v); else dd.textContent = v || '—';
        d.append(dd); dl.append(d);
      }
      s.append(dl);
      return s;
    };

    // Bloco A — Identificação da página
    left.append(block('Bloco A — Identificação da página', [
      ['Nome informado', p.name],
      ['Situação atual', statusBadge(p)],
      ['Categoria', p.category],
      ['Tema', p.theme || '—'],
      ['Bio / apresentação', p.tagline || '—'],
      ['Campo Sobre', p.about || '—'],
      ['Descrição detalhada / projeto', p.project || '—'],
      ['Modo comercial (Loja)', p.shopEnabled ? 'Habilitado' : 'Não habilitado']
    ]));

    // Bloco B — Responsável pela página
    left.append(block('Bloco B — Responsável pela página', [
      ['Nome do responsável', personLink(p.owner.name, p.owner.key)],
      ['Usuário no Etnias', p.owner.username ? '@' + p.owner.username : '—'],
      ['Cadastro na rede', fmtDate(p.owner.createdAt)],
      ['E-mail da conta', p.owner.email || '—'],
      ['Telefone da conta', p.owner.phone || '—']
    ]));

    // Bloco C — Atividade e finalidade
    left.append(block('Bloco C — Atividade e finalidade', [
      ['Tipo de atividade', p.activityType || p.category],
      ['Finalidade da página', p.purpose || p.about || '—'],
      ['Informações adicionais', p.extraInfo || '—'],
      ['Parecer do analista', p.analystNote || 'Nenhum parecer registrado']
    ]));

    // Bloco D — Contatos e presença digital
    const socList = Object.entries(p.socials || {}).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(' · ');
    left.append(block('Bloco D — Contatos e presença digital', [
      ['Site externo', p.website || '—'],
      ['Redes sociais', socList || '—'],
      ['E-mail de contato', p.email || '—'],
      ['Telefone', p.phone || '—'],
      ['WhatsApp', p.whatsapp || '—'],
      ['Localização / Cidade', [p.city, p.location].filter(Boolean).join(' · ') || '—']
    ]));

    // Bloco E — Pré-visualização visual fiel da página (§2.13.2)
    const prevSec = el('section', undefined, 'adm-card opy-req-block');
    prevSec.append(el('h3', 'Bloco E — Pré-visualização da página'));
    const prev = el('div', undefined, 'opy-page-preview');
    const cover = el('div', undefined, 'opy-prev-cover');
    if (p.cover) cover.append(Object.assign(el('img'), { src: p.cover, alt: 'Capa' }));
    const phead = el('div', undefined, 'opy-prev-head');
    const pav = el('div', undefined, 'opy-prev-av');
    if (p.avatar) pav.append(Object.assign(el('img'), { src: p.avatar, alt: p.name }));
    else pav.textContent = (p.name || 'P').slice(0, 1).toUpperCase();
    const pmeta = el('div');
    pmeta.append(el('strong', p.name), el('small', [p.category, p.theme, p.city].filter(Boolean).join(' · '), 'adm-muted'));
    phead.append(pav, pmeta);
    prev.append(cover, phead);
    if (p.tagline) prev.append(el('p', p.tagline, 'opy-prev-bio'));
    if (p.about) prev.append(el('p', p.about.slice(0, 260), 'adm-muted'));
    prevSec.append(prev);

    // Painel de decisão administrativa (§2.13.3)
    const decSec = el('section', undefined, 'adm-card opy-req-block');
    decSec.append(el('h3', 'Ações administrativas'));
    if (p.correctionNote) decSec.append(el('p', 'Última correção solicitada: ' + p.correctionNote, 'adm-alert'));
    if (p.rejectedReason) decSec.append(el('p', 'Motivo da rejeição: ' + p.rejectedReason, 'adm-alert'));
    const decRow = el('div', undefined, 'adm-actions');
    if (can('pages_approve') && p.status !== 'aprovada') {
      decRow.append(btn('Aprovar página', async () => {
        const r = await ask({ title: 'Aprovar página "' + p.name + '"', help: 'A página será ativada imediatamente, ficará visível publicamente e o solicitante receberá notificação.', confirm: 'Aprovar e ativar' });
        if (r) { await act({ action: 'opy_page_approve', pageId: p.id, reason: r.reason }, 'Página aprovada e ativada!'); selectedRequestId = ''; }
      }, 'is-primary'));
    }
    if (can('pages_request_correction') && p.status !== 'aprovada') {
      decRow.append(btn('Solicitar correção', async () => {
        const r = await ask({ title: 'Solicitar correção em "' + p.name + '"', help: 'Escreva claramente o que o responsável precisa ajustar. Ele poderá editar e reenviar para a fila.', confirm: 'Enviar pedido de correção' });
        if (r) await act({ action: 'opy_page_request_correction', pageId: p.id, message: r.reason }, 'Correção solicitada ao responsável.');
      }));
    }
    if (can('pages_reject') && p.status !== 'rejeitada') {
      decRow.append(btn('Rejeitar solicitação', async () => {
        const r = await ask({ title: 'Rejeitar "' + p.name + '"', help: 'A justificativa é obrigatória, fica registrada no histórico e é enviada ao solicitante.', confirm: 'Rejeitar', danger: true });
        if (r) { await act({ action: 'opy_page_reject', pageId: p.id, reason: r.reason }, 'Solicitação rejeitada.'); selectedRequestId = ''; }
      }, 'is-danger'));
    }
    if (can('pages_view')) {
      decRow.append(btn('Registrar parecer', async () => {
        const r = await ask({ title: 'Emitir parecer de análise', help: 'Registre recomendações ou parecer para aprovação pela administração.', confirm: 'Salvar parecer' });
        if (r) await act({ action: 'opy_page_analyst_note', pageId: p.id, note: r.reason }, 'Parecer registrado.');
      }));
    }
    if (can('pages_block')) {
      decRow.append(btn('Excluir página', async () => {
        const r = await ask({
          title: 'Excluir página "' + p.name + '"',
          help: 'Remove permanentemente a página, eventos, vagas, coletas e eventual loja vinculada (se não houver pedidos em andamento). Esta ação não pode ser desfeita e exige justificativa.',
          confirm: 'Excluir permanentemente',
          danger: true
        });
        if (r) { await act({ action: 'opy_page_delete', pageId: p.id, reason: r.reason }, 'Página excluída permanentemente.'); selectedRequestId = ''; }
      }, 'is-danger'));
    }
    if (!decRow.children.length) decRow.append(el('p', 'Seu nível de acesso permite apenas consulta desta solicitação.', 'adm-muted'));
    decSec.append(decRow);

    // Histórico da solicitação (§2.13.4)
    const histSec = el('section', undefined, 'adm-card opy-req-block');
    histSec.append(el('h3', 'Histórico da solicitação'));
    if (!p.history.length) histSec.append(el('p', 'Sem movimentações ainda.', 'adm-muted'));
    else {
      const ul = el('ol', undefined, 'adm-log');
      p.history.forEach(h => {
        const li = el('li');
        li.append(el('strong', h.action), el('small', `${h.byName} · ${fmtDate(h.at)}${h.fromStatus && h.toStatus && h.fromStatus !== h.toStatus ? ` · ${h.fromStatus} → ${h.toStatus}` : ''}`, 'adm-muted'));
        if (h.note) li.append(el('p', h.note));
        ul.append(li);
      });
      histSec.append(ul);
    }

    right.append(prevSec, decSec, histSec);
    grid.append(left, right);
    body.append(grid);
  }

  function renderRequests() {
    if (selectedRequestId) {
      const found = op.pages.find(p => p.id === selectedRequestId);
      if (found) { renderRequestDetail(found); return; }
      selectedRequestId = '';
    }
    const bar = el('div', undefined, 'adm-inline');
    const q = Object.assign(el('input'), { id: 'opy-req-q', type: 'search', placeholder: 'Buscar página ou responsável…', value: reqQuery });
    q.oninput = () => { reqQuery = q.value; redrawKeepingFocus(); };
    const st = el('select');
    for (const [v, l] of [['', 'Todas as situações'], ['aguardando_aprovacao', 'Aguardando aprovação'], ['em_analise', 'Em análise'], ['correcao_solicitada', 'Correção solicitada'], ['rejeitada', 'Rejeitada']]) st.append(new Option(l, v));
    st.value = reqFilterStatus; st.onchange = () => { reqFilterStatus = st.value; render(); };
    const ct = el('select');
    ct.append(new Option('Todas as categorias', ''));
    op.categories.forEach(c => ct.append(new Option(c.name, c.name)));
    ct.value = reqFilterCat; ct.onchange = () => { reqFilterCat = ct.value; render(); };
    const per = el('select');
    for (const [v, l] of [['', 'Qualquer período'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias']]) per.append(new Option(l, v));
    per.value = reqFilterPeriod; per.onchange = () => { reqFilterPeriod = per.value; render(); };
    bar.append(q, st, ct, per);
    body.append(bar);

    const nq = reqQuery.trim().toLowerCase();
    const minReqAt = reqFilterPeriod ? Date.now() - Number(reqFilterPeriod) * 864e5 : 0;
    const list = op.requests.filter(p =>
      (!reqFilterStatus || p.status === reqFilterStatus) &&
      (!reqFilterCat || p.category === reqFilterCat) &&
      (!minReqAt || (p.submittedAt || p.createdAt) >= minReqAt) &&
      (!nq || `${p.name} ${p.owner.name} ${p.category}`.toLowerCase().includes(nq))
    );

    if (!list.length) { body.append(el('p', 'Nenhuma solicitação encontrada para este filtro.', 'adm-empty')); return; }
    body.append(table(['Página', 'Responsável', 'Categoria / Tema', 'Enviada em', 'Situação', 'Ação'], list.map(p => {
      const who = el('div'); who.append(el('strong', p.name), p.tagline ? el('small', ' · ' + p.tagline, 'adm-muted') : '');
      const pending = ['aguardando_aprovacao', 'em_analise'].includes(p.status);
      const stCell = el('div', undefined, 'adm-actions');
      stCell.append(statusBadge(p));
      if (pending) stCell.append(pill('Pendente', 'is-warn'));
      const cell = el('div', undefined, 'adm-actions');
      cell.append(btn(pending ? 'Analisar' : 'Abrir detalhes', () => { selectedRequestId = p.id; render(); }, pending ? 'is-primary' : ''));
      return [who, personLink(p.owner.name, p.owner.key), `${p.category}${p.theme ? ' / ' + p.theme : ''}`, fmtDate(p.submittedAt), stCell, cell];
    })));
  }

  /* ================= 3. PÁGINAS CADASTRADAS (§2.6) ================= */
  function openAdminEditDialog(p) {
    const d = el('dialog', undefined, 'adm-dialog');
    const form = el('form'); form.method = 'dialog';
    form.append(el('h2', 'Editar classificação administrativa: ' + p.name));
    const lCat = el('label', 'Categoria');
    const catSel = el('select');
    op.categories.filter(c => c.active !== false || c.name === p.category).forEach(c => catSel.append(new Option(c.name, c.name)));
    catSel.value = p.category;
    lCat.append(catSel);
    const lTh = el('label', 'Tema');
    const thSel = el('select');
    const syncTh = () => {
      const found = op.categories.find(c => c.name === catSel.value);
      const list = (found?.themes || []).filter(t => t.active !== false).map(t => t.name);
      thSel.replaceChildren(new Option('Sem tema específico', ''), ...list.map(t => new Option(t, t)));
      if (p.theme && list.includes(p.theme)) thSel.value = p.theme;
    };
    catSel.onchange = syncTh; syncTh();
    lTh.append(thSel);
    const lReason = el('label', 'Observação administrativa');
    const reason = Object.assign(el('textarea'), { rows: 2, maxLength: 300, placeholder: 'Motivo do ajuste administrativo…' });
    lReason.append(reason);
    const row = el('div', undefined, 'adm-dialog-actions');
    row.append(btn('Cancelar', () => d.close()), Object.assign(el('button', 'Salvar', 'adm-btn is-primary'), { type: 'submit' }));
    form.append(lCat, lTh, lReason, row);
    form.onsubmit = async e => {
      e.preventDefault(); d.close();
      await act({ action: 'opy_page_admin_edit', pageId: p.id, category: catSel.value, theme: thSel.value, reason: reason.value }, 'Classificação da página atualizada.');
    };
    d.addEventListener('close', () => d.remove());
    d.append(form); document.body.append(d); d.showModal();
  }

  function renderPages() {
    const bar = el('div', undefined, 'adm-inline');
    const q = Object.assign(el('input'), { id: 'opy-page-q', type: 'search', placeholder: 'Filtrar por nome ou responsável…', value: pageQuery });
    q.oninput = () => { pageQuery = q.value; redrawKeepingFocus(); };
    const ct = el('select'); ct.append(new Option('Todas as categorias', ''));
    op.categories.forEach(c => ct.append(new Option(c.name, c.name)));
    ct.value = pageFilterCat; ct.onchange = () => { pageFilterCat = ct.value; render(); };
    const st = el('select');
    for (const [v, l] of [['', 'Todas as situações'], ['aprovada', 'Aprovadas'], ['aguardando_aprovacao', 'Aguardando'], ['suspensa', 'Suspensas/Bloqueadas'], ['rejeitada', 'Rejeitadas']]) st.append(new Option(l, v));
    st.value = pageFilterStatus; st.onchange = () => { pageFilterStatus = st.value; render(); };
    const per = el('select');
    for (const [v, l] of [['', 'Qualquer período'], ['7', 'Últimos 7 dias'], ['30', 'Últimos 30 dias'], ['90', 'Últimos 90 dias']]) per.append(new Option(l, v));
    per.value = pageFilterPeriod; per.onchange = () => { pageFilterPeriod = per.value; render(); };
    bar.append(q, ct, st, per);
    body.append(bar);

    const nq = pageQuery.trim().toLowerCase();
    const minPageAt = pageFilterPeriod ? Date.now() - Number(pageFilterPeriod) * 864e5 : 0;
    const list = op.pages.filter(p =>
      (!pageFilterCat || p.category === pageFilterCat) &&
      (!pageFilterStatus || (pageFilterStatus === 'suspensa' ? (p.suspended || p.blocked) : p.status === pageFilterStatus)) &&
      (!minPageAt || p.createdAt >= minPageAt) &&
      (!nq || `${p.name} ${p.owner.name} ${p.category} ${p.theme}`.toLowerCase().includes(nq))
    );
    if (!list.length) { body.append(el('p', 'Nenhuma página encontrada.', 'adm-empty')); return; }

    body.append(table(['Página', 'Responsável', 'Categoria', 'Criação', 'Situação', 'Seguidores', 'Acessos (30d)', 'Ações'], list.map(p => {
      const link = el('a', p.name); link.href = '/paginas/?p=' + encodeURIComponent(p.id);
      const acts = el('div', undefined, 'adm-actions');
      acts.append(btn('Detalhes', () => { sub = 'solicitacoes'; selectedRequestId = p.id; render(); }));
      if (can('pages_edit_admin')) acts.append(btn('Editar categoria', () => openAdminEditDialog(p)));
      if (p.blocked && can('pages_unblock')) acts.append(btn('Desbloquear', async () => { const r = await ask({ title: 'Desbloquear ' + p.name, confirm: 'Desbloquear' }); if (r) act({ action: 'opy_page_unblock', pageId: p.id, reason: r.reason }, 'Página desbloqueada.'); }));
      else if (!p.blocked && can('pages_block')) acts.append(btn('Bloquear', async () => { const r = await ask({ title: 'Bloquear ' + p.name, help: 'Exige justificativa registrada no histórico.', confirm: 'Bloquear', danger: true }); if (r) act({ action: 'opy_page_block', pageId: p.id, reason: r.reason }, 'Página bloqueada.'); }, 'is-danger-ghost'));
      if (p.suspended && can('pages_unsuspend')) acts.append(btn('Reativar', async () => { const r = await ask({ title: 'Encerrar suspensão de ' + p.name, confirm: 'Reativar' }); if (r) act({ action: 'opy_page_unsuspend', pageId: p.id, reason: r.reason }, 'Suspensão encerrada.'); }));
      else if (!p.suspended && can('pages_suspend')) acts.append(btn('Suspender', async () => { const r = await ask({ title: 'Suspender ' + p.name, needDays: true, allowForever: true, confirm: 'Suspender', danger: true }); if (r) act({ action: 'opy_page_suspend', pageId: p.id, days: r.days, reason: r.reason }, 'Página suspensa.'); }, 'is-danger-ghost'));
      if (can('pages_block')) acts.append(btn('Excluir', async () => {
        const r = await ask({
          title: 'Excluir página "' + p.name + '"',
          help: 'Remove permanentemente a página, eventos, vagas, coletas e eventual loja vinculada (se não houver pedidos em andamento). Esta ação não pode ser desfeita e exige justificativa.',
          confirm: 'Excluir permanentemente',
          danger: true
        });
        if (r) act({ action: 'opy_page_delete', pageId: p.id, reason: r.reason }, 'Página excluída permanentemente.');
      }, 'is-danger-ghost'));
      return [link, personLink(p.owner.name, p.owner.key), `${p.category}${p.theme ? ' · ' + p.theme : ''}`, fmtDay(p.createdAt), statusBadge(p), p.followers, p.viewsMonth, acts];
    })));
  }

  /* ================= 4. CATEGORIAS E TEMAS (§2.5) ================= */
  function renderCategories() {
    if (can('categories_create')) {
      const f = el('form', undefined, 'adm-card adm-form');
      f.append(el('h3', 'Adicionar nova categoria'));
      const row = el('div', undefined, 'adm-inline');
      const name = Object.assign(el('input'), { placeholder: 'Nome da categoria (ex.: Turismo comunitário)', maxLength: 60, required: true });
      const themes = Object.assign(el('input'), { placeholder: 'Temas iniciais separados por vírgula (opcional)', maxLength: 240 });
      const save = Object.assign(el('button', 'Criar categoria', 'adm-btn is-primary'), { type: 'submit' });
      row.append(name, themes, save);
      f.append(row);
      f.onsubmit = e => { e.preventDefault(); act({ action: 'opy_cat_save', name: name.value, themes: themes.value }, 'Categoria criada.'); };
      body.append(f);
    }

    op.categories.forEach(cat => {
      const card = el('section', undefined, 'adm-card opy-cat-card');
      const head = el('div', undefined, 'adm-alert-head');
      head.append(el('strong', cat.name), pill(cat.active !== false ? 'Ativa' : 'Inativa', cat.active !== false ? 'is-ok' : 'is-muted'));
      const acts = el('div', undefined, 'adm-actions');
      if (can('categories_edit')) {
        acts.append(btn('Renomear', async () => {
          const next = window.prompt('Novo nome para a categoria:', cat.name);
          if (next && next.trim() && next.trim() !== cat.name) act({ action: 'opy_cat_save', id: cat.id, name: next.trim() }, 'Categoria renomeada.');
        }));
      }
      if (can('categories_toggle')) {
        acts.append(btn(cat.active !== false ? 'Desativar' : 'Ativar', () => act({ action: 'opy_cat_toggle', id: cat.id }, 'Situação da categoria atualizada.')));
      }
      card.append(head, acts);

      const tlist = el('div', undefined, 'opy-theme-chips');
      (cat.themes || []).forEach(th => {
        const chip = el('span', undefined, 'opy-theme-chip' + (th.active === false ? ' is-off' : ''));
        chip.append(el('span', th.name));
        if (can('themes_manage')) {
          const ed = btn('✎', () => {
            const next = window.prompt('Editar tema:', th.name);
            if (next && next.trim()) act({ action: 'opy_theme_save', categoryId: cat.id, themeId: th.id, name: next.trim() }, 'Tema atualizado.');
          }, 'opy-mini-btn');
          const tg = btn(th.active === false ? 'Ativar' : '×', () => act({ action: 'opy_theme_save', categoryId: cat.id, themeId: th.id, toggle: true }, 'Tema atualizado.'), 'opy-mini-btn');
          chip.append(ed, tg);
        }
        tlist.append(chip);
      });
      if (!tlist.children.length) tlist.append(el('span', 'Nenhum tema associado ainda.', 'adm-muted'));
      card.append(tlist);

      if (can('themes_manage')) {
        const tf = el('form', undefined, 'adm-inline');
        const ti = Object.assign(el('input'), { placeholder: 'Novo tema para ' + cat.name, maxLength: 60, required: true });
        const tb = Object.assign(el('button', '+ Tema', 'adm-btn'), { type: 'submit' });
        tf.append(ti, tb);
        tf.onsubmit = e => { e.preventDefault(); act({ action: 'opy_theme_save', categoryId: cat.id, name: ti.value }, 'Tema adicionado.'); };
        card.append(tf);
      }
      body.append(card);
    });
  }

  /* ================= 5. DENÚNCIAS (§2.7) ================= */
  function renderReports() {
    if (!op.reports.length) { body.append(el('p', 'Nenhuma denúncia de página registrada.', 'adm-empty')); return; }
    op.reports.forEach(r => {
      const [lbl, kind] = REPORT_LABELS[r.status] || [r.status, ''];
      const card = el('article', undefined, 'adm-alert' + (r.status === 'arquivada' ? ' is-closed' : ''));
      const head = el('div', undefined, 'adm-alert-head');
      head.append(pill(lbl, kind), el('strong', r.pageName), el('small', fmtDate(r.createdAt), 'adm-muted'));
      card.append(head);
      const meta = el('p'); meta.append('Denunciante: ', personLink(r.reporterName, r.reporterKey), ' · Motivo: ', el('strong', r.reason));
      card.append(meta);
      if (r.details) card.append(el('blockquote', r.details));
      if (r.resolutionNote) card.append(el('p', `Decisão (${r.resolvedBy} · ${fmtDate(r.resolvedAt)}): ${r.resolutionNote}`, 'adm-muted'));

      const row = el('div', undefined, 'adm-actions');
      const decide = (decision, title, help, danger = false, needDays = false) => async () => {
        const res = await ask({ title, help, confirm: 'Registrar decisão', danger, needDays, allowForever: needDays });
        if (res) act({ action: 'opy_page_report_decide', reportId: r.id, decision, reason: res.reason, days: res.days }, 'Decisão registrada.');
      };
      if (can('reports_analyze')) {
        row.append(
          btn('Arquivar', decide('arquivar', 'Arquivar denúncia', 'Sem irregularidade identificada.')),
          btn('Solicitar info', decide('solicitar_info', 'Solicitar informações adicionais', 'Descreva o que precisa ser esclarecido.')),
          btn('Emitir orientação', decide('orientar', 'Emitir orientação ao responsável', 'A orientação será enviada ao responsável pela página.'))
        );
      }
      if (can('pages_warn')) row.append(btn('Aplicar advertência', decide('advertir', 'Aplicar advertência à página', 'A advertência fica no histórico da página e notifica o responsável.', true), 'is-danger-ghost'));
      if (can('pages_suspend')) row.append(btn('Suspender página', decide('suspender', 'Suspender página denunciada', 'A página sai do ar temporariamente conforme o prazo escolhido.', true, true), 'is-danger'));
      if (can('reports_escalate')) row.append(btn('Encaminhar', decide('encaminhar', 'Encaminhar para análise superior', 'Descreva os pontos para revisão da administração.')));
      card.append(row);
      body.append(card);
    });
  }

  /* ================= 6. SUSPENSÕES (§2.8) ================= */
  function renderSuspensions() {
    if (!op.suspensions.length) { body.append(el('p', 'Nenhuma página suspensa ou bloqueada.', 'adm-empty')); return; }
    op.suspensions.forEach(p => {
      const card = el('section', undefined, 'adm-alert' + (!p.suspended && !p.blocked ? ' is-closed' : ''));
      const head = el('div', undefined, 'adm-alert-head');
      head.append(el('strong', p.name), statusBadge(p), el('small', 'Responsável: ' + p.owner.name, 'adm-muted'));
      card.append(head);
      if (p.suspended) card.append(el('p', `Suspensão: ${p.suspended.reason} · Aplicada em ${fmtDate(p.suspended.at)}${p.suspended.until ? ' · Até ' + fmtDate(p.suspended.until) : ' · Sem prazo definido'}`));
      if (p.blocked) card.append(el('p', `Bloqueio: ${p.blocked.reason} · Em ${fmtDate(p.blocked.at)} por ${p.blocked.by}`));
      const acts = el('div', undefined, 'adm-actions');
      if (p.suspended && can('pages_unsuspend')) {
        acts.append(btn('Restabelecer página', async () => { const r = await ask({ title: 'Restabelecer ' + p.name, confirm: 'Restabelecer' }); if (r) act({ action: 'opy_page_unsuspend', pageId: p.id, reason: r.reason }, 'Página restabelecida.'); }, 'is-primary'));
      }
      if (p.blocked && can('pages_unblock')) {
        acts.append(btn('Desbloquear página', async () => { const r = await ask({ title: 'Desbloquear ' + p.name, confirm: 'Desbloquear' }); if (r) act({ action: 'opy_page_unblock', pageId: p.id, reason: r.reason }, 'Página desbloqueada.'); }, 'is-primary'));
      }
      card.append(acts);
      if (p.suspensionHistory.length) {
        const ul = el('ol', undefined, 'adm-log');
        p.suspensionHistory.slice().reverse().forEach(h => {
          const li = el('li');
          li.append(el('strong', h.type.toUpperCase()), el('small', ` · ${h.by} · ${fmtDate(h.at)}`, 'adm-muted'), el('p', h.reason));
          ul.append(li);
        });
        card.append(ul);
      }
      body.append(card);
    });
  }

  /* ================= 7. ESTATÍSTICAS GERAIS (§2.9) ================= */
  function renderStats() {
    if (!can('stats_view')) { body.append(el('p', 'Sem permissão para consultar estatísticas gerais.', 'adm-empty')); return; }
    const s = op.stats;
    if (can('data_export')) {
      const expBar = el('div', undefined, 'adm-actions');
      expBar.append(btn('Exportar relatório CSV', () => {
        const csvEsc = v => '"' + String(v ?? '').replace(/"/g, '""') + '"';
        const rows = [['Página', 'Responsável', 'Categoria', 'Tema', 'Situação', 'Seguidores', 'Posts', 'Interações', 'Acessos 30d', 'Criada em']];
        op.pages.forEach(p => rows.push([p.name, p.owner.name, p.category, p.theme, p.statusLabel, p.followers, p.postsCount, p.interactions, p.viewsMonth, fmtDay(p.createdAt)]));
        const csv = '\uFEFF' + rows.map(r => r.map(csvEsc).join(',')).join('\r\n');
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = 'opy-paginas-estatisticas.csv';
        document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
        toast('Relatório CSV exportado.');
      }));
      body.append(expBar);
    }
    const g = el('div', undefined, 'adm-kpis');
    g.append(
      kpi('Total de páginas', s.total),
      kpi('Novas (7 / 30 dias)', `${s.newLast7d} / ${s.newLast30d}`),
      kpi('Ativas / Inativas', `${s.activeCount} / ${s.inactiveCount}`),
      kpi('Publicações e interações', s.totalPosts, `${s.totalInteractions} reações, comentários e compartilhamentos`)
    );
    body.append(g);

    const evCard = el('section', undefined, 'adm-card');
    evCard.append(el('h3', 'Evolução de novas páginas (últimos 14 dias)'));
    const series = s.evolution14d || [];
    const maxEv = Math.max(1, ...series.map(x => x.count));
    const chart = el('div', undefined, 'pg-chart');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', 'Evolução de novas páginas nos últimos 14 dias');
    series.forEach(x => {
      const b = el('span');
      b.style.setProperty('--h', Math.round(x.count / maxEv * 100) + '%');
      b.title = fmtDay(x.day) + ': ' + x.count + ' página(s)';
      chart.append(b);
    });
    evCard.append(chart);
    body.append(evCard);

    const two = el('div', undefined, 'adm-two');
    const c1 = el('section', undefined, 'adm-card');
    c1.append(el('h3', 'Categorias mais utilizadas'));
    c1.append(s.topCategories.length ? table(['Categoria', 'Páginas'], s.topCategories.map(x => [x.name, x.count])) : el('p', 'Sem dados ainda.', 'adm-empty'));
    const c2 = el('section', undefined, 'adm-card');
    c2.append(el('h3', 'Páginas mais acessadas (30 dias)'));
    c2.append(s.topAccessed.length ? table(['Página', 'Acessos', 'Seguidores', 'Posts'], s.topAccessed.map(x => { const a = el('a', x.name); a.href = '/paginas/?p=' + encodeURIComponent(x.id); return [a, x.viewsMonth, x.followers, x.postsCount]; })) : el('p', 'Sem acessos registrados ainda.', 'adm-empty'));
    two.append(c1, c2);
    body.append(two);
  }

  /* ================= 8. EQUIPE E PERMISSÕES — RBAC 5 NÍVEIS (§2.14–2.15) ================= */
  function openMemberDialog(existing) {
    const t = op.team;
    const d = el('dialog', undefined, 'adm-dialog opy-team-dialog');
    const form = el('form'); form.method = 'dialog';
    form.append(el('h2', existing ? 'Editar integrante: ' + existing.name : 'Adicionar integrante à equipe administrativa'));
    form.append(el('p', 'O acesso administrativo é vinculado à conta do usuário no Etnias. O bloqueio administrativo não afeta a conta pessoal na rede.', 'adm-muted'));

    let userSel = null, userInput = null;
    if (!existing) {
      const l = el('label', 'Usuário já cadastrado no Etnias');
      if (t.candidates.length) {
        userSel = el('select');
        t.candidates.forEach(c => userSel.append(new Option(`${c.name} (@${c.username || 'sem-user'})`, c.id)));
        l.append(userSel);
      } else {
        userInput = Object.assign(el('input'), { placeholder: '@usuario', required: true });
        l.append(userInput);
      }
      form.append(l);
    }

    const lLvl = el('label', 'Nível administrativo');
    const lvl = el('select');
    t.levels.forEach(lv => lvl.append(new Option(`${lv.label} — ${lv.description}`, lv.id)));
    lvl.value = existing ? existing.level : 'analyst';
    lLvl.append(lvl);

    const lRole = el('label', 'Função ou responsabilidade');
    const roleTitle = Object.assign(el('input'), { maxLength: 80, value: existing?.roleTitle || '', placeholder: 'Ex.: Analista de Páginas Culturais' });
    lRole.append(roleTitle);

    let initStatusSel = null;
    if (!existing) {
      const lSt = el('label', 'Situação inicial do acesso');
      initStatusSel = el('select');
      initStatusSel.append(new Option('Ativo imediatamente', 'ativo'), new Option('Convite pendente', 'convite'));
      lSt.append(initStatusSel);
      form.append(lLvl, lRole, lSt);
    } else {
      form.append(lLvl, lRole);
    }

    const lNote = el('label', existing ? 'Justificativa / observação interna' : 'Observação interna (opcional)');
    const note = Object.assign(el('textarea'), { maxLength: 300, rows: 2, value: existing?.note || '' });
    lNote.append(note);

    // Matriz de permissões individuais por grupos A–E (§2.15.5)
    const permsBox = el('div', undefined, 'opy-perms-box');
    const checkboxes = new Map();
    const applyPreset = lvId => {
      const preset = t.presets[lvId] || {};
      for (const [pid, cb] of checkboxes) cb.checked = !!preset[pid];
    };
    t.permissionGroups.forEach(grp => {
      const fs = el('fieldset', undefined, 'opy-perm-group');
      fs.append(el('legend', grp.label));
      grp.items.forEach(item => {
        const lb = el('label', undefined, 'opy-perm-item');
        const cb = Object.assign(el('input'), { type: 'checkbox', checked: existing ? !!existing.perms[item.id] : !!t.presets[lvl.value]?.[item.id] });
        if (!can('team_grant_permissions')) cb.disabled = true;
        checkboxes.set(item.id, cb);
        lb.append(cb, el('span', item.label));
        fs.append(lb);
      });
      permsBox.append(fs);
    });
    lvl.onchange = () => applyPreset(lvl.value);
    form.append(permsBox, lNote);

    const row = el('div', undefined, 'adm-dialog-actions');
    const cancel = btn('Cancelar', () => d.close());
    const save = Object.assign(el('button', existing ? 'Salvar alterações' : 'Cadastrar integrante', 'adm-btn is-primary'), { type: 'submit' });
    row.append(cancel, save);
    form.append(row);

    form.onsubmit = async e => {
      e.preventDefault();
      const base = t.presets[lvl.value] || {};
      const overrides = {};
      for (const [pid, cb] of checkboxes) if (cb.checked !== !!base[pid]) overrides[pid] = cb.checked;
      const payload = existing
        ? { action: 'admin_team_update', accountId: existing.accountId, level: lvl.value, roleTitle: roleTitle.value, overrides, note: note.value, reason: note.value }
        : { action: 'admin_team_add', ...(userSel ? { accountId: userSel.value } : { username: userInput.value }), level: lvl.value, status: initStatusSel?.value || 'ativo', roleTitle: roleTitle.value, overrides, note: note.value };
      d.close();
      await act(payload, existing ? 'Integrante atualizado.' : 'Integrante adicionado à equipe.');
    };

    d.addEventListener('close', () => d.remove());
    d.append(form); document.body.append(d); d.showModal();
  }

  function renderTeam() {
    if (!can('team_view')) { body.append(el('p', 'Sem permissão para visualizar a equipe administrativa.', 'adm-empty')); return; }
    const t = op.team;

    const topBar = el('div', undefined, 'adm-actions');
    for (const [k, l] of [['membros', 'Administradores e colaboradores'], ['niveis', 'Níveis de acesso'], ['permissoes', 'Permissões individuais'], ['historico', 'Histórico individual']]) {
      const b = btn(l, () => { teamViewMode = k; render(); }, teamViewMode === k ? 'is-primary' : '');
      topBar.append(b);
    }
    if (can('team_add')) topBar.append(btn('+ Adicionar integrante', () => openMemberDialog(null), 'is-primary'));
    body.append(topBar);

    if (teamViewMode === 'niveis') {
      body.append(table(['Nível', 'Função', 'Poderes principais'], t.levels.map((lv, idx) => [String(idx + 1), el('strong', lv.label), lv.description])));
      return;
    }

    if (teamViewMode === 'permissoes') {
      const headers = ['Permissão', ...t.levels.map(l => l.label)];
      const rows = [];
      t.permissionGroups.forEach(g => {
        g.items.forEach(it => {
          rows.push([`${g.label.split('.')[0]}. ${it.label}`, ...t.levels.map(l => t.presets[l.id]?.[it.id] ? '✓' : '—')]);
        });
      });
      body.append(table(headers, rows));
      return;
    }

    if (teamViewMode === 'historico') {
      t.members.forEach(m => {
        const s = el('section', undefined, 'adm-card opy-cat-card');
        s.append(el('h3', `${m.name} (${m.levelLabel}) — ${m.history.length} ação(ões)`));
        if (!m.history.length) s.append(el('p', 'Nenhuma ação registrada por este integrante.', 'adm-muted'));
        else {
          const ul = el('ol', undefined, 'adm-log');
          m.history.slice(0, 10).forEach(h => {
            const li = el('li');
            li.append(el('strong', h.action), document.createTextNode(h.target ? ' · ' + h.target : ''), el('small', fmtDate(h.at), 'adm-muted'));
            if (h.reason) li.append(el('p', h.reason));
            ul.append(li);
          });
          s.append(ul);
        }
        body.append(s);
      });
      return;
    }

    // Lista de integrantes (§2.15.2)
    const bar = el('div', undefined, 'adm-inline');
    const q = Object.assign(el('input'), { id: 'opy-team-q', type: 'search', placeholder: 'Buscar integrante por nome ou @…', value: teamQuery });
    q.oninput = () => { teamQuery = q.value; redrawKeepingFocus(); };
    const lv = el('select'); lv.append(new Option('Todos os níveis', ''));
    t.levels.forEach(x => lv.append(new Option(x.label, x.id)));
    lv.value = teamFilterLevel; lv.onchange = () => { teamFilterLevel = lv.value; render(); };
    const st = el('select');
    for (const [v, l] of [['', 'Todas as situações'], ['ativo', 'Ativos'], ['bloqueado', 'Bloqueados'], ['convite', 'Convite pendente']]) st.append(new Option(l, v));
    st.value = teamFilterStatus; st.onchange = () => { teamFilterStatus = st.value; render(); };
    bar.append(q, lv, st);
    body.append(bar);

    const nq = teamQuery.trim().toLowerCase();
    const list = t.members.filter(m =>
      (!teamFilterLevel || m.level === teamFilterLevel) &&
      (!teamFilterStatus || m.status === teamFilterStatus) &&
      (!nq || `${m.name} ${m.username} ${m.roleTitle}`.toLowerCase().includes(nq))
    );

    body.append(table(['Nome', 'Usuário', 'Nível', 'Permissões', 'Cadastro', 'Último acesso', 'Situação', 'Ações'], list.map(m => {
      const acts = el('div', undefined, 'adm-actions');
      const isSelf = m.userKey === data.viewer.key;
      if (!m.envAdmin && !isSelf) {
        if (can('team_edit_level') || can('team_grant_permissions')) acts.append(btn('Editar', () => openMemberDialog(m)));
        if (m.status === 'bloqueado' && can('team_reactivate')) {
          acts.append(btn('Reativar', async () => { const r = await ask({ title: 'Reativar acesso de ' + m.name, confirm: 'Reativar' }); if (r) act({ action: 'admin_team_reactivate', accountId: m.accountId, reason: r.reason }, 'Acesso reativado.'); }, 'is-primary'));
        } else if (m.status !== 'bloqueado' && can('team_block')) {
          acts.append(btn('Bloquear', async () => { const r = await ask({ title: 'Bloquear acesso administrativo de ' + m.name, help: 'A conta pessoal no Etnias continua funcionando normalmente; apenas o acesso ao painel central é retirado.', confirm: 'Bloquear acesso', danger: true }); if (r) act({ action: 'admin_team_block', accountId: m.accountId, reason: r.reason }, 'Acesso administrativo bloqueado.'); }, 'is-danger-ghost'));
        }
      } else if (m.envAdmin) acts.append(pill('Servidor', 'is-muted'));
      else acts.append(pill('Você', 'is-muted'));
      const stPill = m.status === 'bloqueado' ? pill('Bloqueado', 'is-danger') : m.status === 'convite' ? pill('Convite', 'is-warn') : pill('Ativo', 'is-ok');
      return [
        personLink(m.name, m.userKey),
        m.username ? '@' + m.username : '—',
        m.levelLabel,
        `${m.enabledPermsCount}/${m.totalPermsCount} poderes`,
        fmtDay(m.addedAt),
        m.lastAccessAt ? fmtDate(m.lastAccessAt) : '—',
        stPill,
        acts
      ];
    })));
  }

  /* ================= 9. HISTÓRICO ADMINISTRATIVO (§2.14.4) ================= */
  function renderAudit() {
    if (!can('audit_view')) { body.append(el('p', 'Sem permissão para consultar o histórico administrativo.', 'adm-empty')); return; }
    if (!op.audit.length) { body.append(el('p', 'Nenhuma ação administrativa registrada no OPY Páginas ainda.', 'adm-empty')); return; }
    const ul = el('ol', undefined, 'adm-log');
    op.audit.forEach(l => {
      const li = el('li');
      li.append(el('strong', l.action), document.createTextNode(l.target ? ' · ' + l.target : ''), el('small', `${l.byName} · ${fmtDate(l.at)}${l.before && l.after ? ` · ${l.before} → ${l.after}` : ''}`, 'adm-muted'));
      if (l.reason) li.append(el('p', l.reason));
      ul.append(li);
    });
    body.append(ul);
  }

  /* ================= 10. CONFIGURAÇÕES GERAIS (§2.10) ================= */
  function renderSettings() {
    const s = op.settings;
    const canEditSettings = data.level === 'superadmin' || data.level === 'admin';
    const f = el('form', undefined, 'adm-card adm-form');
    f.append(el('h3', 'Regras gerais do OPY Páginas'), el('p', 'As configurações centrais definem as regras da plataforma sem substituir as configurações individuais de cada página.', 'adm-muted'));

    const chk = (label, checked) => {
      const l = el('label', undefined, 'opy-perm-item');
      const cb = Object.assign(el('input'), { type: 'checkbox', checked: !!checked, disabled: !canEditSettings });
      l.append(cb, el('span', label)); f.append(l); return cb;
    };
    const reqApp = chk('Exigir aprovação central antes de publicar novas páginas', s.requireApproval);
    const autoAdm = chk('Permitir que administradores criem páginas já aprovadas', s.autoApproveAdmins);
    const defCom = chk('Permitir comentários por padrão em novas páginas', s.allowCommentsDefault);
    const defVis = chk('Permitir publicações de visitantes por padrão em novas páginas', s.allowVisitorPostsDefault);
    const defShop = chk('Permitir modo Loja / integração com o Mercado nas páginas', s.allowShopDefault);

    const lMax = el('label', 'Limite de páginas por usuário');
    const maxInp = Object.assign(el('input'), { type: 'number', min: 1, max: 50, value: String(s.maxPagesPerUser || 5), disabled: !canEditSettings });
    lMax.append(maxInp); f.append(lMax);

    const lGuide = el('label', 'Critérios de aprovação da equipe');
    const guide = Object.assign(el('textarea'), { rows: 3, maxLength: 600, value: s.approvalGuidelines || '', disabled: !canEditSettings });
    lGuide.append(guide); f.append(lGuide);

    const lRules = el('label', 'Regras de denúncia e suspensão');
    const rules = Object.assign(el('textarea'), { rows: 3, maxLength: 600, value: s.reportRules || '', disabled: !canEditSettings });
    lRules.append(rules); f.append(lRules);

    if (canEditSettings) {
      const save = Object.assign(el('button', 'Salvar configurações gerais', 'adm-btn is-primary'), { type: 'submit' });
      f.append(save);
      f.onsubmit = e => {
        e.preventDefault();
        act({
          action: 'opy_pages_settings_save',
          requireApproval: reqApp.checked,
          autoApproveAdmins: autoAdm.checked,
          allowCommentsDefault: defCom.checked,
          allowVisitorPostsDefault: defVis.checked,
          allowShopDefault: defShop.checked,
          maxPagesPerUser: Number(maxInp.value),
          approvalGuidelines: guide.value,
          reportRules: rules.value
        }, 'Configurações gerais do OPY Páginas salvas.');
      };
    }
    body.append(f);
  }

  const map = {
    visao: renderOverview,
    solicitacoes: renderRequests,
    cadastradas: renderPages,
    categorias: renderCategories,
    denuncias: renderReports,
    suspensoes: renderSuspensions,
    estatisticas: renderStats,
    equipe: renderTeam,
    historico: renderAudit,
    configuracoes: renderSettings
  };
  (map[sub] || renderOverview)();
  return root;
};
})();
