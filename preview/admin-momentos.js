(() => {
'use strict';

window.OpyAdminMomentosView = function ({ data, el, btn, pill, table, fmtDate, personLink, ask, act }) {
  const m = data.momentosAdmin;
  if (!m) return el('p', 'Sem permissão para gerenciar o MOMENTOS.', 'adm-muted');

  const st = (window.__opyMomentosAdminState ||= { tab: 'visao', q: '', filter: 'todos' });
  const box = el('div', undefined, 'opy-adm-momentos');

  const nav = el('nav', undefined, 'opy-adm-subnav');
  nav.setAttribute('aria-label', 'Gerenciamento do MOMENTOS');
  [
    ['visao', 'Visão geral'],
    ['momentos', `Momentos (${m.overview.totalMoments})`],
    ['denuncias', `Denúncias (${m.overview.reportedMoments})`],
    ['config', 'Configurações']
  ].forEach(([id, lbl]) => {
    const b = btn(lbl, () => { st.tab = id; box.replaceWith(window.OpyAdminMomentosView({ data, el, btn, pill, table, fmtDate, personLink, ask, act })); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(st.tab === id));
    nav.append(b);
  });
  box.append(nav);

  if (st.tab === 'visao') {
    const kpiRow = el('div', undefined, 'adm-kpi-row');
    const tile = (ico, num, lbl, sub) => {
      const d = el('div', undefined, 'adm-kpi-tile');
      d.append(el('div', ico, 'adm-kpi-icon'), el('strong', String(num), 'adm-kpi-num'), el('span', lbl, 'adm-kpi-lbl'), el('small', sub, 'adm-muted'));
      return d;
    };
    const tc = m.transcode || {};
    kpiRow.append(
      tile('🎬', m.overview.totalMoments, 'Momentos publicados', `${m.overview.todayMoments} enviados nas últimas 24h`),
      tile('✅', m.overview.activeMoments, 'Ativos no feed', `${m.overview.hiddenMoments} ocultados na moderação`),
      tile('💬', m.overview.withSubtitles, 'Com legendas', 'Português e línguas indígenas'),
      tile('💾', `${m.overview.totalMb} MB`, 'Armazenamento de momentos', `Alerta em ${m.config.storageAlertPct}% da cota`),
      tile('⚙️', tc.available ? `${tc.pending || 0} na fila` : 'Direto', 'Conversão FFmpeg', tc.available ? `${tc.done || 0} otimizados · ${tc.failed || 0} falhas` : 'FFmpeg ausente no container')
    );
    box.append(kpiRow);

    const cfgCard = el('section', undefined, 'adm-card');
    cfgCard.append(el('h3', 'Parâmetros ativos do MOMENTOS'));
    cfgCard.append(table(['Regra', 'Valor atual'], [
      ['Duração máxima', `${m.config.maxSeconds} segundos (${(m.config.maxSeconds / 60).toFixed(1)} min)`],
      ['Tamanho máximo por vídeo', m.config.maxSizeMb >= 1024 ? `${(m.config.maxSizeMb / 1024).toFixed(m.config.maxSizeMb % 1024 ? 1 : 0)} GB (${m.config.maxSizeMb} MB)` : `${m.config.maxSizeMb} MB`],
      ['Resolução máxima de saída', `${m.config.maxResolution} (aceita 4K/8K+ sem rejeitar)`],
      ['Taxa de quadros (entrada → saída)', `Até ${m.config.maxInputFps ?? 120} FPS → até ${m.config.maxOutputFps ?? 60} FPS`],
      ['Uploads simultâneos por usuário', String(m.config.maxUploadsPerUser ?? 2)],
      ['Tamanho máximo por imagem', `${m.config.maxImageSizeMb ?? 30} MB`],
      ['Tarefas simultâneas na conversão', String(m.config.maxConcurrent)],
      ['Limpeza de arquivos temporários', `A cada ${m.config.tempCleanupHours} h`],
      ['Qualidade adaptativa (360p / 480p / 720p / 1080p)', m.config.adaptiveQuality ? 'Ativada' : 'Desativada']
    ]));
    box.append(cfgCard);

    const hCard = el('section', undefined, 'adm-card');
    hCard.append(el('h3', 'Histórico administrativo do MOMENTOS'));
    if (!m.history?.length) hCard.append(el('p', 'Nenhuma alteração ou moderação registrada ainda.', 'adm-muted'));
    else {
      const ul = el('ul', undefined, 'adm-log');
      m.history.slice(0, 15).forEach(h => {
        const li = el('li');
        li.append(el('strong', h.action), el('span', ` · ${h.target || 'MOMENTOS'} (${h.byName || 'Equipe'})`), el('small', ` — ${fmtDate(h.at)}${h.reason ? ' · ' + h.reason : ''}`, 'adm-muted'));
        ul.append(li);
      });
      hCard.append(ul);
    }
    box.append(hCard);
    return box;
  }

  if (st.tab === 'momentos') {
    const bar = el('div', undefined, 'opy-adm-filters');
    const qInput = el('input'); qInput.type = 'search'; qInput.placeholder = 'Buscar por autor, texto ou idioma…'; qInput.value = st.q;
    qInput.oninput = () => { st.q = qInput.value; paintRows(); };
    const fSel = el('select');
    [['todos', 'Todos os momentos'], ['ativo', 'Somente ativos'], ['oculto', 'Ocultados pela equipe']].forEach(([v, l]) => { const o = el('option', l); o.value = v; fSel.append(o); });
    fSel.value = st.filter;
    fSel.onchange = () => { st.filter = fSel.value; paintRows(); };
    bar.append(qInput, fSel);
    box.append(bar);

    const wrap = el('div');
    const paintRows = () => {
      const q = st.q.trim().toLowerCase();
      const rows = (m.moments || []).filter(item => {
        if (st.filter !== 'todos' && item.status !== st.filter) return false;
        if (!q) return true;
        return `${item.author} ${item.text} ${(item.languages || []).join(' ')}`.toLowerCase().includes(q);
      });
      if (!rows.length) {
        wrap.replaceChildren(el('p', 'Nenhum momento encontrado neste filtro.', 'adm-empty'));
        return;
      }
      wrap.replaceChildren(table(['Momento', 'Autor', 'Tamanho', 'Legendas', 'Status', 'Ações'], rows.map(item => {
        const desc = el('div');
        desc.append(el('strong', item.text), el('small', `${fmtDate(item.createdAt)} · ♥ ${item.reactions} · 💬 ${item.comments}${item.reportsCount ? ` · ⚑ ${item.reportsCount}` : ''}`, 'adm-muted'));
        const kb = item.bytes ? `${Math.max(1, Math.round(item.bytes / 1024))} KB` : '—';
        const subs = item.subtitlesCount ? `${item.subtitlesCount} (${item.languages.join(', ')})` : 'Sem legenda';
        const stPill = pill(item.status === 'oculto' ? 'Oculto' : 'Ativo', item.status === 'oculto' ? 'is-danger' : 'is-ok');
        const acts = el('div', undefined, 'adm-actions');
        if (item.status === 'ativo') {
          acts.append(btn('Ocultar', async () => {
            const r = await ask({ title: 'Ocultar momento do feed', help: 'Deixa o conteúdo visível apenas para o autor e moderação durante análise.', confirm: 'Ocultar', danger: true });
            if (r) act({ action: 'admin_momentos_moderate', postId: item.id, decision: 'hide', reason: r.reason }, 'Momento ocultado.');
          }, 'is-danger-ghost'));
        } else {
          acts.append(btn('Restaurar', async () => {
            const r = await ask({ title: 'Restaurar momento no feed', confirm: 'Restaurar' });
            if (r) act({ action: 'admin_momentos_moderate', postId: item.id, decision: 'restore', reason: r.reason }, 'Momento restaurado.');
          }, 'is-primary'));
        }
        acts.append(btn('Remover', async () => {
          const r = await ask({ title: 'Remover momento permanentemente', help: 'Exclui o momento e limpa o arquivo caso não esteja em uso.', confirm: 'Remover', danger: true });
          if (r) act({ action: 'admin_momentos_moderate', postId: item.id, decision: 'remove', reason: r.reason }, 'Momento removido.');
        }, 'is-danger'));
        return [desc, personLink(item.author, item.authorKey), kb, subs, stPill, acts];
      })));
    };
    paintRows();
    box.append(wrap);
    return box;
  }

  if (st.tab === 'denuncias') {
    if (!m.reports?.length) {
      box.append(el('p', 'Nenhuma denúncia aberta para MOMENTOS.', 'adm-empty'));
      return box;
    }
    m.reports.forEach(rep => {
      const card = el('article', undefined, 'adm-alert');
      const head = el('div', undefined, 'adm-alert-head');
      head.append(pill('Denúncia de momento', 'is-danger'), el('strong', rep.author), el('small', `por ${rep.reporter} · ${fmtDate(rep.at)}`, 'adm-muted'));
      card.append(head, el('p', `Motivo: ${rep.reason}`), el('blockquote', rep.excerpt));
      const row = el('div', undefined, 'adm-actions');
      if (!rep.hidden) {
        row.append(btn('Ocultar momento', async () => {
          const r = await ask({ title: 'Ocultar momento denunciado', confirm: 'Ocultar', danger: true });
          if (r) act({ action: 'admin_momentos_moderate', postId: rep.postId, decision: 'hide', reason: r.reason }, 'Momento ocultado.');
        }, 'is-danger-ghost'));
      }
      row.append(btn('Remover momento', async () => {
        const r = await ask({ title: 'Remover momento denunciado', confirm: 'Remover', danger: true });
        if (r) act({ action: 'admin_momentos_moderate', postId: rep.postId, decision: 'remove', reason: r.reason }, 'Momento removido e denúncia encerrada.');
      }, 'is-danger'));
      card.append(row);
      box.append(card);
    });
    return box;
  }

  // Configurações administrativas
  const cfg = m.config || {};
  const form = el('form', undefined, 'adm-card adm-form');
  form.append(el('h3', 'Configurações técnicas e limites do MOMENTOS'));
  if (m.role !== 'admin') {
    form.append(el('p', 'Somente administradores podem alterar estes parâmetros (visualização somente leitura).', 'adm-muted'));
  }
  const grid = el('div', undefined, 'opy-cfg-grid');
  const numField = (name, label, val, min, max) => {
    const l = el('label', label);
    const i = el('input'); i.type = 'number'; i.name = name; i.value = String(val); i.min = String(min); i.max = String(max); i.required = true;
    if (m.role !== 'admin') i.disabled = true;
    l.append(i); return [l, i];
  };
  const [lSec, iSec] = numField('maxSeconds', 'Duração máxima (segundos, padrão 1800 = 30 min)', cfg.maxSeconds ?? 1800, 15, 3600);
  const [lMb, iMb] = numField('maxSizeMb', 'Tamanho máximo do vídeo original (MB, padrão 2048 = 2 GB)', cfg.maxSizeMb ?? 2048, 10, 4096);
  const lRes = el('label', 'Resolução máxima de saída (4K/8K+ reduzido automaticamente)');
  const sRes = el('select'); sRes.name = 'maxResolution';
  [['360p', '360p (Econômica)'], ['480p', '480p (Padrão)'], ['720p', '720p (HD)'], ['1080p', '1080p (Full HD recomendada)']].forEach(([v, t]) => { const o = el('option', t); o.value = v; sRes.append(o); });
  sRes.value = cfg.maxResolution || '1080p';
  if (m.role !== 'admin') sRes.disabled = true;
  lRes.append(sRes);

  const [lFpsOut, iFpsOut] = numField('maxOutputFps', 'FPS máximo de saída (até 60)', cfg.maxOutputFps ?? 60, 24, 60);
  const [lUpUser, iUpUser] = numField('maxUploadsPerUser', 'Uploads simultâneos por usuário', cfg.maxUploadsPerUser ?? 2, 1, 5);
  const [lImgMb, iImgMb] = numField('maxImageSizeMb', 'Tamanho máximo por imagem (MB)', cfg.maxImageSizeMb ?? 30, 2, 50);
  const [lConc, iConc] = numField('maxConcurrent', 'Tarefas simultâneas de conversão', cfg.maxConcurrent ?? 1, 1, 4);
  const [lClean, iClean] = numField('tempCleanupHours', 'Limpeza de temporários (horas)', cfg.tempCleanupHours ?? 24, 1, 168);
  const [lAlert, iAlert] = numField('storageAlertPct', 'Alerta de armazenamento (%)', cfg.storageAlertPct ?? 80, 50, 95);

  const lAdp = el('label', 'Qualidade adaptativa ativa (360p / 480p / 720p / 1080p)');
  const cAdp = el('input'); cAdp.type = 'checkbox'; cAdp.checked = cfg.adaptiveQuality !== false;
  if (m.role !== 'admin') cAdp.disabled = true;
  lAdp.className = 'opy-perm-item';
  lAdp.prepend(cAdp);

  grid.append(lSec, lMb, lRes, lFpsOut, lUpUser, lImgMb, lConc, lClean, lAlert, lAdp);
  form.append(grid);
  if (m.role === 'admin') {
    const lReason = el('label', 'Motivo no registro de auditoria');
    const iReason = el('input'); iReason.name = 'reason'; iReason.maxLength = 300; iReason.placeholder = 'Ex.: Ajuste de limite para melhoria de transmissão';
    lReason.append(iReason);
    const saveBtn = btn('Salvar configurações', () => {}, 'is-primary'); saveBtn.type = 'submit';
    form.append(lReason, saveBtn);
    form.onsubmit = async e => {
      e.preventDefault();
      await act({
        action: 'admin_momentos_config',
        maxSeconds: Number(iSec.value),
        maxSizeMb: Number(iMb.value),
        maxResolution: sRes.value,
        maxOutputFps: Number(iFpsOut.value),
        maxUploadsPerUser: Number(iUpUser.value),
        maxImageSizeMb: Number(iImgMb.value),
        maxConcurrent: Number(iConc.value),
        tempCleanupHours: Number(iClean.value),
        storageAlertPct: Number(iAlert.value),
        adaptiveQuality: cAdp.checked,
        reason: iReason.value.trim() || 'Atualização das configurações do MOMENTOS'
      }, 'Configurações do MOMENTOS salvas.');
    };
  }
  box.append(form);
  return box;
};
})();
