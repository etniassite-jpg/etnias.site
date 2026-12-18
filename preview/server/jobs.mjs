// OPY Empregos (§§1–16) — Vitrine de oportunidades, Perfil Profissional & Currículo PDF,
// Cadastro de Vagas (Pessoais, Páginas do OPY e Empresas de RH autorizadas),
// Candidaturas internas/externas com LGPD, Painel do Recrutador, Controle Preenchida/Encerrada,
// Arquitetura preparada para ATS externo e integração completa com Maloca, Maracá e Chat.
import { randomUUID } from 'node:crypto';
import {
  JOB_STATUS_LABELS,
  RH_STATUS_LABELS,
  activeJobCategoriesOf,
  ensureJobsConfig,
  isJobPublic,
  isJobSuspended,
  jobStatusOf,
  pushJobNotice,
  resolveJobAdminRole
} from './jobs-admin.mjs';
import { isPagePublic } from './opy-pages-admin.mjs';

export const jobActions = [
  'job_profile_save',
  'job_rh_register',
  'job_create',
  'job_update',
  'job_submit',
  'job_status_set',
  'job_save',
  'job_apply',
  'job_apply_cancel',
  'job_application_status',
  'job_candidate_chat',
  'job_share',
  'job_visit',
  'job_report',
  'job_ats_sync'
];

export const jobUploadActions = [
  'job_profile_save',
  'job_rh_register',
  'job_create',
  'job_update',
  'job_apply'
];

export const JOB_CONTRACT_TYPES = [
  'clt',
  'temporario',
  'estagio',
  'autonomo',
  'remoto',
  'comunitario',
  'colaborativo',
  'bolsa',
  'pj'
];

export const JOB_MODALITIES = ['presencial', 'remoto', 'hibrido'];
export const JOB_EDUCATION_LEVELS = ['Qualquer escolaridade', 'Ensino Fundamental', 'Ensino Médio', 'Técnico', 'Superior em andamento', 'Superior completo', 'Pós-graduação'];
export const JOB_APPLY_MODES = ['internal', 'external', 'both'];
export const APPLICATION_STAGES = [
  'recebida',
  'em_analise',
  'em_processo',
  'entrevista',
  'aprovada',
  'nao_selecionada',
  'encerrada'
];

export const APPLICATION_STAGE_LABELS = {
  recebida: 'Recebida',
  em_analise: 'Em análise',
  em_processo: 'Em processo seletivo',
  entrevista: 'Entrevista',
  aprovada: 'Aprovada',
  nao_selecionada: 'Não selecionada',
  encerrada: 'Encerrada'
};

const DAY = 864e5;
const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_CV_BYTES = 5 * 1024 * 1024;
const keyOf = id => `id:${id}`;
const avatarOf = a => a?.avatarUrl || (a?.avatarId ? `/api/media?id=${a.avatarId}` : '');
const mediaUrl = id => id ? `/api/media?id=${id}` : '';
const plain = v => String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const todayKey = (now = Date.now()) => new Date(now).toISOString().slice(0, 10);

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const cleanBlock = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string'
    ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').trim()
    : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};
const safeUrl = (value, label = 'link') => {
  let raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/')) return raw.slice(0, 240);
  if (!/^[a-z]+:\/\//i.test(raw) && /\./.test(raw) && !/\s/.test(raw)) raw = `https://${raw}`;
  try {
    const u = new URL(raw);
    if (!['http:', 'https:'].includes(u.protocol)) fail(400, `O ${label} deve começar com http:// ou https://.`);
    return u.toString().slice(0, 240);
  } catch (e) {
    if (e.status) throw e;
    fail(400, `Informe um ${label} válido.`);
  }
};
const cleanEmail = value => {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return '';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) || v.length > 100) fail(400, 'Informe um e-mail válido.');
  return v;
};

function canEditPage(page, account) {
  if (!page || !account) return false;
  if (page.ownerId === account.id) return true;
  return ['owner', 'admin'].includes(page.roles?.[account.id]);
}

function canManageRh(rh, account) {
  if (!rh || !account) return false;
  return rh.ownerId === account.id || (Array.isArray(rh.managers) && rh.managers.includes(account.id));
}

export function canManageJob(state, job, account, env = process.env) {
  if (!job || !account) return false;
  if (job.ownerId === account.id) return true;
  if (job.pageId) {
    const pg = (state.pages || []).find(p => p.id === job.pageId);
    if (canEditPage(pg, account)) return true;
  }
  if (job.rhAgencyId) {
    const rh = (state.rhAgencies || []).find(r => r.id === job.rhAgencyId);
    if (canManageRh(rh, account)) return true;
  }
  return resolveJobAdminRole(state, account, env) === 'admin';
}

export function ensureJobs(state) {
  state.jobs ||= [];
  state.jobApplications ||= [];
  state.rhAgencies ||= [];
  state.jobNotices ||= [];
  state.jobReports ||= [];
  state.jobAtsLogs ||= [];
  ensureJobsConfig(state);
  return state.jobs;
}

export async function jobsPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar arquivos.');
  if (!body.media && !body.cvMedia && !body.logoMedia && !body.docMedia) return null;
  const raw = body.cvMedia || body.logoMedia || body.docMedia || body.media;
  if (!raw) return null;
  const upload = mediaInput(raw);
  if (!upload) return null;

  const isDocAction = body.action === 'job_apply' || (body.action === 'job_profile_save' && (body.cvMedia || body.media)) || (body.action === 'job_rh_register' && (body.docMedia || body.media));
  if (isDocAction) {
    const okDoc = upload.kind === 'file' || (body.action === 'job_rh_register' && upload.kind === 'image');
    if (!okDoc) fail(400, 'Envie um currículo ou documento em PDF, DOC, DOCX ou TXT (até 5 MB).');
    if (upload.bytes.length > MAX_CV_BYTES) fail(413, 'O documento deve ter no máximo 5 MB.');
    await saveMedia(upload.id, upload.bytes, upload.type);
    return upload;
  }

  // Logo da empresa contratante ou capa na vaga
  if (upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(upload.type)) {
    fail(400, 'O logotipo precisa ser PNG, JPG, WebP ou GIF de até 2 MB.');
  }
  if (upload.bytes.length > 2 * 1024 * 1024) fail(413, 'Escolha uma imagem de até 2 MB.');
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

export function jobsMedia(state, viewer, id) {
  if (!id || !UUID_RE.test(id)) return null;
  const jobs = Array.isArray(state.jobs) ? state.jobs : [];
  const rhAgencies = Array.isArray(state.rhAgencies) ? state.rhAgencies : [];
  const apps = Array.isArray(state.jobApplications) ? state.jobApplications : [];
  const accounts = Array.isArray(state.accounts) ? state.accounts : [];

  // Logo público de vaga publicada / visível
  const jbLogo = jobs.find(j => j.logoMediaId === id);
  if (jbLogo) {
    if (isJobPublic(jbLogo) || (viewer && canManageJob(state, jbLogo, viewer))) {
      return { kind: 'image', name: 'logo-empresa' };
    }
    return null;
  }

  // Documento institucional de empresa de RH (visível apenas para o dono da RH e admins da Maloca)
  const rhDoc = rhAgencies.find(r => r.docMediaId === id);
  if (rhDoc) {
    if (viewer && (canManageRh(rhDoc, viewer) || resolveJobAdminRole(state, viewer))) {
      return { kind: 'file', name: rhDoc.docFileName || 'documento-rh.pdf', privateNoStore: true };
    }
    return null;
  }

  // Currículo em PDF anexado ao Perfil Profissional ou a uma Candidatura (§12: acesso restrito!)
  if (!viewer) return null;
  const isStaff = !!resolveJobAdminRole(state, viewer);

  const profOwner = accounts.find(a => a.professionalProfile?.cvMediaId === id);
  if (profOwner) {
    const own = profOwner.id === viewer.id;
    const appliedToViewerJob = apps.some(ap => {
      if (ap.candidateId !== profOwner.id || !ap.consentShareCv) return false;
      const jb = jobs.find(x => x.id === ap.jobId);
      return jb && canManageJob(state, jb, viewer);
    });
    const pubProf = profOwner.professionalProfile?.visibility === 'public' && profOwner.professionalProfile?.allowCvPublic;
    if (own || isStaff || appliedToViewerJob || pubProf) {
      return { kind: 'file', name: profOwner.professionalProfile?.cvFileName || 'curriculo.pdf', privateNoStore: true };
    }
    return null;
  }

  const appDoc = apps.find(ap => ap.customCvMediaId === id);
  if (appDoc) {
    const jb = jobs.find(x => x.id === appDoc.jobId);
    const canSee = appDoc.candidateId === viewer.id || isStaff || (jb && canManageJob(state, jb, viewer) && appDoc.consentShareCv);
    if (canSee) {
      return { kind: 'file', name: appDoc.customCvFileName || 'curriculo-candidatura.pdf', privateNoStore: true };
    }
  }
  return null;
}

