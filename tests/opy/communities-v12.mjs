// Suíte automatizada Comunidades v1.2 (Partes I–V & §41):
// Valida aprovação central obrigatória, visibilidade pública/privada, aprovação prévia de posts,
// gerenciamento completo de moderadores (convite, 22 permissões, suspensão temporária, remoção preservando participante/histórico),
// limites de autoridade (§33), advertência/suspensão de membros, transferência de propriedade, exclusão segura e RBAC central.
import assert from 'node:assert/strict';
import {
  communityAction, projectCommunities, canViewCommunityContent, canPostInCommunity,
  communityStatsView, communityMedia, ALL_MOD_PERMS
} from '../../preview/server/communities.mjs';
import {
  ensureCommunitiesConfig, opyCommunitiesAdminAction, opyCommunitiesAdminView
} from '../../preview/server/communities-admin.mjs';
import { rbacAction, hasPerm } from '../../preview/server/rbac.mjs';

const env = { OPY_ADMIN_USERNAMES: 'superchefe' };
const now = Date.now();
const state = {
  accounts: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'Super Chefe', username: 'superchefe', createdAt: now - 10e6 },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Ana Analista', username: 'ana_analista', createdAt: now - 8e6 },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Dono Aldeia', username: 'dono_aldeia', createdAt: now - 5e6 },
    { id: '44444444-4444-4444-8444-444444444444', name: 'Mod Convidado', username: 'mod_user', createdAt: now - 4e6 },
    { id: '55555555-5555-4555-8555-555555555555', name: 'Membro Rede', username: 'membro_rede', createdAt: now - 2e6 }
  ],
  posts: [],
  interests: {},
  communityReports: [],
  communityNotices: [],
  communityAudit: [],
  adminLog: []
};

const [superAcc, analystAcc, ownerAcc, modAcc, memberAcc] = state.accounts;
const expectFail = (fn, status) => {
  let err = null;
  try { fn(); } catch (e) { err = e; }
  assert.ok(err, `Esperava erro HTTP ${status}`);
  if (status) assert.equal(err.status, status, `Esperava ${status}, veio ${err.status}: ${err.message}`);
};

// 1. RBAC central para Comunidades
rbacAction(state, superAcc, { action: 'admin_team_add', username: 'ana_analista', level: 'analyst', roleTitle: 'Analista' }, env, now);
assert.equal(hasPerm(state, superAcc, 'communities_approve', env), true);
assert.equal(hasPerm(state, analystAcc, 'communities_request_correction', env), true);
assert.equal(hasPerm(state, analystAcc, 'communities_approve', env), false);

// 2. Fluxo de aprovação central obrigatória (§17)
ensureCommunitiesConfig(state);
const created = communityAction(state, ownerAcc, {
  action: 'community_create',
  name: 'Círculo de Saberes',
  bio: 'Espaço coletivo de troca de conhecimentos',
  category: 'Saberes & Educação',
  theme: 'Letramento digital',
  visibility: 'public',
  requireJoinApproval: false,
  requirePostApproval: true,
  description: 'Comunidade coletiva para diálogo e produção compartilhada.'
});
const cid = created.createdId;
assert.equal(created.status, 'aguardando_aprovacao');

// Invisível para usuários comuns antes da aprovação; visível para o dono
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === cid), false);
assert.equal(projectCommunities(state, ownerAcc, env).some(x => x.id === cid), true);
expectFail(() => communityAction(state, memberAcc, { action: 'community_join', communityId: cid }), 403);

// Analista inicia revisão -> solicita correção -> Dono reenvia -> Superadmin aprova
opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_start_review', communityId: cid }, env, now);
expectFail(() => opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_approve', communityId: cid }, env, now), 403);
opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_request_correction', communityId: cid, reason: 'Detalhar propósito.' }, env, now);
assert.equal(projectCommunities(state, ownerAcc, env).find(x => x.id === cid).status, 'correcao_solicitada');

communityAction(state, ownerAcc, {
  action: 'community_update',
  communityId: cid,
  name: 'Círculo de Saberes Vivos',
  description: 'Comunidade coletiva para diálogo e produção compartilhada com regras claras.',
  resubmit: true
});
assert.equal(projectCommunities(state, ownerAcc, env).find(x => x.id === cid).status, 'aguardando_aprovacao');

opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_approve', communityId: cid }, env, now);
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === cid), true);
assert.ok(state.communityNotices.some(n => n.userId === ownerAcc.id && n.title.includes('aprovada')));

