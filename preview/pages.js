(function () {
'use strict';
// OPY Páginas v1.2 — Experiência da Página, Fluxo de Aprovação, Painel "Minha Página",
// Feed Próprio com Compositor Direto, Calendário Mensal, Loja Integrada ao Mercado e Estatísticas.
const S = window.OpyShared; if (!S) return;
const { make, change, toast, showError, avatarNode } = S;
const fmtDate = t => new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const fmtShort = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(t)) : '—';
const fmtTime = t => new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const MARKET_CATS = ['Artesanato', 'Arte e grafismo', 'Alimentos', 'Livros e música', 'Serviços', 'Outros'];
const ACTIVITY_TYPES = ['Artista ou produtor cultural', 'Loja ou estabelecimento comercial', 'Profissional ou prestador de serviços', 'Organização ou associação', 'Projeto social ou iniciativa comunitária', 'Página de informação e comunicação', 'Eventos e atividades', 'Empresa ou empreendimento', 'Espaço cultural', 'Outro'];
const DEFAULT_CATS_TREE = [
  { name: 'Organização indígena', themes: ['Associação', 'Coletivo', 'Federação', 'Movimento social'] },
  { name: 'Projeto cultural', themes: ['Ponto de cultura', 'Espaço cultural', 'Oficinas', 'Acervo e memória'] },
  { name: 'Artista ou coletivo', themes: ['Música e canto', 'Artes visuais e grafismo', 'Audiovisual', 'Literatura'] },
  { name: 'Loja e empreendimento', themes: ['Artesanato', 'Moda indígena', 'Alimentos da floresta', 'Serviços profissionais'] },
  { name: 'Comunidade ou aldeia', themes: ['Aldeia', 'Território', 'Turismo comunitário', 'Iniciativa comunitária'] },
  { name: 'Educação', themes: ['Escola indígena', 'Saberes e cursos', 'Pesquisa', 'Línguas indígenas'] },
  { name: 'Saúde', themes: ['Medicina tradicional', 'Bem viver', 'Atendimento comunitário'] },
  { name: 'Comunicação', themes: ['Portal de notícias', 'Rádio e podcast', 'Mídia indígena', 'Eventos e divulgação'] },
  { name: 'Outro', themes: ['Iniciativa geral', 'Serviço público', 'Parceiro aliado'] }
];

const get = async qs => {
  const r = await fetch('/api/community?' + qs, { credentials: 'same-origin', cache: 'no-store' });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Error(j.error || 'Não foi possível carregar.');
  return j;
};

const input = (label, name, opts = {}) => {
  const l = make('label'); l.append(make('span', label, 'pg-label'));
  // Escolhas usam o select próprio (OpyUI.select): devolve o <input hidden> com o mesmo name, então o resto lê .value igual.
  const el = document.createElement(opts.area ? 'textarea' : 'input');
  el.name = name;
  if (opts.max) el.maxLength = opts.max;
  if (opts.type) el.type = opts.type;
  if (opts.required) el.required = true;
  if (opts.rows) el.rows = opts.rows;
  if (opts.placeholder) el.placeholder = opts.placeholder;
  if (opts.autocomplete) el.autocomplete = opts.autocomplete;
  if (opts.select) opts.select.forEach(o => el.append(Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o)));
  if (opts.value !== undefined) el.value = opts.value;
  l.append(el);
  return [l, el];
};

function statusBadge(p) {
  if (p.blocked) return make('span', 'Bloqueada', 'pg-status-pill is-danger');
  if (p.suspended) return make('span', 'Suspensa', 'pg-status-pill is-danger');
  const map = {
    rascunho: ['Rascunho', 'is-muted'],
    aguardando_aprovacao: ['Aguardando aprovação', 'is-warn'],
    em_analise: ['Em análise', 'is-warn'],
    correcao_solicitada: ['Correção solicitada', 'is-warn'],
    aprovada: ['Ativa', 'is-ok'],
    rejeitada: ['Rejeitada', 'is-danger']
  };
  const [txt, cls] = map[p.status || 'aprovada'] || [p.statusLabel || 'Ativa', 'is-ok'];
  return make('span', txt, 'pg-status-pill ' + cls);
}

/* ---------- lista (/paginas/) ---------- */
let root = null, scope = 'all', query = '', catFilter = '', lastMeta = null;
let activeTab = 'feed';
let calMonth = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let calSelectedDay = '';
const visitedIds = new Set();

const route = () => new URLSearchParams(location.search).get('p');

async function paintList() {
  const urlScope = new URLSearchParams(location.search).get('scope');
  if (urlScope && ['all', 'following', 'mine'].includes(urlScope)) scope = urlScope;
  const wrap = make('div', undefined, 'pg-list');
  const head = make('div', undefined, 'pg-head');
  const headTxt = make('div', undefined, 'pg-head-txt');
  headTxt.append(
    make('h1', 'Páginas'),
    make('p', 'Espaços de organizações, artistas, aldeias, coletivos e lojas. Busque por nome ou categoria e acompanhe quem você segue.', 'pg-head-sub')
  );
  const create = make('button', 'Criar página', 'opy-primary pg-create-btn');
  create.type = 'button';
  create.onclick = () => openForm(null, lastMeta);
  head.append(headTxt, create);

  const tools = make('div', undefined, 'pg-tools');
  const searchRow = make('div', undefined, 'pg-search-row');
  const q = make('input'); q.type = 'search'; q.placeholder = 'Buscar página por nome ou tema…'; q.setAttribute('aria-label', 'Buscar páginas por nome'); q.value = query; q.maxLength = 60;
  let timer = 0; q.oninput = () => { clearTimeout(timer); timer = setTimeout(() => { query = q.value.trim(); load(); }, 300); };

  const catSel = make('select', undefined, 'pg-cat-select');
  catSel.setAttribute('aria-label', 'Filtrar por categoria');
  catSel.append(new Option('Todas as categorias', ''));
  catSel.onchange = () => { catFilter = catSel.value; load(); };
  searchRow.append(q, catSel);

  const tabs = make('div', undefined, 'pg-tabs'); tabs.setAttribute('role', 'group'); tabs.setAttribute('aria-label', 'Filtrar páginas');
  for (const [k, l] of [['all', 'Descobrir'], ['following', 'Seguindo'], ['mine', 'Minhas páginas']]) {
    const b = make('button', l, 'pg-chip'); b.type = 'button'; b.setAttribute('aria-pressed', String(scope === k));
    b.onclick = () => { scope = k; paintList(); };
    tabs.append(b);
  }
  tools.append(searchRow, tabs);

  const grid = make('div', undefined, 'pg-grid'); grid.setAttribute('aria-busy', 'true'); grid.append(make('p', 'Carregando páginas…', 'pg-empty'));
  wrap.append(head, tools, grid);
  root.replaceChildren(wrap);

  async function load() {
    try {
      const d = await get(new URLSearchParams({ view: 'pages', scope, q: query, ...(catFilter ? { category: catFilter } : {}) }).toString());
      lastMeta = d;
      if (catSel.options.length <= 1 && d.categories?.length) {
        d.categories.forEach(c => catSel.append(new Option(c, c)));
        catSel.value = catFilter;
      }
      create.disabled = !d.canCreate;
      if (!d.canCreate) create.title = `Limite de ${d.maxPagesPerUser || 5} páginas por pessoa.`;
      grid.removeAttribute('aria-busy');
      grid.replaceChildren();
      if (!d.pages.length) {
        grid.append(make('p', scope === 'mine' ? 'Você ainda não tem páginas. Crie a primeira para divulgar sua atividade, organização ou empreendimento.' : scope === 'following' ? 'Você ainda não segue nenhuma página.' : 'Nenhuma página encontrada.', 'pg-empty'));
        return;
      }
      for (const p of d.pages) grid.append(card(p));
    } catch (e) { grid.replaceChildren(make('p', e.message, 'pg-empty')); }
  }
  load();
}

