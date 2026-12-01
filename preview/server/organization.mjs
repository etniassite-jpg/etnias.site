// Módulo Organização Etnias (OPY Páginas — Gestão institucional + Apresentação Pública).
import { randomUUID } from 'node:crypto';
import { effectivePerms, touchAdminAccess } from './rbac.mjs';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const plain = (v, max = 200) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, max);
const multi = (v, max = 1000) => String(v || '').replace(/\r\n?/g, '\n').trim().slice(0, max);

export const ORG_STATUSES = ['active', 'leave', 'ended'];
export const ORG_ACCESS_LEVELS = [
  { id: 'general_admin', label: 'Administrador geral', description: 'Administração integral da Organização Etnias.' },
  { id: 'org_admin', label: 'Administrador organizacional', description: 'Gerencia integrantes, departamentos e cargos.' },
  { id: 'dept_manager', label: 'Gestor de departamento', description: 'Administra seu departamento e sua equipe.' },
  { id: 'team_lead', label: 'Responsável de equipe', description: 'Acompanha integrantes e atividades autorizadas.' },
  { id: 'member', label: 'Integrante', description: 'Acessa os recursos institucionais liberados para sua função.' }
];

const DEFAULT_CATEGORIES = [
  { id: 'diretoria', name: 'Diretoria', description: 'Diretores e representantes institucionais.', active: true, order: 1 },
  { id: 'gestao', name: 'Gestão', description: 'Gestores, coordenadores e responsáveis por setores.', active: true, order: 2 },
  { id: 'funcionarios', name: 'Funcionários', description: 'Profissionais contratados pela organização.', active: true, order: 3 },
  { id: 'tecnologia', name: 'Tecnologia e Desenvolvimento', description: 'Desenvolvedores, programadores, analistas e técnicos.', active: true, order: 4 },
  { id: 'comunicacao', name: 'Comunicação e Marketing', description: 'Profissionais de marketing, imprensa, conteúdo e comunicação.', active: true, order: 5 },
  { id: 'administrativo', name: 'Administrativo', description: 'Profissionais das áreas financeira, jurídica, administrativa e operacional.', active: true, order: 6 },
  { id: 'colaboradores', name: 'Colaboradores', description: 'Pessoas que contribuem com projetos e atividades da organização.', active: true, order: 7 },
  { id: 'conselheiros', name: 'Conselheiros', description: 'Pessoas que participam de orientação e decisões institucionais.', active: true, order: 8 }
];

const DEFAULT_BOND_TYPES = [
  { id: 'socio', name: 'Sócio ou integrante fundador', active: true },
  { id: 'diretor', name: 'Diretor', active: true },
  { id: 'clt', name: 'Funcionário CLT', active: true },
  { id: 'pj', name: 'Prestador de serviço PJ', active: true },
  { id: 'autonomo', name: 'Profissional autônomo contratado', active: true },
  { id: 'voluntario', name: 'Voluntário', active: true },
  { id: 'colaborador', name: 'Colaborador institucional', active: true },
  { id: 'conselheiro', name: 'Conselheiro', active: true },
  { id: 'parceiro', name: 'Parceiro institucional', active: true }
];

const DEFAULT_DEPARTMENTS = [
  { id: 'dept-diretoria', name: 'Diretoria Executiva', description: 'Direção institucional e governança do ecossistema Etnias.', color: 'indigo', icon: 'scale', publicVisible: true, active: true },
  { id: 'dept-admin', name: 'Administração', description: 'Gestão administrativa, jurídica, financeira e operacional.', color: 'purple', icon: 'gear', publicVisible: true, active: true },
  { id: 'dept-tech', name: 'Tecnologia e Desenvolvimento', description: 'Engenharia, arquitetura, infraestrutura e produto digital.', color: 'blue', icon: 'rocket', publicVisible: true, active: true },
  { id: 'dept-ia', name: 'Inteligência Artificial', description: 'EtnIA, curadoria de respostas aprovadas e pesquisa aplicada.', color: 'cyan', icon: 'sparkles', publicVisible: true, active: true },
  { id: 'dept-mkt', name: 'Comunicação e Marketing', description: 'Comunicação institucional, imprensa e campanhas.', color: 'green', icon: 'megaphone', publicVisible: true, active: true },
  { id: 'dept-projetos', name: 'Projetos e Inovação', description: 'Coordenação de projetos, editais e iniciativas culturais.', color: 'amber', icon: 'bulb', publicVisible: true, active: true },
  { id: 'dept-comercial', name: 'Comercial e Mercado', description: 'Parcerias comerciais, lojas e sustentabilidade.', color: 'rose', icon: 'trend', publicVisible: true, active: true },
  { id: 'dept-atendimento', name: 'Atendimento e Relacionamento', description: 'Acolhimento à comunidade, suporte e moderação.', color: 'teal', icon: 'headset', publicVisible: true, active: true }
];

