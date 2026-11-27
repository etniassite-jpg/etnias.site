import { randomUUID } from 'node:crypto';
import { activeTeamEntry, effectiveLevel, isEnvAdmin } from './rbac.mjs';

export const eventsAdminActions = [
  'admin_event_decision',
  'admin_event_report_resolve',
  'admin_events_config',
  'admin_events_category_save'
];

export const EVENT_STATUS_LABELS = {
  rascunho: 'Rascunho',
  aguardando_aprovacao: 'Aguardando aprovação',
  correcao_solicitada: 'Correção solicitada',
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  cancelado: 'Cancelado',
  encerrado: 'Encerrado'
};

export const DEFAULT_EVENT_CATEGORIES = [
  { id: 'cultural', name: 'Cultural', themes: ['Festival', 'Dança e canto', 'Grafismo', 'Artesanato', 'Tradição'] },
  { id: 'educacional', name: 'Educacional', themes: ['Oficina', 'Minicurso', 'Formação', 'Línguas indígenas'] },
  { id: 'politico', name: 'Político e Mobilização', themes: ['Assembleia', 'Marcha', 'Audiência pública', 'Território'] },
  { id: 'comunitario', name: 'Comunitário', themes: ['Mutirão', 'Encontro', 'Roda de conversa', 'Aldeia'] },
  { id: 'esportivo', name: 'Esportivo', themes: ['Jogos tradicionais', 'Torneio', 'Caminhada'] },
  { id: 'academico', name: 'Acadêmico', themes: ['Seminário', 'Colóquio', 'Palestra', 'Pesquisa'] },
  { id: 'ambiental', name: 'Ambiental', themes: ['Clima e floresta', 'Agroecologia', 'Vigilância territorial'] },
  { id: 'artistico', name: 'Artístico', themes: ['Exposição', 'Cinema e mostra', 'Música', 'Teatro'] },
  { id: 'tecnologico', name: 'Tecnológico', themes: ['Mídia digital', 'Comunicação', 'Inclusão digital'] },
  { id: 'cientifico', name: 'Científico', themes: ['Saberes e ciência', 'Simpósio', 'Inovação'] },
  { id: 'outro', name: 'Outro', themes: ['Encontro geral', 'Parceria', 'Homenagem'] }
];

const DEFAULT_SETTINGS = {
  requireApproval: true,
  autoApproveAdmins: true,
  maxEventsPerUser: 20,
  maxEventsPerPage: 100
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
const slugify = v => String(v || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'cat';

export function resolveEventAdminRole(state, user, env = process.env) {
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

export function ensureEventsConfig(state) {
  state.eventsConfig ||= {};
  if (!Array.isArray(state.eventsConfig.categories) || !state.eventsConfig.categories.length) {
    const now = Date.now();
    state.eventsConfig.categories = DEFAULT_EVENT_CATEGORIES.map((c, idx) => ({
      id: c.id,
      name: c.name,
      active: true,
      order: idx + 1,
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t, active: true })),
      createdAt: now,
      updatedAt: now
    }));
  }
  state.eventsConfig.settings = { ...DEFAULT_SETTINGS, ...(state.eventsConfig.settings || {}) };
  return state.eventsConfig;
}

export function activeEventCategoriesOf(state) {
  const cfg = ensureEventsConfig(state);
  return cfg.categories
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({
      id: c.id,
      name: c.name,
      themes: (c.themes || []).filter(t => t.active !== false).map(t => ({ id: t.id, name: t.name }))
    }));
}

export function eventStatusOf(ev, now = Date.now()) {
  if (!ev) return 'aprovado';
  if (ev.status === 'cancelado') return 'cancelado';
  const base = ev.status || 'aprovado';
  if (base === 'aprovado' && Number(ev.endsAt || ev.startsAt || 0) < now) return 'encerrado';
  return base;
}

export function isEventSuspended(ev, now = Date.now()) {
  return !!(ev?.suspended && (!ev.suspended.until || ev.suspended.until > now));
}

export function isEventPublic(ev, now = Date.now()) {
  if (!ev || isEventSuspended(ev, now)) return false;
  const st = eventStatusOf(ev, now);
  return st === 'aprovado' || st === 'encerrado';
}

export function isEventLive(ev, now = Date.now()) {
  if (!isEventPublic(ev, now)) return false;
  const s = Number(ev.startsAt || 0);
  const e = Number(ev.endsAt || s + 2 * 3600e3);
  return s <= now && e >= now;
}

