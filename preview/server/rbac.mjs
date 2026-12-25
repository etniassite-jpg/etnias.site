// RBAC administrativo (OPY Páginas v1.2 — Parte II §2.14 e §2.15):
// 5 níveis hierárquicos + permissões individuais configuráveis + bloqueio administrativo independente da conta pessoal.
import { randomUUID } from 'node:crypto';
import { capAdminLog } from './caps.mjs';

export const ADMIN_LEVELS = [
  { id: 'superadmin', label: 'Superadministrador', rank: 5, description: 'Controle total do painel central e da equipe administrativa.' },
  { id: 'admin', label: 'Administrador', rank: 4, description: 'Gestão administrativa geral, aprovação de páginas, categorias, denúncias e suspensões.' },
  { id: 'moderator', label: 'Moderador', rank: 3, description: 'Moderação, análise de denúncias, advertências e suspensões autorizadas.' },
  { id: 'analyst', label: 'Analista', rank: 2, description: 'Análise de solicitações de criação, pedido de correções e emissão de parecer.' },
  { id: 'marketing_manager', label: 'Gestor de Marketing', rank: 2, description: 'Profissional da organização Etnias.site dedicado à gestão comercial do Mercado (lojas, produtos, divulgadores, comissões e campanhas).' },
  { id: 'support', label: 'Suporte', rank: 1, description: 'Atendimento, consulta de solicitações e acompanhamento de correções.' }
];