function card(p) {
  const a = make('article', undefined, 'pg-card');
  const link = make('a'); link.href = '/paginas/?p=' + encodeURIComponent(p.id); link.className = 'pg-card-link';
  const av = make('span', undefined, 'pg-card-av');
  av.append(p.avatar ? Object.assign(make('img'), { src: p.avatar, alt: '', width: 56, height: 56, loading: 'lazy' }) : make('span', p.name.slice(0, 1).toUpperCase(), 'pg-initial'));
  const t = make('span', undefined, 'pg-card-t');
  const titleRow = make('span', undefined, 'pg-card-title-row');
  titleRow.append(make('strong', p.name));
  if (p.shopEnabled) titleRow.append(make('span', 'Loja', 'pg-shop-tag'));
  t.append(titleRow, make('small', [p.category, p.theme, compact.format(p.followers) + (p.followers === 1 ? ' seguidor' : ' seguidores')].filter(Boolean).join(' · ')));
  if (scope === 'mine' && p.status && p.status !== 'aprovada') t.append(statusBadge(p));
  if (scope === 'mine' && p.correctionNote) t.append(make('small', 'Correção solicitada: ' + p.correctionNote, 'pg-warn-inline'));
  link.append(av, t);
  a.append(link);

  if (p.role) {
    a.append(make('span', p.role === 'owner' ? 'Dono(a)' : p.role === 'admin' ? 'Admin' : 'Moderação', 'pg-role'));
  } else {
    const f = make('button', p.following ? 'Seguindo' : 'Seguir', p.following ? 'preview-secondary' : 'opy-primary');
    f.type = 'button'; f.setAttribute('aria-pressed', String(p.following));
    f.onclick = async () => {
      p.following = !p.following; p.followers += p.following ? 1 : -1; a.replaceWith(card(p));
      try { await change({ action: 'page_follow', pageId: p.id }); }
      catch (e) { p.following = !p.following; p.followers += p.following ? 1 : -1; showError(e.message); }
    };
    a.append(f);
  }
  return a;
}