// 3. Membro entra na comunidade pública e envia mídia da comunidade
const coverUuid = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
communityAction(state, ownerAcc, { action: 'community_media', communityId: cid, kind: 'cover' }, { id: coverUuid, kind: 'image' });
assert.ok(communityMedia(state, coverUuid));
communityAction(state, memberAcc, { action: 'community_join', communityId: cid });
assert.equal(canViewCommunityContent(state, memberAcc, cid), true);

// 4. Parte V (§§24–35): Convite de moderador, 22 permissões individuais, suspensão e limites de autoridade (§33)
const modKey = `id:${modAcc.id}`;
const ownerKey = `id:${ownerAcc.id}`;
const memKey = `id:${memberAcc.id}`;

// Não-dono não pode convidar moderador (§33.1)
expectFail(() => communityAction(state, memberAcc, { action: 'community_mod_invite', communityId: cid, memberKey: modKey, perms: { posts_pin: true } }), 403);

// Dono convida modAcc apenas com permissão `posts_pin` e `reports_analyze` (sem `posts_delete`)
const inv = communityAction(state, ownerAcc, {
  action: 'community_mod_invite',
  communityId: cid,
  memberKey: modKey,
  perms: { posts_pin: true, reports_analyze: true, org_announce: true }
});
assert.ok(inv.inviteId);
assert.ok(state.communityNotices.some(n => n.userId === modAcc.id));

// Antes de aceitar, não tem acesso de moderação
const commObj = state.communities.find(c => c.id === cid);
assert.equal(commObj.moderators.includes(modKey), false);

// Mod aceita o convite (§27.2)
const resp = communityAction(state, modAcc, { action: 'community_mod_invite_respond', communityId: cid, inviteId: inv.inviteId, accept: true });
assert.equal(resp.accepted, true);
assert.equal(commObj.moderators.includes(modKey), true);

// Publicação na comunidade para testar permissões granulares
state.posts.push({ id: 'post-c1', communityId: cid, authorId: memberAcc.id, author: memberAcc.name, text: 'Olá círculo!', createdAt: now });

// Mod TEM `posts_pin`, logo consegue fixar
communityAction(state, modAcc, { action: 'community_pin', communityId: cid, postId: 'post-c1' });
assert.equal(commObj.pinnedPostId, 'post-c1');

// Mod NÃO TEM `posts_delete`, logo falha com 403
expectFail(() => communityAction(state, modAcc, { action: 'community_moderate_post', communityId: cid, postId: 'post-c1' }), 403);

// Mod não pode alterar suas próprias permissões nem remover dono (§33)
expectFail(() => communityAction(state, modAcc, { action: 'community_mod_update_perms', communityId: cid, memberKey: modKey, perms: Object.fromEntries(ALL_MOD_PERMS.map(p => [p, true])) }), 403);
expectFail(() => communityAction(state, modAcc, { action: 'community_remove_member', communityId: cid, memberKey: ownerKey }), 403);

// Suspensão temporária das permissões (§31): bloqueia ações imediatamente, mas mantém como membro
communityAction(state, ownerAcc, { action: 'community_mod_suspend', communityId: cid, memberKey: modKey, reason: 'Revisão interna' });
expectFail(() => communityAction(state, modAcc, { action: 'community_pin', communityId: cid, postId: '' }), 403);
assert.equal(commObj.members.includes(modKey), true);

// Reativação devolve acesso; remoção definitiva (§30) revoga acesso e mantém participante + histórico
communityAction(state, ownerAcc, { action: 'community_mod_reactivate', communityId: cid, memberKey: modKey });
communityAction(state, ownerAcc, { action: 'community_mod_update_perms', communityId: cid, memberKey: modKey, perms: { posts_pin: true, posts_delete: true } });
communityAction(state, modAcc, { action: 'community_pin', communityId: cid, postId: '' });

communityAction(state, ownerAcc, { action: 'community_mod_remove', communityId: cid, memberKey: modKey });
assert.equal(commObj.moderators.includes(modKey), false);
assert.equal(commObj.members.includes(modKey), true, 'Moderador removido permanece participante');
assert.ok(commObj.modLog.length >= 4, 'Histórico de ações dos moderadores preservado');