export const ADMIN_PERMISSION_GROUPS = [
  {
    id: 'pages',
    label: 'A. Gestão de páginas',
    items: [
      { id: 'pages_view', label: 'Consultar páginas cadastradas' },
      { id: 'pages_edit_admin', label: 'Editar informações administrativas' },
      { id: 'pages_approve', label: 'Aprovar solicitações' },
      { id: 'pages_reject', label: 'Rejeitar solicitações' },
      { id: 'pages_request_correction', label: 'Solicitar correções' },
      { id: 'pages_activate', label: 'Ativar páginas' },
      { id: 'pages_block', label: 'Bloquear páginas' },
      { id: 'pages_unblock', label: 'Desbloquear páginas' }
    ]
  },
  {
    id: 'moderation',
    label: 'B. Moderação',
    items: [
      { id: 'reports_view', label: 'Consultar denúncias' },
      { id: 'reports_analyze', label: 'Analisar denúncias' },
      { id: 'pages_warn', label: 'Aplicar advertências' },
      { id: 'pages_suspend', label: 'Suspender páginas' },
      { id: 'pages_unsuspend', label: 'Encerrar suspensões' },
      { id: 'reports_escalate', label: 'Encaminhar ocorrências para análise superior' }
    ]
  },
  {
    id: 'categories',
    label: 'C. Categorias e temas',
    items: [
      { id: 'categories_view', label: 'Consultar categorias' },
      { id: 'categories_create', label: 'Criar categorias' },
      { id: 'categories_edit', label: 'Editar categorias' },
      { id: 'categories_toggle', label: 'Ativar ou desativar categorias' },
      { id: 'themes_manage', label: 'Criar e editar temas' }
    ]
  },
  {
    id: 'stats',
    label: 'D. Estatísticas e relatórios',
    items: [
      { id: 'stats_view', label: 'Consultar estatísticas gerais' },
      { id: 'reports_export_view', label: 'Consultar relatórios' },
      { id: 'data_export', label: 'Exportar dados' }
    ]
  },
  {
    id: 'team',
    label: 'E. Equipe e permissões',
    items: [
      { id: 'team_view', label: 'Consultar integrantes' },
      { id: 'team_add', label: 'Cadastrar integrantes' },
      { id: 'team_edit_level', label: 'Alterar níveis' },
      { id: 'team_grant_permissions', label: 'Conceder permissões' },
      { id: 'team_block', label: 'Bloquear acessos' },
      { id: 'team_reactivate', label: 'Reativar acessos' },
      { id: 'audit_view', label: 'Consultar histórico administrativo' }
    ]
  },
  {
    id: 'blogs',
    label: 'F. OPY Blogs',
    items: [
      { id: 'blogs_view', label: 'Consultar Blogs e artigos' },
      { id: 'blogs_approve', label: 'Aprovar Blogs, artigos e revisões' },
      { id: 'blogs_request_correction', label: 'Solicitar correções em Blogs e artigos' },
      { id: 'blogs_reject', label: 'Recusar Blogs, artigos e revisões' },
      { id: 'blogs_suspend', label: 'Suspender e reativar Blogs e artigos' },
      { id: 'blogs_feature', label: 'Destacar Blogs na página inicial' },
      { id: 'blogs_categories_manage', label: 'Gerenciar categorias de Blogs' },
      { id: 'blogs_reports_manage', label: 'Analisar denúncias de Blogs' },
      { id: 'blogs_settings_manage', label: 'Gerenciar configurações do módulo Blogs' }
    ]
  },
  {
    id: 'communities',
    label: 'G. Comunidades',
    items: [
      { id: 'communities_view', label: 'Consultar comunidades cadastradas' },
      { id: 'communities_analyze_requests', label: 'Analisar solicitações de comunidades' },
      { id: 'communities_approve', label: 'Aprovar solicitações de comunidades' },
      { id: 'communities_reject', label: 'Recusar solicitações de comunidades' },
      { id: 'communities_request_correction', label: 'Solicitar correções em comunidades' },
      { id: 'communities_suspend', label: 'Suspender e reativar comunidades' },
      { id: 'communities_categories_manage', label: 'Gerenciar categorias e temas de comunidades' },
      { id: 'communities_reports_manage', label: 'Analisar denúncias e advertir responsáveis' },
      { id: 'communities_stats_view', label: 'Consultar estatísticas e auditoria de comunidades' },
      { id: 'communities_settings_manage', label: 'Gerenciar configurações gerais de comunidades' },
      { id: 'communities_block', label: 'Bloquear e desbloquear comunidades' },
      { id: 'communities_feature', label: 'Destacar comunidades na vitrine' }
    ]
  },
  {
    id: 'market',
    label: 'H. Mercado e Gestão Comercial',
    items: [
      { id: 'market_view', label: 'Acessar painel administrativo do Mercado' },
      { id: 'market_stores_view', label: 'Consultar lojas e situação comercial' },
      { id: 'market_stores_analyze', label: 'Analisar documentos e dados comerciais de lojas' },
      { id: 'market_stores_approve', label: 'Aprovar, recusar, solicitar correção e suspender lojas comercialmente' },
      { id: 'market_products_view', label: 'Consultar produtos cadastrados nas lojas' },
      { id: 'market_products_moderate', label: 'Moderar, suspender e reativar produtos' },
      { id: 'market_categories_manage', label: 'Gerenciar categorias e classificações do Mercado' },
      { id: 'market_affiliates_manage', label: 'Gerenciar programa de divulgadores e indicações' },
      { id: 'market_commissions_approve', label: 'Aprovar ou recusar comissões e pagamentos de indicação' },
      { id: 'market_campaigns_manage', label: 'Gerenciar campanhas comerciais e impulsionamento' },
      { id: 'market_reports_view', label: 'Consultar indicadores e relatórios comerciais do Mercado' },
      { id: 'market_settings_manage', label: 'Gerenciar configurações gerais do módulo Mercado' }
    ]
  },
  {
    id: 'organization',
    label: 'I. Organização Etnias',
    items: [
      { id: 'org_view', label: 'Consultar estrutura da Organização Etnias' },
      { id: 'org_members_manage', label: 'Cadastrar e gerenciar integrantes da organização' },
      { id: 'org_structure_manage', label: 'Gerenciar departamentos, cargos, categorias e vínculos' },
      { id: 'org_public_manage', label: 'Controlar apresentação pública da organização' },
      { id: 'org_invites_manage', label: 'Enviar e gerenciar convites institucionais' },
      { id: 'org_audit_view', label: 'Consultar histórico e auditoria da organização' }
    ]
  },
  {
    id: 'sounds',
    label: 'J. Sons e Identidade Sonora',
    items: [
      { id: 'sounds_view', label: 'Consultar biblioteca e mapa de sons' },
      { id: 'sounds_manage', label: 'Gerenciar biblioteca, eventos e configurações de sons' }
    ]
  },
  {
    id: 'payments',
    label: 'K. Etnias Pagamentos (Núcleo Financeiro)',
    items: [
      { id: 'payments_view', label: 'Consultar painel, transações, saldos e relatórios financeiros' },
      { id: 'payments_review', label: 'Analisar comprovantes e colocar transações em conferência' },
      { id: 'payments_confirm', label: 'Confirmar créditos Pix/bancários e rejeitar pagamentos' },
      { id: 'payments_refund', label: 'Registrar devoluções e estornos com partidas dobradas' },
      { id: 'payments_reconcile', label: 'Executar conciliação bancária e registrar tarifas/ajustes' },
      { id: 'payments_commissions', label: 'Configurar regras comerciais e percentuais de comissão' },
      { id: 'payments_payout_request', label: 'Solicitar repasses manuais para beneficiários' },
      { id: 'payments_payout_approve', label: 'Aprovar ou recusar repasses (separação 4-olhos)' },
      { id: 'payments_payout_execute', label: 'Executar repasses aprovados e anexar comprovante bancário' },
      { id: 'payments_audit', label: 'Consultar trilha de auditoria financeira imutável' },
      { id: 'payments_settings', label: 'Configurar chave Pix, prazos, métodos e backups financeiros' }
    ]
  },
  {
    id: 'shipping',
    label: 'L. Etnias Entregas (Logística · Melhor Envio)',
    items: [
      { id: 'shipping_view', label: 'Consultar painel logístico, envios, rastreamentos e custos de frete' },
      { id: 'shipping_manage', label: 'Comprar/gerar etiquetas, imprimir, cancelar envios e sincronizar rastreamento' },
      { id: 'shipping_settings', label: 'Configurar integração OAuth 2.0 Melhor Envio (Sandbox/Produção) e webhooks' },
      { id: 'shipping_audit', label: 'Consultar logs de webhooks, fila de reprocessamento e auditoria logística' }
    ]
  }
];