/* ---------- página (/paginas/?p=ID) ---------- */
async function paintPage(id) {
  root.replaceChildren(make('p', 'Carregando página…', 'pg-empty'));
  let pg;
  try { pg = await get(new URLSearchParams({ view: 'page', id }).toString()); }
  catch (e) {
    const w = make('div', undefined, 'pg-list');
    w.append(make('p', e.message, 'pg-empty'), Object.assign(make('a', 'Ver todas as páginas'), { href: '/paginas/' }));
    root.replaceChildren(w);
    return;
  }

  // Registra acesso real à página uma vez por sessão/página para estatísticas dia/semana/mês.
  if (pg.isPublic && !visitedIds.has(pg.id)) {
    visitedIds.add(pg.id);
    change({ action: 'page_visit', pageId: pg.id }).catch(() => {});
  }

  const pageUrlP = new URLSearchParams(location.search);
  if (pageUrlP.get('me_connected') === '1' || pageUrlP.get('me_error')) {
    const errMsg = pageUrlP.get('me_error');
    const cleanU = new URL(location.href);
    cleanU.searchParams.delete('me_connected');
    cleanU.searchParams.delete('me_error');
    history.replaceState(null, '', cleanU.pathname + cleanU.search + cleanU.hash);
    if (errMsg) showError(`Autorização Melhor Envio cancelada ou recusada (${errMsg}).`);
    else toast('Conta Melhor Envio conectada à sua loja com sucesso!');
  }

  if (location.hash === '#agenda') activeTab = 'agenda';
  else if (location.hash === '#loja' && pg.shopEnabled) activeTab = 'loja';
  else if (location.hash === '#gerenciar' && pg.stats) activeTab = 'gerenciar';

  document.title = pg.name + ' · Etnias';
  const page = make('div', undefined, 'pf-page pg-page');
  const back = make('a', '← Todas as páginas', 'pg-back'); back.href = '/paginas/';

  // Banner de situação para o responsável / equipe quando não estiver pública e ativa
  if (!pg.isPublic || pg.status !== 'aprovada') {
    const banner = make('section', undefined, 'pf-card pg-status-banner');
    const bhead = make('div', undefined, 'pg-banner-head');
    bhead.append(statusBadge(pg), make('strong', pg.status === 'rascunho' ? 'Página em rascunho (visível apenas para você)' : pg.status === 'aguardando_aprovacao' ? 'Aguardando aprovação da equipe central' : pg.status === 'em_analise' ? 'Solicitação em análise pela equipe do Etnias' : pg.status === 'correcao_solicitada' ? 'Ajuste solicitado pela equipe central' : pg.status === 'rejeitada' ? 'Solicitação não aprovada' : pg.blocked ? 'Página bloqueada administrativamente' : 'Página suspensa temporariamente'));
    banner.append(bhead);
    if (pg.correctionNote) banner.append(make('p', 'Mensagem da equipe: ' + pg.correctionNote));
    if (pg.rejectedReason) banner.append(make('p', 'Justificativa: ' + pg.rejectedReason));
    if (pg.suspended) banner.append(make('p', 'Motivo da suspensão: ' + pg.suspended.reason));
    if (pg.blocked) banner.append(make('p', 'Motivo do bloqueio: ' + pg.blocked.reason));
    if (pg.canEdit && ['rascunho', 'correcao_solicitada', 'rejeitada'].includes(pg.status)) {
      const acts = make('div', undefined, 'pf-actions');
      const ed = make('button', 'Editar dados', 'preview-secondary'); ed.type = 'button'; ed.onclick = () => openForm(pg, pg);
      const subBtn = make('button', pg.status === 'correcao_solicitada' ? 'Reenviar para aprovação' : 'Enviar para aprovação', 'opy-primary');
      subBtn.type = 'button';
      subBtn.onclick = async () => {
        subBtn.disabled = true;
        try { await change({ action: 'page_submit', pageId: pg.id }); toast('Solicitação enviada para a fila de análise!'); await paintPage(id); }
        catch (e) { showError(e.message); subBtn.disabled = false; }
      };
      acts.append(ed, subBtn);
      banner.append(acts);
    }
    page.append(back, banner);
  } else {
    page.append(back);
  }

  // Cabeçalho da página (capa, foto, identidade, ações)
  const top = make('section', undefined, 'pf-top');
  const cover = make('div', undefined, 'pf-cover');
  if (pg.cover) cover.append(Object.assign(make('img'), { src: pg.cover, alt: 'Capa da página ' + pg.name }));
  if (pg.canEdit) { const b = make('button', 'Editar capa', 'pf-cover-btn'); b.type = 'button'; b.onclick = () => pickImage('cover', pg); cover.append(b); }

  const head = make('div', undefined, 'pf-head');
  const av = make('div', undefined, 'pf-avatar');
  if (pg.avatar) { const im = Object.assign(make('img'), { src: pg.avatar, alt: 'Foto da página ' + pg.name, width: 168, height: 168 }); im.className = 'preview-avatar preview-avatar-image'; av.append(im); }
  else av.append(avatarNode(pg.name, '', 168));
  if (pg.canEdit) { const b = make('button', '', 'pf-avatar-btn'); b.type = 'button'; b.setAttribute('aria-label', 'Trocar foto da página'); b.title = 'Trocar foto da página'; b.onclick = () => pickImage('avatar', pg); av.append(b); }

  const idc = make('div', undefined, 'pf-id');
  const h1 = make('h1', pg.name);
  if (pg.shopEnabled) h1.append(' ', make('span', 'Loja', 'pg-shop-tag'));
  idc.append(h1);

  const actions = make('div', undefined, 'pf-actions pg-actions');
  if (pg.isPublic && pg.role !== 'owner') {
    const follow = make('button', pg.following ? 'Seguindo' : 'Seguir', 'pf-pill pf-pill-green');
    follow.type = 'button'; follow.setAttribute('aria-pressed', String(pg.following));
    follow.onclick = async () => { follow.disabled = true; try { await change({ action: 'page_follow', pageId: pg.id }); await paintPage(id); } catch (e) { showError(e.message); follow.disabled = false; } };
    actions.append(follow);
  }
  if (pg.chatEnabled !== false && (pg.isPublic || pg.canEdit)) {
    const chatBtn = make('button', 'Bate-papo', 'pf-pill pf-pill-brown');
    chatBtn.type = 'button';
    chatBtn.onclick = async () => {
      chatBtn.disabled = true;
      try {
        const res = await change({ action: 'page_chat', pageId: pg.id });
        if (res?.chatKey) location.href = '/chat/?p=' + encodeURIComponent(res.chatKey);
      } catch (e) { showError(e.message); chatBtn.disabled = false; }
    };
    actions.append(chatBtn);
  }
  if (pg.canEdit) {
    const e = make('button', 'Editar', 'pf-pill pf-pill-brown'); e.type = 'button'; e.onclick = () => openForm(pg, pg);
    actions.append(e);
  }
  const morePop = make('details', undefined, 'opy-pop pg-more-pop');
  const moreSum = make('summary', '⋯', 'pf-pill pf-pill-line pg-more-btn');
  moreSum.setAttribute('aria-label', 'Mais ações da página');
  moreSum.title = 'Compartilhar e mais ações';
  const moreMenu = make('div', undefined, 'opy-account-menu pg-more-menu');
  moreMenu.setAttribute('role', 'menu');
  const share = make('button', 'Compartilhar página', 'pg-more-item'); share.type = 'button'; share.setAttribute('role', 'menuitem');
  share.onclick = async () => {
    morePop.open = false;
    const url = location.origin + '/paginas/?p=' + pg.id;
    if (navigator.share) { try { await navigator.share({ title: pg.name + ' no Etnias', url }); } catch {} return; }
    try { await navigator.clipboard.writeText(url); toast('Link da página copiado.'); } catch { window.prompt('Copie o link:', url); }
  };
  moreMenu.append(share);
  if (pg.isPublic && pg.role !== 'owner') {
    const rep = make('button', 'Denunciar página', 'pg-more-item is-danger'); rep.type = 'button'; rep.setAttribute('role', 'menuitem');
    rep.onclick = () => { morePop.open = false; openReportDialog(pg); };
    moreMenu.append(rep);
  }
  morePop.append(moreSum, moreMenu);
  actions.append(morePop);
  idc.append(actions);

  const upcomingEvents = (pg.events || []).filter(e => !e.past).sort((a, b) => Number(a.startsAt || 0) - Number(b.startsAt || 0));
  const counts = make('p', undefined, 'pf-counts pg-counts');
  const c1 = make('span', undefined, 'pf-count'); c1.append(make('strong', compact.format(pg.followers)), make('small', pg.followers === 1 ? 'seguidor' : 'seguidores'));
  counts.append(c1);
  if (pg.events.length || pg.canEvents) {
    const c2 = make('button', undefined, 'pf-count pg-count-btn'); c2.type = 'button';
    c2.append(make('strong', String(upcomingEvents.length)), make('small', upcomingEvents.length === 1 ? 'evento na agenda' : 'eventos na agenda'));
    c2.onclick = () => { activeTab = 'agenda'; paintActiveTab(); };
    counts.append(c2);
  }
  if (pg.shopEnabled) {
    const c3 = make('button', undefined, 'pf-count pg-count-btn'); c3.type = 'button';
    c3.append(make('strong', String(pg.products.length)), make('small', pg.products.length === 1 ? 'produto' : 'produtos'));
    c3.onclick = () => { activeTab = 'loja'; paintActiveTab(); };
    counts.append(c3);
  }

  head.append(av, idc);
  top.append(cover, head);
  const subMeta = [pg.category, pg.theme, pg.activityType, pg.city].filter(Boolean).join(' · ');
  if (subMeta) top.append(make('p', subMeta, 'pf-meta pg-submeta'));
  if (pg.tagline) top.append(make('p', pg.tagline, 'pf-top-bio pg-top-desc'));
  top.append(counts);
  if (upcomingEvents.length) {
    const nextEv = upcomingEvents[0];
    const nextBar = make('div', undefined, 'pg-next-event');
    const nextInfo = make('div', undefined, 'pg-next-event-info');
    nextInfo.append(
      make('span', 'Próximo na agenda', 'pg-next-badge'),
      make('strong', nextEv.title),
      make('small', [fmtDate(nextEv.startsAt), nextEv.place || nextEv.city || (nextEv.modality === 'online' ? 'Online' : '')].filter(Boolean).join(' · '))
    );
    const nextBtn = make('button', 'Ver agenda', 'pf-pill pf-pill-brown pg-next-btn'); nextBtn.type = 'button';
    nextBtn.onclick = () => { activeTab = 'agenda'; paintActiveTab(); };
    nextBar.append(nextInfo, nextBtn);
    top.append(nextBar);
  }
  page.append(top);

  // Navegação visual da Página (Posts · Agenda · Loja · Vagas · Coletas · Sobre · Gerenciar)
  const tabList = [
    ['feed', 'Posts'],
    ['agenda', `Agenda${upcomingEvents.length ? ' (' + upcomingEvents.length + ')' : ''}`],
    ...(pg.shopEnabled ? [['loja', `Loja (${pg.products.length})`]] : []),
    ...(pg.jobs?.length || pg.canEdit ? [['vagas', `Vagas${pg.jobs?.length ? ' (' + pg.jobs.length + ')' : ''}`]] : []),
    ...(pg.coletas?.length || pg.canEdit ? [['coletas', `Coletas${pg.coletas?.length ? ' (' + pg.coletas.length + ')' : ''}`]] : []),
    ['sobre', 'Sobre'],
    ...(pg.stats ? [['gerenciar', 'Gerenciar']] : [])
  ];
  if (!tabList.some(t => t[0] === activeTab)) activeTab = 'feed';
  const nav = make('nav', undefined, 'pg-visual-tabs');
  nav.setAttribute('aria-label', 'Seções da página');
  const contentSlot = make('div', undefined, 'pg-body');

  const paintActiveTab = () => {
    for (const b of nav.children) b.setAttribute('aria-current', String(b.dataset.tab === activeTab));
    contentSlot.replaceChildren();
    if (activeTab === 'feed') contentSlot.append(feedSection(pg));
    else if (activeTab === 'sobre') contentSlot.append(aboutSection(pg));
    else if (activeTab === 'agenda') contentSlot.append(agendaSection(pg));
    else if (activeTab === 'vagas') contentSlot.append(jobsSection(pg));
    else if (activeTab === 'coletas') contentSlot.append(coletasSection(pg));
    else if (activeTab === 'loja') contentSlot.append(shopSection(pg));
    else if (activeTab === 'gerenciar') contentSlot.append(manageSection(pg));
  };

  for (const [k, l] of tabList) {
    const b = make('button', undefined, 'pg-vtab'); b.type = 'button'; b.dataset.tab = k;
    b.append(make('span', l, 'pg-vtab-lbl'));
    b.onclick = () => { activeTab = k; paintActiveTab(); };
    nav.append(b);
  }

  page.append(nav, contentSlot);
  root.replaceChildren(page);
  paintActiveTab();
}

