// Painel Administrativo Central — OPY Páginas v1.2 (Parte II §2.1–2.13):
// Gestão central de solicitações (com pré-visualização e histórico), categorias e temas dinâmicos,
// denúncias, advertências, suspensões com prazo, estatísticas gerais e configurações gerais.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, hasPerm, requirePerm, teamView } from './rbac.mjs';
import { cleanupStoreDataOfPage } from './market-admin.mjs';
import { deleteEventsOfPage } from './events.mjs';
import { deleteJobsOfPage } from './jobs.mjs';
import { deleteColetasOfPage } from './coleta.mjs';

export const opyPagesAdminActions = [
  'opy_page_start_review',
  'opy_page_approve',
  'opy_page_request_correction',
  'opy_page_reject',
  'opy_page_analyst_note',
  'opy_page_block',
  'opy_page_unblock',
  'opy_page_suspend',
  'opy_page_unsuspend',
  'opy_page_admin_edit',
  'opy_page_delete',
  'opy_cat_save',
  'opy_cat_toggle',
  'opy_theme_save',
  'opy_page_report_decide',
  'opy_pages_settings_save'
];

export const PAGE_STATUS_LABELS = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Aguardando aprovação',
  em_analise: 'Em análise',
  correcao_solicitada: 'Correção solicitada',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada'
};

const DEFAULT_CATEGORIES = [
  { id: 'org-indigena', name: 'Organização indígena', themes: ['Associação', 'Coletivo', 'Federação', 'Movimento social'] },
  { id: 'projeto-cultural', name: 'Projeto cultural', themes: ['Ponto de cultura', 'Espaço cultural', 'Oficinas', 'Acervo e memória'] },
  { id: 'artista-coletivo', name: 'Artista ou coletivo', themes: ['Música e canto', 'Artes visuais e grafismo', 'Audiovisual', 'Literatura'] },
  { id: 'comercio-loja', name: 'Loja e empreendimento', themes: ['Artesanato', 'Moda indígena', 'Alimentos da floresta', 'Serviços profissionais'] },
  { id: 'comunidade-aldeia', name: 'Comunidade ou aldeia', themes: ['Aldeia', 'Território', 'Turismo comunitário', 'Iniciativa comunitária'] },
  { id: 'educacao', name: 'Educação', themes: ['Escola indígena', 'Saberes e cursos', 'Pesquisa', 'Línguas indígenas'] },
  { id: 'saude', name: 'Saúde', themes: ['Medicina tradicional', 'Bem viver', 'Atendimento comunitário'] },
  { id: 'comunicacao', name: 'Comunicação', themes: ['Portal de notícias', 'Rádio e podcast', 'Mídia indígena', 'Eventos e divulgação'] },
  { id: 'outro', name: 'Outro', themes: ['Iniciativa geral', 'Serviço público', 'Parceiro aliado'] }
];

const DEFAULT_SETTINGS = {
  requireApproval: true,
  autoApproveAdmins: true,
  maxPagesPerUser: 5,
  allowCommentsDefault: true,
  allowVisitorPostsDefault: false,
  allowShopDefault: true,
  approvalGuidelines: 'Toda nova Página precisa ser analisada e aprovada pela administração antes da publicação e da habilitação como loja no Mercado.',
  reportRules: 'Toda advertência, bloqueio ou suspensão exige registro de justificativa e fica salva no histórico administrativo.'
};

const DAY = 864e5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

export function ensureOpyPagesConfig(state) {
  state.opyPagesConfig ||= {};
  if (!Array.isArray(state.opyPagesConfig.categories) || !state.opyPagesConfig.categories.length) {
    const now = Date.now();
    state.opyPagesConfig.categories = DEFAULT_CATEGORIES.map((c, idx) => ({
      id: c.id,
      name: c.name,
      active: true,
      order: idx + 1,
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t, active: true })),
      createdAt: now,
      updatedAt: now
    }));
  }
  state.opyPagesConfig.settings = { ...DEFAULT_SETTINGS, ...(state.opyPagesConfig.settings || {}) };
  // Migração v3 (§2): reativa aprovação obrigatória de novas páginas pela administração, preservando páginas já aprovadas.
  if (!state.opyPagesConfig.requireApprovalMigratedV3) {
    state.opyPagesConfig.settings.requireApproval = true;
    state.opyPagesConfig.requireApprovalMigratedV3 = true;
  }
  return state.opyPagesConfig;
}

