// Painel Administrativo Central — Comunidades v1.2 (Parte III §§16–22 + Complementação §§16.1–16.11):
// Gestão integral do módulo Comunidades: finalidade social e coletiva, solicitações de aprovação,
// gerenciamento geral, categorias/temas (CRUD + ordem + vínculo), avaliação de denúncias (sem suspensão automática),
// estatísticas por período (dia/semana/mês/ano/tudo), equipe/permissões centrais, configurações gerais (11 áreas) e histórico de auditoria.
import { randomUUID } from 'node:crypto';
import { orphanMediaIds } from './post-media.mjs';
import { ADMIN_PERMISSION_GROUPS, activeTeamEntry, hasPerm, requirePerm, teamView } from './rbac.mjs';

export const opyCommunitiesAdminActions = [
  'opy_comm_start_review',
  'opy_comm_approve',
  'opy_comm_request_correction',
  'opy_comm_reject',
  'opy_comm_analyst_note',
  'opy_comm_suspend',
  'opy_comm_reactivate',
  'opy_comm_block',
  'opy_comm_unblock',
  'opy_comm_delete',
  'opy_comm_feature',
  'opy_comm_admin_edit',
  'opy_comm_post_toggle_hide',
  'opy_comm_post_remove',
  'opy_comm_cat_save',
  'opy_comm_cat_toggle',
  'opy_comm_cat_delete',
  'opy_comm_cat_reorder',
  'opy_comm_theme_save',
  'opy_comm_report_decide',
  'opy_comm_settings_save'
];

export const COMMUNITY_STATUS_LABELS = {
  aguardando_aprovacao: 'Aguardando aprovação',
  em_analise: 'Em análise',
  correcao_solicitada: 'Correção solicitada',
  aprovada: 'Aprovada',
  rejeitada: 'Rejeitada',
  ativa: 'Ativa',
  suspensa: 'Suspensa',
  bloqueada: 'Bloqueada'
};

export const SOCIAL_MISSION_SEGMENTS = [
  'Comunidades indígenas e organizações dos povos originários',
  'Movimento negro e comunidades quilombolas',
  'Comunidades periféricas e movimentos de bairro',
  'Grupos de mídia independente e mídias de base',
  'Movimentos sociais e organizações populares',
  'Bases políticas comunitárias',
  'Coletivos culturais e educacionais',
  'Grupos de defesa territorial e ambiental',
  'Redes de articulação e mobilização comunitária',
  'Organizações e coletivos de participação social'
];

export const AUTONOMY_PRINCIPLE = {
  title: 'Princípio de autonomia e supervisão (§16.11)',
  summary: 'Os responsáveis e comunidades mantêm autonomia para administrar seus espaços, participantes, publicações e equipes, respeitando as regras gerais da plataforma.',
  supervision: 'A administração central atua pela integridade, segurança e funcionamento geral, podendo intervir em denúncias, violações ou riscos mediante procedimento administrativo e justificativa registrada.'
};

export const DEFAULT_COMMUNITY_CATS_TREE = [
  { id: 'projeto-rede', name: 'Projeto & Rede', description: 'Projetos comunitários, feedback da plataforma e articulação de rede.', themes: ['Avaliação e feedback', 'Articulação de rede', 'Tecnologia comunitária'] },
  { id: 'povos-originarios', name: 'Povos Originários & Aldeias', description: 'Comunidades indígenas, aldeias e organizações dos povos originários.', themes: ['Aldeias e comunidades', 'Conselhos e lideranças', 'Luta e direitos indígenas'] },
  { id: 'movimento-negro-quilombos', name: 'Movimento Negro & Quilombos', description: 'Movimento negro, comunidades quilombolas, ancestralidade e enfrentamento ao racismo.', themes: ['Territórios quilombolas', 'Cultura afro-brasileira', 'Organizações negras'] },
  { id: 'periferias-bairro', name: 'Periferias & Movimentos de Bairro', description: 'Coletivos urbanos, periferias, associações de moradores e atuação de base.', themes: ['Movimentos de bairro', 'Cultura periférica', 'Juventude e resistência'] },
  { id: 'midia-independente', name: 'Mídia Independente & de Base', description: 'Comunicadores populares, veículos independentes e coletivos de mídia comunitária.', themes: ['Comunicação popular', 'Cobertura comunitária', 'Rádios e coletivos'] },
  { id: 'movimentos-sociais-politica', name: 'Movimentos Sociais & Bases Comunitárias', description: 'Movimentos sociais, organizações populares e bases políticas comunitárias.', themes: ['Organizações populares', 'Bases políticas comunitárias', 'Incidência e direitos'] },
  { id: 'territorio-guardioes', name: 'Território & Guardiões', description: 'Grupos de defesa territorial, proteção ambiental e monitoramento comunitário.', themes: ['Proteção territorial', 'Defesa ambiental', 'Monitoramento'] },
  { id: 'saberes-educacao', name: 'Saberes & Educação', description: 'Coletivos culturais, educacionais, escolas e pesquisa compartilhada.', themes: ['Educação indígena', 'Letramento digital', 'Pesquisa e formação'] },
  { id: 'redes-articulacao', name: 'Redes de Articulação & Mobilização', description: 'Redes de articulação, mobilização comunitária e coletivos de participação social.', themes: ['Mobilização social', 'Participação cidadã', 'Campanhas coletivas'] },
  { id: 'cultura-audiovisual', name: 'Cultura & Audiovisual', description: 'Coletivos culturais, fotografia, cinema independente e memória popular.', themes: ['Fotografia', 'Cinema indígena', 'Memória e acervo'] },
  { id: 'economia-articulacao', name: 'Economia & Articulação', description: 'Economia solidária, cooperativas e articulação produtiva coletiva.', themes: ['Economia solidária', 'Cooperativas', 'Projetos sociais'] },
  { id: 'saude-bem-viver', name: 'Saúde & Bem-viver', description: 'Medicina tradicional, redes de cuidado e saúde comunitária.', themes: ['Medicina tradicional', 'Apoio comunitário', 'Alimentação'] },
  { id: 'musica-artes', name: 'Música & Artes', description: 'Cantos tradicionais, arte urbana, grafismo e expressões coletivas.', themes: ['Cantos tradicionais', 'Grafismo', 'Artes visuais'] },
  { id: 'linguas-traducao', name: 'Línguas & Tradução', description: 'Preservação linguística, tradução colaborativa e dicionários.', themes: ['Preservação linguística', 'Tradução colaborativa', 'Dicionários'] },
  { id: 'mulheres-juventude', name: 'Mulheres & Juventude', description: 'Redes de mulheres, lideranças jovens e coletivos de apoio.', themes: ['Lideranças femininas', 'Juventude indígena', 'Redes de apoio'] },
  { id: 'esporte-lazer', name: 'Esporte & Lazer', description: 'Jogos tradicionais, encontros comunitários e torneios.', themes: ['Jogos tradicionais', 'Encontros', 'Torneios'] },
  { id: 'noticias-eventos', name: 'Notícias & Eventos', description: 'Assembleias, mobilizações, agendas e comunicados coletivos.', themes: ['Assembleias', 'Mobilizações', 'Comunicados'] },
  { id: 'artesanato-empreendedorismo', name: 'Artesanato & Empreendedorismo', description: 'Produção artesanal, cultura viva e turismo de base comunitária.', themes: ['Artesanato indígena', 'Design', 'Turismo comunitário'] }
];