// 5. Advertência, suspensão temporária de participante (§14 e §41) e estatísticas (§15)
communityAction(state, ownerAcc, { action: 'community_member_warn', communityId: cid, memberKey: memKey, reason: 'Evite links externos sem contexto.' });
communityAction(state, ownerAcc, { action: 'community_member_suspend', communityId: cid, memberKey: memKey, days: 7, reason: 'Descumprimento reiterado' });
expectFail(() => canPostInCommunity(state, memberAcc, cid), 403);
communityAction(state, ownerAcc, { action: 'community_member_unsuspend', communityId: cid, memberKey: memKey });
assert.ok(canPostInCommunity(state, memberAcc, cid));

communityAction(state, ownerAcc, { action: 'community_visit', communityId: cid });
const stats = communityStatsView(state, ownerAcc, cid, now);
assert.equal(stats.viewsTotal, 1);

// 6. Transferência de propriedade (§41) + exclusão pelo dono preservando contas pessoais (§11.1)
communityAction(state, ownerAcc, { action: 'community_role', communityId: cid, memberKey: modKey, role: 'admin' });
communityAction(state, ownerAcc, { action: 'community_transfer_owner', communityId: cid, memberKey: modKey });
assert.equal(commObj.createdBy, modKey);

expectFail(() => communityAction(state, ownerAcc, { action: 'community_delete', communityId: cid }), 403);
communityAction(state, modAcc, { action: 'community_delete', communityId: cid, reason: 'Encerramento do projeto' });
assert.equal(state.communities.some(c => c.id === cid), false);
assert.equal(state.accounts.length, 5, 'Contas pessoais intactas após exclusão da comunidade');

// 7. Painel Central: categorias/temas e auditoria (§19–§22 + Complementação §§16.1–16.11)
const admView = opyCommunitiesAdminView(state, superAcc, env, now);
assert.ok(admView.categories.length >= 16);
assert.ok(admView.missionSegments.length >= 10);
assert.ok(admView.autonomyPrinciple?.summary);
assert.ok(admView.stats?.periods?.day && admView.stats?.periods?.week && admView.stats?.periods?.month && admView.stats?.periods?.year && admView.stats?.periods?.all);

// 7.1 Categorias: criar com descrição/temas, reordenar, editar/desativar/excluir tema, impedir exclusão com vínculo, permitir sem vínculo (§16.5)
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_cat_save',
  name: 'Agroecologia Indígena',
  description: 'Sistemas agroflorestais e sementes tradicionais',
  themes: 'Sementes nativas, Sistemas agroflorestais'
}, env, now);
let catsAfter = opyCommunitiesAdminView(state, superAcc, env, now).categories;
const agroCat = catsAfter.find(x => x.name === 'Agroecologia Indígena');
assert.ok(agroCat && agroCat.themes.length === 2);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_cat_reorder', id: agroCat.id, direction: -1 }, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_theme_save', categoryId: agroCat.id, themeId: agroCat.themes[0].id, name: 'Sementes crioulas' }, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_theme_save', categoryId: agroCat.id, themeId: agroCat.themes[1].id, toggle: true }, env, now);
assert.equal(opyCommunitiesAdminView(state, superAcc, env, now).categories.find(x => x.id === agroCat.id).themes[1].active, false);

// Cria nova comunidade vinculada a Agroecologia Indígena para validar bloqueio de exclusão (§16.5), reclassificação (§16.4) e denúncia (§16.6)
const linkedRes = communityAction(state, ownerAcc, {
  action: 'community_create',
  name: 'Coletivo Sementes Vivas',
  category: 'Agroecologia Indígena',
  theme: 'Sementes crioulas',
  visibility: 'public',
  description: 'Coletivo territorial de preservação de sementes.'
});
const lid = linkedRes.createdId;
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_approve', communityId: lid }, env, now);

// Não pode excluir categoria enquanto houver comunidade vinculada
expectFail(() => opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_cat_delete', id: agroCat.id }, env, now), 409);

// Reclassifica comunidade (§16.4) -> libera exclusão da categoria vazia
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_admin_edit',
  communityId: lid,
  category: 'Território & Guardiões',
  theme: 'Proteção territorial',
  reason: 'Alinhamento temático'
}, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_cat_delete', id: agroCat.id }, env, now);
assert.equal(opyCommunitiesAdminView(state, superAcc, env, now).categories.some(x => x.id === agroCat.id), false);