export function pushEventNotice(state, userId, title, body, href = '/eventos/', kind = 'event') {
  if (!userId) return;
  state.eventNotices ||= [];
  state.eventNotices.push({
    id: randomUUID(),
    userId,
    title: clean(title, 120),
    body: clean(body, 260),
    href: String(href || '/eventos/'),
    kind,
    createdAt: Date.now()
  });
  if (state.eventNotices.length > 2000) state.eventNotices = state.eventNotices.slice(-2000);
}

function recordAdminLog(state, actor, action, target, reason = '') {
  state.eventsAdminLog ||= [];
  state.eventsAdminLog.push({
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name || 'Equipe',
    action,
    target: clean(target, 140),
    reason: clean(reason, 300)
  });
  if (state.eventsAdminLog.length > 500) state.eventsAdminLog = state.eventsAdminLog.slice(-500);
}

function removeEventAssets(state, ev) {
  const removedIds = [];
  if (ev.coverId) removedIds.push(ev.coverId);
  for (const m of ev.memories || []) {
    if (m.mediaId) removedIds.push(m.mediaId);
  }
  if (Array.isArray(state.chatGroups)) {
    state.chatGroups = state.chatGroups.filter(g => g.eventId !== ev.id);
  }
  return removedIds;
}

export function eventsAdminView(state, viewer, env = process.env, now = Date.now()) {
  const cfg = ensureEventsConfig(state);
  const events = Array.isArray(state.events) ? state.events : [];
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const pagesById = new Map((state.pages || []).map(p => [p.id, p]));
  const reports = Array.isArray(state.eventReports) ? state.eventReports : [];

  const summarize = ev => {
    const owner = accountsById.get(ev.ownerId);
    const pg = ev.pageId ? pagesById.get(ev.pageId) : null;
    const status = eventStatusOf(ev, now);
    const suspended = isEventSuspended(ev, now) ? ev.suspended : null;
    const regs = (ev.registrations || []).filter(r => r.status !== 'cancelled');
    const checkedIn = regs.filter(r => r.checkedInAt).length;
    const viewsTotal = Object.values(ev.views || {}).reduce((s, n) => s + Number(n || 0), 0);
    return {
      id: ev.id,
      title: ev.title,
      category: ev.category || 'Outro',
      theme: ev.theme || '',
      modality: ev.modality || 'presencial',
      startsAt: ev.startsAt,
      endsAt: ev.endsAt || ev.startsAt + 2 * 3600e3,
      city: ev.city || '',
      uf: ev.uf || '',
      place: ev.address || ev.place || '',
      organizerType: ev.pageId ? 'page' : 'user',
      organizerName: pg ? pg.name : (owner?.name || 'Participante'),
      pageId: ev.pageId || '',
      ownerId: ev.ownerId,
      ownerKey: ev.ownerId ? `id:${ev.ownerId}` : '',
      ownerName: owner?.name || 'Participante',
      status,
      statusLabel: EVENT_STATUS_LABELS[status] || status,
      featured: !!ev.featured,
      live: isEventLive(ev, now),
      suspended,
      correctionNote: ev.correctionNote || '',
      rejectedReason: ev.rejectedReason || '',
      cancelReason: ev.cancelReason || '',
      isPaid: !!ev.isPaid,
      priceLabel: ev.priceLabel || '',
      goingCount: (ev.going || []).length,
      registrationsCount: regs.length,
      checkinsCount: checkedIn,
      viewsTotal,
      sharesCount: ev.sharesCount || 0,
      createdAt: ev.createdAt || now,
      href: `/eventos/?e=${encodeURIComponent(ev.id)}`
    };
  };

  const list = events.map(summarize).sort((a, b) => b.createdAt - a.createdAt);
  const pendingApproval = list.filter(e => e.status === 'aguardando_aprovacao').length;
  const approved = list.filter(e => e.status === 'aprovado' && !e.suspended).length;
  const correction = list.filter(e => e.status === 'correcao_solicitada').length;
  const cancelled = list.filter(e => e.status === 'cancelado').length;
  const ended = list.filter(e => e.status === 'encerrado').length;
  const featuredCount = list.filter(e => e.featured && (e.status === 'aprovado' || e.status === 'encerrado') && !e.suspended).length;
  const liveCount = list.filter(e => e.live).length;
  const openReports = reports.filter(r => r.status === 'aberta').length;
  const registrationsTotal = list.reduce((s, e) => s + e.registrationsCount, 0);
  const checkinsTotal = list.reduce((s, e) => s + e.checkinsCount, 0);

  return {
    overview: {
      total: list.length,
      pendingApproval,
      approved,
      correction,
      cancelled,
      ended,
      featured: featuredCount,
      live: liveCount,
      openReports,
      registrationsTotal,
      checkinsTotal
    },
    pendingQueue: list.filter(e => ['aguardando_aprovacao', 'correcao_solicitada'].includes(e.status)),
    events: list,
    reports: reports.slice().reverse().map(r => {
      const ev = events.find(x => x.id === r.eventId);
      const rep = accountsById.get(r.reporterId);
      return {
        ...r,
        eventTitle: ev?.title || r.eventTitle || 'Evento removido',
        reporterName: rep?.name || 'Participante',
        reporterKey: rep ? `id:${rep.id}` : ''
      };
    }),
    categories: cfg.categories,
    settings: cfg.settings,
    log: (state.eventsAdminLog || []).slice(-120).reverse(),
    canConfigure: resolveEventAdminRole(state, viewer, env) === 'admin'
  };
}