export const DEFAULT_COMMUNITIES_SETTINGS = {
  // 1. Configurações gerais
  moduleEnabled: true,
  maxCommunitiesTotal: 5000,
  institutionalNote: 'Espaço coletivo da Grande Aldeia Digital para povos originários, quilombos, periferias, mídia de base e movimentos sociais.',
  // 2. Regras de criação
  maxCommunitiesPerUser: 10,
  minNameLength: 3,
  requireDescription: true,
  // 3. Critérios de aprovação
  requireApproval: true,
  autoApproveAdmins: false,
  approvalSlaDays: 5,
  approvalGuidelines: 'Avaliar finalidade social/coletiva, identificação do responsável, regras de convivência e respeito aos protocolos comunitários e culturais.',
  // 4. Categorias e temas
  requireActiveCategory: true,
  allowCustomTheme: true,
  // 5. Privacidade e acesso
  allowPrivateCommunities: true,
  defaultRequireJoinApproval: false,
  allowInviteLinks: true,
  allowGuestRead: false,
  // 6. Publicações e interações
  defaultPostingMode: 'open',
  allowCommentsDefault: true,
  allowPrivatePostsInPublic: true,
  allowShareToFeed: true,
  maxPostsPerCommunity: 5000,
  // 7. Participantes e convites
  allowMemberInvitesDefault: true,
  maxInviteLinksPerCommunity: 10,
  // 8. Moderação
  allowInternalModerators: true,
  maxModeratorsPerCommunity: 20,
  requireModerationReason: true,
  editorialGuidelines: 'Todas as comunidades e publicações devem respeitar a finalidade coletiva, os direitos autorais e os protocolos culturais de cada povo.',
  reportRules: 'Toda advertência, bloqueio ou suspensão exige justificativa registrada em auditoria. Denúncias nunca geram suspensão automática.',
  // 9. Notificações
  notifyApprovalDecisions: true,
  notifyAdminMeasures: true,
  // 10. Estatísticas
  trackVisits: true,
  statsRetentionDays: 365,
  // 11. Segurança e auditoria
  preventAutoSuspendOnReport: true,
  requireAuditJustification: true,
  autonomyPolicyText: AUTONOMY_PRINCIPLE.summary
};

const DAY = 864e5;
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const clean = (value, max, required = false, label = 'campo') => {
  const v = typeof value === 'string' ? value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !v) fail(400, `Preencha ${label}.`);
  if (v.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return v;
};

function mergeMissingDefaultCategories(categories, now) {
  const existingNames = new Set(categories.map(c => String(c.name || '').toLowerCase()));
  const existingIds = new Set(categories.map(c => c.id));
  let maxOrder = categories.reduce((m, c) => Math.max(m, Number(c.order || 0)), 0);
  for (const def of DEFAULT_COMMUNITY_CATS_TREE) {
    if (existingIds.has(def.id) || existingNames.has(def.name.toLowerCase())) continue;
    maxOrder += 1;
    categories.push({
      id: def.id,
      name: def.name,
      description: def.description || '',
      active: true,
      order: maxOrder,
      themes: def.themes.map((t, ti) => ({ id: `${def.id}-t${ti + 1}`, name: t, active: true })),
      createdAt: now,
      updatedAt: now
    });
  }
}

export function ensureCommunitiesConfig(state) {
  state.communitiesConfig ||= {};
  const now = Date.now();
  if (!Array.isArray(state.communitiesConfig.categories) || !state.communitiesConfig.categories.length) {
    state.communitiesConfig.categories = DEFAULT_COMMUNITY_CATS_TREE.map((c, idx) => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      active: true,
      order: idx + 1,
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t, active: true })),
      createdAt: now,
      updatedAt: now
    }));
  } else {
    mergeMissingDefaultCategories(state.communitiesConfig.categories, now);
  }
  state.communitiesConfig.settings = {
    ...DEFAULT_COMMUNITIES_SETTINGS,
    ...(state.communitiesConfig.settings || {}),
    preventAutoSuspendOnReport: true
  };
  return state.communitiesConfig;
}

export function activeCommunityCategoriesOf(state) {
  const rawCats = state?.communitiesConfig?.categories;
  if (!Array.isArray(rawCats) || !rawCats.length) {
    return DEFAULT_COMMUNITY_CATS_TREE.map(c => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      themes: c.themes.map((t, ti) => ({ id: `${c.id}-t${ti + 1}`, name: t }))
    }));
  }
  return rawCats
    .filter(c => c.active !== false)
    .sort((a, b) => (a.order || 0) - (b.order || 0) || a.name.localeCompare(b.name, 'pt-BR'))
    .map(c => ({
      id: c.id,
      name: c.name,
      description: c.description || '',
      themes: (c.themes || []).filter(t => t.active !== false).map(t => ({ id: t.id, name: t.name }))
    }));
}

export function isCommunitySuspendedActive(c, now = Date.now()) {
  return !!(c?.suspended && (!c.suspended.until || c.suspended.until > now));
}

export function isCommunityBlockedOrSuspended(c, now = Date.now()) {
  return !!c?.blocked || isCommunitySuspendedActive(c, now);
}

export function communityStatusOf(c, now = Date.now()) {
  if (!c) return 'ativa';
  if (c.blocked) return 'bloqueada';
  if (isCommunitySuspendedActive(c, now)) return 'suspensa';
  if (c.status === 'suspensa' && !isCommunitySuspendedActive(c, now)) return c.prevStatus || 'ativa';
  return c.status || 'ativa';
}

export function isCommunityPubliclyVisible(c, now = Date.now()) {
  if (!c || isCommunityBlockedOrSuspended(c, now)) return false;
  const st = communityStatusOf(c, now);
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
  const entry = {
    id: randomUUID(),
    at,
    by: actor?.id ? `id:${actor.id}` : 'sistema',
    byName: actor?.name || 'Sistema',
    action,
    targetId: String(targetId || ''),
    targetName: String(targetName || ''),
    operationType: extra.operationType || 'geral',
    decision: String(decision || ''),
    before: extra.before !== undefined ? String(extra.before) : '',
    after: extra.after !== undefined ? String(extra.after) : '',
    reason: String(reason || ''),
    result: extra.result || String(decision || 'concluido'),
    ...extra
  };
  state.communityAudit.push(entry);
  if (state.communityAudit.length > 2000) state.communityAudit = state.communityAudit.slice(-2000);
  state.adminLog ||= [];
  state.adminLog.push({ id: randomUUID(), at, by: entry.by, byName: entry.byName, action: `Comunidades: ${action}`, target: entry.targetName, reason: entry.reason, scope: 'opy_communities' });
  if (state.adminLog.length > 2000) state.adminLog = state.adminLog.slice(-2000);
}

const accountByKey = (state, key, accountsById = null) => {
  const id = String(key || '').replace(/^id:/, '');
  if (accountsById) return accountsById.get(id);
  return (state.accounts || []).find(a => a.id === id);
};
const avatarUrl = id => id ? `/api/media?id=${id}` : '';

function ownerInfo(state, c, accountsById = null) {
  const ownerKey = c?.createdBy || c?.admins?.[0] || '';
  const a = accountByKey(state, ownerKey, accountsById);
  if (!a) return { key: ownerKey, id: '', name: 'Equipe Etnias', username: '', avatar: '', bio: '', affiliation: '' };
  return {
    key: `id:${a.id}`,
    id: a.id,
    name: a.name,
    username: a.username || '',
    avatar: a.avatarUrl || avatarUrl(a.avatarId),
    bio: a.bio || '',
    affiliation: a.affiliation || a.povo || ''
  };
}

