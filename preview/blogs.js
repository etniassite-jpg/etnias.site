(function () {
'use strict';
// OPY Blogs v1.0 — Home Editorial, Página do Blog, Leitura de Artigo,
// Editor Estruturado por Blocos com Revisões e Painel "Meu Blog" (§1–§15, §19).
const S = window.OpyShared; if (!S) return;
const { make, api, apiGet, change, toast, showError, avatarNode, openLightbox, linkified, shrinkPhoto, emptyState, plural } = S;

const root = document.getElementById('blogs-app');
if (!root) return;

const fmtDate = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(t)) : '—';
const fmtShort = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(t)) : '—';
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });
const noI18n = el => { el.dataset.noI18n = ''; return el; };

const STATUS_BADGE = {
  rascunho: ['Rascunho', 'is-muted'],
  aguardando_aprovacao: ['Aguardando aprovação', 'is-warn'],
  em_analise: ['Em análise', 'is-warn'],
  correcao_solicitada: ['Correção solicitada', 'is-warn'],
  aprovado: ['Aprovado e publicado', 'is-ok'],
  recusado: ['Recusado', 'is-danger'],
  suspenso: ['Suspenso', 'is-danger']
};

function statusPill(status, label) {
  const [txt, cls] = STATUS_BADGE[status] || [label || status || 'Rascunho', 'is-muted'];
  return make('span', txt, 'pg-status-pill ' + cls);
}

let homeTab = 'editorial';
let filterQuery = '';
let filterCat = '';
let editorDraft = null;

function blogUrl(extra = {}) {
  const u = new URL('/blogs/', location.origin);
  for (const [k, v] of Object.entries(extra)) {
    if (v !== '' && v !== null && v !== undefined) u.searchParams.set(k, String(v));
  }
  return u.pathname + u.search;
}

function goUrl(extra = {}) {
  history.pushState(null, '', blogUrl(extra));
  renderRoute();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function navLink(label, extra, cls) {
  const a = make('a', label, cls);
  a.href = blogUrl(extra);
  a.onclick = e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    goUrl(extra);
  };
  return a;
}

async function uploadBlogImage(fileInput) {
  let file = fileInput.files?.[0];
  if (!file) return null;
  file = await shrinkPhoto(file);
  if (file.size > 2 * 1024 * 1024) throw Error('Escolha uma imagem de até 2 MB.');
  const data = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(Error('Não foi possível ler a imagem.'));
    r.readAsDataURL(file);
  });
  return change({ action: 'blog_media_upload', media: { name: file.name, data } });
}

