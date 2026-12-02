// Módulo MOMENTOS: reprodutor vertical 9:16 com controle de reprodução automática, qualidade, legendas e moderação.
// Curtir, comentar, compartilhar, salvar, seguir e denunciar usam as mesmas ações oficiais do feed.
(function () {
'use strict';
const S = window.OpyShared;
if (!S) return;
const { make, change, toast, showError, openProfile, avatarNode } = S;
let muted = true;
const total = p => Object.values(p.reactions || {}).reduce((a, b) => a + b, 0);
const clip = p => p.media?.kind === 'video' ? p.media : p.repostOf?.media?.kind === 'video' ? p.repostOf.media : null;

function parseVttTime(str) {
  const parts = String(str || '').trim().replace(',', '.').split(':').map(Number);
  if (parts.some(Number.isNaN)) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

function parseVttCues(vtt) {
  const blocks = String(vtt || '').replace(/\r\n?/g, '\n').replace(/^WEBVTT[^\n]*\n*/i, '').split(/\n{2,}/);
  const cues = [];
  for (const blk of blocks) {
    const lines = blk.split('\n').filter(Boolean);
    const arrowIdx = lines.findIndex(l => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const [a, b] = lines[arrowIdx].split('-->');
    const start = parseVttTime(a);
    const end = parseVttTime(String(b || '').trim().split(/\s+/)[0]);
    const txt = lines.slice(arrowIdx + 1).join('\n').trim();
    if (txt) cues.push({ start, end: end > start ? end : start + 240, text: txt });
  }
  return cues;
}

function grid(posts) {
  const box = make('div', undefined, 'opy-vgrid'); box.setAttribute('aria-label', 'Momentos');
  const list = posts.filter(clip);
  list.forEach((p, i) => {
    const tile = make('button', undefined, 'opy-vtile'); tile.type = 'button';
    tile.setAttribute('aria-label', 'Assistir momento de ' + p.author + (p.text ? ': ' + p.text.slice(0, 60) : ''));
    let thumb;
    if (clip(p).poster) { thumb = make('img'); thumb.src = clip(p).poster; thumb.alt = ''; thumb.loading = 'lazy'; thumb.decoding = 'async'; }
    else { thumb = document.createElement('video'); thumb.muted = true; thumb.playsInline = true; thumb.preload = 'metadata'; thumb.src = clip(p).url + '#t=0.1'; thumb.setAttribute('aria-hidden', 'true'); }
    tile.append(thumb, make('span', '♥ ' + total(p), 'opy-vtile-meta')); tile.onclick = () => open(list, i); box.append(tile);
  });
  return box;
}

// Primeira vez no MOMENTOS (Seção 10): escolha salva na conta. Opção 1 (Não ativar) é a padrão e recomendada.
function askAutoplay() {
  if (S.state?.me?.videoAutoplay) return Promise.resolve();
  return new Promise(resolve => {
    const d = make('dialog', undefined, 'community-dialog momentos-ask'); d.setAttribute('aria-labelledby', 'momentos-ask-title');
    const h = make('h2', 'Reprodução automática · MOMENTOS'); h.id = 'momentos-ask-title';
    const actions = make('div', undefined, 'community-dialog-actions');
    let picked = '';
    const choose = (value, label, cls) => { const b = make('button', label, cls); b.type = 'button'; b.onclick = () => { picked = value; d.close(); }; actions.append(b); return b; };
    const safe = choose('off', 'Não ativar (recomendado)', 'opy-primary');
    choose('on', 'Ativar', 'preview-secondary');
    d.append(h, make('p', 'Deseja ativar a reprodução automática nos MOMENTOS? A opção "Não ativar" economiza dados móveis e bateria, e você pode mudar quando quiser em Configurações.'), actions);
    d.addEventListener('close', async () => {
      d.remove();
      if (picked) { try { await change({ action: 'video_prefs', autoplay: picked }); } catch (e) { showError(e.message); } }
      resolve();
    });
    document.body.append(d); d.showModal(); safe.focus({ preventScroll: true });
  });
}

// Toque na capa de um momento no feed: abre o reprodutor MOMENTOS vertical 9:16 sem tela intermediária.
async function openClip(p, posts) {
  await askAutoplay();
  const list = (posts || []).filter(clip);
  let i = list.findIndex(x => x.id === p.id);
  if (i < 0) { list.unshift(p); i = 0; }
  open(list, i);
}

// Abas do MOMENTOS (Seguindo / Para você) e atalho para as lives, no topo do reprodutor.
const TABS = [['following', 'Seguindo'], ['foryou', 'Para você']];
let tab = 'foryou';
async function loadTab(which) {
  const d = await S.apiGet({ view: 'posts', kind: 'videos', limit: 30, ...(which === 'following' ? { feed: 'following' } : {}) });
  return (d.posts || []).filter(clip);
}
async function openTabs(which = tab) {
  tab = which;
  try {
    await askAutoplay();
    const list = await loadTab(which);
    open(list, 0, { tabs: true });
  } catch (e) { showError(e.message); }
}
function tabBar(dlg) {
  const bar = make('div', undefined, 'vp-tabs'); bar.setAttribute('role', 'tablist');
  for (const [id, label] of TABS) {
    const b = make('button', label, 'vp-tab'); b.type = 'button'; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(tab === id));
    b.onclick = () => { if (tab !== id) openTabs(id); }; bar.append(b);
  }
  const create = make('button', '+ Momento', 'vp-tab vp-tab-create'); create.type = 'button'; create.setAttribute('aria-label', 'Gravar ou enviar um momento');
  create.onclick = () => { dlg.close(); if (window.OpyCreator) window.OpyCreator.open('momento'); else if (window.OpyComposer) window.OpyComposer.open('video'); };
  bar.append(create);
  const live = make('button', 'LIVE', 'vp-tab vp-tab-live'); live.type = 'button'; live.setAttribute('aria-label', 'Ver lives');
  live.onclick = () => { dlg.close(); if (window.OpyFeedView) window.OpyFeedView('live'); else document.querySelector('[data-feed-view="live"]')?.click(); };
  bar.append(live);
  return bar;
}

function open(list, start, opts = {}) {
  let dlg = document.getElementById('opy-vplayer');
  if (!dlg) {
    dlg = make('dialog'); dlg.id = 'opy-vplayer'; dlg.setAttribute('aria-label', 'Reprodutor MOMENTOS');
    dlg.addEventListener('close', () => { dlg.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); dlg.replaceChildren(); document.documentElement.classList.remove('sv-lock'); });
    dlg.addEventListener('cancel', e => { e.preventDefault(); dlg.close(); });
    document.body.append(dlg);
  }
  const track = make('div', undefined, 'vp-track');
  const close = make('button', '✕', 'vp-close'); close.type = 'button'; close.setAttribute('aria-label', 'Fechar MOMENTOS'); close.onclick = () => dlg.close();
  const sound = make('button', '', 'vp-sound'); sound.type = 'button';
  const paintSound = () => { sound.textContent = muted ? '🔇' : '🔊'; sound.setAttribute('aria-label', muted ? 'Ativar som' : 'Desativar som'); track.querySelectorAll('video').forEach(v => { v.muted = muted; }); };
  sound.onclick = () => { muted = !muted; paintSound(); };
  const qMap = { saver: '360p Economia', auto: 'Qualidade Auto', hd: '1080p HD' };
  const qBadge = make('span', qMap[S.state?.me?.videoQuality || 'auto'] || 'Qualidade Auto', 'vp-quality-badge');
  dlg.replaceChildren(track, qBadge, close, sound);
  if (opts.tabs) dlg.append(tabBar(dlg));
  if (!list.length) track.append(make('p', tab === 'following' ? 'Quem você segue ainda não publicou momentos. Veja os da aba Para você.' : 'Ainda não há momentos para assistir.', 'vp-empty-tab'));
  list.forEach(p => track.append(slide(p, dlg, track)));
  if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add('sv-lock'); }
  paintSound();
  // Carrega só o momento da tela; do próximo, só os metadados. Os demais ficam sem arquivo, para não gastar dados.
  const slides = [...track.querySelectorAll('.vp-slide')]; let current = -1;
  const syncTrackOrient = sl => { if (sl?.dataset?.orient) track.dataset.orient = sl.dataset.orient; };
  const load = (i, preload) => { const v = slides[i]?.querySelector('video'); if (!v) return; if (!v.getAttribute('src')) v.src = v.dataset.src; v.preload = preload; };
  const unload = i => { const v = slides[i]?.querySelector('video'); if (v && v.getAttribute('src')) { v.pause(); v.removeAttribute('src'); v.load(); } };
  const activate = i => {
    if (i === current) return; current = i;
    slides.forEach((_, j) => { if (j !== i && j !== i + 1) unload(j); });
    load(i, 'auto'); load(i + 1, 'metadata');
    slides.forEach((sl, j) => { const v = sl.querySelector('video'); if (j !== i) v.pause(); });
    syncTrackOrient(slides[i]);
    const v = slides[i].querySelector('video'); v.muted = muted;
    v.play().catch(() => { muted = true; paintSound(); v.play().catch(() => {}); });
  };
  const onDeviceRotate = () => { if (current >= 0) syncTrackOrient(slides[current]); };
  window.addEventListener('orientationchange', onDeviceRotate);
  window.addEventListener('resize', onDeviceRotate);
  const io = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting && e.intersectionRatio > 0.6) activate(slides.indexOf(e.target));
  }, { root: track, threshold: [0, 0.6, 1] });
  track.querySelectorAll('.vp-slide').forEach(s => io.observe(s));
  dlg.addEventListener('close', () => { io.disconnect(); window.removeEventListener('orientationchange', onDeviceRotate); window.removeEventListener('resize', onDeviceRotate); }, { once: true });
  track.children[start]?.scrollIntoView({ block: 'start' });
  close.focus({ preventScroll: true });
}