export const ALL_PERMISSIONS = ADMIN_PERMISSION_GROUPS.flatMap(g => g.items.map(i => i.id));
const PERM_SET = new Set(ALL_PERMISSIONS);
const LEVEL_MAP = new Map(ADMIN_LEVELS.map(l => [l.id, l]));

const permsFrom = list => Object.fromEntries(ALL_PERMISSIONS.map(p => [p, list.includes(p)]));

export const LEVEL_PRESETS = {
  superadmin: permsFrom(ALL_PERMISSIONS),
  admin: permsFrom([
    'pages_view', 'pages_edit_admin', 'pages_approve', 'pages_reject', 'pages_request_correction', 'pages_activate', 'pages_block', 'pages_unblock',
    'reports_view', 'reports_analyze', 'pages_warn', 'pages_suspend', 'pages_unsuspend', 'reports_escalate',
    'categories_view', 'categories_create', 'categories_edit', 'categories_toggle', 'themes_manage',
    'stats_view', 'reports_export_view', 'data_export',
    'team_view', 'audit_view',
    'blogs_view', 'blogs_approve', 'blogs_request_correction', 'blogs_reject', 'blogs_suspend', 'blogs_feature', 'blogs_categories_manage', 'blogs_reports_manage', 'blogs_settings_manage',
    'communities_view', 'communities_analyze_requests', 'communities_approve', 'communities_reject', 'communities_request_correction', 'communities_suspend', 'communities_categories_manage', 'communities_reports_manage', 'communities_stats_view', 'communities_settings_manage', 'communities_block', 'communities_feature',
    'market_view', 'market_stores_view', 'market_stores_analyze', 'market_stores_approve', 'market_products_view', 'market_products_moderate', 'market_categories_manage', 'market_affiliates_manage', 'market_commissions_approve', 'market_campaigns_manage', 'market_reports_view', 'market_settings_manage',
    'org_view', 'org_members_manage', 'org_structure_manage', 'org_public_manage', 'org_invites_manage', 'org_audit_view',
    'sounds_view', 'sounds_manage',
    'payments_view', 'payments_review', 'payments_confirm', 'payments_refund', 'payments_reconcile', 'payments_commissions', 'payments_payout_request', 'payments_payout_approve', 'payments_payout_execute', 'payments_audit', 'payments_settings',
    'shipping_view', 'shipping_manage', 'shipping_settings', 'shipping_audit'
  ]),
  moderator: permsFrom([
    'pages_view',
    'reports_view', 'reports_analyze', 'pages_warn', 'pages_suspend', 'reports_escalate',
    'categories_view',
    'stats_view',
    'audit_view',
    'blogs_view', 'blogs_suspend', 'blogs_reports_manage',
    'communities_view', 'communities_analyze_requests', 'communities_suspend', 'communities_reports_manage', 'communities_stats_view',
    'market_view', 'market_stores_view', 'market_products_view', 'market_products_moderate'
  ]),
  analyst: permsFrom([
    'pages_view', 'pages_request_correction',
    'categories_view',
    'stats_view',
    'blogs_view', 'blogs_request_correction',
    'communities_view', 'communities_analyze_requests', 'communities_request_correction', 'communities_stats_view',
    'market_view', 'market_stores_view', 'market_stores_analyze', 'market_products_view',
    'payments_view', 'payments_review', 'payments_payout_request', 'payments_audit',
    'shipping_view', 'shipping_audit'
  ]),
  marketing_manager: permsFrom([
    'market_view', 'market_stores_view', 'market_products_view', 'market_affiliates_manage', 'market_commissions_approve', 'market_campaigns_manage', 'market_reports_view'
  ]),
  support: permsFrom([
    'pages_view',
    'categories_view',
    'blogs_view',
    'communities_view',
    'market_view', 'market_stores_view', 'market_products_view'
  ])
};