const DEFAULT_ROLES = [
  { id: 'role-dir-exec', name: 'Diretor(a) Executivo(a)', departmentId: 'dept-diretoria', description: 'Representação institucional e decisões estratégicas.', responsibilities: 'Coordenação geral da organização e articulação institucional.', active: true },
  { id: 'role-cto', name: 'CTO / Diretor(a) de Tecnologia', departmentId: 'dept-tech', description: 'Liderança técnica e arquitetura do Etnias.site.', responsibilities: 'Planejamento tecnológico, segurança e entrega contínua.', active: true },
  { id: 'role-dev', name: 'Desenvolvedor(a)', departmentId: 'dept-tech', description: 'Desenvolvimento e manutenção da plataforma.', responsibilities: 'Implementação de módulos, APIs e testes.', active: true },
  { id: 'role-gestor-proj', name: 'Gestor(a) de Projetos', departmentId: 'dept-projetos', description: 'Planejamento e acompanhamento de projetos.', responsibilities: 'Cronogramas, entregas e articulação entre áreas.', active: true },
  { id: 'role-coord-com', name: 'Coordenador(a) de Comunicação', departmentId: 'dept-mkt', description: 'Comunicação oficial e relacionamento com a rede.', responsibilities: 'Conteúdo institucional, campanhas e imprensa.', active: true },
  { id: 'role-gestor-mkt', name: 'Gestor(a) de Marketing', departmentId: 'dept-comercial', description: 'Estratégia comercial e fortalecimento do Mercado.', responsibilities: 'Lojas, parceiros e campanhas.', active: true },
  { id: 'role-admin', name: 'Analista Administrativo', departmentId: 'dept-admin', description: 'Rotinas operacionais e administrativas.', responsibilities: 'Organização documental, financeira e operacional.', active: true },
  { id: 'role-conselheiro', name: 'Conselheiro(a)', departmentId: 'dept-diretoria', description: 'Orientação e aconselhamento institucional.', responsibilities: 'Apoio estratégico e respeito aos protocolos culturais.', active: true }
];

export function ensureOrganization(state) {
  if (!state.organization || typeof state.organization !== 'object') {
    const now = Date.now();
    state.organization = {
      categories: DEFAULT_CATEGORIES.map(c => ({ ...c, createdAt: now })),
      bondTypes: DEFAULT_BOND_TYPES.map(b => ({ ...b, createdAt: now })),
      departments: DEFAULT_DEPARTMENTS.map(d => ({ ...d, headMemberId: '', createdAt: now, updatedAt: now })),
      roles: DEFAULT_ROLES.map(r => ({ ...r, headMemberId: '', createdAt: now, updatedAt: now })),
      members: [],
      invites: [],
      auditLog: [],
      settings: {
        publicEnabled: true,
        publicTitle: 'Organização Etnias',
        publicSubtitle: 'Gestão institucional, equipe e estrutura da organização',
        bannerText: 'Organização Etnias: estrutura forte para um ecossistema ainda maior.'
      },
      updatedAt: now
    };
  }
  const org = state.organization;
  org.categories ||= DEFAULT_CATEGORIES.map(c => ({ ...c }));
  org.bondTypes ||= DEFAULT_BOND_TYPES.map(b => ({ ...b }));
  org.departments ||= DEFAULT_DEPARTMENTS.map(d => ({ ...d, headMemberId: '' }));
  org.roles ||= DEFAULT_ROLES.map(r => ({ ...r, headMemberId: '' }));
  org.members ||= [];
  org.invites ||= [];
  org.auditLog ||= [];
  org.settings ||= { publicEnabled: true, publicTitle: 'Organização Etnias', publicSubtitle: 'Gestão institucional, equipe e estrutura da organização', bannerText: 'Organização Etnias: estrutura forte para um ecossistema ainda maior.' };
  return org;
}