function recordAtsLog(state, { jobId = '', rhId = '', direction = 'outbound', eventType = 'sync', status = 'ok', detail = '' }) {
  state.jobAtsLogs ||= [];
  state.jobAtsLogs.push({
    id: randomUUID(),
    jobId,
    rhId,
    direction,
    eventType,
    status,
    detail: String(detail || '').slice(0, 220),
    at: Date.now()
  });
  if (state.jobAtsLogs.length > 500) state.jobAtsLogs = state.jobAtsLogs.slice(-500);
}

export function professionalProfileFor(state, viewer, targetAccount) {
  if (!targetAccount) return null;
  const p = targetAccount.professionalProfile;
  if (!p) return null;
  const own = viewer && viewer.id === targetAccount.id;
  const vis = p.visibility || 'public';
  if (!own && vis === 'private') return null;

  const viewerIsRecruiter = !!(viewer && (
    (state.rhAgencies || []).some(r => r.status === 'autorizada' && canManageRh(r, viewer)) ||
    (state.jobs || []).some(j => canManageJob(state, j, viewer))
  ));
  if (!own && vis === 'recruiters' && !viewerIsRecruiter) return null;

  const canSeeCv = !!(p.cvMediaId && (own || p.allowCvPublic || viewerIsRecruiter));
  return {
    accountId: targetAccount.id,
    key: keyOf(targetAccount.id),
    name: targetAccount.name,
    username: targetAccount.username || '',
    avatar: avatarOf(targetAccount),
    povo: targetAccount.povo || targetAccount.affiliation || '',
    headline: p.headline || p.role || '',
    role: p.role || '',
    area: p.area || '',
    presentation: p.presentation || '',
    city: p.city || targetAccount.city || '',
    uf: p.uf || targetAccount.uf || '',
    location: [p.city || targetAccount.city, p.uf || targetAccount.uf].filter(Boolean).join(', '),
    openToWork: p.openToWork !== false,
    visibility: vis,
    allowCvPublic: !!p.allowCvPublic,
    skills: Array.isArray(p.skills) ? p.skills : [],
    languages: Array.isArray(p.languages) ? p.languages : [],
    experience: Array.isArray(p.experience) ? p.experience : [],
    education: Array.isArray(p.education) ? p.education : [],
    certifications: Array.isArray(p.certifications) ? p.certifications : [],
    projects: Array.isArray(p.projects) ? p.projects : [],
    portfolioUrl: p.portfolioUrl || '',
    hasCv: !!p.cvMediaId,
    cvUrl: canSeeCv ? mediaUrl(p.cvMediaId) : '',
    cvFileName: canSeeCv ? (p.cvFileName || 'curriculo.pdf') : '',
    updatedAt: p.updatedAt || 0
  };
}

function projectJobSummary(state, job, me, accountsById, pagesById, rhById, appsByJob, now = Date.now()) {
  const viewerAcc = me ? accountsById.get(me.id) : null;
  const owner = accountsById.get(job.ownerId);
  const pg = job.pageId ? pagesById.get(job.pageId) : null;
  const rh = job.rhAgencyId ? rhById.get(job.rhAgencyId) : null;
  const status = jobStatusOf(job, now);
  const manage = viewerAcc ? canManageJob(state, job, viewerAcc) : false;
  const apps = appsByJob.get(job.id) || [];
  const myApp = me ? apps.find(a => a.candidateId === me.id && a.status !== 'cancelada') : null;

  const employerName = job.rhHiddenClient
    ? 'Empresa confidencial (via RH)'
    : (job.clientCompanyName || job.companyName || pg?.name || owner?.name || 'Organização');

  const logo = job.logoMediaId
    ? mediaUrl(job.logoMediaId)
    : (pg?.avatarId ? mediaUrl(pg.avatarId) : avatarOf(owner));

  const placeLabel = job.modality === 'remoto'
    ? 'Trabalho remoto'
    : [job.city, job.uf, job.country && job.country !== 'Brasil' ? job.country : ''].filter(Boolean).join(', ');

  return {
    id: job.id,
    title: job.title,
    excerpt: String(job.description || '').replace(/\s+/g, ' ').slice(0, 180),
    area: job.area || 'Outras Áreas',
    contractType: job.contractType || 'clt',
    modality: job.modality || 'presencial',
    educationLevel: job.educationLevel || 'Qualquer escolaridade',
    hideSalary: !!job.hideSalary,
    salaryMin: Number(job.salaryMin || 0),
    salaryMax: Number(job.salaryMax || 0),
    salaryLabel: job.hideSalary ? 'A combinar' : (job.salaryLabel || (job.salaryMin ? `R$ ${job.salaryMin}${job.salaryMax ? ' – ' + job.salaryMax : '+'}` : 'A combinar')),
    country: job.country || 'Brasil',
    uf: job.uf || '',
    city: job.city || '',
    address: job.address || '',
    placeLabel: placeLabel || 'Local a definir',
    vacancies: Number(job.vacancies || 1),
    applyMode: job.applyMode || 'internal',
    hasExternalUrl: !!job.externalUrl,
    deadline: job.deadline || 0,
    logo,
    employerName,
    employerHref: pg ? `/paginas/?p=${encodeURIComponent(pg.id)}` : (job.ownerId ? `/perfil/?u=${encodeURIComponent(keyOf(job.ownerId))}` : '/empregos/'),
    pageId: job.pageId || '',
    pageName: pg?.name || '',
    isRhManaged: !!rh,
    rhId: rh?.id || '',
    rhName: rh ? (rh.tradeName || rh.companyName) : '',
    rhHiddenClient: !!job.rhHiddenClient,
    status,
    statusLabel: JOB_STATUS_LABELS[status] || status,
    featured: !!job.featured,
    suspended: isJobSuspended(job, now) ? job.suspended : null,
    applicationsCount: apps.filter(a => a.status !== 'cancelada').length,
    iSaved: !!(me && (job.savedBy || []).includes(me.id)),
    iApplied: !!myApp,
    myApplicationStatus: myApp ? myApp.status : '',
    myApplicationLabel: myApp ? (APPLICATION_STAGE_LABELS[myApp.status] || myApp.status) : '',
    canManage: manage,
    createdAt: job.createdAt || now,
    href: `/empregos/?v=${encodeURIComponent(job.id)}`
  };
}

