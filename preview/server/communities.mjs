// Comunidades v1.2 (Partes I, II, IV, V & §41):
// Espaços coletivos com aprovação central, identidade completa (foto, capa, bio, tema),
// visibilidade pública/privada de comunidades e publicações, aprovação prévia opcional de posts,
// suspensão temporária/bloqueio de integrantes, estatísticas e gerenciamento completo de moderadores (22 permissões).
import { randomUUID, randomBytes } from 'node:crypto';
import { orphanMediaIds } from './post-media.mjs';
import { activeTeamEntry, hasPerm as hasCentralPerm } from './rbac.mjs';
import { roleOf as centralRoleOf } from './admin.mjs';
import {
  activeCommunityCategoriesOf,
  COMMUNITY_STATUS_LABELS,
  communityStatusOf,
  isCommunityBlockedOrSuspended,
  isCommunityPubliclyVisible,
  pushCommunityNotice,
  recordCommunityAdminHistory,
  recordCommunityAudit
} from './communities-admin.mjs';

export const communityActions = [
  'community_create',
  'community_join',
  'community_leave',
  'community_approve',
  'community_reject',
  'community_invite',
  'community_accept_invite',
  'community_decline_invite',
  'community_role',
  'community_remove_member',
  'community_update',
  'community_moderate_post',
  'community_report',
  'community_chat',
  'community_link_create',
  'community_link_revoke',
  'community_join_link',
  'community_pin',
  'community_unban',
  'community_comments',
  // v1.2 ações do Dono, Moderação granular (Parte V), mídia, suspensão, avisos e exclusão segura:
  'community_media',
  'community_delete',
  'community_transfer_owner',
  'community_post_approve',
  'community_post_reject',
  'community_post_hide',
  'community_member_warn',
  'community_member_suspend',
  'community_member_unsuspend',
  'community_report_decide',
  'community_announce',
  'community_visit',
  'community_mod_invite',
  'community_mod_invite_cancel',
  'community_mod_invite_respond',
  'community_mod_update_perms',
  'community_mod_suspend',
  'community_mod_reactivate',
  'community_mod_remove'
];

export const communityUploadActions = ['community_media'];

export const communityCategories = [
  'Projeto & Rede',
  'Saberes & Educação',
  'Território & Guardiões',
  'Cultura & Audiovisual',
  'Economia & Articulação',
  'Saúde & Bem-viver',
  'Música & Artes',
  'Línguas & Tradução',
  'Mulheres & Juventude',
  'Esporte & Lazer',
  'Notícias & Eventos',
  'Artesanato & Empreendedorismo'
];

// Parte V §28: Matriz completa de 22 permissões individuais por moderador (grupos A–E).
export const MOD_PERMISSION_GROUPS = [
  {
    id: 'posts',
    label: 'A. Publicações',
    items: [
      { id: 'posts_view_reported', label: 'Visualizar publicações denunciadas' },
      { id: 'posts_hide', label: 'Ocultar publicações' },
      { id: 'posts_delete', label: 'Excluir publicações' },
      { id: 'posts_pin', label: 'Fixar publicações importantes' },
      { id: 'posts_approve', label: 'Aprovar publicações pendentes' }
    ]
  },
  {
    id: 'comments',
    label: 'B. Comentários',
    items: [
      { id: 'comments_moderate', label: 'Moderar comentários' },
      { id: 'comments_hide', label: 'Ocultar comentários' },
      { id: 'comments_delete', label: 'Excluir comentários' },
      { id: 'comments_view_reported', label: 'Analisar comentários denunciados' }
    ]
  },
  {
    id: 'members',
    label: 'C. Participantes',
    items: [
      { id: 'members_view', label: 'Visualizar lista de participantes' },
      { id: 'members_approve', label: 'Aprovar solicitações de entrada' },
      { id: 'members_reject', label: 'Recusar solicitações de entrada' },
      { id: 'members_invite', label: 'Convidar participantes' },
      { id: 'members_remove', label: 'Remover participantes' },
      { id: 'members_block', label: 'Bloquear participantes' }
    ]
  },
  {
    id: 'reports',
    label: 'D. Denúncias',
    items: [
      { id: 'reports_view', label: 'Consultar denúncias' },
      { id: 'reports_analyze', label: 'Analisar ocorrências' },
      { id: 'reports_note', label: 'Registrar observações' },
      { id: 'reports_escalate_owner', label: 'Encaminhar denúncias ao dono' }
    ]
  },
  {
    id: 'org',
    label: 'E. Organização',
    items: [
      { id: 'org_view_info', label: 'Consultar informações da comunidade' },
      { id: 'org_announce', label: 'Publicar comunicados administrativos' },
      { id: 'org_pin_notice', label: 'Fixar avisos importantes' }
    ]
  }
];

export const ALL_MOD_PERMS = MOD_PERMISSION_GROUPS.flatMap(g => g.items.map(i => i.id));
const MOD_PERM_SET = new Set(ALL_MOD_PERMS);
const modPermsFrom = list => Object.fromEntries(ALL_MOD_PERMS.map(p => [p, list.includes(p)]));

export const MOD_PRESETS = {
  conteudo: {
    label: 'Moderação de conteúdo',
    perms: modPermsFrom(['posts_view_reported', 'posts_hide', 'posts_delete', 'posts_pin', 'posts_approve', 'comments_moderate', 'comments_hide', 'comments_delete', 'comments_view_reported', 'reports_view', 'reports_analyze', 'reports_note', 'reports_escalate_owner', 'org_view_info'])
  },
  participantes: {
    label: 'Gestão de participantes',
    perms: modPermsFrom(['members_view', 'members_approve', 'members_reject', 'members_invite', 'members_remove', 'members_block', 'org_view_info', 'org_announce'])
  },
  completa: {
    label: 'Moderação completa',
    perms: modPermsFrom(ALL_MOD_PERMS)
  }
};

const postingModes = ['open', 'staff'];
const LINK_DAYS = [1, 7, 30];
const DAY = 864e5;
const UUID_RE = /^[a-f0-9-]{36}$/;

const keyOf = me => `id:${me.id}`;
const todayKey = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);
const avatarUrl = id => id ? `/api/media?id=${id}` : '';
const slugify = value => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'comunidade';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    fail(400, 'Confira o texto e o limite de caracteres.');
  }
  return value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').trim();
}

function questionsOf(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length > 3) fail(400, 'Use até 3 perguntas de entrada.');
  return value.map(q => text(String(q ?? ''), 200, false)).filter(Boolean);
}

function cleanModPerms(raw) {
  const out = {};
  if (Array.isArray(raw)) {
    for (const p of ALL_MOD_PERMS) out[p] = raw.includes(p);
  } else if (raw && typeof raw === 'object') {
    for (const p of ALL_MOD_PERMS) out[p] = !!raw[p];
  } else {
    return modPermsFrom(ALL_MOD_PERMS);
  }
  return out;
}

function personAccount(state, key) {
  const acc = typeof key === 'string' && key.startsWith('id:') && (state.accounts || []).find(a => keyOf(a) === key);
  if (!acc) fail(404, 'Esta pessoa não tem conta nesta prévia.');
  return acc;
}

export const ownerOf = c => c.createdBy || c.admins?.[0] || '';
const activeLinks = c => (c.inviteLinks || []).filter(l => !l.revoked && (!l.expiresAt || l.expiresAt > Date.now()));
const isBanned = (c, key) => (c.banned || []).includes(key);

export function isMemberSuspended(c, memberKey, now = Date.now()) {
  const s = c.memberSuspensions?.[memberKey];
  if (!s) return null;
  if (s.until && s.until <= now) {
    delete c.memberSuspensions[memberKey];
    return null;
  }
  return s;
}

function roleOf(c, memberKey) {
  if (ownerOf(c) === memberKey) return 'owner';
  if (c.admins?.includes(memberKey)) return 'admin';
  if (c.moderators?.includes(memberKey)) return 'moderator';
  if (c.members?.includes(memberKey)) return 'member';
  return 'none';
}

function isModSuspended(c, memberKey) {
  return !!c.suspendedMods?.[memberKey];
}

function isStaff(c, memberKey) {
  if (c.admins?.includes(memberKey) || ownerOf(c) === memberKey) return true;
  return !!(c.moderators?.includes(memberKey) && !isModSuspended(c, memberKey));
}

export function hasModPerm(c, memberKey, perm) {
  if (!c || !memberKey) return false;
  if (ownerOf(c) === memberKey || c.admins?.includes(memberKey)) return true;
  if (!c.moderators?.includes(memberKey) || isModSuspended(c, memberKey)) return false;
  const custom = c.modPerms?.[memberKey];
  if (custom && typeof custom === 'object') return !!custom[perm];
  return MOD_PERM_SET.has(perm);
}

