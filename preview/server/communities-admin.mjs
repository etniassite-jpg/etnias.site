// Painel Administrativo Central — Comunidades v1.2 (Parte III §§16–22):
// Aprovação de novas comunidades, listagem geral, gestão dinâmica de categorias/temas,
// denúncias e moderação central (incluindo casos graves encaminhados), estatísticas globais e auditoria.
import { randomUUID } from 'node:crypto';
import { activeTeamEntry, hasPerm, requirePerm } from './rbac.mjs';

export const opyCommunitiesAdminActions = [
  'opy_comm_start_review',
  'opy_comm_approve',
  'opy_comm_request_correction',
  'opy_comm_reject',
  'opy_comm_suspend',
  'opy_comm_reactivate',
  'opy_comm_cat_save',
  'opy_comm_cat_toggle',
  'opy_comm_theme_save',
  'opy_comm_report_decide'
];

export const COMMUNITY_STATUS_LABELS = {
  aguardando_aprovacao: 'Aguardando aprovação',
  em_analise: 'Em análise',
  correcao_solicitada: 'Correção solicitada',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
  ativa: 'Ativa',
  suspensa: 'Suspensa'
};

export const DEFAULT_COMMUNITY_CATS_TREE = [
  { id: 'projeto-rede', name: 'Projeto & Rede', themes: ['Avaliação e feedback', 'Articulação de rede', 'Tecnologia comunitária'] },
  { id: 'saberes-educacao', name: 'Saberes & Educação', themes: ['Educação indígena', 'Letramento digital', 'Pesquisa e formação'] },
  { id: 'territorio-guardioes', name: 'Território & Guardiões', themes: ['Proteção territorial', 'Meio ambiente', 'Monitoramento'] },
  { id: 'cultura-audiovisual', name: 'Cultura & Audiovisual', themes: ['Fotografia', 'Cinema indígena', 'Memória e acervo'] },
  { id: 'economia-articulacao', name: 'Economia & Articulação', themes: ['Economia solidária', 'Cooperativas', 'Projetos sociais'] },
  { id: 'saude-bem-viver', name: 'Saúde & Bem-viver', themes: ['Medicina tradicional', 'Apoio comunitário', 'Alimentação'] },
  { id: 'musica-artes', name: 'Música & Artes', themes: ['Cantos tradicionais', 'Grafismo', 'Artes visuais'] },
  { id: 'linguas-traducao', name: 'Línguas & Tradução', themes: ['Preservação linguística', 'Tradução colaborativa', 'Dicionários'] },
  { id: 'mulheres-juventude', name: 'Mulheres & Juventude', themes: ['Lideranças femininas', 'Juventude indígena', 'Redes de apoio'] },
  { id: 'esporte-lazer', name: 'Esporte & Lazer', themes: ['Jogos tradicionais', 'Encontros', 'Torneios'] },
  { id: 'noticias-eventos', name: 'Notícias & Eventos', themes: ['Assembleias', 'Mobilizações', 'Comunicados'] },
  { id: 'artesanato-empreendedorismo', name: 'Artesanato & Empreendedorismo', themes: ['Artesanato indígena', 'Design', 'Turismo comunitário'] }
];

const DAY = 864e5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

export function ensureCommunitiesConfig(state) {
  state.communitiesConfig ||= {};
  if (!Array.isArray(state.communitiesConfig.categories) || !state.communitiesConfig.categories.length) {
    const now = Date.now();
    state.communitiesConfig.categories = DEFAULT_COMMUNITY_CATS_TREE.map((c, idx) => ({
      id: c.id,
      name: c.name,
      active: true,
      order: idx + 1,
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t, active: true })),
      createdAt: now,
      updatedAt: now
    }));
  }
  state.communitiesConfig.settings = {
    requireApproval: true,
    ...(state.communitiesConfig.settings || {})
  };
  return state.communitiesConfig;
}

export function activeCommunityCategoriesOf(state) {
  const rawCats = state?.communitiesConfig?.categories;
  if (!Array.isArray(rawCats) || !rawCats.length) {
    return DEFAULT_COMMUNITY_CATS_TREE.map(c => ({
      id: c.id,
      name: c.name,
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t }))
    }));
  }
  return rawCats
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({
      id: c.id,
      name: c.name,
      themes: (c.themes || []).filter(t => t.active !== false).map(t => ({ id: t.id, name: t.name }))
    }));
}

