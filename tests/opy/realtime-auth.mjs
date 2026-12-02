import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import {
  authorizeChannelAccess,
  parseChannel,
  isValidSocketId,
  dmConversationId,
  groupConversationId,
  aiConversationId,
  userNotificationsChannel,
  userChatChannel,
  userCallsChannel,
  chatChannel,
  aiChatChannel,
  callChannel
} from '../../preview/server/realtime/channels.mjs';
import { PusherBroadcaster } from '../../preview/server/realtime/pusher-provider.mjs';
import { createEventEnvelope, validateEventEnvelope } from '../../preview/server/realtime/events.mjs';
import { startServer } from './helpers-server.mjs';

const A = '10000000-0000-4000-8000-000000000001';
const B = '20000000-0000-4000-8000-000000000002';
const C = '30000000-0000-4000-8000-000000000003';
const G1 = '40000000-0000-4000-8000-000000000004';
const CALL1 = '50000000-0000-4000-8000-000000000005';
const CALL_DONE = '60000000-0000-4000-8000-000000000006';

function baseState() {
  return {
    accounts: [
      { id: A, name: 'Ana', username: 'ana' },
      { id: B, name: 'Beto', username: 'beto' },
      { id: C, name: 'Caio', username: 'caio' }
    ],
    chatBlocks: {},
    chatGroups: [
      { id: G1, name: 'Aldeia', members: [`id:${A}`, `id:${B}`], admins: [`id:${A}`], invited: [] }
    ],
    calls: [
      { id: CALL1, kind: 'audio', fromKey: `id:${A}`, toKey: `id:${B}`, status: 'ringing', createdAt: Date.now() },
      { id: CALL_DONE, kind: 'video', fromKey: `id:${A}`, toKey: `id:${B}`, status: 'ended', createdAt: Date.now() - 60_000, endedAt: Date.now() - 10_000 }
    ],
    groupCalls: []
  };
}

test('channels: validação de formato, socket_id e compatibilidade Pusher', () => {
  assert.equal(isValidSocketId('12345.67890'), true);
  assert.equal(isValidSocketId('invalid'), false);
  assert.equal(isValidSocketId('123.456.789'), false);

  const dm = dmConversationId(B, A);
  assert.equal(dm, `dm_${A}_${B}`, 'ordenação canônica dos UUIDs');
  assert.equal(parseChannel(chatChannel(dm))?.kind, 'dm');
  assert.equal(parseChannel(`private-chat.dm_${B}_${A}`), null, 'rejeita DM fora de ordem canônica');
  assert.equal(parseChannel('public-channel'), null, 'rejeita canais públicos');
  assert.equal(parseChannel('private-chat.dm:a|b'), null, 'rejeita caracteres inválidos no Pusher');
});