/* ---------- ABA 1: FEED PRÓPRIO + COMPOSITOR DIRETO (§4) ---------- */
function feedSection(pg) {
  const wrap = make('div', undefined, 'pg-stack');
  if (pg.canPostOfficial || pg.canPostVisitor) {
    const form = make('form', undefined, 'pf-card pg-composer');
    const title = pg.canPostOfficial
      ? `Publicar em nome de ${pg.name}`
      : `Escrever na página ${pg.name} (como visitante)`;
    form.append(make('h3', title));
    const ta = document.createElement('textarea');
    ta.rows = 3; ta.maxLength = 5000; ta.required = true;
    ta.placeholder = pg.canPostOfficial ? 'Compartilhe novidades, avisos, links ou eventos com quem acompanha a página…' : 'Compartilhe uma mensagem ou pergunta nesta página…';
    const foot = make('div', undefined, 'pg-composer-foot');
    let fileInput = null, chosenFile = null, mediaLabel = null;
    if (pg.canPostOfficial) {
      fileInput = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp,video/mp4,video/webm,video/quicktime', hidden: true });
      mediaLabel = make('span', '', 'pg-file-name');
      const pick = make('button', 'Anexar foto ou vídeo', 'preview-secondary'); pick.type = 'button';
      pick.onclick = () => fileInput.click();
      fileInput.onchange = () => { chosenFile = fileInput.files[0] || null; mediaLabel.textContent = chosenFile ? chosenFile.name : ''; };
      foot.append(pick, mediaLabel, fileInput);
    }
    const pub = make('button', pg.canPostOfficial ? 'Publicar como Página' : 'Publicar na Página', 'opy-primary'); pub.type = 'submit';
    foot.append(pub);
    form.append(ta, foot);
    form.onsubmit = async e => {
      e.preventDefault();
      pub.disabled = true;
      try {
        const body = { action: 'publish', text: ta.value.trim(), pageId: pg.id, audience: 'public', ...(pg.canPostVisitor ? { visitorPost: true } : {}) };
        if (chosenFile) {
          let fileToSend = chosenFile;
          if (chosenFile.type.startsWith('video/')) {
            if (chosenFile.size > 20 * 1024 * 1024) throw Error('Escolha um vídeo de até 20 MB.');
          } else {
            fileToSend = await S.shrinkPhoto(chosenFile, 1.5 * 1024 * 1024);
          }
          const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(Error('Erro ao ler mídia.')); r.readAsDataURL(fileToSend); });
          body.media = { name: fileToSend.name, data };
        }
        await change(body);
        toast('Publicação enviada!');
        ta.value = ''; chosenFile = null; if (mediaLabel) mediaLabel.textContent = '';
        await paintPage(pg.id);
      } catch (er) { showError(er.message); pub.disabled = false; }
    };
    wrap.append(form);
  }

  const box = make('section', undefined, 'pf-card pg-posts');
  const head = make('div', undefined, 'pf-card-head');
  head.append(make('h2', 'Publicações'));
  if (!pg.allowComments) head.append(make('span', 'Comentários bloqueados', 'pg-status-pill is-muted'));
  box.append(head);
  const list = make('div', undefined, 'pg-posts-list');
  list.append(make('p', 'Carregando publicações…', 'pf-empty'));
  box.append(list);

  get('view=posts&limit=25&page=' + encodeURIComponent(pg.id)).then(d => {
    list.replaceChildren();
    if (!d.posts.length) return list.append(make('p', 'Nenhuma publicação ainda.', 'pf-empty'));
    d.posts.forEach(p => list.append(S.renderPost(p)));
  }).catch(e => list.replaceChildren(make('p', e.message, 'pf-empty')));

  wrap.append(box);
  return wrap;
}

