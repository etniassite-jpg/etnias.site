import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { initialState } from '../../preview/server/store.mjs';
import { communityAction, projectCommunities } from '../../preview/server/communities.mjs';
import { pageAction, pageView } from '../../preview/server/pages.mjs';
import { conexaoAction } from '../../preview/server/conexao.mjs';
import { chatAction, chatSnapshot } from '../../preview/server/chat.mjs';
import { startServer } from './helpers-server.mjs';

const env = { OPY_ADMIN_USERNAMES: 'cacique' };
const key = a => `id:${a.id}`;
const mk = (id, username, name) => ({ id, username, name, createdAt: 1000, verified: true });

test('comunidades: dono controla visibilidade do bate-papo (chatEnabled) e bloqueia community_chat quando off', () => {
  const dono = mk('10000000-0000-4000-8000-000000000001', 'dono', 'Dono da Comunidade');
  const membro = mk('10000000-0000-4000-8000-000000000002', 'membro', 'Participante');
  const state = initialState();
  state.accounts = [dono, membro];

  const created = communityAction(state, dono, {
    action: 'community_create',
    name: 'Roda Cultural',
    category: 'Cultura & Audiovisual',
    description: 'Espaço de troca e diálogo sobre cultura viva.'
  }, null, env);
  const cid = created.createdId;

  communityAction(state, membro, { action: 'community_join', communityId: cid }, null, env);

  // Padrão: chatEnabled true
  let proj = projectCommunities(state, membro, env).find(c => c.id === cid);
  assert.equal(proj.chatEnabled, true);

  const chatRes = communityAction(state, membro, { action: 'community_chat', communityId: cid }, null, env);
  assert.ok(chatRes.chatKey?.startsWith('group:'));

  // Dono desativa botão/acesso ao bate-papo
  communityAction(state, dono, {
    action: 'community_update',
    communityId: cid,
    name: 'Roda Cultural',
    description: 'Espaço de troca e diálogo sobre cultura viva.',
    chatEnabled: false
  }, null, env);

  proj = projectCommunities(state, membro, env).find(c => c.id === cid);
  assert.equal(proj.chatEnabled, false);
  assert.equal(proj.chatKey, '');

  assert.throws(
    () => communityAction(state, membro, { action: 'community_chat', communityId: cid }, null, env),
    e => e.status === 403
  );

  // Não-admin não pode alterar configuração
  assert.throws(
    () => communityAction(state, membro, {
      action: 'community_update',
      communityId: cid,
      name: 'Roda Cultural',
      description: 'Espaço de troca e diálogo sobre cultura viva.',
      chatEnabled: true
    }, null, env),
    e => e.status === 403
  );

  // Dono reativa bate-papo
  communityAction(state, dono, {
    action: 'community_update',
    communityId: cid,
    name: 'Roda Cultural',
    description: 'Espaço de troca e diálogo sobre cultura viva.',
    chatEnabled: true
  }, null, env);

  const reopened = communityAction(state, membro, { action: 'community_chat', communityId: cid }, null, env);
  assert.equal(reopened.chatKey, chatRes.chatKey);
});

test('páginas: page_chat entra no grupo da página, dono controla chatEnabled e chat reflete nome/exclusão', () => {
  const dono = mk('20000000-0000-4000-8000-000000000001', 'cacique', 'Cacique');
  const visitante = mk('20000000-0000-4000-8000-000000000002', 'taina', 'Tainá');
  const state = initialState();
  state.accounts = [dono, visitante];
  // UTAC 037: sem requireApprovalMigratedV3 a «Migração v3» (opy-pages-admin.mjs:86-90) repõe requireApproval=true.
  state.opyPagesConfig = { settings: { requireApproval: false, autoApproveAdmins: true, maxPagesPerUser: 5 }, categories: [], requireApprovalMigratedV3: true };

  const created = pageAction(state, dono, {
    action: 'page_create',
    name: 'Coletivo Kunhã',
    tagline: 'Arte e memória',
    category: 'Projeto cultural',
    publishDirect: true
  });
  const pid = created.pageId;
  assert.equal(created.status, 'aprovada');

  let view = pageView(state, visitante, pid);
  assert.equal(view.chatEnabled, true);

  // Visitante entra na sala de bate-papo da página
  const joined = pageAction(state, visitante, { action: 'page_chat', pageId: pid });
  assert.ok(joined.chatKey.startsWith('group:'));
  const group = state.chatGroups.find(g => g.pageId === pid);
  assert.ok(group);
  assert.ok(group.members.includes(key(visitante)));
  assert.equal(group.name, 'Coletivo Kunhã');

  // Visitante envia mensagem e consegue sair livremente sem precisar de outro admin
  chatAction(state, visitante, { action: 'dm', toKey: joined.chatKey, text: 'Olá pessoal!', clientId: randomUUID() });
  const snap = chatSnapshot(state, visitante, new URLSearchParams({ key: joined.chatKey }));
  assert.equal(snap.messages.length, 1);

  // Renomear página atualiza nome do grupo
  pageAction(state, dono, { action: 'page_update', pageId: pid, name: 'Coletivo Kunhã Viva' });
  assert.equal(group.name, 'Coletivo Kunhã Viva');

  // Visitante não pode alterar configurações da página
  assert.throws(
    () => pageAction(state, visitante, { action: 'page_settings', pageId: pid, chatEnabled: false }),
    e => e.status === 403
  );

  // Dono desativa botão de bate-papo da página
  pageAction(state, dono, { action: 'page_settings', pageId: pid, chatEnabled: false });
  view = pageView(state, visitante, pid);
  assert.equal(view.chatEnabled, false);
  assert.equal(view.chatKey, '');

  assert.throws(
    () => pageAction(state, visitante, { action: 'page_chat', pageId: pid }),
    e => e.status === 403
  );

  // Dono reativa e visitante sai do grupo depois
  pageAction(state, dono, { action: 'page_settings', pageId: pid, chatEnabled: true });
  const reJoined = pageAction(state, visitante, { action: 'page_chat', pageId: pid });
  assert.equal(reJoined.chatKey, joined.chatKey);

  chatAction(state, visitante, { action: 'chat_group_leave', key: joined.chatKey });
  assert.equal(group.members.includes(key(visitante)), false);

  // Excluir página remove sala associada
  pageAction(state, dono, { action: 'page_delete', pageId: pid });
  assert.equal(state.chatGroups.some(g => g.pageId === pid), false);
});