export function jobsForPage(state, pageId, viewerAcc, now = Date.now()) {
  const jobs = ensureJobs(state);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map((state.rhAgencies || []).map(r => [r.id, r]));
  const appsByJob = new Map();
  for (const a of state.jobApplications || []) {
    if (!appsByJob.has(a.jobId)) appsByJob.set(a.jobId, []);
    appsByJob.get(a.jobId).push(a);
  }
  const staff = viewerAcc ? (canEditPage(pagesById.get(pageId), viewerAcc) || !!resolveJobAdminRole(state, viewerAcc)) : false;
  return jobs
    .filter(j => j.pageId === pageId && (isJobPublic(j, now) || staff || (viewerAcc && canManageJob(state, j, viewerAcc))))
    .sort((a, b) => Number(isJobPublic(b, now)) - Number(isJobPublic(a, now)) || b.createdAt - a.createdAt)
    .map(j => projectJobSummary(state, j, viewerAcc ? { id: viewerAcc.id } : null, accountsById, pagesById, rhById, appsByJob, now));
}

export function deleteJobsOfPage(state, pageId) {
  const jobs = ensureJobs(state);
  const removedIds = [];
  state.jobs = jobs.filter(j => {
    if (j.pageId !== pageId) return true;
    if (j.logoMediaId) removedIds.push(j.logoMediaId);
    state.jobApplications = (state.jobApplications || []).filter(ap => {
      if (ap.jobId === j.id) {
        if (ap.customCvMediaId) removedIds.push(ap.customCvMediaId);
        return false;
      }
      return true;
    });
    return false;
  });
  return removedIds;
}

export function searchJobs(state, me, q, now = Date.now()) {
  const term = plain(q);
  if (!term) return [];
  ensureJobs(state);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map((state.rhAgencies || []).map(r => [r.id, r]));
  const appsByJob = new Map();
  for (const a of state.jobApplications || []) {
    if (!appsByJob.has(a.jobId)) appsByJob.set(a.jobId, []);
    appsByJob.get(a.jobId).push(a);
  }
  return state.jobs
    .filter(j => isJobPublic(j, now) && (!j.pageId || isPagePublic(pagesById.get(j.pageId), now)))
    .filter(j => {
      const rh = j.rhAgencyId ? rhById.get(j.rhAgencyId) : null;
      return plain(`${j.title} ${j.description} ${j.area} ${j.city} ${j.uf} ${j.companyName || ''} ${j.clientCompanyName || ''} ${rh?.tradeName || ''}`).includes(term);
    })
    .slice(0, 12)
    .map(j => projectJobSummary(state, j, me, accountsById, pagesById, rhById, appsByJob, now));
}

export function jobsMaracaItems(state, me) {
  return (state.jobNotices || [])
    .filter(n => n.userId === me.id)
    .map(n => ({
      id: `job:${n.id}`,
      kind: 'job',
      text: `${n.title} — ${n.body}`,
      avatar: '',
      href: n.href || '/empregos/',
      createdAt: n.createdAt || Date.now()
    }));
}

export function jobsHomeView(state, me, params = new URLSearchParams(), now = Date.now()) {
  const jobs = ensureJobs(state);
  const cfg = ensureJobsConfig(state);
  const categories = activeJobCategoriesOf(state);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map((state.rhAgencies || []).map(r => [r.id, r]));
  const viewerAcc = me ? accountsById.get(me.id) : null;

  const appsByJob = new Map();
  for (const a of state.jobApplications || []) {
    if (!appsByJob.has(a.jobId)) appsByJob.set(a.jobId, []);
    appsByJob.get(a.jobId).push(a);
  }

  const q = plain(params.get('q') || '').slice(0, 80);
  const area = String(params.get('area') || '');
  const modality = String(params.get('modality') || '');
  const contractType = String(params.get('contractType') || '');
  const cityFilter = plain(params.get('city') || '');
  const ufFilter = String(params.get('uf') || '').toUpperCase();
  const education = String(params.get('education') || '');
  const minSalary = Number(params.get('minSalary') || 0);
  const posted = String(params.get('posted') || '');
  const employerFilter = plain(params.get('employer') || '');
  const scope = String(params.get('scope') || 'all');

  const allPublic = jobs
    .filter(j => isJobPublic(j, now) && (!j.pageId || isPagePublic(pagesById.get(j.pageId), now)))
    .map(j => projectJobSummary(state, j, me, accountsById, pagesById, rhById, appsByJob, now))
    .sort((a, b) => Number(b.featured) - Number(a.featured) || b.createdAt - a.createdAt);

  let pool = allPublic;
  if (scope === 'mine' && viewerAcc) {
    pool = jobs
      .filter(j => canManageJob(state, j, viewerAcc))
      .map(j => projectJobSummary(state, j, me, accountsById, pagesById, rhById, appsByJob, now))
      .sort((a, b) => b.createdAt - a.createdAt);
  } else if (scope === 'saved' && me) {
    pool = allPublic.filter(j => j.iSaved);
  }

  const periodCut = posted === '24h' ? now - DAY : posted === '7d' ? now - 7 * DAY : posted === '30d' ? now - 30 * DAY : 0;

  const filtered = pool.filter(j => {
    if (area && j.area !== area) return false;
    if (modality && j.modality !== modality) return false;
    if (contractType && j.contractType !== contractType) return false;
    if (education && j.educationLevel !== education) return false;
    if (ufFilter && String(j.uf || '').toUpperCase() !== ufFilter) return false;
    if (cityFilter && !plain(`${j.city} ${j.placeLabel}`).includes(cityFilter)) return false;
    if (minSalary > 0 && (j.hideSalary || (j.salaryMax || j.salaryMin || 0) < minSalary)) return false;
    if (periodCut && j.createdAt < periodCut) return false;
    if (employerFilter && !plain(`${j.employerName} ${j.rhName} ${j.pageName}`).includes(employerFilter)) return false;
    if (q) {
      const raw = jobs.find(x => x.id === j.id);
      if (!plain(`${j.title} ${raw?.description || ''} ${raw?.requirements || ''} ${j.area} ${j.employerName} ${j.rhName} ${j.city} ${j.uf}`).includes(q)) return false;
    }
    return true;
  });

  const viewerProf = viewerAcc?.professionalProfile;
  const recommended = allPublic.filter(j => {
    if (!viewerProf) return false;
    if (viewerProf.area && j.area === viewerProf.area) return true;
    if (viewerProf.city && plain(j.city) === plain(viewerProf.city)) return true;
    if (Array.isArray(viewerProf.skills) && viewerProf.skills.some(sk => plain(j.title + ' ' + j.excerpt).includes(plain(sk)))) return true;
    return false;
  }).slice(0, 8);

  const employersMap = new Map();
  for (const j of allPublic) {
    const eid = j.pageId || j.employerName;
    if (!employersMap.has(eid)) {
      employersMap.set(eid, { id: eid, name: j.employerName, logo: j.logo, city: j.city, uf: j.uf, href: j.employerHref, openJobs: 0 });
    }
    employersMap.get(eid).openJobs += 1;
  }

  const rhPartners = (state.rhAgencies || [])
    .filter(r => r.status === 'autorizada')
    .map(r => ({
      id: r.id,
      name: r.tradeName || r.companyName,
      areas: r.areas || '',
      site: r.site || '',
      description: r.description || '',
      openJobs: allPublic.filter(j => j.rhId === r.id).length
    }));

  const myPages = viewerAcc ? (state.pages || [])
    .filter(p => !p.suspended && isPagePublic(p, now) && canEditPage(p, viewerAcc))
    .map(p => ({ id: p.id, name: p.name, city: p.city || '' })) : [];

  const myRhAgencies = viewerAcc ? (state.rhAgencies || [])
    .filter(r => canManageRh(r, viewerAcc))
    .map(r => ({ id: r.id, name: r.tradeName || r.companyName, status: r.status || 'pendente', statusLabel: RH_STATUS_LABELS[r.status || 'pendente'] || r.status })) : [];

  const availableProfessionals = (state.accounts || [])
    .map(a => professionalProfileFor(state, viewerAcc, a))
    .filter(p => p && p.openToWork && p.headline)
    .slice(0, 12);

  return {
    items: filtered.slice(0, 100),
    total: filtered.length,
    sections: {
      featured: allPublic.filter(j => j.featured).slice(0, 6),
      recent: allPublic.slice(0, 10),
      recommended: recommended.length ? recommended : allPublic.slice(0, 6),
      remote: allPublic.filter(j => j.modality === 'remoto' || j.contractType === 'remoto').slice(0, 8),
      internships: allPublic.filter(j => j.contractType === 'estagio' || j.contractType === 'bolsa').slice(0, 8),
      temporary: allPublic.filter(j => j.contractType === 'temporario').slice(0, 8),
      freelance: allPublic.filter(j => j.contractType === 'autonomo' || j.contractType === 'colaborativo').slice(0, 8),
      community: allPublic.filter(j => j.contractType === 'comunitario').slice(0, 8)
    },
    employers: [...employersMap.values()].slice(0, 12),
    rhPartners,
    professionals: availableProfessionals,
    categories,
    contractTypes: JOB_CONTRACT_TYPES,
    modalities: JOB_MODALITIES,
    educationLevels: JOB_EDUCATION_LEVELS,
    myPages,
    myRhAgencies,
    myProfile: viewerAcc ? professionalProfileFor(state, viewerAcc, viewerAcc) : null,
    requireApproval: !!cfg.settings.requireApproval,
    canAutoApprove: !!cfg.settings.autoApproveAdmins && resolveJobAdminRole(state, viewerAcc) === 'admin'
  };
}