export function activeCategoriesOf(state) {
  const cfg = ensureOpyPagesConfig(state);
  return cfg.categories
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({
      id: c.id,
      name: c.name,
      themes: (c.themes || []).filter(t => t.active !== false).map(t => ({ id: t.id, name: t.name }))
    }));
}

export function pageStatusOf(page) {
  if (!page) return 'aprovada';
  return page.status || 'aprovada';
}

export function isPagePublic(page, now = Date.now()) {
  if (!page) return false;
  if (pageStatusOf(page) !== 'aprovada') return false;
  if (page.blocked) return false;
  if (page.suspended && (!page.suspended.until || page.suspended.until > now)) return false;
  return true;
}

export function pushPageNotice(state, userId, title, body, href = '/paginas/', kind = 'page') {
  if (!userId) return;
  state.pageNotices ||= [];
  state.pageNotices.push({ id: randomUUID(), userId, title, body, href, kind, createdAt: Date.now() });
  if (state.pageNotices.length > 500) state.pageNotices = state.pageNotices.slice(-500);
}

function recordPageHistory(page, actor, action, fromStatus, toStatus, note = '') {
  page.history ||= [];
  page.history.push({
    id: randomUUID(),
    at: Date.now(),
    byKey: actor ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    fromStatus,
    toStatus,
    note
  });
}