export const rbacActions = ['admin_team_add', 'admin_team_update', 'admin_team_block', 'admin_team_reactivate'];

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const cleanText = (v, max, required = false, label = 'campo') => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f<>]/g, ' ').replace(/[ \t]+/g, ' ').trim() : '';
  if (required && !s) fail(400, `Preencha ${label}.`);
  if (s.length > max) fail(400, `Use até ${max} caracteres em ${label}.`);
  return s;
};

// R18 A′ (UTAC 038.1a): administração do servidor é decidida primeiro pelo ID da conta (OPY_ADMIN_IDS),
// que não muda; o @ (OPY_ADMIN_USERNAMES) fica como fallback até a VPS passar a ter OPY_ADMIN_IDS.
export const envAdminIds = (env = process.env) =>
  String(env?.OPY_ADMIN_IDS || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);

export const envAdmins = (env = process.env) =>
  String(env?.OPY_ADMIN_USERNAMES || '').split(',').map(v => v.trim().toLowerCase()).filter(Boolean);

export const isEnvAdmin = (account, env = process.env) => {
  if (!account) return false;
  const id = String(account.id || '').toLowerCase();
  if (id && envAdminIds(env).includes(id)) return true;
  const uname = String(account.username || '').toLowerCase();
  return !!uname && envAdmins(env).includes(uname);
};

export const levelRank = level => LEVEL_MAP.get(level)?.rank || 0;
export const levelLabel = level => LEVEL_MAP.get(level)?.label || 'Membro';

