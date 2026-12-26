(function () {
'use strict';
// Comunidades v1.2 (Partes I, II, IV & V) — Visual Opy (Pantone Black 4 C, Terracota, Ocre, Areia & Floresta),
// Modo Cartões & Aldeias/Território, Painel do Dono e Matriz Completa de Moderadores (22 permissões).
const S = window.OpyShared; if (!S) return;
const { $, all, make, button, api, apiGet, change, toast, showError, avatarNode, emptyState, openProfile, plural, shrinkPhoto, renderPost } = S;

async function uploadCommunityImage(file, kind, communityId = '') {
  const shrunk = await shrinkPhoto(file);
  if (shrunk.size > 2 * 1024 * 1024) throw Error('Escolha imagem de até 2 MB.');
  const data = await new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(Error('Erro ao ler imagem.'));
    r.readAsDataURL(shrunk);
  });
  const payload = { action: 'community_media', kind, media: { name: shrunk.name, data }, ...(communityId ? { communityId } : {}) };
  return communityId ? change(payload) : api(payload);
}

const fmtDate = t => t ? new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(t)) : '—';
const fmtDay = t => t ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(t)) : '—';
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

let metaCache = null;
let viewMode = 'cards'; // 'cards' | 'territory'
let catFilter = '';
let qSearch = '';
let activeId = new URLSearchParams(location.search).get('c') || '';
let activeTab = 'feed';
let adminSub = 'visao';
let dialogSubmitFn = null;
let lastVisitedId = '';
let feedCache = { id: '', posts: [], hasMore: false, loading: false };
let statsCache = { id: '', data: null, loading: false };
let modSearchTimer = 0;

function permSet(c) {
  if (!c) return {};
  if (c.isOwner || c.actualRole === 'admin') {
    const out = {};
    (metaCache?.modPermissionGroups || []).forEach(g => g.items.forEach(i => { out[i.id] = true; }));
    return out;
  }
  return c.myModPerms || {};
}

function canDo(c, perm) {
  return !!permSet(c)[perm];
}

async function ensureMeta(communityId = '') {
  try {
    const d = await apiGet({ view: 'community_meta', ...(communityId ? { communityId } : {}) });
    if (d.categoriesTree) {
      metaCache = { categoriesTree: d.categoriesTree, modPermissionGroups: d.modPermissionGroups || [], modPresets: d.modPresets || {} };
    }
    if (communityId && d.stats) {
      statsCache = { id: communityId, data: d.stats, loading: false };
    }
    render();
  } catch {}
}

function openDialog(title, submitLabel, buildBody, onSubmit) {
  const dlg = $('#community-dialog'); if (!dlg) return;
  $('#community-dialog-title').textContent = title;
  const subBtn = $('#community-dialog-submit');
  subBtn.textContent = submitLabel || 'Confirmar';
  subBtn.hidden = !submitLabel;
  const err = $('#community-dialog-error'); err.hidden = true; err.textContent = '';
  const body = $('#community-dialog-body'); body.replaceChildren();
  buildBody(body);
  dialogSubmitFn = onSubmit;
  if (!dlg.open) dlg.showModal();
}

function joinOrRequest(c) {
  const qs = c.entryQuestions || [];
  const needsApproval = (c.visibility === 'private' || c.requireJoinApproval);
  if (c.joined || c.pending || !needsApproval || !qs.length) {
    return change({ action: c.joined ? 'community_leave' : 'community_join', communityId: c.id });
  }
  openDialog('Pedir entrada em ' + c.name, 'Enviar pedido', body => {
    body.append(make('p', 'A administração da comunidade analisará suas respostas.', 'community-dialog-hint'));
    qs.forEach((q, i) => {
      const l = make('label', q);
      const t = make('textarea'); t.name = 'answer' + i; t.required = true; t.maxLength = 500; t.rows = 2;
      l.append(t); body.append(l);
    });
  }, form => change({ action: 'community_join', communityId: c.id, answers: qs.map((_, i) => form.elements['answer' + i].value) }));
}

