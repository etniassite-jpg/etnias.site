import { randomUUID } from 'node:crypto';
import { activeTeamEntry, effectiveLevel, isEnvAdmin } from './rbac.mjs';

export const jobsAdminActions = [
  'admin_job_decision',
  'admin_rh_create',
  'admin_rh_decision',
  'admin_job_report_resolve',
  'admin_jobs_config',
  'admin_jobs_category_save'
];

export const JOB_STATUS_LABELS = {
  aguardando_aprovacao: 'Pendente de aprovação',
  correcao_solicitada: 'Correção solicitada',
  publicada: 'Publicada',
  suspensa: 'Suspensa',
  preenchida: 'Preenchida',
  encerrada: 'Encerrada',
  reprovada: 'Reprovada'
};

export const RH_STATUS_LABELS = {
  pendente: 'Pendente de verificação',
  autorizada: 'Autorizada',
  reprovada: 'Reprovada',
  suspensa: 'Suspensa'
};

export const DEFAULT_JOB_CATEGORIES = [
  { id: 'tecnologia', name: 'Tecnologia e Comunicação', roles: ['Desenvolvimento', 'Suporte técnico', 'Mídia digital', 'Design'] },
  { id: 'educacao', name: 'Educação e Saberes', roles: ['Docência', 'Pesquisa', 'Formação', 'Idiomas indígenas'] },
  { id: 'saude', name: 'Saúde e Bem-estar', roles: ['Enfermagem', 'Agente comunitário', 'Psicologia', 'Nutrição'] },
  { id: 'cultura', name: 'Cultura, Arte e Artesanato', roles: ['Artesanato', 'Produção cultural', 'Audiovisual', 'Música'] },
  { id: 'ambiental', name: 'Meio Ambiente e Território', roles: ['Agroecologia', 'Manejo sustentável', 'Monitoramento', 'Energia solar'] },
  { id: 'gestao', name: 'Administração e Projetos', roles: ['Gestão de projetos', 'Administração', 'Financeiro', 'RH'] },
  { id: 'direito', name: 'Direito e Mobilização', roles: ['Advocacia', 'Articulação social', 'Direitos territoriais'] },
  { id: 'comercio', name: 'Comércio e Serviços', roles: ['Vendas', 'Atendimento', 'Turismo comunitário', 'Logística'] },
  { id: 'outros', name: 'Outras Áreas', roles: ['Serviços gerais', 'Manutenção', 'Voluntariado e bolsas'] }
];

const DEFAULT_SETTINGS = {
  requireApproval: true,
  autoApproveAdmins: true,
  maxJobsPerUser: 20,
  maxJobsPerPage: 100,
  maxJobsPerRh: 200,
  maxCvMb: 5
};

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const slugify = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'area';

export function resolveJobAdminRole(state, user, env = process.env) {
  if (!user) return '';
  if (isEnvAdmin(user, env)) return 'admin';
  const entry = activeTeamEntry(state, user, env);
  const lvl = entry?.level || effectiveLevel(state, user, env) || '';
  if (['superadmin', 'admin'].includes(lvl)) return 'admin';
  if (['moderator', 'analyst', 'support'].includes(lvl) || user.role === 'moderator' || user.role === 'admin') {
    return user.role === 'admin' ? 'admin' : 'moderator';
  }
  return '';
}

export function ensureJobsConfig(state) {
  state.jobsConfig ||= {};
  if (!Array.isArray(state.jobsConfig.categories) || !state.jobsConfig.categories.length) {
    const now = Date.now();
    state.jobsConfig.categories = DEFAULT_JOB_CATEGORIES.map((c, idx) => ({
      id: c.id,
      name: c.name,
      active: true,
      order: idx + 1,
      roles: c.roles.map((r, ri) => ({ id: `${c.id}-r${ri + 1}`, name: r, active: true })),
      createdAt: now,
      updatedAt: now
    }));
  }
  state.jobsConfig.settings = { ...DEFAULT_SETTINGS, ...(state.jobsConfig.settings || {}) };
  return state.jobsConfig;
}

export function activeJobCategoriesOf(state) {
  const cfg = ensureJobsConfig(state);
  return cfg.categories
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({
      id: c.id,
      name: c.name,
      roles: (c.roles || []).filter(r => r.active !== false).map(r => ({ id: r.id, name: r.name }))
    }));
}

