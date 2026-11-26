(() => {
'use strict';
// Painel Administrativo Editorial — OPY Blogs v1.0 (§16–§18).
// Renderizado dentro da aba #opy-blogs da Maloca dos Caciques (/admin/), com os 15 menus do §16.1.
let sub = 'visao';
let qFilter = '';
let catFilter = '';

const SUBTABS = [
  ['visao', 'Visão geral'],
  ['blogs_todos', 'Blogs cadastrados'],
  ['blogs_pendentes', 'Blogs aguardando aprovação'],
  ['blogs_publicados', 'Blogs publicados'],
  ['artigos_todos', 'Artigos recebidos'],
  ['artigos_pendentes', 'Artigos aguardando aprovação'],
  ['artigos_publicados', 'Artigos publicados'],
  ['correcoes', 'Correções solicitadas'],
  ['recusados', 'Conteúdos recusados'],
  ['suspensos', 'Conteúdos suspensos'],
  ['autores', 'Autores cadastrados'],
  ['categorias', 'Categorias'],
  ['denuncias', 'Denúncias'],
  ['auditoria', 'Histórico e auditoria'],
  ['configuracoes', 'Configurações do módulo']
];

const STATUS_CLASS = {
  rascunho: 'is-muted',
  aguardando_aprovacao: 'is-warn',
  em_analise: 'is-warn',
  correcao_solicitada: 'is-warn',
  aprovado: 'is-ok',
  recusado: 'is-danger',
  suspenso: 'is-danger'
};

window.OpyAdminBlogsView = function renderOpyBlogsAdmin(ctx) {
  const { data, el, btn, pill, table, fmtDate, personLink, ask, act, toast, render } = ctx;
  const ob = data.opyBlogs;
  const perms = ob?.perms || {};
  const can = p => data.level === 'superadmin' || !!perms[p];

  const root = el('div', undefined, 'opy-adm');
  if (!ob) { root.append(el('p', 'Dados do módulo OPY Blogs indisponíveis.', 'adm-empty')); return root; }

  const o = ob.overview;
  const subnav = el('nav', undefined, 'opy-adm-subnav');
  subnav.setAttribute('aria-label', 'Menu administrativo de OPY Blogs');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'blogs_pendentes' && o.pendingBlogs) b.append(el('span', String(o.pendingBlogs), 'adm-count'));
    if (id === 'artigos_pendentes' && (o.pendingArticles + o.pendingRevisions)) b.append(el('span', String(o.pendingArticles + o.pendingRevisions), 'adm-count'));
    if (id === 'denuncias' && o.openReports) b.append(el('span', String(o.openReports), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function redrawKeepingFocus() {
    const ae = document.activeElement;
    const focusInfo = ae && ae.id === 'opy-blog-adm-q' ? { start: ae.selectionStart, end: ae.selectionEnd } : null;
    render();
    if (focusInfo) {
      requestAnimationFrame(() => {
        const next = document.getElementById('opy-blog-adm-q');
        if (next) { next.focus(); try { next.setSelectionRange(focusInfo.start, focusInfo.end); } catch {} }
      });
    }
  }

  function kpi(title, value, note) {
    const c = el('section', undefined, 'adm-kpi');
    c.append(el('h3', title), el('p', String(value), 'adm-kpi-value'));
    if (note) c.append(el('p', note, 'adm-muted'));
    return c;
  }

  function filterToolbar() {
    const bar = el('div', undefined, 'opy-adm-filters');
    const q = el('input'); q.id = 'opy-blog-adm-q'; q.type = 'search'; q.value = qFilter; q.placeholder = 'Buscar por título ou autor…';
    q.oninput = () => { qFilter = q.value; redrawKeepingFocus(); };
    const catSel = el('select');
    catSel.append(new Option('Todas as categorias', ''));
    ob.categories.forEach(c => catSel.append(new Option(c.name, c.name)));
    catSel.value = catFilter;
    catSel.onchange = () => { catFilter = catSel.value; render(); };
    bar.append(q, catSel);
    return bar;
  }

  function renderBlocksPreview(blocks, container) {
    for (const blk of blocks || []) {
      if (blk.type === 'heading') container.append(el('h4', blk.text));
      else if (blk.type === 'subheading') container.append(el('h5', blk.text));
      else if (blk.type === 'quote') container.append(el('blockquote', blk.text));
      else if (blk.type === 'paragraph') container.append(el('p', blk.text));
      else if (blk.type === 'image' && blk.url) {
        const im = el('img'); im.src = blk.url; im.alt = blk.caption || ''; im.className = 'adm-blog-img';
        container.append(im);
        if (blk.caption) container.append(el('small', blk.caption, 'adm-muted'));
      } else if (blk.type === 'link') {
        const a = el('a', `${blk.label || blk.url} (${blk.url})`); a.href = blk.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
        container.append(el('p', 'Link: '), a);
      }
    }
  }

  function openBlogModal(b) {
    const d = document.createElement('dialog'); d.className = 'adm-dialog opy-adm-modal';
    d.append(el('h3', `Blog: ${b.title}`), el('p', `Autor: ${b.author.name} (@${b.author.username || 'sem-user'}) · ${b.statusLabel}`, 'adm-muted'));
    if (b.cover) { const im = el('img'); im.src = b.cover; im.alt = ''; im.className = 'adm-blog-img'; d.append(im); }
    const dl = el('dl', undefined, 'adm-details');
    [
      ['Slug', b.slug],
      ['Categorias', (b.categories || []).join(', ') || '—'],
      ['Apresentação', b.description || '—'],
      ['Bio do autor', b.authorBio || b.author.bio || '—'],
      ['Artigos / Publicados', `${b.articlesCount} / ${b.publishedCount}`],
      ['Seguidores / Leituras', `${b.followersCount} / ${b.totalViews}`]
    ].forEach(([k, v]) => { const dt = el('dt', k); const dd = el('dd', v); dl.append(dt, dd); });
    d.append(dl);
    d.append(personLink(b.author.name, b.author.key));

    const acts = el('div', undefined, 'adm-actions');
    const doAction = async (action, titleAsk, danger = false, needReason = true) => {
      let reason = '';
      if (needReason) {
        const r = await ask({ title: titleAsk, confirm: 'Confirmar', danger, needReason: true });
        if (!r) return;
        reason = r.reason;
      }
      d.close();
      await act({ action, blogId: b.id, reason }, 'Ação registrada.');
    };
    if (b.status === 'aguardando_aprovacao' && can('view')) acts.append(btn('Iniciar análise', () => doAction('opy_blog_start_review', '', false, false)));
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada', 'recusado'].includes(b.status) && can('approve')) acts.append(btn('Aprovar Blog', () => doAction('opy_blog_approve', '', false, false), 'is-primary'));
    if (['aguardando_aprovacao', 'em_analise'].includes(b.status) && can('requestCorrection')) acts.append(btn('Solicitar correção', () => doAction('opy_blog_request_correction', `Solicitar correção em ${b.title}`)));
    if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(b.status) && can('reject')) acts.append(btn('Recusar Blog', () => doAction('opy_blog_reject', `Recusar Blog ${b.title}`, true), 'is-danger'));
    if (b.status === 'aprovado' && can('feature')) acts.append(btn(b.featured ? 'Remover destaque' : 'Destacar na home', () => doAction('opy_blog_feature', '', false, false)));
    if (b.status !== 'suspenso' && can('suspend')) acts.append(btn('Suspender Blog', () => doAction('opy_blog_suspend', `Suspender Blog ${b.title}`, true), 'is-danger'));
    if (b.status === 'suspenso' && can('suspend')) acts.append(btn('Reativar Blog', () => doAction('opy_blog_reactivate', '', false, false), 'is-primary'));
    acts.append(btn('Fechar', () => d.close()));
    d.append(acts);

    if (b.history?.length) {
      d.append(el('h4', 'Histórico de decisões'));
      const ul = el('ol', undefined, 'adm-log');
      b.history.forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action} (${h.byName})${h.note ? ' — ' + h.note : ''}`)));
      d.append(ul);
    }
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  function openArticleModal(a) {
    const d = document.createElement('dialog'); d.className = 'adm-dialog opy-adm-modal';
    d.append(el('h3', a.title), el('p', `Blog: ${a.blogTitle} (${a.blogStatus}) · Autor: ${a.author.name} · ${a.statusLabel}`, 'adm-muted'));
    if (a.subtitle) d.append(el('p', a.subtitle));
    if (a.cover) { const im = el('img'); im.src = a.cover; im.alt = ''; im.className = 'adm-blog-img'; d.append(im); }

    const contentBox = el('div', undefined, 'adm-blog-content');
    renderBlocksPreview(a.blocks, contentBox);
    d.append(contentBox);

    if (a.pendingRevision) {
      const revBox = el('div', undefined, 'adm-blog-revbox');
      revBox.append(el('h4', `Revisão pendente (${a.pendingRevision.status}) — ${a.pendingRevision.title}`), el('p', `Subtítulo: ${a.pendingRevision.subtitle || '—'} · Resumo: ${a.pendingRevision.summary || '—'}`, 'adm-muted'));
      if (a.pendingRevision.cover) { const im = el('img'); im.src = a.pendingRevision.cover; im.alt = ''; im.className = 'adm-blog-img'; revBox.append(im); }
      renderBlocksPreview(a.pendingRevision.blocks, revBox);
      d.append(revBox);
    }

    const acts = el('div', undefined, 'adm-actions');
    const doAct = async (action, askTitle, danger = false, needReason = true) => {
      let reason = '';
      if (needReason) {
        const r = await ask({ title: askTitle, confirm: 'Confirmar', danger, needReason: true });
        if (!r) return;
        reason = r.reason;
      }
      d.close();
      await act({ action, articleId: a.id, reason }, 'Decisão registrada.');
    };
    if (a.pendingRevision && a.pendingRevision.status !== 'rascunho') {
      if (can('approve')) acts.append(btn('Aprovar revisão', () => doAct('opy_revision_approve', '', false, false), 'is-primary'));
      if (can('requestCorrection')) acts.append(btn('Pedir ajuste na revisão', () => doAct('opy_revision_request_correction', 'Solicitar ajuste na revisão')));
      if (can('reject')) acts.append(btn('Recusar revisão', () => doAct('opy_revision_reject', 'Recusar revisão (mantém versão atual)', true), 'is-danger'));
    } else {
      if (a.status === 'aguardando_aprovacao' && can('view')) acts.append(btn('Iniciar análise', () => doAct('opy_article_start_review', '', false, false)));
      if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada', 'recusado'].includes(a.status) && can('approve')) acts.append(btn('Aprovar e publicar artigo', () => doAct('opy_article_approve', '', false, false), 'is-primary'));
      if (['aguardando_aprovacao', 'em_analise'].includes(a.status) && can('requestCorrection')) acts.append(btn('Solicitar correção', () => doAct('opy_article_request_correction', `Solicitar correção em ${a.title}`)));
      if (['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(a.status) && can('reject')) acts.append(btn('Recusar artigo', () => doAct('opy_article_reject', `Recusar artigo ${a.title}`, true), 'is-danger'));
      if (a.status === 'aprovado' && can('suspend')) acts.append(btn('Suspender artigo', () => doAct('opy_article_suspend', `Suspender artigo ${a.title}`, true), 'is-danger'));
      if (a.status === 'suspenso' && can('suspend')) acts.append(btn('Reativar artigo', () => doAct('opy_article_reactivate', '', false, false), 'is-primary'));
    }
    acts.append(btn('Fechar', () => d.close()));
    d.append(acts);

    if (a.versions?.length) {
      d.append(el('h4', `Histórico de versões (${a.versions.length})`));
      const ul = el('ol', undefined, 'adm-log');
      a.versions.forEach(v => ul.append(el('li', `v${v.version} · ${v.title} · aprovado por ${v.approvedBy || 'Equipe'} em ${fmtDate(v.approvedAt)}`)));
      d.append(ul);
    }
    if (a.history?.length) {
      d.append(el('h4', 'Histórico editorial'));
      const ul = el('ol', undefined, 'adm-log');
      a.history.slice(0, 12).forEach(h => ul.append(el('li', `${fmtDate(h.at)} · ${h.action} (${h.byName})${h.note ? ' — ' + h.note : ''}`)));
      d.append(ul);
    }
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal();
  }

  function renderBlogsList(predicate, heading) {
    const q = qFilter.trim().toLowerCase();
    const list = ob.blogs.filter(b => predicate(b) && (!catFilter || (b.categories || []).includes(catFilter)) && (!q || `${b.title} ${b.author.name} ${b.author.username}`.toLowerCase().includes(q)));
    body.append(el('h2', `${heading} (${list.length})`), filterToolbar());
    if (!list.length) { body.append(el('p', 'Nenhum Blog encontrado nesta fila.', 'adm-empty')); return; }
    body.append(table(['Blog', 'Autor', 'Categorias', 'Status', 'Artigos', 'Ações'], list.map(b => [
      b.title + (b.featured ? ' ★' : ''),
      b.author.name,
      (b.categories || []).join(', ') || '—',
      pill(b.statusLabel, STATUS_CLASS[b.status] || ''),
      `${b.publishedCount}/${b.articlesCount}`,
      btn('Analisar / Gerenciar', () => openBlogModal(b), 'is-primary')
    ])));
  }

  function renderArticlesList(predicate, heading) {
    const q = qFilter.trim().toLowerCase();
    const list = ob.articles.filter(a => predicate(a) && (!catFilter || (a.categories || []).includes(catFilter)) && (!q || `${a.title} ${a.blogTitle} ${a.author.name}`.toLowerCase().includes(q)));
    body.append(el('h2', `${heading} (${list.length})`), filterToolbar());
    if (!list.length) { body.append(el('p', 'Nenhum artigo encontrado nesta fila.', 'adm-empty')); return; }
    body.append(table(['Artigo', 'Blog', 'Autor', 'Status', 'Leituras', 'Ações'], list.map(a => [
      a.title + (a.pendingRevision ? ' (revisão)' : ''),
      a.blogTitle,
      a.author.name,
      pill(a.pendingRevision ? `Revisão: ${a.pendingRevision.status}` : a.statusLabel, STATUS_CLASS[a.pendingRevision ? a.pendingRevision.status : a.status] || ''),
      String(a.views || 0),
      btn('Ler e decidir', () => openArticleModal(a), 'is-primary')
    ])));
  }

  if (sub === 'visao') {
    const grid = el('div', undefined, 'adm-kpis');
    grid.append(
      kpi('Blogs cadastrados', o.totalBlogs, `${o.approvedBlogs} aprovados`),
      kpi('Blogs aguardando', o.pendingBlogs),
      kpi('Artigos recebidos', o.totalArticles, `${o.publishedArticles} publicados`),
      kpi('Artigos / revisões pendentes', o.pendingArticles + o.pendingRevisions, `${o.pendingRevisions} revisão(ões)`),
      kpi('Correções / recusados / suspensos', o.correctionBlogs + o.correctionArticles, `${o.rejectedBlogs + o.rejectedArticles} recusas · ${o.suspendedBlogs + o.suspendedArticles} suspensões`),
      kpi('Autores e leituras', o.authorsCount, `${o.totalViews} leituras totais`),
      kpi('Denúncias abertas', o.openReports)
    );
    body.append(grid);
  } else if (sub === 'blogs_todos') renderBlogsList(() => true, 'Todos os Blogs cadastrados');
  else if (sub === 'blogs_pendentes') renderBlogsList(b => ['aguardando_aprovacao', 'em_analise'].includes(b.status), 'Blogs aguardando aprovação');
  else if (sub === 'blogs_publicados') renderBlogsList(b => b.status === 'aprovado', 'Blogs publicados');
  else if (sub === 'artigos_todos') renderArticlesList(() => true, 'Artigos recebidos');
  else if (sub === 'artigos_pendentes') renderArticlesList(a => ['aguardando_aprovacao', 'em_analise'].includes(a.status) || (a.pendingRevision && ['aguardando_aprovacao', 'em_analise'].includes(a.pendingRevision.status)), 'Artigos e revisões aguardando aprovação');
  else if (sub === 'artigos_publicados') renderArticlesList(a => a.status === 'aprovado', 'Artigos publicados');
  else if (sub === 'correcoes') renderArticlesList(a => a.status === 'correcao_solicitada' || a.pendingRevision?.status === 'correcao_solicitada', 'Conteúdos com correção solicitada');
  else if (sub === 'recusados') {
    renderBlogsList(b => b.status === 'recusado', 'Blogs recusados');
    renderArticlesList(a => a.status === 'recusado', 'Artigos recusados');
  } else if (sub === 'suspensos') {
    renderBlogsList(b => b.status === 'suspenso', 'Blogs suspensos');
    renderArticlesList(a => a.status === 'suspenso', 'Artigos suspensos');
  } else if (sub === 'autores') {
    body.append(el('h2', `Autores cadastrados (${ob.authors.length})`));
    if (!ob.authors.length) body.append(el('p', 'Nenhum autor cadastrado ainda.', 'adm-empty'));
    else body.append(table(['Autor', 'Blog', 'Status do Blog', 'Publicados/Total', 'Leituras'], ob.authors.map(a => [
      personLink(a.name, a.key), a.blogTitle, pill(a.blogStatusLabel, STATUS_CLASS[a.blogStatus] || ''), `${a.publishedCount}/${a.articlesCount}`, String(a.totalViews)
    ])));
  } else if (sub === 'categorias') {
    body.append(el('h2', 'Categorias de OPY Blogs'));
    if (can('categories')) {
      const f = el('form', undefined, 'adm-inline');
      const inp = el('input'); inp.maxLength = 60; inp.required = true; inp.placeholder = 'Nova categoria de Blog…';
      const add = btn('Criar categoria', () => {}, 'is-primary'); add.type = 'submit';
      f.append(inp, add);
      f.onsubmit = async e => { e.preventDefault(); await act({ action: 'opy_blog_cat_save', name: inp.value }, 'Categoria criada.'); inp.value = ''; };
      body.append(f);
    }
    body.append(table(['Categoria', 'Status', 'Ações'], ob.categories.map(c => [
      c.name,
      pill(c.active !== false ? 'Ativa' : 'Inativa', c.active !== false ? 'is-ok' : 'is-muted'),
      can('categories') ? btn(c.active !== false ? 'Desativar' : 'Ativar', () => act({ action: 'opy_blog_cat_toggle', id: c.id }, 'Categoria atualizada.')) : '—'
    ])));
  } else if (sub === 'denuncias') {
    body.append(el('h2', `Denúncias (${ob.reports.length})`));
    if (!ob.reports.length) body.append(el('p', 'Nenhuma denúncia registrada.', 'adm-empty'));
    else ob.reports.forEach(r => {
      const card = el('article', undefined, 'adm-alert');
      card.append(el('strong', `${r.targetTitle} · ${r.reason}`), pill(r.status, r.status === 'aberta' ? 'is-danger' : 'is-muted'));
      if (r.details) card.append(el('p', r.details));
      card.append(el('small', `Por ${r.reporter.name} em ${fmtDate(r.createdAt)}`, 'adm-muted'));
      if (r.status === 'aberta' && can('reports')) {
        const acts = el('div', undefined, 'adm-actions');
        acts.append(
          btn('Arquivar (improcedente)', async () => act({ action: 'opy_blog_report_decide', reportId: r.id, decision: 'improcedente', reason: 'Arquivada pela moderação.' }, 'Denúncia arquivada.')),
          btn('Suspender artigo', async () => { const a = await ask({ title: 'Suspender artigo denunciado', confirm: 'Suspender', danger: true, needReason: true }); if (a) act({ action: 'opy_blog_report_decide', reportId: r.id, decision: 'suspender_artigo', reason: a.reason }, 'Artigo suspenso.'); }, 'is-danger'),
          btn('Suspender Blog', async () => { const a = await ask({ title: 'Suspender Blog denunciado', confirm: 'Suspender', danger: true, needReason: true }); if (a) act({ action: 'opy_blog_report_decide', reportId: r.id, decision: 'suspender_blog', reason: a.reason }, 'Blog suspenso.'); }, 'is-danger')
        );
        card.append(acts);
      }
      body.append(card);
    });
  } else if (sub === 'auditoria') {
    body.append(el('h2', 'Histórico e auditoria editorial'));
    if (!ob.audit.length) body.append(el('p', 'Nenhuma decisão editorial registrada ainda.', 'adm-empty'));
    else body.append(table(['Data', 'Administrador', 'Ação', 'Alvo', 'Justificativa'], ob.audit.map(l => [
      fmtDate(l.at), l.byName, l.action, l.targetName, l.reason || '—'
    ])));
  } else if (sub === 'configuracoes') {
    body.append(el('h2', 'Configurações do módulo OPY Blogs'));
    const f = el('form', undefined, 'adm-card');
    const c1 = document.createElement('input'); c1.type = 'checkbox'; c1.checked = ob.settings.allowComments !== false;
    const c2 = document.createElement('input'); c2.type = 'checkbox'; c2.checked = ob.settings.allowShareToFeed !== false;
    const maxIn = el('input'); maxIn.type = 'number'; maxIn.min = 10; maxIn.max = 5000; maxIn.value = String(ob.settings.maxArticlesPerBlog || 500);
    const guideIn = el('textarea'); guideIn.rows = 3; guideIn.maxLength = 1200; guideIn.value = ob.settings.editorialGuidelines || '';
    const modIn = el('textarea'); modIn.rows = 3; modIn.maxLength = 1200; modIn.value = ob.settings.moderationRules || '';
    const lb = (cb, t) => { const l = el('label', undefined, 'pg-check-row'); l.append(cb, el('span', t)); return l; };
    f.append(
      el('p', 'Aprovação obrigatória de Blogs e artigos permanece sempre ativa conforme especificação (§5.1 e §10).', 'adm-muted'),
      lb(c1, 'Permitir comentários nos artigos'),
      lb(c2, 'Permitir compartilhamento de artigos no Feed'),
      el('label', 'Limite técnico de artigos por Blog'), maxIn,
      el('label', 'Diretrizes editoriais'), guideIn,
      el('label', 'Regras de moderação'), modIn
    );
    if (can('settings')) {
      const sv = btn('Salvar configurações', () => {}, 'is-primary'); sv.type = 'submit'; f.append(sv);
      f.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'opy_blogs_settings_save', allowComments: c1.checked, allowShareToFeed: c2.checked, maxArticlesPerBlog: Number(maxIn.value), editorialGuidelines: guideIn.value, moderationRules: modIn.value }, 'Configurações de Blogs salvas.');
      };
    }
    body.append(f);
  }

  return root;
};
})();