function captionFrag(text) {
  const frag = document.createDocumentFragment();
  let last = 0;
  for (const m of String(text || '').matchAll(/(#[\p{L}\p{N}_]+)/gu)) {
    if (m.index > last) frag.append(document.createTextNode(text.slice(last, m.index)));
    const span = make('span', m[1], 'vp-hashtag');
    frag.append(span);
    last = m.index + m[0].length;
  }
  if (last < String(text || '').length) frag.append(document.createTextNode(String(text).slice(last)));
  return frag;
}

function slide(p, dlg, track) {
  const s = make('section', undefined, 'vp-slide'); s.setAttribute('aria-label', 'Momento de ' + p.author);
  const c = clip(p);
  if (c.orientation) s.dataset.orient = c.orientation;
  const v = document.createElement('video'); v.dataset.src = c.url; if (c.poster) v.poster = c.poster; v.loop = true; v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'none'; v.muted = muted;
  v.addEventListener('loadedmetadata', () => {
    if (!v.videoWidth || !v.videoHeight) return;
    const orient = v.videoHeight > v.videoWidth ? 'portrait' : 'landscape';
    s.dataset.orient = orient;
    if (track && s.getBoundingClientRect().top > -40 && s.getBoundingClientRect().top < 40) track.dataset.orient = orient;
  });
  v.addEventListener('click', () => { v.paused ? v.play().catch(() => {}) : v.pause(); });

  // Topo esquerdo: pílula translúcida com avatar, nome e @usuario.
  const topLeft = make('div', undefined, 'vp-top-left');
  const who = make('button', undefined, 'vp-author vp-author-pill'); who.type = 'button';
  const meta = make('span', undefined, 'vp-author-meta');
  const person = (S.state?.directory || []).find(x => x.key === p.authorKey);
  const handle = person?.username ? '@' + person.username : (p.authorKey?.startsWith('id:') ? '@' + p.author.toLowerCase().replace(/[^a-z0-9]+/g, '') : '');
  meta.append(make('strong', p.author), ...(handle ? [make('small', handle)] : []));
  who.append(avatarNode(p.author, p.avatar, 36), meta);
  who.onclick = () => { dlg.close(); openProfile(p.authorKey, p.author, p.avatar); };
  topLeft.append(who);
  if (!p.own && String(p.authorKey || '').startsWith('id:') && !p.following) {
    const plus = make('button', '+', 'vp-follow'); plus.type = 'button'; plus.setAttribute('aria-label', 'Seguir ' + p.author);
    plus.onclick = async e => { e.stopPropagation(); plus.disabled = true; try { await change({ action: 'follow', authorKey: p.authorKey, following: true }); p.following = true; plus.remove(); toast('Você agora segue ' + p.author + '.'); } catch (err) { plus.disabled = false; showError(err.message); } };
    topLeft.append(plus);
  }

  // Menu circular ... no topo direito.
  const moreWrap = make('div', undefined, 'vp-more');
  const moreBtn = make('button', '⋯', 'vp-more-btn'); moreBtn.type = 'button'; moreBtn.setAttribute('aria-label', 'Mais opções');
  const moreMenu = make('div', undefined, 'vp-more-menu'); moreMenu.hidden = true;
  moreBtn.onclick = e => { e.stopPropagation(); moreMenu.hidden = !moreMenu.hidden; };

  // Base esquerda: legenda branca com hashtags em terracota.
  const info = make('div', undefined, 'vp-info');
  if (p.text) {
    const cap = make('p', undefined, 'vp-text');
    cap.append(captionFrag(p.text));
    info.append(cap);
  }

  // Cápsula vertical em vidro fosco escuro com os 5 ícones: Curtir, Comentar, Repostar, Compartilhar, Salvar.
  const side = make('div', undefined, 'vp-actions');
  const icSvg = d => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
  const act = (svgHtml, label, fn) => {
    const b = make('button', undefined, 'vp-act'); b.type = 'button'; b.setAttribute('aria-label', label);
    const ic = make('span', undefined, 'vp-icon'); ic.innerHTML = svgHtml;
    const n = make('span', '', 'vp-count');
    b.append(ic, n); b.onclick = fn; side.append(b); return [b, n];
  };
  const [like, likeN] = act(icSvg('<path d="M12 20.5s-6.8-4.4-6.8-8.8A3.8 3.8 0 0 1 12 8.6a3.8 3.8 0 0 1 6.8 3.1c0 4.4-6.8 8.8-6.8 8.8z"/>'), 'Curtir', async () => {
    const defId = window.OpyDefaultReaction ? window.OpyDefaultReaction() : 'like';
    const next = p.reaction ? '' : defId; const prev = { reaction: p.reaction, reactions: { ...p.reactions } };
    p.reactions = { ...p.reactions }; if (p.reaction) p.reactions[p.reaction] = Math.max(0, (p.reactions[p.reaction] || 1) - 1); if (next) p.reactions[next] = (p.reactions[next] || 0) + 1; p.reaction = next; paint();
    try { await change({ action: 'react', postId: p.id, reaction: next }); } catch (e) { Object.assign(p, prev); paint(); showError(e.message); }
  });
  like.classList.add('vp-act-like');
  const [, comN] = act(icSvg('<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>'), 'Comentar', () => comments(p, s, comN));
  const [repostBtn, repostN] = act(icSvg('<path d="M17 2l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>'), 'Repostar', async () => {
    repostBtn.disabled = true;
    try {
      await change({ action: 'repost', postId: p.id, text: '' });
      p.shares = (p.shares || 0) + 1;
      paint();
      toast('Momento repostado no seu feed.');
    } catch (e) { showError(e.message); }
    finally { repostBtn.disabled = false; }
  });
  const [, shareN] = act(icSvg('<path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7"/><path d="M16 6l-4-4-4 4"/><path d="M12 2v13"/>'), 'Compartilhar', () => {
    const url = p.audience === 'public' ? location.origin + '/p/' + encodeURIComponent(p.id) + '/' : location.origin + '/#post-' + p.id;
    if (navigator.share) navigator.share({ title: 'Momento de ' + p.author + ' · Etnias', text: (p.text || '').slice(0, 120), url }).catch(() => {});
    else navigator.clipboard?.writeText(url).then(() => toast('Link do momento copiado.')).catch(() => {});
  });
  const [save, saveN] = act(icSvg('<path d="M7 4h10a1 1 0 0 1 1 1v15l-6-3.4L6 20V5a1 1 0 0 1 1-1z"/>'), 'Salvar', async () => {
    p.saved = !p.saved; paint();
    try { await change({ action: 'save', postId: p.id }); toast(p.saved ? 'Momento salvo.' : 'Removido dos salvos.'); } catch (e) { p.saved = !p.saved; paint(); showError(e.message); }
  });
  save.classList.add('vp-act-save');

  // Legendas manuais, arquivos VTT/SRT e suporte a línguas indígenas (Seção 12) dentro do menu ...
  let subOverlay = null;
  if (Array.isArray(p.subtitles) && p.subtitles.length) {
    const tracks = p.subtitles.map(t => ({ ...t, cues: parseVttCues(t.vtt) }));
    let trackIdx = 0;
    subOverlay = make('div', '', 'vp-sub-overlay');
    const syncCue = () => {
      const tr = tracks[trackIdx];
      if (!tr || !tr.cues.length) { subOverlay.hidden = true; subOverlay.textContent = ''; return; }
      const nowT = v.currentTime || 0;
      const hit = tr.cues.find(c => nowT >= c.start && nowT <= c.end);
      subOverlay.textContent = hit ? hit.text : '';
      subOverlay.hidden = !hit;
    };
    const ccItem = make('button', `Legendas: ${tracks[0].lang}`, 'vp-more-item'); ccItem.type = 'button';
    ccItem.onclick = () => {
      trackIdx = trackIdx < tracks.length - 1 ? trackIdx + 1 : -1;
      const tr = tracks[trackIdx];
      ccItem.textContent = tr ? `Legendas: ${tr.lang}` : 'Legendas: Desligadas';
      moreMenu.hidden = true;
      syncCue();
    };
    moreMenu.append(ccItem);
    v.addEventListener('timeupdate', syncCue);
    v.addEventListener('loadeddata', syncCue);
    syncCue();
  }

  const repItem = make('button', 'Denunciar momento', 'vp-more-item'); repItem.type = 'button';
  repItem.onclick = async () => {
    moreMenu.hidden = true;
    const reason = prompt('Informe o motivo da denúncia deste momento:');
    if (!reason || !reason.trim()) return;
    try { await change({ action: 'report', postId: p.id, reason: reason.trim() }); toast('Momento denunciado à moderação.'); }
    catch (err) { showError(err.message); }
  };
  moreMenu.append(repItem);
  moreWrap.append(moreBtn, moreMenu);
  s.addEventListener('click', () => { moreMenu.hidden = true; });

  function paint() {
    like.setAttribute('aria-pressed', String(!!p.reaction)); likeN.textContent = String(total(p));
    comN.textContent = String((p.comments || []).length);
    repostN.textContent = String(p.shares || 0);
    shareN.textContent = '';
    save.setAttribute('aria-pressed', String(!!p.saved)); save.setAttribute('aria-label', p.saved ? 'Remover dos salvos' : 'Salvar'); saveN.textContent = '';
  }
  paint();
  s.append(v, ...(subOverlay ? [subOverlay] : []), topLeft, moreWrap, info, side);
  return s;
}

// Comentários do vídeo numa folha por cima do próprio vídeo, sem sair do player.
function comments(p, s, counter) {
  s.querySelector('.vp-sheet')?.remove();
  const sheet = make('div', undefined, 'vp-sheet'); sheet.setAttribute('role', 'region'); sheet.setAttribute('aria-label', 'Comentários');
  const head = make('div', undefined, 'vp-sheet-head'); head.append(make('strong', 'Comentários'));
  const x = make('button', '✕', 'vp-sheet-close'); x.type = 'button'; x.setAttribute('aria-label', 'Fechar comentários'); x.onclick = () => sheet.remove(); head.append(x);
  const list = make('ol', undefined, 'vp-comments');
  const paintList = () => { list.replaceChildren(...(p.comments || []).map(c => { const li = make('li'); li.append(make('strong', c.author), make('span', c.text)); return li; })); if (!list.children.length) list.append(make('li', 'Seja a primeira pessoa a comentar.', 'vp-empty')); };
  const form = make('form', undefined, 'vp-form'); const input = make('input'); input.maxLength = 500; input.placeholder = 'Comente…'; input.setAttribute('aria-label', 'Seu comentário');
  const send = make('button', 'Enviar', 'opy-primary'); send.type = 'submit'; form.append(input);
  if (window.OpyEmoji?.toggle) { const [eb, ebox] = window.OpyEmoji.toggle(input); ebox.classList.add('vp-emoji-box'); form.append(eb, ebox); }
  form.append(send);
  form.onsubmit = async e => {
    e.preventDefault(); const text = input.value.trim(); if (!text) return; send.disabled = true;
    try {
      await change({ action: 'comment', postId: p.id, text });
      const fresh = (S.state?.posts || []).find(x => x.id === p.id);
      p.comments = fresh?.comments || [...(p.comments || []), { author: S.state?.me?.name || 'Você', text }];
      input.value = ''; paintList(); counter.textContent = String(p.comments.length);
    } catch (err) { showError(err.message); } finally { send.disabled = false; }
  };
  paintList(); sheet.append(head, list, form); s.append(sheet); input.focus({ preventScroll: true });
}

window.OpyVideos = { grid, open, openClip, openTabs };
}());