// 7.2 Denúncia não suspende automaticamente e aceita observação, esclarecimento, advertência, medida e suspensão/reativação (§16.6)
communityAction(state, memberAcc, {
  action: 'community_report',
  communityId: lid,
  reason: 'Conteúdo fora das regras',
  details: 'Descrição detalhada da ocorrência para análise administrativa.'
});
const linkCommObj = state.communities.find(c => c.id === lid);
assert.equal(!!linkCommObj.suspended, false, 'Denúncia nunca suspende automaticamente (§16.6)');
const repId = state.communityReports[state.communityReports.length - 1].id;
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_report_decide', reportId: repId, decision: 'observacao', reason: 'Em verificação preliminar.' }, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_report_decide', reportId: repId, decision: 'esclarecimento', reason: 'Aguardando manifestação do responsável.' }, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_report_decide', reportId: repId, decision: 'advertencia', reason: 'Ajustar publicação conforme protocolo.' }, env, now);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_report_decide', reportId: repId, decision: 'medida_administrativa', reason: 'Revisão obrigatória de postagens por 7 dias.' }, env, now);
assert.equal(!!linkCommObj.suspended, false);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_report_decide', reportId: repId, decision: 'suspender', reason: 'Reincidência confirmada em análise.' }, env, now);
assert.equal(!!linkCommObj.suspended, true);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_reactivate', communityId: lid, reason: 'Correções realizadas' }, env, now);
assert.equal(!!linkCommObj.suspended, false);

// 7.3 Configurações gerais (§16.9) e aplicação efetiva no backend
assert.equal(hasPerm(state, superAcc, 'communities_settings_manage', env), true);
assert.equal(hasPerm(state, analystAcc, 'communities_settings_manage', env), false);
expectFail(() => opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_settings_save', allowPrivateCommunities: false }, env, now), 403);
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_settings_save',
  allowPrivateCommunities: false,
  allowInviteLinks: false,
  trackVisits: false
}, env, now);
expectFail(() => communityAction(state, ownerAcc, {
  action: 'community_create',
  name: 'Comunidade Privada Bloqueada',
  category: 'Projeto & Rede',
  visibility: 'private',
  description: 'Deve ser bloqueada quando privadas estiverem desabilitadas.'
}), 403);
expectFail(() => communityAction(state, ownerAcc, { action: 'community_link_create', communityId: lid, days: 7 }), 403);
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_settings_save',
  allowPrivateCommunities: true,
  allowInviteLinks: true,
  trackVisits: true
}, env, now);

// 7.4 Auditoria preservada mesmo após revogação de acesso do administrador (§16.10)
const auditBeforeRevoke = opyCommunitiesAdminView(state, superAcc, env, now).audit.filter(l => l.by === `id:${analystAcc.id}`).length;
assert.ok(auditBeforeRevoke >= 2);
rbacAction(state, superAcc, { action: 'admin_team_block', accountId: analystAcc.id, reason: 'Fim do ciclo' }, env, now);
assert.equal(hasPerm(state, analystAcc, 'communities_view', env), false);
const auditAfterRevoke = opyCommunitiesAdminView(state, superAcc, env, now).audit.filter(l => l.by === `id:${analystAcc.id}`).length;
assert.equal(auditAfterRevoke, auditBeforeRevoke, 'Histórico preservado após revogação de permissões');

// 8. Paridade com OPY Páginas e OPY Blogs: bloqueio, suspensão com prazo, destaque, parecer técnico, moderação de posts e novas configs
assert.equal(hasPerm(state, superAcc, 'communities_block', env), true);
assert.equal(hasPerm(state, superAcc, 'communities_feature', env), true);
assert.equal(hasPerm(state, analystAcc, 'communities_block', env), false);

// 8.1 Parecer técnico de análise em solicitação pendente
const pendRes = communityAction(state, ownerAcc, {
  action: 'community_create',
  name: 'Comunidade Para Parecer',
  category: 'Saberes & Educação',
  visibility: 'public',
  description: 'Aguardando parecer de análise técnica.'
});
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_analyst_note',
  communityId: pendRes.createdId,
  note: 'Documentação inicial coerente.'
}, env, now);
assert.equal(opyCommunitiesAdminView(state, superAcc, env, now).requests.find(x => x.id === pendRes.createdId).analystNote, 'Documentação inicial coerente.');

// 8.2 Destacar comunidade (vitrine / grupos ordenados primeiro)
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_feature', communityId: lid }, env, now);
const listWithFeature = projectCommunities(state, memberAcc, env);
assert.equal(listWithFeature[0].id, lid);
assert.equal(listWithFeature[0].featured, true);