test('autorização de todos os 6 canais e bloqueio de acesso cruzado', () => {
  const st = baseState();
  const accA = st.accounts[0];
  const accB = st.accounts[1];
  const accC = st.accounts[2];

  // Notificações, chat pessoal e chamadas pessoais
  assert.equal(authorizeChannelAccess(st, accA, userNotificationsChannel(A)).ok, true);
  assert.equal(authorizeChannelAccess(st, accA, userNotificationsChannel(B)).status, 403);
  assert.equal(authorizeChannelAccess(st, accA, userChatChannel(A)).ok, true);
  assert.equal(authorizeChannelAccess(st, accA, userChatChannel(C)).status, 403);
  assert.equal(authorizeChannelAccess(st, accA, userCallsChannel(A)).ok, true);
  assert.equal(authorizeChannelAccess(st, accC, userCallsChannel(A)).status, 403);

  // DM: participantes autorizados; terceiro bloqueado; após chatBlock ambos bloqueados
  const dmCh = chatChannel(dmConversationId(A, B));
  assert.equal(authorizeChannelAccess(st, accA, dmCh).ok, true);
  assert.equal(authorizeChannelAccess(st, accB, dmCh).ok, true);
  assert.equal(authorizeChannelAccess(st, accC, dmCh).status, 403);
  st.chatBlocks[`id:${A}`] = [`id:${B}`];
  assert.equal(authorizeChannelAccess(st, accA, dmCh).status, 403);
  assert.equal(authorizeChannelAccess(st, accB, dmCh).status, 403);
  st.chatBlocks = {};

  // Grupo: membros autorizados; não membro bloqueado; após remoção -> 403
  const gCh = chatChannel(groupConversationId(G1));
  assert.equal(authorizeChannelAccess(st, accA, gCh).ok, true);
  assert.equal(authorizeChannelAccess(st, accB, gCh).ok, true);
  assert.equal(authorizeChannelAccess(st, accC, gCh).status, 403);
  st.chatGroups[0].members = [`id:${A}`];
  assert.equal(authorizeChannelAccess(st, accB, gCh).status, 403);

  // IA: estritamente isolada ao dono da conta
  const aiA = aiChatChannel(aiConversationId(A, 'etnia'));
  assert.equal(authorizeChannelAccess(st, accA, aiA).ok, true);
  assert.equal(authorizeChannelAccess(st, accB, aiA).status, 403);
  assert.equal(authorizeChannelAccess(st, accC, aiA).status, 403);

  // Chamada: participantes em chamada ativa autorizados; terceiro -> 403; encerrada -> 403
  assert.equal(authorizeChannelAccess(st, accA, callChannel(CALL1)).ok, true);
  assert.equal(authorizeChannelAccess(st, accB, callChannel(CALL1)).ok, true);
  assert.equal(authorizeChannelAccess(st, accC, callChannel(CALL1)).status, 403);
  assert.equal(authorizeChannelAccess(st, accA, callChannel(CALL_DONE)).status, 403);

  // Conta suspensa -> 403 em todos os canais
  accA.suspension = { at: Date.now(), reason: 'moderação' };
  assert.equal(authorizeChannelAccess(st, accA, userNotificationsChannel(A)).status, 403);
  assert.equal(authorizeChannelAccess(st, accA, callChannel(CALL1)).status, 403);
});

test('PusherBroadcaster: assinatura HMAC oficial, config pública sem segredo e envelope v1 sanitizado', () => {
  const secret = 'segredo-super-privado-nunca-expor-999';
  const pusher = new PusherBroadcaster({
    appId: '123456',
    key: 'pk_test_public_key',
    secret,
    cluster: 'sa1'
  });

  const cfg = pusher.publicConfig();
  assert.equal(cfg.enabled, true);
  assert.equal(cfg.key, 'pk_test_public_key');
  assert.equal(cfg.cluster, 'sa1');
  assert.equal(JSON.stringify(cfg).includes(secret), false, 'segredo nunca aparece em publicConfig');
  assert.equal(JSON.stringify(cfg).includes('123456'), false, 'appId não precisa ir ao frontend');

  const auth = pusher.authorizeChannel('111.222', `private-user.${A}.notifications`);
  const expectedSig = createHmac('sha256', secret).update(`111.222:private-user.${A}.notifications`).digest('hex');
  assert.equal(auth.auth, `pk_test_public_key:${expectedSig}`);
  assert.equal(JSON.stringify(auth).includes(secret), false);

  const env = createEventEnvelope({
    event: 'message.created',
    entityId: 'msg-1',
    seq: 7,
    payload: { text: 'olá', secret: 'nao-vazar', password: '123', nested: { token: 'xyz', ok: true } }
  });
  assert.equal(validateEventEnvelope(env).ok, true);
  assert.equal(env.version, '1.0');
  assert.equal(env.seq, 7);
  assert.equal('secret' in env.payload, false);
  assert.equal('password' in env.payload, false);
  assert.equal('token' in env.payload.nested, false);
  assert.equal(env.payload.nested.ok, true);
});