export function eventsAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const role = resolveEventAdminRole(state, actor, env);
  if (!role) fail(403, 'Esta ação é restrita à administração ou moderação.');
  const cfg = ensureEventsConfig(state);
  state.events ||= [];

  if (body.action === 'admin_events_config') {
    if (role !== 'admin') fail(403, 'Apenas administradores alteram as configurações gerais de Eventos.');
    if (typeof body.requireApproval === 'boolean') cfg.settings.requireApproval = body.requireApproval;
    if (typeof body.autoApproveAdmins === 'boolean') cfg.settings.autoApproveAdmins = body.autoApproveAdmins;
    if (body.maxEventsPerUser !== undefined) {
      const n = Math.round(Number(body.maxEventsPerUser));
      if (!Number.isFinite(n) || n < 1 || n > 200) fail(400, 'Escolha entre 1 e 200 eventos por pessoa.');
      cfg.settings.maxEventsPerUser = n;
    }
    if (body.maxEventsPerPage !== undefined) {
      const n = Math.round(Number(body.maxEventsPerPage));
      if (!Number.isFinite(n) || n < 1 || n > 500) fail(400, 'Escolha entre 1 e 500 eventos por Página.');
      cfg.settings.maxEventsPerPage = n;
    }
    recordAdminLog(state, actor, 'Configurações de Eventos atualizadas', 'Eventos', '');
    return {};
  }

  if (body.action === 'admin_events_category_save') {
    if (role !== 'admin') fail(403, 'Apenas administradores gerenciam categorias de Eventos.');
    const name = clean(body.name, 60, true, 'o nome da categoria');
    const themes = String(body.themes || '')
      .split(',')
      .map(s => clean(s, 48))
      .filter(Boolean)
      .slice(0, 20);
    const id = body.id ? String(body.id) : slugify(name);
    let cat = cfg.categories.find(c => c.id === id);
    if (cat) {
      cat.name = name;
      if (typeof body.active === 'boolean') cat.active = body.active;
      if (themes.length) {
        cat.themes = themes.map((t, i) => ({ id: `${cat.id}-t${i + 1}`, name: t, active: true }));
      }
      cat.updatedAt = now;
    } else {
      if (cfg.categories.some(c => c.name.toLowerCase() === name.toLowerCase())) fail(409, 'Já existe uma categoria com esse nome.');
      cat = {
        id: cfg.categories.some(c => c.id === id) ? `${id}-${randomUUID().slice(0, 4)}` : id,
        name,
        active: body.active !== false,
        order: cfg.categories.length + 1,
        themes: (themes.length ? themes : ['Geral']).map((t, i) => ({ id: `${id}-t${i + 1}`, name: t, active: true })),
        createdAt: now,
        updatedAt: now
      };
      cfg.categories.push(cat);
    }
    recordAdminLog(state, actor, 'Categoria de Evento salva', name, '');
    return { categoryId: cat.id };
  }

  if (body.action === 'admin_event_report_resolve') {
    state.eventReports ||= [];
    const rep = state.eventReports.find(r => r.id === String(body.reportId || ''));
    if (!rep) fail(404, 'Denúncia não encontrada.');
    const decision = String(body.decision || '');
    if (!['arquivar', 'advertir', 'suspender'].includes(decision)) fail(400, 'Escolha como encerrar a denúncia.');
    const reason = clean(body.reason, 400, decision !== 'arquivar', 'o parecer da equipe');
    rep.status = decision === 'arquivar' ? 'arquivada' : decision === 'advertir' ? 'advertida' : 'suspensa';
    rep.resolvedAt = now;
    rep.resolvedBy = actor.name || 'Equipe';
    rep.resolutionNote = reason;
    const ev = state.events.find(e => e.id === rep.eventId);
    if (ev && decision === 'suspender') {
      ev.suspended = { reason, at: now, by: actor.name || 'Equipe' };
      pushEventNotice(state, ev.ownerId, 'Evento suspenso', `O evento "${ev.title}" foi suspenso: ${reason}`, `/eventos/?e=${encodeURIComponent(ev.id)}`, 'event_mod');
    } else if (ev && decision === 'advertir') {
      pushEventNotice(state, ev.ownerId, 'Aviso da moderação', `Sobre "${ev.title}": ${reason}`, `/eventos/?e=${encodeURIComponent(ev.id)}`, 'event_mod');
    }
    recordAdminLog(state, actor, `Denúncia de evento (${decision})`, ev?.title || rep.eventTitle || rep.eventId, reason);
    return {};
  }

  if (body.action === 'admin_event_decision') {
    const ev = state.events.find(e => e.id === String(body.eventId || ''));
    if (!ev) fail(404, 'Evento não encontrado.');
    const decision = String(body.decision || '');
    const reason = clean(body.reason || body.message || '', 400);
    const href = `/eventos/?e=${encodeURIComponent(ev.id)}`;

    if (decision === 'aprovar') {
      ev.status = 'aprovado';
      ev.approvedAt = now;
      ev.approvedBy = actor.name || 'Administração';
      delete ev.correctionNote;
      delete ev.rejectedReason;
      pushEventNotice(state, ev.ownerId, 'Evento aprovado', `Seu evento "${ev.title}" foi aprovado e já está visível no Etnias.`, href, 'event_approved');
      recordAdminLog(state, actor, 'Evento aprovado', ev.title, reason);
      return {};
    }
    if (decision === 'correcao') {
      if (!reason) fail(400, 'Informe o que precisa ser ajustado.');
      ev.status = 'correcao_solicitada';
      ev.correctionNote = reason;
      pushEventNotice(state, ev.ownerId, 'Ajuste solicitado no evento', `"${ev.title}": ${reason}`, href, 'event_correction');
      recordAdminLog(state, actor, 'Correção solicitada em evento', ev.title, reason);
      return {};
    }
    if (decision === 'reprovar') {
      if (!reason) fail(400, 'Informe o motivo da reprovação.');
      ev.status = 'reprovado';
      ev.rejectedReason = reason;
      ev.featured = false;
      pushEventNotice(state, ev.ownerId, 'Evento não aprovado', `"${ev.title}": ${reason}`, href, 'event_rejected');
      recordAdminLog(state, actor, 'Evento reprovado', ev.title, reason);
      return {};
    }
    if (decision === 'destacar' || decision === 'remover_destaque') {
      if (role !== 'admin') fail(403, 'Somente a administração seleciona eventos em destaque (§9.3).');
      const on = decision === 'destacar';
      if (on && !['aprovado', 'encerrado'].includes(eventStatusOf(ev, now))) fail(400, 'Aprove o evento antes de colocá-lo em destaque.');
      ev.featured = on;
      recordAdminLog(state, actor, on ? 'Evento destacado' : 'Destaque removido do evento', ev.title, reason);
      return {};
    }
    if (decision === 'suspender') {
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      ev.suspended = { reason, at: now, by: actor.name || 'Equipe' };
      ev.featured = false;
      pushEventNotice(state, ev.ownerId, 'Evento suspenso', `"${ev.title}": ${reason}`, href, 'event_suspended');
      recordAdminLog(state, actor, 'Evento suspenso', ev.title, reason);
      return {};
    }
    if (decision === 'reativar') {
      delete ev.suspended;
      pushEventNotice(state, ev.ownerId, 'Evento reativado', `O evento "${ev.title}" voltou a ficar disponível.`, href, 'event_reactivated');
      recordAdminLog(state, actor, 'Evento reativado', ev.title, reason);
      return {};
    }
    if (decision === 'cancelar') {
      if (!reason) fail(400, 'Informe o motivo do cancelamento.');
      ev.status = 'cancelado';
      ev.cancelReason = reason;
      ev.cancelledAt = now;
      ev.featured = false;
      pushEventNotice(state, ev.ownerId, 'Evento cancelado pela administração', `"${ev.title}": ${reason}`, href, 'event_cancelled');
      recordAdminLog(state, actor, 'Evento cancelado (admin)', ev.title, reason);
      return {};
    }
    if (decision === 'remover') {
      if (role !== 'admin') fail(403, 'Somente administradores removem eventos permanentemente.');
      const removedIds = removeEventAssets(state, ev);
      state.events = state.events.filter(x => x.id !== ev.id);
      recordAdminLog(state, actor, 'Evento removido', ev.title, reason);
      return { removedIds };
    }
    fail(400, 'Decisão administrativa inválida.');
  }

  fail(400, 'Ação administrativa desconhecida.');
}