export function jobDetailView(state, me, id, now = Date.now()) {
  const jobs = ensureJobs(state);
  const job = jobs.find(j => j.id === String(id || ''));
  if (!job) fail(404, 'Vaga não encontrada.');
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map((state.rhAgencies || []).map(r => [r.id, r]));
  const viewerAcc = me ? accountsById.get(me.id) : null;
  const manage = viewerAcc ? canManageJob(state, job, viewerAcc) : false;

  if (job.pageId) {
    const pg = pagesById.get(job.pageId);
    if (pg && !isPagePublic(pg, now) && !manage) fail(404, 'Vaga não encontrada.');
  }
  const status = jobStatusOf(job, now);
  if (!isJobPublic(job, now) && !manage) {
    // Candidato que já se candidatou continua podendo consultar o próprio andamento mesmo após preenchida/encerrada (§7 e §16)!
    const hasMyApp = !!(me && (state.jobApplications || []).some(a => a.jobId === job.id && a.candidateId === me.id && a.status !== 'cancelada'));
    if (!hasMyApp || ['aguardando_aprovacao', 'reprovada', 'correcao_solicitada', 'suspensa'].includes(status)) {
      fail(404, 'Vaga aguardando aprovação ou indisponível.');
    }
  }

  const appsByJob = new Map([[job.id, (state.jobApplications || []).filter(a => a.jobId === job.id)]]);
  const summary = projectJobSummary(state, job, me, accountsById, pagesById, rhById, appsByJob, now);
  const allJobApps = appsByJob.get(job.id) || [];
  const myApp = me ? allJobApps.find(a => a.candidateId === me.id && a.status !== 'cancelada') : null;
  const rh = job.rhAgencyId ? rhById.get(job.rhAgencyId) : null;

  const out = {
    ...summary,
    description: job.description || '',
    responsibilities: job.responsibilities || '',
    requirements: job.requirements || '',
    desiredQualifications: job.desiredQualifications || '',
    benefits: job.benefits || '',
    workload: job.workload || '',
    schedule: job.schedule || '',
    startDate: job.startDate || '',
    externalUrl: job.externalUrl || '',
    contactEmail: job.contactEmail || '',
    recruiterContactName: job.recruiterContactName || '',
    requestedDocs: job.requestedDocs || '',
    companyName: job.companyName || '',
    clientCompanyName: job.rhHiddenClient && !manage ? 'Empresa confidencial (via RH)' : (job.clientCompanyName || ''),
    rhDetails: rh ? {
      id: rh.id,
      name: rh.tradeName || rh.companyName,
      site: rh.site || '',
      areas: rh.areas || ''
    } : null,
    correctionNote: manage ? (job.correctionNote || '') : '',
    rejectedReason: manage ? (job.rejectedReason || '') : '',
    canApply: status === 'publicada' && !isJobSuspended(job, now) && (!job.deadline || Number(job.deadline) >= now),
    myApplication: myApp ? {
      id: myApp.id,
      status: myApp.status,
      statusLabel: APPLICATION_STAGE_LABELS[myApp.status] || myApp.status,
      coverNote: myApp.coverNote || '',
      interviewNote: myApp.interviewNote || '',
      interviewAt: myApp.interviewAt || 0,
      hasCv: !!(myApp.customCvMediaId || myApp.snapshot?.cvMediaId),
      createdAt: myApp.createdAt,
      updatedAt: myApp.updatedAt || myApp.createdAt,
      history: Array.isArray(myApp.history) ? myApp.history : []
    } : null,
    myProfile: viewerAcc ? professionalProfileFor(state, viewerAcc, viewerAcc) : null,
    categories: activeJobCategoriesOf(state)
  };

  if (manage) {
    const activeApps = allJobApps.filter(a => a.status !== 'cancelada');
    const viewsTotal = Object.values(job.views || {}).reduce((s, n) => s + Number(n || 0), 0);
    out.applications = activeApps.map(a => {
      const cand = accountsById.get(a.candidateId);
      const cvId = a.customCvMediaId || cand?.professionalProfile?.cvMediaId || '';
      const canCv = !!(cvId && a.consentShareCv);
      return {
        id: a.id,
        candidateId: a.candidateId,
        candidateKey: keyOf(a.candidateId),
        candidateName: a.snapshot?.name || cand?.name || 'Candidato',
        candidateAvatar: avatarOf(cand),
        headline: a.snapshot?.headline || cand?.professionalProfile?.headline || '',
        city: a.snapshot?.location || '',
        skills: a.snapshot?.skills || [],
        experience: a.snapshot?.experience || [],
        education: a.snapshot?.education || [],
        coverNote: a.coverNote || '',
        status: a.status,
        statusLabel: APPLICATION_STAGE_LABELS[a.status] || a.status,
        internalNotes: a.internalNotes || '',
        interviewNote: a.interviewNote || '',
        interviewAt: a.interviewAt || 0,
        consentShareCv: !!a.consentShareCv,
        cvUrl: canCv ? mediaUrl(cvId) : '',
        cvFileName: canCv ? (a.customCvFileName || cand?.professionalProfile?.cvFileName || 'curriculo.pdf') : '',
        origin: a.origin || 'etnias',
        createdAt: a.createdAt,
        updatedAt: a.updatedAt || a.createdAt
      };
    }).sort((a, b) => b.createdAt - a.createdAt);
    out.metrics = {
      viewsTotal,
      applicationsCount: activeApps.length,
      byStage: Object.fromEntries(APPLICATION_STAGES.map(st => [st, activeApps.filter(a => a.status === st).length]))
    };
    out.atsConfig = job.atsConfig || null;
    out.atsLogs = (state.jobAtsLogs || []).filter(l => l.jobId === job.id).slice(-20).reverse();
  }

  return out;
}