function openCreateDialog() {
  const catsTree = metaCache?.categoriesTree || [];
  const cats = catsTree.length ? catsTree.map(c => c.name) : ['Projeto & Rede', 'Saberes & Educação', 'Território & Guardiões', 'Cultura & Audiovisual', 'Economia & Articulação', 'Saúde & Bem-viver', 'Música & Artes', 'Línguas & Tradução', 'Mulheres & Juventude', 'Esporte & Lazer', 'Notícias & Eventos', 'Artesanato & Empreendedorismo'];
  openDialog('Criar nova comunidade', 'Enviar para aprovação', body => {
    const lName = make('label', 'Nome da comunidade');
    const iName = make('input'); iName.name = 'name'; iName.id = 'community-create-name'; iName.required = true; iName.minLength = 3; iName.maxLength = 60; iName.placeholder = 'Ex.: Rede de Guardiões da Floresta';
    lName.append(iName);

    const lBio = make('label', 'Bio / apresentação resumida');
    const iBio = make('input'); iBio.name = 'bio'; iBio.maxLength = 240; iBio.placeholder = 'Frase curta que resume o coletivo';
    lBio.append(iBio);

    const lCat = make('label', 'Categoria');
    const sCat = make('select'); sCat.name = 'category'; sCat.id = 'community-create-category';
    cats.forEach(c => sCat.append(new Option(c, c)));
    lCat.append(sCat);

    const lTheme = make('label', 'Tema (opcional)');
    const sTheme = make('select'); sTheme.name = 'theme';
    const syncThemes = () => {
      const found = catsTree.find(x => x.name === sCat.value);
      sTheme.replaceChildren(new Option('Selecione um tema (opcional)', ''), ...((found?.themes || []).map(t => new Option(t.name, t.name))));
    };
    sCat.onchange = syncThemes; syncThemes();
    lTheme.append(sTheme);

    const lPriv = make('label', 'Tipo de comunidade e privacidade');
    const sPriv = make('select'); sPriv.name = 'visibility'; sPriv.id = 'community-create-privacy';
    sPriv.append(
      new Option('Pública — encontrável nas buscas; posts públicos vão ao feed geral', 'public'),
      new Option('Privada — entrada por aprovação/convite; publicações restritas a membros', 'private')
    );
    lPriv.append(sPriv);

    const lReqJoin = make('label', undefined, 'pg-check-row');
    const cReqJoin = make('input'); cReqJoin.type = 'checkbox'; cReqJoin.name = 'requireJoinApproval';
    lReqJoin.append(cReqJoin, make('span', 'Exigir aprovação mesmo em comunidade pública (§41)'));
    const syncJoinRow = () => { lReqJoin.hidden = sPriv.value === 'private'; };

    const lPost = make('label', 'Quem pode publicar');
    const sPost = make('select'); sPost.name = 'postingMode';
    sPost.append(new Option('Aberta — participantes publicam', 'open'), new Option('Restrita — somente dono, admins e moderadores', 'staff'));
    lPost.append(sPost);

    const qBox = make('fieldset', undefined, 'community-entry-questions');
    qBox.append(make('legend', 'Perguntas de entrada (opcional)'), make('small', 'Exibidas a quem solicitar entrada na comunidade privada.'));
    for (let i = 0; i < 3; i++) {
      const lq = make('label', 'Pergunta ' + (i + 1));
      const iq = make('input'); iq.name = 'entryQuestion' + i; iq.maxLength = 200;
      lq.append(iq); qBox.append(lq);
    }
    const syncPriv = () => { qBox.hidden = sPriv.value !== 'private'; syncJoinRow(); };
    sPriv.addEventListener('change', syncPriv); syncPriv();

    const lDesc = make('label', 'Descrição da finalidade');
    const tDesc = make('textarea'); tDesc.name = 'description'; tDesc.id = 'community-create-description'; tDesc.required = true; tDesc.minLength = 10; tDesc.maxLength = 600; tDesc.rows = 3; tDesc.placeholder = 'Explique os objetivos, temas e convivência desta comunidade…';
    lDesc.append(tDesc);

    const lRules = make('label', 'Regras de convivência e proteção cultural');
    const tRules = make('textarea'); tRules.name = 'rules'; tRules.id = 'community-create-rules'; tRules.maxLength = 1000; tRules.rows = 2; tRules.placeholder = 'Ex.: Respeito aos saberes tradicionais e protocolos culturais.';
    lRules.append(tRules);

    const mediaBox = make('fieldset', undefined, 'cm-create-media');
    mediaBox.append(make('legend', 'Foto e capa da comunidade (opcional)'));
    const hAv = make('input'); hAv.type = 'hidden'; hAv.name = 'avatarId';
    const hCov = make('input'); hCov.type = 'hidden'; hCov.name = 'coverId';
    const mRow = make('div', undefined, 'cm-create-media-row');
    const mkCreatePick = (kind, lbl, hiddenInput) => {
      const wrap = make('div', undefined, 'cm-create-media-slot');
      const prev = make('img', undefined, kind === 'avatar' ? 'cm-create-av-prev' : 'cm-create-cov-prev');
      prev.hidden = true; prev.alt = '';
      const inp = make('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.hidden = true;
      const b = make('button', lbl, 'preview-secondary'); b.type = 'button'; b.onclick = () => inp.click();
      inp.onchange = async () => {
        const f = inp.files?.[0]; if (!f) return;
        b.disabled = true; const orig = b.textContent; b.textContent = 'Enviando…';
        try {
          const r = await uploadCommunityImage(f, kind);
          if (r?.mediaId) {
            hiddenInput.value = r.mediaId;
            prev.src = r.url || `/api/media?id=${r.mediaId}`;
            prev.hidden = false;
            b.textContent = kind === 'avatar' ? 'Trocar foto' : 'Trocar capa';
            toast(kind === 'avatar' ? 'Foto pronta!' : 'Capa pronta!');
          }
        } catch (err) { showError(err.message); b.textContent = orig; }
        finally { b.disabled = false; inp.value = ''; }
      };
      wrap.append(prev, inp, b);
      mRow.append(wrap);
    };
    mkCreatePick('avatar', '📷 Escolher foto', hAv);
    mkCreatePick('cover', '🖼️ Escolher capa', hCov);
    mediaBox.append(hAv, hCov, mRow);

    const note = make('p', 'Sua comunidade passará por análise da equipe Etnias antes de aparecer publicamente (§17).', 'community-dialog-hint');
    body.append(lName, lBio, mediaBox, lCat, lTheme, lPriv, lReqJoin, lPost, qBox, lDesc, lRules, note);
  }, async form => {
    const eq = [0, 1, 2].map(i => form.elements['entryQuestion' + i]?.value.trim() || '').filter(Boolean);
    const res = await change({
      action: 'community_create',
      submitForApproval: true,
      name: form.elements.name.value,
      bio: form.elements.bio.value,
      avatarId: form.elements.avatarId?.value || '',
      coverId: form.elements.coverId?.value || '',
      category: form.elements.category.value,
      theme: form.elements.theme.value,
      visibility: form.elements.visibility.value,
      requireJoinApproval: form.elements.requireJoinApproval?.checked,
      postingMode: form.elements.postingMode.value,
      description: form.elements.description.value,
      rules: form.elements.rules.value,
      entryQuestions: eq
    });
    toast('Solicitação de comunidade enviada para aprovação!');
    if (res?.createdId) openDetail(res.createdId);
  });
}

function openDetail(id) {
  activeId = id || '';
  activeTab = 'feed';
  adminSub = 'visao';
  const u = new URL(location.href);
  if (activeId) u.searchParams.set('c', activeId); else u.searchParams.delete('c');
  history.replaceState(null, '', u.pathname + u.search);
  render();
}

function statusPill(c) {
  if (c.status === 'aguardando_aprovacao' || c.status === 'em_analise') return make('span', c.statusLabel || 'Em análise', 'pg-status-pill is-warn');
  if (c.status === 'correcao_solicitada') return make('span', 'Correção solicitada', 'pg-status-pill is-warn');
  if (c.status === 'rejeitada') return make('span', 'Rejeitada', 'pg-status-pill is-danger');
  return null;
}

function circularIndicators(c) {
  const row = make('div', undefined, 'cm-circles');
  const isPriv = c.visibility === 'private';
  const items = [
    [isPriv ? 'Privada' : 'Pública', 'Acesso', isPriv ? 'is-ochre' : 'is-forest'],
    [c.postingMode === 'staff' ? 'Restrita' : 'Aberta', 'Posts', c.postingMode === 'staff' ? 'is-muted' : 'is-terra'],
    [compact.format(c.membersCount || 0), 'Membros', 'is-forest'],
    [compact.format(c.postsCount || 0), 'Publicações', 'is-ochre']
  ];
  for (const [val, lbl, cls] of items) {
    const box = make('div', undefined, 'cm-circle-item');
    const dot = make('span', val, 'cm-circle-dot ' + cls);
    box.append(dot, make('small', lbl));
    row.append(box);
  }
  return row;
}

function memberCluster(c) {
  const row = make('div', undefined, 'cm-cluster');
  const avatars = make('div', undefined, 'cm-cluster-avs');
  const list = c.sampleMembers || [];
  list.slice(0, 5).forEach(m => {
    const av = avatarNode(m.name, m.avatar, 30);
    av.title = m.name;
    avatars.append(av);
  });
  const extra = Math.max(0, (c.membersCount || 0) - Math.min(5, list.length));
  if (extra > 0) avatars.append(make('span', `+${extra}`, 'cm-cluster-more'));
  row.append(avatars, make('small', plural(c.membersCount || 0, 'participante', 'participantes')));
  return row;
}

function buildCard(c) {
  const isPriv = c.visibility === 'private';
  const isPending = !!c.pending;
  const card = make('article', undefined, 'cm-card cm-tone-' + (c.coverTone || 'terracotta'));
  card.dataset.communityId = c.id;

  const cov = make('div', undefined, 'cm-card-cover');
  if (c.cover) {
    const im = make('img'); im.src = c.cover; im.alt = ''; im.loading = 'lazy';
    cov.append(im);
  }
  const pills = make('div', undefined, 'cm-card-pills');
  pills.append(make('span', isPriv ? 'Privada' : 'Pública', 'community-badge ' + (isPriv ? 'is-private' : 'is-public')));
  if (c.featured) pills.append(make('span', '★ Em destaque', 'pg-status-pill is-ok'));
  if (c.category) pills.append(make('span', c.category, 'community-badge is-category'));
  const st = statusPill(c); if (st) pills.append(st);
  cov.append(pills);

  const body = make('div', undefined, 'cm-card-body');
  const head = make('div', undefined, 'cm-card-head');
  const av = c.avatar ? Object.assign(make('img'), { src: c.avatar, alt: '', className: 'cm-card-av-img', width: 52, height: 52 }) : make('span', c.name.slice(0, 2).toUpperCase(), 'preview-avatar cm-card-av');
  const titleWrap = make('div', undefined, 'cm-card-titles');
  const titleBtn = make('button', c.name, 'community-card-title'); titleBtn.type = 'button';
  titleBtn.onclick = () => openDetail(c.id);
  titleWrap.append(titleBtn);
  if (c.theme) titleWrap.append(make('small', c.theme));
  head.append(av, titleWrap);

  const callout = make('div', undefined, 'cm-callout');
  callout.append(make('p', c.bio || c.description || 'Comunidade do Etnias.site'));

  const foot = make('div', undefined, 'cm-card-foot');
  foot.append(memberCluster(c));
  const acts = make('div', undefined, 'cm-card-acts');
  const openBtn = make('button', 'Abrir', 'preview-secondary'); openBtn.type = 'button';
  openBtn.onclick = () => openDetail(c.id);
  const jLabel = c.joined ? 'Participando ✓' : isPending ? 'Pedido enviado' : isPriv || c.requireJoinApproval ? 'Pedir entrada' : 'Participar';
  const jBtn = button(jLabel, () => joinOrRequest(c), acts);
  jBtn.className = c.joined || isPending ? 'preview-secondary' : 'opy-primary';
  jBtn.setAttribute('aria-pressed', String(c.joined));
  acts.prepend(openBtn);
  foot.append(acts);

  body.append(head, circularIndicators(c), callout, foot);
  card.append(cov, body);
  return card;
}

function buildTerritoryBoard(items, ws) {
  const wrap = make('div', undefined, 'cm-territory');
  const canvas = make('div', undefined, 'cm-board');
  canvas.setAttribute('aria-label', 'Mapa visual de aldeias e comunidades');
  const shown = items.slice(0, 8);
  shown.forEach((c, idx) => {
    const node = make('button', undefined, 'cm-pin cm-tone-' + (c.coverTone || 'terracotta'));
    node.type = 'button';
    node.style.setProperty('--pin-x', String(14 + ((idx * 23) % 72)) + '%');
    node.style.setProperty('--pin-y', String(18 + ((idx * 31) % 62)) + '%');
    node.onclick = () => openDetail(c.id);
    const av = c.avatar ? Object.assign(make('img'), { src: c.avatar, alt: '', className: 'cm-pin-img' }) : make('span', c.name.slice(0, 2).toUpperCase(), 'cm-pin-init');
    const badge = make('b', `+${c.membersCount || 0}`, 'cm-pin-count');
    const lbl = make('span', c.name, 'cm-pin-label');
    node.append(av, badge, lbl);
    canvas.append(node);
  });
  if (!shown.length) canvas.append(make('p', 'Nenhuma comunidade neste filtro.', 'pf-empty'));
  wrap.append(canvas);

  if (items.length) {
    const strip = make('div', undefined, 'cm-strip');
    strip.append(make('h3', 'Aldeias digitais em atividade'));
    const row = make('div', undefined, 'cm-strip-row');
    items.slice(0, 12).forEach(c => {
      const tile = make('button', undefined, 'cm-strip-tile'); tile.type = 'button';
      tile.onclick = () => openDetail(c.id);
      const av = c.avatar ? Object.assign(make('img'), { src: c.avatar, alt: '', className: 'cm-strip-img' }) : make('span', c.name.slice(0, 2).toUpperCase(), 'preview-avatar cm-strip-av');
      tile.append(av, make('strong', c.name), make('small', `${c.category} · ${plural(c.membersCount || 0, 'membro', 'membros')}`));
      row.append(tile);
    });
    strip.append(row);
    wrap.append(strip);
  }
  return wrap;
}

/* ================= DETALHE E PAINEL DO DONO (PARTE II & V) ================= */
function renderOwnerTeamPanel(c, panel) {
  const groups = metaCache?.modPermissionGroups || [];
  const presets = metaCache?.modPresets || {};
  const team = c.modTeam || { active: [], invites: [], history: [] };

  const sec1 = make('section', undefined, 'pf-card');
  sec1.append(make('h3', `Moderadores cadastrados (${team.active.length})`), make('p', 'Somente o dono da comunidade nomeia, ajusta permissões, suspende ou remove moderadores (§33).', 'set-desc'));
  if (!team.active.length) {
    sec1.append(make('p', 'Nenhum moderador ativo ainda. Use o formulário abaixo para convidar alguém do Etnias.', 'pf-empty'));
  } else {
    const ul = make('ul', undefined, 'cm-mod-list');
    for (const m of team.active) {
      const li = make('li', undefined, 'cm-mod-item');
      const top = make('div', undefined, 'cm-mod-head');
      const who = make('a', undefined, 'area-author-link'); who.href = '/perfil/?u=' + encodeURIComponent(m.key);
      who.append(avatarNode(m.name, m.avatar, 38), make('strong', m.name + (m.username ? ` · @${m.username}` : '')));
      const st = make('span', m.status === 'suspenso' ? 'Permissões suspensas' : 'Ativo', 'pg-status-pill ' + (m.status === 'suspenso' ? 'is-danger' : 'is-ok'));
      top.append(who, st);
      const granted = Object.entries(m.perms || {}).filter(([, v]) => v).map(([k]) => k);
      li.append(top, make('small', `Nomeado em ${fmtDate(m.appointedAt)} · ${granted.length} de 22 permissões ativas`));

      if (c.isOwner) {
        const acts = make('div', undefined, 'cm-mod-acts');
        const editBtn = make('button', 'Editar permissões', 'preview-secondary'); editBtn.type = 'button';
        editBtn.onclick = () => {
          openDialog(`Permissões de ${m.name}`, 'Salvar permissões', body => {
            const draft = { ...(m.perms || {}) };
            const presetRow = make('div', undefined, 'cm-preset-row');
            Object.entries(presets).forEach(([, pr]) => {
              const pb = make('button', pr.label, 'preview-secondary bg-mini-btn'); pb.type = 'button';
              pb.onclick = () => {
                Object.assign(draft, pr.perms);
                body.querySelectorAll('input[data-mod-perm]').forEach(cb => { cb.checked = !!draft[cb.dataset.modPerm]; });
              };
              presetRow.append(pb);
            });
            body.append(presetRow);
            groups.forEach(g => {
              const fs = make('fieldset', undefined, 'cm-perm-group');
              fs.append(make('legend', g.label));
              g.items.forEach(it => {
                const lb = make('label', undefined, 'pg-check-row');
                const cb = make('input'); cb.type = 'checkbox'; cb.dataset.modPerm = it.id; cb.checked = !!draft[it.id];
                cb.onchange = () => { draft[it.id] = cb.checked; };
                lb.append(cb, make('span', it.label)); fs.append(lb);
              });
              body.append(fs);
            });
          }, async form => {
            const next = {};
            form.querySelectorAll('input[data-mod-perm]').forEach(cb => { next[cb.dataset.modPerm] = cb.checked; });
            await change({ action: 'community_mod_update_perms', communityId: c.id, memberKey: m.key, perms: next });
            toast('Permissões atualizadas imediatamente.');
          });
        };
        acts.append(editBtn);

        if (m.status === 'suspenso') {
          const reat = make('button', 'Reativar permissões', 'opy-primary'); reat.type = 'button';
          reat.onclick = async () => { await change({ action: 'community_mod_reactivate', communityId: c.id, memberKey: m.key }); toast('Permissões reativadas.'); };
          acts.append(reat);
        } else {
          const susp = make('button', 'Suspender permissões', 'preview-secondary'); susp.type = 'button';
          susp.onclick = async () => {
            const reason = prompt(`Suspender temporariamente as permissões de ${m.name}? Ele continuará participante. Motivo (opcional):`, '');
            if (reason === null) return;
            await change({ action: 'community_mod_suspend', communityId: c.id, memberKey: m.key, reason });
            toast('Permissões suspensas temporariamente.');
          };
          acts.append(susp);
        }

        const rm = make('button', 'Remover da equipe', 'preview-secondary pg-danger'); rm.type = 'button';
        rm.onclick = async () => {
          if (!confirm('Tem certeza de que deseja remover este usuário da equipe de moderação? Ele continuará como participante comum e seu histórico será mantido.')) return;
          await change({ action: 'community_mod_remove', communityId: c.id, memberKey: m.key });
          toast('Moderador removido da equipe.');
        };
        acts.append(rm);
        li.append(acts);
      }
      ul.append(li);
    }
    sec1.append(ul);
  }

  if (team.invites?.length) {
    sec1.append(make('h4', `Convites aguardando resposta (${team.invites.length})`));
    const il = make('ul', undefined, 'cm-mod-list');
    team.invites.forEach(inv => {
      const li = make('li', undefined, 'cm-mod-item');
      li.append(make('strong', `${inv.name}${inv.username ? ' · @' + inv.username : ''}`), make('span', 'Aguardando resposta', 'pg-status-pill is-warn'));
      if (c.isOwner) {
        const cancel = make('button', 'Cancelar convite', 'preview-secondary'); cancel.type = 'button';
        cancel.onclick = async () => { await change({ action: 'community_mod_invite_cancel', communityId: c.id, inviteId: inv.id }); toast('Convite cancelado.'); };
        li.append(cancel);
      }
      il.append(li);
    });
    sec1.append(il);
  }
  panel.append(sec1);

  if (c.isOwner) {
    const sec2 = make('section', undefined, 'pf-card');
    sec2.append(make('h3', 'Adicionar moderador (§27)'), make('p', 'Pesquise um usuário cadastrado no Etnias.site, escolha as permissões e envie o convite.', 'set-desc'));
    const f = make('form', undefined, 'bg-form');
    const qIn = make('input'); qIn.type = 'search'; qIn.placeholder = 'Buscar pessoa por nome ou @usuário…'; qIn.autocomplete = 'off';
    const resBox = make('div', undefined, 'invite-results');
    const pickedBox = make('div', undefined, 'cm-mod-picked'); pickedBox.hidden = true;
    let selectedKey = '';

    qIn.oninput = () => {
      clearTimeout(modSearchTimer);
      modSearchTimer = setTimeout(async () => {
        const term = qIn.value.trim();
        if (term.length < 2) { resBox.replaceChildren(); return; }
        try {
          const d = await apiGet({ view: 'search', q: term });
          resBox.replaceChildren(...(d.people || []).filter(p => !p.own && p.key !== c.ownerKey).map(p => {
            const b = make('button', undefined, 'community-person'); b.type = 'button';
            b.append(avatarNode(p.name, p.avatar, 32), make('strong', p.name + (p.username ? ` · @${p.username}` : '')));
            b.onclick = () => {
              selectedKey = p.key;
              pickedBox.hidden = false;
              pickedBox.replaceChildren(avatarNode(p.name, p.avatar, 36), make('strong', `Selecionado: ${p.name}`), (() => { const a = make('a', 'Ver perfil', 'preview-secondary bg-mini-btn'); a.href = '/perfil/?u=' + encodeURIComponent(p.key); a.target = '_blank'; return a; })());
              resBox.replaceChildren();
            };
            return b;
          }));
        } catch {}
      }, 250);
    };

    const initialPerms = {};
    groups.forEach(g => g.items.forEach(i => { initialPerms[i.id] = true; }));
    const presetRow = make('div', undefined, 'cm-preset-row');
    presetRow.append(make('small', 'Perfis iniciais sugeridos (§41): '));
    Object.entries(presets).forEach(([, pr]) => {
      const pb = make('button', pr.label, 'preview-secondary bg-mini-btn'); pb.type = 'button';
      pb.onclick = () => {
        Object.assign(initialPerms, pr.perms);
        f.querySelectorAll('input[data-new-perm]').forEach(cb => { cb.checked = !!initialPerms[cb.dataset.newPerm]; });
      };
      presetRow.append(pb);
    });

    const permWrap = make('div', undefined, 'cm-perm-matrix');
    groups.forEach(g => {
      const fs = make('fieldset', undefined, 'cm-perm-group');
      fs.append(make('legend', g.label));
      g.items.forEach(it => {
        const lb = make('label', undefined, 'pg-check-row');
        const cb = make('input'); cb.type = 'checkbox'; cb.dataset.newPerm = it.id; cb.checked = !!initialPerms[it.id];
        cb.onchange = () => { initialPerms[it.id] = cb.checked; };
        lb.append(cb, make('span', it.label)); fs.append(lb);
      });
      permWrap.append(fs);
    });

    const sendBtn = make('button', 'Enviar convite para moderação', 'opy-primary'); sendBtn.type = 'submit';
    f.append(qIn, resBox, pickedBox, presetRow, permWrap, sendBtn);
    f.onsubmit = async e => {
      e.preventDefault();
      if (!selectedKey) { showError('Pesquise e selecione um usuário da rede primeiro.'); return; }
      sendBtn.disabled = true;
      try {
        await change({ action: 'community_mod_invite', communityId: c.id, memberKey: selectedKey, perms: initialPerms });
        toast('Convite de moderação enviado!');
      } catch (err) { showError(err.message); } finally { sendBtn.disabled = false; }
    };
    sec2.append(f);
    panel.append(sec2);
  }

  const sec3 = make('section', undefined, 'pf-card');
  sec3.append(make('h3', 'Permissões e histórico da equipe (§32)'));
  if (!(c.modLog || []).length && !(team.history || []).length) {
    sec3.append(make('p', 'Nenhuma atividade registrada pela equipe de moderação ainda.', 'pf-empty'));
  } else {
    const ul = make('ul', undefined, 'pf-facts');
    (c.modLog || []).slice(0, 40).forEach(l => ul.append(make('li', `${fmtDate(l.at)} · ${l.actorName}: ${l.action}${l.targetName ? ' → ' + l.targetName : ''}${l.reason ? ' (' + l.reason + ')' : ''}`)));
    sec3.append(ul);
  }
  panel.append(sec3);
}

function renderStatsPanel(c, panel) {
  if (statsCache.id !== c.id && !statsCache.loading) {
    statsCache = { id: c.id, data: null, loading: true };
    ensureMeta(c.id);
    panel.append(make('p', 'Carregando estatísticas…', 'pf-loading'));
    return;
  }
  const st = statsCache.data;
  if (!st) { panel.append(make('p', 'Carregando estatísticas…', 'pf-loading')); return; }

  const box = make('section', undefined, 'pf-card pg-stats');
  box.append(make('h3', 'Estatísticas e crescimento (§15)'));
  const g = make('dl', undefined, 'pg-stat-grid');
  [
    ['Participantes', compact.format(Number(st.membersTotal || 0))],
    ['Novos em 7d / 30d', `${compact.format(Number(st.members7d || 0))} / ${compact.format(Number(st.members30d || 0))}`],
    ['Publicações', compact.format(Number(st.postsTotal || 0))],
    ['Comentários', compact.format(Number(st.commentsTotal || 0))],
    ['Interações totais', compact.format(Number(st.interactionsTotal || 0))],
    ['Visualizações (total / 7d)', `${compact.format(Number(st.viewsTotal || 0))} / ${compact.format(Number(st.views7d || 0))}`]
  ].forEach(([k, v]) => { const d = make('div'); d.append(make('dt', k), make('dd', String(v))); g.append(d); });
  box.append(g);

  const bar = (title, key) => {
    const max = Math.max(1, ...st.series.map(x => x[key]));
    const ch = make('div', undefined, 'pg-chart'); ch.setAttribute('role', 'img'); ch.setAttribute('aria-label', title);
    st.series.forEach(x => { const sp = make('span'); sp.style.setProperty('--h', Math.round(x[key] / max * 100) + '%'); sp.title = `${fmtDay(x.day)}: ${x[key]}`; ch.append(sp); });
    const w = make('div'); w.append(make('h4', title), ch); return w;
  };
  box.append(bar('Visualizações nos últimos 14 dias', 'views'), bar('Novos participantes nos últimos 14 dias', 'members'));

  if (st.topPosts?.length) {
    box.append(make('h4', 'Conteúdos mais acessados e engajados'));
    const ul = make('ul', undefined, 'pf-facts');
    st.topPosts.forEach(p => ul.append(make('li', `${p.author}: "${p.text}" · ${p.reactions} reações · ${p.comments} comentários`)));
    box.append(ul);
  }
  if (st.topMembers?.length) {
    box.append(make('h4', 'Participação dos integrantes'));
    const ul = make('ul', undefined, 'pf-facts');
    st.topMembers.forEach(m => ul.append(make('li', `${m.name}: ${plural(m.postsCount, 'publicação', 'publicações')}`)));
    box.append(ul);
  }
  panel.append(box);
}

function renderAdminPanel(c, panel) {
  const perms = permSet(c);
  const subnav = make('nav', undefined, 'pg-subtabs');
  const subs = [['visao', 'Visão geral']];
  if (c.canManage) subs.push(['identidade', 'Identidade e Privacidade']);
  if (c.canManage) subs.push(['equipe', 'Equipe e Moderadores']);
  if (perms.reports_view || perms.reports_analyze || perms.org_announce || perms.members_block) subs.push(['moderacao', 'Moderação e Denúncias']);
  subs.push(['estatisticas', 'Estatísticas']);
  if (!subs.some(s => s[0] === adminSub)) adminSub = subs[0][0];

  subs.forEach(([id, label]) => {
    const b = make('button', label, 'pg-chip'); b.type = 'button';
    b.setAttribute('aria-current', String(adminSub === id));
    b.onclick = () => { adminSub = id; render(); };
    subnav.append(b);
  });
  panel.append(subnav);

  if (adminSub === 'visao') {
    const card = make('section', undefined, 'pf-card');
    card.append(make('h3', 'Visão geral da comunidade (§9)'));
    const g = make('dl', undefined, 'pg-stat-grid');
    [
      ['Participantes', c.membersCount],
      ['Solicitações pendentes', c.pendingRequests?.length || 0],
      ['Publicações', c.postsCount],
      ['Posts aguardando aprovação', c.pendingPostsCount || 0],
      ['Visualizações', c.viewsTotal || 0],
      ['Denúncias abertas', (c.reports || []).filter(r => r.status === 'aberta').length]
    ].forEach(([k, v]) => { const d = make('div'); d.append(make('dt', k), make('dd', String(v))); g.append(d); });
    card.append(g);
    if ((c.notices || []).length) {
      card.append(make('h4', 'Últimos comunicados da equipe'));
      const ul = make('ul', undefined, 'pf-facts');
      c.notices.slice(0, 5).forEach(n => ul.append(make('li', `${n.title}: ${n.text} (${n.byName})`)));
      card.append(ul);
    }
    panel.append(card);
  } else if (adminSub === 'identidade' && c.canManage) {
    const catsTree = metaCache?.categoriesTree || [];
    const cats = catsTree.length ? catsTree.map(x => x.name) : ['Projeto & Rede', 'Saberes & Educação', 'Território & Guardiões', 'Cultura & Audiovisual', 'Economia & Articulação', 'Saúde & Bem-viver', 'Música & Artes', 'Línguas & Tradução', 'Mulheres & Juventude', 'Esporte & Lazer', 'Notícias & Eventos', 'Artesanato & Empreendedorismo'];

    const mediaCard = make('section', undefined, 'pf-card');
    mediaCard.append(make('h3', 'Foto e imagem de capa (§10)'));
    const mRow = make('div', undefined, 'bg-actions-row');
    const mkUpload = (kind, lbl) => {
      const inp = make('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.hidden = true;
      const b = make('button', lbl, 'preview-secondary'); b.type = 'button'; b.onclick = () => inp.click();
      inp.onchange = async () => {
        let file = inp.files?.[0]; if (!file) return; b.disabled = true;
        try {
          file = await shrinkPhoto(file);
          if (file.size > 2 * 1024 * 1024) throw Error('Escolha imagem de até 2 MB.');
          const data = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(Error('Erro ao ler imagem.')); r.readAsDataURL(file); });
          await change({ action: 'community_media', communityId: c.id, kind, media: { name: file.name, data } });
          toast(kind === 'avatar' ? 'Foto atualizada!' : 'Capa atualizada!');
        } catch (err) { showError(err.message); } finally { b.disabled = false; inp.value = ''; }
      };
      mRow.append(inp, b);
    };
    mkUpload('avatar', c.avatar ? 'Trocar foto' : 'Enviar foto');
    mkUpload('cover', c.cover ? 'Trocar capa' : 'Enviar capa');
    mediaCard.append(mRow);
    panel.append(mediaCard);

    const f = make('form', undefined, 'pf-card bg-form');
    f.append(make('h3', 'Identidade, privacidade e controle de publicações (§10, §12, §13)'));
    const mkL = (lbl, el) => { const l = make('label'); l.append(make('span', lbl, 'pg-label'), el); return l; };
    const iName = make('input'); iName.required = true; iName.maxLength = 60; iName.value = c.name;
    const iBio = make('input'); iBio.maxLength = 240; iBio.value = c.bio || '';
    const sCat = make('select'); cats.forEach(x => sCat.append(new Option(x, x))); sCat.value = c.category;
    const iTheme = make('input'); iTheme.maxLength = 60; iTheme.value = c.theme || '';
    const sPriv = make('select');
    sPriv.append(new Option('Pública', 'public'), new Option('Privada', 'private')); sPriv.value = c.visibility || 'public';
    const sPost = make('select');
    sPost.append(new Option('Aberta: todos os participantes publicam', 'open'), new Option('Restrita: apenas dono, admins e moderadores', 'staff')); sPost.value = c.postingMode || 'open';
    const sDefVis = make('select');
    sDefVis.append(new Option('Padrão: publicações públicas', 'public'), new Option('Padrão: publicações privadas na comunidade', 'private')); sDefVis.value = c.defaultPostVisibility || 'public';

    const chk = (lbl, checked) => {
      const l = make('label', undefined, 'pg-check-row');
      const cb = make('input'); cb.type = 'checkbox'; cb.checked = !!checked;
      l.append(cb, make('span', lbl)); return [l, cb];
    };
    const [lJoinApp, cbJoinApp] = chk('Exigir aprovação para novos participantes', c.requireJoinApproval);
    const [lPostApp, cbPostApp] = chk('Exigir aprovação prévia das publicações (§12)', c.requirePostApproval);
    const [lInv, cbInv] = chk('Permitir que participantes convidem amigos da rede', c.allowMemberInvites !== false);
    const [lChat, cbChat] = chk('Exibir botão de bate-papo da comunidade', c.chatEnabled !== false);
    const [lCom, cbCom] = chk('Bloquear comentários nas publicações da comunidade', c.commentsOff);
    cbCom.onchange = async () => { await change({ action: 'community_comments', communityId: c.id, off: cbCom.checked }); };

    const tDesc = make('textarea'); tDesc.rows = 3; tDesc.maxLength = 600; tDesc.required = true; tDesc.value = c.description || '';
    const tRules = make('textarea'); tRules.rows = 3; tRules.maxLength = 1000; tRules.value = c.rules || '';
    const sv = make('button', c.status === 'correcao_solicitada' ? 'Salvar e reenviar para aprovação' : 'Salvar alterações', 'opy-primary'); sv.type = 'submit';
    f.append(mkL('Nome', iName), mkL('Bio', iBio), mkL('Categoria', sCat), mkL('Tema', iTheme), mkL('Privacidade', sPriv), mkL('Quem pode publicar', sPost), mkL('Visibilidade padrão das publicações', sDefVis), lJoinApp, lPostApp, lInv, lChat, lCom, mkL('Descrição', tDesc), mkL('Regras e protocolo cultural', tRules), sv);
    f.onsubmit = async e => {
      e.preventDefault(); sv.disabled = true;
      try {
        await change({
          action: 'community_update', communityId: c.id, name: iName.value, bio: iBio.value, category: sCat.value, theme: iTheme.value,
          visibility: sPriv.value, postingMode: sPost.value, defaultPostVisibility: sDefVis.value,
          requireJoinApproval: cbJoinApp.checked, requirePostApproval: cbPostApp.checked, allowMemberInvites: cbInv.checked,
          chatEnabled: cbChat.checked,
          description: tDesc.value, rules: tRules.value, resubmit: c.status === 'correcao_solicitada'
        });
        toast('Configurações salvas.');
      } catch (err) { showError(err.message); } finally { sv.disabled = false; }
    };
    panel.append(f);

    if (c.isOwner) {
      const dangerCard = make('section', undefined, 'pf-card');
      dangerCard.append(make('h3', 'Propriedade e exclusão da comunidade (§11.1 e §41)'));
      const otherAdmins = (c.admins || []).filter(a => a.key !== c.ownerKey);
      if (otherAdmins.length) {
        const tf = make('form', undefined, 'adm-inline');
        const sel = make('select'); otherAdmins.forEach(a => sel.append(new Option(a.name, a.key)));
        const trBtn = make('button', 'Transferir propriedade', 'preview-secondary'); trBtn.type = 'submit';
        tf.append(sel, trBtn);
        tf.onsubmit = async e => {
          e.preventDefault();
          if (!confirm('Transferir a propriedade da comunidade para este administrador? Você continuará como Administrador.')) return;
          await change({ action: 'community_transfer_owner', communityId: c.id, memberKey: sel.value });
          toast('Propriedade transferida.');
        };
        dangerCard.append(make('p', 'Transferir propriedade para um Administrador ativo:', 'set-desc'), tf);
      }
      const del = make('button', 'Remover comunidade', 'preview-secondary pg-danger'); del.type = 'button';
      del.onclick = async () => {
        if (!confirm(`Remover a comunidade "${c.name}"? As contas pessoais dos participantes permanecem intactas.`)) return;
        const reason = prompt('Informe o motivo da exclusão para registro de auditoria:', '');
        if (reason === null) return;
        await change({ action: 'community_delete', communityId: c.id, reason });
        toast('Comunidade removida.');
        openDetail('');
      };
      dangerCard.append(del);
      panel.append(dangerCard);
    }
  } else if (adminSub === 'equipe' && c.canManage) {
    renderOwnerTeamPanel(c, panel);
  } else if (adminSub === 'moderacao') {
    if (canDo(c, 'org_announce')) {
      const nf = make('form', undefined, 'pf-card bg-form');
      nf.append(make('h3', 'Publicar comunicado administrativo (§28E)'));
      const ti = make('input'); ti.required = true; ti.maxLength = 80; ti.placeholder = 'Título do aviso';
      const ms = make('textarea'); ms.required = true; ms.maxLength = 500; ms.rows = 2; ms.placeholder = 'Mensagem para a comunidade…';
      const pinLb = make('label', undefined, 'pg-check-row'); const pinCb = make('input'); pinCb.type = 'checkbox';
      if (!canDo(c, 'org_pin_notice')) pinCb.disabled = true;
      pinLb.append(pinCb, make('span', 'Fixar comunicado no topo do feed'));
      const sb = make('button', 'Publicar comunicado', 'opy-primary'); sb.type = 'submit';
      nf.append(ti, ms, pinLb, sb);
      nf.onsubmit = async e => { e.preventDefault(); await change({ action: 'community_announce', communityId: c.id, title: ti.value, text: ms.value, pinned: pinCb.checked }); toast('Comunicado publicado.'); };
      panel.append(nf);
    }

    if (canDo(c, 'reports_view')) {
      const repCard = make('section', undefined, 'pf-card');
      repCard.append(make('h3', `Denúncias na comunidade (${(c.reports || []).length})`));
      if (!(c.reports || []).length) repCard.append(make('p', 'Nenhuma denúncia registrada.', 'pf-empty'));
      else (c.reports || []).forEach(r => {
        const box = make('article', undefined, 'cm-mod-item');
        box.append(make('strong', `${r.reporterName}: ${r.reason}`), make('span', r.status || 'aberta', 'pg-status-pill is-warn'), make('small', fmtDate(r.createdAt)));
        if (canDo(c, 'reports_analyze') && !['resolvida', 'arquivada'].includes(r.status)) {
          const row = make('div', undefined, 'cm-mod-acts');
          row.append(
            button('Marcar resolvida', async () => { const note = prompt('Observação (opcional):', '') || ''; await change({ action: 'community_report_decide', communityId: c.id, reportId: r.id, decision: 'resolvida', note }); toast('Denúncia resolvida.'); }, row),
            ...(canDo(c, 'reports_escalate_owner') && !c.isOwner ? [button('Encaminhar ao dono', async () => { const note = prompt('Resumo para o dono:', '') || ''; await change({ action: 'community_report_decide', communityId: c.id, reportId: r.id, decision: 'encaminhar_dono', note }); toast('Encaminhada ao dono.'); }, row)] : []),
            button('Encaminhar à administração central', async () => { const note = prompt('Justificativa do encaminhamento:', '') || ''; await change({ action: 'community_report_decide', communityId: c.id, reportId: r.id, decision: 'encaminhar_central', note }); toast('Encaminhada à Maloca dos Caciques.'); }, row)
          );
          box.append(row);
        }
        repCard.append(box);
      });
      panel.append(repCard);
    }

    if ((c.memberSuspensions || []).length || (c.banned || []).length) {
      const sCard = make('section', undefined, 'pf-card');
      sCard.append(make('h3', 'Suspensões e bloqueios ativos'));
      (c.memberSuspensions || []).forEach(s => {
        const row = make('div', undefined, 'community-member-row');
        row.append(make('strong', `${s.name} (suspenso ${s.days}d: ${s.reason})`), button('Encerrar suspensão', () => change({ action: 'community_member_unsuspend', communityId: c.id, memberKey: s.key }), row));
        sCard.append(row);
      });
      (c.banned || []).forEach(b => {
        const row = make('div', undefined, 'community-member-row');
        row.append(make('strong', `${b.name} (bloqueado)`), button('Desbloquear', () => change({ action: 'community_unban', communityId: c.id, memberKey: b.key }), row));
        sCard.append(row);
      });
      panel.append(sCard);
    }
  } else if (adminSub === 'estatisticas') {
    renderStatsPanel(c, panel);
  }
}