function addOrgAudit(org, actor, entry) {
  org.auditLog.unshift({
    id: randomUUID(),
    actorId: actor.id,
    actorName: actor.name || 'Administração',
    createdAt: Date.now(),
    result: 'success',
    reason: '',
    ...entry
  });
  if (org.auditLog.length > 500) org.auditLog.length = 500;
  org.updatedAt = Date.now();
}

function canOrg(state, viewer, env, perm) {
  const perms = effectivePerms(state, viewer, env);
  return !!perms[perm];
}

// state.adminTeam é um objeto { [accountId]: registro } (rbac.mjs); bases antigas podem ter uma lista.
const isTeamEntryActive = t => !!t && !t.blocked && t.status !== 'bloqueado';
function adminTeamEntries(state) {
  const team = state.adminTeam;
  if (Array.isArray(team)) return team.filter(Boolean);
  if (team && typeof team === 'object') return Object.entries(team).map(([accountId, t]) => ({ ...t, accountId: t?.accountId || accountId }));
  return [];
}

function revokeAdminIfEnded(state, org, accountId, actor, reason) {
  if (!accountId || !state.adminTeam || typeof state.adminTeam !== 'object') return;
  const entry = Array.isArray(state.adminTeam)
    ? state.adminTeam.find(t => t?.accountId === accountId && isTeamEntryActive(t))
    : (isTeamEntryActive(state.adminTeam[accountId]) ? state.adminTeam[accountId] : null);
  if (!entry) return;
  if (!Array.isArray(state.adminTeam)) {
    entry.status = 'bloqueado';
    entry.blockedBy = actor.name;
  } else {
    entry.blocked = true;
  }
  entry.blockedAt = Date.now();
  entry.blockedById = actor.id;
  entry.blockedReason = reason || 'Vínculo institucional encerrado na Organização Etnias.';
  addOrgAudit(org, actor, {
    action: 'access_revoked',
    targetType: 'member',
    targetId: accountId,
    targetName: entry.name || accountId,
    field: 'adminTeam.blocked',
    oldValue: 'Ativo',
    newValue: 'Revogado',
    reason: entry.blockedReason
  });
}

function enrichMember(m, org, accountsById) {
  const dept = org.departments.find(d => d.id === m.departmentId) || null;
  const cat = org.categories.find(c => c.id === m.categoryId) || null;
  const bond = org.bondTypes.find(b => b.id === m.bondTypeId) || null;
  const roleIds = Array.isArray(m.roleIds) && m.roleIds.length ? m.roleIds : (m.primaryRoleId ? [m.primaryRoleId] : []);
  const roleObjs = roleIds.map(id => org.roles.find(r => r.id === id)).filter(Boolean);
  const primaryRole = org.roles.find(r => r.id === m.primaryRoleId) || roleObjs[0] || null;
  const acc = m.accountId ? accountsById.get(m.accountId) : null;
  const accPhoto = acc?.avatar || (acc?.photos?.[0]?.url || '');
  return {
    ...m,
    roleIds,
    primaryRoleId: primaryRole?.id || m.primaryRoleId || '',
    primaryRoleName: primaryRole?.name || '',
    roleNames: roleObjs.map(r => r.name),
    departmentName: dept?.name || '',
    categoryName: cat?.name || '',
    bondTypeName: bond?.name || '',
    photo: m.photo || accPhoto || '',
    linkedAccount: acc ? { id: acc.id, name: acc.name, username: acc.username || '', avatar: accPhoto } : null
  };
}

export function orgAdminView(state, viewer, env = process.env) {
  const org = ensureOrganization(state);
  const perms = effectivePerms(state, viewer, env);
  if (!perms.org_view && !perms.team_view) return null;
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const members = org.members.map(m => enrichMember(m, org, accountsById));
  const activeMembers = members.filter(m => m.status === 'active');
  const departments = org.departments.map(d => ({
    ...d,
    membersCount: activeMembers.filter(m => m.departmentId === d.id).length,
    headName: members.find(m => m.id === d.headMemberId)?.fullName || ''
  }));
  const roles = org.roles.map(r => ({
    ...r,
    departmentName: org.departments.find(d => d.id === r.departmentId)?.name || '',
    membersCount: activeMembers.filter(m => m.roleIds.includes(r.id)).length
  }));
  const adminsCount = adminTeamEntries(state).filter(isTeamEntryActive).length || 1;
  return {
    kpis: {
      totalMembers: members.length,
      activeMembers: activeMembers.length,
      departments: org.departments.filter(d => d.active).length,
      totalDepartments: org.departments.length,
      roles: org.roles.filter(r => r.active).length,
      admins: adminsCount
    },
    accessLevels: ORG_ACCESS_LEVELS,
    categories: org.categories,
    bondTypes: org.bondTypes,
    departments,
    roles,
    members,
    invites: org.invites,
    auditLog: perms.org_audit_view || perms.audit_view ? org.auditLog.slice(0, 150) : [],
    settings: org.settings,
    updatedAt: org.updatedAt || Date.now()
  };
}