/* ---------- ABA 2: SOBRE E CONTATOS (§3) ---------- */
function aboutSection(pg) {
  const about = make('section', undefined, 'pf-card pg-about');
  about.append(make('h2', 'Sobre'));
  if (pg.about) about.append(make('p', pg.about, 'pg-text'));
  else about.append(make('p', pg.canEdit ? 'Conte quem somos. Toque em Editar página.' : 'Sem descrição ainda.', 'pf-empty'));
  if (pg.project) about.append(make('h3', 'Descrição detalhada / O projeto'), make('p', pg.project, 'pg-text'));
  if (pg.purpose) about.append(make('h3', 'Finalidade'), make('p', pg.purpose, 'pg-text'));

  const facts = make('ul', undefined, 'pf-facts');
  if (pg.activityType) facts.append(make('li', 'Atividade: ' + pg.activityType));
  if (pg.category) facts.append(make('li', 'Categoria: ' + pg.category + (pg.theme ? ' · ' + pg.theme : '')));
  if (pg.email) { const li = make('li'); const a = make('a', pg.email); a.href = 'mailto:' + pg.email; li.append('E-mail: ', a); facts.append(li); }
  if (pg.phone) { const li = make('li'); const a = make('a', pg.phone); a.href = 'tel:' + pg.phone.replace(/[^0-9+]/g, ''); li.append('Telefone: ', a); facts.append(li); }
  if (pg.whatsapp) { const li = make('li'); const digits = pg.whatsapp.replace(/\D/g, ''); const a = make('a', pg.whatsapp); a.href = 'https://wa.me/' + digits; a.target = '_blank'; a.rel = 'noopener noreferrer'; li.append('WhatsApp: ', a); facts.append(li); }
  if (pg.website) { const li = make('li'); const a = make('a', pg.website.replace(/^https?:\/\//, '').replace(/\/$/, '')); a.href = pg.website; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc'; li.append('Site: ', a); facts.append(li); }
  if (pg.city || pg.location) facts.append(make('li', 'Localização: ' + [pg.city, pg.location].filter(Boolean).join(' — ')));
  if (pg.owner) { const li = make('li'); const a = make('a', pg.owner.name); a.href = '/perfil/?u=' + encodeURIComponent(pg.owner.key); li.append('Responsável: ', a); facts.append(li); }
  facts.append(make('li', 'Na rede desde ' + new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(new Date(pg.createdAt))));
  about.append(facts);

  const socials = Object.entries(pg.socials || {}).filter(([, v]) => v);
  if (socials.length) {
    about.append(make('h3', 'Redes sociais'));
    const sl = make('div', undefined, 'pg-socials');
    const labels = { instagram: 'Instagram', facebook: 'Facebook', youtube: 'YouTube', tiktok: 'TikTok', x: 'X' };
    for (const [k, v] of socials) {
      if (/^https?:\/\//i.test(v)) {
        const a = make('a', labels[k] || k, 'pg-social-chip'); a.href = v; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow ugc'; sl.append(a);
      } else {
        sl.append(make('span', `${labels[k] || k}: ${v}`, 'pg-social-chip'));
      }
    }
    about.append(sl);
  }

  if (pg.staff.length) {
    about.append(make('h3', 'Equipe da página'));
    const ul = make('ul', undefined, 'pg-staff');
    pg.staff.forEach(m => {
      const li = make('li');
      const a = make('a'); a.href = '/perfil/?u=' + encodeURIComponent(m.key);
      a.append(avatarNode(m.name, m.avatar, 32), make('span', m.name));
      li.append(a, make('small', m.role === 'admin' ? 'Admin' : 'Moderação'));
      ul.append(li);
    });
    about.append(ul);
  }
  return about;
}

/* ---------- ABA 3: AGENDA COM CALENDÁRIO MENSAL INTERATIVO (§5) ---------- */
function agendaSection(pg) {
  const wrap = make('section', undefined, 'pf-card pg-agenda');
  const ah = make('div', undefined, 'pf-card-head');
  ah.append(make('h2', 'Agenda e eventos'));
  if (pg.canEvents) { const add = make('button', '+ Novo evento', 'opy-primary'); add.type = 'button'; add.onclick = () => openEvent(pg, null); ah.append(add); }
  wrap.append(ah);

  // Mapa de dias com eventos ('YYYY-MM-DD')
  const byDay = new Map();
  for (const ev of pg.events) {
    const dk = new Date(ev.startsAt).toISOString().slice(0, 10);
    if (!byDay.has(dk)) byDay.set(dk, []);
    byDay.get(dk).push(ev);
  }

  const calWrap = make('div', undefined, 'pg-cal');
  const listWrap = make('div', undefined, 'pg-cal-list');

  const drawCalendar = () => {
    const year = calMonth.getFullYear(), month = calMonth.getMonth();
    const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(calMonth);
    const bar = make('div', undefined, 'pg-cal-head');
    const prev = make('button', '‹', 'preview-secondary'); prev.type = 'button'; prev.setAttribute('aria-label', 'Mês anterior');
    prev.onclick = () => { calMonth = new Date(year, month - 1, 1); drawCalendar(); };
    const next = make('button', '›', 'preview-secondary'); next.type = 'button'; next.setAttribute('aria-label', 'Próximo mês');
    next.onclick = () => { calMonth = new Date(year, month + 1, 1); drawCalendar(); };
    bar.append(prev, make('strong', label.charAt(0).toUpperCase() + label.slice(1)), next);

    const grid = make('div', undefined, 'pg-cal-grid');
    for (const wd of ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']) grid.append(make('span', wd, 'pg-cal-wd'));
    const firstDow = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let i = 0; i < firstDow; i++) grid.append(make('span', '', 'pg-cal-empty'));
    const todayStr = new Date().toISOString().slice(0, 10);
    for (let d = 1; d <= daysInMonth; d++) {
      const dk = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const hasEv = byDay.has(dk);
      const cell = make('button', String(d), 'pg-cal-day' + (hasEv ? ' has-event' : '') + (dk === todayStr ? ' is-today' : '') + (dk === calSelectedDay ? ' is-selected' : ''));
      cell.type = 'button';
      if (hasEv) cell.title = byDay.get(dk).map(e => `${fmtTime(e.startsAt)} ${e.title}`).join(' · ');
      cell.onclick = () => { calSelectedDay = calSelectedDay === dk ? '' : dk; drawCalendar(); };
      grid.append(cell);
    }
    calWrap.replaceChildren(bar, grid);

    listWrap.replaceChildren();
    if (calSelectedDay) {
      const filtered = byDay.get(calSelectedDay) || [];
      const fh = make('div', undefined, 'pf-card-head');
      fh.append(make('h3', 'Atividades em ' + calSelectedDay.split('-').reverse().join('/')));
      const clr = make('button', 'Ver todos', 'pg-link'); clr.type = 'button'; clr.onclick = () => { calSelectedDay = ''; drawCalendar(); };
      fh.append(clr);
      listWrap.append(fh);
      if (!filtered.length) listWrap.append(make('p', 'Nenhuma atividade marcada para esta data.', 'pf-empty'));
      else { const ul = make('ul', undefined, 'pg-events is-upcoming'); filtered.forEach(e => ul.append(eventItem(pg, e))); listWrap.append(ul); }
      return;
    }

    const upcoming = pg.events.filter(e => !e.past), past = pg.events.filter(e => e.past).slice(-4).reverse();
    if (!pg.events.length) listWrap.append(make('p', pg.canEvents ? 'Nenhum evento marcado ainda. Toque em + Novo evento para divulgar na página e na aba Eventos.' : 'Nenhum evento marcado.', 'pf-empty'));
    const evList = (list, cls) => { const ul = make('ul', undefined, 'pg-events ' + cls); list.forEach(e => ul.append(eventItem(pg, e))); return ul; };
    if (upcoming.length) { listWrap.append(make('h3', 'Próximos eventos'), evList(upcoming, 'is-upcoming')); }
    if (past.length) { listWrap.append(make('h3', 'Já aconteceram'), evList(past, 'is-past')); }
  };

  drawCalendar();
  const all = make('a', 'Ver todos os eventos do Etnias →'); all.href = pg.eventsLink; all.className = 'pg-all';
  wrap.append(calWrap, listWrap, all);
  return wrap;
}

function eventItem(pg, e) {
  const li = make('li');
  const when = make('time', fmtDate(e.startsAt)); when.dateTime = new Date(e.startsAt).toISOString();
  const t = make('div');
  const titleRow = make('div', undefined, 'pg-event-head');
  const href = e.href || ('/eventos/?e=' + encodeURIComponent(e.id));
  const titleLink = make('a', e.title, 'pg-event-title'); titleLink.href = href;
  titleRow.append(titleLink);
  if (e.live) titleRow.append(make('span', 'AO VIVO', 'pg-badge pg-badge-live'));
  else if (e.status && e.status !== 'aprovado') titleRow.append(make('span', e.statusLabel || e.status, 'pg-badge'));
  t.append(titleRow, when);
  const metaBits = [e.place, e.city, e.modality === 'online' ? 'Online' : e.modality === 'hibrido' ? 'Híbrido' : ''].filter(Boolean);
  if (metaBits.length) t.append(make('span', metaBits.join(' · ')));
  if (e.description) t.append(make('p', e.description));
  li.append(t);
  const acts = make('div', undefined, 'pg-event-actions');
  const openFull = make('a', 'Abrir página do evento →', 'pg-link'); openFull.href = href;
  acts.append(openFull);
  if (pg.isPublic && (!e.status || e.status === 'aprovado')) {
    const go = make('button', e.iGo ? 'Vou' : 'Tenho interesse', e.iGo ? 'opy-primary' : 'preview-secondary');
    go.type = 'button'; go.setAttribute('aria-pressed', String(e.iGo));
    go.onclick = async () => { go.disabled = true; try { await change({ action: 'page_event_rsvp', pageId: pg.id, id: e.id }); await paintPage(pg.id); } catch (er) { showError(er.message); go.disabled = false; } };
    acts.append(go, make('small', e.goingCount + (e.goingCount === 1 ? ' interessada(o)' : ' interessadas(os)')));
  }
  if (pg.canEvents) {
    const ed = make('button', 'Editar', 'pg-link'); ed.type = 'button'; ed.onclick = () => openEvent(pg, e);
    const del = make('button', 'Apagar', 'pg-link'); del.type = 'button'; del.onclick = async () => { if (!await OpyUI.confirm('Apagar o evento “' + e.title + '”?')) return; try { await change({ action: 'page_event_delete', pageId: pg.id, id: e.id }); await paintPage(pg.id); } catch (er) { showError(er.message); } };
    acts.append(ed, del);
  }
  li.append(acts);
  return li;
}

/* ---------- ABA 4: LOJA / INTEGRAÇÃO COM MERCADO (§6 — "Parente compra de parente") ---------- */
function shopSection(pg) {
  if (window.OpyMarket?.renderStoreTab) {
    const slot = make('div');
    window.OpyMarket.renderStoreTab(pg, slot, { onReload: () => paintPage(pg.id), showDocsAlways: !pg.store?.approved });
    return slot;
  }
  const wrap = make('section', undefined, 'pf-card pg-shop');
  const head = make('div', undefined, 'pf-card-head');
  head.append(make('h2', 'Loja da página · Parente compra de parente'));
  if (pg.canPostOfficial) {
    const add = make('button', '+ Cadastrar produto', 'opy-primary'); add.type = 'button';
    add.onclick = () => openProductDialog(pg);
    head.append(add);
  }
  wrap.append(head, make('p', 'Os produtos desta loja também aparecem integrados no Mercado do Etnias e podem ser divulgados no feed da comunidade.', 'set-desc'));

  if (!pg.products.length) {
    wrap.append(make('p', pg.canPostOfficial ? 'Nenhum produto cadastrado ainda. Toque em + Cadastrar produto para abrir sua vitrine.' : 'Nenhum produto disponível nesta loja no momento.', 'pf-empty'));
  } else {
    const grid = make('div', undefined, 'pg-shop-grid');
    pg.products.forEach(pr => {
      const card = make('article', undefined, 'pg-product-card');
      const img = make('div', undefined, 'pg-product-img');
      if (pr.images[0]) img.append(Object.assign(make('img'), { src: pr.images[0], alt: pr.title, loading: 'lazy' }));
      else img.append(make('span', pr.title.slice(0, 1).toUpperCase(), 'pg-initial'));
      const info = make('div', undefined, 'pg-product-info');
      info.append(make('small', [pr.category, pr.location].filter(Boolean).join(' · ')), make('strong', pr.title), make('span', pr.price, 'pg-price'), make('p', pr.excerpt));
      const acts = make('div', undefined, 'pg-product-actions');
      const view = make('a', 'Ver no Mercado', 'preview-secondary'); view.href = '/mercado/?id=' + encodeURIComponent(pr.id);
      acts.append(view);
      if (pg.canPostOfficial) {
        const shareFeed = make('button', 'Divulgar no feed', 'opy-primary'); shareFeed.type = 'button';
        shareFeed.onclick = async () => {
          shareFeed.disabled = true;
          try {
            await change({ action: 'publish', pageId: pg.id, audience: 'public', text: `🛍️ Novidade na loja ${pg.name}: ${pr.title} (${pr.price}).\n${pr.excerpt}\nVeja no Mercado: ${location.origin}/mercado/?id=${encodeURIComponent(pr.id)}` });
            toast('Produto divulgado no feed da página e da rede!');
          } catch (er) { showError(er.message); } finally { shareFeed.disabled = false; }
        };
        acts.append(shareFeed);
      }
      card.append(img, info, acts);
      grid.append(card);
    });
    wrap.append(grid);
  }
  const all = make('a', 'Explorar o Mercado do Etnias →'); all.href = pg.marketLink; all.className = 'pg-all';
  wrap.append(all);
  return wrap;
}

function openProductDialog(pg) {
  const f = {};
  const mk = (...a) => { const [l, el] = input(...a); f[a[1]] = el; return l; };
  const fileLab = make('label'); fileLab.append(make('span', 'Foto do produto (opcional)', 'pg-label'));
  const fileInp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/webp' });
  fileLab.append(fileInp);

  dialog('Cadastrar produto na loja', async () => {
    const photos = [];
    if (fileInp.files[0]) {
      const shrunk = await S.shrinkPhoto(fileInp.files[0], 1.5 * 1024 * 1024);
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(Error('Erro ao ler foto.')); r.readAsDataURL(shrunk); });
      photos.push({ name: shrunk.name, data });
    }
    await change({
      action: 'market_save',
      pageId: pg.id,
      title: f.title.value,
      price: f.price.value,
      category: f.category.value,
      location: f.location.value,
      description: f.description.value,
      photos
    });
    toast('Produto publicado na loja e integrado ao Mercado!');
    await paintPage(pg.id);
  }, [
    mk('Nome do produto', 'title', { max: 100, required: true, placeholder: 'Ex.: Cesto de arumã trançado' }),
    mk('Preço (texto livre)', 'price', { max: 40, required: true, placeholder: 'Ex.: R$ 120 ou A combinar' }),
    mk('Categoria do Mercado', 'category', { select: MARKET_CATS }),
    mk('Cidade / UF', 'location', { max: 80, value: pg.city || '' }),
    mk('Descrição do produto', 'description', { area: true, rows: 3, max: 2000, required: true }),
    fileLab
  ]);
}

/* ---------- ABA 5: PAINEL DO PROPRIETÁRIO — "MINHA PÁGINA" (§7.2, §4.2, §8) ---------- */
function manageSection(pg) {
  const wrap = make('div', undefined, 'pg-stack');

  // 1. Estatísticas reais (acessos dia/semana/mês + interações + seguidores)
  const st = pg.stats;
  const statsBox = make('section', undefined, 'pf-card pg-stats');
  statsBox.append(make('h2', 'Estatísticas da página'), make('p', 'Visíveis apenas para a equipe da página.', 'set-desc'));
  const g = make('dl', undefined, 'pg-stat-grid');
  [
    ['Acessos hoje', st.viewsDay],
    ['Acessos (7 dias)', st.viewsWeek],
    ['Acessos (30 dias)', st.viewsMonth],
    ['Seguidores', st.followers],
    ['Novos em 7 / 30d', `${st.last7} / ${st.last30}`],
    ['Publicações', st.postsCount],
    ['Interações totais', st.interactions],
    ['Eventos futuros', st.upcoming],
    ['Interessados em eventos', st.interested]
  ].forEach(([l, v]) => { const d = make('div'); d.append(make('dt', l), make('dd', typeof v === 'number' ? compact.format(v) : String(v))); g.append(d); });
  statsBox.append(g);

  const barChart = (title, series) => {
    const max = Math.max(1, ...series.map(x => x.n));
    const chart = make('div', undefined, 'pg-chart');
    chart.setAttribute('role', 'img');
    chart.setAttribute('aria-label', title);
    series.forEach(x => {
      const b = make('span'); b.style.setProperty('--h', Math.round(x.n / max * 100) + '%');
      b.title = new Date(x.day).toLocaleDateString('pt-BR') + ': ' + x.n;
      chart.append(b);
    });
    const sec = make('div'); sec.append(make('h3', title), chart); return sec;
  };
  statsBox.append(barChart('Acessos nos últimos 14 dias', st.viewsSeries || []), barChart('Novos seguidores nos últimos 14 dias', st.series || []));
  wrap.append(statsBox);

  // 2. Controles de participação e modo Loja (§4.2 e §6.1)
  if (pg.canEdit) {
    const cfgBox = make('section', undefined, 'pf-card');
    cfgBox.append(make('h2', 'Participação e recursos da página'), make('p', 'Defina como o público pode interagir e se a página exibe espaço de Loja integrado ao Mercado.', 'set-desc'));
    const f = make('form', undefined, 'pg-settings-form');
    const toggle = (label, checked) => {
      const lb = make('label', undefined, 'pg-check-row');
      const cb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!checked });
      lb.append(cb, make('span', label)); f.append(lb); return cb;
    };
    const cComments = toggle('Permitir comentários nas publicações da página', pg.allowComments);
    const cVisitors = toggle('Permitir que visitantes publiquem na página', pg.allowVisitorPosts);
    const cChat = toggle('Exibir botão de grupo de bate-papo da página', pg.chatEnabled !== false);
    const cShop = toggle('Habilitar espaço de Loja comercial (integrado ao Mercado)', pg.shopEnabled);
    const [visLabel, visSel] = input('Visibilidade das publicações da página', 'visibility', {
      select: [['public', 'Todos na plataforma'], ['followers', 'Apenas seguidores da página']],
      value: pg.visibility || 'public'
    });
    f.append(visLabel);
    const save = make('button', 'Salvar configurações da página', 'opy-primary'); save.type = 'submit';
    f.append(save);
    f.onsubmit = async e => {
      e.preventDefault(); save.disabled = true;
      try {
        await change({ action: 'page_settings', pageId: pg.id, allowComments: cComments.checked, allowVisitorPosts: cVisitors.checked, chatEnabled: cChat.checked, shopEnabled: cShop.checked, visibility: visSel.value });
        toast('Configurações da página atualizadas.');
        await paintPage(pg.id);
      } catch (er) { showError(er.message); save.disabled = false; }
    };
    cfgBox.append(f);
    wrap.append(cfgBox);
  }

  // 3. Equipe e permissões da página
  const teamBox = make('section', undefined, 'pf-card pg-team');
  teamBox.append(make('h2', 'Colaboradores da página'), make('p', 'Moderação cria eventos. Administração também edita a página e publica em nome dela. Só quem criou a página escolhe administradores.', 'set-desc'));
  const tf = make('form', undefined, 'pg-inline');
  const [l1, u] = input('@ da pessoa', 'username', { max: 40, required: true, autocomplete: 'off' });
  const [l2, r] = input('Função', 'role', { select: [['mod', 'Moderação'], ['admin', 'Administração'], ['', 'Remover da equipe']] });
  if (pg.role !== 'owner') r.querySelector('option[value=admin]').disabled = true;
  const send = make('button', 'Salvar', 'opy-primary'); send.type = 'submit';
  tf.append(l1, l2, send);
  tf.onsubmit = async e => { e.preventDefault(); send.disabled = true; try { await change({ action: 'page_role', pageId: pg.id, username: u.value, role: r.value }); toast('Equipe atualizada.'); await paintPage(pg.id); } catch (er) { showError(er.message); send.disabled = false; } };
  teamBox.append(tf);

  if (pg.role === 'owner') {
    const del = make('button', 'Apagar página', 'preview-secondary pg-danger'); del.type = 'button';
    del.onclick = async () => { if (!(window.OpyUI?.confirm ? await OpyUI.confirm('Apagar a página “' + pg.name + '” e a agenda dela? Não dá para desfazer.') : confirm('Apagar a página “' + pg.name + '” e a agenda dela? Não dá para desfazer.'))) return; try { await change({ action: 'page_delete', pageId: pg.id }); location.href = '/paginas/'; } catch (er) { showError(er.message); } };
    teamBox.append(del);
  }
  wrap.append(teamBox);

  // 4. Histórico da solicitação e advertências
  if (pg.history?.length || pg.warnings?.length) {
    const hBox = make('section', undefined, 'pf-card');
    hBox.append(make('h2', 'Histórico e avisos administrativos'));
    if (pg.warnings?.length) {
      hBox.append(make('h3', 'Advertências recebidas'));
      pg.warnings.forEach(w => hBox.append(make('p', `${fmtShort(w.at)} · ${w.reason}`, 'pg-warn-inline')));
    }
    if (pg.history?.length) {
      const ul = make('ul', undefined, 'pf-facts');
      pg.history.slice(0, 12).forEach(h => ul.append(make('li', `${fmtShort(h.at)} — ${h.action}${h.note ? ': ' + h.note : ''} (${h.byName})`)));
      hBox.append(ul);
    }
    wrap.append(hBox);
  }

  return wrap;
}