// Retorna registro administrativo efetivo da conta, respeitando bloqueio administrativo independente da conta pessoal.
export function teamEntryOf(state, account, env = process.env) {
  if (!account) return null;
  const saved = state?.adminTeam?.[account.id] || null;
  if (isEnvAdmin(account, env)) {
    return {
      accountId: account.id,
      level: 'superadmin',
      roleTitle: saved?.roleTitle || 'Superadministrador do servidor',
      status: 'ativo',
      perms: { ...LEVEL_PRESETS.superadmin },
      overrides: {},
      note: saved?.note || '',
      addedAt: saved?.addedAt || account.createdAt || 0,
      addedBy: saved?.addedBy || 'Servidor',
      lastAccessAt: saved?.lastAccessAt || 0,
      envAdmin: true
    };
  }
  if (saved) {
    const level = LEVEL_MAP.has(saved.level) ? saved.level : 'support';
    const base = LEVEL_PRESETS[level] || LEVEL_PRESETS.support;
    const overrides = saved.overrides && typeof saved.overrides === 'object' ? saved.overrides : {};
    const perms = Object.fromEntries(ALL_PERMISSIONS.map(p => [p, typeof overrides[p] === 'boolean' ? overrides[p] : !!base[p]]));
    return {
      accountId: account.id,
      level,
      roleTitle: saved.roleTitle || levelLabel(level),
      status: saved.status === 'bloqueado' ? 'bloqueado' : saved.status === 'convite' ? 'convite' : 'ativo',
      perms,
      overrides,
      note: saved.note || '',
      addedAt: saved.addedAt || account.createdAt || 0,
      addedBy: saved.addedBy || '',
      lastAccessAt: saved.lastAccessAt || 0,
      blockedReason: saved.blockedReason || '',
      blockedAt: saved.blockedAt || 0,
      blockedBy: saved.blockedBy || '',
      envAdmin: false
    };
  }
  if (account.role === 'admin' || account.role === 'moderator') {
    const level = account.role === 'admin' ? 'admin' : 'moderator';
    return {
      accountId: account.id,
      level,
      roleTitle: levelLabel(level),
      status: 'ativo',
      perms: { ...LEVEL_PRESETS[level] },
      overrides: {},
      note: '',
      addedAt: account.createdAt || 0,
      addedBy: 'Legado',
      lastAccessAt: 0,
      envAdmin: false
    };
  }
  return null;
}

export function activeTeamEntry(state, account, env = process.env) {
  const entry = teamEntryOf(state, account, env);
  if (!entry || entry.status === 'bloqueado') return null;
  return entry;
}

// UTAC 058: projeção dos registros conforme o papel de quem lê.
const RELATO_RE = /(?:Denúncia registrada|Limite próximo: denúncias)$/;
export function registrosParaLeitor(state, entries, viewer, env = process.env) {
  if (['superadmin', 'admin'].includes(effectiveLevel(state, viewer, env))) return entries;
  const assinadas = new Set((state.guardiao?.denuncias || []).filter(d => !d.anonimo).map(d => d.id));
  return entries.map(e => (RELATO_RE.test(e?.action || '') && !assinadas.has(e.denunciaId)
    ? { ...e, by: '', byName: 'Relato anônimo' }
    : e));
}

export function effectiveLevel(state, account, env = process.env) {
  return activeTeamEntry(state, account, env)?.level || '';
}

export function effectivePerms(state, account, env = process.env) {
  const entry = activeTeamEntry(state, account, env);
  return entry ? entry.perms : Object.fromEntries(ALL_PERMISSIONS.map(p => [p, false]));
}

export function hasPerm(state, account, perm, env = process.env) {
  const entry = activeTeamEntry(state, account, env);
  if (!entry) return false;
  if (entry.level === 'superadmin') return true;
  return !!entry.perms[perm];
}

export function requirePerm(state, account, perm, env = process.env, message = 'Você não tem permissão para executar esta ação.') {
  if (!hasPerm(state, account, perm, env)) fail(403, message);
}

export function touchAdminAccess(state, account, now = Date.now()) {
  if (!state || !account) return;
  if (state.adminTeam?.[account.id]) state.adminTeam[account.id].lastAccessAt = now;
}

export function countActiveSuperadmins(state, env = process.env) {
  let count = 0;
  for (const a of state.accounts || []) {
    const entry = activeTeamEntry(state, a, env);
    if (entry?.level === 'superadmin') count++;
  }
  return count;
}

function appendLog(state, actor, action, target, reason, extra = {}) {
  state.adminLog ||= [];
  state.adminLog.push({
    id: randomUUID(),
    at: Date.now(),
    by: `id:${actor.id}`,
    byName: actor.name,
    action,
    target,
    reason,
    scope: 'team',
    ...extra
  });
  capAdminLog(state);
}

function sanitizeOverrides(raw, actorEntry) {
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (!PERM_SET.has(k) || typeof v !== 'boolean') continue;
    // Princípio do menor acesso: ninguém concede um poder que não possui.
    if (v && actorEntry.level !== 'superadmin' && !actorEntry.perms[k]) {
      fail(403, 'Você não pode conceder uma permissão que não possui.');
    }
    out[k] = v;
  }
  return out;
}