// 8.3 Suspensão com prazo (7d) + histórico de suspensões + reativação
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_suspend', communityId: lid, days: 7, reason: 'Revisão temporária de 7 dias' }, env, now);
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === lid), false);
assert.ok(opyCommunitiesAdminView(state, superAcc, env, now).suspensions.some(x => x.id === lid && x.suspended?.days === 7));
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_reactivate', communityId: lid, reason: 'Prazo encerrado' }, env, now);
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === lid), true);

// 8.4 Bloqueio e desbloqueio administrativo
expectFail(() => opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_block', communityId: lid, reason: 'x' }, env, now), 403);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_block', communityId: lid, reason: 'Violação grave das regras' }, env, now);
assert.equal(opyCommunitiesAdminView(state, superAcc, env, now).overview.blockedCount, 1);
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === lid), false);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_unblock', communityId: lid, reason: 'Situação regularizada' }, env, now);
assert.equal(projectCommunities(state, memberAcc, env).some(x => x.id === lid), true);

// 8.5 Controle central de publicações, aba Responsáveis e aba Publicações
state.posts.push({ id: 'post-adm-1', communityId: lid, authorId: ownerAcc.id, author: ownerAcc.name, text: 'Publicação de teste para moderação central.', createdAt: now });
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_post_toggle_hide', postId: 'post-adm-1' }, env, now);
assert.equal(state.posts.find(p => p.id === 'post-adm-1').communityHidden, true);
assert.ok(opyCommunitiesAdminView(state, superAcc, env, now).creators.some(cr => cr.key === ownerKey));
assert.ok(opyCommunitiesAdminView(state, superAcc, env, now).posts.some(p => p.id === 'post-adm-1' && p.hidden === true));

// 8.6 Novas configurações de paridade (autoApproveAdmins, allowShareToFeed, maxPostsPerCommunity, editorialGuidelines, reportRules)
opyCommunitiesAdminAction(state, superAcc, {
  action: 'opy_comm_settings_save',
  autoApproveAdmins: true,
  allowShareToFeed: false,
  maxPostsPerCommunity: 10,
  editorialGuidelines: 'Diretrizes unificadas.',
  reportRules: 'Regras unificadas.'
}, env, now);
const autoAdmCreated = communityAction(state, superAcc, {
  action: 'community_create',
  name: 'Comunidade Aprovada Auto',
  category: 'Projeto & Rede',
  visibility: 'public',
  description: 'Criada por admin com autoApproveAdmins ativo.'
}, null, env);
assert.equal(autoAdmCreated.status, 'ativa');

// Restaura limite padrão e remove post-adm-1 via moderação central
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_post_remove', postId: 'post-adm-1', reason: 'Limpeza de teste' }, env, now);
assert.equal(state.posts.some(p => p.id === 'post-adm-1'), false);

// Valida maxPostsPerCommunity bloqueando criação quando limite atingido
state.posts.push({ id: 'post-cap-1', communityId: lid, authorId: ownerAcc.id, author: ownerAcc.name, text: 'Limite 1', createdAt: now });
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_settings_save', maxPostsPerCommunity: 10 }, env, now);
state.communitiesConfig.settings.maxPostsPerCommunity = 1;
expectFail(() => canPostInCommunity(state, ownerAcc, lid, now), 409);

// 9. Exclusão administrativa de comunidade/grupo (opy_comm_delete): exige permissão, motivo, limpa chat e desvincula posts
expectFail(() => opyCommunitiesAdminAction(state, analystAcc, { action: 'opy_comm_delete', communityId: lid, reason: 'Sem permissão' }, env, now), 403);
expectFail(() => opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_delete', communityId: lid, reason: '' }, env, now), 400);
state.chatGroups ||= [];
state.chatGroups.push({ id: 'cg-comm-1', communityId: lid, name: 'Chat do Grupo' });
const delCommRes = opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_delete', communityId: lid, reason: 'Grupo duplicado removido pela administração' }, env, now);
assert.equal(delCommRes.deleted, true);
assert.equal(state.communities.some(c => c.id === lid), false, 'Comunidade deve ser removida');
assert.equal(state.chatGroups.some(g => g.communityId === lid), false, 'Chat do grupo deve ser removido');
assert.equal(state.posts.find(p => p.id === 'post-cap-1').communityId, '', 'Posts devem ser desvinculados do grupo excluído');
assert.ok(state.communityAudit.some(a => a.action === 'Comunidade excluída pela administração' && a.targetId === lid));
assert.ok(state.communityNotices.some(n => n.userId === ownerAcc.id && /excluída pela administração/i.test(n.title)));

console.log('OPY_COMMUNITIES_V12_ALL_TESTS_PASS');