function mapAdminCommunity(state, c, now = Date.now(), idx = null) {
  const posts = idx ? (idx.postsByComm.get(c.id) || []) : (state.posts || []).filter(p => p.communityId === c.id);
  const postsCount = posts.length;
  const allReports = idx ? (idx.reportsByComm.get(c.id) || []) : (state.communityReports || []).filter(r => r.communityId === c.id);
  const openReports = allReports.filter(r => !['arquivada', 'suspensa', 'resolvida'].includes(r.status)).length;
  const totalViews = Object.values(c.views || {}).reduce((s, n) => s + Number(n || 0), 0);
  const status = communityStatusOf(c, now);
  const suspendedActive = isCommunitySuspendedActive(c, now) ? c.suspended : null;
  const ownerKey = c.createdBy || c.admins?.[0] || '';
  const adminsSet = new Set(c.admins || []);
  const modsSet = new Set(c.moderators || []);
  const accountsById = idx?.accountsById || null;
  const membersList = (c.members || []).slice(0, 30).map(k => {
    const a = accountByKey(state, k, accountsById);
    const role = k === ownerKey ? 'Responsável' : adminsSet.has(k) ? 'Administrador' : modsSet.has(k) ? 'Moderador' : 'Participante';
    return {
      key: k,
      name: a?.name || 'Participante',
      username: a?.username || '',
      role,
      joinedAt: c.memberJoinedAt?.[k] || c.createdAt || 0
    };
  });
  const recentPosts = posts.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).slice(0, 10).map(p => ({
    id: p.id,
    author: p.author || 'Participante',
    authorKey: p.authorId ? `id:${p.authorId}` : '',
    text: (p.text || 'Publicação com mídia').slice(0, 180),
    createdAt: p.createdAt || 0,
    hidden: !!p.communityHidden,
    visibility: p.communityVisibility || 'public'
  }));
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
    requireJoinApproval: !!c.requireJoinApproval,
    requirePostApproval: !!c.requirePostApproval,
    avatar: avatarUrl(c.avatarId),
    cover: avatarUrl(c.coverId),
    coverTone: c.coverTone || 'terracotta',
    featured: !!c.featured,
    analystNote: c.analystNote || '',
    status,
    statusLabel: COMMUNITY_STATUS_LABELS[status] || status,
    functioningStatus: c.blocked ? 'Bloqueada' : suspendedActive ? 'Suspensa' : isCommunityPubliclyVisible(c, now) ? 'Em funcionamento' : 'Aguardando liberação',
    correctionNote: c.correctionNote || '',
    rejectedReason: c.rejectedReason || '',
    blocked: c.blocked || null,
    suspended: suspendedActive,
    suspensionHistory: (c.suspensionHistory || []).slice(-10).reverse(),
    createdAt: c.createdAt || 0,
    submittedAt: c.submittedAt || c.createdAt || 0,
    approvedAt: c.approvedAt || 0,
    approvedBy: c.approvedBy || '',
    owner: ownerInfo(state, c, accountsById),
    membersCount: (c.members || []).length,
    membersList,
    postsCount,
    recentPosts,
    totalViews,
    reportsCount: allReports.length,
    openReports,
    warningsCount: (c.warnings || []).length,
    warnings: (c.warnings || []).slice(-10).reverse(),
    adminMeasures: (c.adminMeasures || []).slice(-10).reverse(),
    adminHistory: (c.adminHistory || []).slice(-15).reverse()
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
      if (
        !hasPerm(state, actor, 'communities_analyze_requests', env) &&
        !hasPerm(state, actor, 'communities_approve', env) &&
        !hasPerm(state, actor, 'communities_request_correction', env) &&
        !hasPerm(state, actor, 'communities_reject', env)
      ) {
        fail(403, 'Seu nível não permite analisar solicitações de comunidades.');
      }
      const c = findComm();
      const prev = communityStatusOf(c);
      if (['ativa', 'aprovada', 'rejeitada', 'suspensa'].includes(prev)) fail(409, 'Esta comunidade já possui decisão final.');
      c.status = 'em_analise';
      recordCommunityAdminHistory(c, actor, 'Análise iniciada', prev, 'em_analise', reason);
      recordCommunityAudit(state, actor, 'Análise de comunidade iniciada', c.id, c.name, 'em_analise', reason, {
        operationType: 'solicitacao',
        before: prev,
        after: 'em_analise',
        result: 'Em análise'
      });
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
      recordCommunityAudit(state, actor, 'Comunidade aprovada', c.id, c.name, 'ativa', reason, {
        operationType: 'solicitacao',
        before: prev,
        after: 'ativa',
        result: 'Aprovada e ativada'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyApprovalDecisions !== false) {
        pushCommunityNotice(state, ownerKey, 'Comunidade aprovada!', `A comunidade "${c.name}" foi aprovada e já está ativa no Etnias.site.`, `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
      return {};
    }

    case 'opy_comm_request_correction': {
      if (!hasPerm(state, actor, 'communities_request_correction', env) && !hasPerm(state, actor, 'communities_analyze_requests', env)) {
        fail(403, 'Você não tem permissão para solicitar correções.');
      }
      if (!reason) fail(400, 'Explique as correções necessárias.');
      const c = findComm();
      const prev = communityStatusOf(c);
      c.status = 'correcao_solicitada';
      c.correctionNote = reason;
      recordCommunityAdminHistory(c, actor, 'Correção solicitada', prev, 'correcao_solicitada', reason);
      recordCommunityAudit(state, actor, 'Correção solicitada em comunidade', c.id, c.name, 'correcao_solicitada', reason, {
        operationType: 'solicitacao',
        before: prev,
        after: 'correcao_solicitada',
        result: 'Correção solicitada ao responsável'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyApprovalDecisions !== false) {
        pushCommunityNotice(state, ownerKey, `Correção solicitada em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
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
      recordCommunityAudit(state, actor, 'Comunidade rejeitada', c.id, c.name, 'rejeitada', reason, {
        operationType: 'solicitacao',
        before: prev,
        after: 'rejeitada',
        result: 'Solicitação recusada'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyApprovalDecisions !== false) {
        pushCommunityNotice(state, ownerKey, `Solicitação recusada: "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
      return {};
    }

    case 'opy_comm_analyst_note': {
      if (!hasPerm(state, actor, 'communities_analyze_requests', env) && !hasPerm(state, actor, 'communities_view', env)) {
        fail(403, 'Sem permissão para registrar parecer administrativo.');
      }
      const note = clean(body.note || body.reason, 600, true, 'o parecer de análise');
      const c = findComm();
      const prev = communityStatusOf(c, now);
      c.analystNote = note;
      recordCommunityAdminHistory(c, actor, 'Parecer técnico registrado', prev, prev, note);
      recordCommunityAudit(state, actor, 'Parecer técnico em comunidade', c.id, c.name, 'parecer', note, {
        operationType: 'solicitacao',
        before: prev,
        after: prev,
        result: 'Parecer salvo'
      });
      return {};
    }

    case 'opy_comm_suspend': {
      requirePerm(state, actor, 'communities_suspend', env);
      if (!reason) fail(400, 'Informe o motivo da suspensão.');
      const days = body.days === undefined ? 0 : Number(body.days);
      if (!Number.isInteger(days) || days < 0 || days > 365) fail(400, 'Escolha o prazo entre 0 (sem prazo) e 365 dias.');
      const c = findComm();
      if (isCommunitySuspendedActive(c, now)) fail(409, 'Esta comunidade já está suspensa.');
      const prev = communityStatusOf(c, now);
      c.prevStatus = prev !== 'suspensa' ? prev : 'ativa';
      c.status = 'suspensa';
      const until = days > 0 ? now + days * DAY : 0;
      c.suspended = { reason, at: now, until, days, by: `id:${actor.id}`, byName: actor.name };
      c.suspensionHistory ||= [];
      c.suspensionHistory.push({ id: randomUUID(), type: days > 0 ? `Suspensão (${days}d)` : 'Suspensão sem prazo', reason, at: now, until, by: actor.name });
      recordCommunityAdminHistory(c, actor, days > 0 ? `Comunidade suspensa por ${days} dia(s)` : 'Comunidade suspensa sem prazo', prev, 'suspensa', reason);
      recordCommunityAudit(state, actor, days > 0 ? `Comunidade suspensa (${days}d)` : 'Comunidade suspensa', c.id, c.name, 'suspensa', reason, {
        operationType: 'gerenciamento',
        before: prev,
        after: 'suspensa',
        result: days > 0 ? `Suspensa até ${new Date(until).toLocaleDateString('pt-BR')}` : 'Suspensa sem prazo'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
        pushCommunityNotice(state, ownerKey, `Comunidade suspensa: "${c.name}"`, reason, '/grupos/');
      }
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
      c.suspensionHistory ||= [];
      c.suspensionHistory.push({ id: randomUUID(), type: 'Reativação', reason: reason || 'Suspensão encerrada', at: now, by: actor.name });
      recordCommunityAdminHistory(c, actor, 'Comunidade reativada', 'suspensa', next, reason);
      recordCommunityAudit(state, actor, 'Comunidade reativada', c.id, c.name, next, reason, {
        operationType: 'gerenciamento',
        before: 'suspensa',
        after: next,
        result: 'Comunidade reativada'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
        pushCommunityNotice(state, ownerKey, `Comunidade reativada: "${c.name}"`, 'Sua comunidade voltou a ficar ativa.', `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
      return {};
    }

    case 'opy_comm_block': {
      requirePerm(state, actor, 'communities_block', env);
      if (!reason) fail(400, 'Informe o motivo do bloqueio administrativo.');
      const c = findComm();
      if (c.blocked) fail(409, 'Esta comunidade já está bloqueada.');
      const prev = communityStatusOf(c, now);
      c.blocked = { reason, at: now, by: actor.name };
      c.suspensionHistory ||= [];
      c.suspensionHistory.push({ id: randomUUID(), type: 'Bloqueio', reason, at: now, by: actor.name });
      recordCommunityAdminHistory(c, actor, 'Comunidade bloqueada', prev, 'bloqueada', reason);
      recordCommunityAudit(state, actor, 'Comunidade bloqueada', c.id, c.name, 'bloqueada', reason, {
        operationType: 'gerenciamento',
        before: prev,
        after: 'bloqueada',
        result: 'Comunidade bloqueada'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
        pushCommunityNotice(state, ownerKey, `Comunidade bloqueada: "${c.name}"`, reason, '/grupos/');
      }
      return {};
    }

    case 'opy_comm_unblock': {
      requirePerm(state, actor, 'communities_block', env);
      const c = findComm();
      if (!c.blocked) fail(409, 'Esta comunidade não está bloqueada.');
      delete c.blocked;
      const next = communityStatusOf(c, now);
      c.suspensionHistory ||= [];
      c.suspensionHistory.push({ id: randomUUID(), type: 'Desbloqueio', reason: reason || 'Desbloqueio administrativo', at: now, by: actor.name });
      recordCommunityAdminHistory(c, actor, 'Comunidade desbloqueada', 'bloqueada', next, reason);
      recordCommunityAudit(state, actor, 'Comunidade desbloqueada', c.id, c.name, next, reason, {
        operationType: 'gerenciamento',
        before: 'bloqueada',
        after: next,
        result: 'Comunidade desbloqueada'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
        pushCommunityNotice(state, ownerKey, `Comunidade desbloqueada: "${c.name}"`, 'O bloqueio administrativo desta comunidade foi removido.', `/grupos/?c=${encodeURIComponent(c.id)}`);
      }
      return {};
    }

    case 'opy_comm_delete': {
      requirePerm(state, actor, 'communities_block', env, 'Você não tem permissão para excluir comunidades ou grupos.');
      if (!reason) fail(400, 'Informe o motivo da exclusão da comunidade/grupo.');
      const c = findComm();
      const prev = communityStatusOf(c, now);
      const removedIds = [];
      if (c.avatarId) removedIds.push(c.avatarId);
      if (c.coverId) removedIds.push(c.coverId);
      if (Array.isArray(state.chatGroups)) state.chatGroups = state.chatGroups.filter(g => g.communityId !== c.id);
      if (Array.isArray(state.posts)) {
        for (const p of state.posts) {
          if (p.communityId === c.id) {
            p.communityId = '';
            p.communityName = '';
          }
        }
      }
      for (const r of state.communityReports || []) {
        if (r.communityId === c.id && !r.communityName) r.communityName = c.name;
      }
      state.communities = list.filter(x => x !== c);
      recordCommunityAudit(state, actor, 'Comunidade excluída pela administração', c.id, c.name, 'excluida', reason, {
        operationType: 'gerenciamento',
        before: prev,
        after: 'excluida',
        result: 'Excluída permanentemente'
      });
      const ownerKey = c.createdBy || c.admins?.[0];
      if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
        pushCommunityNotice(state, ownerKey, `Comunidade excluída pela administração: "${c.name}"`, reason, '/grupos/');
      }
      return { deleted: true, communityId: c.id, removedIds };
    }

    case 'opy_comm_feature': {
      requirePerm(state, actor, 'communities_feature', env);
      const c = findComm();
      if (!isCommunityPubliclyVisible(c, now)) fail(409, 'Apenas comunidades ativas podem ser destacadas na vitrine.');
      const prev = c.featured ? 'destacada' : 'normal';
      c.featured = !c.featured;
      const next = c.featured ? 'destacada' : 'normal';
      recordCommunityAdminHistory(c, actor, c.featured ? 'Comunidade destacada na vitrine' : 'Destaque removido', prev, next, reason);
      recordCommunityAudit(state, actor, c.featured ? 'Comunidade destacada na vitrine' : 'Destaque da comunidade removido', c.id, c.name, next, reason, {
        operationType: 'gerenciamento',
        before: prev,
        after: next,
        result: c.featured ? 'Em destaque' : 'Destaque removido'
      });
      return {};
    }

    case 'opy_comm_post_toggle_hide': {
      if (!hasPerm(state, actor, 'communities_reports_manage', env) && !hasPerm(state, actor, 'communities_suspend', env)) {
        fail(403, 'Sem permissão para moderar publicações de comunidades.');
      }
      const post = (state.posts || []).find(p => p.id === String(body.postId || '') && p.communityId);
      if (!post) fail(404, 'Publicação de comunidade não encontrada.');
      const prev = post.communityHidden ? 'oculta' : 'visivel';
      post.communityHidden = !post.communityHidden;
      const next = post.communityHidden ? 'oculta' : 'visivel';
      const c = list.find(x => x.id === post.communityId);
      recordCommunityAudit(state, actor, post.communityHidden ? 'Publicação ocultada pela administração' : 'Publicação exibida novamente', post.communityId, c?.name || 'Comunidade', next, reason, {
        operationType: 'gerenciamento',
        before: prev,
        after: next,
        result: post.communityHidden ? 'Ocultada' : 'Visível'
      });
      return {};
    }

    case 'opy_comm_post_remove': {
      if (!hasPerm(state, actor, 'communities_reports_manage', env) && !hasPerm(state, actor, 'communities_suspend', env)) {
        fail(403, 'Sem permissão para remover publicações de comunidades.');
      }
      if (!reason) fail(400, 'Informe a justificativa para remover a publicação.');
      const post = (state.posts || []).find(p => p.id === String(body.postId || '') && p.communityId);
      if (!post) fail(404, 'Publicação de comunidade não encontrada.');
      const c = list.find(x => x.id === post.communityId);
      const remaining = state.posts.filter(p => p.id !== post.id);
      const removedIds = orphanMediaIds(post, remaining);
      state.posts = remaining;
      if (c && c.pinnedPostId === post.id) delete c.pinnedPostId;
      recordCommunityAudit(state, actor, 'Publicação removida pela administração', post.communityId, c?.name || 'Comunidade', 'removida', reason, {
        operationType: 'gerenciamento',
        before: post.author || 'Publicação',
        after: 'removida',
        result: 'Publicação removida'
      });
      if (post.authorId) {
        pushCommunityNotice(state, post.authorId, `Publicação removida em "${c?.name || 'Comunidade'}"`, reason, '/grupos/');
      }
      return { removedIds };
    }

    case 'opy_comm_admin_edit': {
      if (!hasPerm(state, actor, 'communities_categories_manage', env) && !hasPerm(state, actor, 'communities_approve', env)) {
        fail(403, 'Sem permissão para editar classificação administrativa da comunidade.');
      }
      const c = findComm();
      const cat = clean(body.category, 60, true, 'a categoria');
      const matchedCat = cfg.categories.find(x => x.name === cat);
      if (!matchedCat) fail(400, 'Escolha uma categoria cadastrada.');
      const theme = clean(String(body.theme ?? ''), 60, false, 'o tema');
      const prevClass = `${c.category || '—'}${c.theme ? ' / ' + c.theme : ''}`;
      const nextClass = `${cat}${theme ? ' / ' + theme : ''}`;
      c.category = cat;
      c.theme = theme;
      recordCommunityAdminHistory(c, actor, 'Classificação administrativa ajustada', prevClass, nextClass, reason);
      recordCommunityAudit(state, actor, 'Classificação da comunidade atualizada', c.id, c.name, 'reclassificada', reason || `${prevClass} → ${nextClass}`, {
        operationType: 'gerenciamento',
        before: prevClass,
        after: nextClass,
        result: 'Classificação atualizada'
      });
      return {};
    }

    case 'opy_comm_cat_save': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const name = clean(body.name, 60, true, 'o nome da categoria');
      const description = clean(String(body.description ?? ''), 240, false, 'a descrição');
      const existing = body.id ? cfg.categories.find(c => c.id === body.id) : null;
      if (cfg.categories.some(c => c.id !== existing?.id && c.name.toLowerCase() === name.toLowerCase())) {
        fail(409, 'Já existe uma categoria com esse nome.');
      }
      if (existing) {
        const old = existing.name;
        const before = `${old}${existing.description ? ' · ' + existing.description : ''}`;
        existing.name = name;
        if (body.description !== undefined) existing.description = description;
        if (Number.isFinite(Number(body.order)) && Number(body.order) > 0) existing.order = Number(body.order);
        existing.updatedAt = now;
        list.forEach(c => { if (c.category === old) c.category = name; });
        recordCommunityAudit(state, actor, 'Categoria editada', existing.id, name, 'editada', reason, {
          operationType: 'categoria',
          before,
          after: `${name}${existing.description ? ' · ' + existing.description : ''}`,
          result: 'Categoria atualizada'
        });
      } else {
        const id = 'comm-cat-' + randomUUID().slice(0, 8);
        const themesRaw = typeof body.themes === 'string'
          ? body.themes.split(',').map(s => clean(s, 60)).filter(Boolean)
          : [];
        const uniqueThemes = [...new Set(themesRaw)].slice(0, 15).map((t, ti) => ({ id: `${id}-t-${ti + 1}`, name: t, active: true }));
        const maxOrder = cfg.categories.reduce((m, c) => Math.max(m, Number(c.order || 0)), 0);
        const order = Number.isFinite(Number(body.order)) && Number(body.order) > 0 ? Number(body.order) : maxOrder + 1;
        cfg.categories.push({ id, name, description, active: true, order, themes: uniqueThemes, createdAt: now, updatedAt: now });
        recordCommunityAudit(state, actor, 'Categoria criada', id, name, 'criada', reason, {
          operationType: 'categoria',
          before: '—',
          after: name,
          result: 'Categoria adicionada'
        });
      }
      return {};
    }

    case 'opy_comm_cat_toggle': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const cat = cfg.categories.find(c => c.id === body.id);
      if (!cat) fail(404, 'Categoria não encontrada.');
      const prev = cat.active !== false ? 'ativa' : 'inativa';
      cat.active = !(cat.active !== false);
      cat.updatedAt = now;
      const next = cat.active ? 'ativa' : 'inativa';
      recordCommunityAudit(state, actor, cat.active ? 'Categoria ativada' : 'Categoria desativada', cat.id, cat.name, next, reason, {
        operationType: 'categoria',
        before: prev,
        after: next,
        result: cat.active ? 'Ativada' : 'Desativada'
      });
      return {};
    }

    case 'opy_comm_cat_delete': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const idx = cfg.categories.findIndex(c => c.id === String(body.id || ''));
      if (idx < 0) fail(404, 'Categoria não encontrada.');
      const cat = cfg.categories[idx];
      const linked = list.filter(c => c.category === cat.name).length;
      if (linked > 0) {
        fail(409, `Existem ${linked} comunidade(s) vinculada(s) a "${cat.name}". Desative a categoria ou reclassifique as comunidades antes de excluir.`);
      }
      cfg.categories.splice(idx, 1);
      cfg.categories.sort((a, b) => (a.order || 0) - (b.order || 0)).forEach((c, i) => { c.order = i + 1; });
      recordCommunityAudit(state, actor, 'Categoria excluída', cat.id, cat.name, 'excluida', reason || 'Sem vínculos ativos', {
        operationType: 'categoria',
        before: cat.name,
        after: 'removida',
        result: 'Categoria removida'
      });
      return {};
    }

    case 'opy_comm_cat_reorder': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const sorted = cfg.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
      if (Array.isArray(body.ids) && body.ids.length) {
        const orderMap = new Map(body.ids.map((id, i) => [String(id), i + 1]));
        let tail = body.ids.length + 1;
        sorted.forEach(c => { c.order = orderMap.get(c.id) || tail++; c.updatedAt = now; });
      } else if (body.id && (body.direction === -1 || body.direction === 1 || Number(body.direction) === -1 || Number(body.direction) === 1)) {
        const dir = Number(body.direction);
        const curIdx = sorted.findIndex(c => c.id === String(body.id));
        if (curIdx < 0) fail(404, 'Categoria não encontrada.');
        const swapIdx = curIdx + dir;
        if (swapIdx >= 0 && swapIdx < sorted.length) {
          const [moved] = sorted.splice(curIdx, 1);
          sorted.splice(swapIdx, 0, moved);
        }
        sorted.forEach((c, i) => { c.order = i + 1; c.updatedAt = now; });
      } else {
        fail(400, 'Informe a nova ordem das categorias.');
      }
      cfg.categories.sort((a, b) => (a.order || 0) - (b.order || 0));
      recordCommunityAudit(state, actor, 'Ordem de exibição das categorias atualizada', 'categorias', 'Catálogo de categorias', 'reordenada', reason, {
        operationType: 'categoria',
        before: 'ordem anterior',
        after: cfg.categories.map(c => c.name).slice(0, 5).join(', ') + (cfg.categories.length > 5 ? '…' : ''),
        result: 'Ordem salva'
      });
      return {};
    }

    case 'opy_comm_theme_save': {
      requirePerm(state, actor, 'communities_categories_manage', env);
      const cat = cfg.categories.find(c => c.id === body.categoryId);
      if (!cat) fail(404, 'Categoria não encontrada.');
      cat.themes ||= [];
      if (body.themeId) {
        const thIdx = cat.themes.findIndex(t => t.id === body.themeId);
        if (thIdx < 0) fail(404, 'Tema não encontrado.');
        const th = cat.themes[thIdx];
        if (body.remove) {
          const used = list.filter(c => c.category === cat.name && c.theme === th.name).length;
          if (used > 0) fail(409, `Existem ${used} comunidade(s) usando o tema "${th.name}". Desative-o ou reclassifique antes de excluir.`);
          cat.themes.splice(thIdx, 1);
          cat.updatedAt = now;
          recordCommunityAudit(state, actor, 'Tema excluído', cat.id, `${cat.name} / ${th.name}`, 'tema_excluido', reason, {
            operationType: 'categoria',
            before: th.name,
            after: 'removido',
            result: 'Tema removido'
          });
          return {};
        }
        if (body.toggle) {
          const prev = th.active !== false ? 'ativo' : 'inativo';
          th.active = !(th.active !== false);
          cat.updatedAt = now;
          recordCommunityAudit(state, actor, th.active ? 'Tema ativado' : 'Tema desativado', cat.id, `${cat.name} / ${th.name}`, th.active ? 'ativo' : 'inativo', reason, {
            operationType: 'categoria',
            before: prev,
            after: th.active ? 'ativo' : 'inativo',
            result: 'Tema atualizado'
          });
          return {};
        }
        const nextName = clean(body.name, 60, true, 'o nome do tema');
        if (cat.themes.some(t => t.id !== th.id && t.name.toLowerCase() === nextName.toLowerCase())) {
          fail(409, 'Já existe um tema com esse nome nesta categoria.');
        }
        const prevName = th.name;
        th.name = nextName;
        cat.updatedAt = now;
        list.forEach(c => { if (c.category === cat.name && c.theme === prevName) c.theme = nextName; });
        recordCommunityAudit(state, actor, 'Tema editado', cat.id, `${cat.name} / ${nextName}`, 'tema_editado', reason, {
          operationType: 'categoria',
          before: prevName,
          after: nextName,
          result: 'Tema atualizado'
        });
        return {};
      }
      const themeName = clean(body.name, 60, true, 'o nome do tema');
      if (cat.themes.some(t => t.name.toLowerCase() === themeName.toLowerCase())) fail(409, 'Esse tema já existe nesta categoria.');
      cat.themes.push({ id: `${cat.id}-t-${randomUUID().slice(0, 6)}`, name: themeName, active: true });
      cat.updatedAt = now;
      recordCommunityAudit(state, actor, 'Tema adicionado', cat.id, `${cat.name} / ${themeName}`, 'tema_criado', reason, {
        operationType: 'categoria',
        before: '—',
        after: themeName,
        result: 'Tema criado'
      });
      return {};
    }

    case 'opy_comm_report_decide': {
      requirePerm(state, actor, 'communities_reports_manage', env);
      state.communityReports ||= [];
      const rep = state.communityReports.find(r => r.id === String(body.reportId || ''));
      if (!rep) fail(404, 'Denúncia não encontrada.');
      const decision = String(body.decision || '');
      const allowed = ['observacao', 'esclarecimento', 'advertencia', 'correcao', 'medida_administrativa', 'suspender', 'encaminhar_superior', 'arquivar'];
      if (!allowed.includes(decision)) fail(400, 'Decisão inválida.');
      if (!reason) fail(400, 'Registre a justificativa da avaliação administrativa.');
      if (decision === 'suspender') requirePerm(state, actor, 'communities_suspend', env);

      const prevRepStatus = rep.status || 'aberta';
      rep.status = decision === 'arquivar'
        ? 'arquivada'
        : decision === 'suspender'
          ? 'suspensa'
          : decision === 'observacao'
            ? 'em_analise'
            : decision;
      rep.resolvedAt = now;
      rep.resolvedBy = actor.name;
      rep.resolutionNote = reason;
      rep.history ||= [];
      rep.history.push({ id: randomUUID(), at: now, by: `id:${actor.id}`, byName: actor.name, decision, status: rep.status, note: reason });

      const c = list.find(x => x.id === rep.communityId);
      if (c) {
        const ownerKey = c.createdBy || c.admins?.[0];
        if (decision === 'advertencia') {
          c.warnings ||= [];
          c.warnings.push({ id: randomUUID(), at: now, by: actor.name, reason });
          recordCommunityAdminHistory(c, actor, 'Advertência registrada por denúncia', communityStatusOf(c), communityStatusOf(c), reason);
          if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
            pushCommunityNotice(state, ownerKey, `Advertência em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
          }
        } else if (decision === 'correcao') {
          const prevC = communityStatusOf(c);
          c.status = 'correcao_solicitada';
          c.correctionNote = reason;
          recordCommunityAdminHistory(c, actor, 'Correção determinada via denúncia', prevC, 'correcao_solicitada', reason);
          if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
            pushCommunityNotice(state, ownerKey, `Correção determinada em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
          }
        } else if (decision === 'esclarecimento') {
          recordCommunityAdminHistory(c, actor, 'Esclarecimentos solicitados ao responsável', communityStatusOf(c), communityStatusOf(c), reason);
          if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
            pushCommunityNotice(state, ownerKey, `Esclarecimento solicitado em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
          }
        } else if (decision === 'observacao') {
          recordCommunityAdminHistory(c, actor, 'Observação registrada na denúncia', communityStatusOf(c), communityStatusOf(c), reason);
        } else if (decision === 'medida_administrativa') {
          c.adminMeasures ||= [];
          c.adminMeasures.push({ id: randomUUID(), at: now, by: actor.name, reason });
          recordCommunityAdminHistory(c, actor, 'Medida administrativa determinada', communityStatusOf(c), communityStatusOf(c), reason);
          if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
            pushCommunityNotice(state, ownerKey, `Medida administrativa em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
          }
        } else if (decision === 'encaminhar_superior') {
          rep.escalatedToCentral = true;
          recordCommunityAdminHistory(c, actor, 'Caso grave encaminhado para análise superior', communityStatusOf(c), communityStatusOf(c), reason);
        } else if (decision === 'suspender' && !isCommunitySuspendedActive(c, now)) {
          const days = body.days === undefined ? 0 : Number(body.days);
          if (!Number.isInteger(days) || days < 0 || days > 365) fail(400, 'Escolha o prazo entre 0 (sem prazo) e 365 dias.');
          const until = days > 0 ? now + days * DAY : 0;
          const prevC = communityStatusOf(c, now);
          c.prevStatus = prevC;
          c.status = 'suspensa';
          c.suspended = { reason, at: now, until, days, by: `id:${actor.id}`, byName: actor.name };
          c.suspensionHistory ||= [];
          c.suspensionHistory.push({ id: randomUUID(), type: days > 0 ? `Suspensão por denúncia (${days}d)` : 'Suspensão por denúncia (sem prazo)', reason, at: now, until, by: actor.name });
          recordCommunityAdminHistory(c, actor, days > 0 ? `Comunidade suspensa por ${days}d via avaliação de denúncia` : 'Comunidade suspensa via avaliação de denúncia', prevC, 'suspensa', reason);
          if (ownerKey && cfg.settings.notifyAdminMeasures !== false) {
            pushCommunityNotice(state, ownerKey, `Comunidade suspensa: "${c.name}"`, reason, '/grupos/');
          }
        }
        recordCommunityAudit(state, actor, `Denúncia: ${decision}`, c.id, c.name, decision, reason, {
          operationType: 'denuncia',
          before: prevRepStatus,
          after: rep.status,
          result: `Denúncia atualizada (${rep.status})`
        });
      }
      return {};
    }

    case 'opy_comm_settings_save': {
      requirePerm(state, actor, 'communities_settings_manage', env);
      const s = { ...cfg.settings };
      const prev = { ...s };
      const intClamp = (v, min, max, label, fallback) => {
        if (v === undefined) return fallback;
        const n = Number(v);
        if (!Number.isInteger(n) || n < min || n > max) fail(400, `${label}: escolha um número inteiro entre ${min} e ${max}.`);
        return n;
      };
      if (body.moduleEnabled !== undefined) s.moduleEnabled = !!body.moduleEnabled;
      s.maxCommunitiesTotal = intClamp(body.maxCommunitiesTotal, 10, 50000, 'Limite global de comunidades', s.maxCommunitiesTotal);
      if (body.institutionalNote !== undefined) s.institutionalNote = clean(body.institutionalNote, 400, false, 'nota institucional');
      s.maxCommunitiesPerUser = intClamp(body.maxCommunitiesPerUser, 1, 100, 'Limite de comunidades por pessoa', s.maxCommunitiesPerUser);
      s.minNameLength = intClamp(body.minNameLength, 2, 15, 'Tamanho mínimo do nome', s.minNameLength);
      if (body.requireDescription !== undefined) s.requireDescription = !!body.requireDescription;
      if (body.requireApproval !== undefined) s.requireApproval = !!body.requireApproval;
      if (body.autoApproveAdmins !== undefined) s.autoApproveAdmins = !!body.autoApproveAdmins;
      s.approvalSlaDays = intClamp(body.approvalSlaDays, 1, 60, 'Prazo estimado de análise (dias)', s.approvalSlaDays);
      if (body.approvalGuidelines !== undefined) s.approvalGuidelines = clean(body.approvalGuidelines, 600, false, 'critérios de aprovação');
      if (body.requireActiveCategory !== undefined) s.requireActiveCategory = !!body.requireActiveCategory;
      if (body.allowCustomTheme !== undefined) s.allowCustomTheme = !!body.allowCustomTheme;
      if (body.allowPrivateCommunities !== undefined) s.allowPrivateCommunities = !!body.allowPrivateCommunities;
      if (body.defaultRequireJoinApproval !== undefined) s.defaultRequireJoinApproval = !!body.defaultRequireJoinApproval;
      if (body.allowInviteLinks !== undefined) s.allowInviteLinks = !!body.allowInviteLinks;
      if (body.allowGuestRead !== undefined) s.allowGuestRead = !!body.allowGuestRead;
      if (body.defaultPostingMode !== undefined) {
        if (!['open', 'staff'].includes(body.defaultPostingMode)) fail(400, 'Modo padrão de publicação inválido.');
        s.defaultPostingMode = body.defaultPostingMode;
      }
      if (body.allowCommentsDefault !== undefined) s.allowCommentsDefault = !!body.allowCommentsDefault;
      if (body.allowPrivatePostsInPublic !== undefined) s.allowPrivatePostsInPublic = !!body.allowPrivatePostsInPublic;
      if (body.allowShareToFeed !== undefined) s.allowShareToFeed = !!body.allowShareToFeed;
      s.maxPostsPerCommunity = intClamp(body.maxPostsPerCommunity, 10, 50000, 'Limite técnico de publicações por comunidade', s.maxPostsPerCommunity);
      if (body.allowMemberInvitesDefault !== undefined) s.allowMemberInvitesDefault = !!body.allowMemberInvitesDefault;
      s.maxInviteLinksPerCommunity = intClamp(body.maxInviteLinksPerCommunity, 1, 50, 'Limite de links de convite por comunidade', s.maxInviteLinksPerCommunity);
      if (body.allowInternalModerators !== undefined) s.allowInternalModerators = !!body.allowInternalModerators;
      s.maxModeratorsPerCommunity = intClamp(body.maxModeratorsPerCommunity, 1, 100, 'Limite de moderadores por comunidade', s.maxModeratorsPerCommunity);
      if (body.requireModerationReason !== undefined) s.requireModerationReason = !!body.requireModerationReason;
      if (body.editorialGuidelines !== undefined) s.editorialGuidelines = clean(body.editorialGuidelines, 1200, false, 'diretrizes editoriais e comunitárias');
      if (body.reportRules !== undefined) s.reportRules = clean(body.reportRules, 1200, false, 'regras de denúncia e moderação');
      if (body.notifyApprovalDecisions !== undefined) s.notifyApprovalDecisions = !!body.notifyApprovalDecisions;
      if (body.notifyAdminMeasures !== undefined) s.notifyAdminMeasures = !!body.notifyAdminMeasures;
      if (body.trackVisits !== undefined) s.trackVisits = !!body.trackVisits;
      s.statsRetentionDays = intClamp(body.statsRetentionDays, 30, 1825, 'Retenção de métricas (dias)', s.statsRetentionDays);
      if (body.requireAuditJustification !== undefined) s.requireAuditJustification = !!body.requireAuditJustification;
      if (body.autonomyPolicyText !== undefined) s.autonomyPolicyText = clean(body.autonomyPolicyText, 500, false, 'diretriz de autonomia e supervisão');
      // Regra obrigatória §16.6: denúncia nunca suspende automaticamente.
      s.preventAutoSuspendOnReport = true;

      const changed = Object.keys(s).filter(k => s[k] !== prev[k]);
      cfg.settings = s;
      recordCommunityAudit(state, actor, 'Configurações gerais de Comunidades atualizadas', 'communitiesConfig', 'Módulo Comunidades', 'salva', reason || (changed.length ? `Campos: ${changed.join(', ')}` : 'Sem alterações'), {
        operationType: 'configuracao',
        before: changed.map(k => `${k}=${prev[k]}`).slice(0, 4).join('; ') || 'padrão',
        after: changed.map(k => `${k}=${s[k]}`).slice(0, 4).join('; ') || 'mantido',
        result: `${changed.length} ajuste(s) salvo(s)`
      });
      return {};
    }

    default:
      fail(400, 'Ação desconhecida em Comunidades.');
  }
}