function permsForMember(c, memberKey) {
  if (ownerOf(c) === memberKey || c.admins?.includes(memberKey)) return modPermsFrom(ALL_MOD_PERMS);
  if (!c.moderators?.includes(memberKey) || isModSuspended(c, memberKey)) return null;
  const custom = c.modPerms?.[memberKey];
  return custom && typeof custom === 'object' ? custom : modPermsFrom(ALL_MOD_PERMS);
}

function remember(c, who, type, target = '', extra = {}) {
  c.history ||= [];
  c.history.push({ at: Date.now(), type, who, target, ...extra });
  if (c.history.length > 300) c.history = c.history.slice(-300);
}

function recordModLog(c, actorKey, actorName, action, target = '', result = '', reason = '') {
  c.modLog ||= [];
  c.modLog.push({ id: randomUUID(), at: Date.now(), actorKey, actorName, action, target, result, reason });
  if (c.modLog.length > 500) c.modLog = c.modLog.slice(-500);
}

export function ensureCommunities(state) {
  state.interests ||= {};
  if (!Array.isArray(state.communities) || !state.communities.length) {
    const joinedKeys = Object.entries(state.interests).filter(([, on]) => on).map(([id]) => `id:${id}`);
    state.communities = [
      {
        id: 'avaliacao-casa-opy',
        slug: 'avaliacao-casa-opy',
        name: 'Avaliação do Etnias',
        bio: 'Espaço oficial de testes, acompanhamento e troca sobre o Etnias.site 2.0.',
        category: 'Projeto & Rede',
        theme: 'Avaliação e feedback',
        visibility: 'public',
        status: 'ativa',
        coverTone: 'terracotta',
        description: 'Um grupo aberto para acompanhar e conversar sobre a atualização da plataforma, navegação, acessibilidade e próximos passos.',
        rules: 'Respeite a diversidade dos participantes. Compartilhe apenas conteúdos e relatos autorizados. Conhecimentos tradicionais restritos não devem ser publicados.',
        governanceNote: 'Espaço de homologação coordenado pela equipe do projeto Etnias.',
        createdAt: 1762250000000,
        members: [...new Set(joinedKeys)],
        admins: [],
        moderators: [],
        pendingRequests: [],
        invited: []
      },
      {
        id: 'saberes-e-formacao',
        slug: 'saberes-e-formacao',
        name: 'Trilhas de Saberes e Formação',
        bio: 'Trocas educativas, letramento digital e metodologias comunitárias.',
        category: 'Saberes & Educação',
        theme: 'Letramento digital',
        visibility: 'public',
        status: 'ativa',
        coverTone: 'forest',
        description: 'Espaço de diálogo sobre cursos comunitários, letramento digital, materiais educativos e trocas metodológicas.',
        rules: 'Cite sempre a autoria e a fonte dos materiais compartilhados. Não publique conteúdos pedagógicos de uso restrito sem autorização expressa.',
        governanceNote: 'Comunidade temática aberta com moderação colaborativa.',
        createdAt: 1762250100000,
        members: [],
        admins: [],
        moderators: [],
        pendingRequests: [],
        invited: []
      },
      {
        id: 'articulacao-territorial',
        slug: 'articulacao-territorial',
        name: 'Articulação Territorial e Ambiental',
        bio: 'Coletivo privado de registro socioambiental e defesa territorial.',
        category: 'Território & Guardiões',
        theme: 'Proteção territorial',
        visibility: 'private',
        status: 'ativa',
        coverTone: 'slate',
        description: 'Comunidade privada com entrada mediante aprovação para organização de registros ambientais e articulação de rede.',
        rules: 'Entrada restrita a membros aprovados. Não exponha coordenadas sensíveis, dados pessoais de terceiros ou situações de emergência imediata.',
        governanceNote: 'Visibilidade privada: publicações e lista detalhada de relatos ficam visíveis apenas para participantes aprovados.',
        createdAt: 1762250200000,
        members: [],
        admins: [],
        moderators: [],
        pendingRequests: [],
        invited: []
      },
      {
        id: 'audiovisual-e-memoria',
        slug: 'audiovisual-e-memoria',
        name: 'Audiovisual, Fotografia e Memória',
        bio: 'Rede de comunicadores, realizadores audiovisuais e fotógrafos indígenas.',
        category: 'Cultura & Audiovisual',
        theme: 'Fotografia',
        visibility: 'public',
        status: 'ativa',
        coverTone: 'ochre',
        description: 'Encontros entre comunicadores, realizadores audiovisuais e fotógrafos para divulgação de acervos e projetos culturais.',
        rules: 'Respeite os direitos de imagem, voz e autoria coletiva. Não gere nem publique representações artificiais atribuídas a povos específicos.',
        governanceNote: 'Respeito aos princípios CARE de soberania e governança sobre mídias e acervos.',
        createdAt: 1762250300000,
        members: [],
        admins: [],
        moderators: [],
        pendingRequests: [],
        invited: []
      }
    ];
  }
  const primary = state.communities.find(c => c.id === 'avaliacao-casa-opy');
  if (primary) {
    for (const [id, on] of Object.entries(state.interests)) {
      const k = `id:${id}`;
      if (on && !primary.members.includes(k)) primary.members.push(k);
    }
  }
  return state.communities;
}

function syncLegacyInterest(state, community, memberKey, joined) {
  if (community.id === 'avaliacao-casa-opy' && memberKey.startsWith('id:')) {
    state.interests ||= {};
    state.interests[memberKey.slice(3)] = !!joined;
  }
}

export function canViewCommunityContent(state, me, communityId, now = Date.now()) {
  if (!communityId) return true;
  const list = ensureCommunities(state);
  const c = list.find(item => item.id === communityId);
  if (!c || !isCommunityPubliclyVisible(c, now)) {
    const mine = me ? keyOf(me) : '';
    if (!c || isCommunityBlockedOrSuspended(c, now) || !mine) return false;
    // Dono acompanha sua comunidade mesmo antes da aprovação.
    return ownerOf(c) === mine;
  }
  if (c.visibility !== 'private') return true;
  // F5 (Ronda 4): ver os membros e os pedidos de uma comunidade privada e não poder abrir a página era um
  // fix pela metade — a equipa da rede modera o conteúdo, não só a lista de nomes.
  if (me && ['admin', 'moderator'].includes(me.role)) return true;
  return !!me && c.members.includes(keyOf(me));
}

export function canPostInCommunity(state, me, communityId, now = Date.now()) {
  const list = ensureCommunities(state);
  const c = list.find(item => item.id === communityId);
  if (!c || isCommunityBlockedOrSuspended(c, now)) fail(404, 'Comunidade não encontrada.');
  const mine = keyOf(me);
  if (!isCommunityPubliclyVisible(c, now) && ownerOf(c) !== mine) fail(403, 'Esta comunidade aguarda aprovação para receber publicações.');
  if (!c.members.includes(mine)) fail(403, 'Participe desta comunidade antes de publicar nela.');
  const susp = isMemberSuspended(c, mine, now);
  if (susp) fail(403, `Você está temporariamente suspenso nesta comunidade${susp.until ? ` até ${new Date(susp.until).toLocaleDateString('pt-BR')}` : ''}. Motivo: ${susp.reason}`);
  if (c.postingMode === 'staff' && !isStaff(c, mine)) {
    fail(403, 'Nesta comunidade só a administração e a moderação podem publicar. Você pode comentar e reagir.');
  }
  const maxPosts = Number(state.communitiesConfig?.settings?.maxPostsPerCommunity || 0);
  if (maxPosts > 0 && (state.posts || []).filter(p => p.communityId === c.id).length >= maxPosts) {
    fail(409, `Esta comunidade atingiu o limite técnico de ${maxPosts} publicações.`);
  }
  return c;
}

export async function communitiesPrepareUpload(body, account, { mediaInput, saveMedia }) {
  if (!account) fail(401, 'Entre para enviar imagens.');
  if (!['avatar', 'cover'].includes(body.kind)) fail(400, 'Escolha foto ou capa.');
  if (body.media === null) return null;
  const upload = mediaInput(body.media);
  if (!upload || upload.kind !== 'image' || !['image/png', 'image/jpeg', 'image/webp'].includes(upload.type)) {
    fail(400, 'Escolha uma imagem PNG, JPG ou WebP de até 2 MB.');
  }
  await saveMedia(upload.id, upload.bytes, upload.type);
  return upload;
}

export function communityMedia(state, id) {
  if (!UUID_RE.test(String(id || ''))) return null;
  const hit = (state.communities || []).some(c => c.avatarId === id || c.coverId === id);
  return hit ? { kind: 'image', name: 'comunidade.jpg' } : null;
}