test('HTTP /api/broadcasting/auth, realtime_config, Bearer auth, CSRF e /docs/realtime/ protegida', async () => {
  const PUSHER_SECRET = 'pusher-secret-e2e-never-leak-2026';
  const srv = await startServer({
    env: {
      OPY_REALTIME_PROVIDER: 'pusher',
      PUSHER_APP_ID: '999001',
      PUSHER_APP_KEY: 'pk_live_demo_key',
      PUSHER_APP_SECRET: PUSHER_SECRET,
      PUSHER_APP_CLUSTER: 'sa1',
      OPY_ADMIN_USERNAMES: 'adminuser'
    }
  });
  try {
    // Cadastro de dois usuários (um admin, um comum)
    const regAdmin = await srv.api({ action: 'register', name: 'Admin Opy', username: 'adminuser', googleKey: 'admin@example.com', password: 'Password123!', acceptTerms: true });
    assert.equal(regAdmin.status, 200);
    const adminCookie = regAdmin.cookie;
    const adminId = regAdmin.data.me.id;
    const adminToken = adminCookie.replace(/^opy_visitor=/, '');

    const regUser = await srv.api({ action: 'register', name: 'Maria', username: 'mariauser', googleKey: 'maria@example.com', password: 'Password123!', acceptTerms: true });
    assert.equal(regUser.status, 200);
    const userCookie = regUser.cookie;
    const userId = regUser.data.me.id;

    // 1. realtime_config nunca expõe secret
    const cfgRes = await srv.get('/api/community?view=realtime_config', { cookie: userCookie });
    assert.equal(cfgRes.status, 200);
    assert.equal(cfgRes.data.enabled, true);
    assert.equal(cfgRes.data.key, 'pk_live_demo_key');
    assert.equal(cfgRes.data.cluster, 'sa1');
    assert.equal(JSON.stringify(cfgRes.data).includes(PUSHER_SECRET), false);

    // 2. Sem autenticação -> 401
    const unauth = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: srv.base },
      body: JSON.stringify({ socket_id: '12.34', channel_name: userNotificationsChannel(userId) })
    });
    assert.equal(unauth.status, 401);

    // 3. Cookie sem Origin válido (CSRF) -> 403
    const badOrigin = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: userCookie, origin: 'https://evil.example' },
      body: JSON.stringify({ socket_id: '12.34', channel_name: userNotificationsChannel(userId) })
    });
    assert.equal(badOrigin.status, 403);

    // 4. Form-urlencoded (formato padrão do pusher-js) com Cookie + Origin -> 200
    const formOk = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', cookie: userCookie, origin: srv.base },
      body: `socket_id=1234.5678&channel_name=${encodeURIComponent(userNotificationsChannel(userId))}`
    });
    assert.equal(formOk.status, 200);
    const formJson = await formOk.json();
    assert.ok(formJson.auth.startsWith('pk_live_demo_key:'));
    assert.equal(JSON.stringify(formJson).includes(PUSHER_SECRET), false);

    // 5. Bearer token (React Native) sem Origin -> 200 para canal próprio e 403 para canal de outro usuário
    const bearerOk = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ socket_id: '98.76', channel_name: aiChatChannel(aiConversationId(adminId, 'etnia')) })
    });
    assert.equal(bearerOk.status, 200);

    const bearerCross = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ socket_id: '98.76', channel_name: aiChatChannel(aiConversationId(userId, 'etnia')) })
    });
    assert.equal(bearerCross.status, 403);

    // 6. socket_id inválido -> 400
    const badSocket = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ socket_id: 'not-valid', channel_name: userNotificationsChannel(adminId) })
    });
    assert.equal(badSocket.status, 400);

    // 7. /docs/realtime/ protegida atrás de autenticação admin (nunca pública)
    const docsPublic = await srv.get('/docs/realtime/openapi.yaml');
    assert.equal(docsPublic.status, 401);
    const docsUser = await srv.get('/docs/realtime/openapi.yaml', { cookie: userCookie });
    assert.equal(docsUser.status, 403);
    const docsAdmin = await srv.get('/docs/realtime/openapi.yaml', { cookie: adminCookie });
    assert.equal(docsAdmin.status, 200);
    assert.match(String(docsAdmin.data), /openapi: 3\.1\.0/);

    // 8. Após logout, token/cookie deixa de autorizar -> 401
    const logoutRes = await srv.api({ action: 'logout' }, { cookie: userCookie });
    assert.equal(logoutRes.status, 200);
    const afterLogout = await fetch(srv.base + '/api/broadcasting/auth', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: userCookie, origin: srv.base },
      body: JSON.stringify({ socket_id: '12.34', channel_name: userNotificationsChannel(userId) })
    });
    assert.equal(afterLogout.status, 401);
  } finally {
    await srv.stop();
  }
});