function buildPeriodStats(state, list, mapped, rawReports, periodKey, now) {
  const winMap = { day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY, all: 0 };
  const span = winMap[periodKey] ?? 30 * DAY;
  const from = span ? now - span : 0;
  const inPeriod = ts => !from || (Number(ts || 0) >= from && Number(ts || 0) <= now + 1);

  const createdInPeriod = list.filter(c => inPeriod(c.createdAt || c.submittedAt));
  const reportsInPeriod = rawReports.filter(r => inPeriod(r.createdAt));

  const slots = periodKey === 'day' ? 1 : periodKey === 'week' ? 7 : periodKey === 'month' ? 30 : 12;
  const step = periodKey === 'year' || periodKey === 'all' ? 30 * DAY : DAY;
  const series = Array.from({ length: slots }, (_, i) => {
    const end = now - (slots - 1 - i) * step;
    const start = end - step;
    return {
      day: start,
      newComms: list.filter(c => (c.createdAt || 0) >= start && (c.createdAt || 0) < end).length,
      reportsCount: rawReports.filter(r => (r.createdAt || 0) >= start && (r.createdAt || 0) < end).length
    };
  });

  const byCat = new Map();
  const byTheme = new Map();
  for (const c of (periodKey === 'all' ? list : (createdInPeriod.length ? createdInPeriod : list))) {
    byCat.set(c.category || 'Outros', (byCat.get(c.category || 'Outros') || 0) + 1);
    if (c.theme) byTheme.set(`${c.category || 'Outros'} · ${c.theme}`, (byTheme.get(`${c.category || 'Outros'} · ${c.theme}`) || 0) + 1);
  }

  let newMembers = 0;
  for (const c of list) {
    for (const joinedTs of Object.values(c.memberJoinedAt || {})) {
      if (inPeriod(joinedTs)) newMembers += 1;
    }
  }

  return {
    period: periodKey,
    total: list.length,
    newCommunities: createdInPeriod.length,
    activeCount: list.filter(c => isCommunityPubliclyVisible(c)).length,
    suspendedCount: list.filter(c => communityStatusOf(c) === 'suspensa').length,
    publicCount: list.filter(c => c.visibility !== 'private').length,
    privateCount: list.filter(c => c.visibility === 'private').length,
    requestsReceived: createdInPeriod.filter(c => c.submittedAt || ['aguardando_aprovacao', 'em_analise', 'correcao_solicitada', 'rejeitada', 'ativa', 'aprovada'].includes(c.status)).length,
    requestsApproved: list.filter(c => ['ativa', 'aprovada'].includes(c.status) && (!from || inPeriod(c.approvedAt || c.createdAt))).length,
    requestsRejected: list.filter(c => c.status === 'rejeitada' && inPeriod(c.submittedAt || c.createdAt)).length,
    requestsPending: list.filter(c => ['aguardando_aprovacao', 'em_analise', 'correcao_solicitada'].includes(communityStatusOf(c))).length,
    totalMembers: list.reduce((s, c) => s + (c.members || []).length, 0),
    newMembers,
    reportsReceived: reportsInPeriod.length,
    reportsAnalyzed: reportsInPeriod.filter(r => r.status && r.status !== 'aberta').length,
    reportsOpen: reportsInPeriod.filter(r => !r.status || r.status === 'aberta' || r.escalatedToCentral).length,
    series,
    categoriesDistribution: [...byCat.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    themesDistribution: [...byTheme.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 12),
    topByMembers: [...mapped].sort((a, b) => b.membersCount - a.membersCount).slice(0, 6).map(x => ({ id: x.id, name: x.name, category: x.category, membersCount: x.membersCount, postsCount: x.postsCount, totalViews: x.totalViews })),
    topByPosts: [...mapped].sort((a, b) => b.postsCount - a.postsCount).slice(0, 6).map(x => ({ id: x.id, name: x.name, category: x.category, membersCount: x.membersCount, postsCount: x.postsCount, totalViews: x.totalViews })),
    topByViews: [...mapped].sort((a, b) => b.totalViews - a.totalViews).slice(0, 6).map(x => ({ id: x.id, name: x.name, category: x.category, membersCount: x.membersCount, postsCount: x.postsCount, totalViews: x.totalViews }))
  };
}

export function opyCommunitiesAdminView(state, viewer, env = process.env, now = Date.now(), sharedTeam = null) {
  const cfg = ensureCommunitiesConfig(state);
  const list = state.communities || [];
  const canView = hasPerm(state, viewer, 'communities_view', env);
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const rawReports = state.communityReports || [];
  const postsByComm = new Map();
  const postsById = new Map();
  const commPostsAll = [];
  for (const p of state.posts || []) {
    if (p.communityId) {
      commPostsAll.push(p);
      let arr = postsByComm.get(p.communityId);
      if (!arr) { arr = []; postsByComm.set(p.communityId, arr); }
      arr.push(p);
    }
    if (rawReports.length) postsById.set(p.id, p);
  }
  const reportsByComm = new Map();
  for (const r of rawReports) {
    let arr = reportsByComm.get(r.communityId);
    if (!arr) { arr = []; reportsByComm.set(r.communityId, arr); }
    arr.push(r);
  }
  const idx = { accountsById, postsByComm, reportsByComm };
  const mapped = canView ? list.map(c => mapAdminCommunity(state, c, now, idx)).sort((a, b) => (b.submittedAt || 0) - (a.submittedAt || 0)) : [];

  const pendingStatuses = new Set(['aguardando_aprovacao', 'em_analise', 'correcao_solicitada']);
  // §16.3: permite consultar fila pendente e solicitações anteriores (sem duplicar membersList/recentPosts no JSON).
  const requests = mapped
    .filter(c => pendingStatuses.has(c.status) || c.submittedAt || c.approvedAt || c.rejectedReason)
    .sort((a, b) => Number(pendingStatuses.has(b.status)) - Number(pendingStatuses.has(a.status)) || (b.submittedAt || 0) - (a.submittedAt || 0))
    .map(({ membersList: _ml, recentPosts: _rp, ...rest }) => rest);

  const suspensions = mapped.filter(c => c.suspended || c.blocked || (c.suspensionHistory && c.suspensionHistory.length));

  const creatorMap = new Map();
  for (const mc of mapped) {
    const ck = mc.owner.key || `name:${mc.owner.name}`;
    const cur = creatorMap.get(ck) || {
      key: mc.owner.key,
      name: mc.owner.name,
      username: mc.owner.username || '',
      communitiesCount: 0,
      activeCount: 0,
      pendingCount: 0,
      suspendedOrBlockedCount: 0,
      totalMembers: 0,
      totalPosts: 0,
      totalViews: 0
    };
    cur.communitiesCount += 1;
    if (['ativa', 'aprovada'].includes(mc.status)) cur.activeCount += 1;
    if (pendingStatuses.has(mc.status)) cur.pendingCount += 1;
    if (mc.suspended || mc.blocked) cur.suspendedOrBlockedCount += 1;
    cur.totalMembers += mc.membersCount || 0;
    cur.totalPosts += mc.postsCount || 0;
    cur.totalViews += mc.totalViews || 0;
    creatorMap.set(ck, cur);
  }
  const creators = [...creatorMap.values()].sort((a, b) => b.communitiesCount - a.communitiesCount || b.totalMembers - a.totalMembers);

  const commById = new Map(list.map(c => [c.id, c]));
  const reportedPostIds = new Set(rawReports.map(r => r.postId).filter(Boolean));
  const posts = canView ? commPostsAll
    .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))
    .slice(0, 100)
    .map(p => ({
      id: p.id,
      communityId: p.communityId,
      communityName: commById.get(p.communityId)?.name || 'Comunidade removida',
      author: p.author || 'Participante',
      authorKey: p.authorId ? `id:${p.authorId}` : '',
      text: (p.text || 'Publicação com mídia').slice(0, 240),
      createdAt: p.createdAt || 0,
      hidden: !!p.communityHidden,
      visibility: p.communityVisibility || 'public',
      reactionsCount: Object.values(p.reactions || {}).filter(Boolean).length,
      commentsCount: (p.comments || []).length,
      reported: reportedPostIds.has(p.id)
    })) : [];

  const reports = canView ? rawReports.slice().reverse().map(r => {
    const c = commById.get(r.communityId);
    const repAcc = accountByKey(state, r.authorKey, accountsById);
    const relatedRaw = r.postId ? postsById.get(r.postId) : null;
    return {
      id: r.id,
      communityId: r.communityId,
      communityName: c?.name || r.communityName || 'Comunidade removida',
      communityStatus: c ? communityStatusOf(c, now) : 'removida',
      communitySuspended: isCommunitySuspendedActive(c, now),
      communityBlocked: !!c?.blocked,
      owner: c ? ownerInfo(state, c, accountsById) : { key: '', name: '—', username: '' },
      communityReportsCount: (reportsByComm.get(r.communityId) || []).length,
      communityWarningsCount: (c?.warnings || []).length,
      postId: r.postId || '',
      relatedPost: relatedRaw ? {
        id: relatedRaw.id,
        author: relatedRaw.author || 'Participante',
        text: (relatedRaw.text || '').slice(0, 240),
        createdAt: relatedRaw.createdAt || 0
      } : null,
      reporterKey: r.authorKey || '',
      reporterName: repAcc?.name || 'Participante',
      reporterUsername: repAcc?.username || '',
      reason: r.reason || '',
      details: r.details || '',
      escalatedToCentral: !!r.escalatedToCentral,
      status: r.status || 'aberta',
      createdAt: r.createdAt || 0,
      resolvedAt: r.resolvedAt || 0,
      resolvedBy: r.resolvedBy || '',
      resolutionNote: r.resolutionNote || '',
      history: (r.history || []).slice().reverse()
    };
  }) : [];

  const periods = canView ? {
    day: buildPeriodStats(state, list, mapped, rawReports, 'day', now),
    week: buildPeriodStats(state, list, mapped, rawReports, 'week', now),
    month: buildPeriodStats(state, list, mapped, rawReports, 'month', now),
    year: buildPeriodStats(state, list, mapped, rawReports, 'year', now),
    all: buildPeriodStats(state, list, mapped, rawReports, 'all', now)
  } : {};

  const teamData = (hasPerm(state, viewer, 'team_view', env) || canView) ? (sharedTeam || teamView(state, viewer, env)) : null;
  const communitiesGroup = ADMIN_PERMISSION_GROUPS.find(g => g.id === 'communities') || null;

  // §16.10: preserva registros de auditoria mesmo após revogação de permissões.
  const commAudits = (state.communityAudit || []).slice(-400);
  const teamAudits = (state.adminLog || [])
    .filter(l => l.scope === 'team')
    .slice(-150)
    .map(l => ({
      id: l.id,
      at: l.at,
      by: l.by,
      byName: l.byName,
      action: l.action,
      targetId: l.targetId || '',
      targetName: l.target || 'Equipe',
      operationType: 'equipe',
      decision: l.level || 'equipe',
      before: l.before || '',
      after: l.after || '',
      reason: l.reason || '',
      result: 'Alteração de equipe'
    }));
  const audit = canView
    ? [...commAudits, ...teamAudits].sort((a, b) => (b.at || 0) - (a.at || 0)).slice(0, 500)
    : [];

  return {
    missionSegments: SOCIAL_MISSION_SEGMENTS,
    autonomyPrinciple: AUTONOMY_PRINCIPLE,
    perms: {
      view: canView,
      analyzeRequests: hasPerm(state, viewer, 'communities_analyze_requests', env),
      approve: hasPerm(state, actorOrViewer(viewer), 'communities_approve', env),
      reject: hasPerm(state, viewer, 'communities_reject', env),
      requestCorrection: hasPerm(state, viewer, 'communities_request_correction', env),
      suspend: hasPerm(state, viewer, 'communities_suspend', env),
      block: hasPerm(state, viewer, 'communities_block', env),
      feature: hasPerm(state, viewer, 'communities_feature', env),
      categories: hasPerm(state, viewer, 'communities_categories_manage', env),
      reports: hasPerm(state, viewer, 'communities_reports_manage', env),
      stats: hasPerm(state, viewer, 'communities_stats_view', env),
      settings: hasPerm(state, viewer, 'communities_settings_manage', env),
      teamView: hasPerm(state, viewer, 'team_view', env),
      teamAdd: hasPerm(state, viewer, 'team_add', env),
      teamEditLevel: hasPerm(state, viewer, 'team_edit_level', env),
      teamGrantPerms: hasPerm(state, viewer, 'team_grant_permissions', env),
      teamBlock: hasPerm(state, viewer, 'team_block', env),
      teamReactivate: hasPerm(state, viewer, 'team_reactivate', env),
      auditView: hasPerm(state, viewer, 'audit_view', env)
    },
    overview: {
      total: list.length,
      publicCount: list.filter(c => c.visibility !== 'private').length,
      privateCount: list.filter(c => c.visibility === 'private').length,
      activeCount: list.filter(c => isCommunityPubliclyVisible(c, now)).length,
      pendingCount: list.filter(c => ['aguardando_aprovacao', 'em_analise'].includes(communityStatusOf(c, now))).length,
      correctionCount: list.filter(c => communityStatusOf(c, now) === 'correcao_solicitada').length,
      rejectedCount: list.filter(c => communityStatusOf(c, now) === 'rejeitada').length,
      suspendedCount: list.filter(c => isCommunitySuspendedActive(c, now)).length,
      blockedCount: list.filter(c => !!c.blocked).length,
      featuredCount: list.filter(c => !!c.featured && isCommunityPubliclyVisible(c, now)).length,
      postsTotal: (state.posts || []).filter(p => p.communityId).length,
      creatorsCount: creators.length,
      totalMembers: list.reduce((s, c) => s + (c.members || []).length, 0),
      openReports: rawReports.filter(r => !r.status || r.status === 'aberta' || r.status === 'em_analise' || r.escalatedToCentral).length
    },
    requests,
    communities: mapped,
    suspensions,
    creators,
    posts,
    categories: cfg.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0)).map(c => ({
      ...c,
      linkedCount: list.filter(x => x.category === c.name).length
    })),
    reports,
    stats: canView ? {
      ...(periods.month || {}),
      periods
    } : { series: [], categoriesDistribution: [], themesDistribution: [], topByMembers: [], topByPosts: [], topByViews: [], periods: {} },
    team: teamData ? { ...teamData, communitiesGroup } : null,
    settings: { ...cfg.settings },
    audit
  };
}

function actorOrViewer(v) { return v; }