function splitLongText(text, maxChars = 1900) {
  const clean = String(text || '').trim();
  if (clean.length <= maxChars) return [clean];
  const parts = [];
  let rest = clean;
  while (rest.length > maxChars) {
    let cut = rest.lastIndexOf('\n', maxChars);
    if (cut < maxChars * 0.45) cut = rest.lastIndexOf('. ', maxChars);
    if (cut < maxChars * 0.45) cut = rest.lastIndexOf(' ', maxChars);
    if (cut < maxChars * 0.35) cut = maxChars;
    else if (rest[cut] === '.') cut += 1;
    parts.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

function paginateBlocks(blocks, pageBudget = 2200) {
  const pages = [];
  let current = [];
  let chars = 0;
  const flush = () => {
    if (current.length) {
      pages.push(current);
      current = [];
      chars = 0;
    }
  };
  for (const b of blocks || []) {
    if (b.type === 'pagebreak') {
      flush();
      if (b.text) current.push({ type: 'heading', text: b.text });
      continue;
    }
    if ((b.type === 'paragraph' || b.type === 'quote') && String(b.text || '').length > pageBudget) {
      const chunks = splitLongText(b.text, pageBudget);
      chunks.forEach((chunk, idx) => {
        if (idx > 0 || chars + chunk.length > pageBudget) flush();
        current.push({ ...b, text: chunk });
        chars += chunk.length;
      });
      continue;
    }
    const weight = b.type === 'image' ? 500 : String(b.text || b.label || '').length;
    if (current.length && chars + weight > pageBudget) flush();
    current.push(b);
    chars += weight;
  }
  flush();
  return pages.length ? pages : [[]];
}

function renderBlockList(blocks, wrap) {
  for (const b of blocks || []) {
    if (b.type === 'pagebreak') {
      const hr = make('div', b.text ? `— ${b.text} —` : '• • •', 'bg-pagebreak-mark');
      wrap.append(hr);
    } else if (b.type === 'heading') wrap.append(noI18n(make('h2', b.text)));
    else if (b.type === 'subheading') wrap.append(noI18n(make('h3', b.text)));
    else if (b.type === 'quote') wrap.append(noI18n(make('blockquote', b.text, 'bg-quote')));
    else if (b.type === 'paragraph') {
      const p = noI18n(make('p'));
      p.append(linkified(b.text));
      wrap.append(p);
    } else if (b.type === 'image' && (b.url || b.mediaId)) {
      const url = b.url || `/api/media?id=${b.mediaId}`;
      const fig = make('figure', undefined, 'bg-fig');
      const btn = make('button', undefined, 'bg-fig-btn');
      btn.type = 'button';
      btn.setAttribute('aria-label', b.caption ? `Ampliar imagem: ${b.caption}` : 'Ampliar imagem do artigo');
      const img = make('img'); img.src = url; img.alt = b.caption || ''; img.loading = 'lazy';
      btn.append(img);
      btn.onclick = () => openLightbox([url], 0, b.caption || '');
      fig.append(btn);
      if (b.caption) fig.append(noI18n(make('figcaption', b.caption)));
      wrap.append(fig);
    } else if (b.type === 'link' && b.url) {
      const p = make('p', undefined, 'bg-ext-link');
      const a = make('a', b.label || b.url, 'preview-secondary');
      a.href = b.url; a.target = '_blank'; a.rel = 'noopener noreferrer nofollow';
      p.append('Link de referência: ', a);
      wrap.append(p);
    }
  }
}

function renderBlocks(blocks, target) {
  const pages = paginateBlocks(blocks);
  if (pages.length <= 1) {
    const wrap = make('div', undefined, 'bg-blocks');
    renderBlockList(pages[0], wrap);
    target.append(wrap);
    return;
  }

  let mode = 'book';
  let pageIdx = 0;
  const reader = make('div', undefined, 'bg-reader');
  const bar = make('div', undefined, 'bg-reader-bar');
  const modeWrap = make('div', undefined, 'bg-reader-modes');
  const bookBtn = make('button', '📖 Livro virtual', 'bg-chip is-on'); bookBtn.type = 'button';
  const scrollBtn = make('button', '📜 Texto contínuo', 'bg-chip'); scrollBtn.type = 'button';
  modeWrap.append(bookBtn, scrollBtn);
  const counter = make('span', `Página 1 de ${pages.length}`, 'bg-reader-counter');
  bar.append(modeWrap, counter);

  const stage = make('div', undefined, 'bg-book-stage');
  const navBar = make('div', undefined, 'bg-book-nav');
  const prevBtn = make('button', '← Anterior', 'preview-secondary'); prevBtn.type = 'button';
  const pillsWrap = make('div', undefined, 'bg-book-pills');
  const nextBtn = make('button', 'Próxima →', 'opy-primary'); nextBtn.type = 'button';
  navBar.append(prevBtn, pillsWrap, nextBtn);

  const draw = (scrollTop = false) => {
    bookBtn.classList.toggle('is-on', mode === 'book');
    scrollBtn.classList.toggle('is-on', mode === 'scroll');
    stage.replaceChildren();
    if (mode === 'scroll') {
      counter.textContent = `${pages.length} páginas · leitura contínua`;
      navBar.hidden = true;
      const wrap = make('div', undefined, 'bg-blocks');
      renderBlockList(blocks, wrap);
      stage.append(wrap);
      return;
    }
    navBar.hidden = false;
    counter.textContent = `Página ${pageIdx + 1} de ${pages.length}`;
    const pageCard = make('div', undefined, 'bg-blocks bg-book-page');
    const pageHead = make('div', `Página ${pageIdx + 1} / ${pages.length}`, 'bg-book-page-num');
    pageCard.append(pageHead);
    renderBlockList(pages[pageIdx], pageCard);
    stage.append(pageCard);

    prevBtn.disabled = pageIdx === 0;
    nextBtn.disabled = pageIdx >= pages.length - 1;
    pillsWrap.replaceChildren();
    const maxPills = 9;
    const start = Math.max(0, Math.min(pageIdx - 4, pages.length - maxPills));
    const end = Math.min(pages.length, start + maxPills);
    for (let i = start; i < end; i++) {
      const pb = make('button', String(i + 1), 'bg-page-num-btn' + (i === pageIdx ? ' is-on' : ''));
      pb.type = 'button';
      pb.onclick = () => { pageIdx = i; draw(true); };
      pillsWrap.append(pb);
    }
    if (scrollTop) reader.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  bookBtn.onclick = () => { mode = 'book'; draw(false); };
  scrollBtn.onclick = () => { mode = 'scroll'; draw(false); };
  prevBtn.onclick = () => { if (pageIdx > 0) { pageIdx--; draw(true); } };
  nextBtn.onclick = () => { if (pageIdx < pages.length - 1) { pageIdx++; draw(true); } };

  reader.append(bar, stage, navBar);
  draw(false);
  target.append(reader);
}

function articleCardNode(a) {
  const card = make('article', undefined, 'bg-art-card');
  const link = navLink('', { a: a.id }, 'bg-art-link');
  const fig = make('div', undefined, 'bg-art-cover');
  if (a.cover) {
    const img = make('img'); img.src = a.cover; img.alt = ''; img.loading = 'lazy';
    fig.append(img);
  } else {
    fig.classList.add('is-empty');
    fig.append(make('span', (a.title || 'B').slice(0, 1).toLocaleUpperCase('pt-BR'), 'bg-art-initial'));
  }
  const body = make('div', undefined, 'bg-art-body');
  const meta = make('small', [a.contentType, (a.categories || [])[0], fmtDate(a.publishedAt), `${a.readingMinutes || 1} min`].filter(Boolean).join(' · '), 'bg-art-meta');
  body.append(meta, noI18n(make('h3', a.title)));
  if (a.subtitle || a.excerpt) body.append(noI18n(make('p', a.subtitle || a.excerpt, 'bg-art-excerpt')));
  const foot = make('div', undefined, 'bg-art-foot');
  const who = make('span', undefined, 'bg-art-who');
  who.append(avatarNode(a.author?.name || 'Autor', a.author?.avatar || '', 24), make('span', `${a.author?.name || ''}${a.blogTitle ? ' · ' + a.blogTitle : ''}`));
  const stats = make('small', `${compact.format(a.views || 0)} leituras · ${compact.format(a.likesCount || 0)} curtidas`, 'bg-art-stats');
  foot.append(who, stats);
  body.append(foot);
  link.append(fig, body);
  card.append(link);
  return card;
}

function blogCardNode(b) {
  const card = make('article', undefined, 'bg-blog-card');
  const link = navLink('', { b: b.slug || b.id }, 'bg-blog-link');
  const cov = make('div', undefined, 'bg-blog-cover');
  if (b.cover) {
    const img = make('img'); img.src = b.cover; img.alt = ''; img.loading = 'lazy';
    cov.append(img);
  } else {
    cov.classList.add('is-empty');
  }
  const body = make('div', undefined, 'bg-blog-body');
  const head = make('div', undefined, 'bg-blog-head');
  head.append(avatarNode(b.author?.name || b.title, b.author?.avatar || '', 44));
  const titles = make('div', undefined, 'bg-blog-titles');
  titles.append(noI18n(make('strong', b.title)), make('small', `Por ${b.author?.name || 'Autor(a)'}`));
  head.append(titles);
  body.append(head);
  if (b.description) body.append(noI18n(make('p', b.description.slice(0, 140), 'bg-blog-desc')));
  const foot = make('div', undefined, 'bg-blog-meta');
  if (b.featured) foot.append(make('span', 'Destaque', 'pg-status-pill is-ok'));
  foot.append(make('small', `${plural(b.articlesCount || 0, 'artigo', 'artigos')} · ${plural(b.followersCount || 0, 'seguidor', 'seguidores')}`));
  body.append(foot);
  link.append(cov, body);
  card.append(link);
  return card;
}

function openReportDialog(opts) {
  const d = make('dialog', undefined, 'community-dialog pg-dialog');
  const form = make('form'); form.method = 'dialog';
  const h = make('h2', 'Denunciar conteúdo');
  const l1 = make('label'); l1.append(make('span', 'Motivo da denúncia', 'pg-label'));
  const sel = make('select');
  ['Conteúdo ofensivo ou desrespeitoso', 'Violação de protocolo cultural', 'Direitos autorais / plágio', 'Desinformação ou spam', 'Outro motivo'].forEach(x => sel.append(new Option(x, x)));
  l1.append(sel);
  const l2 = make('label'); l2.append(make('span', 'Detalhes (opcional)', 'pg-label'));
  const ta = make('textarea'); ta.rows = 3; ta.maxLength = 600;
  l2.append(ta);
  const status = make('p', '', 'pg-status'); status.setAttribute('role', 'alert');
  const acts = make('div', undefined, 'community-dialog-actions');
  const ok = make('button', 'Enviar denúncia', 'opy-primary'); ok.type = 'submit';
  const no = make('button', 'Cancelar', 'preview-secondary'); no.type = 'button'; no.onclick = () => d.close();
  acts.append(ok, no);
  form.append(h, l1, l2, status, acts);
  form.onsubmit = async e => {
    e.preventDefault(); ok.disabled = true; status.textContent = '';
    try {
      await change({ action: 'blog_report', ...opts, reason: sel.value, details: ta.value });
      toast('Denúncia registrada para a equipe editorial.');
      d.close();
    } catch (err) { status.textContent = err.message; ok.disabled = false; }
  };
  d.addEventListener('close', () => d.remove());
  d.append(form); document.body.append(d); d.showModal();
}

/* ---------- 1. LEITURA LEGADO ETNIAS 1.0 (?id=<num>) ---------- */
async function renderLegacyArticle(id) {
  root.replaceChildren(make('p', 'Carregando artigo do acervo…', 'pf-loading'));
  try {
    const d = await apiGet({ view: 'area', type: 'blogs', id });
    const x = d.item, a = d.author;
    document.title = x.title + ' · Blogs · Etnias';
    const box = make('article', undefined, 'area-detail area-detail-blogs bg-article');
    const back = navLink('← Voltar para Blogs', {}, 'area-back');
    box.append(back);
    const cover = x.cover || x.image || '';
    if (cover) { const img = make('img', undefined, 'area-cover'); img.src = cover; img.alt = ''; box.append(img); }
    const head = make('header', undefined, 'area-detail-head');
    head.append(make('span', 'Acervo Etnias 1.0', 'pg-status-pill is-muted'), noI18n(make('h2', x.title)));
    const ul = make('ul', undefined, 'area-facts');
    [x.category, x.createdAt ? fmtDate(String(x.createdAt).replace(' ', 'T')) : '', x.views ? plural(x.views, 'leitura', 'leituras') : ''].filter(Boolean).forEach(t => ul.append(make('li', t)));
    head.append(ul);
    box.append(head);
    const text = x.content || x.description || '';
    if (text) {
      const body = noI18n(make('div', undefined, 'area-body'));
      for (const para of text.split(/\n{2,}/)) { const p = make('p'); p.append(linkified(para)); body.append(p); }
      box.append(body);
    }
    const who = make('div', undefined, 'area-author');
    if (a) {
      const l = make('a', undefined, 'area-author-link'); l.href = '/perfil/?u=' + encodeURIComponent(a.key);
      l.append(avatarNode(a.name, a.avatar, 36), make('span', 'Por ' + a.name));
      who.append(l);
    } else who.append(make('small', 'Publicado no Etnias 1.0'));
    box.append(who);
    root.replaceChildren(box);
  } catch (e) {
    root.replaceChildren(emptyState('Artigo não encontrado', e.message, [['Voltar para Blogs', '/blogs/']]));
  }
}

/* ---------- 2. PÁGINA INDIVIDUAL DO BLOG (?b=<slug>) ---------- */
async function renderBlogPage(slugOrId) {
  root.replaceChildren(make('p', 'Carregando Blog…', 'pf-loading'));
  try {
    const d = await apiGet({ view: 'blog', id: slugOrId });
    const b = d.blog;
    document.title = b.title + ' · OPY Blogs · Etnias';
    const wrap = make('div', undefined, 'bg-page');
    const navRow = make('div', undefined, 'bg-top-nav');
    navRow.append(navLink('← Todos os Blogs', {}, 'preview-secondary'));
    if (d.own) navRow.append(navLink('Gerenciar em Meu Blog', { meu: 1 }, 'opy-primary'));
    wrap.append(navRow);

    if (!d.isPublic) {
      const banner = make('div', undefined, 'pg-banner is-warn');
      banner.append(statusPill(b.status, b.statusLabel), make('span', ' Este Blog ainda não está publicado para o público geral.'));
      wrap.append(banner);
    }

    const hero = make('header', undefined, 'pf-top bg-blog-hero');
    const cover = make('div', undefined, 'pf-cover');
    if (b.cover) { const img = make('img'); img.src = b.cover; img.alt = 'Capa do Blog ' + b.title; cover.append(img); }
    const head = make('div', undefined, 'pf-head bg-hero-body');
    const av = make('div', undefined, 'pf-avatar');
    av.append(avatarNode(b.author.name, b.author.avatar, 128));
    const info = make('div', undefined, 'pf-id');
    info.append(noI18n(make('h2', b.title)));
    const authorLine = make('p', undefined, 'bg-author-line');
    const profLink = make('a', b.author.name); profLink.href = '/perfil/?u=' + encodeURIComponent(b.author.key);
    authorLine.append('Blog pessoal de ', profLink, document.createTextNode(` · criado em ${fmtDate(b.createdAt)} · ${plural(b.followersCount, 'seguidor', 'seguidores')}`));
    info.append(authorLine);
    if (b.categories?.length) {
      const tags = make('div', undefined, 'bg-tags');
      b.categories.forEach(c => tags.append(make('span', c, 'bg-tag')));
      info.append(tags);
    }
    const acts = make('div', undefined, 'pf-actions');
    if (d.isPublic && !d.own) {
      const fol = make('button', b.following ? 'Acompanhando' : 'Acompanhar Blog', b.following ? 'pf-pill pf-pill-line' : 'pf-pill pf-pill-green');
      fol.type = 'button';
      fol.onclick = async () => { fol.disabled = true; try { await change({ action: 'blog_follow', blogId: b.id }); renderBlogPage(slugOrId); } catch (e) { showError(e.message); fol.disabled = false; } };
      acts.append(fol);
    }
    const shareBtn = make('button', 'Compartilhar Blog', 'pf-pill pf-pill-brown'); shareBtn.type = 'button';
    shareBtn.onclick = async () => {
      const url = location.origin + blogUrl({ b: b.slug || b.id });
      if (navigator.share) { try { await navigator.share({ title: b.title, url }); return; } catch {} }
      try { await navigator.clipboard.writeText(url); toast('Link do Blog copiado!'); } catch { toast(url); }
    };
    acts.append(shareBtn);
    if (!d.own) {
      const rep = make('button', 'Denunciar', 'pf-pill pf-pill-line'); rep.type = 'button';
      rep.onclick = () => openReportDialog({ blogId: b.id });
      acts.append(rep);
    }
    info.append(acts);
    head.append(av, info);
    hero.append(cover, head);
    wrap.append(hero);

    const aboutCard = make('section', undefined, 'pf-card bg-about-card');
    aboutCard.append(make('h2', 'Sobre este Blog'), noI18n(make('p', b.description || 'Sem descrição.', 'bg-about-text')));
    if (b.authorBio || b.author.bio) {
      aboutCard.append(make('h3', 'Biografia do autor'), noI18n(make('p', b.authorBio || b.author.bio)));
    }
    wrap.append(aboutCard);

    if (d.featuredArticles?.length) {
      const fSec = make('section', undefined, 'bg-section');
      fSec.append(make('h2', 'Artigos em destaque'));
      const g = make('div', undefined, 'bg-art-grid');
      d.featuredArticles.forEach(a => g.append(articleCardNode(a)));
      fSec.append(g); wrap.append(fSec);
    }

    const aSec = make('section', undefined, 'bg-section');
    aSec.append(make('h2', `Artigos publicados (${d.articles.length})`));
    if (!d.articles.length) {
      aSec.append(make('p', 'Este Blog ainda não possui artigos publicados.', 'pf-empty'));
    } else {
      const g = make('div', undefined, 'bg-art-grid');
      d.articles.forEach(a => g.append(articleCardNode(a)));
      aSec.append(g);
    }
    wrap.append(aSec);
    root.replaceChildren(wrap);
  } catch (e) {
    root.replaceChildren(emptyState('Blog indisponível', e.message, [['Voltar para Blogs', '/blogs/']]));
  }
}

/* ---------- 3. PÁGINA INDIVIDUAL DO ARTIGO (?a=<id>) ---------- */
async function renderArticlePage(articleId) {
  root.replaceChildren(make('p', 'Carregando artigo…', 'pf-loading'));
  try {
    const d = await apiGet({ view: 'blog_article', id: articleId });
    const a = d.article, b = d.blog;
    document.title = a.title + ' · ' + (b?.title || 'OPY Blogs') + ' · Etnias';

    if (d.isPublic) api({ action: 'blog_article_view', articleId: a.id }).catch(() => {});

    const wrap = make('div', undefined, 'bg-article-shell');
    const navRow = make('div', undefined, 'bg-top-nav');
    if (b) navRow.append(navLink('← ' + b.title, { b: b.slug || b.id }, 'preview-secondary'));
    navRow.append(navLink('Todos os Blogs', {}, 'preview-secondary'));
    if (d.own) navRow.append(navLink('Editar em Meu Blog', { meu: 1, aba: 'editor', editar: a.id }, 'opy-primary'));
    wrap.append(navRow);

    if (!d.isPublic) {
      const warn = make('div', undefined, 'pg-banner is-warn');
      warn.append(statusPill(a.status, a.statusLabel), make('span', a.archived ? ' Artigo arquivado.' : ' Visível apenas para você e para a equipe editorial enquanto não for aprovado.'));
      wrap.append(warn);
    }
    if (a.hasPendingRevision) {
      const rev = make('div', undefined, 'pg-banner is-warn');
      rev.append(make('span', 'Há uma nova revisão aguardando aprovação. Os leitores continuam vendo a versão publicada atual.'));
      wrap.append(rev);
    }

    const art = make('article', undefined, 'pf-card bg-article');
    const head = make('header', undefined, 'bg-article-head');
    const pills = make('div', undefined, 'bg-tags');
    pills.append(make('span', a.contentType || 'Artigo', 'pg-status-pill is-ok'));
    (a.categories || []).forEach(c => pills.append(make('span', c, 'bg-tag')));
    head.append(pills, noI18n(make('h2', a.title)));
    if (a.subtitle) head.append(noI18n(make('p', a.subtitle, 'bg-article-subtitle')));

    const byline = make('div', undefined, 'bg-byline');
    const pLink = make('a', undefined, 'bg-byline-author');
    pLink.href = '/perfil/?u=' + encodeURIComponent(a.author.key);
    pLink.append(avatarNode(a.author.name, a.author.avatar, 44));
    const bt = make('div');
    bt.append(make('strong', a.author.name), make('small', `${fmtDate(a.publishedAt)} · ${a.readingMinutes || 1} min de leitura · ${plural(a.views || 0, 'leitura', 'leituras')}`));
    pLink.append(bt);
    byline.append(pLink);
    if (b) {
      const bWrap = make('div', undefined, 'bg-byline-blog');
      bWrap.append(make('span', 'No Blog '), navLink(b.title, { b: b.slug || b.id }, 'bg-inline-link'));
      if (d.isPublic && !d.own) {
        const fol = make('button', b.following ? 'Acompanhando' : 'Acompanhar autor/blog', 'preview-secondary');
        fol.type = 'button';
        fol.onclick = async () => { fol.disabled = true; try { await change({ action: 'blog_follow', blogId: b.id }); renderArticlePage(articleId); } catch (e) { showError(e.message); fol.disabled = false; } };
        bWrap.append(fol);
      }
      byline.append(bWrap);
    }
    head.append(byline);
    art.append(head);

    if (a.cover) {
      const fig = make('figure', undefined, 'bg-article-cover');
      const img = make('img'); img.src = a.cover; img.alt = 'Capa de ' + a.title;
      fig.append(img);
      art.append(fig);
    }

    renderBlocks(a.blocks, art);

    if (a.keywords?.length) {
      const kw = make('div', undefined, 'bg-keywords');
      kw.append(make('small', 'Palavras-chave: '));
      a.keywords.forEach(k => kw.append(make('span', '#' + k, 'bg-tag')));
      art.append(kw);
    }

    if (d.isPublic) {
      const bar = make('div', undefined, 'bg-interact');
      const like = make('button', `${a.liked ? '♥ Curtido' : '♡ Curtir'} (${a.likesCount || 0})`, a.liked ? 'opy-primary' : 'preview-secondary');
      like.type = 'button'; like.setAttribute('aria-pressed', String(!!a.liked));
      like.onclick = async () => {
        like.disabled = true;
        try {
          const r = await change({ action: 'blog_article_like', articleId: a.id });
          a.liked = r.liked; a.likesCount = r.likesCount;
          like.className = a.liked ? 'opy-primary' : 'preview-secondary';
          like.textContent = `${a.liked ? '♥ Curtido' : '♡ Curtir'} (${a.likesCount})`;
          like.setAttribute('aria-pressed', String(!!a.liked));
        } catch (e) { showError(e.message); } finally { like.disabled = false; }
      };

      const fav = make('button', a.saved ? '★ Salvo nos favoritos' : '☆ Salvar favorito', a.saved ? 'opy-primary' : 'preview-secondary');
      fav.type = 'button'; fav.setAttribute('aria-pressed', String(!!a.saved));
      fav.onclick = async () => {
        fav.disabled = true;
        try {
          const r = await change({ action: 'blog_article_save_fav', articleId: a.id });
          a.saved = r.saved;
          fav.className = a.saved ? 'opy-primary' : 'preview-secondary';
          fav.textContent = a.saved ? '★ Salvo nos favoritos' : '☆ Salvar favorito';
          fav.setAttribute('aria-pressed', String(!!a.saved));
          toast(a.saved ? 'Artigo salvo em seus favoritos.' : 'Removido dos favoritos.');
        } catch (e) { showError(e.message); } finally { fav.disabled = false; }
      };
      bar.append(like, fav);

      if (d.allowShareToFeed) {
        const shareFeed = make('button', 'Compartilhar no Feed', 'preview-secondary'); shareFeed.type = 'button';
        shareFeed.onclick = async () => {
          shareFeed.disabled = true;
          try {
            const url = location.origin + blogUrl({ a: a.id });
            await change({ action: 'publish', audience: 'public', text: `📝 Artigo recomendado em ${b?.title || 'OPY Blogs'}: "${a.title}" — por ${a.author.name}\n${a.shareDescription || a.subtitle || ''}\nLeia completo: ${url}` });
            toast('Artigo compartilhado no seu Feed!');
          } catch (e) { showError(e.message); } finally { shareFeed.disabled = false; }
        };
        bar.append(shareFeed);
      }

      const copy = make('button', 'Copiar link', 'preview-secondary'); copy.type = 'button';
      copy.onclick = async () => {
        const url = location.origin + blogUrl({ a: a.id });
        try { await navigator.clipboard.writeText(url); toast('Link copiado!'); } catch { toast(url); }
      };
      bar.append(copy);

      if (!d.own) {
        const rep = make('button', 'Denunciar', 'preview-secondary'); rep.type = 'button';
        rep.onclick = () => openReportDialog({ blogId: a.blogId, articleId: a.id });
        bar.append(rep);
      }
      art.append(bar);
    }

    wrap.append(art);

    // Comentários (§14)
    if (d.isPublic) {
      const cSec = make('section', undefined, 'pf-card bg-comments');
      cSec.append(make('h2', `Comentários (${d.comments.length})`));
      if (d.allowComments) {
        const cf = make('form', undefined, 'bg-comment-form');
        const ta = make('textarea'); ta.rows = 2; ta.maxLength = 800; ta.required = true; ta.placeholder = 'Escreva um comentário respeitoso sobre este artigo…';
        ta.setAttribute('aria-label', 'Comentário');
        const send = make('button', 'Comentar', 'opy-primary'); send.type = 'submit';
        cf.append(ta, send);
        cf.onsubmit = async e => {
          e.preventDefault(); send.disabled = true;
          try {
            await change({ action: 'blog_article_comment', articleId: a.id, text: ta.value });
            toast('Comentário publicado.');
            renderArticlePage(articleId);
          } catch (err) { showError(err.message); send.disabled = false; }
        };
        cSec.append(cf);
      } else {
        cSec.append(make('p', 'Comentários desativados para este artigo.', 'pf-empty'));
      }
      if (!d.comments.length) {
        cSec.append(make('p', 'Seja a primeira pessoa a comentar.', 'pf-empty'));
      } else {
        const ul = make('ul', undefined, 'bg-comment-list');
        for (const c of d.comments) {
          const li = make('li', undefined, 'bg-comment-item');
          const top = make('div', undefined, 'bg-comment-head');
          const au = make('a', undefined, 'area-author-link'); au.href = '/perfil/?u=' + encodeURIComponent(c.author.key);
          au.append(avatarNode(c.author.name, c.author.avatar, 28), make('strong', c.author.name));
          top.append(au, make('small', fmtShort(c.createdAt)));
          if (c.canDelete) {
            const del = make('button', 'Excluir', 'preview-secondary bg-mini-btn'); del.type = 'button';
            del.onclick = async () => { if (!confirm('Excluir este comentário?')) return; await change({ action: 'blog_article_comment_delete', articleId: a.id, commentId: c.id }); renderArticlePage(articleId); };
            top.append(del);
          }
          li.append(top, noI18n(make('p', c.text)));
          ul.append(li);
        }
        cSec.append(ul);
      }
      wrap.append(cSec);
    }

    // Outros artigos do mesmo autor (§13)
    if (d.otherArticles?.length) {
      const oSec = make('section', undefined, 'bg-section');
      oSec.append(make('h2', `Outros artigos de ${a.author.name}`));
      const g = make('div', undefined, 'bg-art-grid');
      d.otherArticles.forEach(x => g.append(articleCardNode(x)));
      oSec.append(g);
      wrap.append(oSec);
    }

    root.replaceChildren(wrap);
  } catch (e) {
    root.replaceChildren(emptyState('Artigo indisponível', e.message, [['Voltar para Blogs', '/blogs/']]));
  }
}

/* ---------- 4. PAINEL DO AUTOR — MEU BLOG (§15) ---------- */
const DASH_TABS = [
  ['visao', 'Visão geral'],
  ['blog', 'Meu Blog'],
  ['artigos', 'Meus artigos'],
  ['editor', 'Criar artigo'],
  ['rascunhos', 'Rascunhos'],
  ['aguardando', 'Aguardando aprovação'],
  ['correcoes', 'Correções solicitadas'],
  ['publicados', 'Publicados'],
  ['estatisticas', 'Estatísticas'],
  ['configuracoes', 'Configurações']
];

function openPreviewModal(draft, authorName) {
  const d = make('dialog', undefined, 'community-dialog bg-preview-dialog');
  const box = make('article', undefined, 'bg-article');
  const top = make('div', undefined, 'bg-preview-bar');
  top.append(make('strong', 'Pré-visualização do artigo'), (() => { const b = make('button', 'Fechar', 'preview-secondary'); b.type = 'button'; b.onclick = () => d.close(); return b; })());
  box.append(top);
  if (draft.coverUrl) { const img = make('img', undefined, 'area-cover'); img.src = draft.coverUrl; img.alt = ''; box.append(img); }
  box.append(make('small', [draft.contentType, ...(draft.categories || [])].join(' · '), 'bg-art-meta'));
  box.append(noI18n(make('h2', draft.title || '(Sem título)')));
  if (draft.subtitle) box.append(noI18n(make('p', draft.subtitle, 'bg-article-subtitle')));
  box.append(make('small', `Por ${authorName} · prévia antes do envio`));
  renderBlocks(draft.blocks, box);
  d.addEventListener('close', () => d.remove());
  d.append(box); document.body.append(d); d.showModal();
}

async function renderMyBlog(tab, editId) {
  root.replaceChildren(make('p', 'Carregando Meu Blog…', 'pf-loading'));
  try {
    const d = await apiGet({ view: 'my_blog' });
    const blog = d.blog;
    const activeTab = !blog && tab !== 'blog' ? 'blog' : (DASH_TABS.some(x => x[0] === tab) ? tab : 'visao');
    document.title = 'Meu Blog · OPY Blogs · Etnias';

    const wrap = make('div', undefined, 'bg-dash');
    const topBar = make('div', undefined, 'bg-top-nav');
    topBar.append(navLink('← Página inicial de Blogs', {}, 'preview-secondary'));
    if (blog && blog.status === 'aprovado') topBar.append(navLink('Ver meu Blog público', { b: blog.slug }, 'preview-secondary'));
    wrap.append(topBar);

    const head = make('header', undefined, 'pf-card bg-dash-head');
    const titleBox = make('div');
    titleBox.append(make('h2', blog ? blog.title : 'Criar meu Blog pessoal'));
    if (blog) titleBox.append(statusPill(blog.status, blog.statusLabel));
    else titleBox.append(make('p', 'Cada conta pessoal pode criar 1 Blog próprio, sujeito à aprovação da equipe Etnias.site.', 'set-desc'));
    head.append(titleBox);
    wrap.append(head);

    const nav = make('nav', undefined, 'bg-dash-tabs');
    nav.setAttribute('aria-label', 'Menu do Meu Blog');
    for (const [id, label] of DASH_TABS) {
      if (!blog && !['visao', 'blog'].includes(id)) continue;
      const a = navLink(label, { meu: 1, aba: id }, 'bg-dash-tab');
      a.setAttribute('aria-current', String(activeTab === id));
      if (id === 'editor' && editId) a.textContent = 'Editar artigo';
      nav.append(a);
    }
    wrap.append(nav);

    const main = make('div', undefined, 'bg-dash-main');

    if (activeTab === 'visao' && blog) {
      const st = d.stats;
      const kpis = make('div', undefined, 'pg-stat-grid');
      [
        ['Status do Blog', blog.statusLabel],
        ['Seguidores', st.followersCount],
        ['Artigos publicados', st.publishedCount],
        ['Aguardando aprovação', st.pendingCount],
        ['Correções solicitadas', st.correctionsCount],
        ['Total de leituras', st.totalViews]
      ].forEach(([k, v]) => { const box = make('div'); box.append(make('dt', k), make('dd', String(v))); kpis.append(box); });
      const card = make('section', undefined, 'pf-card');
      card.append(make('h2', 'Visão geral'), kpis);
      const acts = make('div', undefined, 'bg-actions-row');
      acts.append(navLink('Escrever novo artigo', { meu: 1, aba: 'editor' }, 'opy-primary'), navLink('Editar dados do Blog', { meu: 1, aba: 'blog' }, 'preview-secondary'));
      card.append(acts);
      main.append(card);
    } else if (activeTab === 'blog') {
      const card = make('section', undefined, 'pf-card');
      card.append(make('h2', blog ? 'Dados do meu Blog' : 'Solicitar criação do meu Blog'));
      if (blog?.correctionNote) {
        const note = make('div', undefined, 'pg-banner is-warn');
        note.append(make('strong', 'Correção solicitada pela equipe: '), make('span', blog.correctionNote));
        card.append(note);
      }
      if (blog?.rejectedReason) {
        const note = make('div', undefined, 'pg-banner is-danger');
        note.append(make('strong', 'Motivo da recusa: '), make('span', blog.rejectedReason));
        card.append(note);
      }
      if (blog?.suspended) {
        const note = make('div', undefined, 'pg-banner is-danger');
        note.append(make('strong', 'Blog suspenso: '), make('span', blog.suspended.reason));
        card.append(note);
      }
      const f = make('form', undefined, 'bg-form');
      let coverId = blog?.coverId || '';
      let coverUrl = blog?.cover || '';
      const mkField = (lbl, el) => { const w = make('label'); w.append(make('span', lbl, 'pg-label'), el); return w; };
      const titleIn = make('input'); titleIn.required = true; titleIn.maxLength = 80; titleIn.value = blog?.title || ''; titleIn.placeholder = 'Ex.: Cadernos da Floresta';
      const descIn = make('textarea'); descIn.rows = 3; descIn.maxLength = 600; descIn.value = blog?.description || ''; descIn.placeholder = 'Apresente os temas, objetivos e linha editorial do seu Blog.';
      const bioIn = make('textarea'); bioIn.rows = 3; bioIn.maxLength = 600; bioIn.value = blog?.authorBio || ''; bioIn.placeholder = 'Conte quem você é, sua trajetória e atuação.';

      const catWrap = make('fieldset', undefined, 'bg-cat-pick');
      catWrap.append(make('legend', 'Categorias do Blog (escolha até 3)'));
      const catChecks = [];
      const selectedCats = new Set(blog?.categories || []);
      for (const c of d.categories) {
        const lb = make('label', undefined, 'pg-check-row');
        const cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = c; cb.checked = selectedCats.has(c);
        cb.onchange = () => { if (catChecks.filter(x => x.checked).length > 3) { cb.checked = false; toast('Escolha no máximo 3 categorias.'); } };
        catChecks.push(cb); lb.append(cb, make('span', c)); catWrap.append(lb);
      }

      const covBox = make('div', undefined, 'bg-cover-upload');
      const covImg = make('img'); covImg.alt = 'Prévia da capa'; covImg.hidden = !coverUrl; if (coverUrl) covImg.src = coverUrl;
      const covInp = make('input'); covInp.type = 'file'; covInp.accept = 'image/png,image/jpeg,image/webp'; covInp.hidden = true;
      const covBtn = make('button', coverUrl ? 'Trocar imagem de capa' : 'Enviar imagem de capa', 'preview-secondary'); covBtn.type = 'button'; covBtn.onclick = () => covInp.click();
      const covClear = make('button', 'Remover capa', 'preview-secondary'); covClear.type = 'button'; covClear.hidden = !coverUrl;
      covClear.onclick = () => { coverId = ''; coverUrl = ''; covImg.hidden = true; covClear.hidden = true; };
      covInp.onchange = async () => {
        covBtn.disabled = true;
        try {
          const r = await uploadBlogImage(covInp);
          if (r) { coverId = r.mediaId; coverUrl = r.url; covImg.src = coverUrl; covImg.hidden = false; covClear.hidden = false; toast('Capa carregada.'); }
        } catch (err) { showError(err.message); } finally { covBtn.disabled = false; covInp.value = ''; }
      };
      covBox.append(make('span', 'Imagem de capa do Blog (opcional)', 'pg-label'), covImg, covInp, covBtn, covClear);

      const errEl = make('p', '', 'pg-status'); errEl.setAttribute('role', 'alert');
      const acts = make('div', undefined, 'bg-actions-row');
      const submitBtn = make('button', blog?.status === 'aprovado' ? 'Salvar alterações' : 'Enviar para aprovação', 'opy-primary'); submitBtn.type = 'submit';
      acts.append(submitBtn);
      if (!blog || blog.status !== 'aprovado') {
        const draftBtn = make('button', 'Salvar rascunho', 'preview-secondary'); draftBtn.type = 'button';
        draftBtn.onclick = async () => {
          errEl.textContent = ''; draftBtn.disabled = true;
          try {
            await change({ action: 'blog_save', asDraft: true, title: titleIn.value, description: descIn.value, authorBio: bioIn.value, coverId, categories: catChecks.filter(x => x.checked).map(x => x.value) });
            toast('Rascunho do Blog salvo.');
            renderMyBlog('blog');
          } catch (err) { errEl.textContent = err.message; } finally { draftBtn.disabled = false; }
        };
        acts.append(draftBtn);
      }

      f.append(mkField('Nome ou título do Blog', titleIn), mkField('Apresentação do Blog', descIn), mkField('Biografia do autor', bioIn), catWrap, covBox, errEl, acts);
      f.onsubmit = async e => {
        e.preventDefault(); errEl.textContent = ''; submitBtn.disabled = true;
        try {
          const r = await change({ action: 'blog_save', asDraft: false, title: titleIn.value, description: descIn.value, authorBio: bioIn.value, coverId, categories: catChecks.filter(x => x.checked).map(x => x.value) });
          toast(r.status === 'aprovado' ? 'Blog atualizado!' : 'Solicitação de Blog enviada para aprovação administrativa!');
          renderMyBlog('visao');
        } catch (err) { errEl.textContent = err.message; submitBtn.disabled = false; }
      };
      card.append(f);

      if (blog?.history?.length) {
        card.append(make('h3', 'Histórico da solicitação'));
        const ul = make('ul', undefined, 'pf-facts');
        blog.history.slice(0, 12).forEach(h => ul.append(make('li', `${fmtShort(h.at)} — ${h.action}${h.note ? ': ' + h.note : ''} (${h.byName})`)));
        card.append(ul);
      }
      main.append(card);
    } else if (activeTab === 'editor') {
      const existing = editId ? d.articles.find(x => x.id === editId) : null;
      const source = existing?.pendingRevision || existing;
      const autoKey = 'opy_blog_editor_' + (editId || 'new');
      const card = make('section', undefined, 'pf-card bg-editor');
      card.append(make('h2', existing ? (existing.status === 'aprovado' ? 'Editar artigo publicado (nova revisão)' : 'Editar artigo') : 'Escrever novo artigo'));
      if (existing?.status === 'aprovado') {
        const revBanner = make('div', undefined, 'pg-banner is-warn');
        revBanner.append(make('span', 'Artigo publicado: suas alterações serão analisadas como uma revisão antes de substituir a versão no ar.'));
        card.append(revBanner);
      }
      if (existing?.correctionNote || existing?.pendingRevision?.correctionNote) {
        const cn = make('div', undefined, 'pg-banner is-warn');
        cn.append(make('strong', 'Correção solicitada: '), make('span', existing?.pendingRevision?.correctionNote || existing.correctionNote));
        card.append(cn);
      }

      editorDraft = {
        articleId: existing?.id || '',
        title: source?.title || '',
        subtitle: source?.subtitle || '',
        contentType: source?.contentType || d.articleTypes[0] || 'Artigo',
        coverId: source?.coverId || '',
        coverUrl: source?.cover || '',
        categories: [...(source?.categories || [])],
        keywords: (source?.keywords || []).join(', '),
        shareDescription: source?.shareDescription || '',
        revisionSummary: source?.summary || '',
        blocks: (source?.blocks?.length ? source.blocks : [{ id: 'b1', type: 'paragraph', text: '' }]).map(b => ({ ...b }))
      };

      const saveLocal = () => { try { localStorage.setItem(autoKey, JSON.stringify({ ...editorDraft, savedAt: Date.now() })); } catch {} };
      const clearLocal = () => { try { localStorage.removeItem(autoKey); } catch {} };

      try {
        const savedRaw = localStorage.getItem(autoKey);
        if (savedRaw) {
          const parsed = JSON.parse(savedRaw);
          if (parsed && (parsed.title || (parsed.blocks || []).some(b => b.text))) {
            const restoreBar = make('div', undefined, 'pg-banner is-muted bg-autosave-bar');
            restoreBar.append(make('span', `Rascunho automático salvo neste navegador (${fmtShort(parsed.savedAt)}). `));
            const rb = make('button', 'Restaurar', 'preview-secondary'); rb.type = 'button';
            rb.onclick = () => { editorDraft = parsed; paintEditorForm(); toast('Rascunho local restaurado.'); };
            const db = make('button', 'Descartar', 'preview-secondary'); db.type = 'button';
            db.onclick = () => { clearLocal(); restoreBar.remove(); };
            restoreBar.append(rb, db);
            card.append(restoreBar);
          }
        }
      } catch {}

      const hostForm = make('div');
      card.append(hostForm);

      function paintEditorForm() {
        const f = make('form', undefined, 'bg-form');
        const mkField = (lbl, el) => { const w = make('label'); w.append(make('span', lbl, 'pg-label'), el); return w; };
        const titleIn = make('input'); titleIn.required = true; titleIn.maxLength = 140; titleIn.value = editorDraft.title; titleIn.placeholder = 'Título principal do artigo';
        titleIn.oninput = () => { editorDraft.title = titleIn.value; saveLocal(); };
        const subIn = make('input'); subIn.maxLength = 240; subIn.value = editorDraft.subtitle; subIn.placeholder = 'Subtítulo ou linha de apoio (opcional)';
        subIn.oninput = () => { editorDraft.subtitle = subIn.value; saveLocal(); };
        const typeSel = make('select');
        d.articleTypes.forEach(t => typeSel.append(new Option(t, t)));
        typeSel.value = editorDraft.contentType;
        typeSel.onchange = () => { editorDraft.contentType = typeSel.value; saveLocal(); };

        const covBox = make('div', undefined, 'bg-cover-upload');
        const covImg = make('img'); covImg.alt = 'Capa do artigo'; covImg.hidden = !editorDraft.coverUrl; if (editorDraft.coverUrl) covImg.src = editorDraft.coverUrl;
        const covInp = make('input'); covInp.type = 'file'; covInp.accept = 'image/png,image/jpeg,image/webp'; covInp.hidden = true;
        const covBtn = make('button', editorDraft.coverUrl ? 'Trocar capa do artigo' : 'Adicionar imagem de capa', 'preview-secondary'); covBtn.type = 'button'; covBtn.onclick = () => covInp.click();
        const covClr = make('button', 'Remover', 'preview-secondary'); covClr.type = 'button'; covClr.hidden = !editorDraft.coverUrl;
        covClr.onclick = () => { editorDraft.coverId = ''; editorDraft.coverUrl = ''; covImg.hidden = true; covClr.hidden = true; saveLocal(); };
        covInp.onchange = async () => {
          covBtn.disabled = true;
          try {
            const r = await uploadBlogImage(covInp);
            if (r) { editorDraft.coverId = r.mediaId; editorDraft.coverUrl = r.url; covImg.src = r.url; covImg.hidden = false; covClr.hidden = false; saveLocal(); toast('Capa enviada.'); }
          } catch (err) { showError(err.message); } finally { covBtn.disabled = false; covInp.value = ''; }
        };
        covBox.append(make('span', 'Imagem de capa do artigo', 'pg-label'), covImg, covInp, covBtn, covClr);

        // Editor de blocos estruturados (§9.2)
        const blkSection = make('div', undefined, 'bg-blocks-editor');
        blkSection.append(make('span', 'Corpo editorial do artigo (adicione títulos, parágrafos, citações, imagens e links)', 'pg-label'));
        const blkList = make('div', undefined, 'bg-blk-list');
        const renderEditorBlocks = () => {
          blkList.replaceChildren();
          editorDraft.blocks.forEach((b, idx) => {
            const row = make('div', undefined, 'bg-blk-row');
            const bar = make('div', undefined, 'bg-blk-bar');
            const labels = { heading: 'Título (H2)', subheading: 'Subtítulo (H3)', paragraph: 'Parágrafo', quote: 'Citação', image: 'Imagem interna', link: 'Link de referência' };
            bar.append(make('strong', `${idx + 1}. ${labels[b.type] || b.type}`));
            const ctrl = make('div', undefined, 'bg-blk-ctrl');
            if (idx > 0) { const up = make('button', '↑', 'preview-secondary bg-mini-btn'); up.type = 'button'; up.onclick = () => { const tmp = editorDraft.blocks[idx - 1]; editorDraft.blocks[idx - 1] = b; editorDraft.blocks[idx] = tmp; saveLocal(); renderEditorBlocks(); }; ctrl.append(up); }
            if (idx < editorDraft.blocks.length - 1) { const dn = make('button', '↓', 'preview-secondary bg-mini-btn'); dn.type = 'button'; dn.onclick = () => { const tmp = editorDraft.blocks[idx + 1]; editorDraft.blocks[idx + 1] = b; editorDraft.blocks[idx] = tmp; saveLocal(); renderEditorBlocks(); }; ctrl.append(dn); }
            if (editorDraft.blocks.length > 1) { const rm = make('button', 'Remover', 'preview-secondary bg-mini-btn'); rm.type = 'button'; rm.onclick = () => { editorDraft.blocks.splice(idx, 1); saveLocal(); renderEditorBlocks(); }; ctrl.append(rm); }
            bar.append(ctrl);
            row.append(bar);
            if (b.type === 'image') {
              const im = make('img', undefined, 'bg-blk-thumb'); im.src = b.url || `/api/media?id=${b.mediaId}`; im.alt = '';
              const cap = make('input'); cap.maxLength = 200; cap.placeholder = 'Legenda ou crédito da imagem (opcional)'; cap.value = b.caption || '';
              cap.oninput = () => { b.caption = cap.value; saveLocal(); };
              row.append(im, cap);
            } else if (b.type === 'link') {
              const u = make('input'); u.maxLength = 300; u.placeholder = 'https://...'; u.value = b.url || '';
              u.oninput = () => { b.url = u.value; saveLocal(); };
              const lb = make('input'); lb.maxLength = 120; lb.placeholder = 'Texto do link (opcional)'; lb.value = b.label || '';
              lb.oninput = () => { b.label = lb.value; saveLocal(); };
              row.append(u, lb);
            } else if (b.type === 'pagebreak') {
              const pb = make('input'); pb.maxLength = 120; pb.placeholder = 'Título da nova página / capítulo (opcional)'; pb.value = b.text || '';
              pb.oninput = () => { b.text = pb.value; saveLocal(); };
              row.append(make('small', '📖 Quebra de página — inicia uma nova página no modo livro.'), pb);
            } else {
              const ta = make('textarea'); ta.rows = b.type === 'paragraph' ? 6 : 2;
              if (b.type !== 'paragraph' && b.type !== 'quote') ta.maxLength = 600;
              ta.value = b.text || '';
              ta.placeholder = b.type === 'paragraph' ? 'Escreva livremente o texto ou capítulo (sem limite curto; textos longos geram páginas automaticamente)…' : b.type === 'quote' ? 'Escreva a citação ou depoimento…' : 'Escreva o título da seção…';
              ta.oninput = () => { b.text = ta.value; saveLocal(); };
              row.append(ta);
            }
            blkList.append(row);
          });
        };
        renderEditorBlocks();

        const toolbar = make('div', undefined, 'bg-blk-toolbar');
        const imgBlkInp = make('input'); imgBlkInp.type = 'file'; imgBlkInp.accept = 'image/png,image/jpeg,image/webp'; imgBlkInp.hidden = true;
        const blkSel = make('select', undefined, 'pg-cat-select bg-select');
        blkSel.setAttribute('aria-label', 'Adicionar bloco ao artigo');
        blkSel.append(new Option('+ Adicionar bloco…', ''));
        for (const [t, lbl] of [['paragraph', 'Parágrafo'], ['heading', 'Título (H2)'], ['subheading', 'Subtítulo (H3)'], ['quote', 'Citação'], ['link', 'Link de referência'], ['pagebreak', 'Nova página / capítulo'], ['image', 'Imagem interna']]) {
          blkSel.append(new Option(`+ ${lbl}`, t));
        }
        blkSel.onchange = () => {
          const val = blkSel.value;
          blkSel.value = '';
          if (!val) return;
          if (val === 'image') { imgBlkInp.click(); return; }
          editorDraft.blocks.push({ id: 'b' + Date.now(), type: val, text: '', url: '', label: '' });
          saveLocal();
          renderEditorBlocks();
        };
        imgBlkInp.onchange = async () => {
          blkSel.disabled = true;
          try {
            const r = await uploadBlogImage(imgBlkInp);
            if (r) { editorDraft.blocks.push({ id: 'b' + Date.now(), type: 'image', mediaId: r.mediaId, url: r.url, caption: '' }); saveLocal(); renderEditorBlocks(); toast('Imagem inserida.'); }
          } catch (err) { showError(err.message); } finally { blkSel.disabled = false; imgBlkInp.value = ''; }
        };
        toolbar.append(imgBlkInp, blkSel);
        blkSection.append(blkList, toolbar);

        const catWrap = make('fieldset', undefined, 'bg-cat-pick');
        catWrap.append(make('legend', 'Categorias do artigo (até 3)'));
        const selectedCats = new Set(editorDraft.categories || []);
        for (const c of d.categories) {
          const lb = make('label', undefined, 'pg-check-row');
          const cb = document.createElement('input'); cb.type = 'checkbox'; cb.value = c; cb.checked = selectedCats.has(c);
          cb.onchange = () => {
            if (cb.checked) {
              if (editorDraft.categories.length >= 3) { cb.checked = false; toast('Máximo de 3 categorias.'); return; }
              editorDraft.categories.push(c);
            } else editorDraft.categories = editorDraft.categories.filter(x => x !== c);
            saveLocal();
          };
          lb.append(cb, make('span', c)); catWrap.append(lb);
        }

        const kwIn = make('input'); kwIn.maxLength = 240; kwIn.value = editorDraft.keywords; kwIn.placeholder = 'Ex.: cultura, educação, território (separadas por vírgula)';
        kwIn.oninput = () => { editorDraft.keywords = kwIn.value; saveLocal(); };
        const shareIn = make('textarea'); shareIn.rows = 2; shareIn.maxLength = 300; shareIn.value = editorDraft.shareDescription; shareIn.placeholder = 'Resumo curto para quando o artigo for compartilhado';
        shareIn.oninput = () => { editorDraft.shareDescription = shareIn.value; saveLocal(); };

        const revNoteIn = make('input'); revNoteIn.maxLength = 240; revNoteIn.value = editorDraft.revisionSummary || ''; revNoteIn.placeholder = 'Resumo do que foi alterado nesta revisão (opcional)';
        revNoteIn.oninput = () => { editorDraft.revisionSummary = revNoteIn.value; saveLocal(); };

        const errEl = make('p', '', 'pg-status'); errEl.setAttribute('role', 'alert');
        const acts = make('div', undefined, 'bg-actions-row');
        const sendBtn = make('button', existing?.status === 'aprovado' ? 'Enviar revisão para aprovação' : 'Enviar para aprovação', 'opy-primary'); sendBtn.type = 'submit';
        const draftBtn = make('button', 'Salvar rascunho', 'preview-secondary'); draftBtn.type = 'button';
        const prevBtn = make('button', 'Pré-visualizar', 'preview-secondary'); prevBtn.type = 'button';
        prevBtn.onclick = () => openPreviewModal(editorDraft, S.state?.me?.name || 'Autor');

        const persistArticle = async (asDraft) => {
          errEl.textContent = ''; sendBtn.disabled = true; draftBtn.disabled = true;
          try {
            const r = await change({
              action: 'blog_article_save',
              articleId: editorDraft.articleId || undefined,
              asDraft,
              title: editorDraft.title,
              subtitle: editorDraft.subtitle,
              contentType: editorDraft.contentType,
              coverId: editorDraft.coverId,
              blocks: editorDraft.blocks,
              categories: editorDraft.categories,
              keywords: editorDraft.keywords,
              shareDescription: editorDraft.shareDescription,
              revisionSummary: editorDraft.revisionSummary
            });
            clearLocal();
            toast(asDraft ? 'Rascunho salvo!' : (r.isRevision ? 'Revisão enviada para aprovação (versão atual mantida no ar).' : 'Artigo enviado para aprovação administrativa!'));
            goUrl({ meu: 1, aba: asDraft ? 'rascunhos' : 'aguardando' });
          } catch (err) { errEl.textContent = err.message; sendBtn.disabled = false; draftBtn.disabled = false; }
        };
        draftBtn.onclick = () => persistArticle(true);
        f.onsubmit = e => { e.preventDefault(); persistArticle(false); };

        acts.append(sendBtn, draftBtn, prevBtn);
        f.append(
          mkField('Título do artigo', titleIn),
          mkField('Subtítulo (opcional)', subIn),
          mkField('Formato editorial', typeSel),
          covBox,
          blkSection,
          catWrap,
          mkField('Palavras-chave', kwIn),
          mkField('Descrição para compartilhamento', shareIn),
          ...(existing?.status === 'aprovado' ? [mkField('Resumo da alteração (revisão)', revNoteIn)] : []),
          errEl,
          acts
        );
        hostForm.replaceChildren(f);
      }
      paintEditorForm();
      main.append(card);
    } else if (['artigos', 'rascunhos', 'aguardando', 'correcoes', 'publicados'].includes(activeTab)) {
      const filters = {
        artigos: () => true,
        rascunhos: a => a.status === 'rascunho' || a.pendingRevision?.status === 'rascunho',
        aguardando: a => ['aguardando_aprovacao', 'em_analise'].includes(a.status) || ['aguardando_aprovacao', 'em_analise'].includes(a.pendingRevision?.status),
        correcoes: a => a.status === 'correcao_solicitada' || a.pendingRevision?.status === 'correcao_solicitada',
        publicados: a => a.status === 'aprovado'
      };
      const list = d.articles.filter(filters[activeTab]);
      const card = make('section', undefined, 'pf-card');
      const headRow = make('div', undefined, 'bg-dash-list-head');
      headRow.append(make('h2', DASH_TABS.find(x => x[0] === activeTab)?.[1] || 'Artigos'), navLink('Novo artigo', { meu: 1, aba: 'editor' }, 'opy-primary'));
      card.append(headRow);
      if (!list.length) {
        card.append(make('p', 'Nenhum artigo nesta seção.', 'pf-empty'));
      } else {
        const ul = make('ul', undefined, 'bg-manage-list');
        for (const a of list) {
          const li = make('li', undefined, 'bg-manage-item');
          const top = make('div', undefined, 'bg-manage-top');
          top.append(noI18n(make('strong', a.title)), statusPill(a.status, a.statusLabel));
          if (a.archived) top.append(make('span', 'Arquivado', 'pg-status-pill is-muted'));
          if (a.pendingRevision) top.append(make('span', 'Revisão: ' + (STATUS_BADGE[a.pendingRevision.status]?.[0] || a.pendingRevision.status), 'pg-status-pill is-warn'));
          li.append(top);
          li.append(make('small', `${a.contentType} · ${(a.categories || []).join(', ') || 'Sem categoria'} · ${plural(a.views || 0, 'leitura', 'leituras')} · ${plural((a.versions || []).length, 'versão', 'versões')}`));
          if (a.correctionNote || a.pendingRevision?.correctionNote) {
            li.append(make('p', 'Correção solicitada: ' + (a.pendingRevision?.correctionNote || a.correctionNote), 'pg-warn-inline'));
          }
          if (a.rejectedReason) li.append(make('p', 'Motivo da recusa: ' + a.rejectedReason, 'pg-warn-inline'));
          const row = make('div', undefined, 'bg-actions-row');
          row.append(navLink('Editar', { meu: 1, aba: 'editor', editar: a.id }, 'preview-secondary'));
          row.append(navLink('Abrir leitura', { a: a.id }, 'preview-secondary'));
          if (['rascunho', 'correcao_solicitada', 'recusado'].includes(a.status) || a.pendingRevision?.status === 'rascunho') {
            const sub = make('button', 'Enviar para aprovação', 'opy-primary'); sub.type = 'button';
            sub.onclick = async () => { sub.disabled = true; try { await change({ action: 'blog_article_submit', articleId: a.id }); toast('Enviado para análise editorial!'); renderMyBlog(activeTab); } catch (e) { showError(e.message); sub.disabled = false; } };
            row.append(sub);
          }
          if (a.status === 'aprovado') {
            const feat = make('button', a.featuredInBlog ? 'Remover destaque' : 'Destacar no Blog', 'preview-secondary'); feat.type = 'button';
            feat.onclick = async () => { await change({ action: 'blog_article_feature', articleId: a.id }); renderMyBlog(activeTab); };
            const arch = make('button', a.archived ? 'Desarquivar' : 'Arquivar', 'preview-secondary'); arch.type = 'button';
            arch.onclick = async () => { await change({ action: 'blog_article_archive', articleId: a.id }); toast(a.archived ? 'Artigo restaurado.' : 'Artigo arquivado.'); renderMyBlog(activeTab); };
            row.append(feat, arch);
          } else {
            const del = make('button', 'Excluir rascunho', 'preview-secondary pg-danger'); del.type = 'button';
            del.onclick = async () => { if (!confirm(`Excluir "${a.title}"?`)) return; await change({ action: 'blog_article_delete', articleId: a.id }); toast('Rascunho excluído.'); renderMyBlog(activeTab); };
            row.append(del);
          }
          li.append(row);
          ul.append(li);
        }
        card.append(ul);
      }
      main.append(card);
    } else if (activeTab === 'estatisticas') {
      const st = d.stats;
      const card = make('section', undefined, 'pf-card pg-stats');
      card.append(make('h2', 'Estatísticas do meu Blog'));
      const g = make('dl', undefined, 'pg-stat-grid');
      [
        ['Leituras totais', st.totalViews],
        ['Leituras (7 dias)', st.views7d],
        ['Leituras (30 dias)', st.views30d],
        ['Seguidores', st.followersCount],
        ['Curtidas recebidas', st.totalLikes],
        ['Comentários', st.totalComments],
        ['Salvos em favoritos', st.totalSaves]
      ].forEach(([k, v]) => { const x = make('div'); x.append(make('dt', k), make('dd', compact.format(v))); g.append(x); });
      card.append(g);
      const max = Math.max(1, ...(st.series || []).map(x => x.n));
      const chart = make('div', undefined, 'pg-chart'); chart.setAttribute('role', 'img'); chart.setAttribute('aria-label', 'Leituras nos últimos 14 dias');
      (st.series || []).forEach(x => { const b = make('span'); b.style.setProperty('--h', Math.round(x.n / max * 100) + '%'); b.title = new Date(x.day).toLocaleDateString('pt-BR') + ': ' + x.n; chart.append(b); });
      card.append(make('h3', 'Leituras nos últimos 14 dias'), chart);
      main.append(card);
    } else if (activeTab === 'configuracoes' && blog) {
      const card = make('section', undefined, 'pf-card');
      card.append(make('h2', 'Configurações do Blog'));
      const f = make('form', undefined, 'bg-form');
      const lb = make('label', undefined, 'pg-check-row');
      const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = blog.allowComments !== false;
      lb.append(cb, make('span', 'Permitir comentários nos artigos deste Blog'));
      const save = make('button', 'Salvar configurações', 'opy-primary'); save.type = 'submit';
      f.append(lb, save);
      f.onsubmit = async e => {
        e.preventDefault(); save.disabled = true;
        try { await change({ action: 'blog_settings', allowComments: cb.checked }); toast('Configurações salvas.'); renderMyBlog('configuracoes'); }
        catch (err) { showError(err.message); save.disabled = false; }
      };
      card.append(f);
      main.append(card);
    }

    wrap.append(main);
    root.replaceChildren(wrap);
  } catch (e) {
    root.replaceChildren(emptyState('Não foi possível carregar Meu Blog', e.message, [['Voltar para Blogs', '/blogs/']]));
  }
}

/* ---------- 5. PÁGINA INICIAL EDITORIAL DOS BLOGS ---------- */
async function renderHome() {
  root.replaceChildren(make('p', 'Carregando OPY Blogs…', 'pf-loading'));
  try {
    const [d, legacy] = await Promise.all([
      apiGet({ view: 'blogs', ...(filterQuery ? { q: filterQuery } : {}), ...(filterCat ? { category: filterCat } : {}) }),
      homeTab === 'legado' ? apiGet({ view: 'area', type: 'blogs', ...(filterQuery ? { q: filterQuery } : {}), ...(filterCat ? { category: filterCat } : {}) }) : Promise.resolve(null)
    ]);
    document.title = 'Blogs · Etnias';

    const wrap = make('div', undefined, 'bg-home');
    const hero = make('header', undefined, 'pf-card bg-home-hero');
    const headTop = make('div', undefined, 'bg-home-head');
    const titleWrap = make('div');
    titleWrap.append(make('h2', 'OPY Blogs'), make('p', 'Espaço editorial autoral para artigos, pesquisas, relatos e literatura da Grande Aldeia Digital.', 'set-desc'));
    const myBtn = d.myBlogSummary
      ? navLink(`Meu Blog (${d.myBlogSummary.statusLabel})`, { meu: 1 }, 'opy-primary')
      : navLink('Criar meu Blog', { meu: 1, aba: 'blog' }, 'opy-primary');
    headTop.append(titleWrap, myBtn);
    hero.append(headTop);

    const searchForm = make('form', undefined, 'bg-search'); searchForm.setAttribute('role', 'search');
    const qIn = make('input'); qIn.type = 'search'; qIn.value = filterQuery; qIn.maxLength = 80; qIn.placeholder = 'Buscar artigos, Blogs, autores ou temas…';
    qIn.setAttribute('aria-label', 'Buscar em Blogs');
    const qBtn = make('button', 'Buscar', 'preview-secondary'); qBtn.type = 'submit';
    searchForm.append(qIn, qBtn);
    searchForm.onsubmit = e => { e.preventDefault(); filterQuery = qIn.value.trim(); renderHome(); };
    hero.append(searchForm);

    const filtersRow = make('div', undefined, 'bg-home-selects');
    const catSel = make('select', undefined, 'pg-cat-select bg-select');
    catSel.setAttribute('aria-label', 'Filtrar por categoria');
    catSel.append(new Option('Todas as categorias', ''));
    for (const c of d.categories || []) catSel.append(new Option(c, c));
    catSel.value = filterCat || '';
    catSel.onchange = () => { filterCat = catSel.value; renderHome(); };

    const tabSel = make('select', undefined, 'pg-cat-select bg-select');
    tabSel.setAttribute('aria-label', 'Seção do OPY Blogs');
    for (const [k, label] of [
      ['editorial', 'Início editorial'],
      ['recentes', 'Recentes'],
      ['populares', 'Mais acessados'],
      ['autores', 'Autores e escritores'],
      ['seguindo', `Acompanhando (${d.followedBlogs.length})`],
      ['favoritos', `Favoritos (${d.favoriteArticles.length})`],
      ['legado', 'Acervo Etnias 1.0']
    ]) {
      tabSel.append(new Option(label, k));
    }
    tabSel.value = homeTab;
    tabSel.onchange = () => { homeTab = tabSel.value; renderHome(); };

    filtersRow.append(catSel, tabSel);
    hero.append(filtersRow);
    wrap.append(hero);

    if (homeTab === 'editorial') {
      if (d.featuredBlogs.length) {
        const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Blogs em destaque'));
        const g = make('div', undefined, 'bg-blog-grid'); d.featuredBlogs.forEach(b => g.append(blogCardNode(b)));
        s.append(g); wrap.append(s);
      }
      if (d.recommendedArticles.length) {
        const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Artigos recomendados'));
        const g = make('div', undefined, 'bg-art-grid'); d.recommendedArticles.forEach(a => g.append(articleCardNode(a)));
        s.append(g); wrap.append(s);
      }
      const sr = make('section', undefined, 'bg-section'); sr.append(make('h2', 'Artigos recentes aprovados'));
      if (!d.recentArticles.length) {
        sr.append(emptyState('Ainda não há artigos publicados na 2.0', 'Seja uma das primeiras pessoas a criar seu Blog pessoal ou confira o Acervo Etnias 1.0.', [['Criar meu Blog', blogUrl({ meu: 1, aba: 'blog' })]]));
      } else {
        const g = make('div', undefined, 'bg-art-grid'); d.recentArticles.slice(0, 8).forEach(a => g.append(articleCardNode(a))); sr.append(g);
      }
      wrap.append(sr);
      if (d.popularArticles.length) {
        const sp = make('section', undefined, 'bg-section'); sp.append(make('h2', 'Mais acessados'));
        const g = make('div', undefined, 'bg-art-grid'); d.popularArticles.slice(0, 6).forEach(a => g.append(articleCardNode(a)));
        sp.append(g); wrap.append(sp);
      }
    } else if (homeTab === 'recentes') {
      const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Artigos recentes'));
      const g = make('div', undefined, 'bg-art-grid'); d.recentArticles.forEach(a => g.append(articleCardNode(a)));
      s.append(d.recentArticles.length ? g : make('p', 'Nenhum artigo encontrado.', 'pf-empty')); wrap.append(s);
    } else if (homeTab === 'populares') {
      const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Artigos mais acessados'));
      const g = make('div', undefined, 'bg-art-grid'); d.popularArticles.forEach(a => g.append(articleCardNode(a)));
      s.append(d.popularArticles.length ? g : make('p', 'Nenhum artigo encontrado.', 'pf-empty')); wrap.append(s);
    } else if (homeTab === 'autores') {
      const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Autores e escritores'));
      if (!d.authors.length) s.append(make('p', 'Nenhum autor publicado ainda.', 'pf-empty'));
      else {
        const g = make('div', undefined, 'bg-authors-grid');
        for (const au of d.authors) {
          const card = navLink('', { b: au.blogSlug }, 'pf-card bg-author-card');
          card.append(avatarNode(au.name, au.avatar, 52));
          const txt = make('div');
          txt.append(make('strong', au.name), make('small', au.blogTitle), make('small', `${plural(au.articlesCount, 'artigo', 'artigos')} · ${plural(au.followersCount, 'seguidor', 'seguidores')}`));
          card.append(txt); g.append(card);
        }
        s.append(g);
      }
      wrap.append(s);
    } else if (homeTab === 'seguindo') {
      const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Blogs que você acompanha'));
      const g = make('div', undefined, 'bg-blog-grid'); d.followedBlogs.forEach(b => g.append(blogCardNode(b)));
      s.append(d.followedBlogs.length ? g : make('p', 'Você ainda não acompanha nenhum Blog.', 'pf-empty')); wrap.append(s);
    } else if (homeTab === 'favoritos') {
      const s = make('section', undefined, 'bg-section'); s.append(make('h2', 'Artigos salvos nos favoritos'));
      const g = make('div', undefined, 'bg-art-grid'); d.favoriteArticles.forEach(a => g.append(articleCardNode(a)));
      s.append(d.favoriteArticles.length ? g : make('p', 'Você ainda não salvou artigos favoritos.', 'pf-empty')); wrap.append(s);
    } else if (homeTab === 'legado' && legacy) {
      const s = make('section', undefined, 'bg-section');
      s.append(make('h2', `Acervo recuperado do Etnias 1.0 (${legacy.total})`));
      if (!legacy.items.length) s.append(make('p', 'Nenhum texto encontrado neste filtro.', 'pf-empty'));
      else {
        const g = make('div', undefined, 'area-grid area-grid-blogs');
        for (const x of legacy.items) {
          const a = navLink('', { id: x.id }, 'area-card');
          const fig = make('div', undefined, 'area-card-cover');
          if (x.cover || x.image) { const im = make('img'); im.src = x.cover || x.image; im.alt = ''; im.loading = 'lazy'; fig.append(im); }
          else { fig.classList.add('is-empty'); fig.append(make('span', (x.title || '?').slice(0, 1).toLocaleUpperCase('pt-BR'), 'area-card-initial')); }
          const body = make('div', undefined, 'area-card-body');
          body.append(make('small', [x.category, fmtDate(String(x.createdAt || '').replace(' ', 'T'))].filter(Boolean).join(' · '), 'area-card-meta'), noI18n(make('strong', x.title)));
          if (x.excerpt) body.append(noI18n(make('p', x.excerpt, 'area-card-excerpt')));
          a.append(fig, body); g.append(a);
        }
        s.append(g);
      }
      wrap.append(s);
    }

    root.replaceChildren(wrap);
  } catch (e) {
    root.replaceChildren(emptyState('Não foi possível carregar os Blogs', e.message, [['Recarregar', '/blogs/']]));
  }
}

function renderRoute() {
  const sp = new URLSearchParams(location.search);
  const id = sp.get('id');
  const b = sp.get('b');
  const a = sp.get('a');
  const meu = sp.get('meu');
  if (id && /^\d+$/.test(id)) return renderLegacyArticle(id);
  if (a) return renderArticlePage(a);
  if (b) return renderBlogPage(b);
  if (meu) return renderMyBlog(sp.get('aba') || 'visao', sp.get('editar') || '');
  return renderHome();
}

window.addEventListener('popstate', renderRoute);
renderRoute();
})();