export function myJobsPortalView(state, me, now = Date.now()) {
  const jobs = ensureJobs(state);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const rhById = new Map((state.rhAgencies || []).map(r => [r.id, r]));
  const viewerAcc = accountsById.get(me.id);

  const appsByJob = new Map();
  for (const a of state.jobApplications || []) {
    if (!appsByJob.has(a.jobId)) appsByJob.set(a.jobId, []);
    appsByJob.get(a.jobId).push(a);
  }

  const myApplications = (state.jobApplications || [])
    .filter(a => a.candidateId === me.id && a.status !== 'cancelada')
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map(a => {
      const jb = jobs.find(j => j.id === a.jobId);
      if (!jb) return null;
      const summary = projectJobSummary(state, jb, me, accountsById, pagesById, rhById, appsByJob, now);
      return {
        id: a.id,
        jobId: jb.id,
        jobTitle: summary.title,
        employerName: summary.employerName,
        rhName: summary.rhName,
        href: summary.href,
        jobStatus: summary.statusLabel,
        status: a.status,
        statusLabel: APPLICATION_STAGE_LABELS[a.status] || a.status,
        interviewNote: a.interviewNote || '',
        interviewAt: a.interviewAt || 0,
        createdAt: a.createdAt,
        updatedAt: a.updatedAt || a.createdAt,
        canCancel: ['recebida', 'em_analise'].includes(a.status)
      };
    }).filter(Boolean);

  const savedJobs = jobs
    .filter(j => isJobPublic(j, now) && (j.savedBy || []).includes(me.id))
    .map(j => projectJobSummary(state, j, me, accountsById, pagesById, rhById, appsByJob, now));

  const managingJobs = jobs
    .filter(j => canManageJob(state, j, viewerAcc))
    .map(j => projectJobSummary(state, j, me, accountsById, pagesById, rhById, appsByJob, now))
    .sort((a, b) => b.createdAt - a.createdAt);

  const myRhAgencies = (state.rhAgencies || [])
    .filter(r => canManageRh(r, viewerAcc))
    .map(r => ({
      ...r,
      statusLabel: RH_STATUS_LABELS[r.status || 'pendente'] || r.status
    }));

  return {
    profile: viewerAcc ? professionalProfileFor(state, viewerAcc, viewerAcc) : null,
    myApplications,
    savedJobs,
    managingJobs,
    myRhAgencies,
    categories: activeJobCategoriesOf(state)
  };
}