/* ---------- diálogos (criar/editar, evento, denúncia) ---------- */
function dialog(title, onSubmit, fields, extraButtons = []) {
  const d = make('dialog', undefined, 'community-dialog pg-dialog'); d.setAttribute('aria-labelledby', 'pg-dialog-title');
  const form = make('form'); form.method = 'dialog'; const h = make('h2', title); h.id = 'pg-dialog-title';
  const status = make('p', '', 'pg-status'); status.setAttribute('role', 'alert');
  const actions = make('div', undefined, 'community-dialog-actions');
  const ok = make('button', 'Salvar', 'opy-primary'); ok.type = 'submit';
  const no = make('button', 'Cancelar', 'preview-secondary'); no.type = 'button'; no.onclick = () => d.close();
  actions.append(ok, ...extraButtons.map(b => { const btn = make('button', b.label, b.cls || 'preview-secondary'); btn.type = 'button'; btn.onclick = async () => { btn.disabled = true; status.textContent = ''; try { await b.onClick(); d.close(); } catch (er) { status.textContent = er.message; } finally { btn.disabled = false; } }; return btn; }), no);
  form.append(h, ...fields, status, actions);
  form.onsubmit = async e => { e.preventDefault(); ok.disabled = true; status.textContent = ''; try { await onSubmit(); d.close(); } catch (er) { status.textContent = er.message; } finally { ok.disabled = false; } };
  d.addEventListener('close', () => d.remove()); d.append(form); document.body.append(d); d.showModal();
  return d;
}