function renderDetail(c, ws) {
  const discovery = $('#communities-discovery', ws), detail = $('#community-detail', ws);
  discovery.hidden = true; detail.hidden = false;
  document.body.classList.add('is-community-open');

  if (lastVisitedId !== c.id) {
    lastVisitedId = c.id;
    change({ action: 'community_visit', communityId: c.id }).catch(() => {});
  }

  const isPriv = c.visibility === 'private';
  const canViewContent = !isPriv || c.joined || c.canModerate;
  const keepDraft = (() => { const t = $('#community-post-text', detail); if (!t || !t.value) return null; return { id: detail.dataset.draftId, value: t.value, focus: document.activeElement === t, start: t.selectionStart, end: t.selectionEnd }; })();
  detail.dataset.draftId = c.id;
  detail.replaceChildren();

  const backRow = make('div', undefined, 'community-detail-nav');
  const backBtn = make('button', '← Todas as comunidades', 'preview-secondary'); backBtn.type = 'button';
  backBtn.onclick = () => openDetail('');
  backRow.append(backBtn); detail.append(backRow);

  const stPill = statusPill(c);
  if (stPill) {
    const sb = make('div', undefined, 'pg-banner is-warn');
    sb.append(stPill, make('span', c.status === 'correcao_solicitada' ? ` Correção solicitada: ${c.correctionNote || ''}` : ' Esta comunidade aguarda aprovação central do Etnias.site antes de ficar visível para todos.'));
    detail.append(sb);
  }

  const hero = make('header', undefined, 'community-hero cm-detail-hero cm-tone-' + (c.coverTone || 'terracotta'));
  const cover = make('div', undefined, 'community-cover cm-detail-cover');
  if (c.cover) { const cim = make('img'); cim.src = c.cover; cim.alt = 'Capa de ' + c.name; cover.append(cim); }
  const badgeRow = make('div', undefined, 'community-badges');
  badgeRow.append(make('span', isPriv ? 'Comunidade privada' : 'Comunidade pública', 'community-badge ' + (isPriv ? 'is-private' : 'is-public')), make('span', c.category + (c.theme ? ' · ' + c.theme : ''), 'community-badge is-category'));
  cover.append(badgeRow);
  const attachHeroPicker = (kind, lbl, hostEl, cls) => {
    const inp = make('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp'; inp.hidden = true;
    const b = make('button', lbl, cls); b.type = 'button'; b.onclick = () => inp.click();
    inp.onchange = async () => {
      const f = inp.files?.[0]; if (!f) return;
      b.disabled = true; const orig = b.textContent; b.textContent = 'Enviando…';
      try {
        await uploadCommunityImage(f, kind, c.id);
        toast(kind === 'avatar' ? 'Foto da comunidade atualizada!' : 'Capa da comunidade atualizada!');
      } catch (err) { showError(err.message); b.textContent = orig; }
      finally { b.disabled = false; inp.value = ''; }
    };
    hostEl.append(inp, b);
  };
  if (c.canManage) attachHeroPicker('cover', c.cover ? '🖼️ Trocar capa' : '🖼️ Adicionar capa', cover, 'cm-hero-cover-btn');

  const headBody = make('div', undefined, 'community-hero-body');
  const titleRow = make('div', undefined, 'community-hero-title-row');
  const av = c.avatar ? Object.assign(make('img'), { src: c.avatar, alt: '', className: 'cm-detail-av-img', width: 64, height: 64 }) : make('span', c.name.slice(0, 2).toUpperCase(), 'preview-avatar community-detail-avatar');
  const avWrap = make('div', undefined, 'cm-hero-av-wrap');
  avWrap.append(av);
  if (c.canManage) attachHeroPicker('avatar', '📷', avWrap, 'cm-hero-av-btn');
  const titleWrap = make('div');
  const h2 = make('h2', c.name); h2.id = 'community-detail-title';
  titleWrap.append(h2, make('small', `Criada em ${fmtDate(c.createdAt)} · Responsável: ${c.owner?.name || 'Equipe Etnias'}`));
  titleRow.append(avWrap, titleWrap);

  const actionBar = make('div', undefined, 'community-hero-actions');
  const jLbl = c.joined ? 'Sair da comunidade' : c.pending ? 'Cancelar solicitação (pendente)' : (isPriv || c.requireJoinApproval) ? 'Solicitar participação' : 'Participar da comunidade';
  const jBtn = button(jLbl, () => joinOrRequest(c), actionBar);
  jBtn.id = 'community-detail-join';
  jBtn.className = c.joined || c.pending ? 'preview-secondary' : 'opy-primary';
  jBtn.setAttribute('aria-pressed', String(c.joined));
  if (c.joined && c.chatEnabled !== false) {
    button('Participar do bate-papo', async () => {
      let key = c.chatKey;
      if (!key) {
        const res = await change({ action: 'community_chat', communityId: c.id });
        key = res?.chatKey || ((S.state?.communities || []).find(x => x.id === c.id) || {}).chatKey;
      }
      if (key) location.href = '/chat/?p=' + encodeURIComponent(key);
    }, actionBar).className = 'opy-primary';
  }
  if ((c.joined && c.allowMemberInvites && !isPriv) || canDo(c, 'members_invite')) {
    button('Convidar pessoa', () => {
      openDialog('Convidar para ' + c.name, 'Enviar convite', body => {
        const lbl = make('label', 'Procure a pessoa pelo nome ou usuário');
        const q = make('input'); q.type = 'search'; q.autocomplete = 'off'; q.placeholder = 'Nome, @usuário ou povo'; lbl.append(q);
        const hidden = make('input'); hidden.type = 'hidden'; hidden.name = 'memberKey';
        const list = make('div', undefined, 'invite-results');
        let timer;
        q.addEventListener('input', () => {
          clearTimeout(timer);
          timer = setTimeout(async () => {
            const term = q.value.trim(); if (term.length < 2) { list.replaceChildren(); return; }
            try {
              const d = await apiGet({ view: 'search', q: term, excludeCommunity: c.id });
              list.replaceChildren(...(d.people || []).filter(p => !p.own).map(p => {
                const b = make('button', undefined, 'community-person'); b.type = 'button';
                b.append(avatarNode(p.name, p.avatar, 32), make('strong', p.name + (p.username ? ' · @' + p.username : '')));
                b.onclick = () => { hidden.value = p.key; all('.community-person', list).forEach(x => x.setAttribute('aria-selected', String(x === b))); };
                return b;
              }));
            } catch {}
          }, 250);
        });
        body.append(lbl, hidden, list);
      }, form => {
        const k = form.elements.memberKey?.value; if (!k) { showError('Escolha uma pessoa na lista.'); return; }
        return change({ action: 'community_invite', communityId: c.id, memberKey: k });
      });
    }, actionBar);
  }
  const repBtn = button('Denunciar', () => {
    openDialog('Denunciar comunidade ' + c.name, 'Registrar denúncia', body => {
      const l = make('label', 'Descreva o motivo para a moderação');
      const ta = make('textarea'); ta.name = 'reason'; ta.required = true; ta.minLength = 5; ta.maxLength = 500; ta.rows = 3;
      l.append(ta); body.append(l);
    }, form => change({ action: 'community_report', communityId: c.id, reason: form.elements.reason.value }));
  }, actionBar); repBtn.className = 'post-delete';

  headBody.append(titleRow, circularIndicators(c), make('p', c.bio || c.description, 'community-hero-desc'), actionBar);
  hero.append(cover, headBody);
  detail.append(hero);

  const tabs = make('nav', undefined, 'feed-float community-tabs');
  const tabDefs = [
    ['feed', `Feed (${c.postsCount || 0}${(c.pendingPostsCount && canDo(c, 'posts_approve')) ? ' · ' + c.pendingPostsCount + ' pend.' : ''})`],
    ['members', `Participantes (${c.membersCount || 0}${(c.pendingRequests?.length && canDo(c, 'members_view')) ? ' · ' + c.pendingRequests.length : ''})`],
    ['rules', 'Informações']
  ];
  if (c.canManage || c.canModerate) tabDefs.push(['admin', 'Administração']);
  if (!tabDefs.some(t => t[0] === activeTab)) activeTab = 'feed';
  for (const [id, label] of tabDefs) {
    const b = make('button', label); b.type = 'button'; b.dataset.communityTab = id;
    b.setAttribute('aria-pressed', String(activeTab === id));
    b.onclick = () => { activeTab = id; render(); };
    tabs.append(b);
  }
  detail.append(tabs);

  const panel = make('div', undefined, 'community-tab-panel');
  if (activeTab === 'feed') {
    const pinnedNotices = (c.notices || []).filter(n => n.pinned);
    pinnedNotices.forEach(n => {
      const nb = make('div', undefined, 'pg-banner is-ok');
      nb.append(make('strong', `📌 ${n.title}: `), make('span', n.text));
      panel.append(nb);
    });

    if (c.joined && c.canPost === false) {
      panel.append(make('div', undefined, 'community-join-banner').appendChild(make('p', 'Nesta comunidade só administração/moderação publica (ou sua conta está temporariamente suspensa).')).parentNode);
    } else if (c.joined) {
      const cf = make('form', undefined, 'preview-composer community-inline-composer'); cf.id = 'community-post-form';
      const lb = make('label', `Publicar em ${c.name}`, 'community-compose-label'); lb.htmlFor = 'community-post-text';
      const ta = make('textarea'); ta.id = 'community-post-text'; ta.required = true; ta.maxLength = 5000; ta.rows = 3;
      ta.placeholder = `Compartilhe com os participantes de ${c.name}…`;
      const row = make('div', undefined, 'preview-publish-row');
      let visSel = null;
      if (isPriv) {
        row.append(make('small', 'Comunidade privada: visível apenas aos participantes aprovados.'));
      } else {
        const vl = make('label', 'Visibilidade: ');
        visSel = make('select');
        visSel.append(new Option('Pública (vai ao feed geral)', 'public'), new Option('Privada (só membros desta comunidade)', 'private'));
        visSel.value = c.defaultPostVisibility || 'public';
        vl.append(visSel);
        row.append(vl);
      }
      const sub = make('button', c.requirePostApproval && !canDo(c, 'posts_approve') ? 'Enviar para aprovação' : 'Publicar na comunidade', 'opy-primary'); sub.type = 'submit';
      row.append(sub);
      const cStatus = make('p', undefined, 'preview-feedback'); cStatus.setAttribute('role', 'status');
      cf.append(lb, ta, row, cStatus);
      cf.onsubmit = async e => {
        e.preventDefault(); sub.disabled = true; cStatus.textContent = 'Publicando…';
        try {
          await change({ action: 'publish', text: ta.value, audience: 'public', communityId: c.id, ...(visSel ? { communityPostVisibility: visSel.value } : {}) });
          ta.value = ''; feedCache.id = ''; cStatus.textContent = c.requirePostApproval && !canDo(c, 'posts_approve') ? 'Publicação enviada para aprovação da moderação.' : 'Publicação compartilhada!';
          render();
        } catch (err) { cStatus.textContent = err.message; } finally { sub.disabled = false; }
      };
      if (keepDraft && keepDraft.id === c.id) { ta.value = keepDraft.value; if (keepDraft.focus) queueMicrotask(() => ta.focus({ preventScroll: true })); }
      panel.append(cf);
    } else {
      const hint = make('div', undefined, isPriv ? 'community-private-gate' : 'community-join-banner');
      hint.append(make('p', isPriv ? 'Esta comunidade é privada. Solicite entrada acima para ver e publicar.' : 'Participe desta comunidade para publicar e interagir.'));
      panel.append(hint);
    }

    if (canViewContent) {
      if (feedCache.id !== c.id && !feedCache.loading) {
        feedCache = { id: c.id, posts: [], hasMore: false, loading: true };
        apiGet({ view: 'posts', community: c.id }).then(d => {
          if (feedCache.id !== c.id) return;
          feedCache = { id: c.id, posts: d.posts || [], hasMore: !!d.hasMore, loading: false };
          render();
        }).catch(() => { feedCache.loading = false; });
      }
      const pendingPosts = feedCache.posts.filter(p => p.communityApproval === 'pending');
      if (pendingPosts.length && canDo(c, 'posts_approve')) {
        const pq = make('section', undefined, 'pf-card');
        pq.append(make('h3', `Publicações aguardando aprovação (${pendingPosts.length})`));
        pendingPosts.forEach(p => {
          const card = make('div', undefined, 'cm-mod-item');
          card.append(make('strong', p.author), make('p', p.text.slice(0, 220)));
          const acts = make('div', undefined, 'cm-mod-acts');
          acts.append(
            button('Aprovar', async () => { await change({ action: 'community_post_approve', communityId: c.id, postId: p.id }); feedCache.id = ''; toast('Publicação aprovada.'); render(); }, acts),
            button('Recusar', async () => { await change({ action: 'community_post_reject', communityId: c.id, postId: p.id }); feedCache.id = ''; toast('Publicação recusada.'); render(); }, acts)
          );
          card.append(acts); pq.append(card);
        });
        panel.append(pq);
      }

      const normalPosts = feedCache.posts.filter(p => p.communityApproval !== 'pending');
      const sorted = c.pinnedPostId ? [...normalPosts].sort((a, b) => (b.id === c.pinnedPostId) - (a.id === c.pinnedPostId)) : normalPosts;
      if (sorted.length) {
        sorted.forEach(p => {
          const el = renderPost(p, c);
          if (p.id === c.pinnedPostId) { el.classList.add('is-pinned'); el.prepend(make('p', '📌 Publicação fixada', 'post-pinned-label')); }
          if (p.communityVisibility === 'private') el.prepend(make('small', '🔒 Visível apenas na comunidade', 'pg-muted'));
          if (p.communityHidden) el.prepend(make('small', '👁 Oculta pela moderação', 'pg-warn-inline'));
          panel.append(el);
        });
      } else if (feedCache.loading) panel.append(make('p', 'Carregando publicações…', 'pf-empty'));
      else panel.append(emptyState('Nenhuma publicação ainda', 'Seja a primeira pessoa a compartilhar algo com esta comunidade.'));
    }
  } else if (activeTab === 'members') {
    if ((canDo(c, 'members_approve') || canDo(c, 'members_reject')) && c.pendingRequests?.length) {
      const rq = make('section', undefined, 'community-requests-box');
      rq.append(make('h3', `Solicitações pendentes (${c.pendingRequests.length})`));
      c.pendingRequests.forEach(req => {
        const row = make('div', undefined, 'community-member-row');
        row.append(avatarNode(req.name, req.avatar, 38), make('strong', req.name));
        const acts = make('div', undefined, 'community-member-actions');
        if (canDo(c, 'members_approve')) { const b = button('Aprovar', () => change({ action: 'community_approve', communityId: c.id, memberKey: req.key }), acts); b.className = 'opy-primary'; }
        if (canDo(c, 'members_reject')) button('Recusar', () => change({ action: 'community_reject', communityId: c.id, memberKey: req.key }), acts);
        row.append(acts); rq.append(row);
        if (req.answers?.length) {
          const dl = make('dl', undefined, 'community-request-answers');
          req.answers.forEach((a, i) => dl.append(make('dt', (c.entryQuestions || [])[i] || 'Pergunta ' + (i + 1)), make('dd', a || '—')));
          rq.append(dl);
        }
      });
      panel.append(rq);
    }

    if (canDo(c, 'members_invite')) {
      const lkCard = make('section', undefined, 'pf-card');
      lkCard.append(make('h3', 'Convidar por link (§6 e §11)'));
      const lr = make('div', undefined, 'community-links-new');
      const daysSel = make('select'); [[1, '1 dia'], [7, '7 dias'], [30, '30 dias']].forEach(([d, t]) => daysSel.append(new Option(t, d))); daysSel.value = '7';
      const mkLk = button('Gerar link de convite', () => change({ action: 'community_link_create', communityId: c.id, days: Number(daysSel.value) }), lr); mkLk.className = 'opy-primary';
      lr.prepend(daysSel); lkCard.append(lr);
      const lList = make('ul', undefined, 'community-links-list');
      (c.inviteLinks || []).forEach(l => {
        const url = location.origin + '/grupos/?c=' + encodeURIComponent(c.id) + '&convite=' + encodeURIComponent(l.token);
        const li = make('li');
        li.append(make('span', `Expira em ${fmtDate(l.expiresAt)} · ${plural(l.uses || 0, 'entrada', 'entradas')}`), button('Copiar link', () => navigator.clipboard?.writeText(url).then(() => toast('Link copiado!'))), button('Revogar', () => change({ action: 'community_link_revoke', communityId: c.id, token: l.token })));
        lList.append(li);
      });
      lkCard.append(lList);
      panel.append(lkCard);
    }

    const memCard = make('section', undefined, 'pf-card community-members-list');
    memCard.append(make('h3', `Participantes (${c.membersCount})`));
    const mSearch = make('input'); mSearch.type = 'search'; mSearch.placeholder = 'Pesquisar integrantes…'; mSearch.className = 'cm-mem-search';
    const ul = make('div');
    const paintMembers = () => {
      const q = mSearch.value.trim().toLowerCase();
      ul.replaceChildren();
      (c.members || []).filter(m => !q || `${m.name} ${m.username}`.toLowerCase().includes(q)).forEach(m => {
        const row = make('div', undefined, 'community-member-row');
        const whoBtn = make('button', undefined, 'community-person'); whoBtn.type = 'button';
        whoBtn.onclick = () => openProfile(m.key, m.name, m.avatar);
        whoBtn.append(avatarNode(m.name, m.avatar, 36), make('strong', m.name));
        const rLabel = m.actualRole === 'owner' ? 'Dono' : m.role === 'admin' ? 'Administrador' : m.role === 'moderator' ? (m.modSuspended ? 'Mod (suspenso)' : 'Moderador') : 'Participante';
        const rBadge = make('span', rLabel, 'community-role-badge is-' + m.role);
        row.append(whoBtn, rBadge);
        if (m.key !== `id:${S.state?.me?.id}` && m.key !== c.ownerKey && (c.isOwner || c.canManage || canDo(c, 'members_remove') || canDo(c, 'members_block'))) {
          const acts = make('div', undefined, 'community-member-actions');
          if (c.isOwner && m.role !== 'admin') button('Tornar admin', () => confirm(`Nomear ${m.name} como Administrador?`) && change({ action: 'community_role', communityId: c.id, memberKey: m.key, role: 'admin' }), acts);
          if (c.isOwner && m.role === 'admin') button('Retirar admin', () => change({ action: 'community_role', communityId: c.id, memberKey: m.key, role: 'member' }), acts);
          if (canDo(c, 'reports_analyze')) button('Advertir', () => { const r = prompt(`Motivo da advertência para ${m.name}:`); if (r) change({ action: 'community_member_warn', communityId: c.id, memberKey: m.key, reason: r }); }, acts);
          if (canDo(c, 'members_remove')) button('Suspender 7d', () => { const r = prompt(`Motivo da suspensão de 7 dias para ${m.name}:`); if (r) change({ action: 'community_member_suspend', communityId: c.id, memberKey: m.key, days: 7, reason: r }); }, acts);
          if (canDo(c, 'members_remove')) button('Remover', () => confirm(`Remover ${m.name}?`) && change({ action: 'community_remove_member', communityId: c.id, memberKey: m.key }), acts);
          if (canDo(c, 'members_block')) button('Bloquear', () => confirm(`Bloquear ${m.name}?`) && change({ action: 'community_remove_member', communityId: c.id, memberKey: m.key, ban: true }), acts);
          row.append(acts);
        }
        ul.append(row);
      });
    };
    mSearch.oninput = paintMembers;
    paintMembers();
    memCard.append(mSearch, ul);
    panel.append(memCard);
  } else if (activeTab === 'rules') {
    const card = make('article', undefined, 'pf-card community-rules-card');
    card.append(
      make('h3', 'Propósito e bio'),
      make('p', c.bio || c.description || '—'),
      make('h3', 'Descrição completa'),
      make('p', c.description || '—'),
      make('h3', 'Regras de convivência e proteção cultural'),
      make('p', c.rules || 'Respeito mútuo, escuta ativa e proteção aos saberes tradicionais.'),
      make('h3', 'Privacidade e acesso'),
      make('p', isPriv ? 'Comunidade Privada: conteúdo e publicações restritos aos integrantes aprovados.' : 'Comunidade Pública: aberta à rede, respeitando a visibilidade de cada publicação.')
    );
    panel.append(card);
  } else if (activeTab === 'admin' && (c.canManage || c.canModerate)) {
    renderAdminPanel(c, panel);
  }

  detail.append(panel);
}

function render() {
  const ws = $('#communities-workspace');
  if (!ws || !S.state?.communities) return;
  const list = Array.isArray(S.state.communities) ? S.state.communities : (S.state.communities.list || []);
  const current = activeId ? list.find(x => x.id === activeId) : null;
  if (activeId && !current) activeId = '';
  if (current) {
    renderDetail(current, ws);
    return;
  }

  const discovery = $('#communities-discovery', ws), detail = $('#community-detail', ws);
  discovery.hidden = false; detail.hidden = true;
  document.body.classList.remove('is-community-open');

  // Convites pendentes: entrada em comunidade + convites de moderação (§27.2 e §34)
  const invBox = $('#communities-invitations', ws);
  const memberInvites = list.filter(c => c.invited);
  const modInvites = list.filter(c => c.myModInvite);
  if (invBox) {
    invBox.hidden = !memberInvites.length && !modInvites.length;
    invBox.replaceChildren(
      ...modInvites.map(c => {
        const row = make('div', undefined, 'community-invite-banner cm-mod-invite-banner');
        const permCount = Object.values(c.myModInvite.perms || {}).filter(Boolean).length;
        row.append(make('p', `Convite de moderação: ${c.myModInvite.invitedByName} convidou você para moderar "${c.name}" (${permCount} permissões configuradas).`));
        const acts = make('div', undefined, 'community-member-actions');
        const acc = button('Aceitar moderação', async () => { await change({ action: 'community_mod_invite_respond', communityId: c.id, inviteId: c.myModInvite.id, accept: true }); toast('Você agora integra a moderação!'); }, acts); acc.className = 'opy-primary';
        button('Recusar', async () => { await change({ action: 'community_mod_invite_respond', communityId: c.id, inviteId: c.myModInvite.id, accept: false }); toast('Convite recusado.'); }, acts);
        row.append(acts);
        return row;
      }),
      ...memberInvites.map(inv => {
        const row = make('div', undefined, 'community-invite-banner');
        row.append(make('p', `Convite para participar de "${inv.name}" (${inv.visibility === 'private' ? 'Privada' : 'Pública'}).`));
        const acts = make('div', undefined, 'community-member-actions');
        const acc = button('Aceitar convite', () => change({ action: 'community_accept_invite', communityId: inv.id }), acts); acc.className = 'opy-primary';
        button('Recusar', () => change({ action: 'community_decline_invite', communityId: inv.id }), acts);
        row.append(acts);
        return row;
      })
    );
  }

  // Barra de filtros limpa: Todas · Minhas comunidades + seletor de categorias (evita 20 botões na tela)
  const cats = metaCache?.categoriesTree?.map(x => x.name) || ['Projeto & Rede', 'Saberes & Educação', 'Território & Guardiões', 'Cultura & Audiovisual', 'Economia & Articulação'];
  if (!catFilter) catFilter = ws.dataset.defaultFilter || 'all';
  const catWrap = $('#communities-categories', ws);
  if (catWrap) {
    const scopeBtns = [['all', 'Todas'], ['joined', 'Minhas comunidades']].map(([k, lbl]) => {
      const b = make('button', lbl, 'cm-scope-btn'); b.type = 'button'; b.dataset.communityCat = k;
      b.setAttribute('aria-pressed', String(catFilter === k));
      b.onclick = () => { catFilter = k; render(); };
      return b;
    });
    const catSel = make('select', undefined, 'cm-cat-select');
    catSel.setAttribute('aria-label', 'Filtrar comunidades por categoria');
    catSel.append(new Option('Todas as categorias', ''));
    cats.forEach(c => catSel.append(new Option(c, c)));
    catSel.value = (catFilter !== 'all' && catFilter !== 'joined') ? catFilter : '';
    catSel.onchange = () => { catFilter = catSel.value || 'all'; render(); };
    catWrap.replaceChildren(...scopeBtns, catSel);
  }

  let modeBar = $('#cm-view-switch', ws);
  if (!modeBar && catWrap) {
    modeBar = make('div', undefined, 'cm-view-switch'); modeBar.id = 'cm-view-switch';
    const b1 = make('button', 'Cartões', 'pg-chip'); b1.type = 'button'; b1.dataset.cmMode = 'cards';
    const b2 = make('button', 'Aldeias e Conexões', 'pg-chip'); b2.type = 'button'; b2.dataset.cmMode = 'territory';
    b1.onclick = () => { viewMode = 'cards'; render(); };
    b2.onclick = () => { viewMode = 'territory'; render(); };
    modeBar.append(b1, b2);
    catWrap.after(modeBar);
  }
  if (modeBar) {
    all('[data-cm-mode]', modeBar).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cmMode === viewMode)));
  }

  const q = qSearch.trim().toLocaleLowerCase('pt-BR');
  const items = list.filter(c => {
    if (catFilter === 'joined' && !c.joined) return false;
    if (catFilter !== 'all' && catFilter !== 'joined' && c.category !== catFilter) return false;
    if (q && !(`${c.name} ${c.bio || ''} ${c.description} ${c.category} ${c.theme || ''}`).toLocaleLowerCase('pt-BR').includes(q)) return false;
    return true;
  });

  const grid = $('#communities-list', ws);
  if (grid) {
    grid.className = viewMode === 'territory' ? 'cm-territory-host' : 'communities-grid cm-cards-grid';
    if (viewMode === 'territory') {
      grid.replaceChildren(buildTerritoryBoard(items, ws));
    } else if (!items.length) {
      grid.replaceChildren(emptyState('Nenhuma comunidade neste filtro', 'Tente outra categoria ou solicite a criação de uma comunidade.', [['Criar comunidade', openCreateDialog]]));
    } else {
      grid.replaceChildren(...items.map(buildCard));
    }
  }
}

