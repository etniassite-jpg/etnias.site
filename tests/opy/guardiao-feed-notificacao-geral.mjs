import test from 'node:test';
import assert from 'node:assert/strict';
import { guardiaoAction, guardiaoAdminAction, guardiaoMaracaItems } from '../../preview/server/guardiao.mjs';
import { adminAction } from '../../preview/server/admin.mjs';

function makeState() {
  return {
    accounts: [
      { id: 'adm-1', name: 'Admin Geral', username: 'admin_geral', role: 'admin', createdAt: 1000 },
      { id: 'adm-2', name: 'Admin Dois', username: 'admin_dois', role: 'admin', createdAt: 1000 },
      { id: 'usr-1', name: 'Denunciante Silva', username: 'denunciante', createdAt: 1000 },
      { id: 'usr-2', name: 'Membro Comunidade', username: 'comunidade', createdAt: 1000 }
    ],
    posts: [],
    adminLog: []
  };
}

test('Denúncia anônima aprovada não vaza autor e avisa só a curadoria no Maracá', () => {
  const state = makeState();
  const env = { OPY_ADMIN_USERS: 'admin_geral' };
  const admin = state.accounts[0];
  const reporter = state.accounts.find(a => a.id === 'usr-1');
  const other = state.accounts.find(a => a.id === 'usr-2');
  const now = 1_750_000_000_000;

  const created = guardiaoAction(state, reporter, {
    action: 'guardiao_denuncia_create',
    tipo: 'desmatamento',
    descricao: 'Desmatamento ilegal registrado na margem do igarapé com tratores.',
    comunidade: 'Aldeia Nova',
    latitude: -3.12,
    longitude: -60.02,
    anonimo: true
  }, null, env, now);

  assert.equal(state.posts.length, 0, 'Denúncia pendente não entra no feed antes da aprovação');

  const approved = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_denuncia_status',
    id: created.denuncia.id,
    status: 'aprovado'
  }, env, now + 1000);

  assert.equal(state.posts.length, 1, 'Denúncia aprovada deve gerar 1 publicação no feed geral');
  const post = state.posts[0];
  assert.equal(post.guardiaoOrigin, true);
  assert.equal(post.guardiaoCard?.kind, 'denuncia');
  assert.equal(post.guardiaoCard?.id, created.denuncia.id);
  assert.equal(post.authorId, '', 'Denúncia anônima nunca pode expor authorId');
  assert.equal(post.author, 'Guardião da Floresta');
  assert.ok(approved.broadcastPush, 'Deve retornar payload de broadcastPush');

  const noticesForCurator = guardiaoMaracaItems(state, 'adm-2', now + 2000, env);
  assert.ok(noticesForCurator.some(n => n.title === 'Nova ocorrência registrada no Guardião' && n.href === '/guardiao/'), 'A curadoria recebe o aviso no Maracá, sem dados do relato');
  assert.equal(guardiaoMaracaItems(state, other.id, now + 2000, env).length, 0, 'Quem não é da curadoria não recebe o aviso');

  // Atualizar de aprovado para verificado não deve duplicar post nem notificação
  guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_denuncia_status',
    id: created.denuncia.id,
    status: 'verificado'
  }, env, now + 3000);
  assert.equal(state.posts.length, 1, 'Não deve duplicar publicação ao marcar como verificado');
  assert.equal(state.posts[0].guardiaoCard.status, 'verificado');
  assert.equal(state.guardiaoGlobalNotices.length, 1, 'Não deve duplicar notificação global');
});

test('Trilha e vegetação aprovadas vão para o Feed e notificam todos sem duplicar', () => {
  const state = makeState();
  const env = { OPY_ADMIN_USERS: 'admin_geral' };
  const admin = state.accounts[0];
  const user1 = state.accounts.find(a => a.id === 'usr-1');
  const user2 = state.accounts.find(a => a.id === 'usr-2');
  const now = 1_750_000_000_000;

  const trRes = guardiaoAction(state, user1, {
    action: 'guardiao_trilha_create',
    nome: 'Trilha da Cachoeira',
    descricao: 'Caminho pela mata com avistamento de fauna local.',
    dificuldade: 'moderada',
    modalidade: 'pe',
    pontos: [{ lat: -3.1, lng: -60.0 }, { lat: -3.11, lng: -60.01 }],
    shareFeed: true
  }, null, env, now);

  assert.equal(state.posts.length, 1);
  assert.equal(state.posts[0].guardiaoCard?.kind, 'trilha');
  assert.equal(trRes.broadcastPush, undefined, 'Pendente ainda não avisa');
  assert.ok(!guardiaoMaracaItems(state, user2.id, now + 500).some(n => n.title.includes('Trilha da Cachoeira')));

  // Aprovar no admin avisa todos e não duplica a publicação
  const trApp = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_campo_status',
    kind: 'trilha',
    id: trRes.trilhaId,
    status: 'aprovado'
  }, env, now + 1000);
  assert.equal(state.posts.length, 1);
  assert.equal(state.guardiaoGlobalNotices.length, 1);
  assert.ok(trApp.broadcastPush);
  assert.ok(guardiaoMaracaItems(state, user2.id, now + 1500).some(n => n.title.includes('Trilha da Cachoeira')));

  // Vegetação criada sem shareFeed entra no feed ao ser aprovada pelo Admin
  const vegRes = guardiaoAction(state, user1, {
    action: 'guardiao_vegetacao_create',
    tipo: 'arvore',
    nome: 'Samaúma Centenária',
    especie: 'Ceiba pentandra',
    latitude: -3.12,
    longitude: -60.02,
    shareFeed: false
  }, null, env, now + 2000);

  assert.equal(state.posts.length, 1, 'Sem shareFeed, aguarda aprovação');
  const vegApp = guardiaoAdminAction(state, admin, {
    action: 'guardiao_admin_campo_status',
    kind: 'vegetacao',
    id: vegRes.vegetacaoId,
    status: 'aprovado'
  }, env, now + 3000);
  assert.equal(state.posts.length, 2, 'Após aprovação do Admin, vegetação entra no feed');
  assert.ok(vegApp.broadcastPush);
  assert.ok(guardiaoMaracaItems(state, user2.id, now + 3500).some(n => n.title.includes('Samaúma Centenária')));
});

test('Painel Admin concede e remove Selo Cocar (admin_verify)', () => {
  const state = makeState();
  const env = { OPY_ADMIN_USERS: 'admin_geral' };
  const admin = state.accounts[0];
  const member = state.accounts.find(a => a.id === 'usr-1');

  assert.equal(!!member.verified, false);
  adminAction(state, admin, { action: 'admin_verify', userKey: `id:${member.id}`, verified: true, reason: 'Liderança verificada' }, env);
  assert.equal(member.verified, true);

  adminAction(state, admin, { action: 'admin_verify', userKey: `id:${member.id}`, verified: false, reason: 'Revisão de cadastro' }, env);
  assert.equal(!!member.verified, false);
});
