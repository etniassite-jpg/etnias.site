/* Etnias.site 2.0 — Painel Admin: Gerenciador Central de Sons (/admin/#sons) */
(function () {
  'use strict';

  const SUBTABS = [
    ['biblioteca', 'Biblioteca de Sons'],
    ['modulos', 'Módulos (Nível 2)'],
    ['eventos', 'Eventos (Nível 3)'],
    ['historico', 'Histórico Administrativo']
  ];

  const PRIO_LABEL = { high: 'Alta', normal: 'Normal', low: 'Baixa' };
  let sub = 'biblioteca';
  let modFilter = '';

  function syncRuntimeFromAdmin(s) {
    if (!window.OpySounds || !s) return;
    const lib = Object.fromEntries((s.library || []).filter(x => x.active !== false).map(x => [x.id, { id: x.id, preset: x.preset || '', url: x.url || '', defaultVolume: x.defaultVolume ?? 0.7 }]));
    const mods = Object.fromEntries((s.modules || []).map(m => [m.id, { enabled: m.enabled !== false, volume: m.volume ?? 0.7 }]));
    const evs = Object.fromEntries((s.events || []).map(e => [e.id, e]));
    window.OpySounds.configure({ global: s.global, modules: mods, library: lib, events: evs, prefs: { enabled: true, masterVolume: 1 } });
  }

  window.OpyAdminSoundsView = function ({ data, el, btn, pill, table, fmtDate, act, toast, render }) {
    const s = data.soundsAdmin;
    if (!s) return el('p', 'Sem permissão para o Gerenciador Central de Sons.', 'adm-muted');
    syncRuntimeFromAdmin(s);
    const canManage = !!data.perms?.sounds_manage;
    const root = el('div', undefined, 'snd-wrap');

    // Nível 1 — Controle Global
    const globalCard = el('section', undefined, 'org-card snd-global');
    const gHead = el('div', undefined, 'org-card-head');
    gHead.append(el('h2', '🔊 Gerenciador Central de Sons — Nível 1 (Global)'), pill(s.global.enabled ? 'Sons ativos' : 'Sons desativados', s.global.enabled ? 'ok' : 'bad'));
    globalCard.append(gHead);

    const gRow = el('div', undefined, 'snd-global-row');
    if (canManage) {
      gRow.append(btn(s.global.enabled ? 'Desativar todos os sons' : 'Ativar todos os sons', () => act({ action: 'sound_global_save', enabled: !s.global.enabled }, s.global.enabled ? 'Sons desativados globalmente.' : 'Sons ativados globalmente.'), 'adm-btn ' + (s.global.enabled ? '' : 'adm-btn-primary')));
      gRow.append(btn(s.global.openingEnabled ? 'Abertura: Ativa' : 'Abertura: Desativada', () => act({ action: 'sound_global_save', openingEnabled: !s.global.openingEnabled }, 'Som de abertura atualizado.'), 'adm-btn'));
      gRow.append(btn(s.global.fluteEnabled ? 'Flauta: Ativa' : 'Flauta: Opcional desligada', () => act({ action: 'sound_global_save', fluteEnabled: !s.global.fluteEnabled }, 'Flauta atualizada.'), 'adm-btn'));
      const volWrap = el('label', undefined, 'snd-vol-wrap');
      const volInp = document.createElement('input');
      volInp.type = 'range'; volInp.min = '0'; volInp.max = '100'; volInp.value = String(Math.round((s.global.masterVolume ?? 0.7) * 100));
      volInp.onchange = () => act({ action: 'sound_global_save', masterVolume: Number(volInp.value) / 100 }, `Volume geral: ${volInp.value}%`);
      volWrap.append(el('span', `Volume geral (${volInp.value}%):`), volInp);
      gRow.append(volWrap);
      gRow.append(btn('Restaurar padrão global', () => act({ action: 'sound_global_save', reset: true }, 'Configuração global restaurada.'), 'adm-btn'));
    }
    globalCard.append(gRow);

    // Painel de Pré-visualização e Testes (Seção 9)
    const prevRow = el('div', undefined, 'snd-preview-row');
    prevRow.append(el('strong', 'Pré-visualização rápida:'));
    for (const [evId, label] of [
      ['opening_platform', '🌿 Testar Abertura'],
      ['maraca_new', '🥁 Testar Maracá'],
      ['feed_like', '❤️ Testar Curtida'],
      ['chat_send', '📤 Testar Envio Chat'],
      ['chat_receive', '📥 Testar Recebimento'],
      ['register_error', '⚠️ Testar Alerta'],
      ['banner_main', '🪟 Testar Banner']
    ]) {
      prevRow.append(btn(label, () => {
        if (!window.OpySounds?.previewEvent(evId)) toast('Som não encontrado para este evento.', true);
      }, 'adm-btn'));
    }
    let seqTimer = 0;
    const seqBtn = btn('▶ Testar todos os sons', () => {
      if (seqTimer) {
        clearTimeout(seqTimer);
        seqTimer = 0;
        seqBtn.textContent = '▶ Testar todos os sons';
        toast('Teste em sequência interrompido.');
        return;
      }
      const list = (s.library || []).filter(item => item.active !== false);
      if (!list.length) { toast('Nenhum som ativo na biblioteca.', true); return; }
      let idx = 0;
      const step = () => {
        if (idx >= list.length) {
          seqTimer = 0;
          seqBtn.textContent = '▶ Testar todos os sons';
          toast('Teste completo de todos os sons concluído.');
          return;
        }
        const item = list[idx++];
        window.OpySounds?.previewAsset(item, item.defaultVolume ?? 0.75);
        toast(`Tocando (${idx}/${list.length}): ${item.name}`);
        seqTimer = setTimeout(step, 1300);
      };
      seqBtn.textContent = '⏹ Parar teste';
      step();
    }, 'adm-btn is-primary');
    prevRow.append(seqBtn);
    globalCard.append(prevRow);
    root.append(globalCard);

    // Sub-abas
    const nav = el('nav', undefined, 'org-subnav');
    nav.setAttribute('aria-label', 'Seções de Sons');
    for (const [id, label] of SUBTABS) {
      const b = btn(label, () => { sub = id; render(); }, 'org-subtab' + (sub === id ? ' is-active' : ''));
      b.setAttribute('aria-pressed', String(sub === id));
      nav.append(b);
    }
    root.append(nav);

    const openAssetModal = (existing = null) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const form = el('form', undefined, 'org-form');
      form.append(el('h3', existing ? `Substituir / Editar som · ${existing.name}` : 'Cadastrar novo som na biblioteca'));
      const f = (l, i) => { const w = el('label', undefined, 'org-field'); w.append(el('span', l), i); return w; };
      const iName = document.createElement('input'); iName.required = true; iName.maxLength = 100; iName.value = existing?.name || '';
      const sCat = document.createElement('select');
      for (const c of s.categories) sCat.append(new Option(c, c));
      sCat.value = existing?.category || 'interacao';
      const iDesc = document.createElement('input'); iDesc.maxLength = 300; iDesc.value = existing?.description || '';
      const iOrig = document.createElement('input'); iOrig.maxLength = 240; iOrig.placeholder = 'Ex.: Gravação autorizada / Acervo Etnias'; iOrig.value = existing?.originAuth || '';
      const iVol = document.createElement('input'); iVol.type = 'number'; iVol.min = '0'; iVol.max = '1'; iVol.step = '0.05'; iVol.value = String(existing?.defaultVolume ?? 0.7);
      const iFile = document.createElement('input'); iFile.type = 'file'; iFile.accept = 'audio/ogg,audio/mpeg,audio/mp3,audio/wav,audio/webm,audio/*';
      const g = el('div', undefined, 'org-form-grid');
      g.append(f('Nome do som *', iName), f('Categoria', sCat), f('Volume padrão (0 a 1)', iVol), f('Arquivo de áudio (OGG/MP3/WAV)', iFile));
      form.append(g, f('Descrição', iDesc), f('Origem e autorização de utilização', iOrig));
      const foot = el('div', undefined, 'org-form-foot');
      foot.append(btn('Cancelar', () => dlg.close(), 'adm-btn'), Object.assign(el('button', existing ? 'Salvar / Substituir' : 'Cadastrar som', 'adm-btn adm-btn-primary'), { type: 'submit' }));
      form.append(foot);
      form.onsubmit = async e => {
        e.preventDefault();
        let media = null;
        if (iFile.files?.[0]) {
          const file = iFile.files[0];
          if (file.size > 2 * 1024 * 1024) { toast('Arquivo deve ter até 2 MB.', true); return; }
          const dataUrl = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(Error('Erro ao ler áudio.')); r.readAsDataURL(file); });
          media = { name: file.name, data: dataUrl };
        }
        await act({
          action: 'sound_asset_save',
          ...(existing ? { id: existing.id } : {}),
          name: iName.value.trim(),
          category: sCat.value,
          description: iDesc.value.trim(),
          originAuth: iOrig.value.trim(),
          defaultVolume: Number(iVol.value),
          ...(media ? { media } : {})
        }, existing ? 'Som atualizado na biblioteca.' : 'Som cadastrado na biblioteca.');
        dlg.close();
      };
      dlg.append(form);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    const openEventModal = (existing = null) => {
      const dlg = document.createElement('dialog');
      dlg.className = 'adm-modal org-modal';
      const form = el('form', undefined, 'org-form');
      form.append(el('h3', existing ? `Configurar evento · ${existing.name}` : 'Registrar novo evento dinâmico'));
      const f = (l, i) => { const w = el('label', undefined, 'org-field'); w.append(el('span', l), i); return w; };
      const iId = document.createElement('input'); iId.required = true; iId.maxLength = 80; iId.value = existing?.id || ''; iId.disabled = !!existing; iId.placeholder = 'ex.: novo_modulo_alerta';
      const iName = document.createElement('input'); iName.required = true; iName.maxLength = 100; iName.value = existing?.name || '';
      const sMod = document.createElement('select');
      for (const m of s.modules) sMod.append(new Option(m.label, m.id));
      sMod.value = existing?.moduleId || 'banners';
      const sSnd = document.createElement('select');
      sSnd.append(new Option('— Nenhum som associado —', ''));
      for (const a of s.library) sSnd.append(new Option(`${a.name} (${a.category})`, a.id));
      sSnd.value = existing?.soundId || '';
      const sPrio = document.createElement('select');
      for (const p of s.priorities) sPrio.append(new Option(PRIO_LABEL[p] || p, p));
      sPrio.value = existing?.priority || 'normal';
      const iVol = document.createElement('input'); iVol.type = 'number'; iVol.min = '0'; iVol.max = '1'; iVol.step = '0.05'; iVol.value = String(existing?.volume ?? 0.65);
      const iCd = document.createElement('input'); iCd.type = 'number'; iCd.min = '0'; iCd.max = '60000'; iCd.value = String(existing?.cooldownMs ?? 400);
      const cbEn = document.createElement('input'); cbEn.type = 'checkbox'; cbEn.checked = existing ? !!existing.enabled : false;
      const g = el('div', undefined, 'org-form-grid');
      g.append(f('Identificador único *', iId), f('Nome do evento *', iName), f('Módulo (Nível 2)', sMod), f('Arquivo da biblioteca', sSnd), f('Prioridade', sPrio), f('Volume (0 a 1)', iVol), f('Anti-repetição (ms)', iCd));
      const lblEn = el('label', undefined, 'org-check'); lblEn.append(cbEn, document.createTextNode(' Evento ativo (novos eventos nascem desativados por padrão)'));
      form.append(g, lblEn);
      const foot = el('div', undefined, 'org-form-foot');
      foot.append(btn('Cancelar', () => dlg.close(), 'adm-btn'), Object.assign(el('button', 'Salvar evento', 'adm-btn adm-btn-primary'), { type: 'submit' }));
      form.append(foot);
      form.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'sound_event_save', id: iId.value.trim(), name: iName.value.trim(), moduleId: sMod.value, soundId: sSnd.value, priority: sPrio.value, volume: Number(iVol.value), cooldownMs: Number(iCd.value), enabled: cbEn.checked }, 'Evento salvo.');
        dlg.close();
      };
      dlg.append(form);
      dlg.addEventListener('close', () => dlg.remove());
      document.body.append(dlg);
      dlg.showModal();
    };

    if (sub === 'biblioteca') {
      const bar = el('div', undefined, 'org-toolbar');
      bar.append(el('p', 'Gerencie arquivos de áudio, pré-visualize, substitua preservando versões e veja onde cada som está sendo usado.', 'adm-muted'));
      if (canManage) bar.append(btn('+ Cadastrar Novo Som', () => openAssetModal(null), 'adm-btn adm-btn-primary'));
      root.append(bar);
      root.append(table(
        ['Som', 'Categoria', 'Formato / Origem', 'Uso em eventos', 'Status', 'Ações'],
        s.library.map(item => {
          const acts = el('div', undefined, 'adm-actions');
          acts.append(btn('▶ Ouvir', () => window.OpySounds?.previewAsset(item, item.defaultVolume ?? 0.7), 'adm-btn'));
          if (canManage) {
            acts.append(btn('Substituir / Editar', () => openAssetModal(item), 'adm-btn'));
            acts.append(btn(item.active ? 'Desativar' : 'Ativar', () => act({ action: 'sound_asset_toggle', id: item.id }, item.active ? 'Som desativado.' : 'Som ativado.'), 'adm-btn'));
            if (item.versions?.length) {
              acts.append(btn(`Restaurar (${item.versions.length})`, () => act({ action: 'sound_asset_restore', soundId: item.id, versionId: item.versions[0].id }, 'Versão anterior restaurada.'), 'adm-btn'));
            }
            if (!item.usedBy?.length) {
              acts.append(btn('Excluir', () => act({ action: 'sound_asset_delete', id: item.id }, 'Som excluído.'), 'adm-btn adm-btn-danger'));
            }
          }
          const nameCell = el('div');
          nameCell.append(el('strong', item.name), el('small', ' · ' + (item.description || ''), 'adm-muted'));
          return [
            nameCell,
            item.category,
            `${item.format} · ${item.originAuth || '—'}`,
            item.usedBy?.length ? `${item.usedBy.length} evento(s)` : 'Sem uso',
            pill(item.active ? 'Ativo' : 'Inativo', item.active ? 'ok' : 'bad'),
            acts
          ];
        })
      ));
    }

    else if (sub === 'modulos') {
      root.append(el('p', 'Nível 2 — Controle independente de ativação e volume por módulo da plataforma.', 'adm-muted'));
      root.append(table(
        ['Módulo', 'Identificador', 'Volume', 'Status', 'Ações'],
        s.modules.map(m => {
          const acts = el('div', undefined, 'adm-actions');
          if (canManage) {
            acts.append(btn(m.enabled ? 'Desativar' : 'Ativar', () => act({ action: 'sound_module_save', id: m.id, enabled: !m.enabled }, `${m.label} atualizado.`), 'adm-btn'));
          }
          return [m.label, m.id, `${Math.round((m.volume ?? 0.7) * 100)}%`, pill(m.enabled ? 'Ativo' : 'Desativado', m.enabled ? 'ok' : 'bad'), acts];
        })
      ));
    }

    else if (sub === 'eventos') {
      const bar = el('div', undefined, 'org-toolbar');
      const sel = document.createElement('select');
      sel.append(new Option('Todos os módulos', ''));
      for (const m of s.modules) sel.append(new Option(m.label, m.id));
      sel.value = modFilter;
      sel.onchange = () => { modFilter = sel.value; render(); };
      bar.append(sel);
      if (canManage) bar.append(btn('+ Registrar Novo Evento', () => openEventModal(null), 'adm-btn adm-btn-primary'));
      root.append(bar);
      const rows = s.events.filter(e => !modFilter || e.moduleId === modFilter);
      root.append(table(
        ['Evento', 'Módulo', 'Som associado', 'Prioridade / Cooldown', 'Status', 'Ações'],
        rows.map(ev => {
          const sndName = s.library.find(x => x.id === ev.soundId)?.name || ev.soundId || '—';
          const acts = el('div', undefined, 'adm-actions');
          acts.append(btn('▶ Testar', () => window.OpySounds?.previewEvent(ev.id), 'adm-btn'));
          if (canManage) {
            acts.append(btn('Configurar', () => openEventModal(ev), 'adm-btn'));
            acts.append(btn(ev.enabled ? 'Desativar' : 'Ativar', () => act({ action: 'sound_event_save', id: ev.id, enabled: !ev.enabled }, `${ev.name} atualizado.`), 'adm-btn'));
          }
          return [
            el('div', undefined, 'snd-ev-cell').appendChild(el('strong', ev.name)).parentNode,
            ev.moduleId,
            sndName,
            `${PRIO_LABEL[ev.priority] || ev.priority} · ${ev.cooldownMs}ms`,
            pill(ev.enabled ? 'Ativo' : 'Desativado', ev.enabled ? 'ok' : 'muted'),
            acts
          ];
        })
      ));
    }

    else if (sub === 'historico') {
      if (!s.auditLog.length) {
        root.append(el('p', 'Nenhuma alteração de sons registrada ainda.', 'adm-muted'));
      } else {
        root.append(table(
          ['Data / Hora', 'Administrador', 'Configuração / Som', 'Arquivo anterior → novo', 'Estado anterior → atualizado'],
          s.auditLog.map(ev => [
            fmtDate(ev.createdAt),
            ev.actorName,
            ev.configChanged || '—',
            `${ev.oldFile || '—'} → ${ev.newFile || '—'}`,
            `${ev.oldState || '—'} → ${ev.newState || '—'}`
          ])
        ));
      }
    }

    return root;
  };
})();