function openForm(pg, meta) {
  const rawTree = pg?.categoriesTree || meta?.categoriesTree || lastMeta?.categoriesTree;
  const catsTree = Array.isArray(rawTree) && rawTree.length ? rawTree : DEFAULT_CATS_TREE;
  const cats = catsTree.map(c => c.name);
  const f = {};
  const mk = (...a) => { const [l, el] = input(...a); f[a[1]] = el; return l; };

  const catLabel = mk('Categoria', 'category', { select: cats, value: pg?.category || cats[0] });
  const themeLabel = mk('Tema (subcategoria)', 'theme', { select: [''], value: pg?.theme || '' });
  const syncThemes = () => {
    const found = catsTree.find(c => c.name === f.category.value);
    const list = (found?.themes || []).map(t => typeof t === 'string' ? t : t.name).filter(Boolean);
    const prev = f.theme.value || pg?.theme || '';
    f.theme.replaceChildren(new Option('Selecione um tema (opcional)', ''), ...list.map(t => new Option(t, t)));
    if (prev && list.includes(prev)) f.theme.value = prev;
  };
  f.category.addEventListener('change', syncThemes);
  f.category.addEventListener('input', syncThemes);
  syncThemes();

  const shopRow = make('label', undefined, 'pg-check-row');
  const shopCb = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!pg?.shopEnabled });
  shopRow.append(shopCb, make('span', 'Habilitar modo Loja (divulgar produtos integrados ao Mercado)'));

  const fields = [
    mk('Nome da página', 'name', { max: 60, required: true, value: pg?.name || '' }),
    mk('Bio / apresentação resumida', 'tagline', { max: 120, value: pg?.tagline || '', placeholder: 'Ex.: Cultura Baniwa em movimento' }),
    mk('Tipo de atividade representada', 'activityType', { select: [['', 'Selecione (opcional)'], ...ACTIVITY_TYPES.map(x => [x, x])], value: pg?.activityType || '' }),
    catLabel,
    themeLabel,
    mk('Campo Sobre (quem somos e área de atuação)', 'about', { area: true, rows: 3, max: 1000, value: pg?.about || '' }),
    mk('Descrição detalhada / O projeto', 'project', { area: true, rows: 3, max: 1000, value: pg?.project || '' }),
    mk('Finalidade da página (o que pretende divulgar)', 'purpose', { area: true, rows: 2, max: 500, value: pg?.purpose || '' }),
    mk('E-mail de contato', 'email', { type: 'email', max: 100, value: pg?.email || '', placeholder: 'contato@exemplo.org' }),
    mk('Telefone', 'phone', { type: 'tel', max: 24, value: pg?.phone || '', autocomplete: 'off' }),
    mk('WhatsApp', 'whatsapp', { type: 'tel', max: 24, value: pg?.whatsapp || '', placeholder: '+55 (11) 90000-0000' }),
    mk('Site externo', 'website', { max: 200, value: pg?.website || '', placeholder: 'https://exemplo.org' }),
    mk('Instagram (link ou @usuario)', 'instagram', { max: 160, value: pg?.socials?.instagram || '' }),
    mk('Facebook (link ou @)', 'facebook', { max: 160, value: pg?.socials?.facebook || '' }),
    mk('YouTube (link ou @)', 'youtube', { max: 160, value: pg?.socials?.youtube || '' }),
    mk('TikTok (link ou @)', 'tiktok', { max: 160, value: pg?.socials?.tiktok || '' }),
    mk('X / Twitter (link ou @)', 'x', { max: 160, value: pg?.socials?.x || '' }),
    mk('Cidade / Território', 'city', { max: 60, value: pg?.city || '' }),
    mk('Localização / endereço (opcional)', 'location', { max: 120, value: pg?.location || '' }),
    ...(!pg ? [shopRow] : [])
  ];

  const collect = (extra = {}) => ({
    action: pg ? 'page_update' : 'page_create',
    ...(pg ? { pageId: pg.id } : {}),
    name: f.name.value,
    tagline: f.tagline.value,
    activityType: f.activityType.value,
    category: f.category.value,
    theme: f.theme.value,
    about: f.about.value,
    project: f.project.value,
    purpose: f.purpose.value,
    email: f.email.value,
    phone: f.phone.value,
    whatsapp: f.whatsapp.value,
    website: f.website.value,
    socials: { instagram: f.instagram.value, facebook: f.facebook.value, youtube: f.youtube.value, tiktok: f.tiktok.value, x: f.x.value },
    city: f.city.value,
    location: f.location.value,
    ...(!pg ? { shopEnabled: shopCb.checked } : {}),
    ...extra
  });

  const submitNew = async extra => {
    const res = await change(collect(extra));
    if (pg) {
      toast('Página atualizada.');
      await paintPage(pg.id);
    } else {
      const msg = res?.status === 'rascunho' ? 'Rascunho salvo! Você pode completar e enviar quando quiser.'
        : res?.status === 'aprovada' ? 'Página criada e publicada!'
        : 'Solicitação enviada! A equipe do Etnias vai analisar sua página.';
      toast(msg);
      if (res?.pageId) location.href = '/paginas/?p=' + encodeURIComponent(res.pageId);
      else { scope = 'mine'; paintList(); }
    }
  };

  const extraBtns = pg ? [] : [{ label: 'Salvar rascunho', onClick: () => submitNew({ asDraft: true }) }];
  const title = pg ? 'Editar página' : (meta?.requireApproval && !meta?.canAutoApprove ? 'Solicitar criação de página' : 'Criar página');
  dialog(title, () => submitNew({ asDraft: false }), fields, extraBtns);
}

