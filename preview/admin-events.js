(() => {
'use strict';
// Painel Administrativo Central — OPY Eventos (§9 Maloca dos Caciques)
let sub = 'pendencias';
let query = '';

const SUBTABS = [
  ['pendencias', 'Aprovação pendente'],
  ['eventos', 'Todos e destaques'],
  ['denuncias', 'Denúncias'],
  ['categorias', 'Categorias'],
  ['config', 'Configurações'],
  ['log', 'Registro']
];

const STATUS_BADGE = {
  rascunho: 'is-muted',
  aguardando_aprovacao: 'is-warn',
  correcao_solicitada: 'is-warn',
  aprovado: 'is-ok',
  reprovado: 'is-danger',
  cancelado: 'is-danger',
  encerrado: 'is-muted'
};

window.OpyAdminEventsView = function renderOpyEventsAdmin(ctx) {
  const { data, el, btn, pill, table, fmtDate, fmtDay, personLink, ask, act, toast, render } = ctx;
  const ev = data.eventsAdmin;
  const root = el('div', undefined, 'opy-adm');
  if (!ev) { root.append(el('p', 'Dados do OPY Eventos indisponíveis.', 'adm-empty')); return root; }

  const o = ev.overview;
  const kpis = el('div', undefined, 'adm-kpis');
  const kpi = (t, v, n) => { const c = el('section', undefined, 'adm-kpi'); c.append(el('h3', t), el('p', String(v), 'adm-kpi-value')); if (n) c.append(el('p', n, 'adm-muted')); return c; };
  kpis.append(
    kpi('Total de eventos', o.total, `${o.live} ao vivo · ${o.featured} em destaque`),
    kpi('Aguardando aprovação', o.pendingApproval, `${o.correction} em correção`),
    kpi('Aprovados e ativos', o.approved, `${o.ended} encerrados`),
    kpi('Inscrições e Check-ins', o.registrationsTotal, `${o.checkinsTotal} check-ins realizados`)
  );
  root.append(kpis);

  const subnav = el('nav', undefined, 'opy-adm-subnav');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'pendencias' && o.pendingApproval) b.append(el('span', String(o.pendingApproval), 'adm-count'));
    if (id === 'denuncias' && o.openReports) b.append(el('span', String(o.openReports), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function decide(eventId, decision, promptLabel, needReason = false) {
    return async () => {
      let reason = '';
      if (promptLabel) {
        reason = window.prompt(promptLabel) || '';
        if (needReason && !reason.trim()) return;
      }
      await act({ action: 'admin_event_decision', eventId, decision, reason });
      toast('Decisão aplicada.');
    };
  }

  function eventActionsRow(item) {
    const wrap = el('div', undefined, 'adm-inline');
    const viewA = el('a', 'Abrir', 'preview-secondary'); viewA.href = item.href; viewA.target = '_blank';
    wrap.append(viewA);
    if (['aguardando_aprovacao', 'correcao_solicitada', 'reprovado'].includes(item.status)) {
      wrap.append(btn('Aprovar', decide(item.id, 'aprovar', null, false), 'opy-primary'));
    }
    if (item.status === 'aguardando_aprovacao') {
      wrap.append(btn('Pedir ajuste', decide(item.id, 'correcao', 'O que precisa ser ajustado?', true), 'preview-secondary'));
      wrap.append(btn('Reprovar', decide(item.id, 'reprovar', 'Motivo da reprovação:', true), 'preview-secondary'));
    }
    if (ev.canConfigure && ['aprovado', 'encerrado'].includes(item.status) && !item.suspended) {
      wrap.append(btn(item.featured ? 'Tirar destaque' : 'Destacar', decide(item.id, item.featured ? 'remover_destaque' : 'destacar'), 'preview-secondary'));
    }
    if (item.suspended) {
      wrap.append(btn('Reativar', decide(item.id, 'reativar'), 'opy-primary'));
    } else if (item.status !== 'cancelado') {
      wrap.append(btn('Suspender', decide(item.id, 'suspender', 'Motivo da suspensão:', true), 'preview-secondary'));
    }
    if (ev.canConfigure) {
      wrap.append(btn('Remover', async () => {
        if (!window.confirm(`Remover permanentemente o evento "${item.title}"?`)) return;
        await act({ action: 'admin_event_decision', eventId: item.id, decision: 'remover', reason: 'Removido pela administração' });
        toast('Evento removido.');
      }, 'preview-secondary pg-danger'));
    }
    return wrap;
  }

  if (sub === 'pendencias') {
    const list = ev.pendingQueue || [];
    if (!list.length) body.append(el('p', 'Nenhum evento aguardando aprovação no momento.', 'adm-empty'));
    else body.append(table(['Evento', 'Organizador', 'Data', 'Status', 'Ações'], list.map(i => [
      `${i.title} (${i.category})`,
      i.organizerName + (i.organizerType === 'page' ? ' · Página' : ' · Perfil'),
      fmtDate(i.startsAt),
      pill(i.statusLabel, STATUS_BADGE[i.status] || ''),
      eventActionsRow(i)
    ])));
  } else if (sub === 'eventos') {
    const qInput = Object.assign(el('input'), { type: 'search', value: query, placeholder: 'Filtrar evento ou organizador…' });
    qInput.oninput = () => { query = qInput.value.toLowerCase(); render(); };
    body.append(qInput);
    const list = (ev.events || []).filter(i => !query || `${i.title} ${i.organizerName} ${i.category}`.toLowerCase().includes(query));
    body.append(table(['Evento', 'Organizador', 'Quando / Local', 'Status', 'Métricas', 'Ações'], list.map(i => [
      `${i.title}${i.featured ? ' ★' : ''}`,
      i.organizerName,
      `${fmtDay(i.startsAt)} · ${i.city || i.modality}`,
      pill(i.suspended ? 'Suspenso' : i.statusLabel, i.suspended ? 'is-danger' : (STATUS_BADGE[i.status] || '')),
      `${i.goingCount} conf. · ${i.registrationsCount} inscr. · ${i.checkinsCount} check-in`,
      eventActionsRow(i)
    ])));
  } else if (sub === 'denuncias') {
    const reps = ev.reports || [];
    if (!reps.length) body.append(el('p', 'Nenhuma denúncia registrada.', 'adm-empty'));
    else body.append(table(['Evento', 'Motivo', 'Autor', 'Status', 'Ações'], reps.map(r => [
      r.eventTitle,
      r.reason,
      r.reporterName,
      pill(r.status, r.status === 'aberta' ? 'is-danger' : 'is-muted'),
      r.status === 'aberta' ? (() => {
        const w = el('div', undefined, 'adm-inline');
        w.append(
          btn('Arquivar', async () => { await act({ action: 'admin_event_report_resolve', reportId: r.id, decision: 'arquivar' }); }, 'preview-secondary'),
          btn('Advertir', async () => { const rs = window.prompt('Orientação ao organizador:'); if (!rs) return; await act({ action: 'admin_event_report_resolve', reportId: r.id, decision: 'advertir', reason: rs }); }, 'preview-secondary'),
          btn('Suspender evento', async () => { const rs = window.prompt('Motivo da suspensão:'); if (!rs) return; await act({ action: 'admin_event_report_resolve', reportId: r.id, decision: 'suspender', reason: rs }); }, 'opy-primary')
        );
        return w;
      })() : (r.resolutionNote || 'Encerrada')
    ])));
  } else if (sub === 'categorias') {
    if (ev.canConfigure) {
      const f = el('form', undefined, 'adm-inline');
      const cn = Object.assign(el('input'), { required: true, placeholder: 'Nome da categoria' });
      const ct = Object.assign(el('input'), { placeholder: 'Temas separados por vírgula' });
      const sb = el('button', 'Salvar categoria', 'opy-primary'); sb.type = 'submit';
      f.append(cn, ct, sb);
      f.onsubmit = async e => { e.preventDefault(); await act({ action: 'admin_events_category_save', name: cn.value, themes: ct.value }); cn.value = ''; ct.value = ''; toast('Categoria salva.'); };
      body.append(f);
    }
    body.append(table(['Categoria', 'Temas', 'Status'], (ev.categories || []).map(c => [
      c.name,
      (c.themes || []).map(t => t.name).join(', '),
      pill(c.active !== false ? 'Ativa' : 'Oculta', c.active !== false ? 'is-ok' : 'is-muted')
    ])));
  } else if (sub === 'config') {
    const s = ev.settings || {};
    const f = el('form', undefined, 'ev-form');
    const cReq = Object.assign(el('input'), { type: 'checkbox', checked: s.requireApproval !== false, disabled: !ev.canConfigure });
    const cAut = Object.assign(el('input'), { type: 'checkbox', checked: s.autoApproveAdmins !== false, disabled: !ev.canConfigure });
    const l1 = el('label', undefined, 'pg-check-row'); l1.append(cReq, el('span', 'Exigir aprovação na Maloca para publicar eventos (§9.1)'));
    const l2 = el('label', undefined, 'pg-check-row'); l2.append(cAut, el('span', 'Aprovar automaticamente eventos criados por administradores'));
    const iU = Object.assign(el('input'), { type: 'number', value: String(s.maxEventsPerUser || 20), min: 1, max: 200, disabled: !ev.canConfigure });
    const iP = Object.assign(el('input'), { type: 'number', value: String(s.maxEventsPerPage || 100), min: 1, max: 500, disabled: !ev.canConfigure });
    f.append(l1, l2, el('label', 'Limite por usuário pessoal', undefined), iU, el('label', 'Limite por Página', undefined), iP);
    if (ev.canConfigure) {
      const sv = el('button', 'Salvar configurações', 'opy-primary'); sv.type = 'submit';
      f.append(sv);
      f.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'admin_events_config', requireApproval: cReq.checked, autoApproveAdmins: cAut.checked, maxEventsPerUser: iU.value, maxEventsPerPage: iP.value });
        toast('Configurações salvas.');
      };
    }
    body.append(f);
  } else if (sub === 'log') {
    const logs = ev.log || [];
    if (!logs.length) body.append(el('p', 'Sem registros ainda.', 'adm-empty'));
    else body.append(table(['Quando', 'Responsável', 'Ação', 'Alvo', 'Detalhe'], logs.map(l => [
      fmtDate(l.at), l.byName, l.action, l.target, l.reason || '—'
    ])));
  }

  return root;
};
})();