function wireWorkspace() {
  const ws = $('#communities-workspace');
  if (!ws) return;
  const sIn = $('#communities-search', ws);
  if (sIn) {
    sIn.oninput = e => { qSearch = e.target.value; render(); };
  }
  const createBtn = $('#community-create-open', ws);
  if (createBtn && !createBtn.dataset.v12) {
    createBtn.dataset.v12 = '1';
    const clone = createBtn.cloneNode(true);
    createBtn.replaceWith(clone);
    clone.onclick = openCreateDialog;
  }
  const dlgForm = $('#community-dialog-form');
  if (dlgForm && !dlgForm.dataset.v12) {
    dlgForm.dataset.v12 = '1';
    const cloneForm = dlgForm.cloneNode(true);
    dlgForm.replaceWith(cloneForm);
    $('#community-dialog-cancel', cloneForm)?.addEventListener('click', () => $('#community-dialog')?.close());
    cloneForm.addEventListener('submit', async e => {
      e.preventDefault();
      if (!dialogSubmitFn) return;
      const sub = $('#community-dialog-submit', cloneForm), err = $('#community-dialog-error', cloneForm);
      sub.disabled = true; err.hidden = true;
      try { await dialogSubmitFn(e.target); $('#community-dialog')?.close(); }
      catch (error) { err.textContent = error.message; err.hidden = false; }
      finally { sub.disabled = false; }
    });
  }
  ensureMeta();
  render();
}

window.OpyCommunities = { render, wireWorkspace };
if ($('#communities-workspace')) wireWorkspace();
})();