export function teamView(state, viewer, env = process.env) {
  const accounts = state.accounts || [];
  const adminTeam = state.adminTeam || {};
  const logsByActor = new Map();
  for (const l of registrosParaLeitor(state, state.adminLog || [], viewer, env)) {
    if (!l?.by) continue;
    let arr = logsByActor.get(l.by);
    if (!arr) { arr = []; logsByActor.set(l.by, arr); }
    arr.push(l);
  }
  const members = [];
  const candidates = [];
  for (const acc of accounts) {
    const isTeamCandidate = !!adminTeam[acc.id] || acc.role === 'admin' || acc.role === 'moderator' || isEnvAdmin(acc, env);
    if (!isTeamCandidate) {
      if (candidates.length < 120) {
        candidates.push({ id: acc.id, userKey: `id:${acc.id}`, name: acc.name, username: acc.username || '' });
      }
      continue;
    }
    const entry = teamEntryOf(state, acc, env);
    if (!entry) {
      if (candidates.length < 120) {
        candidates.push({ id: acc.id, userKey: `id:${acc.id}`, name: acc.name, username: acc.username || '' });
      }
      continue;
    }
    const enabledCount = Object.values(entry.perms).filter(Boolean).length;
    const rawHist = logsByActor.get(`id:${acc.id}`) || [];
    const history = rawHist.slice(-30).reverse();
    members.push({
      accountId: acc.id,
      userKey: `id:${acc.id}`,
      name: acc.name,
      username: acc.username || '',
      avatar: acc.avatarUrl || (acc.avatarId ? `/api/media?id=${acc.avatarId}` : ''),
      level: entry.level,
      levelLabel: levelLabel(entry.level),
      roleTitle: entry.roleTitle,
      status: entry.status,
      perms: entry.perms,
      overrides: entry.overrides,
      enabledPermsCount: enabledCount,
      totalPermsCount: ALL_PERMISSIONS.length,
      note: entry.note,
      addedAt: entry.addedAt,
      addedBy: entry.addedBy,
      lastAccessAt: entry.lastAccessAt,
      blockedReason: entry.blockedReason || '',
      blockedAt: entry.blockedAt || 0,
      blockedBy: entry.blockedBy || '',
      envAdmin: entry.envAdmin,
      history
    });
  }
  members.sort((a, b) => levelRank(b.level) - levelRank(a.level) || a.name.localeCompare(b.name, 'pt-BR'));
  const viewerEntry = activeTeamEntry(state, viewer, env);
  return {
    levels: ADMIN_LEVELS,
    permissionGroups: ADMIN_PERMISSION_GROUPS,
    presets: LEVEL_PRESETS,
    members,
    candidates,
    viewerLevel: viewerEntry?.level || '',
    viewerPerms: viewerEntry ? viewerEntry.perms : Object.fromEntries(ALL_PERMISSIONS.map(p => [p, false]))
  };
}

