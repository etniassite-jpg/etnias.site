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

// 7. Painel Central: categorias/temas e auditoria (§19–§22)
const admView = opyCommunitiesAdminView(state, superAcc, env, now);
assert.ok(admView.categories.length >= 12);
opyCommunitiesAdminAction(state, superAcc, { action: 'opy_comm_cat_save', name: 'Agroecologia Indígena' }, env, now);
assert.equal(opyCommunitiesAdminView(state, superAcc, env, now).categories.length, admView.categories.length + 1);
assert.ok(admView.audit.length >= 2);

console.log('OPY_COMMUNITIES_V12_ALL_TESTS_PASS');