export function orgPublicView(state) {
  const org = ensureOrganization(state);
  if (!org.settings?.publicEnabled) {
    return { enabled: false, title: org.settings?.publicTitle || 'Organização Etnias', subtitle: '', departments: [], members: [] };
  }
  const accountsById = new Map((state.accounts || []).map(a => [a.id, a]));
  const visibleDepts = new Map(org.departments.filter(d => d.active && d.publicVisible).map(d => [d.id, d]));
  const members = org.members
    .filter(m => m.status === 'active' && m.publicProfile?.showInPublic)
    .map(m => {
      const full = enrichMember(m, org, accountsById);
      const pp = m.publicProfile || {};
      const deptVisible = visibleDepts.has(m.departmentId);
      // Regra de privacidade LGPD: nunca expor CPF, documentos, contatos privados, dados contratuais, vínculo ou permissões.
      return {
        id: full.id,
        fullName: full.fullName,
        photo: pp.showPhoto !== false ? full.photo : '',
        role: pp.showRole !== false ? full.primaryRoleName : '',
        roles: pp.showRole !== false ? full.roleNames : [],
        departmentId: deptVisible && pp.showDepartment !== false ? full.departmentId : '',
        departmentName: deptVisible && pp.showDepartment !== false ? full.departmentName : '',
        categoryName: full.categoryName,
        description: pp.showDescription !== false ? (pp.publicBio || full.responsibilities || '') : '',
        profileUrl: pp.showPersonalProfile && full.linkedAccount ? `/perfil/?u=${encodeURIComponent('id:' + full.linkedAccount.id)}` : '',
        isBoard: !!full.isBoard,
        featured: !!full.featured
      };
    });
  const departments = [...visibleDepts.values()].map(d => ({
    id: d.id,
    name: d.name,
    description: d.description,
    color: d.color,
    icon: d.icon,
    membersCount: members.filter(m => m.departmentId === d.id).length
  }));
  return {
    enabled: true,
    title: org.settings.publicTitle || 'Organização Etnias',
    subtitle: org.settings.publicSubtitle || '',
    bannerText: org.settings.bannerText || '',
    departments,
    members
  };
}

export const orgActions = [
  'org_member_save', 'org_member_status', 'org_department_save', 'org_department_toggle',
  'org_role_save', 'org_role_toggle', 'org_category_save', 'org_bond_save',
  'org_invite_create', 'org_invite_cancel', 'org_invite_accept', 'org_settings_save',
  'org_admin_chat'
];