export function jobAction(state, account, body, upload = null, env = process.env, now = Date.now()) {
  if (!account) fail(401, 'Entre para acessar o módulo Empregos.');
  const jobs = ensureJobs(state);
  const cfg = ensureJobsConfig(state);
  const cats = activeJobCategoriesOf(state);
  const validAreas = new Set(cats.map(c => c.name));
  const pages = state.pages || [];

  const findJob = () => {
    const j = jobs.find(x => x.id === String(body.jobId || body.id || ''));
    if (!j) fail(404, 'Vaga não encontrada.');
    return j;
  };
  const findPublicJob = () => {
    const j = findJob();
    const pg = j.pageId ? pages.find(p => p.id === j.pageId) : null;
    if (!isJobPublic(j, now) || (pg && !isPagePublic(pg, now))) {
      if (!canManageJob(state, j, account, env)) fail(404, 'Esta vaga não está mais disponível para novas candidaturas.');
    }
    if (isJobSuspended(j, now)) fail(404, 'Esta vaga foi suspensa.');
    return j;
  };

  switch (body.action) {
    case 'job_profile_save': {
      const removedIds = [];
      const cur = account.professionalProfile || {};
      const next = {
        headline: clean(body.headline ?? cur.headline ?? '', 100),
        role: clean(body.role ?? cur.role ?? '', 80),
        area: body.area !== undefined ? (validAreas.has(body.area) ? body.area : clean(body.area, 60)) : (cur.area || ''),
        presentation: cleanBlock(body.presentation ?? cur.presentation ?? '', 2500),
        city: clean(body.city ?? cur.city ?? account.city ?? '', 60),
        uf: clean(body.uf ?? cur.uf ?? account.uf ?? '', 4).toUpperCase(),
        openToWork: body.openToWork !== undefined ? !!body.openToWork : (cur.openToWork !== false),
        visibility: ['public', 'recruiters', 'private'].includes(body.visibility) ? body.visibility : (cur.visibility || 'public'),
        allowCvPublic: body.allowCvPublic !== undefined ? !!body.allowCvPublic : !!cur.allowCvPublic,
        portfolioUrl: body.portfolioUrl !== undefined ? safeUrl(body.portfolioUrl, 'portfólio') : (cur.portfolioUrl || ''),
        skills: body.skills !== undefined
          ? (Array.isArray(body.skills) ? body.skills : String(body.skills || '').split(',')).map(s => clean(s, 40)).filter(Boolean).slice(0, 25)
          : (cur.skills || []),
        languages: body.languages !== undefined
          ? (Array.isArray(body.languages) ? body.languages : String(body.languages || '').split(',')).map(s => clean(s, 40)).filter(Boolean).slice(0, 12)
          : (cur.languages || []),
        experience: body.experience !== undefined
          ? (Array.isArray(body.experience) ? body.experience : []).slice(0, 15).map(it => ({
            role: clean(it?.role || '', 80),
            company: clean(it?.company || '', 80),
            period: clean(it?.period || '', 60),
            summary: clean(it?.summary || '', 400)
          })).filter(it => it.role || it.company)
          : (cur.experience || []),
        education: body.education !== undefined
          ? (Array.isArray(body.education) ? body.education : []).slice(0, 10).map(it => ({
            course: clean(it?.course || '', 100),
            institution: clean(it?.institution || '', 100),
            period: clean(it?.period || '', 40)
          })).filter(it => it.course || it.institution)
          : (cur.education || []),
        certifications: body.certifications !== undefined
          ? (Array.isArray(body.certifications) ? body.certifications : String(body.certifications || '').split(',')).map(s => clean(s, 80)).filter(Boolean).slice(0, 15)
          : (cur.certifications || []),
        projects: body.projects !== undefined
          ? (Array.isArray(body.projects) ? body.projects : String(body.projects || '').split('\n')).map(s => clean(s, 140)).filter(Boolean).slice(0, 10)
          : (cur.projects || []),
        cvMediaId: cur.cvMediaId || '',
        cvFileName: cur.cvFileName || '',
        updatedAt: now
      };
      if (body.removeCv && next.cvMediaId) {
        removedIds.push(next.cvMediaId);
        next.cvMediaId = '';
        next.cvFileName = '';
      }
      if (upload) {
        if (next.cvMediaId) removedIds.push(next.cvMediaId);
        next.cvMediaId = upload.id;
        next.cvFileName = upload.name || 'curriculo.pdf';
      }
      account.professionalProfile = next;
      return { profile: professionalProfileFor(state, account, account), removedIds };
    }

    case 'job_rh_register': {
      const companyName = clean(body.companyName, 120, true, 'a razão social da empresa de RH');
      const tradeName = clean(body.tradeName || companyName, 100);
      const cnpj = clean(body.cnpj || '', 24);
      const responsibleName = clean(body.responsibleName || account.name, 80, true, 'o responsável');
      const email = cleanEmail(body.email || account.googleKey || '');
      if (!email) fail(400, 'Informe um e-mail corporativo para contato.');
      const phone = clean(body.phone || '', 32);
      const site = safeUrl(body.site, 'site institucional');
      const areas = clean(body.areas || '', 200);
      const description = cleanBlock(body.description, 1500, true, 'a descrição dos serviços de recrutamento');
      const rhId = body.rhId ? String(body.rhId) : '';
      let rh = rhId ? state.rhAgencies.find(x => x.id === rhId) : null;
      const removedIds = [];
      if (rh) {
        if (!canManageRh(rh, account) && resolveJobAdminRole(state, account, env) !== 'admin') fail(403, 'Sem permissão para editar este cadastro.');
        Object.assign(rh, { companyName, tradeName, cnpj, responsibleName, email, phone, site, areas, description, updatedAt: now });
        if (rh.status === 'reprovada') rh.status = 'pendente';
        if (upload) {
          if (rh.docMediaId) removedIds.push(rh.docMediaId);
          rh.docMediaId = upload.id;
          rh.docFileName = upload.name || 'documento.pdf';
        }
        return { rhId: rh.id, status: rh.status, removedIds };
      }
      if (state.rhAgencies.filter(x => x.ownerId === account.id).length >= 5) fail(409, 'Limite de cadastros de RH por conta atingido.');
      const isAdm = resolveJobAdminRole(state, account, env) === 'admin';
      const status = isAdm && body.autoApprove !== false ? 'autorizada' : 'pendente';
      rh = {
        id: randomUUID(),
        ownerId: account.id,
        managers: [account.id],
        companyName,
        tradeName,
        cnpj,
        responsibleName,
        email,
        phone,
        site,
        areas,
        description,
        docMediaId: upload ? upload.id : '',
        docFileName: upload ? upload.name : '',
        status,
        reason: '',
        atsEnabled: !!body.atsEnabled,
        createdAt: now,
        updatedAt: now
      };
      state.rhAgencies.push(rh);
      return { rhId: rh.id, status: rh.status, removedIds };
    }

    case 'job_create': {
      const pageId = String(body.pageId || '').trim();
      const rhAgencyId = String(body.rhAgencyId || '').trim();
      let pg = null, rh = null;

      if (pageId) {
        pg = pages.find(p => p.id === pageId);
        if (!pg || !isPagePublic(pg, now)) fail(404, 'Página do OPY não encontrada ou indisponível.');
        if (!canEditPage(pg, account)) fail(403, 'Apenas administradores da Página publicam vagas por ela.');
        const pCount = jobs.filter(j => j.pageId === pg.id && jobStatusOf(j, now) !== 'reprovada').length;
        if (pCount >= Number(cfg.settings.maxJobsPerPage || 100)) fail(409, 'Limite de vagas da Página atingido.');
      }
      if (rhAgencyId) {
        rh = state.rhAgencies.find(r => r.id === rhAgencyId);
        if (!rh || !canManageRh(rh, account)) fail(403, 'Empresa de RH não encontrada ou sem permissão.');
        if (rh.status !== 'autorizada') fail(403, 'Esta empresa de RH precisa ser autorizada pela Maloca antes de divulgar vagas (§9.2).');
        const rCount = jobs.filter(j => j.rhAgencyId === rh.id && jobStatusOf(j, now) !== 'reprovada').length;
        if (rCount >= Number(cfg.settings.maxJobsPerRh || 200)) fail(409, 'Limite de vagas da empresa de RH atingido.');
      }
      if (!pageId && !rhAgencyId) {
        const uCount = jobs.filter(j => !j.pageId && !j.rhAgencyId && j.ownerId === account.id).length;
        if (uCount >= Number(cfg.settings.maxJobsPerUser || 20)) fail(409, 'Você atingiu o limite de vagas por perfil pessoal.');
      }

      const title = clean(body.title, 100, true, 'o título da vaga');
      if (title.length < 3) fail(400, 'O título da vaga deve ter pelo menos 3 caracteres.');
      const description = cleanBlock(body.description, 4000, true, 'a descrição da oportunidade');
      const responsibilities = cleanBlock(body.responsibilities || '', 2500);
      const requirements = cleanBlock(body.requirements || '', 2500);
      const desiredQualifications = cleanBlock(body.desiredQualifications || '', 1500);
      const area = validAreas.has(body.area) ? body.area : (cats[0]?.name || 'Outras Áreas');
      const contractType = JOB_CONTRACT_TYPES.includes(body.contractType) ? body.contractType : 'clt';
      const modality = JOB_MODALITIES.includes(body.modality) ? body.modality : 'presencial';
      const educationLevel = clean(body.educationLevel || 'Qualquer escolaridade', 60);
      const country = clean(body.country || 'Brasil', 60) || 'Brasil';
      const uf = clean(body.uf || pg?.uf || '', 4).toUpperCase();
      const city = clean(body.city || pg?.city || '', 60);
      const address = clean(body.address || '', 160);
      if (modality === 'presencial' && !city) fail(400, 'Informe a cidade para vagas presenciais.');

      const companyName = clean(body.companyName || pg?.name || account.name, 100);
      const clientCompanyName = rh ? clean(body.clientCompanyName || companyName, 100, true, 'a empresa contratante') : companyName;
      const rhHiddenClient = !!(rh && body.rhHiddenClient);
      const recruiterContactName = clean(body.recruiterContactName || account.name, 80);
      const vacancies = Math.max(1, Math.min(500, Math.round(Number(body.vacancies) || 1)));
      const hideSalary = !!body.hideSalary;
      const salaryMin = !hideSalary && body.salaryMin ? Math.max(0, Math.round(Number(body.salaryMin) || 0)) : 0;
      const salaryMax = !hideSalary && body.salaryMax ? Math.max(salaryMin, Math.round(Number(body.salaryMax) || 0)) : 0;
      const salaryLabel = hideSalary ? '' : clean(body.salaryLabel || '', 80);
      const benefits = cleanBlock(body.benefits || '', 800);
      const workload = clean(body.workload || '', 80);
      const schedule = clean(body.schedule || '', 80);
      const startDate = clean(body.startDate || '', 40);
      const applyMode = JOB_APPLY_MODES.includes(body.applyMode) ? body.applyMode : 'internal';
      const externalUrl = safeUrl(body.externalUrl, 'link externo de candidatura');
      if (applyMode === 'external' && !externalUrl) fail(400, 'Informe o link externo para candidaturas externas.');
      const contactEmail = cleanEmail(body.contactEmail || '');
      const deadline = body.deadline ? Number(body.deadline) || 0 : 0;
      if (deadline && deadline < now) fail(400, 'O prazo de inscrição deve estar no futuro.');
      const requestedDocs = clean(body.requestedDocs || '', 300);

      const isAdm = resolveJobAdminRole(state, account, env) === 'admin';
      const autoApprove = !cfg.settings.requireApproval || (cfg.settings.autoApproveAdmins && isAdm && body.submitForApproval !== true);
      const status = autoApprove ? 'publicada' : 'aguardando_aprovacao';

      const job = {
        id: randomUUID(),
        title,
        description,
        responsibilities,
        requirements,
        desiredQualifications,
        area,
        contractType,
        modality,
        educationLevel,
        country,
        uf,
        city,
        address,
        companyName,
        clientCompanyName,
        rhHiddenClient,
        recruiterContactName,
        logoMediaId: upload ? upload.id : (UUID_RE.test(String(body.logoMediaId || '')) ? String(body.logoMediaId) : ''),
        ownerId: account.id,
        pageId: pg ? pg.id : '',
        rhAgencyId: rh ? rh.id : '',
        vacancies,
        hideSalary,
        salaryMin,
        salaryMax,
        salaryLabel,
        benefits,
        workload,
        schedule,
        startDate,
        applyMode,
        externalUrl,
        contactEmail,
        deadline,
        requestedDocs,
        status,
        ...(status === 'publicada' ? { approvedAt: now, approvedBy: isAdm ? account.name : 'Automática' } : {}),
        featured: false,
        savedBy: [],
        views: {},
        atsConfig: body.atsExternalId ? { provider: clean(body.atsProvider || 'external_api', 40), externalId: clean(body.atsExternalId, 80), syncEnabled: true } : null,
        createdAt: now,
        updatedAt: now
      };
      jobs.push(job);
      if (job.atsConfig) recordAtsLog(state, { jobId: job.id, rhId: job.rhAgencyId, direction: 'inbound', eventType: 'job_created', detail: `Vaga vinculada ao ATS externo ${job.atsConfig.externalId}` });
      return { jobId: job.id, status };
    }

    case 'job_update': {
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Sem permissão para editar esta vaga.');
      if (body.title !== undefined) {
        const t = clean(body.title, 100, true, 'o título da vaga');
        if (t.length < 3) fail(400, 'O título deve ter pelo menos 3 caracteres.');
        job.title = t;
      }
      if (body.description !== undefined) job.description = cleanBlock(body.description, 4000, true, 'a descrição');
      if (body.responsibilities !== undefined) job.responsibilities = cleanBlock(body.responsibilities, 2500);
      if (body.requirements !== undefined) job.requirements = cleanBlock(body.requirements, 2500);
      if (body.desiredQualifications !== undefined) job.desiredQualifications = cleanBlock(body.desiredQualifications, 1500);
      if (body.area !== undefined && validAreas.has(body.area)) job.area = body.area;
      if (body.contractType !== undefined && JOB_CONTRACT_TYPES.includes(body.contractType)) job.contractType = body.contractType;
      if (body.modality !== undefined && JOB_MODALITIES.includes(body.modality)) job.modality = body.modality;
      if (body.educationLevel !== undefined) job.educationLevel = clean(body.educationLevel, 60);
      if (body.uf !== undefined) job.uf = clean(body.uf, 4).toUpperCase();
      if (body.city !== undefined) job.city = clean(body.city, 60);
      if (body.address !== undefined) job.address = clean(body.address, 160);
      if (body.companyName !== undefined) job.companyName = clean(body.companyName, 100);
      if (body.clientCompanyName !== undefined) job.clientCompanyName = clean(body.clientCompanyName, 100);
      if (body.rhHiddenClient !== undefined) job.rhHiddenClient = !!body.rhHiddenClient;
      if (body.vacancies !== undefined) job.vacancies = Math.max(1, Math.min(500, Math.round(Number(body.vacancies) || 1)));
      if (body.hideSalary !== undefined) job.hideSalary = !!body.hideSalary;
      if (body.salaryMin !== undefined) job.salaryMin = Math.max(0, Math.round(Number(body.salaryMin) || 0));
      if (body.salaryMax !== undefined) job.salaryMax = Math.max(0, Math.round(Number(body.salaryMax) || 0));
      if (body.salaryLabel !== undefined) job.salaryLabel = clean(body.salaryLabel, 80);
      if (body.benefits !== undefined) job.benefits = cleanBlock(body.benefits, 800);
      if (body.workload !== undefined) job.workload = clean(body.workload, 80);
      if (body.schedule !== undefined) job.schedule = clean(body.schedule, 80);
      if (body.startDate !== undefined) job.startDate = clean(body.startDate, 40);
      if (body.applyMode !== undefined && JOB_APPLY_MODES.includes(body.applyMode)) job.applyMode = body.applyMode;
      if (body.externalUrl !== undefined) job.externalUrl = safeUrl(body.externalUrl, 'link externo');
      if (body.contactEmail !== undefined) job.contactEmail = cleanEmail(body.contactEmail);
      if (body.deadline !== undefined) job.deadline = Number(body.deadline) || 0;
      if (body.requestedDocs !== undefined) job.requestedDocs = clean(body.requestedDocs, 300);

      const removedIds = [];
      if (upload) {
        if (job.logoMediaId) removedIds.push(job.logoMediaId);
        job.logoMediaId = upload.id;
      }
      if (job.status === 'correcao_solicitada') {
        job.status = 'aguardando_aprovacao';
        delete job.correctionNote;
      }
      job.updatedAt = now;
      return { jobId: job.id, status: jobStatusOf(job, now), removedIds };
    }

    case 'job_submit': {
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Sem permissão para reenviar esta vaga.');
      if (!['correcao_solicitada', 'reprovada'].includes(job.status)) fail(400, 'Esta vaga não precisa de reenvio.');
      job.status = 'aguardando_aprovacao';
      delete job.correctionNote;
      delete job.rejectedReason;
      job.updatedAt = now;
      return { status: job.status };
    }

    case 'job_status_set': {
      // §16: Preenchida ou Encerrada. Vaga nunca é apagada do banco; sai apenas da vitrine pública.
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Apenas o empregador ou recrutador responsável altera o status da vaga.');
      const next = String(body.status || '');
      if (!['preenchida', 'encerrada', 'publicada'].includes(next)) fail(400, 'Status inválido. Escolha Preenchida, Encerrada ou Publicada.');
      if (next === 'publicada') {
        if (!job.approvedAt && resolveJobAdminRole(state, account, env) !== 'admin') {
          fail(403, 'Esta vaga ainda não foi aprovada pela administração (§10.1).');
        }
        job.status = 'publicada';
      } else {
        job.status = next;
        job.featured = false;
        job.closedAt = now;
        const activeApps = (state.jobApplications || []).filter(a => a.jobId === job.id && !['aprovada', 'nao_selecionada', 'encerrada', 'cancelada'].includes(a.status));
        const href = `/empregos/?v=${encodeURIComponent(job.id)}`;
        for (const a of activeApps) {
          pushJobNotice(state, a.candidateId, 'Vaga encerrada', `A oportunidade "${job.title}" foi marcada como ${next}.`, href, 'job_closed');
        }
      }
      if (job.atsConfig?.syncEnabled) {
        recordAtsLog(state, { jobId: job.id, rhId: job.rhAgencyId, direction: 'outbound', eventType: 'status_changed', detail: `Status sincronizado para ${next}` });
      }
      job.updatedAt = now;
      return { status: jobStatusOf(job, now) };
    }

    case 'job_save': {
      const job = findPublicJob();
      job.savedBy ||= [];
      const i = job.savedBy.indexOf(account.id);
      if (i >= 0) job.savedBy.splice(i, 1); else job.savedBy.push(account.id);
      return { saved: job.savedBy.includes(account.id) };
    }

    case 'job_apply': {
      const job = findPublicJob();
      if (jobStatusOf(job, now) !== 'publicada') fail(409, 'Esta vaga já foi preenchida ou encerrada.');
      if (job.deadline && Number(job.deadline) < now) fail(409, 'O prazo de inscrição desta vaga encerrou.');
      if (job.applyMode === 'external') fail(400, 'Esta oportunidade aceita candidaturas apenas pelo link externo.');
      if (body.consentShareCv !== true) fail(400, 'Confirme a autorização para compartilhar seu perfil e currículo com quem recruta (§12 LGPD).');

      const existing = state.jobApplications.find(a => a.jobId === job.id && a.candidateId === account.id && a.status !== 'cancelada');
      if (existing) fail(409, 'Você já realizou candidatura para esta vaga.');

      const prof = account.professionalProfile || {};
      const customCvMediaId = upload ? upload.id : '';
      const customCvFileName = upload ? upload.name : '';
      if (!customCvMediaId && !prof.cvMediaId && body.requireCv) fail(400, 'Anexe seu currículo em PDF ou cadastre no seu Perfil Profissional.');

      const coverNote = cleanBlock(body.coverNote || '', 1500);
      const snapshot = {
        name: account.name,
        username: account.username || '',
        headline: prof.headline || prof.role || '',
        location: [prof.city || account.city, prof.uf || account.uf].filter(Boolean).join(', '),
        skills: prof.skills || [],
        experience: prof.experience || [],
        education: prof.education || [],
        portfolioUrl: prof.portfolioUrl || '',
        cvMediaId: customCvMediaId || prof.cvMediaId || ''
      };

      const app = {
        id: randomUUID(),
        jobId: job.id,
        candidateId: account.id,
        coverNote,
        consentShareCv: true,
        consentAt: now,
        customCvMediaId,
        customCvFileName,
        snapshot,
        status: 'recebida',
        internalNotes: '',
        interviewNote: '',
        interviewAt: 0,
        origin: 'etnias',
        history: [{ at: now, status: 'recebida', label: APPLICATION_STAGE_LABELS.recebida, by: account.name }],
        createdAt: now,
        updatedAt: now
      };
      state.jobApplications.push(app);
      if (job.atsConfig?.syncEnabled) {
        recordAtsLog(state, { jobId: job.id, rhId: job.rhAgencyId, direction: 'outbound', eventType: 'application_sent', detail: `Candidatura autorizada de ${account.name} enviada ao ATS` });
      }
      const href = `/empregos/?v=${encodeURIComponent(job.id)}`;
      pushJobNotice(state, account.id, 'Candidatura enviada', `Sua candidatura para "${job.title}" foi registrada.`, href, 'job_app');
      if (job.ownerId && job.ownerId !== account.id) {
        pushJobNotice(state, job.ownerId, 'Nova candidatura recebida', `${account.name} se candidatou para "${job.title}".`, href, 'job_app');
      }
      return {
        application: {
          id: app.id,
          status: app.status,
          statusLabel: APPLICATION_STAGE_LABELS[app.status],
          createdAt: app.createdAt
        }
      };
    }

    case 'job_apply_cancel': {
      const job = findJob();
      const app = state.jobApplications.find(a => a.jobId === job.id && a.candidateId === account.id && a.status !== 'cancelada');
      if (!app) fail(404, 'Candidatura ativa não encontrada.');
      if (!['recebida', 'em_analise'].includes(app.status)) fail(409, 'Esta candidatura já avançou no processo seletivo e não pode ser cancelada por aqui.');
      app.status = 'cancelada';
      app.updatedAt = now;
      return { cancelled: true };
    }

    case 'job_application_status': {
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Somente o empregador ou recrutador altera o status da candidatura.');
      const app = state.jobApplications.find(a => a.id === String(body.applicationId || '') && a.jobId === job.id && a.status !== 'cancelada');
      if (!app) fail(404, 'Candidatura não encontrada nesta vaga.');
      const next = String(body.status || '');
      if (!APPLICATION_STAGES.includes(next)) fail(400, 'Etapa do processo seletivo inválida.');
      const changed = app.status !== next;
      app.status = next;
      if (body.internalNotes !== undefined) app.internalNotes = cleanBlock(body.internalNotes, 1500);
      if (body.interviewNote !== undefined) app.interviewNote = clean(body.interviewNote, 400);
      if (body.interviewAt !== undefined) app.interviewAt = Number(body.interviewAt) || 0;
      app.updatedAt = now;
      if (changed) {
        app.history ||= [];
        app.history.push({ at: now, status: next, label: APPLICATION_STAGE_LABELS[next] || next, by: account.name || 'Recrutador' });
        const href = `/empregos/?v=${encodeURIComponent(job.id)}`;
        const msg = next === 'entrevista'
          ? `Você recebeu um convite/avanço para entrevista em "${job.title}". ${app.interviewNote || ''}`.trim()
          : `Status em "${job.title}": ${APPLICATION_STAGE_LABELS[next] || next}.`;
        pushJobNotice(state, app.candidateId, next === 'entrevista' ? 'Convite para entrevista' : 'Atualização na candidatura', msg, href, 'job_stage');
      }
      if (job.atsConfig?.syncEnabled) {
        recordAtsLog(state, { jobId: job.id, rhId: job.rhAgencyId, direction: 'outbound', eventType: 'candidate_stage', detail: `Etapa alterada para ${next}` });
      }
      return { applicationId: app.id, status: app.status, statusLabel: APPLICATION_STAGE_LABELS[app.status] };
    }

    case 'job_candidate_chat': {
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Somente a empresa ou recrutadora desta vaga inicia contato com o candidato.');
      const app = state.jobApplications.find(a => a.id === String(body.applicationId || '') && a.jobId === job.id && a.status !== 'cancelada');
      if (!app || !app.consentShareCv) fail(404, 'Candidatura não encontrada ou sem autorização.');
      const candKey = keyOf(app.candidateId);
      if (app.candidateId !== account.id) {
        const pair = [keyOf(account.id), candKey].sort().join('|');
        state.chatConsent ||= {};
        state.chatConsent[pair] ||= { status: 'accepted', by: keyOf(account.id), at: now };
        pushJobNotice(state, app.candidateId, 'Contato de recrutador', `${account.name} enviou/abriu uma conversa sobre a vaga "${job.title}".`, `/chat/?p=${encodeURIComponent(keyOf(account.id))}`, 'job_chat');
      }
      return { chatKey: candKey };
    }

    case 'job_share': {
      const job = findPublicJob();
      const note = clean(body.text || '', 400);
      const pg = job.pageId ? pages.find(p => p.id === job.pageId) : null;
      const orgName = job.rhHiddenClient ? 'Processo via RH' : (job.clientCompanyName || job.companyName || pg?.name || account.name);
      const feedText = [
        note,
        `💼 Vaga: ${job.title} — ${orgName}`,
        `📍 ${job.modality === 'remoto' ? 'Remoto' : [job.city, job.uf].filter(Boolean).join(', ')}`,
        `Candidate-se ou veja detalhes: /empregos/?v=${job.id}`
      ].filter(Boolean).join('\n');
      state.posts ||= [];
      state.posts.unshift({
        id: randomUUID(),
        authorId: account.id,
        author: account.name,
        avatar: avatarOf(account),
        text: feedText,
        audience: 'public',
        origin: 'preview',
        jobId: job.id,
        reactions: {},
        comments: [],
        saves: [],
        shares: 0,
        createdAt: now
      });
      return { shared: true };
    }

    case 'job_visit': {
      const job = jobs.find(x => x.id === String(body.jobId || body.id || ''));
      if (!job || !isJobPublic(job, now)) return { silent: true };
      const dk = todayKey(now);
      job.views ||= {};
      job.views[dk] = Number(job.views[dk] || 0) + 1;
      const keys = Object.keys(job.views).sort();
      if (keys.length > 90) for (const k of keys.slice(0, keys.length - 90)) delete job.views[k];
      return { silent: true };
    }

    case 'job_report': {
      const job = findPublicJob();
      if (job.ownerId === account.id) fail(400, 'Você não pode denunciar a própria vaga.');
      const reason = clean(body.reason, 120, true, 'o motivo da denúncia');
      const details = cleanBlock(body.details || '', 600);
      state.jobReports ||= [];
      if (state.jobReports.some(r => r.jobId === job.id && r.reporterId === account.id && r.status === 'aberta' && now - r.createdAt < DAY)) {
        fail(409, 'Você já enviou uma denúncia recente para esta vaga.');
      }
      state.jobReports.push({
        id: randomUUID(),
        jobId: job.id,
        jobTitle: job.title,
        reporterId: account.id,
        reason,
        details,
        status: 'aberta',
        createdAt: now
      });
      if (state.jobReports.length > 500) state.jobReports = state.jobReports.slice(-500);
      return { reported: true };
    }

    case 'job_ats_sync': {
      const job = findJob();
      if (!canManageJob(state, job, account, env)) fail(403, 'Sem permissão para sincronizar esta vaga.');
      const provider = clean(body.provider || job.atsConfig?.provider || 'external_ats', 40);
      const externalId = clean(body.externalId || job.atsConfig?.externalId || `ATS-${job.id.slice(0, 6)}`, 80);
      job.atsConfig = { provider, externalId, syncEnabled: body.syncEnabled !== false, lastSyncAt: now };
      recordAtsLog(state, { jobId: job.id, rhId: job.rhAgencyId, direction: 'outbound', eventType: 'manual_sync', detail: `Sincronização manual com ${provider} (${externalId})` });
      return { atsConfig: job.atsConfig };
    }

    default:
      fail(400, 'Ação do módulo Empregos desconhecida.');
  }
}
