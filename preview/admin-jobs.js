(() => {
'use strict';
// Painel Administrativo Central — OPY Empregos (§10 Maloca dos Caciques)
let sub = 'pendencias';
let query = '';

const SUBTABS = [
  ['pendencias', 'Vagas pendentes'],
  ['vagas', 'Todas e destaques'],
  ['rh', 'Empresas de RH'],
  ['denuncias', 'Denúncias'],
  ['categorias', 'Áreas profissionais'],
  ['config', 'Configurações'],
  ['ats', 'Integrações ATS'],
  ['log', 'Registro']
];

const STATUS_BADGE = {
  aguardando_aprovacao: 'is-warn',
  correcao_solicitada: 'is-warn',
  publicada: 'is-ok',
  preenchida: 'is-muted',
  encerrada: 'is-muted',
  reprovada: 'is-danger',
  suspensa: 'is-danger'
};

const RH_BADGE = {
  pendente: 'is-warn',
  autorizada: 'is-ok',
  reprovada: 'is-danger',
  suspensa: 'is-danger'
};

window.OpyAdminJobsView = function renderOpyJobsAdmin(ctx) {
  const { data, el, btn, pill, table, fmtDate, act, toast, render } = ctx;
  const jb = data.jobsAdmin;
  const root = el('div', undefined, 'opy-adm');
  if (!jb) { root.append(el('p', 'Dados do OPY Empregos indisponíveis.', 'adm-empty')); return root; }

  const o = jb.overview;
  const kpis = el('div', undefined, 'adm-kpis');
  const kpi = (t, v, n) => { const c = el('section', undefined, 'adm-kpi'); c.append(el('h3', t), el('p', String(v), 'adm-kpi-value')); if (n) c.append(el('p', n, 'adm-muted')); return c; };
  kpis.append(
    kpi('Vagas cadastradas', o.total, `${o.published} publicadas · ${o.featured} destaque`),
    kpi('Aguardando análise', o.pendingApproval + o.rhPending, `${o.pendingApproval} vagas · ${o.rhPending} empresas RH`),
    kpi('Candidaturas', o.applicationsTotal, `${o.filled} preenchidas · ${o.closed} encerradas`),
    kpi('Empresas de RH', o.rhTotal, `${o.rhAuthorized} autorizadas · ${o.atsSyncCount} eventos ATS`)
  );
  root.append(kpis);

  const subnav = el('nav', undefined, 'opy-adm-subnav');
  for (const [id, label] of SUBTABS) {
    const b = btn(label, () => { sub = id; render(); }, 'opy-adm-subtab');
    b.setAttribute('aria-current', String(sub === id));
    if (id === 'pendencias' && o.pendingApproval) b.append(el('span', String(o.pendingApproval), 'adm-count'));
    if (id === 'rh' && o.rhPending) b.append(el('span', String(o.rhPending), 'adm-count'));
    if (id === 'denuncias' && o.openReports) b.append(el('span', String(o.openReports), 'adm-count'));
    subnav.append(b);
  }
  root.append(subnav);

  const body = el('div', undefined, 'opy-adm-body');
  root.append(body);

  function decideJob(jobId, decision, promptLabel, needReason = false) {
    return async () => {
      let reason = '';
      if (promptLabel) {
        reason = window.prompt(promptLabel) || '';
        if (needReason && !reason.trim()) return;
      }
      await act({ action: 'admin_job_decision', jobId, decision, reason });
      toast('Decisão aplicada.');
    };
  }

  function jobActionsRow(item) {
    const wrap = el('div', undefined, 'adm-inline');
    const viewA = el('a', 'Abrir', 'preview-secondary'); viewA.href = item.href; viewA.target = '_blank';
    wrap.append(viewA);
    if (['aguardando_aprovacao', 'correcao_solicitada', 'reprovada'].includes(item.status)) {
      wrap.append(btn('Aprovar', decideJob(item.id, 'aprovar'), 'opy-primary'));
    }
    if (item.status === 'aguardando_aprovacao') {
      wrap.append(btn('Pedir ajuste', decideJob(item.id, 'correcao', 'O que precisa ser ajustado?', true), 'preview-secondary'));
      wrap.append(btn('Reprovar', decideJob(item.id, 'reprovar', 'Motivo da reprovação:', true), 'preview-secondary'));
    }
    if (jb.canConfigure && item.status === 'publicada') {
      wrap.append(btn(item.featured ? 'Tirar destaque' : 'Destacar', decideJob(item.id, item.featured ? 'remover_destaque' : 'destacar'), 'preview-secondary'));
    }
    if (item.suspended) {
      wrap.append(btn('Reativar', decideJob(item.id, 'reativar'), 'opy-primary'));
    } else if (['publicada', 'aguardando_aprovacao'].includes(item.status)) {
      wrap.append(btn('Suspender', decideJob(item.id, 'suspender', 'Motivo da suspensão:', true), 'preview-secondary'));
    }
    if (jb.canConfigure) {
      wrap.append(btn('Remover', async () => {
        if (!window.confirm(`Remover permanentemente a vaga "${item.title}"?`)) return;
        await act({ action: 'admin_job_decision', jobId: item.id, decision: 'remover', reason: 'Removida pela administração' });
        toast('Vaga removida.');
      }, 'preview-secondary pg-danger'));
    }
    return wrap;
  }

  if (sub === 'pendencias') {
    const list = jb.pendingQueue || [];
    if (!list.length) body.append(el('p', 'Nenhuma vaga aguardando aprovação no momento.', 'adm-empty'));
    else body.append(table(['Vaga', 'Contratante / RH', 'Modalidade', 'Status', 'Ações'], list.map(i => [
      `${i.title} (${i.area})`,
      i.companyName + (i.rhName ? ` · via ${i.rhName}` : ''),
      `${i.city || i.modality}`,
      pill(i.statusLabel, STATUS_BADGE[i.status] || ''),
      jobActionsRow(i)
    ])));
  } else if (sub === 'vagas') {
    const qInput = Object.assign(el('input'), { type: 'search', value: query, placeholder: 'Filtrar vaga, empresa ou área…' });
    qInput.oninput = () => { query = qInput.value.toLowerCase(); render(); };
    body.append(qInput);
    const list = (jb.jobs || []).filter(i => !query || `${i.title} ${i.companyName} ${i.rhName} ${i.area}`.toLowerCase().includes(query));
    body.append(table(['Vaga', 'Empresa / RH', 'Status', 'Métricas', 'Ações'], list.map(i => [
      `${i.title}${i.featured ? ' ★' : ''}`,
      i.companyName + (i.rhName ? ` (RH: ${i.rhName})` : ''),
      pill(i.statusLabel, STATUS_BADGE[i.status] || ''),
      `${i.applicationsCount} cand. · ${i.viewsTotal} views`,
      jobActionsRow(i)
    ])));
  } else if (sub === 'rh') {
    const rhs = jb.rhAgencies || [];
    if (jb.canConfigure) {
      const box = el('section', undefined, 'adm-card');
      box.append(el('h3', 'Cadastrar Empresa / Empresa de RH de Contratação'));
      const form = el('form', undefined, 'adm-form');
      const iComp = Object.assign(el('input'), { required: true, maxLength: 120, placeholder: 'Razão social ou nome da empresa *' });
      const iTrade = Object.assign(el('input'), { maxLength: 100, placeholder: 'Nome fantasia (ex.: Talentos da Floresta RH)' });
      const iCnpj = Object.assign(el('input'), { maxLength: 24, placeholder: 'CNPJ (opcional)' });
      const iMail = Object.assign(el('input'), { type: 'email', maxLength: 100, placeholder: 'E-mail de contato' });
      const iPhone = Object.assign(el('input'), { maxLength: 30, placeholder: 'Telefone / WhatsApp' });
      const iSite = Object.assign(el('input'), { maxLength: 200, placeholder: 'Site institucional (opcional)' });
      const iCity = Object.assign(el('input'), { maxLength: 60, placeholder: 'Cidade' });
      const iUf = Object.assign(el('input'), { maxLength: 4, placeholder: 'UF' });
      const iOwner = Object.assign(el('input'), { maxLength: 40, placeholder: '@usuário responsável no Etnias (opcional)' });
      const cAuth = Object.assign(el('input'), { type: 'checkbox', checked: true });
      const lAuth = el('label', undefined, 'adm-check');
      lAuth.append(cAuth, document.createTextNode(' Já autorizar empresa para publicar vagas e contratar'));
      const submitBtn = Object.assign(el('button', 'Cadastrar empresa', 'opy-primary'), { type: 'submit' });
      form.append(iComp, iTrade, iCnpj, iMail, iPhone, iSite, iCity, iUf, iOwner, lAuth, submitBtn);
      form.onsubmit = async ev => {
        ev.preventDefault();
        submitBtn.disabled = true;
        try {
          await act({
            action: 'admin_rh_create',
            companyName: iComp.value,
            tradeName: iTrade.value,
            cnpj: iCnpj.value,
            email: iMail.value,
            phone: iPhone.value,
            site: iSite.value,
            city: iCity.value,
            uf: iUf.value,
            ownerHandle: iOwner.value,
            authorized: cAuth.checked
          });
          toast(cAuth.checked ? 'Empresa cadastrada e autorizada!' : 'Empresa cadastrada como pendente!');
        } finally {
          submitBtn.disabled = false;
        }
      };
      box.append(form);
      body.append(box);
    }
    if (!rhs.length) body.append(el('p', 'Nenhuma empresa de RH cadastrada ainda.', 'adm-empty'));
    else body.append(table(['Empresa / RH', 'CNPJ / Contato', 'Status', 'Vagas', 'Ações'], rhs.map(r => [
      `${r.tradeName} (${r.responsibleName})`,
      `${r.cnpj || '—'} · ${r.email || '—'}`,
      pill(r.statusLabel, RH_BADGE[r.status] || ''),
      String(r.jobsCount),
      (() => {
        const w = el('div', undefined, 'adm-inline');
        if (r.docUrl) { const d = el('a', 'Documento', 'preview-secondary'); d.href = r.docUrl; d.target = '_blank'; w.append(d); }
        if (jb.canConfigure && r.status !== 'autorizada') {
          w.append(btn('Autorizar', async () => { await act({ action: 'admin_rh_decision', rhId: r.id, decision: 'autorizar' }); toast('Empresa de RH autorizada!'); }, 'opy-primary'));
        }
        if (r.status === 'pendente') {
          w.append(btn('Reprovar', async () => { const rs = window.prompt('Motivo:'); if (!rs) return; await act({ action: 'admin_rh_decision', rhId: r.id, decision: 'reprovar', reason: rs }); }, 'preview-secondary'));
        }
        if (r.status === 'autorizada') {
          w.append(btn('Suspender', async () => { const rs = window.prompt('Motivo da suspensão:'); if (!rs) return; await act({ action: 'admin_rh_decision', rhId: r.id, decision: 'suspender', reason: rs }); }, 'preview-secondary'));
        }
        if (r.status === 'suspensa' || r.status === 'reprovada') {
          w.append(btn('Reativar', async () => { await act({ action: 'admin_rh_decision', rhId: r.id, decision: 'reativar' }); toast('Empresa reativada!'); }, 'opy-primary'));
        }
        return w;
      })()
    ])));
  } else if (sub === 'denuncias') {
    const reps = jb.reports || [];
    if (!reps.length) body.append(el('p', 'Nenhuma denúncia registrada.', 'adm-empty'));
    else body.append(table(['Vaga', 'Motivo', 'Autor', 'Status', 'Ações'], reps.map(r => [
      r.jobTitle,
      r.reason,
      r.reporterName,
      pill(r.status, r.status === 'aberta' ? 'is-danger' : 'is-muted'),
      r.status === 'aberta' ? (() => {
        const w = el('div', undefined, 'adm-inline');
        w.append(
          btn('Arquivar', async () => { await act({ action: 'admin_job_report_resolve', reportId: r.id, decision: 'arquivar' }); }, 'preview-secondary'),
          btn('Advertir', async () => { const rs = window.prompt('Orientação:'); if (!rs) return; await act({ action: 'admin_job_report_resolve', reportId: r.id, decision: 'advertir', reason: rs }); }, 'preview-secondary'),
          btn('Suspender vaga', async () => { const rs = window.prompt('Motivo da suspensão:'); if (!rs) return; await act({ action: 'admin_job_report_resolve', reportId: r.id, decision: 'suspender', reason: rs }); }, 'opy-primary')
        );
        return w;
      })() : (r.resolutionNote || 'Encerrada')
    ])));
  } else if (sub === 'categorias') {
    if (jb.canConfigure) {
      const f = el('form', undefined, 'adm-inline');
      const cn = Object.assign(el('input'), { required: true, placeholder: 'Nome da área profissional' });
      const cr = Object.assign(el('input'), { placeholder: 'Cargos/funções separados por vírgula' });
      const sb = el('button', 'Salvar área', 'opy-primary'); sb.type = 'submit';
      f.append(cn, cr, sb);
      f.onsubmit = async e => { e.preventDefault(); await act({ action: 'admin_jobs_category_save', name: cn.value, roles: cr.value }); cn.value = ''; cr.value = ''; toast('Área profissional salva.'); };
      body.append(f);
    }
    body.append(table(['Área', 'Funções', 'Status'], (jb.categories || []).map(c => [
      c.name,
      (c.roles || []).map(r => r.name).join(', '),
      pill(c.active !== false ? 'Ativa' : 'Oculta', c.active !== false ? 'is-ok' : 'is-muted')
    ])));
  } else if (sub === 'config') {
    const s = jb.settings || {};
    const f = el('form', undefined, 'ev-form');
    const cReq = Object.assign(el('input'), { type: 'checkbox', checked: s.requireApproval !== false, disabled: !jb.canConfigure });
    const cAut = Object.assign(el('input'), { type: 'checkbox', checked: s.autoApproveAdmins !== false, disabled: !jb.canConfigure });
    const l1 = el('label', undefined, 'pg-check-row'); l1.append(cReq, el('span', 'Exigir aprovação administrativa na Maloca para publicar vagas (§10.1)'));
    const l2 = el('label', undefined, 'pg-check-row'); l2.append(cAut, el('span', 'Aprovar automaticamente vagas criadas por administradores'));
    const iU = Object.assign(el('input'), { type: 'number', value: String(s.maxJobsPerUser || 20), min: 1, max: 200, disabled: !jb.canConfigure });
    const iP = Object.assign(el('input'), { type: 'number', value: String(s.maxJobsPerPage || 100), min: 1, max: 500, disabled: !jb.canConfigure });
    const iR = Object.assign(el('input'), { type: 'number', value: String(s.maxJobsPerRh || 200), min: 1, max: 1000, disabled: !jb.canConfigure });
    f.append(l1, l2, el('label', 'Limite por perfil pessoal'), iU, el('label', 'Limite por Página do OPY'), iP, el('label', 'Limite por Empresa de RH'), iR);
    if (jb.canConfigure) {
      const sv = el('button', 'Salvar configurações', 'opy-primary'); sv.type = 'submit';
      f.append(sv);
      f.onsubmit = async e => {
        e.preventDefault();
        await act({ action: 'admin_jobs_config', requireApproval: cReq.checked, autoApproveAdmins: cAut.checked, maxJobsPerUser: iU.value, maxJobsPerPage: iP.value, maxJobsPerRh: iR.value });
        toast('Configurações salvas.');
      };
    }
    body.append(f);
  } else if (sub === 'ats') {
    const logs = jb.atsLogs || [];
    body.append(el('p', 'Histórico de eventos de sincronização com sistemas externos de recrutamento (ATS §13.1).', 'adm-muted'));
    if (!logs.length) body.append(el('p', 'Nenhuma sincronização ATS registrada.', 'adm-empty'));
    else body.append(table(['Quando', 'Direção', 'Evento', 'Detalhe', 'Status'], logs.map(l => [
      fmtDate(l.at), l.direction, l.eventType, l.detail, l.status
    ])));
  } else if (sub === 'log') {
    const logs = jb.log || [];
    if (!logs.length) body.append(el('p', 'Sem registros ainda.', 'adm-empty'));
    else body.append(table(['Quando', 'Responsável', 'Ação', 'Alvo', 'Detalhe'], logs.map(l => [
      fmtDate(l.at), l.byName, l.action, l.target, l.reason || '—'
    ])));
  }

  return root;
};
})();