function accountSummary(byKey, memberKey, c) {
  const acc = byKey.get(memberKey);
  const rawRole = roleOf(c, memberKey);
  return {
    key: memberKey,
    name: acc?.name || 'Participante',
    username: acc?.username || '',
    avatar: acc?.avatarUrl || avatarUrl(acc?.avatarId),
    role: rawRole === 'owner' ? 'admin' : rawRole,
    actualRole: rawRole,
    modSuspended: rawRole === 'moderator' ? isModSuspended(c, memberKey) : false
  };
}

export function projectCommunities(state, me, env = process.env) {
  const mine = keyOf(me);
  const viewerAcc = (state.accounts || []).find(a => keyOf(a) === mine);
  const viewerTeam = activeTeamEntry(state, viewerAcc, env);
  const viewerCentralRole = viewerAcc ? centralRoleOf(viewerAcc, env) : '';
  const isCentralStaff = !!viewerTeam && hasCentralPerm(state, viewerAcc, 'communities_view', env);
  const isCentralSuper = ['superadmin', 'admin'].includes(viewerCentralRole) || (!!viewerTeam && ['superadmin', 'admin'].includes(viewerTeam.role));
  const list = ensureCommunities(state);
  const byKey = new Map((state.accounts || []).map(a => [keyOf(a), a]));
  const postsCounts = new Map();
  const pendingPostsMap = new Map();
  for (const p of state.posts || []) {
    if (!p.communityId) continue;
    if (p.communityHidden) continue;
    if (p.communityApproval === 'pending') {
      pendingPostsMap.set(p.communityId, (pendingPostsMap.get(p.communityId) || 0) + 1);
      continue;
    }
    if (p.audience !== 'private' || p.authorId === me.id) {
      postsCounts.set(p.communityId, (postsCounts.get(p.communityId) || 0) + 1);
    }
  }
  const now = Date.now();
  return list.filter(c => {
    if (isCommunityBlockedOrSuspended(c, now)) return false;
    if (isCommunityPubliclyVisible(c, now)) return true;
    // Comunidades em análise/correção só aparecem para quem criou ou equipe central.
    return ownerOf(c) === mine || isCentralStaff;
  }).sort((a, b) => Number(!!b.featured) - Number(!!a.featured)).map(c => {
    const joined = c.members.includes(mine);
    const pending = (c.pendingRequests || []).includes(mine);
    const invited = (c.invited || []).includes(mine);
    const actualRole = roleOf(c, mine);
    const role = actualRole === 'owner' ? 'admin' : actualRole;
    const staff = isStaff(c, mine) || ['admin', 'moderator'].includes(me.role);
    const isAdminOrOwner = actualRole === 'owner' || actualRole === 'admin' || isCentralSuper;
    const isOwner = ownerOf(c) === mine;
    const canSeeMembers = c.visibility === 'public' || joined || staff;
    // P1-3 (UTAC UX-FIX, Ronda 2): a lista de membros é superfície pública da rede. Durante a carência de 30 dias
    // (ou com a conta desativada) o nome dela saía aqui — a pertença a uma comunidade é dado sensível. Quem modera
    // ESTA comunidade continua a ver todos (precisa de gerir pedidos e membros); os pares não.
    const membroOculto = k => { const a = byKey.get(k); return !!a && (a.deletionRequestedAt || a.deactivatedAt); };
    const visibleMembers = staff ? c.members : c.members.filter(k => !membroOculto(k));
    const members = canSeeMembers
      ? visibleMembers.map(k => accountSummary(byKey, k, c))
      : [];
    const sampleMembers = (c.visibility === 'public' || joined || staff)
      ? c.members.slice(0, 6).map(k => accountSummary(byKey, k, c))
      : [];
    const myInvite = (c.modInvites || []).find(i => i.memberKey === mine && i.status === 'aguardando_resposta') || null;
    const postsCount = postsCounts.get(c.id) || 0;
    const st = communityStatusOf(c);
    const totalViews = Object.values(c.views || {}).reduce((s, n) => s + Number(n || 0), 0);
    return {
      id: c.id,
      slug: c.slug || c.id,
      name: c.name,
      bio: c.bio || '',
      category: c.category,
      theme: c.theme || '',
      visibility: c.visibility,
      status: st,
      statusLabel: COMMUNITY_STATUS_LABELS[st] || st,
      correctionNote: isOwner || isAdminOrOwner ? (c.correctionNote || '') : '',
      rejectedReason: isOwner || isAdminOrOwner ? (c.rejectedReason || '') : '',
      coverTone: c.coverTone || 'terracotta',
      avatar: avatarUrl(c.avatarId),
      cover: avatarUrl(c.coverId),
      featured: !!c.featured,
      description: c.description,
      rules: c.rules || '',
      governanceNote: c.governanceNote || '',
      createdAt: c.createdAt,
      membersCount: staff ? c.members.length : visibleMembers.length,
      postsCount,
      pendingPostsCount: hasModPerm(c, mine, 'posts_approve') ? (pendingPostsMap.get(c.id) || 0) : 0,
      viewsTotal: totalViews,
      ownerKey: ownerOf(c),
      owner: accountSummary(byKey, ownerOf(c), c),
      isOwner,
      pinnedPostId: c.pinnedPostId || '',
      commentsOff: !!c.commentsOff,
      requireJoinApproval: !!c.requireJoinApproval,
      requirePostApproval: !!c.requirePostApproval,
      allowMemberInvites: c.allowMemberInvites !== false,
      chatEnabled: c.chatEnabled !== false,
      defaultPostVisibility: c.defaultPostVisibility === 'private' ? 'private' : 'public',
      banned: staff ? (c.banned || []).map(k => accountSummary(byKey, k, c)) : [],
      memberSuspensions: staff ? Object.entries(c.memberSuspensions || {}).filter(([, s]) => !s.until || s.until > now).map(([k, s]) => ({ ...accountSummary(byKey, k, c), ...s })) : [],
      history: staff ? (c.history || []).slice(-50).reverse().map(h => ({ ...h, whoName: byKey.get(h.who)?.name || 'Alguém', targetName: h.target ? (byKey.get(h.target)?.name || 'Alguém') : '' })) : [],
      modLog: staff ? (c.modLog || []).slice(-100).reverse().map(l => ({ ...l, targetName: l.target?.startsWith('id:') ? (byKey.get(l.target)?.name || l.target) : l.target })) : [],
      modTeam: isAdminOrOwner ? {
        active: (c.moderators || []).map(k => ({
          ...accountSummary(byKey, k, c),
          appointedAt: c.modMeta?.[k]?.appointedAt || c.createdAt,
          appointedBy: c.modMeta?.[k]?.appointedByName || 'Dono',
          status: isModSuspended(c, k) ? 'suspenso' : 'ativo',
          perms: permsForMember(c, k) || {}
        })),
        invites: (c.modInvites || []).filter(i => i.status === 'aguardando_resposta').map(i => ({
          ...i,
          name: byKey.get(i.memberKey)?.name || 'Usuário',
          username: byKey.get(i.memberKey)?.username || '',
          avatar: avatarUrl(byKey.get(i.memberKey)?.avatarId)
        })),
        history: (c.modInviteHistory || []).slice(-40).reverse()
      } : null,
      notices: (c.notices || []).slice(-10).reverse(),
      reports: hasModPerm(c, mine, 'reports_view')
        ? (state.communityReports || []).filter(r => r.communityId === c.id).slice(-50).reverse().map(r => ({ ...r, reporterName: byKey.get(r.authorKey)?.name || 'Participante' }))
        : [],
      joined,
      chatKey: joined && c.chatEnabled !== false ? chatKeyOf(state, c) : '',
      pending,
      invited,
      myModInvite: myInvite ? { id: myInvite.id, perms: myInvite.perms, createdAt: myInvite.createdAt, invitedByName: byKey.get(ownerOf(c))?.name || 'Dono' } : null,
      myModPerms: permsForMember(c, mine),
      role,
      actualRole,
      canManage: isAdminOrOwner,
      canModerate: staff,
      members,
      // P1-3 (Ronda 2b): o bloco de staff segue a mesma projecção — uma administradora em exclusão não pode
      // continuar nomeada em `admins`/`moderators` com `members` já vazio. Staff global continua a ver.
      admins: c.admins.filter(k => staff || !membroOculto(k)).map(k => accountSummary(byKey, k, c)),
      sampleMembers,
      moderators: (c.moderators || []).filter(k => staff || !membroOculto(k)).map(k => accountSummary(byKey, k, c)),
      entryQuestions: c.entryQuestions || [],
      postingMode: c.postingMode === 'staff' ? 'staff' : 'open',
      canPost: joined && !isMemberSuspended(c, mine, now) && (c.postingMode !== 'staff' || staff),
      inviteLinks: staff ? activeLinks(c).map(l => ({ token: l.token, createdAt: l.createdAt, expiresAt: l.expiresAt, uses: l.uses || 0 })) : [],
      pendingRequests: hasModPerm(c, mine, 'members_view') || staff
        ? (c.pendingRequests || []).map(k => ({ ...accountSummary(byKey, k, c), answers: c.requestAnswers?.[k]?.answers || [] }))
        : []
    };
  });
}