export function rbacAction(state, actor, body, env = process.env, now = Date.now()) {
  const actorEntry = activeTeamEntry(state, actor, env);
  if (!actorEntry) fail(403, 'Acesso administrativo necessário.');
  state.adminTeam ||= {};

  const resolveAccount = () => {
    const id = String(body.accountId || '').trim() || String(body.userKey || '').replace(/^id:/, '').trim();
    const username = String(body.username || '').replace(/^@+/, '').trim().toLowerCase();
    const acc = (state.accounts || []).find(a => (id && a.id === id) || (username && (a.username || '').toLowerCase() === username));
    if (!acc) fail(404, 'Usuário não encontrado no Etnias.');
    return acc;
  };

  if (body.action === 'admin_team_add') {
    requirePerm(state, actor, 'team_add', env, 'Você não tem permissão para cadastrar integrantes na equipe.');
    const target = resolveAccount();
    if (target.id === actor.id) fail(400, 'Você não pode alterar as próprias permissões administrativas.');
    if (isEnvAdmin(target, env)) fail(409, 'Esta conta já é superadministradora do servidor.');
    const existing = teamEntryOf(state, target, env);
    if (existing && state.adminTeam[target.id]) fail(409, 'Esta pessoa já faz parte da equipe administrativa. Use Editar integrante.');

    const level = String(body.level || '');
    if (!LEVEL_MAP.has(level)) fail(400, 'Selecione um nível administrativo válido.');
    if (levelRank(level) >= levelRank(actorEntry.level) && actorEntry.level !== 'superadmin') {
      fail(403, 'Você só pode atribuir níveis inferiores ao seu.');
    }
    if (level === 'superadmin' && actorEntry.level !== 'superadmin') {
      fail(403, 'Somente um superadministrador pode adicionar outro superadministrador.');
    }
    const status = ['ativo', 'convite'].includes(body.status) ? body.status : 'ativo';
    const roleTitle = cleanText(body.roleTitle, 80, false, 'função') || levelLabel(level);
    const note = cleanText(body.note, 300, false, 'observação interna');
    const overrides = sanitizeOverrides(body.overrides, actorEntry);
    if (Object.keys(overrides).length && !hasPerm(state, actor, 'team_grant_permissions', env)) {
      fail(403, 'Você não tem permissão para personalizar poderes individuais.');
    }

    state.adminTeam[target.id] = {
      level,
      roleTitle,
      status,
      overrides,
      note,
      addedAt: now,
      addedBy: actor.name,
      lastAccessAt: 0
    };
    // Mantém compatibilidade com campos legados para rotas existentes.
    if (level === 'superadmin' || level === 'admin') target.role = 'admin';
    else if (level === 'moderator') target.role = 'moderator';
    else delete target.role;

    appendLog(state, actor, 'Integrante adicionado à equipe', target.name, note || `Nível: ${levelLabel(level)}`, {
      targetId: target.id, before: existing?.level || 'membro', after: level
    });
    return {};
  }

  if (body.action === 'admin_team_update') {
    const target = resolveAccount();
    if (target.id === actor.id) fail(400, 'Nenhum integrante pode alterar ou elevar as próprias permissões.');
    if (isEnvAdmin(target, env)) fail(403, 'Superadministradores definidos no servidor não podem ser editados pelo painel.');
    const prev = teamEntryOf(state, target, env);
    if (!prev) fail(404, 'Integrante não encontrado na equipe administrativa.');
    if (levelRank(prev.level) >= levelRank(actorEntry.level) && actorEntry.level !== 'superadmin') {
      fail(403, 'Você não pode alterar um integrante de nível igual ou superior ao seu.');
    }

    const nextLevel = body.level !== undefined ? String(body.level) : prev.level;
    if (!LEVEL_MAP.has(nextLevel)) fail(400, 'Nível administrativo inválido.');
    if (nextLevel !== prev.level) {
      requirePerm(state, actor, 'team_edit_level', env, 'Você não tem permissão para alterar níveis administrativos.');
      if (nextLevel === 'superadmin' && actorEntry.level !== 'superadmin') fail(403, 'Somente superadministradores podem promover a superadministrador.');
      if (levelRank(nextLevel) >= levelRank(actorEntry.level) && actorEntry.level !== 'superadmin') fail(403, 'Não é possível atribuir um nível igual ou superior ao seu.');
      if (prev.level === 'superadmin' && nextLevel !== 'superadmin' && countActiveSuperadmins(state, env) <= 1) {
        fail(400, 'Não é possível rebaixar o último superadministrador ativo.');
      }
    }

    let overrides = prev.overrides || {};
    if (body.overrides !== undefined) {
      requirePerm(state, actor, 'team_grant_permissions', env, 'Você não tem permissão para alterar permissões individuais.');
      overrides = sanitizeOverrides(body.overrides, actorEntry);
    }
    const roleTitle = body.roleTitle !== undefined ? (cleanText(body.roleTitle, 80, false, 'função') || levelLabel(nextLevel)) : prev.roleTitle;
    const note = body.note !== undefined ? cleanText(body.note, 300, false, 'observação interna') : prev.note;
    const reason = cleanText(body.reason, 300, false, 'justificativa');

    state.adminTeam[target.id] = {
      level: nextLevel,
      roleTitle,
      status: prev.status,
      overrides,
      note,
      addedAt: prev.addedAt || now,
      addedBy: prev.addedBy || actor.name,
      lastAccessAt: prev.lastAccessAt || 0,
      ...(prev.blockedReason ? { blockedReason: prev.blockedReason, blockedAt: prev.blockedAt, blockedBy: prev.blockedBy } : {})
    };
    if (prev.status !== 'bloqueado') {
      if (nextLevel === 'superadmin' || nextLevel === 'admin') target.role = 'admin';
      else if (nextLevel === 'moderator') target.role = 'moderator';
      else delete target.role;
    }

    appendLog(state, actor, 'Permissões de integrante atualizadas', target.name, reason || `Nível: ${levelLabel(nextLevel)}`, {
      targetId: target.id, before: prev.level, after: nextLevel
    });
    return {};
  }

  if (body.action === 'admin_team_block') {
    requirePerm(state, actor, 'team_block', env, 'Você não tem permissão para bloquear acessos administrativos.');
    const target = resolveAccount();
    if (target.id === actor.id) fail(400, 'Você não pode bloquear o próprio acesso administrativo.');
    if (isEnvAdmin(target, env)) fail(403, 'Superadministradores definidos no servidor não podem ser bloqueados pelo painel.');
    const prev = teamEntryOf(state, target, env);
    if (!prev) fail(404, 'Integrante não encontrado na equipe administrativa.');
    if (prev.status === 'bloqueado') fail(409, 'O acesso administrativo desta pessoa já está bloqueado.');
    if (levelRank(prev.level) >= levelRank(actorEntry.level) && actorEntry.level !== 'superadmin') {
      fail(403, 'Você não pode bloquear um integrante de nível igual ou superior ao seu.');
    }
    if (prev.level === 'superadmin' && countActiveSuperadmins(state, env) <= 1) {
      fail(400, 'Não é possível bloquear o último superadministrador ativo.');
    }
    const reason = cleanText(body.reason, 300, true, 'o motivo do bloqueio administrativo');

    state.adminTeam[target.id] = {
      level: prev.level,
      roleTitle: prev.roleTitle,
      status: 'bloqueado',
      overrides: prev.overrides || {},
      note: prev.note || '',
      addedAt: prev.addedAt || now,
      addedBy: prev.addedBy || actor.name,
      lastAccessAt: prev.lastAccessAt || 0,
      blockedReason: reason,
      blockedAt: now,
      blockedBy: actor.name
    };
    // Remove papel legado imediatamente sem suspender a conta pessoal da rede social!
    delete target.role;

    appendLog(state, actor, 'Acesso administrativo bloqueado', target.name, reason, {
      targetId: target.id, before: 'ativo', after: 'bloqueado'
    });
    return {};
  }

  if (body.action === 'admin_team_reactivate') {
    requirePerm(state, actor, 'team_reactivate', env, 'Você não tem permissão para reativar acessos administrativos.');
    const target = resolveAccount();
    const prev = teamEntryOf(state, target, env);
    if (!prev || prev.status !== 'bloqueado') fail(409, 'Este integrante não está com o acesso bloqueado.');
    if (levelRank(prev.level) >= levelRank(actorEntry.level) && actorEntry.level !== 'superadmin') {
      fail(403, 'Você não pode reativar um integrante de nível igual ou superior ao seu.');
    }
    const reason = cleanText(body.reason, 300, false, 'justificativa');
    state.adminTeam[target.id] = {
      level: prev.level,
      roleTitle: prev.roleTitle,
      status: 'ativo',
      overrides: prev.overrides || {},
      note: prev.note || '',
      addedAt: prev.addedAt || now,
      addedBy: prev.addedBy || actor.name,
      lastAccessAt: prev.lastAccessAt || 0
    };
    if (prev.level === 'superadmin' || prev.level === 'admin') target.role = 'admin';
    else if (prev.level === 'moderator') target.role = 'moderator';

    appendLog(state, actor, 'Acesso administrativo reativado', target.name, reason || 'Acesso reativado', {
      targetId: target.id, before: 'bloqueado', after: 'ativo'
    });
    return {};
  }

  fail(400, 'Ação de equipe desconhecida.');
}
