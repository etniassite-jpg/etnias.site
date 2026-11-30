/* Etnias.site 2.0 — Painel Admin: Módulo Organização Etnias (Etapa 2) */
(function () {
  'use strict';

  const SUBTABS = [
    ['visao', 'Visão Geral'],
    ['membros', 'Membros'],
    ['diretoria', 'Diretoria'],
    ['departamentos', 'Departamentos'],
    ['cargos', 'Cargos e Funções'],
    ['permissoes', 'Permissões'],
    ['convites', 'Convites'],
    ['auditoria', 'Histórico e Auditoria'],
    ['chat', '💬 Chat dos Administradores']
  ];

  const STATUS_LABEL = { active: 'Ativo', leave: 'Afastado', ended: 'Encerrado' };
  const STATUS_TONE = { active: 'ok', leave: 'warn', ended: 'bad' };
  const DEPT_ICONS = {
    scale: '⚖️', gear: '⚙️', rocket: '🚀', sparkles: '✨',
    megaphone: '📣', bulb: '💡', trend: '📈', headset: '🎧'
  };

  let sub = 'visao';
  let memberFilter = '';
  let deptFilter = '';
  let statusFilter = '';

  window.OpyAdminOrgView = function ({ data, el, btn, pill, table, fmtDate, ask, act, toast, render }) {
    const org = data.organization;
    if (!org) return el('p', 'Sem permissão ou dados da Organização Etnias.', 'adm-muted');
    const perms = data.perms || {};
    const canMembers = !!perms.org_members_manage;
    const canStruct = !!perms.org_structure_manage;
    const canPublic = !!perms.org_public_manage;
    const canInvites = !!perms.org_invites_manage;

    const root = el('div', undefined, 'org-wrap');

    const head = el('div', undefined, 'org-head');
    const titleSide = el('div', undefined, 'org-head-title');
    const badgeIcon = el('span', '👥', 'org-head-icon');
    const titles = el('div');
    titles.append(
      el('h2', 'Organização Etnias'),
      el('p', 'Gestão institucional, equipe e estrutura da organização', 'adm-muted')
    );
    titleSide.append(badgeIcon, titles);

    const rightSide = el('div', undefined, 'org-head-right');
    const healthPill = el('div', undefined, 'org-health-pill');
    healthPill.append(
      el('span', '✓ Tudo funcionando corretamente', 'org-health-ok'),
      el('small', 'Última atualização: ' + fmtDate(org.updatedAt || Date.now()))
    );
    const openAdminChat = async () => {
      await act({ action: 'org_admin_chat' }, 'Abrindo Chat dos Administradores…');
      location.href = '/chat/?p=' + encodeURIComponent('group:org-admins');
    };
    const chatBtn = btn('💬 Chat dos Administradores', openAdminChat, 'adm-btn adm-btn-primary');
    const pubLink = el('a', 'Ver site público ↗', 'adm-btn org-pub-btn');
    pubLink.href = '/organizacao/';
    pubLink.target = '_blank';
    pubLink.rel = 'noopener';
    rightSide.append(healthPill, chatBtn, pubLink);
    head.append(titleSide, rightSide);
    root.append(head);

    const nav = el('nav', undefined, 'org-subnav');
    nav.setAttribute('aria-label', 'Seções da Organização Etnias');
    for (const [id, label] of SUBTABS) {
      if (id === 'chat') {
        const b = btn('💬 Chat dos Administradores ↗', openAdminChat, 'org-subtab org-subtab-chat');
        nav.append(b);
        continue;
      }
      const b = btn(label, () => { sub = id; render(); }, 'org-subtab' + (sub === id ? ' is-active' : ''));
      b.setAttribute('aria-pressed', String(sub === id));
      nav.append(b);
    }
    root.append(nav);

    const openMemberModal = (existing = null) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const box = el('form', undefined, 'org-form');
      box.append(el('h3', existing ? `Editar integrante · ${existing.fullName}` : 'Novo integrante da organização'));

      const field = (label, input) => {
        const w = el('label', undefined, 'org-field');
        w.append(el('span', label), input);
        return w;
      };

      const iName = document.createElement('input');
      iName.required = true; iName.maxLength = 120; iName.value = existing?.fullName || '';

      const iPhoto = document.createElement('input');
      iPhoto.maxLength = 500; iPhoto.placeholder = 'URL da foto ou deixe vazio para usar a da conta vinculada';
      iPhoto.value = existing?.photo || '';

      const sAccount = document.createElement('select');
      sAccount.append(new Option('— Sem vínculo com perfil pessoal —', ''));
      for (const p of (data.people || [])) {
        const id = String(p.key || '').replace(/^id:/, '');
        if (!id) continue;
        sAccount.append(new Option(`${p.name}${p.username ? ' (@' + p.username + ')' : ''}`, id));
      }
      sAccount.value = existing?.accountId || '';

      const sDept = document.createElement('select');
      sDept.append(new Option('— Sem departamento —', ''));
      for (const d of org.departments) sDept.append(new Option(d.name + (d.active ? '' : ' (desativado)'), d.id));
      sDept.value = existing?.departmentId || '';

      const sCat = document.createElement('select');
      sCat.append(new Option('— Selecione —', ''));
      for (const c of org.categories) sCat.append(new Option(c.name, c.id));
      sCat.value = existing?.categoryId || '';

      const sBond = document.createElement('select');
      sBond.append(new Option('— Selecione —', ''));
      for (const b of org.bondTypes) sBond.append(new Option(b.name, b.id));
      sBond.value = existing?.bondTypeId || '';

      const sRole = document.createElement('select');
      sRole.append(new Option('— Cargo principal —', ''));
      for (const r of org.roles) sRole.append(new Option(r.name + (r.active ? '' : ' (encerrado)'), r.id));
      sRole.value = existing?.primaryRoleId || '';

      const extraRolesWrap = el('div', undefined, 'org-role-checks');
      const roleSet = new Set(existing?.roleIds || []);
      for (const r of org.roles) {
        const lbl = el('label', undefined, 'org-check');
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.value = r.id; cb.checked = roleSet.has(r.id);
        lbl.append(cb, document.createTextNode(' ' + r.name));
        extraRolesWrap.append(lbl);
      }

      const sAccess = document.createElement('select');
      for (const l of org.accessLevels) sAccess.append(new Option(l.label, l.id));
      sAccess.value = existing?.orgAccessLevel || 'member';

      const sStatus = document.createElement('select');
      for (const st of ['active', 'leave', 'ended']) sStatus.append(new Option(STATUS_LABEL[st], st));
      sStatus.value = existing?.status || 'active';

      const iJoined = document.createElement('input');
      iJoined.type = 'date'; iJoined.value = existing?.joinedAt || new Date().toISOString().slice(0, 10);

      const iResp = document.createElement('textarea');
      iResp.rows = 2; iResp.maxLength = 1000; iResp.value = existing?.responsibilities || '';

      const iReason = document.createElement('input');
      iReason.maxLength = 240; iReason.placeholder = 'Motivo da alteração (opcional, vai para auditoria)';

      const cbBoard = document.createElement('input'); cbBoard.type = 'checkbox'; cbBoard.checked = !!existing?.isBoard;
      const cbFeat = document.createElement('input'); cbFeat.type = 'checkbox'; cbFeat.checked = existing ? !!existing.featured : true;

      const pp = existing?.publicProfile || { showInPublic: true, showPhoto: true, showRole: true, showDepartment: true, showDescription: true, showPersonalProfile: false, publicBio: '' };
      const cbPub = document.createElement('input'); cbPub.type = 'checkbox'; cbPub.checked = !!pp.showInPublic;
      const cbPubPhoto = document.createElement('input'); cbPubPhoto.type = 'checkbox'; cbPubPhoto.checked = pp.showPhoto !== false;
      const cbPubRole = document.createElement('input'); cbPubRole.type = 'checkbox'; cbPubRole.checked = pp.showRole !== false;
      const cbPubDept = document.createElement('input'); cbPubDept.type = 'checkbox'; cbPubDept.checked = pp.showDepartment !== false;
      const cbPubDesc = document.createElement('input'); cbPubDesc.type = 'checkbox'; cbPubDesc.checked = pp.showDescription !== false;
      const cbPubProf = document.createElement('input'); cbPubProf.type = 'checkbox'; cbPubProf.checked = !!pp.showPersonalProfile;
      const iPubBio = document.createElement('textarea'); iPubBio.rows = 2; iPubBio.maxLength = 400; iPubBio.value = pp.publicBio || '';

      const grid = el('div', undefined, 'org-form-grid');
      grid.append(
        field('Nome completo *', iName),
        field('Foto (URL)', iPhoto),
        field('Vincular conta no Etnias (opcional)', sAccount),
        field('Departamento', sDept),
        field('Categoria institucional', sCat),
        field('Tipo de vínculo (interno)', sBond),
        field('Cargo principal', sRole),
        field('Nível de acesso na Organização', sAccess),
        field('Situação do vínculo', sStatus),
        field('Data de ingresso', iJoined)
      );
      box.append(grid, field('Funções adicionais autorizadas', extraRolesWrap), field('Descrição das responsabilidades', iResp));
      if (existing) box.append(field('Motivo da alteração', iReason));

      const flags = el('div', undefined, 'org-flags');
      const mkChk = (cb, txt) => { const l = el('label', undefined, 'org-check'); l.append(cb, document.createTextNode(' ' + txt)); return l; };
      flags.append(mkChk(cbBoard, 'Integrante da Diretoria'), mkChk(cbFeat, 'Destacar na Visão Geral'));
      box.append(flags);

      const pubBox = el('fieldset', undefined, 'org-fieldset');
      pubBox.append(el('legend', 'Apresentação Pública (LGPD — dados privados nunca são exibidos)'));
      const pubChecks = el('div', undefined, 'org-flags');
      pubChecks.append(
        mkChk(cbPub, 'Exibir na página pública'),
        mkChk(cbPubPhoto, 'Mostrar foto'),
        mkChk(cbPubRole, 'Mostrar cargo'),
        mkChk(cbPubDept, 'Mostrar departamento'),
        mkChk(cbPubDesc, 'Mostrar descrição'),
        mkChk(cbPubProf, 'Vincular perfil pessoal do Etnias')
      );
      pubBox.append(pubChecks, field('Descrição pública curta', iPubBio));
      box.append(pubBox);

      const foot = el('div', undefined, 'org-form-foot');
      const cancel = btn('Cancelar', () => dlg.close(), 'adm-btn');
      const save = el('button', existing ? 'Salvar alterações' : 'Cadastrar integrante', 'adm-btn adm-btn-primary');
      save.type = 'submit';
      foot.append(cancel, save);
      box.append(foot);

      box.onsubmit = async e => {
        e.preventDefault();
        const checkedRoles = [...extraRolesWrap.querySelectorAll('input:checked')].map(c => c.value);
        if (sRole.value && !checkedRoles.includes(sRole.value)) checkedRoles.unshift(sRole.value);
        await act({
          action: 'org_member_save',
          ...(existing ? { id: existing.id } : {}),
          fullName: iName.value.trim(),
          photo: iPhoto.value.trim(),
          accountId: sAccount.value,
          departmentId: sDept.value,
          categoryId: sCat.value,
          bondTypeId: sBond.value,
          roleIds: checkedRoles,
          primaryRoleId: sRole.value || checkedRoles[0] || '',
          orgAccessLevel: sAccess.value,
          status: sStatus.value,
          joinedAt: iJoined.value,
          responsibilities: iResp.value,
          reason: iReason.value,
          isBoard: cbBoard.checked,
          featured: cbFeat.checked,
          publicProfile: {
            showInPublic: cbPub.checked,
            showPhoto: cbPubPhoto.checked,
            showRole: cbPubRole.checked,
            showDepartment: cbPubDept.checked,
            showDescription: cbPubDesc.checked,
            showPersonalProfile: cbPubProf.checked,
            publicBio: iPubBio.value
          }
        }, existing ? 'Integrante atualizado.' : 'Integrante cadastrado.');
        dlg.close();
      };

      dlg.append(box);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    const openDeptModal = (existing = null) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const box = el('form', undefined, 'org-form');
      box.append(el('h3', existing ? `Editar departamento · ${existing.name}` : 'Novo departamento'));
      const iName = document.createElement('input'); iName.required = true; iName.maxLength = 80; iName.value = existing?.name || '';
      const iDesc = document.createElement('textarea'); iDesc.rows = 2; iDesc.maxLength = 400; iDesc.value = existing?.description || '';
      const sColor = document.createElement('select');
      for (const c of [['blue', 'Azul'], ['green', 'Verde'], ['purple', 'Roxo'], ['amber', 'Âmbar'], ['indigo', 'Índigo'], ['teal', 'Turquesa'], ['rose', 'Rosa'], ['cyan', 'Ciano']]) sColor.append(new Option(c[1], c[0]));
      sColor.value = existing?.color || 'blue';
      const sIcon = document.createElement('select');
      for (const [k, ic] of Object.entries(DEPT_ICONS)) sIcon.append(new Option(ic + ' ' + k, k));
      sIcon.value = existing?.icon || 'rocket';
      const sHead = document.createElement('select');
      sHead.append(new Option('— Sem responsável definido —', ''));
      for (const m of org.members.filter(x => x.status === 'active')) sHead.append(new Option(m.fullName, m.id));
      sHead.value = existing?.headMemberId || '';
      const cbPub = document.createElement('input'); cbPub.type = 'checkbox'; cbPub.checked = existing ? existing.publicVisible !== false : true;

      const f = (l, i) => { const w = el('label', undefined, 'org-field'); w.append(el('span', l), i); return w; };
      const g = el('div', undefined, 'org-form-grid');
      g.append(f('Nome *', iName), f('Cor', sColor), f('Ícone', sIcon), f('Responsável', sHead));
      box.append(g, f('Descrição', iDesc));
      const pubLbl = el('label', undefined, 'org-check'); pubLbl.append(cbPub, document.createTextNode(' Exibir departamento publicamente'));
      box.append(pubLbl);
      const foot = el('div', undefined, 'org-form-foot');
      foot.append(btn('Cancelar', () => dlg.close(), 'adm-btn'), Object.assign(el('button', 'Salvar departamento', 'adm-btn adm-btn-primary'), { type: 'submit' }));
      box.append(foot);
      box.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'org_department_save', ...(existing ? { id: existing.id } : {}), name: iName.value.trim(), description: iDesc.value, color: sColor.value, icon: sIcon.value, headMemberId: sHead.value, publicVisible: cbPub.checked }, 'Departamento salvo.');
        dlg.close();
      };
      dlg.append(box);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    const openRoleModal = (existing = null) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const box = el('form', undefined, 'org-form');
      box.append(el('h3', existing ? `Editar cargo · ${existing.name}` : 'Novo cargo ou função'));
      const iName = document.createElement('input'); iName.required = true; iName.maxLength = 80; iName.value = existing?.name || '';
      const sDept = document.createElement('select');
      sDept.append(new Option('— Geral / sem departamento fixo —', ''));
      for (const d of org.departments) sDept.append(new Option(d.name, d.id));
      sDept.value = existing?.departmentId || '';
      const iDesc = document.createElement('textarea'); iDesc.rows = 2; iDesc.maxLength = 400; iDesc.value = existing?.description || '';
      const iResp = document.createElement('textarea'); iResp.rows = 2; iResp.maxLength = 600; iResp.value = existing?.responsibilities || '';
      const f = (l, i) => { const w = el('label', undefined, 'org-field'); w.append(el('span', l), i); return w; };
      box.append(f('Nome do cargo *', iName), f('Departamento vinculado', sDept), f('Descrição', iDesc), f('Responsabilidades', iResp));
      const foot = el('div', undefined, 'org-form-foot');
      foot.append(btn('Cancelar', () => dlg.close(), 'adm-btn'), Object.assign(el('button', 'Salvar cargo', 'adm-btn adm-btn-primary'), { type: 'submit' }));
      box.append(foot);
      box.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'org_role_save', ...(existing ? { id: existing.id } : {}), name: iName.value.trim(), departmentId: sDept.value, description: iDesc.value, responsibilities: iResp.value }, 'Cargo salvo.');
        dlg.close();
      };
      dlg.append(box);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    const openSettingsModal = () => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const box = el('form', undefined, 'org-form');
      box.append(el('h3', 'Ajustes da Organização Etnias'));
      const cbPub = document.createElement('input'); cbPub.type = 'checkbox'; cbPub.checked = org.settings?.publicEnabled !== false;
      const iTitle = document.createElement('input'); iTitle.maxLength = 100; iTitle.value = org.settings?.publicTitle || 'Organização Etnias';
      const iSub = document.createElement('input'); iSub.maxLength = 200; iSub.value = org.settings?.publicSubtitle || '';
      const iBanner = document.createElement('input'); iBanner.maxLength = 240; iBanner.value = org.settings?.bannerText || '';
      const f = (l, i) => { const w = el('label', undefined, 'org-field'); w.append(el('span', l), i); return w; };
      const lbl = el('label', undefined, 'org-check'); lbl.append(cbPub, document.createTextNode(' Ativar página pública da Organização (/organizacao/)'));
      box.append(lbl, f('Título institucional', iTitle), f('Subtítulo', iSub), f('Frase do banner', iBanner));
      const foot = el('div', undefined, 'org-form-foot');
      foot.append(btn('Cancelar', () => dlg.close(), 'adm-btn'), Object.assign(el('button', 'Salvar ajustes', 'adm-btn adm-btn-primary'), { type: 'submit' }));
      box.append(foot);
      box.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'org_settings_save', publicEnabled: cbPub.checked, publicTitle: iTitle.value, publicSubtitle: iSub.value, bannerText: iBanner.value }, 'Ajustes salvos.');
        dlg.close();
      };
      dlg.append(box);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    const avatarBox = (m, size = 56) => {
      if (m.photo) {
        const im = document.createElement('img');
        im.className = 'org-av'; im.src = m.photo; im.alt = m.fullName;
        im.width = size; im.height = size; im.loading = 'lazy';
        return im;
      }
      const sp = el('span', (m.fullName || 'E').slice(0, 1).toUpperCase(), 'org-av org-av-fallback');
      return sp;
    };

    if (sub === 'visao') {
      const kpis = el('div', undefined, 'org-kpis');
      const kpiCard = (tone, icon, num, label, extra) => {
        const c = el('div', undefined, `org-kpi org-kpi-${tone}`);
        const ic = el('span', icon, 'org-kpi-ic');
        const body = el('div');
        body.append(el('strong', String(num)), el('span', label), el('small', extra, 'org-kpi-sub'));
        c.append(ic, body);
        return c;
      };
      kpis.append(
        kpiCard('blue', '👥', org.kpis.totalMembers, 'Integrantes', `${org.kpis.activeMembers} ativos`),
        kpiCard('green', '🏢', org.kpis.departments, 'Departamentos', `${org.kpis.totalDepartments} cadastrados`),
        kpiCard('purple', '💼', org.kpis.roles, 'Cargos e Funções', 'Ativos na estrutura'),
        kpiCard('amber', '🛡️', org.kpis.admins, 'Administradores', 'Com acesso administrativo')
      );
      root.append(kpis);

      const mainGrid = el('div', undefined, 'org-dash-grid');
      const leftCol = el('div', undefined, 'org-dash-col');
      const rightCol = el('div', undefined, 'org-dash-col');

      // Nossa Equipe em Destaque
      const teamCard = el('section', undefined, 'org-card');
      const teamHead = el('div', undefined, 'org-card-head');
      teamHead.append(el('h3', '👥 Nossa Equipe em Destaque'), btn('Ver todos →', () => { sub = 'membros'; render(); }, 'org-link-btn'));
      teamCard.append(teamHead);
      const featured = org.members.filter(m => m.status === 'active' && (m.featured || m.isBoard)).slice(0, 8);
      const list = featured.length ? featured : org.members.filter(m => m.status === 'active').slice(0, 8);
      if (!list.length) {
        const empty = el('div', undefined, 'org-empty');
        empty.append(el('p', 'Nenhum integrante cadastrado na Organização Etnias ainda.'));
        if (canMembers) empty.append(btn('+ Cadastrar primeiro integrante', () => openMemberModal(null), 'adm-btn adm-btn-primary'));
        teamCard.append(empty);
      } else {
        const row = el('div', undefined, 'org-team-strip');
        for (const m of list) {
          const card = el('div', undefined, 'org-member-mini');
          card.append(avatarBox(m, 64), el('strong', m.fullName), el('span', m.primaryRoleName || 'Integrante', 'org-mini-role'), el('small', m.departmentName || m.categoryName || 'Organização', 'adm-muted'), pill(STATUS_LABEL[m.status] || m.status, STATUS_TONE[m.status] || 'ok'));
          if (canMembers) card.onclick = () => openMemberModal(m);
          row.append(card);
        }
        teamCard.append(row);
      }
      leftCol.append(teamCard);

      // Departamentos da Organização
      const deptCard = el('section', undefined, 'org-card');
      const deptHead = el('div', undefined, 'org-card-head');
      deptHead.append(el('h3', '🏢 Departamentos da Organização'), btn('Ver todos →', () => { sub = 'departamentos'; render(); }, 'org-link-btn'));
      deptCard.append(deptHead);
      const dGrid = el('div', undefined, 'org-dept-grid');
      for (const d of org.departments.filter(x => x.active).slice(0, 8)) {
        const dc = el('button', undefined, `org-dept-tile org-tone-${d.color || 'blue'}`);
        dc.type = 'button';
        dc.append(el('span', DEPT_ICONS[d.icon] || '🏢', 'org-dept-ic'), el('strong', d.name), el('small', `${d.membersCount} ${d.membersCount === 1 ? 'membro' : 'membros'}`));
        dc.onclick = () => { deptFilter = d.id; sub = 'membros'; render(); };
        dGrid.append(dc);
      }
      deptCard.append(dGrid);
      leftCol.append(deptCard);

      // Ações Rápidas
      const actCard = el('section', undefined, 'org-card');
      actCard.append(el('div', undefined, 'org-card-head'));
      actCard.firstChild.append(el('h3', '⚡ Ações Rápidas'));
      const actGrid = el('div', undefined, 'org-quick-grid');
      const quick = (tone, icon, label, fn) => {
        const b = el('button', undefined, `org-quick-tile org-tone-${tone}`);
        b.type = 'button';
        b.append(el('span', icon, 'org-quick-ic'), el('strong', label));
        b.onclick = fn;
        return b;
      };
      actGrid.append(
        quick('purple', '➕', 'Convidar Novo Membro', () => { sub = 'convites'; render(); }),
        quick('blue', '🏢', 'Gerenciar Departamentos', () => { sub = 'departamentos'; render(); }),
        quick('green', '🛡️', 'Configurar Permissões', () => { sub = 'permissoes'; render(); }),
        quick('amber', '📜', 'Ver Histórico', () => { sub = 'auditoria'; render(); }),
        quick('teal', '👥', 'Editar Diretoria', () => { sub = 'diretoria'; render(); }),
        quick('indigo', '💬', 'Chat dos Administradores', openAdminChat),
        quick('amber', '⚙️', 'Ajustes da Organização', () => canPublic ? openSettingsModal() : toast('Sem permissão para ajustes.'))
      );
      actCard.append(actGrid);
      rightCol.append(actCard);

      // Atividade Recente
      const recCard = el('section', undefined, 'org-card');
      const recHead = el('div', undefined, 'org-card-head');
      recHead.append(el('h3', '🕒 Atividade Recente'), btn('Ver todas →', () => { sub = 'auditoria'; render(); }, 'org-link-btn'));
      recCard.append(recHead);
      if (!org.auditLog.length) {
        recCard.append(el('p', 'Nenhuma movimentação registrada ainda.', 'adm-muted'));
      } else {
        const ul = el('ul', undefined, 'org-activity-list');
        for (const ev of org.auditLog.slice(0, 6)) {
          const li = el('li');
          li.append(el('small', fmtDate(ev.createdAt), 'adm-muted'), el('p', `${ev.targetName}: ${ev.field} (${ev.oldValue} → ${ev.newValue}) · por ${ev.actorName}`));
          ul.append(li);
        }
        recCard.append(ul);
      }
      rightCol.append(recCard);

      mainGrid.append(leftCol, rightCol);
      root.append(mainGrid);

      // Banner institucional inferior
      const banner = el('div', undefined, 'org-banner');
      const bCopy = el('div');
      bCopy.append(
        el('strong', org.settings?.bannerText || 'Organização Etnias: estrutura forte para um ecossistema ainda maior.'),
        el('p', 'Apresente sua equipe com transparência, preservando dados internos e histórico institucional.')
      );
      const bBtn = el('a', 'Conheça nossa equipe →', 'adm-btn org-banner-btn');
      bBtn.href = '/organizacao/';
      bBtn.target = '_blank';
      bBtn.rel = 'noopener';
      banner.append(el('span', '🛡️', 'org-banner-ic'), bCopy, bBtn);
      root.append(banner);
    }

    else if (sub === 'membros' || sub === 'diretoria') {
      const bar = el('div', undefined, 'org-toolbar');
      const sInp = document.createElement('input');
      sInp.type = 'search'; sInp.placeholder = 'Buscar integrante, cargo ou departamento…'; sInp.value = memberFilter;
      sInp.oninput = () => { memberFilter = sInp.value; render(); };

      const sDept = document.createElement('select');
      sDept.append(new Option('Todos os departamentos', ''));
      for (const d of org.departments) sDept.append(new Option(d.name, d.id));
      sDept.value = deptFilter;
      sDept.onchange = () => { deptFilter = sDept.value; render(); };

      const sStat = document.createElement('select');
      sStat.append(new Option('Todas as situações', ''));
      for (const st of ['active', 'leave', 'ended']) sStat.append(new Option(STATUS_LABEL[st], st));
      sStat.value = statusFilter;
      sStat.onchange = () => { statusFilter = sStat.value; render(); };

      bar.append(sInp, sDept, sStat);
      if (canMembers) bar.append(btn('+ Novo Integrante', () => openMemberModal(null), 'adm-btn adm-btn-primary'));
      root.append(bar);

      const q = memberFilter.trim().toLocaleLowerCase('pt-BR');
      const rows = org.members.filter(m => {
        if (sub === 'diretoria' && !m.isBoard && m.categoryId !== 'diretoria') return false;
        if (deptFilter && m.departmentId !== deptFilter) return false;
        if (statusFilter && m.status !== statusFilter) return false;
        if (q && !`${m.fullName} ${m.primaryRoleName} ${m.departmentName} ${m.categoryName}`.toLocaleLowerCase('pt-BR').includes(q)) return false;
        return true;
      });

      if (!rows.length) {
        root.append(el('p', sub === 'diretoria' ? 'Nenhum integrante na Diretoria com esses filtros.' : 'Nenhum integrante encontrado.', 'adm-muted'));
      } else {
        root.append(table(
          ['Integrante', 'Cargo / Funções', 'Departamento', 'Categoria / Vínculo', 'Situação', 'Público', 'Ações'],
          rows.map(m => {
            const who = el('div', undefined, 'org-table-who');
            who.append(avatarBox(m, 36));
            const meta = el('div');
            meta.append(el('strong', m.fullName), el('small', m.linkedAccount ? '@' + (m.linkedAccount.username || m.linkedAccount.name) : 'Cadastro institucional'));
            who.append(meta);

            const acts = el('div', undefined, 'adm-actions');
            if (canMembers) {
              acts.append(btn('Editar', () => openMemberModal(m), 'adm-btn'));
              if (m.status !== 'ended') {
                acts.append(btn('Encerrar vínculo', async () => {
                  const reason = await ask('Encerrar vínculo institucional', `O histórico de ${m.fullName} será preservado e eventuais permissões administrativas serão revogadas.`, 'Motivo do desligamento');
                  if (reason === null) return;
                  await act({ action: 'org_member_status', id: m.id, status: 'ended', reason }, 'Vínculo encerrado.');
                }, 'adm-btn adm-btn-danger'));
              } else {
                acts.append(btn('Reativar', () => act({ action: 'org_member_status', id: m.id, status: 'active', reason: 'Reativação' }, 'Integrante reativado.'), 'adm-btn'));
              }
            }
            return [
              who,
              m.roleNames.join(', ') || m.primaryRoleName || '—',
              m.departmentName || '—',
              `${m.categoryName || '—'} · ${m.bondTypeName || '—'}`,
              pill(STATUS_LABEL[m.status] || m.status, STATUS_TONE[m.status] || 'ok'),
              pill(m.publicProfile?.showInPublic ? 'Visível' : 'Interno', m.publicProfile?.showInPublic ? 'ok' : 'muted'),
              acts
            ];
          })
        ));
      }
    }

    else if (sub === 'departamentos') {
      const bar = el('div', undefined, 'org-toolbar');
      bar.append(el('p', 'Crie, edite ou desative departamentos sem apagar o histórico dos integrantes.', 'adm-muted'));
      if (canStruct) bar.append(btn('+ Novo Departamento', () => openDeptModal(null), 'adm-btn adm-btn-primary'));
      root.append(bar);
      root.append(table(
        ['Departamento', 'Responsável', 'Integrantes ativos', 'Público', 'Status', 'Ações'],
        org.departments.map(d => {
          const acts = el('div', undefined, 'adm-actions');
          if (canStruct) {
            acts.append(btn('Editar', () => openDeptModal(d), 'adm-btn'));
            acts.append(btn(d.active ? 'Desativar' : 'Reativar', () => act({ action: 'org_department_toggle', id: d.id }, d.active ? 'Departamento desativado.' : 'Departamento reativado.'), 'adm-btn'));
          }
          return [
            `${DEPT_ICONS[d.icon] || '🏢'} ${d.name}`,
            d.headName || '—',
            String(d.membersCount),
            pill(d.publicVisible ? 'Público' : 'Oculto', d.publicVisible ? 'ok' : 'muted'),
            pill(d.active ? 'Ativo' : 'Desativado', d.active ? 'ok' : 'bad'),
            acts
          ];
        })
      ));
    }

    else if (sub === 'cargos') {
      const bar = el('div', undefined, 'org-toolbar');
      bar.append(el('p', 'Cargos, funções, categorias e tipos de vínculo da Organização Etnias.', 'adm-muted'));
      if (canStruct) bar.append(btn('+ Novo Cargo', () => openRoleModal(null), 'adm-btn adm-btn-primary'));
      root.append(bar);
      root.append(table(
        ['Cargo / Função', 'Departamento', 'Integrantes ativos', 'Status', 'Ações'],
        org.roles.map(r => {
          const acts = el('div', undefined, 'adm-actions');
          if (canStruct) {
            acts.append(btn('Editar', () => openRoleModal(r), 'adm-btn'));
            acts.append(btn(r.active ? 'Encerrar' : 'Reativar', () => act({ action: 'org_role_toggle', id: r.id }, r.active ? 'Cargo encerrado.' : 'Cargo reativado.'), 'adm-btn'));
          }
          return [r.name, r.departmentName || 'Geral', String(r.membersCount), pill(r.active ? 'Ativo' : 'Encerrado', r.active ? 'ok' : 'bad'), acts];
        })
      ));
    }

    else if (sub === 'permissoes') {
      root.append(el('p', 'Regra de segurança: o Vínculo institucional e o Cargo nunca concedem acesso administrativo automático. Defina o nível de acesso separadamente abaixo.', 'adm-muted'));
      root.append(table(
        ['Nível organizacional', 'Descrição'],
        org.accessLevels.map(l => [el('strong', l.label), l.description])
      ));
      if (org.members.length) {
        root.append(el('h3', 'Acessos por integrante', 'org-sec-title'));
        root.append(table(
          ['Integrante', 'Cargo / Vínculo', 'Nível organizacional', 'Situação'],
          org.members.map(m => {
            const lvl = org.accessLevels.find(l => l.id === m.orgAccessLevel)?.label || m.orgAccessLevel;
            return [m.fullName, `${m.primaryRoleName || '—'} (${m.bondTypeName || '—'})`, lvl, pill(STATUS_LABEL[m.status] || m.status, STATUS_TONE[m.status] || 'ok')];
          })
        ));
      }
    }

    else if (sub === 'convites') {
      if (canInvites) {
        const f = el('form', undefined, 'org-invite-form');
        f.append(el('h3', 'Convidar novo integrante'));
        const iName = document.createElement('input'); iName.required = true; iName.placeholder = 'Nome completo'; iName.maxLength = 120;
        const iEmail = document.createElement('input'); iEmail.placeholder = 'E-mail ou @usuário'; iEmail.maxLength = 120;
        const sDept = document.createElement('select'); sDept.append(new Option('Departamento…', ''));
        for (const d of org.departments.filter(x => x.active)) sDept.append(new Option(d.name, d.id));
        const sRole = document.createElement('select'); sRole.append(new Option('Cargo…', ''));
        for (const r of org.roles.filter(x => x.active)) sRole.append(new Option(r.name, r.id));
        const sCat = document.createElement('select'); sCat.append(new Option('Categoria…', ''));
        for (const c of org.categories) sCat.append(new Option(c.name, c.id));
        const sBond = document.createElement('select'); sBond.append(new Option('Vínculo…', ''));
        for (const b of org.bondTypes) sBond.append(new Option(b.name, b.id));
        const g = el('div', undefined, 'org-form-grid');
        g.append(iName, iEmail, sDept, sRole, sCat, sBond);
        f.append(g, Object.assign(el('button', 'Enviar convite', 'adm-btn adm-btn-primary'), { type: 'submit' }));
        f.onsubmit = async e => {
          e.preventDefault();
          await act({ action: 'org_invite_create', fullName: iName.value.trim(), emailOrUsername: iEmail.value.trim(), departmentId: sDept.value, roleId: sRole.value, categoryId: sCat.value, bondTypeId: sBond.value }, 'Convite criado.');
        };
        root.append(f);
      }
      if (!org.invites.length) {
        root.append(el('p', 'Nenhum convite enviado ainda.', 'adm-muted'));
      } else {
        root.append(table(
          ['Pessoa', 'Contato / @', 'Status', 'Data', 'Ações'],
          org.invites.map(inv => {
            const acts = el('div', undefined, 'adm-actions');
            if (canInvites && inv.status === 'pending') {
              acts.append(btn('Confirmar ingresso', () => act({ action: 'org_invite_accept', id: inv.id }, 'Integrante ativado na organização.'), 'adm-btn adm-btn-primary'));
              acts.append(btn('Cancelar', () => act({ action: 'org_invite_cancel', id: inv.id }, 'Convite cancelado.'), 'adm-btn'));
            }
            return [inv.fullName, inv.emailOrUsername || '—', pill(inv.status === 'pending' ? 'Pendente' : inv.status === 'accepted' ? 'Aceito' : 'Cancelado', inv.status === 'accepted' ? 'ok' : inv.status === 'pending' ? 'warn' : 'muted'), fmtDate(inv.createdAt), acts];
          })
        ));
      }
    }

    else if (sub === 'auditoria') {
      if (!org.auditLog.length) {
        root.append(el('p', 'Ainda não há registros de auditoria na Organização Etnias.', 'adm-muted'));
      } else {
        root.append(table(
          ['Data / Hora', 'Responsável', 'Alvo', 'Campo', 'Anterior → Novo', 'Motivo'],
          org.auditLog.map(ev => [
            fmtDate(ev.createdAt),
            ev.actorName,
            ev.targetName,
            ev.field,
            `${ev.oldValue} → ${ev.newValue}`,
            ev.reason || '—'
          ])
        ));
      }
    }

    return root;
  };
})();