export function orgAction(state, actor, body, env = process.env) {
  const org = ensureOrganization(state);
  const now = Date.now();
  touchAdminAccess(state, actor.id, now);

  switch (body.action) {
    case 'org_member_save': {
      if (!canOrg(state, actor, env, 'org_members_manage')) fail(403, 'Sem permissão para gerenciar integrantes.');
      const fullName = plain(body.fullName, 120);
      if (fullName.length < 2) fail(400, 'Informe o nome completo do integrante.');
      const departmentId = plain(body.departmentId, 80);
      if (departmentId && !org.departments.some(d => d.id === departmentId)) fail(400, 'Departamento inválido.');
      const categoryId = plain(body.categoryId, 80);
      if (categoryId && !org.categories.some(c => c.id === categoryId)) fail(400, 'Categoria inválida.');
      const bondTypeId = plain(body.bondTypeId, 80);
      if (bondTypeId && !org.bondTypes.some(b => b.id === bondTypeId)) fail(400, 'Tipo de vínculo inválido.');
      const roleIds = Array.isArray(body.roleIds) ? [...new Set(body.roleIds.map(x => plain(x, 80)).filter(id => org.roles.some(r => r.id === id)))] : [];
      const primaryRoleId = roleIds.includes(plain(body.primaryRoleId, 80)) ? plain(body.primaryRoleId, 80) : (roleIds[0] || '');
      const accountId = plain(body.accountId, 80);
      if (accountId && !(state.accounts || []).some(a => a.id === accountId)) fail(400, 'Conta vinculada não encontrada.');
      const status = ORG_STATUSES.includes(body.status) ? body.status : 'active';
      const orgAccessLevel = ORG_ACCESS_LEVELS.some(l => l.id === body.orgAccessLevel) ? body.orgAccessLevel : 'member';
      const pp = body.publicProfile && typeof body.publicProfile === 'object' ? body.publicProfile : {};
      const publicProfile = {
        showInPublic: !!pp.showInPublic,
        showPhoto: pp.showPhoto !== false,
        showRole: pp.showRole !== false,
        showDepartment: pp.showDepartment !== false,
        showDescription: pp.showDescription !== false,
        showPersonalProfile: !!pp.showPersonalProfile,
        publicBio: multi(pp.publicBio, 400)
      };

      const existing = body.id ? org.members.find(m => m.id === String(body.id)) : null;
      if (body.id && !existing) fail(404, 'Integrante não encontrado.');

      if (!existing) {
        const created = {
          id: randomUUID(),
          fullName,
          photo: plain(body.photo, 500),
          accountId,
          roleIds,
          primaryRoleId,
          departmentId,
          categoryId,
          bondTypeId,
          joinedAt: plain(body.joinedAt, 20) || new Date(now).toISOString().slice(0, 10),
          responsibilities: multi(body.responsibilities, 1000),
          registeredById: actor.id,
          status,
          statusReason: plain(body.statusReason, 240),
          isBoard: !!body.isBoard || categoryId === 'diretoria',
          featured: !!body.featured,
          orgAccessLevel,
          publicProfile,
          createdAt: now,
          updatedAt: now
        };
        org.members.unshift(created);
        addOrgAudit(org, actor, { action: 'member_created', targetType: 'member', targetId: created.id, targetName: created.fullName, field: 'cadastro', oldValue: '—', newValue: 'Ativo' });
        return { memberId: created.id };
      }

      if (existing.departmentId !== departmentId) {
        const oldD = org.departments.find(d => d.id === existing.departmentId)?.name || '—';
        const newD = org.departments.find(d => d.id === departmentId)?.name || '—';
        addOrgAudit(org, actor, { action: 'member_department_changed', targetType: 'member', targetId: existing.id, targetName: fullName, field: 'departamento', oldValue: oldD, newValue: newD, reason: plain(body.reason, 240) });
      }
      if (existing.primaryRoleId !== primaryRoleId) {
        const oldR = org.roles.find(r => r.id === existing.primaryRoleId)?.name || '—';
        const newR = org.roles.find(r => r.id === primaryRoleId)?.name || '—';
        addOrgAudit(org, actor, { action: 'member_role_changed', targetType: 'member', targetId: existing.id, targetName: fullName, field: 'cargo', oldValue: oldR, newValue: newR, reason: plain(body.reason, 240) });
      }
      if (existing.status !== status) {
        addOrgAudit(org, actor, { action: 'member_status_changed', targetType: 'member', targetId: existing.id, targetName: fullName, field: 'situação', oldValue: existing.status, newValue: status, reason: plain(body.statusReason || body.reason, 240) });
      }
      if (existing.orgAccessLevel !== orgAccessLevel) {
        addOrgAudit(org, actor, { action: 'member_access_changed', targetType: 'member', targetId: existing.id, targetName: fullName, field: 'nível de acesso', oldValue: existing.orgAccessLevel, newValue: orgAccessLevel });
      }

      Object.assign(existing, {
        fullName, photo: plain(body.photo, 500), accountId, roleIds, primaryRoleId,
        departmentId, categoryId, bondTypeId,
        joinedAt: plain(body.joinedAt, 20) || existing.joinedAt,
        responsibilities: multi(body.responsibilities, 1000),
        status, statusReason: plain(body.statusReason, 240),
        isBoard: !!body.isBoard || categoryId === 'diretoria',
        featured: !!body.featured, orgAccessLevel, publicProfile, updatedAt: now
      });
      if (status === 'ended' && accountId) revokeAdminIfEnded(state, org, accountId, actor, body.statusReason);
      return { memberId: existing.id };
    }

    case 'org_member_status': {
      if (!canOrg(state, actor, env, 'org_members_manage')) fail(403, 'Sem permissão para alterar situação.');
      const m = org.members.find(x => x.id === String(body.id || ''));
      if (!m) fail(404, 'Integrante não encontrado.');
      const next = ORG_STATUSES.includes(body.status) ? body.status : '';
      if (!next) fail(400, 'Situação inválida.');
      const old = m.status;
      m.status = next;
      m.statusReason = plain(body.reason, 240);
      m.updatedAt = now;
      addOrgAudit(org, actor, { action: 'member_status_changed', targetType: 'member', targetId: m.id, targetName: m.fullName, field: 'situação', oldValue: old, newValue: next, reason: m.statusReason });
      if (next === 'ended' && m.accountId) revokeAdminIfEnded(state, org, m.accountId, actor, m.statusReason);
      return {};
    }

    case 'org_department_save': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar departamentos.');
      const name = plain(body.name, 80);
      if (name.length < 2) fail(400, 'Informe o nome do departamento.');
      const existing = body.id ? org.departments.find(d => d.id === String(body.id)) : null;
      if (body.id && !existing) fail(404, 'Departamento não encontrado.');
      const color = ['indigo', 'purple', 'blue', 'cyan', 'green', 'amber', 'rose', 'teal'].includes(body.color) ? body.color : 'blue';
      const icon = ['scale', 'gear', 'rocket', 'sparkles', 'megaphone', 'bulb', 'trend', 'headset'].includes(body.icon) ? body.icon : 'rocket';
      const payload = {
        name,
        description: multi(body.description, 400),
        color,
        icon,
        headMemberId: plain(body.headMemberId, 80),
        publicVisible: body.publicVisible !== false,
        updatedAt: now
      };
      if (!existing) {
        const created = { id: 'dept-' + randomUUID().slice(0, 8), ...payload, active: true, createdAt: now };
        org.departments.push(created);
        addOrgAudit(org, actor, { action: 'department_created', targetType: 'department', targetId: created.id, targetName: created.name, field: 'departamento', oldValue: '—', newValue: created.name });
        return { departmentId: created.id };
      }
      const oldName = existing.name;
      Object.assign(existing, payload);
      addOrgAudit(org, actor, { action: 'department_updated', targetType: 'department', targetId: existing.id, targetName: existing.name, field: 'departamento', oldValue: oldName, newValue: existing.name });
      return { departmentId: existing.id };
    }

    case 'org_department_toggle': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar departamentos.');
      const d = org.departments.find(x => x.id === String(body.id || ''));
      if (!d) fail(404, 'Departamento não encontrado.');
      const old = d.active ? 'Ativo' : 'Desativado';
      d.active = !d.active;
      d.updatedAt = now;
      // Preserva vínculos históricos dos integrantes.
      addOrgAudit(org, actor, { action: 'department_toggled', targetType: 'department', targetId: d.id, targetName: d.name, field: 'status', oldValue: old, newValue: d.active ? 'Ativo' : 'Desativado' });
      return {};
    }

    case 'org_role_save': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar cargos.');
      const name = plain(body.name, 80);
      if (name.length < 2) fail(400, 'Informe o nome do cargo.');
      const existing = body.id ? org.roles.find(r => r.id === String(body.id)) : null;
      if (body.id && !existing) fail(404, 'Cargo não encontrado.');
      const departmentId = plain(body.departmentId, 80);
      if (departmentId && !org.departments.some(d => d.id === departmentId)) fail(400, 'Departamento inválido.');
      const payload = { name, departmentId, description: multi(body.description, 400), responsibilities: multi(body.responsibilities, 600), headMemberId: plain(body.headMemberId, 80), updatedAt: now };
      if (!existing) {
        const created = { id: 'role-' + randomUUID().slice(0, 8), ...payload, active: true, createdAt: now };
        org.roles.push(created);
        addOrgAudit(org, actor, { action: 'role_created', targetType: 'role', targetId: created.id, targetName: created.name, field: 'cargo', oldValue: '—', newValue: created.name });
        return { roleId: created.id };
      }
      const oldName = existing.name;
      Object.assign(existing, payload);
      addOrgAudit(org, actor, { action: 'role_updated', targetType: 'role', targetId: existing.id, targetName: existing.name, field: 'cargo', oldValue: oldName, newValue: existing.name });
      return { roleId: existing.id };
    }

    case 'org_role_toggle': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar cargos.');
      const r = org.roles.find(x => x.id === String(body.id || ''));
      if (!r) fail(404, 'Cargo não encontrado.');
      const old = r.active ? 'Ativo' : 'Encerrado';
      r.active = !r.active;
      r.updatedAt = now;
      addOrgAudit(org, actor, { action: 'role_toggled', targetType: 'role', targetId: r.id, targetName: r.name, field: 'status', oldValue: old, newValue: r.active ? 'Ativo' : 'Encerrado' });
      return {};
    }

    case 'org_category_save': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar categorias.');
      const name = plain(body.name, 60);
      if (name.length < 2) fail(400, 'Informe o nome da categoria.');
      const existing = body.id ? org.categories.find(c => c.id === String(body.id)) : null;
      if (!existing) {
        const created = { id: 'cat-' + randomUUID().slice(0, 8), name, description: multi(body.description, 240), active: true, order: org.categories.length + 1, createdAt: now };
        org.categories.push(created);
        addOrgAudit(org, actor, { action: 'category_created', targetType: 'category', targetId: created.id, targetName: created.name, field: 'categoria', oldValue: '—', newValue: created.name });
        return { categoryId: created.id };
      }
      existing.name = name;
      existing.description = multi(body.description, 240);
      if (typeof body.active === 'boolean') existing.active = body.active;
      return { categoryId: existing.id };
    }

    case 'org_bond_save': {
      if (!canOrg(state, actor, env, 'org_structure_manage')) fail(403, 'Sem permissão para gerenciar vínculos.');
      const name = plain(body.name, 60);
      if (name.length < 2) fail(400, 'Informe o nome do vínculo.');
      const existing = body.id ? org.bondTypes.find(b => b.id === String(body.id)) : null;
      if (!existing) {
        const created = { id: 'bond-' + randomUUID().slice(0, 8), name, active: true, createdAt: now };
        org.bondTypes.push(created);
        addOrgAudit(org, actor, { action: 'bond_created', targetType: 'bond', targetId: created.id, targetName: created.name, field: 'vínculo', oldValue: '—', newValue: created.name });
        return { bondId: created.id };
      }
      existing.name = name;
      if (typeof body.active === 'boolean') existing.active = body.active;
      return { bondId: existing.id };
    }

    case 'org_invite_create': {
      if (!canOrg(state, actor, env, 'org_invites_manage')) fail(403, 'Sem permissão para enviar convites.');
      const fullName = plain(body.fullName, 120);
      if (fullName.length < 2) fail(400, 'Informe o nome da pessoa convidada.');
      const inv = {
        id: randomUUID(),
        fullName,
        emailOrUsername: plain(body.emailOrUsername, 120),
        accountId: plain(body.accountId, 80),
        departmentId: plain(body.departmentId, 80),
        roleId: plain(body.roleId, 80),
        categoryId: plain(body.categoryId, 80),
        bondTypeId: plain(body.bondTypeId, 80),
        orgAccessLevel: ORG_ACCESS_LEVELS.some(l => l.id === body.orgAccessLevel) ? body.orgAccessLevel : 'member',
        status: 'pending',
        createdAt: now,
        createdById: actor.id
      };
      org.invites.unshift(inv);
      addOrgAudit(org, actor, { action: 'invite_created', targetType: 'invite', targetId: inv.id, targetName: inv.fullName, field: 'convite', oldValue: '—', newValue: 'Pendente' });
      return { inviteId: inv.id };
    }

    case 'org_invite_cancel': case 'org_invite_accept': {
      if (!canOrg(state, actor, env, 'org_invites_manage')) fail(403, 'Sem permissão para gerenciar convites.');
      const inv = org.invites.find(i => i.id === String(body.id || ''));
      if (!inv || inv.status !== 'pending') fail(404, 'Convite pendente não encontrado.');
      if (body.action === 'org_invite_cancel') {
        inv.status = 'cancelled';
        addOrgAudit(org, actor, { action: 'invite_cancelled', targetType: 'invite', targetId: inv.id, targetName: inv.fullName, field: 'convite', oldValue: 'Pendente', newValue: 'Cancelado' });
        return {};
      }
      inv.status = 'accepted';
      inv.acceptedAt = now;
      const member = {
        id: randomUUID(),
        fullName: inv.fullName,
        photo: '',
        accountId: inv.accountId || '',
        roleIds: inv.roleId ? [inv.roleId] : [],
        primaryRoleId: inv.roleId || '',
        departmentId: inv.departmentId || '',
        categoryId: inv.categoryId || '',
        bondTypeId: inv.bondTypeId || '',
        joinedAt: new Date(now).toISOString().slice(0, 10),
        responsibilities: '',
        registeredById: actor.id,
        status: 'active',
        statusReason: '',
        isBoard: inv.categoryId === 'diretoria',
        featured: false,
        orgAccessLevel: inv.orgAccessLevel || 'member',
        publicProfile: { showInPublic: true, showPhoto: true, showRole: true, showDepartment: true, showDescription: true, showPersonalProfile: !!inv.accountId, publicBio: '' },
        createdAt: now,
        updatedAt: now
      };
      org.members.unshift(member);
      addOrgAudit(org, actor, { action: 'invite_accepted', targetType: 'member', targetId: member.id, targetName: member.fullName, field: 'convite', oldValue: 'Pendente', newValue: 'Integrante ativo' });
      return { memberId: member.id };
    }

    case 'org_settings_save': {
      if (!canOrg(state, actor, env, 'org_public_manage')) fail(403, 'Sem permissão para configurar apresentação pública.');
      org.settings = {
        publicEnabled: body.publicEnabled !== false,
        publicTitle: plain(body.publicTitle, 100) || 'Organização Etnias',
        publicSubtitle: plain(body.publicSubtitle, 200) || '',
        bannerText: plain(body.bannerText, 240) || ''
      };
      addOrgAudit(org, actor, { action: 'settings_updated', targetType: 'settings', targetId: 'public', targetName: 'Apresentação Pública', field: 'configurações', oldValue: '—', newValue: org.settings.publicEnabled ? 'Pública ativa' : 'Pública oculta' });
      return {};
    }

    case 'org_admin_chat': {
      if (!canOrg(state, actor, env, 'org_view') && !canOrg(state, actor, env, 'team_view')) fail(403, 'Sem permissão para acessar o chat dos administradores.');
      state.chatGroups ||= [];
      const adminKeys = new Set([`id:${actor.id}`]);
      for (const a of (state.accounts || [])) {
        if (a.role === 'admin' && !a.deactivatedAt) adminKeys.add(`id:${a.id}`);
      }
      for (const t of adminTeamEntries(state)) {
        if (t.accountId && isTeamEntryActive(t) && t.status !== 'convite') adminKeys.add(`id:${t.accountId}`);
      }
      for (const m of org.members) {
        if (m.status === 'active' && m.accountId && ['general_admin', 'org_admin'].includes(m.orgAccessLevel)) {
          adminKeys.add(`id:${m.accountId}`);
        }
      }
      let g = state.chatGroups.find(x => x.id === 'org-admins');
      if (!g) {
        g = {
          id: 'org-admins',
          createdBy: `id:${actor.id}`,
          name: 'Chat dos Administradores',
          description: 'Sala interna da equipe administrativa da Organização Etnias.',
          members: [...adminKeys],
          admins: [`id:${actor.id}`],
          invited: [],
          joinedAt: Object.fromEntries([...adminKeys].map(k => [k, now]))
        };
        state.chatGroups.push(g);
        addOrgAudit(org, actor, { action: 'admin_chat_created', targetType: 'chat', targetId: 'org-admins', targetName: 'Chat dos Administradores', field: 'sala', oldValue: '—', newValue: 'Criada' });
      } else {
        g.joinedAt ||= {};
        for (const k of adminKeys) {
          if (!g.members.includes(k)) g.members.push(k);
          g.joinedAt[k] ||= now;
        }
        g.members = g.members.filter(k => adminKeys.has(k));
        if (!g.admins.includes(`id:${actor.id}`)) g.admins.push(`id:${actor.id}`);
      }
      return { chatKey: 'group:org-admins' };
    }

    default:
      fail(400, 'Ação organizacional desconhecida.');
  }
}