function openEvent(pg, e) {
  if (window.OpyEvents?.openCreateModal) {
    if (e?.id) {
      S.apiGet({ view: 'event', id: e.id }).then(d => {
        window.OpyEvents.openCreateModal({ pageId: pg.id, ev: d?.id ? d : e, onSaved: () => paintPage(pg.id) });
      }).catch(() => {
        window.OpyEvents.openCreateModal({ pageId: pg.id, ev: e, onSaved: () => paintPage(pg.id) });
      });
      return;
    }
    window.OpyEvents.openCreateModal({ pageId: pg.id, onSaved: () => paintPage(pg.id) });
    return;
  }
  const f = {}; const mk = (...a) => { const [l, el] = input(...a); f[a[1]] = el; return l; };
  const local = e ? new Date(e.startsAt - new Date(e.startsAt).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
  dialog(e ? 'Editar evento' : 'Novo evento', async () => {
    await change({ action: 'page_event_save', pageId: pg.id, ...(e ? { id: e.id } : {}), title: f.title.value, startsAt: new Date(f.when.value).getTime(), place: f.place.value, description: f.description.value });
    toast('Evento salvo e integrado à área de Eventos!');
    await paintPage(pg.id);
  }, [
    mk('Título', 'title', { max: 80, required: true, value: e?.title || '' }),
    mk('Data e hora', 'when', { type: 'datetime-local', required: true, value: local }),
    mk('Local', 'place', { max: 100, value: e?.place || '' }),
    mk('Descrição', 'description', { area: true, rows: 3, max: 400, value: e?.description || '' })
  ]);
}

function jobsSection(pg) {
  const wrap = make('section', undefined, 'pf-card pg-jobs');
  const jh = make('div', undefined, 'pf-card-head');
  jh.append(make('h2', 'Vagas e Oportunidades'));
  if (pg.canEdit) {
    const add = make('button', '+ Publicar vaga', 'opy-primary');
    add.type = 'button';
    add.onclick = () => {
      if (window.OpyJobs?.openJobModal) window.OpyJobs.openJobModal({ pageId: pg.id, onSaved: () => paintPage(pg.id) });
      else location.href = '/empregos/';
    };
    jh.append(add);
  }
  wrap.append(jh);
  const jobs = pg.jobs || [];
  if (!jobs.length) {
    wrap.append(make('p', pg.canEdit ? 'Nenhuma vaga divulgada ainda. Publique oportunidades vinculadas a esta Página.' : 'Esta Página não possui vagas abertas no momento.', 'pf-empty'));
    return wrap;
  }
  const ul = make('ul', undefined, 'pg-events');
  for (const j of jobs) {
    const li = make('li');
    const t = make('div');
    const hRow = make('div', undefined, 'pg-event-head');
    const titleA = make('a', j.title, 'pg-event-title'); titleA.href = j.href;
    hRow.append(titleA);
    if (j.status !== 'publicada') hRow.append(make('span', j.statusLabel, 'pg-badge'));
    t.append(hRow, make('span', [j.area, j.placeLabel, j.salaryLabel].filter(Boolean).join(' · ')));
    if (j.excerpt) t.append(make('p', j.excerpt));
    const acts = make('div', undefined, 'pg-event-actions');
    const openA = make('a', pg.canEdit ? `Ver vaga e candidatos (${j.applicationsCount})` : 'Ver vaga e candidatar-se →', 'opy-primary');
    openA.href = j.href;
    acts.append(openA);
    li.append(t, acts);
    ul.append(li);
  }
  wrap.append(ul);
  return wrap;
}

function coletasSection(pg) {
  const wrap = make('section', undefined, 'pf-card pg-jobs');
  const ch = make('div', undefined, 'pf-card-head');
  ch.append(make('h2', 'Campanhas de Coleta'));
  if (pg.canEdit) {
    const add = make('button', '+ Criar campanha', 'opy-primary');
    add.type = 'button';
    add.onclick = () => {
      if (window.OpyColeta?.openCreateModal) window.OpyColeta.openCreateModal({ pageId: pg.id, creatorType: 'pagina_opy', onSaved: () => paintPage(pg.id) });
      else location.href = '/coletas/';
    };
    ch.append(add);
  }
  wrap.append(ch);
  const coletas = pg.coletas || [];
  if (!coletas.length) {
    wrap.append(make('p', pg.canEdit ? 'Nenhuma campanha vinculada ainda. Crie uma campanha solidária pela sua Página.' : 'Esta Página não possui campanhas de arrecadação ativas.', 'pf-empty'));
    return wrap;
  }
  const ul = make('ul', undefined, 'pg-events');
  for (const c of coletas) {
    const li = make('li');
    const t = make('div');
    const hRow = make('div', undefined, 'pg-event-head');
    const titleA = make('a', c.title, 'pg-event-title'); titleA.href = '/coletas/?c=' + encodeURIComponent(c.id);
    hRow.append(titleA);
    if (c.emergencial) hRow.append(make('span', 'Emergencial', 'pg-badge'));
    t.append(hRow, make('span', `${c.categoryName} · ${c.pct}% da meta (${areaMoney(c.grossRaised, 'BRL')} / ${areaMoney(c.goalAmount, 'BRL')})`));
    const acts = make('div', undefined, 'pg-event-actions');
    const openA = make('a', 'Ver campanha e contribuir →', 'opy-primary');
    openA.href = '/coletas/?c=' + encodeURIComponent(c.id);
    acts.append(openA);
    li.append(t, acts);
    ul.append(li);
  }
  wrap.append(ul);
  return wrap;
}

function openReportDialog(pg) {
  const f = {}; const mk = (...a) => { const [l, el] = input(...a); f[a[1]] = el; return l; };
  dialog('Denunciar página', async () => {
    await change({ action: 'page_report', pageId: pg.id, reason: f.reason.value, details: f.details.value });
    toast('Denúncia enviada para análise da equipe do Etnias.');
  }, [
    mk('Motivo da denúncia', 'reason', { select: ['Conteúdo inadequado ou ofensivo', 'Falsa representação ou fraude', 'Desrespeito a protocolos culturais', 'Spam ou golpe comercial', 'Outro motivo'], required: true }),
    mk('Detalhes da ocorrência', 'details', { area: true, rows: 3, max: 600, placeholder: 'Descreva o que aconteceu para ajudar a análise da equipe…' })
  ]);
}

function pickImage(kind, pg) {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.hidden = true; document.body.append(inp);
  inp.onchange = async () => {
    try {
      let file = inp.files[0]; if (!file) return;
      file = await S.shrinkPhoto(file, 1.5 * 1024 * 1024);
      const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = () => no(Error('Não foi possível ler a imagem.')); r.readAsDataURL(file); });
      await change({ action: 'page_media', pageId: pg.id, kind, media: { name: file.name, data } });
      toast(kind === 'avatar' ? 'Foto da página atualizada.' : 'Capa da página atualizada.');
      await paintPage(pg.id);
    } catch (e) { showError(e.message); } finally { inp.remove(); }
  };
  inp.click();
}

/* ---------- cartão no perfil ---------- */
const profileCache = new Map();
window.OpyPages = {
  profileCard(key, own) {
    if (!key || !key.startsWith('id:')) return null;
    const c = make('section', undefined, 'pf-card pg-profile'); c.hidden = true;
    const paint = list => {
      c.replaceChildren(make('h2', 'Páginas'));
      if (!list.length) {
        if (!own) { c.hidden = true; return; }
        const a = make('a', 'Criar uma página'); a.href = '/paginas/';
        c.append(make('p', 'Divulgue seu projeto, aldeia, arte ou negócio.', 'pf-empty'), a);
        c.hidden = false; return;
      }
      const ul = make('ul', undefined, 'pg-profile-list');
      list.forEach(p => {
        const li = make('li'); const a = make('a'); a.href = '/paginas/?p=' + encodeURIComponent(p.id);
        a.append(p.avatar ? Object.assign(make('img'), { src: p.avatar, alt: '', width: 32, height: 32 }) : make('span', p.name.slice(0, 1).toUpperCase(), 'pg-initial'), make('span', p.name));
        li.append(a); ul.append(li);
      });
      c.append(ul); c.hidden = false;
    };
    const hit = profileCache.get(key); if (hit) paint(hit.list);
    if (!hit || Date.now() - hit.at > 60000) get(new URLSearchParams({ view: 'pages', owner: key }).toString()).then(d => { profileCache.set(key, { at: Date.now(), list: d.pages }); paint(d.pages); }).catch(() => {});
    return c;
  }
};

function mount() {
  if (document.body.dataset.previewRoute !== 'suggested-pages') return;
  const legacy = document.getElementById('area-app'); if (!legacy) return;
  legacy.hidden = true;
  const outerH1 = legacy.closest('.preview-page')?.querySelector(':scope > h1');
  if (outerH1) outerH1.hidden = true;
  root = make('div', undefined, 'pg-root'); root.id = 'opy-pages'; legacy.before(root);
  const id = route();
  if (id) paintPage(id); else paintList();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
}());