export function communityStatusOf(c) {
  if (!c) return 'ativa';
  if (c.suspended) return 'suspensa';
  return c.status || 'ativa';
}

export function isCommunityPubliclyVisible(c) {
  if (!c || c.suspended) return false;
  const st = c.status || 'ativa';
  return ['ativa', 'aprovada'].includes(st);
}

export function pushCommunityNotice(state, userId, title, body, href = '/grupos/', kind = 'community') {
  if (!userId) return;
  const uid = String(userId).replace(/^id:/, '');
  state.communityNotices ||= [];
  state.communityNotices.push({ id: randomUUID(), userId: uid, title, body, href, kind, createdAt: Date.now() });
  if (state.communityNotices.length > 600) state.communityNotices = state.communityNotices.slice(-600);
}

export function recordCommunityAdminHistory(c, actor, action, fromStatus, toStatus, note = '') {
  c.adminHistory ||= [];
  c.adminHistory.push({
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

export function recordCommunityAudit(state, actor, action, targetId, targetName, decision, reason = '', extra = {}) {
  state.communityAudit ||= [];
  const at = Date.now();
  state.communityAudit.push({
    id: randomUUID(),
    at,
    by: `id:${actor.id}`,
    byName: actor.name,
    action,
    targetId,
    targetName,
    decision,
    reason,
    ...extra
  });
  if (state.communityAudit.length > 2000) state.communityAudit = state.communityAudit.slice(-2000);
  state.adminLog ||= [];
  state.adminLog.push({ id: randomUUID(), at, by: `id:${actor.id}`, byName: actor.name, action: `Comunidades: ${action}`, target: targetName, reason, scope: 'opy_communities' });
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

const accountByKey = (state, key) => {
  const id = String(key || '').replace(/^id:/, '');
  return (state.accounts || []).find(a => a.id === id);
};
const avatarUrl = id => id ? `/api/media?id=${id}` : '';

function ownerInfo(state, c) {
  const ownerKey = c.createdBy || c.admins?.[0] || '';
  const a = accountByKey(state, ownerKey);
  if (!a) return { key: ownerKey, id: '', name: 'Equipe Etnias', username: '', avatar: '' };
  return { key: `id:${a.id}`, id: a.id, name: a.name, username: a.username || '', avatar: a.avatarUrl || avatarUrl(a.avatarId) };
}

function mapAdminCommunity(state, c) {
  const postsCount = (state.posts || []).filter(p => p.communityId === c.id).length;
  const openReports = (state.communityReports || []).filter(r => r.communityId === c.id && !['arquivada', 'suspensa'].includes(r.status)).length;
  const totalViews = Object.values(c.views || {}).reduce((s, n) => s + Number(n || 0), 0);
  const status = communityStatusOf(c);
  return {
    id: c.id,
    slug: c.slug || c.id,
    name: c.name,
    bio: c.bio || '',
    description: c.description || '',
    rules: c.rules || '',
    category: c.category || '',
    theme: c.theme || '',
    visibility: c.visibility || 'public',
    postingMode: c.postingMode || 'open',
    avatar: avatarUrl(c.avatarId),
    cover: avatarUrl(c.coverId),
    coverTone: c.coverTone || 'terracotta',
    status,
    statusLabel: COMMUNITY_STATUS_LABELS[status] || status,
    correctionNote: c.correctionNote || '',
    rejectedReason: c.rejectedReason || '',
    suspended: c.suspended || null,
    createdAt: c.createdAt || 0,
    submittedAt: c.submittedAt || c.createdAt || 0,
    approvedAt: c.approvedAt || 0,
    approvedBy: c.approvedBy || '',
    owner: ownerInfo(state, c),
    membersCount: (c.members || []).length,
    postsCount,
    totalViews,
    openReports,
    warningsCount: (c.warnings || []).length,
    adminHistory: (c.adminHistory || []).slice().reverse()
  };
}

export function opyCommunitiesAdminAction(state, actor, body, env = process.env, now = Date.now()) {
  const teamEntry = activeTeamEntry(state, actor, env);
  if (!teamEntry) fail(403, 'Esta área exige acesso administrativo.');
  const cfg = ensureCommunitiesConfig(state);
  state.communities ||= [];
  const list = state.communities;
  const reason = clean(body.reason, 600);

  const findComm = () => {
    const c = list.find(x => x.id === String(body.communityId || ''));
    if (!c) fail(404, 'Comunidade não encontrada.');
    return c;
  };

  switch (body.action) {
    case 'opy_comm_start_review': {
      if (!hasPerm(state, actor, 'communities_approve', env) && !hasPerm(state, actor, 'communities_request_correction', env) && !hasPerm(state, actor, 'communities_reject', env)) {
        fail(403, 'Seu nível não permite iniciar análise de comunidades.');
      }
      const c = findComm();
      const prev = communityStatusOf(c);
      if (['ativa', 'aprovada', 'rejeitada', 'suspensa'].includes(prev)) fail(409, 'Esta comunidade já possui decisão final.');
      c.status = 'em_analise';
      recordCommunityAdminHistory(c, actor, 'Análise iniciada', prev, 'em_analise', reason);
      recordCommunityAudit(state, actor, 'Análise de comunidade iniciada', c.id, c.name, 'em_analise', reason);
      return {};
    }

    case 'opy_comm_approve': {
      requirePerm(state, actor, 'communities_approve', env);
      const c = findComm();
      const prev = communityStatusOf(c);
      if (['ativa', 'aprovada'].includes(prev)) fail(409, 'Esta comunidade já está aprovada e ativa.');
      c.status = 'ativa';
      c.approvedAt = now;
      c.approvedBy = actor.name;
      c.correctionNote = '';
      c.rejectedReason = '';
      delete c.suspended;
      recordCommunityAdminHistory(c, actor, 'Comunidade aprovada e ativada', prev, 'ativa', reason);
      recordCommunityAudit(state, actor, 'Comunidade aprovada', c.id, c.name, 'ativa', reason);
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey) {
        pushCommunityNotice(state, ownerKey, 'Comunidade aprovada!', `A comunidade "${c.name}" foi aprovada e já está ativa no Etnias.site.`, `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
      return {};
    }

    case 'opy_comm_request_correction': {
      requirePerm(state, actor, 'communities_request_correction', env);
      if (!reason) fail(400, 'Explique as correções necessárias.');
      const c = findComm();
      const prev = communityStatusOf(c);
      c.status = 'correcao_solicitada';
      c.correctionNote = reason;
      recordCommunityAdminHistory(c, actor, 'Correção solicitada', prev, 'correcao_solicitada', reason);
      recordCommunityAudit(state, actor, 'Correção solicitada em comunidade', c.id, c.name, 'correcao_solicitada', reason);
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey) pushCommunityNotice(state, ownerKey, `Correção solicitada em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
      return {};
    }

    case 'opy_comm_reject': {
      requirePerm(state, actor, 'communities_reject', env);
      if (!reason) fail(400, 'Informe o motivo da recusa.');
      const c = findComm();
      const prev = communityStatusOf(c);
      c.status = 'rejeitada';
      c.rejectedReason = reason;
      recordCommunityAdminHistory(c, actor, 'Solicitação recusada', prev, 'rejeitada', reason);
      recordCommunityAudit(state, actor, 'Comunidade rejeitada', c.id, c.name, 'rejeitada', reason);
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey) pushCommunityNotice(state, ownerKey, `Solicitação recusada: "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
      return {};
    }

    case 'opy_comm_suspend': {
      requirePerm(state, actor, 'communities_suspend', env);
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      const c = findComm();
      if (c.suspended) fail(409, 'Esta comunidade já está suspensa.');
      const prev = communityStatusOf(c);
      c.prevStatus = prev !== 'suspensa' ? prev : 'ativa';
      c.status = 'suspensa';
      c.suspended = { reason, at: now, by: `id:${actor.id}`, byName: actor.name };
      recordCommunityAdminHistory(c, actor, 'Comunidade suspensa', prev, 'suspensa', reason);
      recordCommunityAudit(state, actor, 'Comunidade suspensa', c.id, c.name, 'suspensa', reason);
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey) pushCommunityNotice(state, ownerKey, `Comunidade suspensa: "${c.name}"`, reason, '/grupos/');
      return {};
    }

    case 'opy_comm_reactivate': {
      requirePerm(state, actor, 'communities_suspend', env);
      const c = findComm();
      if (!c.suspended && c.status !== 'suspensa') fail(409, 'Esta comunidade não está suspensa.');
      const next = c.prevStatus && c.prevStatus !== 'suspensa' ? c.prevStatus : 'ativa';
      c.status = next;
      delete c.suspended;
      delete c.prevStatus;
      recordCommunityAdminHistory(c, actor, 'Comunidade reativada', 'suspensa', next, reason);
      recordCommunityAudit(state, actor, 'Comunidade reativada', c.id, c.name, next, reason);
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey) pushCommunityNotice(state, ownerKey, `Comunidade reativada: "${c.name}"`, 'Sua comunidade voltou a ficar ativa.', `/grupos/?c=${encodeURIComponent(c.id)}`);
      return {};
    }

    case 'opy_comm_cat_save': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const name = clean(body.name, 60, true, 'o nome da categoria');
      const existing = body.id ? cfg.categories.find(c => c.id === body.id) : null;
      if (cfg.categories.some(c => c.id !== existing?.id && c.name.toLowerCase() === name.toLowerCase())) {
        fail(409, 'Já existe uma categoria com esse nome.');
      }
      if (existing) {
        const old = existing.name;
        existing.name = name;
        existing.updatedAt = now;
        list.forEach(c => { if (c.category === old) c.category = name; });
        recordCommunityAudit(state, actor, 'Categoria editada', existing.id, name, 'editada', reason);
      } else {
        const id = 'comm-cat-' + randomUUID().slice(0, 8);
        cfg.categories.push({ id, name, active: true, order: cfg.categories.length + 1, themes: [], createdAt: now, updatedAt: now });
        recordCommunityAudit(state, actor, 'Categoria criada', id, name, 'criada', reason);
      }
      return {};
    }

    case 'opy_comm_cat_toggle': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const cat = cfg.categories.find(c => c.id === body.id);
      if (!cat) fail(404, 'Categoria não encontrada.');
      cat.active = !(cat.active !== false);
      cat.updatedAt = now;
      recordCommunityAudit(state, actor, cat.active ? 'Categoria ativada' : 'Categoria desativada', cat.id, cat.name, cat.active ? 'ativa' : 'inativa', reason);
      return {};
    }

    case 'opy_comm_theme_save': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const cat = cfg.categories.find(c => c.id === body.categoryId);
      if (!cat) fail(404, 'Categoria não encontrada.');
      const themeName = clean(body.name, 60, true, 'o nome do tema');
      cat.themes ||= [];
      if (cat.themes.some(t => t.name.toLowerCase() === themeName.toLowerCase())) fail(409, 'Esse tema já existe nesta categoria.');
      cat.themes.push({ id: `${cat.id}-t-${randomUUID().slice(0, 6)}`, name: themeName, active: true });
      cat.updatedAt = now;
      recordCommunityAudit(state, actor, 'Tema adicionado', cat.id, `${cat.name} / ${themeName}`, 'tema_criado', reason);
      return {};
    }

    case 'opy_comm_report_decide': {
      requirePerm(state, actor, 'communities_reports_manage', env);
      state.communityReports ||= [];
      const rep = state.communityReports.find(r => r.id === String(body.reportId || ''));
      if (!rep) fail(404, 'Denúncia não encontrada.');
      const decision = String(body.decision || '');
      if (!['esclarecimento', 'advertencia', 'correcao', 'suspender', 'encaminhar_superior', 'arquivar'].includes(decision)) {
        fail(400, 'Decisão inválida.');
      }
      if (decision !== 'arquivar' && !reason) fail(400, 'Registre a justificativa da decisão.');
      rep.status = decision === 'arquivar' ? 'arquivada' : decision === 'suspender' ? 'suspensa' : decision;
      rep.resolvedAt = now;
      rep.resolvedBy = actor.name;
      rep.resolutionNote = reason;
      const c = list.find(x => x.id === rep.communityId);
      if (c) {
        const ownerKey = c.createdBy || c.admins?.[0];
        if (decision === 'advertencia') {
          c.warnings ||= [];
          c.warnings.push({ id: randomUUID(), at: now, by: actor.name, reason });
          if (ownerKey) pushCommunityNotice(state, ownerKey, `Advertência em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
        } else if (decision === 'correcao') {
          c.status = 'correcao_solicitada';
          c.correctionNote = reason;
          if (ownerKey) pushCommunityNotice(state, ownerKey, `Correção determinada em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
        } else if (decision === 'esclarecimento' && ownerKey) {
          pushCommunityNotice(state, ownerKey, `Esclarecimento solicitado em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
        } else if (decision === 'suspender' && !c.suspended) {
          c.prevStatus = communityStatusOf(c);
          c.status = 'suspensa';
          c.suspended = { reason, at: now, by: `id:${actor.id}`, byName: actor.name };
          if (ownerKey) pushCommunityNotice(state, ownerKey, `Comunidade suspensa: "${c.name}"`, reason, '/grupos/');
        }
        recordCommunityAudit(state, actor, `Denúncia: ${decision}`, c.id, c.name, decision, reason);
      }
      return {};
    }

    default:
      fail(400, 'Ação desconhecida em Comunidades.');
  }
}

export function opyCommunitiesAdminView(state, viewer, env = process.env, now = Date.now()) {
  const cfg = ensureCommunitiesConfig(state);
  const list = state.communities || [];
  const canView = hasPerm(state, viewer, 'communities_view', env);
  const mapped = canView ? list.map(c => mapAdminCommunity(state, c)).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)) : [];

  const pendingStatuses = new Set(['aguardando_aprovacao', 'em_analise', 'correcao_solicitada']);
  const requests = mapped.filter(c => pendingStatuses.has(c.status));
  const reports = canView ? (state.communityReports || []).slice().reverse().map(r => {
    const c = list.find(x => x.id === r.communityId);
    const rep = accountByKey(state, r.authorKey);
    return {
      id: r.id,
      communityId: r.communityId,
      communityName: c?.name || 'Comunidade removida',
      postId: r.postId || '',
      reporterKey: r.authorKey || '',
      reporterName: rep?.name || 'Participante',
      reason: r.reason || '',
      details: r.details || '',
      escalatedToCentral: !!r.escalatedToCentral,
      status: r.status || 'aberta',
      createdAt: r.createdAt || 0,
      resolvedAt: r.resolvedAt || 0,
      resolvedBy: r.resolvedBy || '',
      resolutionNote: r.resolutionNote || ''
    };
  }) : [];

  const days14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY); d.setHours(0, 0, 0, 0);
    const start = d.getTime(), end = start + DAY;
    return {
      day: start,
      newComms: list.filter(c => (c.createdAt || 0) >= start && (c.createdAt || 0) < end).length
    };
  });

  const byCat = new Map();
  for (const c of list) byCat.set(c.category || 'Outros', (byCat.get(c.category || 'Outros') || 0) + 1);

  return {
    perms: {
      view: canView,
      approve: hasPerm(state, viewer, 'communities_approve', env),
      reject: hasPerm(state, viewer, 'communities_reject', env),
      requestCorrection: hasPerm(state, viewer, 'communities_request_correction', env),
      suspend: hasPerm(state, viewer, 'communities_suspend', env),
      categories: hasPerm(state, viewer, 'communities_categories_manage', env),
      reports: hasPerm(state, viewer, 'communities_reports_manage', env),
      stats: hasPerm(state, viewer, 'communities_stats_view', env)
    },
    overview: {
      total: list.length,
      publicCount: list.filter(c => c.visibility !== 'private').length,
      privateCount: list.filter(c => c.visibility === 'private').length,
      activeCount: list.filter(c => isCommunityPubliclyVisible(c)).length,
      pendingCount: list.filter(c => ['aguardando_aprovacao', 'em_analise'].includes(communityStatusOf(c))).length,
      correctionCount: list.filter(c => communityStatusOf(c) === 'correcao_solicitada').length,
      suspendedCount: list.filter(c => communityStatusOf(c) === 'suspensa').length,
      totalMembers: list.reduce((s, c) => s + (c.members || []).length, 0),
      openReports: (state.communityReports || []).filter(r => !r.status || r.status === 'aberta' || r.escalatedToCentral).length
    },
    requests,
    communities: mapped,
    categories: cfg.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
    reports,
    stats: {
      series: days14,
      categoriesDistribution: [...byCat.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      topByMembers: [...mapped].sort((a, b) => b.membersCount - a.membersCount).slice(0, 6),
      topByPosts: [...mapped].sort((a, b) => b.postsCount - a.postsCount).slice(0, 6),
      topByViews: [...mapped].sort((a, b) => b.totalViews - a.totalViews).slice(0, 6)
    },
    audit: canView ? (state.communityAudit || []).slice(-200).reverse() : []
  };
}