export function isJobSuspended(job, now = Date.now()) {
  const s = job?.suspended;
  return !!(s && (!s.until || s.until > now));
}

export function jobStatusOf(job, now = Date.now()) {
  if (!job) return 'publicada';
  if (isJobSuspended(job, now)) return 'suspensa';
  const base = job.status || 'aguardando_aprovacao';
  if (base === 'publicada' && job.deadline && Number(job.deadline) < now) return 'encerrada';
  return base;
}

export function isJobPublic(job, now = Date.now()) {
  if (!job || isJobSuspended(job, now)) return false;
  return jobStatusOf(job, now) === 'publicada';
}

export function pushJobNotice(state, userId, title, body, href = '/empregos/', kind = 'job') {
  if (!userId) return;
  state.jobNotices ||= [];
  state.jobNotices.push({
    id: randomUUID(),
    userId,
    title: clean(title, 100),
    body: clean(body, 220),
    href,
    kind,
    createdAt: Date.now()
  });
  if (state.jobNotices.length > 600) state.jobNotices = state.jobNotices.slice(-600);
}

function recordAdminLog(state, actor, action, target, reason = '') {
  const entry = {
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name || 'Equipe',
    action,
    target,
    reason
  };
  state.jobsAdminLog ||= [];
  state.jobsAdminLog.push(entry);
  if (state.jobsAdminLog.length > 500) state.jobsAdminLog = state.jobsAdminLog.slice(-500);
  state.adminLog ||= [];
  state.adminLog.push(entry);
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

function removeJobAssets(state, job) {
  const ids = [];
  if (job.logoMediaId) ids.push(job.logoMediaId);
  if (Array.isArray(state.jobApplications)) {
    state.jobApplications = state.jobApplications.filter(app => {
      if (app.jobId === job.id) {
        if (app.customCvMediaId) ids.push(app.customCvMediaId);
        return false;
      }
      return true;
    });
  }
  return ids;
}

export function jobsAdminView(state, viewer, env = process.env, now = Date.now()) {
  const cfg = ensureJobsConfig(state);
  const jobs = Array.isArray(state.jobs) ? state.jobs : [];
  const apps = Array.isArray(state.jobApplications) ? state.jobApplications : [];
  const rhAgencies = Array.isArray(state.rhAgencies) ? state.rhAgencies : [];
  const reports = Array.isArray(state.jobReports) ? state.jobReports : [];
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map(rhAgencies.map(r => [r.id, r]));

  const appsByJob = new Map();
  for (const app of apps) {
    if (!appsByJob.has(app.jobId)) appsByJob.set(app.jobId, 0);
    appsByJob.set(app.jobId, appsByJob.get(app.jobId) + 1);
  }

  const summarize = j => {
    const owner = accountsById.get(j.ownerId);
    const pg = j.pageId ? pagesById.get(j.pageId) : null;
    const rh = j.rhAgencyId ? rhById.get(j.rhAgencyId) : null;
    const status = jobStatusOf(j, now);
    const viewsTotal = Object.values(j.views || {}).reduce((s, n) => s + Number(n || 0), 0);
    return {
      id: j.id,
      title: j.title,
      area: j.area || 'Outras Áreas',
      contractType: j.contractType || 'clt',
      modality: j.modality || 'presencial',
      city: j.city || '',
      uf: j.uf || '',
      companyName: j.clientCompanyName || j.companyName || pg?.name || owner?.name || 'Organização',
      rhName: rh ? (rh.tradeName || rh.companyName) : '',
      rhId: j.rhAgencyId || '',
      pageId: j.pageId || '',
      pageName: pg?.name || '',
      ownerId: j.ownerId,
      ownerKey: j.ownerId ? `id:${j.ownerId}` : '',
      ownerName: owner?.name || 'Participante',
      status,
      statusLabel: JOB_STATUS_LABELS[status] || status,
      featured: !!j.featured,
      suspended: isJobSuspended(j, now) ? j.suspended : null,
      correctionNote: j.correctionNote || '',
      rejectedReason: j.rejectedReason || '',
      applicationsCount: appsByJob.get(j.id) || 0,
      viewsTotal,
      vacancies: Number(j.vacancies || 1),
      deadline: j.deadline || 0,
      createdAt: j.createdAt || now,
      href: `/empregos/?v=${encodeURIComponent(j.id)}`
    };
  };

  const list = jobs.map(summarize).sort((a, b) => b.createdAt - a.createdAt);
  const rhList = rhAgencies.map(r => {
    const owner = accountsById.get(r.ownerId);
    return {
      id: r.id,
      companyName: r.companyName,
      tradeName: r.tradeName || r.companyName,
      cnpj: r.cnpj || '',
      responsibleName: r.responsibleName || '',
      email: r.email || '',
      phone: r.phone || '',
      site: r.site || '',
      areas: r.areas || '',
      description: r.description || '',
      docUrl: r.docMediaId ? `/api/media?id=${r.docMediaId}` : '',
      ownerId: r.ownerId,
      ownerKey: r.ownerId ? `id:${r.ownerId}` : '',
      ownerName: owner?.name || 'Responsável',
      status: r.status || 'pendente',
      statusLabel: RH_STATUS_LABELS[r.status || 'pendente'] || r.status,
      reason: r.reason || '',
      atsEnabled: !!r.atsEnabled,
      jobsCount: list.filter(j => j.rhId === r.id).length,
      createdAt: r.createdAt || now
    };
  }).sort((a, b) => b.createdAt - a.createdAt);

  const employers = new Set(list.filter(j => j.status === 'publicada').map(j => j.pageId || j.rhId || j.ownerId));
  const candidates = new Set(apps.map(a => a.candidateId));
  const profCount = (state.accounts || []).filter(a => a.professionalProfile?.title || a.professionalProfile?.cvMediaId).length;

  return {
    overview: {
      total: list.length,
      pendingApproval: list.filter(j => j.status === 'aguardando_aprovacao').length,
      correction: list.filter(j => j.status === 'correcao_solicitada').length,
      published: list.filter(j => j.status === 'publicada').length,
      filled: list.filter(j => j.status === 'preenchida').length,
      closed: list.filter(j => j.status === 'encerrada').length,
      suspended: list.filter(j => j.status === 'suspensa').length,
      featured: list.filter(j => j.featured && j.status === 'publicada').length,
      applicationsTotal: apps.length,
      viewsTotal: list.reduce((s, j) => s + j.viewsTotal, 0),
      employersCount: employers.size,
      candidatesCount: Math.max(candidates.size, profCount),
      openReports: reports.filter(r => r.status === 'aberta').length,
      rhTotal: rhList.length,
      rhPending: rhList.filter(r => r.status === 'pendente').length,
      rhAuthorized: rhList.filter(r => r.status === 'autorizada').length,
      atsProcessesCount: list.filter(j => j.rhId).length,
      atsSyncCount: (state.jobAtsLogs || []).length
    },
    pendingQueue: list.filter(j => ['aguardando_aprovacao', 'correcao_solicitada'].includes(j.status)),
    jobs: list,
    rhAgencies: rhList,
    reports: reports.slice().reverse().map(r => {
      const jb = jobs.find(x => x.id === r.jobId);
      const rep = accountsById.get(r.reporterId);
      return {
        ...r,
        jobTitle: jb?.title || r.jobTitle || 'Vaga removida',
        reporterName: rep?.name || 'Participante',
        reporterKey: rep ? `id:${rep.id}` : ''
      };
    }),
    categories: cfg.categories,
    settings: cfg.settings,
    atsLogs: (state.jobAtsLogs || []).slice(-100).reverse(),
    log: (state.jobsAdminLog || []).slice(-120).reverse(),
    canConfigure: resolveJobAdminRole(state, viewer, env) === 'admin'
  };
}

export function jobsAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const role = resolveJobAdminRole(state, actor, env);
  if (!role) fail(403, 'Esta ação é restrita à administração ou moderação.');
  const cfg = ensureJobsConfig(state);
  state.jobs ||= [];
  state.rhAgencies ||= [];

  if (body.action === 'admin_jobs_config') {
    if (role !== 'admin') fail(403, 'Apenas administradores alteram as configurações gerais de Empregos.');
    if (typeof body.requireApproval === 'boolean') cfg.settings.requireApproval = body.requireApproval;
    if (typeof body.autoApproveAdmins === 'boolean') cfg.settings.autoApproveAdmins = body.autoApproveAdmins;
    if (body.maxJobsPerUser !== undefined) {
      const n = Math.round(Number(body.maxJobsPerUser));
      if (!Number.isFinite(n) || n < 1 || n > 200) fail(400, 'Escolha entre 1 e 200 vagas por usuário.');
      cfg.settings.maxJobsPerUser = n;
    }
    if (body.maxJobsPerPage !== undefined) {
      const n = Math.round(Number(body.maxJobsPerPage));
      if (!Number.isFinite(n) || n < 1 || n > 500) fail(400, 'Escolha entre 1 e 500 vagas por Página.');
      cfg.settings.maxJobsPerPage = n;
    }
    if (body.maxJobsPerRh !== undefined) {
      const n = Math.round(Number(body.maxJobsPerRh));
      if (!Number.isFinite(n) || n < 1 || n > 1000) fail(400, 'Escolha entre 1 e 1000 vagas por empresa de RH.');
      cfg.settings.maxJobsPerRh = n;
    }
    recordAdminLog(state, actor, 'Configurações de Empregos atualizadas', 'Empregos', '');
    return {};
  }

  if (body.action === 'admin_jobs_category_save') {
    if (role !== 'admin') fail(403, 'Apenas administradores gerenciam áreas profissionais de Empregos.');
    const name = clean(body.name, 60, true, 'o nome da área profissional');
    const roles = String(body.roles || '').split(',').map(s => clean(s, 48)).filter(Boolean).slice(0, 20);
    const id = body.id ? String(body.id) : slugify(name);
    let cat = cfg.categories.find(c => c.id === id);
    if (cat) {
      cat.name = name;
      if (typeof body.active === 'boolean') cat.active = body.active;
      if (roles.length) cat.roles = roles.map((r, i) => ({ id: `${cat.id}-r${i + 1}`, name: r, active: true }));
      cat.updatedAt = now;
    } else {
      if (cfg.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) fail(409, 'Já existe uma área profissional com esse nome.');
      cat = {
        id: cfg.categories.some(c => c.id === id) ? `${id}-${randomUUID().slice(0, 4)}` : id,
        name,
        active: body.active !== false,
        order: cfg.categories.length + 1,
        roles: (roles.length ? roles : ['Geral']).map((r, i) => ({ id: `${id}-r${i + 1}`, name: r, active: true })),
        createdAt: now,
        updatedAt: now
      };
      cfg.categories.push(cat);
    }
    recordAdminLog(state, actor, 'Área profissional salva', name, '');
    return { categoryId: cat.id };
  }

  if (body.action === 'admin_rh_create') {
    if (role !== 'admin') fail(403, 'Apenas administradores cadastram empresas de RH diretamente.');
    const companyName = clean(body.companyName, 120, true, 'a razão social ou nome da empresa');
    const tradeName = clean(body.tradeName || companyName, 100);
    const cnpj = clean(body.cnpj || '', 24);
    const rawEmail = String(body.email || '').trim().toLowerCase();
    if (rawEmail && (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail) || rawEmail.length > 100)) {
      fail(400, 'Informe um e-mail institucional válido.');
    }
    const phone = clean(body.phone || '', 30);
    let site = String(body.site || '').trim();
    if (site && !/^[a-z]+:\/\//i.test(site) && /\./.test(site) && !/\s/.test(site)) site = `https://${site}`;
    if (site) {
      try {
        const u = new URL(site);
        if (!['http:', 'https:'].includes(u.protocol)) fail(400, 'O site deve começar com http:// ou https://.');
        site = u.toString().slice(0, 240);
      } catch (e) {
        if (e.status) throw e;
        fail(400, 'Informe um site válido.');
      }
    }
    const city = clean(body.city || '', 60);
    const uf = clean(body.uf || '', 4).toUpperCase();
    const area = clean(body.area || '', 60);
    const description = clean(body.description || '', 800);
    const handle = String(body.ownerHandle || '').trim().replace(/^@/, '').toLowerCase();
    const ownerAcc = handle
      ? (state.accounts || []).find(a => (a.username || '').toLowerCase() === handle) || fail(404, `Usuário @${handle} não encontrado.`)
      : actor;
    const authorizeNow = body.authorized !== false;
    const rh = {
      id: randomUUID(),
      ownerId: ownerAcc.id,
      companyName,
      tradeName,
      cnpj,
      responsibleName: ownerAcc.name || 'Administração',
      email: rawEmail || ownerAcc.email || '',
      phone,
      site,
      city,
      uf,
      area,
      description,
      docMediaId: '',
      docFileName: '',
      status: authorizeNow ? 'autorizada' : 'pendente',
      reason: '',
      authorizedAt: authorizeNow ? now : 0,
      authorizedBy: authorizeNow ? (actor.name || 'Administração') : '',
      createdAt: now,
      updatedAt: now
    };
    state.rhAgencies.unshift(rh);
    if (authorizeNow && ownerAcc.id !== actor.id) {
      pushJobNotice(state, ownerAcc.id, 'Empresa cadastrada e autorizada', `${tradeName} foi cadastrada e autorizada para divulgar vagas no Etnias.`, '/empregos/', 'job_rh');
    }
    recordAdminLog(state, actor, authorizeNow ? 'Empresa / RH cadastrada e autorizada' : 'Empresa / RH cadastrada', tradeName, cnpj || rawEmail || '');
    return { rhId: rh.id };
  }

  if (body.action === 'admin_rh_decision') {
    const rh = state.rhAgencies.find(x => x.id === String(body.rhId || ''));
    if (!rh) fail(404, 'Empresa de RH não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || '', 400);
    if (decision === 'autorizar') {
      if (role !== 'admin') fail(403, 'Apenas administradores autorizam empresas de RH (§9.2).');
      rh.status = 'autorizada';
      rh.authorizedAt = now;
      rh.authorizedBy = actor.name || 'Administração';
      rh.reason = '';
      pushJobNotice(state, rh.ownerId, 'Empresa de RH autorizada', `${rh.tradeName || rh.companyName} já pode divulgar vagas e conduzir seleções no Etnias.`, '/empregos/', 'job_rh');
      recordAdminLog(state, actor, 'Empresa de RH autorizada', rh.tradeName || rh.companyName, reason);
      return {};
    }
    if (decision === 'reprovar') {
      if (!reason) fail(400, 'Informe o motivo da reprovação.');
      rh.status = 'reprovada';
      rh.reason = reason;
      pushJobNotice(state, rh.ownerId, 'Cadastro de RH não autorizado', `${rh.tradeName || rh.companyName}: ${reason}`, '/empregos/', 'job_rh');
      recordAdminLog(state, actor, 'Empresa de RH reprovada', rh.tradeName || rh.companyName, reason);
      return {};
    }
    if (decision === 'suspender') {
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      rh.status = 'suspensa';
      rh.reason = reason;
      pushJobNotice(state, rh.ownerId, 'Empresa de RH suspensa', `${rh.tradeName || rh.companyName}: ${reason}`, '/empregos/', 'job_rh');
      recordAdminLog(state, actor, 'Empresa de RH suspensa', rh.tradeName || rh.companyName, reason);
      return {};
    }
    if (decision === 'reativar') {
      if (role !== 'admin') fail(403, 'Apenas administradores reativam empresas de RH.');
      rh.status = 'autorizada';
      rh.reason = '';
      pushJobNotice(state, rh.ownerId, 'Empresa de RH reativada', `${rh.tradeName || rh.companyName} voltou a operar no módulo Empregos.`, '/empregos/', 'job_rh');
      recordAdminLog(state, actor, 'Empresa de RH reativada', rh.tradeName || rh.companyName, reason);
      return {};
    }
    fail(400, 'Decisão inválida para empresa de RH.');
  }

  if (body.action === 'admin_job_report_resolve') {
    state.jobReports ||= [];
    const rep = state.jobReports.find(r => r.id === String(body.reportId || ''));
    if (!rep) fail(404, 'Denúncia não encontrada.');
    const decision = String(body.decision || '');
    if (!['arquivar', 'advertir', 'suspender'].includes(decision)) fail(400, 'Escolha como encerrar a denúncia.');
    const reason = clean(body.reason, 400, decision !== 'arquivar', 'o parecer da equipe');
    rep.status = decision === 'arquivar' ? 'arquivada' : decision === 'advertir' ? 'advertida' : 'suspensa';
    rep.resolvedAt = now;
    rep.resolvedBy = actor.name || 'Equipe';
    rep.resolutionNote = reason;
    const job = state.jobs.find(x => x.id === rep.jobId);
    const href = `/empregos/?v=${encodeURIComponent(rep.jobId)}`;
    if (job && decision === 'suspender') {
      job.suspended = { reason, at: now, by: actor.name || 'Equipe' };
      job.featured = false;
      pushJobNotice(state, job.ownerId, 'Vaga suspensa', `A vaga "${job.title}" foi suspensa: ${reason}`, href, 'job_mod');
    } else if (job && decision === 'advertir') {
      pushJobNotice(state, job.ownerId, 'Aviso da moderação', `Sobre a vaga "${job.title}": ${reason}`, href, 'job_mod');
    }
    recordAdminLog(state, actor, `Denúncia de vaga (${decision})`, job?.title || rep.jobTitle || rep.jobId, reason);
    return {};
  }

  if (body.action === 'admin_job_decision') {
    const job = state.jobs.find(x => x.id === String(body.jobId || ''));
    if (!job) fail(404, 'Vaga não encontrada.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || body.message || '', 400);
    const href = `/empregos/?v=${encodeURIComponent(job.id)}`;

    if (decision === 'aprovar') {
      job.status = 'publicada';
      job.approvedAt = now;
      job.approvedBy = actor.name || 'Administração';
      delete job.correctionNote;
      delete job.rejectedReason;
      pushJobNotice(state, job.ownerId, 'Vaga publicada', `Sua oportunidade "${job.title}" foi aprovada e já está disponível no módulo Empregos.`, href, 'job_approved');
      recordAdminLog(state, actor, 'Vaga aprovada e publicada', job.title, reason);
      return {};
    }
    if (decision === 'correcao') {
      if (!reason) fail(400, 'Informe o que precisa ser ajustado.');
      job.status = 'correcao_solicitada';
      job.correctionNote = reason;
      pushJobNotice(state, job.ownerId, 'Ajuste solicitado na vaga', `"${job.title}": ${reason}`, href, 'job_correction');
      recordAdminLog(state, actor, 'Correção solicitada em vaga', job.title, reason);
      return {};
    }
    if (decision === 'reprovar') {
      if (!reason) fail(400, 'Informe o motivo da reprovação.');
      job.status = 'reprovada';
      job.rejectedReason = reason;
      job.featured = false;
      pushJobNotice(state, job.ownerId, 'Vaga não aprovada', `"${job.title}": ${reason}`, href, 'job_rejected');
      recordAdminLog(state, actor, 'Vaga reprovada', job.title, reason);
      return {};
    }
    if (decision === 'destacar' || decision === 'remover_destaque') {
      if (role !== 'admin') fail(403, 'Somente a administração seleciona vagas em destaque (§10.2).');
      const on = decision === 'destacar';
      if (on && jobStatusOf(job, now) !== 'publicada') fail(400, 'Aprove e mantenha a vaga publicada antes de destacá-la.');
      job.featured = on;
      recordAdminLog(state, actor, on ? 'Vaga destacada' : 'Destaque removido da vaga', job.title, reason);
      return {};
    }
    if (decision === 'suspender') {
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      job.suspended = { reason, at: now, by: actor.name || 'Equipe' };
      job.featured = false;
      pushJobNotice(state, job.ownerId, 'Vaga suspensa', `"${job.title}": ${reason}`, href, 'job_suspended');
      recordAdminLog(state, actor, 'Vaga suspensa', job.title, reason);
      return {};
    }
    if (decision === 'reativar') {
      delete job.suspended;
      pushJobNotice(state, job.ownerId, 'Vaga reativada', `A vaga "${job.title}" voltou a ficar ativa.`, href, 'job_reactivated');
      recordAdminLog(state, actor, 'Vaga reativada', job.title, reason);
      return {};
    }
    if (decision === 'preencher' || decision === 'encerrar') {
      job.status = decision === 'preenchida' || decision === 'preencher' ? 'preenchida' : 'encerrada';
      job.featured = false;
      job.closedAt = now;
      pushJobNotice(state, job.ownerId, `Vaga ${job.status}`, `"${job.title}" foi marcada como ${job.status} pela equipe.`, href, 'job_closed');
      recordAdminLog(state, actor, `Vaga marcada como ${job.status}`, job.title, reason);
      return {};
    }
    if (decision === 'remover') {
      if (role !== 'admin') fail(403, 'Somente administradores removem vagas permanentemente.');
      const removedIds = removeJobAssets(state, job);
      state.jobs = state.jobs.filter(x => x.id !== job.id);
      recordAdminLog(state, actor, 'Vaga removida', job.title, reason);
      return { removedIds };
    }
    fail(400, 'Decisão administrativa inválida.');
  }

  fail(400, 'Ação administrativa desconhecida.');
}