export function communityStatsView(state, me, communityId, now = Date.now()) {
  const list = ensureCommunities(state);
  const c = list.find(x => x.id === communityId && !isCommunityBlockedOrSuspended(x, now));
  if (!c) fail(404, 'Comunidade não encontrada.');
  const mine = keyOf(me);
  if (!isStaff(c, mine)) fail(403, 'Apenas a administração e moderação da comunidade consultam as estatísticas.');

  const byKey = new Map((state.accounts || []).map(a => [keyOf(a), a]));
  const cPosts = (state.posts || []).filter(p => p.communityId === c.id);
  const joinMap = c.memberJoinedAt || {};
  const members7d = Object.values(joinMap).filter(t => t >= now - 7 * DAY).length;
  const members30d = Object.values(joinMap).filter(t => t >= now - 30 * DAY).length;

  const series = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(now - (13 - i) * DAY); d.setHours(0, 0, 0, 0);
    const start = d.getTime(), end = start + DAY, k = d.toISOString().slice(0, 10);
    return {
      day: start,
      views: Number(c.views?.[k] || 0),
      posts: cPosts.filter(p => p.createdAt >= start && p.createdAt < end).length,
      members: Object.values(joinMap).filter(t => t >= start && t < end).length
    };
  });

  const topPosts = cPosts
    .map(p => ({
      id: p.id,
      author: p.author,
      text: (p.text || 'Publicação com mídia').slice(0, 120),
      reactions: Object.values(p.reactions || {}).filter(Boolean).length,
      comments: (p.comments || []).length,
      shares: p.shares || 0
    }))
    .sort((a, b) => (b.reactions + b.comments * 2 + b.shares) - (a.reactions + a.comments * 2 + a.shares))
    .slice(0, 5);

  const participantMap = new Map();
  for (const p of cPosts) {
    const k = `id:${p.authorId}`;
    participantMap.set(k, (participantMap.get(k) || 0) + 1);
  }
  const topMembers = [...participantMap.entries()]
    .map(([k, postsCount]) => ({ key: k, name: byKey.get(k)?.name || 'Participante', postsCount }))
    .sort((a, b) => b.postsCount - a.postsCount)
    .slice(0, 8);

  return {
    communityId: c.id,
    membersTotal: (c.members || []).length,
    members7d,
    members30d,
    postsTotal: cPosts.length,
    commentsTotal: cPosts.reduce((s, p) => s + (p.comments || []).length, 0),
    interactionsTotal: cPosts.reduce((s, p) => s + Object.values(p.reactions || {}).filter(Boolean).length + (p.comments || []).length + (p.shares || 0), 0),
    viewsTotal: Object.values(c.views || {}).reduce((s, n) => s + Number(n || 0), 0),
    views7d: series.slice(-7).reduce((s, x) => s + x.views, 0),
    series,
    topPosts,
    topMembers
  };
}

function chatKeyOf(state, c) { const g = (state.chatGroups || []).find(item => item.communityId === c.id); return g ? `group:${g.id}` : ''; }
export function syncCommunityChat(state, c) {
  const g = (state.chatGroups || []).find(item => item.communityId === c.id);
  if (!g) return null;
  const now = Date.now();
  g.joinedAt ||= {};
  g.joinedAfter ||= {};
  for (const k of c.members) if (!g.members.includes(k)) { g.joinedAfter[k] = state.dms?.at(-1)?.id || null; g.joinedAt[k] = now; }
  g.name = c.name;
  g.members = [...c.members];
  g.admins = [...new Set([...(c.admins || []), ...(c.moderators || [])])].filter(k => c.members.includes(k));
  g.invited = [];
  return g;
}