function appendAudit(state, actor, action, target, reason = '', extra = {}) {
  state.adminLog ||= [];
  state.adminLog.push({
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name,
    action,
    target,
    reason,
    scope: 'opy_pages',
    ...extra
  });
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

const accountById = (state, id) => (state.accounts || []).find(a => a.id === id);
const avatarUrl = id => id ? `/api/media?id=${id}` : '';

function ownerInfoFromAccount(a) {
  if (!a) return { key: '', name: 'Conta removida', username: '', avatar: '', createdAt: 0, email: '', phone: '' };
  return {
    key: `id:${a.id}`,
    name: a.name,
    username: a.username || '',
    avatar: a.avatarUrl || avatarUrl(a.avatarId),
    createdAt: a.createdAt || 0,
    email: a.googleKey || a.email || '',
    phone: a.phone || ''
  };
}

function viewsSum(page, days, now = Date.now()) {
  const map = page.views || {};
  let total = 0;
  for (let i = 0; i < days; i++) {
    const k = new Date(now - i * DAY).toISOString().slice(0, 10);
    total += Number(map[k] || 0);
  }
  return total;
}

function fullPageAdminCard(p, now, idx) {
  const status = pageStatusOf(p);
  const postsStats = idx.postsByPage.get(p.id) || { count: 0, interactions: 0 };
  const products = idx.productsByPage.get(p.id) || 0;
  const openReports = idx.openReportsByPage.get(p.id) || 0;
  const suspendedActive = !!(p.suspended && (!p.suspended.until || p.suspended.until > now));
  return {
    id: p.id,
    name: p.name,
    tagline: p.tagline || '',
    about: p.about || '',
    project: p.project || '',
    activityType: p.activityType || '',
    purpose: p.purpose || '',
    extraInfo: p.extraInfo || '',
    category: p.category || '',
    theme: p.theme || '',
    email: p.email || '',
    phone: p.phone || '',
    whatsapp: p.whatsapp || '',
    website: p.website || '',
    socials: p.socials || {},
    city: p.city || '',
    location: p.location || '',
    avatar: avatarUrl(p.avatarId),
    cover: avatarUrl(p.coverId),
    status,
    statusLabel: PAGE_STATUS_LABELS[status] || status,
    correctionNote: p.correctionNote || '',
    rejectedReason: p.rejectedReason || '',
    analystNote: p.analystNote || '',
    createdAt: p.createdAt || 0,
    submittedAt: p.submittedAt || p.createdAt || 0,
    approvedAt: p.approvedAt || 0,
    approvedBy: p.approvedBy || '',
    owner: ownerInfoFromAccount(idx.accountsById.get(p.ownerId)),
    followers: (p.followers || []).length,
    postsCount: postsStats.count,
    interactions: postsStats.interactions,
    eventsCount: (p.events || []).length,
    productsCount: products,
    viewsDay: viewsSum(p, 1, now),
    viewsWeek: viewsSum(p, 7, now),
    viewsMonth: viewsSum(p, 30, now),
    warnings: p.warnings || [],
    openReports,
    blocked: p.blocked || null,
    suspended: suspendedActive ? p.suspended : null,
    suspensionHistory: p.suspensionHistory || [],
    shopEnabled: !!p.shopEnabled,
    allowComments: p.allowComments !== false,
    allowVisitorPosts: !!p.allowVisitorPosts,
    history: (p.history || []).slice().reverse()
  };
}

export function opyPagesAdminView(state, viewer, env = process.env, now = Date.now(), sharedTeam = null) {
  const entry = activeTeamEntry(state, viewer, env);
  if (!entry) fail(403, 'Acesso restrito à equipe administrativa.');
  const cfg = ensureOpyPagesConfig(state);
  const rawPages = state.pages || [];
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map(rawPages.map(p => [p.id, p]));
  const postsByPage = new Map();
  for (const post of state.posts || []) {
    if (!post.pageId) continue;
    let st = postsByPage.get(post.pageId);
    if (!st) { st = { count: 0, interactions: 0 }; postsByPage.set(post.pageId, st); }
    st.count += 1;
    let rCnt = 0;
    if (post.reactions) for (const v of Object.values(post.reactions)) if (v) rCnt++;
    st.interactions += rCnt + (post.comments || []).length + (post.shares || 0);
  }
  const productsByPage = new Map();
  for (const m of state.market || []) {
    if (m.pageId) productsByPage.set(m.pageId, (productsByPage.get(m.pageId) || 0) + 1);
  }
  const reportsRaw = state.pageReports || [];
  const openReportsByPage = new Map();
  for (const r of reportsRaw) {
    if (!['arquivada', 'suspensa'].includes(r.status)) {
      openReportsByPage.set(r.pageId, (openReportsByPage.get(r.pageId) || 0) + 1);
    }
  }
  const idx = { accountsById, postsByPage, productsByPage, openReportsByPage };
  const pages = rawPages.map(p => fullPageAdminCard(p, now, idx));

  const reports = reportsRaw.slice().sort((a, b) => b.createdAt - a.createdAt).map(r => {
    const pg = pagesById.get(r.pageId);
    const rep = accountsById.get(r.reporterId);
    return {
      id: r.id,
      pageId: r.pageId,
      pageName: pg?.name || r.pageName || 'Página removida',
      pageCategory: pg?.category || '',
      reporterName: rep?.name || 'Usuário',
      reporterKey: rep ? `id:${rep.id}` : '',
      reason: r.reason,
      details: r.details || '',
      createdAt: r.createdAt,
      status: r.status || 'aberta',
      resolutionNote: r.resolutionNote || '',
      resolvedBy: r.resolvedBy || '',
      resolvedAt: r.resolvedAt || 0,
      history: (r.history || []).slice().reverse()
    };
  });

  const pendingStatuses = new Set(['aguardando_aprovacao', 'em_analise', 'correcao_solicitada']);
  const requests = pages
    .filter(p => pendingStatuses.has(p.status) || p.status === 'rejeitada')
    .sort((a, b) => Number(a.status === 'rejeitada') - Number(b.status === 'rejeitada') || b.submittedAt - a.submittedAt);

  const suspensions = pages
    .filter(p => p.suspended || p.blocked || (p.suspensionHistory && p.suspensionHistory.length))
    .sort((a, b) => Number(!!b.suspended || !!b.blocked) - Number(!!a.suspended || !!a.blocked) || (b.suspended?.at || 0) - (a.suspended?.at || 0));

  const overview = {
    total: pages.length,
    pending: pages.filter(p => p.status === 'aguardando_aprovacao' || p.status === 'em_analise').length,
    correctionRequested: pages.filter(p => p.status === 'correcao_solicitada').length,
    approvedActive: pages.filter(p => p.status === 'aprovada' && !p.suspended && !p.blocked).length,
    rejected: pages.filter(p => p.status === 'rejeitada').length,
    suspended: pages.filter(p => !!p.suspended || !!p.blocked).length,
    pendingReports: reports.filter(r => ['aberta', 'info_solicitada', 'encaminhada'].includes(r.status)).length,
    newLast7d: pages.filter(p => p.createdAt >= now - 7 * DAY).length,
    newLast30d: pages.filter(p => p.createdAt >= now - 30 * DAY).length
  };

  // Estatísticas gerais (§2.9)
  const catCounts = new Map();
  for (const p of pages) catCounts.set(p.category || 'Sem categoria', (catCounts.get(p.category || 'Sem categoria') || 0) + 1);
  const topCategories = [...catCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  const topAccessed = pages.slice().sort((a, b) => b.viewsMonth - a.viewsMonth || b.followers - a.followers).slice(0, 10)
    .map(p => ({ id: p.id, name: p.name, category: p.category, viewsMonth: p.viewsMonth, followers: p.followers, postsCount: p.postsCount, interactions: p.interactions }));
  const startDay0 = new Date(now - 13 * DAY); startDay0.setHours(0, 0, 0, 0);
  const baseMs = startDay0.getTime();
  const evolution14d = Array.from({ length: 14 }, (_, i) => ({ day: baseMs + i * DAY, count: 0 }));
  for (const p of pages) {
    const bi = Math.floor((p.createdAt - baseMs) / DAY);
    if (bi >= 0 && bi < 14) evolution14d[bi].count += 1;
  }
  const totalPosts = pages.reduce((n, p) => n + p.postsCount, 0);
  const totalInteractions = pages.reduce((n, p) => n + p.interactions, 0);
  const activeCount = pages.filter(p => p.status === 'aprovada' && !p.suspended && !p.blocked && (p.postsCount > 0 || p.viewsMonth > 0 || p.eventsCount > 0)).length;

  const audit = (state.adminLog || [])
    .filter(l => l.scope === 'opy_pages' || l.scope === 'team' || /Página|Integrante|Permissões|Categoria|Tema/i.test(l.action || ''))
    .slice(-200)
    .reverse();

  return {
    overview,
    recentActivity: audit.slice(0, 12),
    requests,
    pages: pages.sort((a, b) => b.createdAt - a.createdAt),
    categories: cfg.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    reports,
    suspensions,
    stats: {
      total: pages.length,
      newLast7d: overview.newLast7d,
      newLast30d: overview.newLast30d,
      totalPosts,
      totalInteractions,
      activeCount,
      inactiveCount: Math.max(0, pages.length - activeCount),
      topCategories,
      topAccessed,
      evolution14d
    },
    team: sharedTeam || teamView(state, viewer, env),
    audit,
    settings: cfg.settings
  };
}

export function opyPagesAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const entry = activeTeamEntry(state, actor, env);
  if (!entry) fail(403, 'Acesso administrativo necessário.');
  const cfg = ensureOpyPagesConfig(state);
  const pages = (state.pages ||= []);
  const findPage = () => {
    const p = pages.find(x => x.id === String(body.pageId || ''));
    if (!p) fail(404, 'Página não encontrada.');
    return p;
  };

  switch (body.action) {
    case 'opy_page_start_review': {
      requirePerm(state, actor, 'pages_view', env, 'Sem permissão para analisar solicitações.');
      const p = findPage();
      const prev = pageStatusOf(p);
      if (prev === 'aguardando_aprovacao') {
        p.status = 'em_analise';
        recordPageHistory(p, actor, 'Início da análise', prev, 'em_analise');
        appendAudit(state, actor, 'Análise de página iniciada', p.name, '', { pageId: p.id, before: prev, after: 'em_analise' });
      }
      return {};
    }

    case 'opy_page_analyst_note': {
      requirePerm(state, actor, 'pages_view', env, 'Sem permissão para emitir parecer.');
      const p = findPage();
      const note = clean(body.note, 500, true, 'o parecer da análise');
      const prev = pageStatusOf(p);
      p.analystNote = `${actor.name}: ${note}`;
      if (prev === 'aguardando_aprovacao') p.status = 'em_analise';
      recordPageHistory(p, actor, 'Parecer emitido pela análise', prev, p.status, note);
      appendAudit(state, actor, 'Parecer de análise registrado', p.name, note, { pageId: p.id, before: prev, after: p.status });
      return {};
    }

    case 'opy_page_approve': {
      requirePerm(state, actor, 'pages_approve', env, 'Você não tem permissão para aprovar páginas.');
      const p = findPage();
      const prev = pageStatusOf(p);
      if (prev === 'aprovada') fail(409, 'Esta página já está aprovada.');
      const note = clean(body.reason, 300, false, 'observação');
      p.status = 'aprovada';
      p.approvedAt = now;
      p.approvedBy = actor.name;
      delete p.correctionNote;
      delete p.rejectedReason;
      recordPageHistory(p, actor, 'Página aprovada e ativada', prev, 'aprovada', note);
      appendAudit(state, actor, 'Página aprovada', p.name, note || 'Solicitação aprovada', { pageId: p.id, before: prev, after: 'aprovada' });
      pushPageNotice(state, p.ownerId, 'Sua página foi aprovada!', `A página "${p.name}" já está ativa no Etnias. Acesse para publicar e configurar.`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_approved');
      return {};
    }

    case 'opy_page_request_correction': {
      requirePerm(state, actor, 'pages_request_correction', env, 'Você não tem permissão para solicitar correções.');
      const p = findPage();
      const prev = pageStatusOf(p);
      const message = clean(body.message || body.reason, 500, true, 'a mensagem explicativa da correção');
      p.status = 'correcao_solicitada';
      p.correctionNote = message;
      recordPageHistory(p, actor, 'Correção solicitada', prev, 'correcao_solicitada', message);
      appendAudit(state, actor, 'Correção solicitada em página', p.name, message, { pageId: p.id, before: prev, after: 'correcao_solicitada' });
      pushPageNotice(state, p.ownerId, 'Ajuste solicitado na sua página', `A equipe pediu uma correção em "${p.name}": ${message}`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_correction');
      return {};
    }

    case 'opy_page_reject': {
      requirePerm(state, actor, 'pages_reject', env, 'Você não tem permissão para rejeitar solicitações.');
      const p = findPage();
      const prev = pageStatusOf(p);
      const reason = clean(body.reason, 500, true, 'a justificativa da rejeição');
      p.status = 'rejeitada';
      p.rejectedReason = reason;
      recordPageHistory(p, actor, 'Solicitação rejeitada', prev, 'rejeitada', reason);
      appendAudit(state, actor, 'Solicitação de página rejeitada', p.name, reason, { pageId: p.id, before: prev, after: 'rejeitada' });
      pushPageNotice(state, p.ownerId, 'Solicitação de página não aprovada', `A solicitação de "${p.name}" não foi aprovada. Motivo: ${reason}`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_rejected');
      return {};
    }

    case 'opy_page_block': {
      requirePerm(state, actor, 'pages_block', env, 'Você não tem permissão para bloquear páginas.');
      const p = findPage();
      const reason = clean(body.reason, 300, true, 'o motivo do bloqueio');
      p.blocked = { reason, at: now, by: actor.name, byKey: `id:${actor.id}` };
      p.suspensionHistory ||= [];
      p.suspensionHistory.push({ type: 'bloqueio', at: now, by: actor.name, reason });
      recordPageHistory(p, actor, 'Página bloqueada administrativamente', pageStatusOf(p), pageStatusOf(p), reason);
      appendAudit(state, actor, 'Página bloqueada', p.name, reason, { pageId: p.id, before: 'ativa', after: 'bloqueada' });
      pushPageNotice(state, p.ownerId, 'Sua página foi bloqueada', `A página "${p.name}" foi bloqueada pela administração. Motivo: ${reason}`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_blocked');
      return {};
    }

    case 'opy_page_unblock': {
      requirePerm(state, actor, 'pages_unblock', env, 'Você não tem permissão para desbloquear páginas.');
      const p = findPage();
      if (!p.blocked) fail(409, 'Esta página não está bloqueada.');
      const reason = clean(body.reason, 300, false, 'motivo');
      delete p.blocked;
      p.suspensionHistory ||= [];
      p.suspensionHistory.push({ type: 'desbloqueio', at: now, by: actor.name, reason: reason || 'Página desbloqueada' });
      recordPageHistory(p, actor, 'Página desbloqueada', pageStatusOf(p), pageStatusOf(p), reason);
      appendAudit(state, actor, 'Página desbloqueada', p.name, reason || 'Desbloqueio administrativo', { pageId: p.id, before: 'bloqueada', after: 'ativa' });
      pushPageNotice(state, p.ownerId, 'Sua página foi desbloqueada', `A página "${p.name}" voltou a ficar disponível no Etnias.`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_unblocked');
      return {};
    }

    case 'opy_page_suspend': {
      requirePerm(state, actor, 'pages_suspend', env, 'Você não tem permissão para suspender páginas.');
      const p = findPage();
      const reason = clean(body.reason, 300, true, 'o motivo da suspensão');
      const days = Number(body.days || 0);
      if (!Number.isInteger(days) || days < 0 || days > 365) fail(400, 'Informe um prazo entre 0 (sem prazo) e 365 dias.');
      p.suspended = { reason, at: now, until: days ? now + days * DAY : 0, days, by: `id:${actor.id}`, byName: actor.name };
      p.suspensionHistory ||= [];
      p.suspensionHistory.push({ type: 'suspensao', at: now, until: p.suspended.until, days, by: actor.name, reason });
      recordPageHistory(p, actor, days ? `Página suspensa por ${days} dia(s)` : 'Página suspensa sem prazo', pageStatusOf(p), pageStatusOf(p), reason);
      appendAudit(state, actor, days ? `Página suspensa (${days}d)` : 'Página suspensa', p.name, reason, { pageId: p.id, before: 'ativa', after: 'suspensa' });
      pushPageNotice(state, p.ownerId, 'Sua página foi suspensa', `A página "${p.name}" foi suspensa${days ? ` por ${days} dia(s)` : ''}. Motivo: ${reason}`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_suspended');
      return {};
    }

    case 'opy_page_unsuspend': {
      requirePerm(state, actor, 'pages_unsuspend', env, 'Você não tem permissão para encerrar suspensões de páginas.');
      const p = findPage();
      if (!p.suspended) fail(409, 'Esta página não está suspensa.');
      const reason = clean(body.reason, 300, false, 'justificativa');
      delete p.suspended;
      p.suspensionHistory ||= [];
      p.suspensionHistory.push({ type: 'restabelecimento', at: now, by: actor.name, reason: reason || 'Suspensão encerrada' });
      recordPageHistory(p, actor, 'Suspensão encerrada / Página restabelecida', pageStatusOf(p), pageStatusOf(p), reason);
      appendAudit(state, actor, 'Suspensão de página encerrada', p.name, reason || 'Página restabelecida', { pageId: p.id, before: 'suspensa', after: 'ativa' });
      pushPageNotice(state, p.ownerId, 'Sua página foi restabelecida', `A suspensão de "${p.name}" foi encerrada pela equipe.`, `/paginas/?p=${encodeURIComponent(p.id)}`, 'page_unsuspended');
      return {};
    }

    case 'opy_page_admin_edit': {
      requirePerm(state, actor, 'pages_edit_admin', env, 'Você não tem permissão para editar dados administrativos da página.');
      const p = findPage();
      const prevCat = p.category;
      if (body.category !== undefined) p.category = clean(body.category, 60, true, 'categoria');
      if (body.theme !== undefined) p.theme = clean(body.theme, 60, false, 'tema');
      const reason = clean(body.reason, 300, false, 'observação');
      recordPageHistory(p, actor, 'Dados administrativos atualizados', pageStatusOf(p), pageStatusOf(p), reason || `Categoria: ${p.category}`);
      appendAudit(state, actor, 'Página editada pela administração', p.name, reason || `${prevCat} → ${p.category}`, { pageId: p.id });
      return {};
    }

    case 'opy_page_delete': {
      requirePerm(state, actor, 'pages_block', env, 'Você não tem permissão para excluir páginas.');
      const p = findPage();
      const reason = clean(body.reason, 500, true, 'a justificativa da exclusão');
      const prev = pageStatusOf(p);
      const removedIds = [];
      if (p.shopEnabled || p.store) {
        const cleaned = cleanupStoreDataOfPage(state, p, actor, { reason: `Página excluída pela administração: ${reason}`, now, env });
        removedIds.push(...cleaned.removedIds);
      }
      if (p.avatarId) removedIds.push(p.avatarId);
      if (p.coverId) removedIds.push(p.coverId);
      if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.pageId !== p.id);
      removedIds.push(...deleteEventsOfPage(state, p.id));
      removedIds.push(...deleteJobsOfPage(state, p.id));
      deleteColetasOfPage(state, p.id);
      for (const r of state.pageReports || []) {
        if (r.pageId === p.id && !r.pageName) r.pageName = p.name;
      }
      state.pages = pages.filter(x => x !== p);
      appendAudit(state, actor, 'Página excluída pela administração', p.name, reason, { pageId: p.id, before: prev, after: 'excluida' });
      pushPageNotice(state, p.ownerId, 'Sua página foi excluída pela administração', `A página "${p.name}" foi excluída pela equipe administrativa. Motivo: ${reason}`, '/paginas/', 'page_deleted');
      return { deleted: true, pageId: p.id, removedIds };
    }

    case 'opy_cat_save': {
      const editing = body.id ? cfg.categories.find(c => c.id === String(body.id)) : null;
      requirePerm(state, actor, editing ? 'categories_edit' : 'categories_create', env, 'Sem permissão para gerenciar categorias.');
      const name = clean(body.name, 60, true, 'o nome da categoria');
      const dup = cfg.categories.find(c => c.name.toLowerCase() === name.toLowerCase() && (!editing || c.id !== editing.id));
      if (dup) fail(409, 'Já existe uma categoria com esse nome.');
      if (editing) {
        const oldName = editing.name;
        editing.name = name;
        if (body.order !== undefined) editing.order = Math.max(1, Number(body.order) || editing.order || 1);
        editing.updatedAt = now;
        // Reflete a renomeação nas páginas já cadastradas (§2.5)
        if (oldName !== name) {
          for (const p of pages) if (p.category === oldName) p.category = name;
        }
        appendAudit(state, actor, 'Categoria editada', name, oldName !== name ? `${oldName} → ${name}` : 'Atualizada');
      } else {
        const id = randomUUID().slice(0, 12);
        const rawThemes = Array.isArray(body.themes) ? body.themes : String(body.themes || '').split(',');
        const themes = rawThemes.map(t => clean(t, 60)).filter(Boolean).map(t => ({ id: randomUUID().slice(0, 10), name: t, active: true }));
        cfg.categories.push({ id, name, active: true, order: cfg.categories.length + 1, themes, createdAt: now, updatedAt: now });
        appendAudit(state, actor, 'Categoria criada', name, themes.length ? `${themes.length} tema(s)` : '');
      }
      return {};
    }

    case 'opy_cat_toggle': {
      requirePerm(state, actor, 'categories_toggle', env, 'Você não tem permissão para ativar ou desativar categorias.');
      const cat = cfg.categories.find(c => c.id === String(body.id || ''));
      if (!cat) fail(404, 'Categoria não encontrada.');
      cat.active = !cat.active;
      cat.updatedAt = now;
      appendAudit(state, actor, cat.active ? 'Categoria ativada' : 'Categoria desativada', cat.name, '');
      return {};
    }

    case 'opy_theme_save': {
      requirePerm(state, actor, 'themes_manage', env, 'Você não tem permissão para gerenciar temas.');
      const cat = cfg.categories.find(c => c.id === String(body.categoryId || ''));
      if (!cat) fail(404, 'Categoria não encontrada.');
      cat.themes ||= [];
      const existing = body.themeId ? cat.themes.find(t => t.id === String(body.themeId)) : null;
      if (body.toggle && existing) {
        existing.active = !existing.active;
        cat.updatedAt = now;
        appendAudit(state, actor, existing.active ? 'Tema ativado' : 'Tema desativado', `${cat.name} / ${existing.name}`, '');
        return {};
      }
      const name = clean(body.name, 60, true, 'o nome do tema');
      if (existing) {
        const oldName = existing.name;
        existing.name = name;
        if (oldName !== name) for (const p of pages) if (p.category === cat.name && p.theme === oldName) p.theme = name;
        appendAudit(state, actor, 'Tema editado', `${cat.name} / ${name}`, `${oldName} → ${name}`);
      } else {
        if (cat.themes.some(t => t.name.toLowerCase() === name.toLowerCase())) fail(409, 'Esse tema já existe nessa categoria.');
        cat.themes.push({ id: randomUUID().slice(0, 10), name, active: true });
        appendAudit(state, actor, 'Tema criado', `${cat.name} / ${name}`, '');
      }
      cat.updatedAt = now;
      return {};
    }

    case 'opy_page_report_decide': {
      const decision = String(body.decision || '');
      const allowed = ['arquivar', 'solicitar_info', 'orientar', 'advertir', 'suspender', 'encaminhar'];
      if (!allowed.includes(decision)) fail(400, 'Escolha uma ação válida para a denúncia.');
      if (decision === 'advertir') requirePerm(state, actor, 'pages_warn', env, 'Sem permissão para aplicar advertências.');
      else if (decision === 'suspender') requirePerm(state, actor, 'pages_suspend', env, 'Sem permissão para suspender páginas.');
      else if (decision === 'encaminhar') requirePerm(state, actor, 'reports_escalate', env, 'Sem permissão para encaminhar ocorrências.');
      else requirePerm(state, actor, 'reports_analyze', env, 'Sem permissão para analisar denúncias.');

      const report = (state.pageReports || []).find(r => r.id === String(body.reportId || ''));
      if (!report) fail(404, 'Denúncia não encontrada.');
      const note = clean(body.reason || body.note, 500, true, 'o registro da decisão');
      const pg = pages.find(p => p.id === report.pageId);
      const statusMap = {
        arquivar: 'arquivada',
        solicitar_info: 'info_solicitada',
        orientar: 'orientacao',
        advertir: 'advertencia',
        suspender: 'suspensa',
        encaminhar: 'encaminhada'
      };
      const prevStatus = report.status || 'aberta';
      report.status = statusMap[decision];
      report.resolutionNote = note;
      report.resolvedBy = actor.name;
      report.resolvedAt = now;
      report.history ||= [];
      report.history.push({ at: now, by: actor.name, decision, note });

      if (pg) {
        if (decision === 'advertir') {
          pg.warnings ||= [];
          pg.warnings.push({ id: randomUUID(), at: now, by: actor.name, reason: note, reportId: report.id });
          recordPageHistory(pg, actor, 'Advertência aplicada', pageStatusOf(pg), pageStatusOf(pg), note);
          pushPageNotice(state, pg.ownerId, 'Advertência na sua página', `A página "${pg.name}" recebeu uma advertência da equipe: ${note}`, `/paginas/?p=${encodeURIComponent(pg.id)}`, 'page_warning');
        } else if (decision === 'orientar') {
          pushPageNotice(state, pg.ownerId, 'Orientação da equipe Etnias', `Sobre a página "${pg.name}": ${note}`, `/paginas/?p=${encodeURIComponent(pg.id)}`, 'page_guidance');
        } else if (decision === 'suspender') {
          const days = Math.max(0, Math.min(365, Number(body.days || 7)));
          pg.suspended = { reason: note, at: now, until: days ? now + days * DAY : 0, days, by: `id:${actor.id}`, byName: actor.name };
          pg.suspensionHistory ||= [];
          pg.suspensionHistory.push({ type: 'suspensao', at: now, until: pg.suspended.until, days, by: actor.name, reason: note, reportId: report.id });
          recordPageHistory(pg, actor, `Página suspensa após denúncia${days ? ` (${days}d)` : ''}`, pageStatusOf(pg), pageStatusOf(pg), note);
          pushPageNotice(state, pg.ownerId, 'Sua página foi suspensa', `A página "${pg.name}" foi suspensa após análise de denúncia. Motivo: ${note}`, `/paginas/?p=${encodeURIComponent(pg.id)}`, 'page_suspended');
        }
      }

      appendAudit(state, actor, `Denúncia de página: ${decision}`, pg?.name || report.pageName || 'Página', note, {
        reportId: report.id, pageId: report.pageId, before: prevStatus, after: report.status
      });
      return {};
    }

    case 'opy_pages_settings_save': {
      if (entry.level !== 'superadmin' && entry.level !== 'admin') {
        fail(403, 'Somente administração ou superadministração pode alterar as configurações gerais do OPY Páginas.');
      }
      const s = cfg.settings;
      if (typeof body.requireApproval === 'boolean') s.requireApproval = body.requireApproval;
      if (typeof body.autoApproveAdmins === 'boolean') s.autoApproveAdmins = body.autoApproveAdmins;
      if (body.maxPagesPerUser !== undefined) {
        const max = Number(body.maxPagesPerUser);
        if (!Number.isInteger(max) || max < 1 || max > 50) fail(400, 'O limite de páginas por usuário deve ficar entre 1 e 50.');
        s.maxPagesPerUser = max;
      }
      if (typeof body.allowCommentsDefault === 'boolean') s.allowCommentsDefault = body.allowCommentsDefault;
      if (typeof body.allowVisitorPostsDefault === 'boolean') s.allowVisitorPostsDefault = body.allowVisitorPostsDefault;
      if (typeof body.allowShopDefault === 'boolean') s.allowShopDefault = body.allowShopDefault;
      if (body.approvalGuidelines !== undefined) s.approvalGuidelines = clean(body.approvalGuidelines, 600, false, 'critérios de aprovação');
      if (body.reportRules !== undefined) s.reportRules = clean(body.reportRules, 600, false, 'regras de denúncia e suspensão');
      appendAudit(state, actor, 'Configurações gerais do OPY Páginas atualizadas', 'OPY Páginas', s.requireApproval ? 'Aprovação central ativa' : 'Aprovação automática');
      return {};
    }
  }
  fail(400, 'Ação do OPY Páginas desconhecida.');
}