test('conexão e isolamento de bloqueios: sala coletiva funciona mesmo com bloqueio 1:1 entre participantes', () => {
  const ana = mk('30000000-0000-4000-8000-000000000001', 'ana', 'Ana');
  const beto = mk('30000000-0000-4000-8000-000000000002', 'beto', 'Beto');
  const state = initialState();
  state.accounts = [ana, beto];

  const r1 = conexaoAction(state, ana, { action: 'conexao_group_chat' });
  const r2 = conexaoAction(state, beto, { action: 'conexao_group_chat' });
  assert.ok(r1.chatKey.startsWith('group:'));
  assert.equal(r1.chatKey, r2.chatKey);

  const room = state.chatGroups.find(g => g.conexaoRoom === true);
  assert.ok(room);
  assert.ok(room.members.includes(key(ana)));
  assert.ok(room.members.includes(key(beto)));

  // Bloqueio 1:1 entre Ana e Beto não trava a sala coletiva do Conexão
  chatAction(state, ana, { action: 'chat_block', key: key(beto), blocked: true });
  chatAction(state, ana, { action: 'dm', toKey: r1.chatKey, text: 'Bom dia rede!', clientId: randomUUID() });
  chatAction(state, beto, { action: 'dm', toKey: r1.chatKey, text: 'Olá Conexão!', clientId: randomUUID() });
  chatAction(state, ana, { action: 'chat_typing', key: r1.chatKey, typing: true });

  const snap = chatSnapshot(state, beto, new URLSearchParams({ key: r1.chatKey }));
  assert.equal(snap.selected.blocked, false);
  assert.equal(snap.selected.canSend, true);
  assert.equal(snap.messages.length, 2);

  // Não permite alterações manuais na sala gerenciada do Conexão
  assert.throws(
    () => chatAction(state, ana, { action: 'chat_group_update', key: r1.chatKey, name: 'Outro nome' }),
    e => e.status === 409
  );

  // Mas participante pode sair normalmente
  chatAction(state, beto, { action: 'chat_group_leave', key: r1.chatKey });
  assert.equal(room.members.includes(key(beto)), false);
});

test('servidor HTTP: /api/community retorna chatKey em page_chat e conexao_group_chat e respeita chatEnabled', async () => {
  const seed = initialState();
  seed.opyPagesConfig = { settings: { requireApproval: false, autoApproveAdmins: true, maxPagesPerUser: 5 }, categories: [] };
  const s = await startServer({ env, seed });
  try {
    const reg = await s.api({ acceptTerms: true, action: 'register', username: 'cacique', name: 'Cacique', password: 'Senha-forte-2026', googleKey: 'cacique@example.com', phone: '11999990001' });
    assert.equal(reg.status, 200);
    const cookie = reg.cookie;

    const pCreate = await s.api({ action: 'page_create', name: 'Aldeia Web', category: 'Projeto cultural', publishDirect: true }, { cookie });
    assert.equal(pCreate.status, 200);
    const pid = pCreate.data.pageId;

    const pChat = await s.api({ action: 'page_chat', pageId: pid }, { cookie });
    assert.equal(pChat.status, 200);
    assert.ok(pChat.data.chatKey?.startsWith('group:'));

    const pOff = await s.api({ action: 'page_settings', pageId: pid, chatEnabled: false }, { cookie });
    assert.equal(pOff.status, 200);
    const pChatBlocked = await s.api({ action: 'page_chat', pageId: pid }, { cookie });
    assert.equal(pChatBlocked.status, 403);

    const cx = await s.api({ action: 'conexao_group_chat' }, { cookie });
    assert.equal(cx.status, 200);
    assert.ok(cx.data.chatKey?.startsWith('group:'));
  } finally {
    await s.stop();
  }
});