export function communityAction(state, me, body, upload = null, env = process.env) {
  const mine = keyOf(me);
  const meTeam = activeTeamEntry(state, me, env);
  const meCentralRole = centralRoleOf(me, env);
  const isCentralSuper = ['superadmin', 'admin'].includes(meCentralRole) || (!!meTeam && ['superadmin', 'admin'].includes(meTeam.role));
  const list = ensureCommunities(state);
  const now = Date.now();

  if (body.action === 'community_media') {
    if (!upload) fail(400, 'Selecione uma imagem.');
    if (body.communityId) {
      const target = list.find(item => item.id === body.communityId && !isCommunityBlockedOrSuspended(item, now));
      if (!target) fail(404, 'Comunidade não encontrada.');
      if (!target.admins.includes(mine) && ownerOf(target) !== mine && !isCentralSuper) fail(403, 'Apenas o dono ou administradores alteram foto e capa.');
      if (body.kind === 'avatar') target.avatarId = upload.id;
      else target.coverId = upload.id;
      remember(target, mine, body.kind === 'avatar' ? 'avatar_updated' : 'cover_updated');
    }
    return { mediaId: upload.id, url: `/api/media?id=${upload.id}`, silent: !body.communityId };
  }

  if (body.action === 'community_create') {
    const cfgSettings = state.communitiesConfig?.settings || null;
    if (cfgSettings && cfgSettings.moduleEnabled === false) {
      fail(403, 'A criação de novas comunidades está temporariamente pausada pela administração central.');
    }
    const adminAutoApprove = !!cfgSettings?.autoApproveAdmins && !!activeTeamEntry(state, me, env);
    const needsApproval = !adminAutoApprove && (!!cfgSettings?.requireApproval || !!body.submitForApproval);
    const maxPerUser = Number(cfgSettings?.maxCommunitiesPerUser || 10);
    const maxTotal = Number(cfgSettings?.maxCommunitiesTotal || 5000);
    const minNameLen = Number(cfgSettings?.minNameLength || 3);
    if (list.filter(c => c.createdBy === mine || (!c.createdBy && c.admins?.[0] === mine)).length >= maxPerUser) {
      fail(409, `Você já criou ${maxPerUser} comunidades. Fale com a equipe Etnias se precisar de mais.`);
    }
    if (list.length >= maxTotal) fail(409, 'A rede atingiu o limite de comunidades. Fale com a equipe Etnias.');
    const name = text(body.name, 60);
    if (name.length < minNameLen) fail(400, `O nome da comunidade precisa ter pelo menos ${minNameLen} caracteres.`);
    const allowedCats = activeCommunityCategoriesOf(state);
    const validCatNames = new Set(cfgSettings?.requireActiveCategory
      ? allowedCats.map(c => c.name)
      : [...communityCategories, ...allowedCats.map(c => c.name)]);
    const category = validCatNames.has(body.category)
      ? body.category
      : (cfgSettings?.requireActiveCategory && body.category ? fail(400, 'Escolha uma categoria ativa cadastrada na plataforma.') : (allowedCats[0]?.name || communityCategories[0]));
    const theme = text(String(body.theme ?? ''), 60, false);
    if (body.visibility === 'private' && cfgSettings && cfgSettings.allowPrivateCommunities === false) {
      fail(403, 'Comunidades privadas estão temporariamente desabilitadas nas configurações gerais.');
    }
    const visibility = body.visibility === 'private' ? 'private' : 'public';
    const bio = text(String(body.bio ?? ''), 240, false);
    const description = text(body.description, 600);
    const rules = text(body.rules || 'Respeite os participantes e compartilhe apenas conteúdos autorizados.', 1000, false);
    const governanceNote = text(body.governanceNote || (visibility === 'private'
      ? 'Comunidade privada: solicitações de entrada passam pela administração.'
      : 'Comunidade aberta: qualquer pessoa autenticada pode participar e publicar.'), 300, false);
    const coverTone = ['terracotta', 'forest', 'slate', 'ochre'].includes(body.coverTone) ? body.coverTone : 'terracotta';
    const baseSlug = slugify(name);
    const id = list.some(c => c.id === baseSlug) ? `${baseSlug}-${randomUUID().slice(0, 6)}` : baseSlug;

    // §17: solicitações criadas via app com communitiesConfig ativo (ou submitForApproval) passam por aprovação central.
    const status = needsApproval ? 'aguardando_aprovacao' : 'ativa';

    const comm = {
      id,
      slug: id,
      name,
      bio,
      category,
      theme,
      visibility,
      coverTone,
      avatarId: UUID_RE.test(String(body.avatarId || '')) ? String(body.avatarId) : '',
      coverId: UUID_RE.test(String(body.coverId || '')) ? String(body.coverId) : '',
      description,
      rules,
      governanceNote,
      entryQuestions: visibility === 'private' ? (questionsOf(body.entryQuestions) || []) : [],
      postingMode: postingModes.includes(body.postingMode) ? body.postingMode : (cfgSettings?.defaultPostingMode === 'staff' ? 'staff' : 'open'),
      requireJoinApproval: visibility === 'public' ? (body.requireJoinApproval !== undefined ? !!body.requireJoinApproval : !!cfgSettings?.defaultRequireJoinApproval) : true,
      requirePostApproval: !!body.requirePostApproval,
      allowMemberInvites: body.allowMemberInvites !== undefined ? !!body.allowMemberInvites : (cfgSettings ? cfgSettings.allowMemberInvitesDefault !== false : true),
      chatEnabled: body.chatEnabled !== undefined ? !!body.chatEnabled : true,
      defaultPostVisibility: visibility === 'private' ? 'private' : (body.defaultPostVisibility === 'private' ? 'private' : 'public'),
      status,
      ...(adminAutoApprove ? { approvedAt: now, approvedBy: me.name || 'Administração' } : {}),
      submittedAt: now,
      createdAt: now,
      createdBy: mine,
      members: [mine],
      memberJoinedAt: { [mine]: now },
      admins: [mine],
      moderators: [],
      modPerms: {},
      modMeta: {},
      modInvites: [],
      pendingRequests: [],
      invited: []
    };
    if (needsApproval) {
      recordCommunityAdminHistory(comm, { id: me.id, name: me.name || 'Criador' }, 'Solicitação enviada para aprovação central', '', status);
    }
    list.push(comm);
    return { createdId: id, status };
  }

  if (body.action === 'community_join_link') {
    const token = typeof body.token === 'string' ? body.token : '';
    const target = token.length >= 20 && token.length <= 64 ? list.find(item => !isCommunityBlockedOrSuspended(item, now) && (item.inviteLinks || []).some(l => l.token === token)) : null;
    const link = target && activeLinks(target).find(l => l.token === token);
    if (!link) fail(404, 'Este convite não vale mais. Peça um novo link a quem convidou.');
    if (!isCommunityPubliclyVisible(target, now)) fail(403, 'Esta comunidade aguarda aprovação.');
    if (isBanned(target, mine)) fail(403, 'Você não pode entrar nesta comunidade. Fale com a administração dela.');
    target.members ||= []; target.admins ||= []; target.moderators ||= []; target.pendingRequests ||= []; target.invited ||= [];
    if (!target.members.includes(mine)) {
      target.members.push(mine);
      target.memberJoinedAt ||= {}; target.memberJoinedAt[mine] = now;
      target.invited = target.invited.filter(k => k !== mine);
      target.pendingRequests = target.pendingRequests.filter(k => k !== mine);
      link.uses = (link.uses || 0) + 1;
      target.history ||= [];
      target.history.push({ at: now, type: 'join_link', who: mine });
      syncLegacyInterest(state, target, mine, true);
    }
    return { joinedId: target.id };
  }

  const c = list.find(item => item.id === body.communityId && !isCommunityBlockedOrSuspended(item, now));
  if (!c) fail(404, 'Comunidade não encontrada.');
  c.members ||= [];
  c.admins ||= [];
  c.moderators ||= [];
  c.pendingRequests ||= [];
  c.invited ||= [];

  if (body.action === 'community_visit') {
    if (!canViewCommunityContent(state, me, c.id)) return { silent: true };
    if (state.communitiesConfig?.settings?.trackVisits === false) return { silent: true };
    c.views ||= {};
    const k = todayKey(now);
    c.views[k] = Number(c.views[k] || 0) + 1;
    return { silent: true };
  }

  if (body.action === 'community_delete') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono pode excluir a comunidade.');
    const idx = list.findIndex(x => x.id === c.id);
    if (idx < 0) fail(404, 'Comunidade não encontrada.');
    list.splice(idx, 1);
    if (state.posts) {
      for (const p of state.posts) {
        if (p.communityId === c.id) p.communityId = '';
      }
    }
    recordCommunityAudit(state, { id: me.id, name: me.name || 'Dono' }, 'Comunidade removida pelo dono', c.id, c.name, 'removida', text(String(body.reason || 'Exclusão solicitada pelo criador'), 300, false));
    return { deletedId: c.id };
  }

  if (body.action === 'community_transfer_owner') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono atual pode transferir a propriedade.');
    const target = String(body.memberKey || '');
    personAccount(state, target);
    if (target === mine) fail(400, 'Você já é o dono desta comunidade.');
    if (!c.admins.includes(target)) fail(400, 'A propriedade só pode ser transferida para um Administrador ativo da comunidade.');
    c.createdBy = target;
    c.admins = [target, ...c.admins.filter(k => k !== target && k !== mine), mine];
    remember(c, mine, 'transfer_owner', target);
    pushCommunityNotice(state, target, `Você agora é o dono de "${c.name}"`, 'A propriedade da comunidade foi transferida para você.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    return {};
  }

  if (body.action === 'community_chat') {
    if (!c.members.includes(mine)) fail(403, 'Entre na comunidade para participar da conversa.');
    if (c.chatEnabled === false) fail(403, 'O bate-papo desta comunidade foi desativado pela administração.');
    state.chatGroups ||= [];
    if (!state.chatGroups.some(g => g.communityId === c.id)) state.chatGroups.push({ id: randomUUID(), communityId: c.id, name: c.name, description: '', members: [], admins: [], invited: [], joinedAt: {} });
    syncCommunityChat(state, c);
    return { chatKey: chatKeyOf(state, c) };
  }

  if (body.action === 'community_link_create') {
    const cfgSettings = state.communitiesConfig?.settings || null;
    if (cfgSettings && cfgSettings.allowInviteLinks === false) {
      fail(403, 'A criação de links de convite está desabilitada nas configurações gerais.');
    }
    if (!isStaff(c, mine) && !hasModPerm(c, mine, 'members_invite')) fail(403, 'Só a administração ou a moderação autorizada cria links de convite.');
    const days = LINK_DAYS.includes(Number(body.days)) ? Number(body.days) : 7;
    const maxLinks = Number(cfgSettings?.maxInviteLinksPerCommunity || 10);
    c.inviteLinks = activeLinks(c);
    if (c.inviteLinks.length >= maxLinks) fail(409, `Já existem ${maxLinks} links ativos. Revogue algum antes de criar outro.`);
    c.inviteLinks.push({ token: randomBytes(24).toString('base64url'), createdBy: mine, createdAt: now, expiresAt: now + days * DAY, uses: 0 });
    c.history ||= []; c.history.push({ at: now, type: 'link_created', who: mine });
    return {};
  }

  if (body.action === 'community_link_revoke') {
    if (!isStaff(c, mine) && !hasModPerm(c, mine, 'members_invite')) fail(403, 'Só a administração ou a moderação revoga links de convite.');
    const link = (c.inviteLinks || []).find(l => l.token === body.token);
    if (!link) fail(404, 'Link não encontrado.');
    link.revoked = true;
    c.history ||= []; c.history.push({ at: now, type: 'link_revoked', who: mine });
    return {};
  }

  if (body.action === 'community_join') {
    if (c.members.includes(mine)) {
      if (c.admins.includes(mine) && c.admins.length === 1 && c.members.length > 1) {
        fail(409, 'Defina outra pessoa administradora antes de sair da comunidade.');
      }
      c.members = c.members.filter(k => k !== mine);
      c.admins = c.admins.filter(k => k !== mine);
      c.moderators = c.moderators.filter(k => k !== mine);
      syncLegacyInterest(state, c, mine, false);
      return {};
    }
    if (!isCommunityPubliclyVisible(c)) fail(403, 'Esta comunidade ainda aguarda aprovação para receber novos participantes.');
    if (isBanned(c, mine)) fail(403, 'Você não pode entrar nesta comunidade. Fale com a administração dela.');
    const needsJoinApproval = c.visibility === 'private' || !!c.requireJoinApproval;
    if (needsJoinApproval && !c.invited.includes(mine)) {
      c.requestAnswers ||= {};
      if (c.pendingRequests.includes(mine)) {
        c.pendingRequests = c.pendingRequests.filter(k => k !== mine);
        delete c.requestAnswers[mine];
      } else {
        const questions = c.entryQuestions || [];
        if (questions.length) {
          if (!Array.isArray(body.answers) || body.answers.length !== questions.length) fail(400, 'Responda às perguntas de entrada da comunidade.');
          c.requestAnswers[mine] = { answers: body.answers.map(a => text(String(a ?? ''), 500)), at: now };
        }
        c.pendingRequests.push(mine);
      }
      return {};
    }
    c.invited = c.invited.filter(k => k !== mine);
    c.pendingRequests = c.pendingRequests.filter(k => k !== mine);
    c.members.push(mine);
    c.memberJoinedAt ||= {}; c.memberJoinedAt[mine] = now;
    if (!c.admins.length && c.id !== 'avaliacao-casa-opy' && c.members.length === 1) {
      c.admins.push(mine);
    }
    syncLegacyInterest(state, c, mine, true);
    return {};
  }

  if (body.action === 'community_leave') {
    if (!c.members.includes(mine)) fail(400, 'Você não participa desta comunidade.');
    if (c.admins.includes(mine) && c.admins.length === 1 && c.members.length > 1) {
      fail(409, 'Defina outra pessoa administradora antes de sair da comunidade.');
    }
    c.members = c.members.filter(k => k !== mine);
    c.admins = c.admins.filter(k => k !== mine);
    c.moderators = c.moderators.filter(k => k !== mine);
    syncLegacyInterest(state, c, mine, false);
    return {};
  }

  if (body.action === 'community_accept_invite' || body.action === 'community_decline_invite') {
    if (!c.invited.includes(mine)) fail(404, 'Convite não encontrado.');
    c.invited = c.invited.filter(k => k !== mine);
    c.pendingRequests = c.pendingRequests.filter(k => k !== mine);
    if (body.action === 'community_accept_invite' && isBanned(c, mine)) fail(403, 'Você não pode entrar nesta comunidade. Fale com a administração dela.');
    if (body.action === 'community_accept_invite' && !c.members.includes(mine)) {
      c.members.push(mine);
      c.memberJoinedAt ||= {}; c.memberJoinedAt[mine] = now;
      syncLegacyInterest(state, c, mine, true);
    }
    return {};
  }

  if (body.action === 'community_invite') {
    if (!c.members.includes(mine)) fail(403, 'Apenas participantes podem convidar pessoas.');
    if (c.allowMemberInvites === false && !hasModPerm(c, mine, 'members_invite')) {
      fail(403, 'Convites estão restritos à administração e moderação.');
    }
    if (isBanned(c, body.memberKey)) fail(409, 'Esta pessoa foi bloqueada nesta comunidade.');
    if (c.visibility === 'private' && !hasModPerm(c, mine, 'members_invite')) {
      fail(403, 'Em comunidades privadas, apenas a administração ou moderação envia convites diretos.');
    }
    const target = body.memberKey;
    personAccount(state, target);
    if (!c.members.includes(target) && !c.invited.includes(target)) {
      c.invited.push(target);
      pushCommunityNotice(state, target, `Convite para "${c.name}"`, `${me.name || 'Alguém'} convidou você para participar da comunidade.`, `/grupos/?c=${encodeURIComponent(c.id)}`);
    }
    return {};
  }

  if (body.action === 'community_approve' || body.action === 'community_reject') {
    const needed = body.action === 'community_approve' ? 'members_approve' : 'members_reject';
    if (!hasModPerm(c, mine, needed)) fail(403, 'Você não tem permissão para decidir solicitações de entrada.');
    const target = body.memberKey;
    personAccount(state, target);
    if (!c.pendingRequests.includes(target)) fail(404, 'Solicitação não encontrada.');
    c.pendingRequests = c.pendingRequests.filter(k => k !== target);
    if (c.requestAnswers) delete c.requestAnswers[target];
    remember(c, mine, body.action === 'community_approve' ? 'approve' : 'reject', target);
    recordModLog(c, mine, me.name || 'Equipe', body.action === 'community_approve' ? 'Aprovou solicitação de entrada' : 'Recusou solicitação de entrada', target);
    if (body.action === 'community_approve' && !c.members.includes(target)) {
      c.members.push(target);
      c.memberJoinedAt ||= {}; c.memberJoinedAt[target] = now;
      syncLegacyInterest(state, c, target, true);
      pushCommunityNotice(state, target, `Solicitação aprovada em "${c.name}"`, 'Você agora participa desta comunidade.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    }
    return {};
  }

  if (body.action === 'community_role') {
    if (ownerOf(c) !== mine) fail(403, 'Só quem criou a comunidade nomeia administração e moderação.');
    const target = body.memberKey;
    if (target === ownerOf(c)) fail(409, 'Quem criou a comunidade continua na administração.');
    personAccount(state, target);
    if (!c.members.includes(target)) fail(404, 'Participante não encontrado na comunidade.');
    if (!['admin', 'moderator', 'member'].includes(body.role)) fail(400, 'Papel inválido.');
    if (target === mine && body.role !== 'admin' && c.admins.length === 1) {
      fail(409, 'A comunidade precisa de pelo menos uma pessoa administradora.');
    }
    c.admins = c.admins.filter(k => k !== target);
    c.moderators = c.moderators.filter(k => k !== target);
    if (body.role === 'admin') c.admins.push(target);
    if (body.role === 'moderator') {
      c.moderators.push(target);
      c.modPerms ||= {};
      c.modPerms[target] ||= modPermsFrom(ALL_MOD_PERMS);
      c.modMeta ||= {};
      c.modMeta[target] = { appointedAt: now, appointedBy: mine, appointedByName: me.name || 'Dono' };
    }
    remember(c, mine, 'role', target, { role: body.role });
    return {};
  }

  // ---------- PARTE V: GERENCIAMENTO DE MODERADORES (§§24–35) ----------
  if (body.action === 'community_mod_invite') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono da comunidade pode convidar moderadores.');
    const cfgSettings = state.communitiesConfig?.settings || null;
    if (cfgSettings && cfgSettings.allowInternalModerators === false) {
      fail(403, 'A nomeação de novos moderadores internos está pausada nas configurações gerais.');
    }
    const maxMods = Number(cfgSettings?.maxModeratorsPerCommunity || 20);
    if ((c.moderators || []).length >= maxMods) {
      fail(409, `Limite de ${maxMods} moderadores atingido nesta comunidade.`);
    }
    const target = String(body.memberKey || '');
    const targetAcc = personAccount(state, target);
    if (target === ownerOf(c)) fail(400, 'O dono já administra toda a comunidade.');
    if (isBanned(c, target)) fail(409, 'Esta pessoa está bloqueada na comunidade.');
    c.modInvites ||= [];
    if (c.moderators.includes(target)) fail(409, 'Esta pessoa já faz parte da equipe de moderação.');
    if (c.modInvites.some(i => i.memberKey === target && i.status === 'aguardando_resposta')) {
      fail(409, 'Já existe um convite de moderação aguardando resposta desta pessoa.');
    }
    const perms = cleanModPerms(body.perms);
    const inv = { id: randomUUID(), memberKey: target, perms, status: 'aguardando_resposta', createdAt: now, invitedBy: mine };
    c.modInvites.push(inv);
    c.modInviteHistory ||= [];
    c.modInviteHistory.push({ at: now, type: 'convite_enviado', memberKey: target, memberName: targetAcc.name, byName: me.name || 'Dono', status: 'aguardando_resposta' });
    recordModLog(c, mine, me.name || 'Dono', 'Convidou usuário para moderação', target, 'aguardando_resposta');
    pushCommunityNotice(state, target, `Convite para moderar "${c.name}"`, `${me.name || 'O responsável'} convidou você para integrar a equipe de moderação. Aceite ou recuse na página de Comunidades.`, `/grupos/?c=${encodeURIComponent(c.id)}`);
    return { inviteId: inv.id };
  }

  if (body.action === 'community_mod_invite_cancel') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono cancela convites de moderação.');
    const inv = (c.modInvites || []).find(i => i.id === String(body.inviteId || '') && i.status === 'aguardando_resposta');
    if (!inv) fail(404, 'Convite pendente não encontrado.');
    inv.status = 'cancelado';
    inv.resolvedAt = now;
    c.modInviteHistory ||= [];
    c.modInviteHistory.push({ at: now, type: 'convite_cancelado', memberKey: inv.memberKey, memberName: (state.accounts || []).find(a => keyOf(a) === inv.memberKey)?.name || '', byName: me.name || 'Dono', status: 'cancelado' });
    recordModLog(c, mine, me.name || 'Dono', 'Cancelou convite de moderação', inv.memberKey, 'cancelado');
    return {};
  }

  if (body.action === 'community_mod_invite_respond') {
    const inv = (c.modInvites || []).find(i => (body.inviteId ? i.id === body.inviteId : i.memberKey === mine) && i.memberKey === mine && i.status === 'aguardando_resposta');
    if (!inv) fail(404, 'Convite de moderação não encontrado.');
    const accept = !!body.accept;
    inv.status = accept ? 'aceito' : 'recusado';
    inv.resolvedAt = now;
    const targetAcc = (state.accounts || []).find(a => keyOf(a) === mine);
    c.modInviteHistory ||= [];
    c.modInviteHistory.push({ at: now, type: accept ? 'convite_aceito' : 'convite_recusado', memberKey: mine, memberName: targetAcc?.name || me.name || '', status: inv.status });
    if (accept) {
      if (!c.members.includes(mine)) {
        c.members.push(mine);
        c.memberJoinedAt ||= {}; c.memberJoinedAt[mine] = now;
      }
      if (!c.moderators.includes(mine)) c.moderators.push(mine);
      c.modPerms ||= {}; c.modPerms[mine] = inv.perms || modPermsFrom(ALL_MOD_PERMS);
      c.modMeta ||= {}; c.modMeta[mine] = { appointedAt: now, appointedBy: ownerOf(c), appointedByName: (state.accounts || []).find(a => keyOf(a) === ownerOf(c))?.name || 'Dono' };
      if (c.suspendedMods) delete c.suspendedMods[mine];
      syncCommunityChat(state, c);
      recordModLog(c, mine, me.name || 'Moderador', 'Aceitou convite de moderação', mine, 'aceito');
    } else {
      recordModLog(c, mine, me.name || 'Usuário', 'Recusou convite de moderação', mine, 'recusado');
    }
    pushCommunityNotice(state, ownerOf(c), accept ? `Convite de moderação aceito em "${c.name}"` : `Convite de moderação recusado em "${c.name}"`, `${me.name || 'O usuário'} ${accept ? 'agora integra' : 'recusou integrar'} a equipe de moderação.`, `/grupos/?c=${encodeURIComponent(c.id)}`);
    return { accepted: accept };
  }

  if (body.action === 'community_mod_update_perms') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono altera permissões de moderadores.');
    const target = String(body.memberKey || '');
    if (!c.moderators.includes(target)) fail(404, 'Moderador não encontrado na equipe.');
    c.modPerms ||= {};
    c.modPerms[target] = cleanModPerms(body.perms);
    recordModLog(c, mine, me.name || 'Dono', 'Alterou permissões do moderador', target, 'atualizado');
    pushCommunityNotice(state, target, `Permissões atualizadas em "${c.name}"`, 'O responsável pela comunidade atualizou suas permissões de moderação.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    return {};
  }

  if (body.action === 'community_mod_suspend' || body.action === 'community_mod_reactivate') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono suspende ou reativa permissões de moderadores.');
    const target = String(body.memberKey || '');
    if (!c.moderators.includes(target)) fail(404, 'Moderador não encontrado na equipe.');
    c.suspendedMods ||= {};
    const reason = text(String(body.reason ?? ''), 300, false);
    if (body.action === 'community_mod_suspend') {
      c.suspendedMods[target] = { at: now, by: mine, reason };
      recordModLog(c, mine, me.name || 'Dono', 'Suspendeu temporariamente permissões do moderador', target, 'suspenso', reason);
      pushCommunityNotice(state, target, `Permissões de moderação suspensas em "${c.name}"`, reason || 'O dono suspendeu temporariamente suas permissões de moderação. Você continua participante.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    } else {
      delete c.suspendedMods[target];
      recordModLog(c, mine, me.name || 'Dono', 'Reativou permissões do moderador', target, 'ativo', reason);
      pushCommunityNotice(state, target, `Permissões de moderação reativadas em "${c.name}"`, 'Suas permissões de moderação voltaram a ficar ativas.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    }
    return {};
  }

  if (body.action === 'community_mod_remove') {
    if (ownerOf(c) !== mine) fail(403, 'Somente o dono remove moderadores da equipe.');
    const target = String(body.memberKey || '');
    if (target === ownerOf(c)) fail(403, 'Não é possível remover o dono.');
    if (!c.moderators.includes(target)) fail(404, 'Moderador não encontrado na equipe.');
    c.moderators = c.moderators.filter(k => k !== target);
    if (c.suspendedMods) delete c.suspendedMods[target];
    const targetAcc = (state.accounts || []).find(a => keyOf(a) === target);
    c.modInviteHistory ||= [];
    c.modInviteHistory.push({ at: now, type: 'removido_da_equipe', memberKey: target, memberName: targetAcc?.name || '', byName: me.name || 'Dono', status: 'removido' });
    recordModLog(c, mine, me.name || 'Dono', 'Removeu moderador da equipe (mantido como participante)', target, 'removido');
    pushCommunityNotice(state, target, `Você foi removido da moderação de "${c.name}"`, 'Suas permissões administrativas foram revogadas, mantendo sua participação na comunidade.', `/grupos/?c=${encodeURIComponent(c.id)}`);
    return {};
  }

  if (body.action === 'community_remove_member') {
    const needed = body.ban ? 'members_block' : 'members_remove';
    if (!hasModPerm(c, mine, needed)) fail(403, 'Você não tem permissão para remover ou bloquear participantes.');
    const target = body.memberKey;
    if (target === mine) fail(400, 'Use a opção Sair da comunidade.');
    if (target === ownerOf(c)) fail(403, 'Quem criou a comunidade não pode ser removido.');
    if (c.admins.includes(target) && ownerOf(c) !== mine) {
      fail(403, 'Apenas o dono pode remover administradores.');
    }
    if (c.moderators.includes(target) && ownerOf(c) !== mine) {
      fail(403, 'Somente o dono remove integrantes da moderação.');
    }
    if (body.ban) {
      c.banned ||= [];
      if (!c.banned.includes(target)) c.banned.push(target);
      c.pendingRequests = c.pendingRequests.filter(k => k !== target);
      c.invited = c.invited.filter(k => k !== target);
    }
    remember(c, mine, body.ban ? 'ban' : 'remove', target);
    recordModLog(c, mine, me.name || 'Equipe', body.ban ? 'Removeu e bloqueou participante' : 'Removeu participante', target);
    c.members = c.members.filter(k => k !== target);
    c.admins = c.admins.filter(k => k !== target);
    c.moderators = c.moderators.filter(k => k !== target);
    syncLegacyInterest(state, c, target, false);
    return {};
  }

  if (body.action === 'community_member_warn') {
    if (!hasModPerm(c, mine, 'reports_analyze') && !isStaff(c, mine)) fail(403, 'Sem permissão para advertir participantes.');
    const target = String(body.memberKey || '');
    if (target === ownerOf(c)) fail(403, 'Não é possível advertir o dono.');
    const reason = text(body.reason, 400);
    c.memberWarnings ||= [];
    c.memberWarnings.push({ id: randomUUID(), memberKey: target, by: mine, byName: me.name || 'Equipe', reason, at: now });
    recordModLog(c, mine, me.name || 'Equipe', 'Advertiu participante', target, 'advertencia', reason);
    pushCommunityNotice(state, target, `Advertência em "${c.name}"`, reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
    return {};
  }

  if (body.action === 'community_member_suspend' || body.action === 'community_member_unsuspend') {
    if (!hasModPerm(c, mine, 'members_remove') && !hasModPerm(c, mine, 'members_block')) fail(403, 'Sem permissão para suspender participantes.');
    const target = String(body.memberKey || '');
    if (target === ownerOf(c)) fail(403, 'Não é possível suspender o dono.');
    if (c.admins.includes(target) && ownerOf(c) !== mine) fail(403, 'Moderadores não suspendem administradores.');
    c.memberSuspensions ||= {};
    if (body.action === 'community_member_suspend') {
      const days = [1, 7, 30].includes(Number(body.days)) ? Number(body.days) : 7;
      const reason = text(body.reason, 400);
      c.memberSuspensions[target] = { until: now + days * DAY, days, reason, by: mine, byName: me.name || 'Equipe', at: now };
      recordModLog(c, mine, me.name || 'Equipe', `Suspendeu participante por ${days} dia(s)`, target, 'suspenso', reason);
      pushCommunityNotice(state, target, `Suspensão temporária em "${c.name}"`, `Por ${days} dia(s): ${reason}`, `/grupos/?c=${encodeURIComponent(c.id)}`);
    } else {
      delete c.memberSuspensions[target];
      recordModLog(c, mine, me.name || 'Equipe', 'Encerrou suspensão de participante', target, 'ativo');
    }
    return {};
  }

  if (body.action === 'community_update') {
    if (!c.admins.includes(mine) && ownerOf(c) !== mine && !isCentralSuper) fail(403, 'Apenas o dono ou administradores podem editar as configurações da comunidade.');
    c.name = text(body.name, 60);
    if (c.name.length < 3) fail(400, 'O nome precisa ter pelo menos 3 caracteres.');
    const allowedCats = activeCommunityCategoriesOf(state);
    const validCatNames = new Set([...communityCategories, ...allowedCats.map(cat => cat.name)]);
    if (body.category && validCatNames.has(body.category)) c.category = body.category;
    if (body.theme !== undefined) c.theme = text(String(body.theme || ''), 60, false);
    if (body.bio !== undefined) c.bio = text(String(body.bio || ''), 240, false);
    if (body.visibility && ['public', 'private'].includes(body.visibility)) c.visibility = body.visibility;
    if (postingModes.includes(body.postingMode)) c.postingMode = body.postingMode;
    if (body.requireJoinApproval !== undefined) c.requireJoinApproval = c.visibility === 'private' ? true : !!body.requireJoinApproval;
    if (body.requirePostApproval !== undefined) c.requirePostApproval = !!body.requirePostApproval;
    if (body.allowMemberInvites !== undefined) c.allowMemberInvites = !!body.allowMemberInvites;
    if (body.chatEnabled !== undefined) c.chatEnabled = !!body.chatEnabled;
    if (body.defaultPostVisibility && ['public', 'private'].includes(body.defaultPostVisibility)) {
      c.defaultPostVisibility = c.visibility === 'private' ? 'private' : body.defaultPostVisibility;
    }
    c.description = text(body.description, 600);
    c.rules = text(body.rules || '', 1000, false);
    c.governanceNote = text(body.governanceNote || '', 300, false);
    if (body.coverTone && ['terracotta', 'forest', 'slate', 'ochre'].includes(body.coverTone)) c.coverTone = body.coverTone;
    const questions = questionsOf(body.entryQuestions);
    if (questions !== undefined) c.entryQuestions = questions;
    if (c.visibility === 'public') c.entryQuestions = [];
    // §17.2: se estava em correção solicitada e o dono reenviou, volta à fila de análise.
    if (c.status === 'correcao_solicitada' && body.resubmit) {
      c.status = 'aguardando_aprovacao';
      c.submittedAt = now;
      c.correctionNote = '';
      recordCommunityAdminHistory(c, { id: me.id, name: me.name || 'Dono' }, 'Correção reenviada para análise', 'correcao_solicitada', 'aguardando_aprovacao');
    }
    return {};
  }

  if (body.action === 'community_post_approve' || body.action === 'community_post_reject') {
    if (!hasModPerm(c, mine, 'posts_approve')) fail(403, 'Você não tem permissão para aprovar publicações.');
    const post = (state.posts || []).find(p => p.id === body.postId && p.communityId === c.id);
    if (!post) fail(404, 'Publicação não encontrada nesta comunidade.');
    if (body.action === 'community_post_approve') {
      delete post.communityApproval;
      recordModLog(c, mine, me.name || 'Equipe', 'Aprovou publicação pendente', `id:${post.authorId}`, 'aprovada');
      return {};
    }
    const remaining = state.posts.filter(p => p.id !== post.id);
    const removedIds = orphanMediaIds(post, remaining);
    state.posts = remaining;
    recordModLog(c, mine, me.name || 'Equipe', 'Recusou publicação pendente', `id:${post.authorId}`, 'recusada');
    return { removedIds };
  }

  if (body.action === 'community_post_hide') {
    if (!hasModPerm(c, mine, 'posts_hide')) fail(403, 'Você não tem permissão para ocultar publicações.');
    const post = (state.posts || []).find(p => p.id === body.postId && p.communityId === c.id);
    if (!post) fail(404, 'Publicação não encontrada nesta comunidade.');
    post.communityHidden = !post.communityHidden;
    recordModLog(c, mine, me.name || 'Equipe', post.communityHidden ? 'Ocultou publicação' : 'Exibiu publicação oculta', `id:${post.authorId}`);
    return {};
  }

  if (body.action === 'community_moderate_post') {
    if (!hasModPerm(c, mine, 'posts_delete')) fail(403, 'Você não tem permissão para excluir publicações da comunidade.');
    const post = (state.posts || []).find(p => p.id === body.postId && p.communityId === c.id);
    if (!post) fail(404, 'Publicação não encontrada nesta comunidade.');
    const remaining = state.posts.filter(p => p.id !== post.id);
    const removedIds = orphanMediaIds(post, remaining);
    state.posts = remaining;
    if (c.pinnedPostId === post.id) delete c.pinnedPostId;
    remember(c, mine, 'post_removed', `id:${post.authorId}`, { excerpt: (post.text || 'Publicação com mídia').slice(0, 120) });
    recordModLog(c, mine, me.name || 'Equipe', 'Excluiu publicação da comunidade', `id:${post.authorId}`, 'excluida');
    return { removedIds };
  }

  if (body.action === 'community_unban') {
    if (!hasModPerm(c, mine, 'members_block')) fail(403, 'Sem permissão para desbloquear participantes.');
    c.banned = (c.banned || []).filter(k => k !== body.memberKey);
    remember(c, mine, 'unban', body.memberKey);
    recordModLog(c, mine, me.name || 'Equipe', 'Desbloqueou participante', body.memberKey, 'desbloqueado');
    return {};
  }

  if (body.action === 'community_pin') {
    if (!hasModPerm(c, mine, 'posts_pin')) fail(403, 'Você não tem permissão para fixar publicações.');
    if (body.postId) {
      if (!(state.posts || []).some(p => p.id === body.postId && p.communityId === c.id)) fail(404, 'Publicação não encontrada nesta comunidade.');
      c.pinnedPostId = body.postId;
    } else {
      delete c.pinnedPostId;
    }
    remember(c, mine, body.postId ? 'pin' : 'unpin');
    recordModLog(c, mine, me.name || 'Equipe', body.postId ? 'Fixou publicação' : 'Desafixou publicação', '');
    return {};
  }

  if (body.action === 'community_comments') {
    if (!c.admins.includes(mine) && ownerOf(c) !== mine && !isCentralSuper) fail(403, 'Apenas a administração liga ou desliga comentários.');
    c.commentsOff = !!body.off;
    remember(c, mine, c.commentsOff ? 'comments_off' : 'comments_on');
    return {};
  }

  if (body.action === 'community_announce') {
    if (!hasModPerm(c, mine, 'org_announce')) fail(403, 'Você não tem permissão para publicar comunicados administrativos.');
    const title = text(body.title, 80);
    const message = text(body.text, 500);
    const pinned = !!body.pinned && hasModPerm(c, mine, 'org_pin_notice');
    c.notices ||= [];
    c.notices.push({ id: randomUUID(), title, text: message, pinned, byKey: mine, byName: me.name || 'Equipe', at: now });
    if (c.notices.length > 30) c.notices = c.notices.slice(-30);
    recordModLog(c, mine, me.name || 'Equipe', pinned ? 'Publicou e fixou comunicado administrativo' : 'Publicou comunicado administrativo', title);
    return {};
  }

  if (body.action === 'community_report') {
    const reason = text(body.reason, 500);
    const details = text(String(body.details ?? ''), 800, false);
    state.communityReports ||= [];
    if (state.communityReports.filter(r => r.authorKey === mine).length >= 20) {
      fail(409, 'Limite de registros de denúncia atingido.');
    }
    state.communityReports.push({
      id: randomUUID(),
      communityId: c.id,
      postId: body.postId || null,
      authorKey: mine,
      reason,
      details,
      status: 'aberta',
      createdAt: now
    });
    return {};
  }

  if (body.action === 'community_report_decide') {
    if (!hasModPerm(c, mine, 'reports_analyze') && !hasModPerm(c, mine, 'reports_note')) {
      fail(403, 'Você não tem permissão para analisar denúncias desta comunidade.');
    }
    state.communityReports ||= [];
    const rep = state.communityReports.find(r => r.id === String(body.reportId || '') && r.communityId === c.id);
    if (!rep) fail(404, 'Denúncia não encontrada.');
    const decision = String(body.decision || '');
    if (!['resolvida', 'arquivada', 'encaminhar_dono', 'encaminhar_central'].includes(decision)) fail(400, 'Decisão inválida.');
    const note = text(String(body.note ?? ''), 400, false);
    if (decision === 'encaminhar_dono' && !hasModPerm(c, mine, 'reports_escalate_owner')) fail(403, 'Sem permissão para encaminhar ao dono.');
    if (decision === 'encaminhar_central') {
      rep.escalatedToCentral = true;
      rep.status = 'encaminhada_central';
    } else {
      rep.status = decision === 'encaminhar_dono' ? 'aguardando_dono' : decision;
    }
    rep.localNote = note;
    rep.analyzedBy = me.name || 'Equipe';
    rep.analyzedAt = now;
    recordModLog(c, mine, me.name || 'Equipe', `Analisou denúncia (${decision})`, rep.reason.slice(0, 60), rep.status, note);
    if (decision === 'encaminhar_dono' && ownerOf(c)) {
      pushCommunityNotice(state, ownerOf(c), `Denúncia encaminhada em "${c.name}"`, note || rep.reason, `/grupos/?c=${encodeURIComponent(c.id)}`);
    }
    return {};
  }

  fail(400, 'Ação de comunidade desconhecida.');
}
