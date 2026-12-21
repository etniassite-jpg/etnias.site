// UTAC 038.2: em grupos, o conteúdo das mensagens em tempo real segue a mesma regra de leitura da API.
import test from 'node:test';
import assert from 'node:assert/strict';
import { initialState } from '../../preview/server/store.mjs';
import { chatAction, chatSnapshot, chatUnreadCount } from '../../preview/server/chat.mjs';
import { communityAction, syncCommunityChat } from '../../preview/server/communities.mjs';
import { emitRealtimeAfterAction } from '../../preview/server/realtime/emitter.mjs';
import { chatChannel, dmConversationId, groupConversationId, userChatChannel } from '../../preview/server/realtime/channels.mjs';
import { startServer, freePort } from './helpers-server.mjs';
import http from 'node:http';

const mk = n => ({ id: `${n}0000000-0000-4000-8000-000000000001`, username: `pessoa${n}`, name: `Pessoa ${n}`, createdAt: 1000 });
const key = a => `id:${a.id}`;
const [ana, bia, caio, davi] = [1, 2, 3, 4].map(mk);

function cenario(...contas) {
  const state = initialState();
  state.accounts = structuredClone(contas);
  state.dms = [];
  const [dono, ...resto] = contas;
  const gk = chatAction(state, dono, { action: 'chat_group_create', name: 'Roda', members: resto.map(key) }).rt.key;
  return { state, gk, g: state.chatGroups[0], conv: chatChannel(groupConversationId(gk)) };
}
async function emite(state, me, body) {
  const eventos = [];
  const rt = { publishDomainEvent: async (_f, channels, event, extra) => { eventos.push({ channels: [channels].flat(), event, ...structuredClone(extra) }); } };
  const chatRt = chatAction(state, me, body).rt;
  await emitRealtimeAfterAction({ rt, action: body.action, data: state, me, body, chatRt, helpers: { member: a => a, chatSnapshot, chatUnreadCount, feedContext: () => ({}), notificationItems: () => [] } });
  return { eventos, chatRt };
}
const recebe = (eventos, a) => JSON.stringify(eventos.filter(e => e.channels.includes(userChatChannel(a.id))));
const msgDe = (eventos, a, event) => eventos.filter(e => e.event === event && e.channels.includes(userChatChannel(a.id))).map(e => e.payload.message);
const manda = (state, me, toKey, text, extra = {}) => chatAction(state, me, { action: 'dm', toKey, text, ...extra }).rt.message.id;
const espera = () => new Promise(r => setTimeout(r, 3));
const ACOES = id => [
  ['responder', gk => ({ action: 'dm', toKey: gk, text: 'resposta nova', replyTo: id })],
  ['reagir', () => ({ action: 'chat_react', messageId: id, reaction: '👍' })],
  ['editar', () => ({ action: 'chat_edit', messageId: id, text: 'ANTIGO editado' })]
];
// O que vai no canal partilhado do grupo chega a qualquer subscrição aberta: nunca leva texto.
const semTextoNoCanal = (eventos, conv) => {
  const s = JSON.stringify(eventos.filter(e => e.channels.includes(conv)));
  assert.doesNotMatch(s, /ANTIGO|resposta nova|novidade/);
  assert.ok(!eventos.some(e => e.channels.includes(conv) && e.payload.message), 'canal do grupo sem mensagem');
};

const ENTRADAS = {
  'quem entrou depois': async ({ state, gk }) => {
    const id = manda(state, ana, gk, 'ANTIGO');
    chatAction(state, ana, { action: 'chat_group_invite', key: gk, memberKey: key(davi) });
    return id;
  },
  'quem saiu e voltou': async ({ state, gk }) => {
    manda(state, ana, gk, 'primeira');
    chatAction(state, ana, { action: 'chat_group_invite', key: gk, memberKey: key(davi) });
    chatAction(state, davi, { action: 'chat_group_leave', key: gk });
    await espera();
    const id = manda(state, ana, gk, 'ANTIGO');
    await espera();
    chatAction(state, ana, { action: 'chat_group_invite', key: gk, memberKey: key(davi) });
    return id;
  },
  'fronteira apagada': async ({ state, gk }) => {
    const id = manda(state, ana, gk, 'ANTIGO');
    manda(state, caio, gk, 'fronteira');
    await espera();
    chatAction(state, ana, { action: 'chat_group_invite', key: gk, memberKey: key(davi) });
    state.dms = state.dms.filter(m => m.fromKey !== key(caio));
    return id;
  }
};
for (const [caso, prepara] of Object.entries(ENTRADAS)) {
  for (const i of [0, 1, 2]) {
    test(`grupo: ${caso} · ${ACOES('')[i][0]}`, async () => {
      const c = cenario(ana, bia, caio);
      c.state.accounts.push(structuredClone(davi));
      const id = await prepara(c);
      const { eventos } = await emite(c.state, ana, ACOES(id)[i][1](c.gk));
      semTextoNoCanal(eventos, c.conv);
      assert.doesNotMatch(recebe(eventos, davi), /ANTIGO/, 'não recebe o que a API não lhe mostra');
      assert.doesNotMatch(JSON.stringify(chatSnapshot(c.state, davi, new URLSearchParams({ key: c.gk }))), /ANTIGO/);
      assert.match(recebe(eventos, bia), /ANTIGO/, 'quem já lá estava continua a receber');
      if (i === 0) assert.equal(msgDe(eventos, davi, 'message.created')[0].reply.text, 'Mensagem apagada');
      else assert.equal(msgDe(eventos, davi, 'message.updated').length, 0);
    });
  }
}

test('grupo: cada pessoa recebe a mensagem uma vez, igual à da API', async () => {
  const { state, gk } = cenario(ana, bia, caio);
  const antes = manda(state, bia, gk, 'pergunta');
  chatAction(state, caio, { action: 'chat_react', messageId: antes, reaction: '😂' });
  const daApi = (a, id) => chatSnapshot(state, a, new URLSearchParams({ key: gk })).messages.find(m => m.id === id);
  const { eventos, chatRt } = await emite(state, ana, { action: 'dm', toKey: gk, text: 'novidade', replyTo: antes });
  for (const a of [ana, bia, caio]) {
    const msgs = msgDe(eventos, a, 'message.created');
    assert.equal(msgs.length, 1, a.name);
    assert.deepEqual(msgs[0], daApi(a, chatRt.message.id), a.name);
  }
  assert.ok(eventos.filter(e => e.event === 'message.created').every(e => e.seq === state.dms.length && e.payload.group && e.payload.key === gk && e.entityId === chatRt.message.id));
  // Reagir: quem escreveu recebe a sua própria reação, não a de quem agiu; as contagens chegam a todos.
  const r = await emite(state, ana, { action: 'chat_react', messageId: antes, reaction: '👍' });
  assert.equal(msgDe(r.eventos, bia, 'message.updated')[0].reaction, '');
  assert.equal(msgDe(r.eventos, bia, 'message.updated')[0].own, true);
  for (const a of [ana, bia, caio]) assert.deepEqual(msgDe(r.eventos, a, 'message.updated').map(m => m.reactions), [{ '👍': 1, '😂': 1 }], a.name);
  assert.equal(msgDe(r.eventos, ana, 'message.updated')[0].reaction, '', 'a reação de uma pessoa não vai para outras');
});

test('grupo: só recebe conteúdo quem é membro com conta ativa e não ocultou a mensagem', async () => {
  const { state, gk, conv } = cenario(ana, bia, caio, davi);
  const id = manda(state, ana, gk, 'ANTIGO');
  chatAction(state, bia, { action: 'chat_delete', messageId: id, scope: 'me' });
  state.accounts.find(a => a.id === caio.id).suspension = { reason: 'teste' };
  const ed = await emite(state, ana, { action: 'chat_edit', messageId: id, text: 'ANTIGO 2' });
  semTextoNoCanal(ed.eventos, conv);
  assert.doesNotMatch(recebe(ed.eventos, bia), /ANTIGO/);
  assert.doesNotMatch(recebe(ed.eventos, caio), /ANTIGO/);
  assert.match(recebe(ed.eventos, davi), /ANTIGO 2/);
  chatAction(state, davi, { action: 'chat_group_leave', key: gk });
  const novo = await emite(state, ana, { action: 'dm', toKey: gk, text: 'novidade' });
  semTextoNoCanal(novo.eventos, conv);
  assert.doesNotMatch(recebe(novo.eventos, davi), /novidade/);
  assert.doesNotMatch(recebe(novo.eventos, caio), /novidade/, 'conta suspensa');
  assert.match(recebe(novo.eventos, bia), /novidade/);
});

test('grupo: conta desativada não recebe conteúdo', async () => {
  const { state, gk } = cenario(ana, bia, caio);
  const id = manda(state, ana, gk, 'ANTIGO');
  state.accounts.find(a => a.id === caio.id).deactivatedAt = Date.now();
  for (const [, corpo] of ACOES(id)) {
    const { eventos } = await emite(state, ana, corpo(gk));
    assert.equal(recebe(eventos, caio), '[]');
    assert.match(recebe(eventos, bia), /ANTIGO/);
  }
});

test('grupo: mensagem de conta em exclusão só segue para a equipe', async () => {
  const { state, gk } = cenario(ana, bia, caio, davi);
  const id = manda(state, ana, gk, 'ANTIGO');
  state.accounts.find(a => a.id === ana.id).deletionRequestedAt = Date.now();
  state.accounts.find(a => a.id === davi.id).role = 'moderator';
  const r = await emite(state, bia, { action: 'chat_react', messageId: id, reaction: '👍' });
  assert.doesNotMatch(recebe(r.eventos, caio), /ANTIGO/);
  assert.match(recebe(r.eventos, davi), /ANTIGO/);
  const q = await emite(state, bia, { action: 'dm', toKey: gk, text: 'resposta nova', replyTo: id });
  assert.equal(msgDe(q.eventos, caio, 'message.created')[0].reply.text, 'Mensagem apagada');
  assert.equal(msgDe(q.eventos, davi, 'message.created')[0].reply.text, 'ANTIGO');
});

test('grupo silenciado: chega só o resumo da conversa, sem toque', async () => {
  const { state, gk } = cenario(ana, bia, caio);
  chatAction(state, bia, { action: 'chat_preferences', key: gk, muted: true });
  const { eventos } = await emite(state, ana, { action: 'dm', toKey: gk, text: 'novidade' });
  assert.equal(msgDe(eventos, bia, 'message.created').length, 0);
  assert.equal(msgDe(eventos, caio, 'message.created').length, 1);
  const resumo = eventos.find(e => e.event === 'conversation.updated' && e.channels.includes(userChatChannel(bia.id)));
  assert.equal(resumo.payload.last_text, 'novidade');
  assert.equal(resumo.payload.last_message_id, state.dms.at(-1).id);
});

test('comunidade: quem é retirado deixa de receber as mensagens do grupo', async () => {
  const state = initialState(), env = {};
  state.accounts = structuredClone([ana, bia, caio]);
  state.dms = [];
  const cid = communityAction(state, ana, { action: 'community_create', name: 'Roda Cultural', category: 'Cultura & Audiovisual', description: 'Espaço de troca e diálogo sobre cultura viva.' }, null, env).createdId;
  for (const a of [bia, caio]) communityAction(state, a, { action: 'community_join', communityId: cid }, null, env);
  const gk = communityAction(state, bia, { action: 'community_chat', communityId: cid }, null, env).chatKey;
  communityAction(state, bia, { action: 'community_leave', communityId: cid }, null, env);
  syncCommunityChat(state, state.communities.find(c => c.id === cid)); // o community.mjs fá-lo no mesmo pedido
  const { eventos } = await emite(state, ana, { action: 'dm', toKey: gk, text: 'novidade' });
  semTextoNoCanal(eventos, chatChannel(groupConversationId(gk)));
  assert.doesNotMatch(recebe(eventos, bia), /novidade/);
  assert.match(recebe(eventos, caio), /novidade/);
});

test('conversa entre duas pessoas: continua no canal da conversa', async () => {
  const state = initialState();
  state.accounts = structuredClone([ana, bia]);
  state.dms = [];
  state.friends = { [key(ana)]: [key(bia)], [key(bia)]: [key(ana)] };
  const canal = chatChannel(dmConversationId(ana.id, bia.id));
  const { eventos, chatRt } = await emite(state, ana, { action: 'dm', toKey: key(bia), text: 'oi' });
  assert.deepEqual(eventos.filter(e => e.event === 'message.created').map(e => e.channels), [[canal]]);
  const ed = await emite(state, ana, { action: 'chat_edit', messageId: chatRt.message.id, text: 'olá' });
  assert.deepEqual(ed.eventos.map(e => [e.event, e.channels, e.payload.message.text]), [['message.updated', [canal], 'olá']]);
});

test('grupo grande: o custo não cresce com pessoas × mensagens', async () => {
  const contas = Array.from({ length: 600 }, (_, i) => ({ id: `${String(i + 10000000)}-0000-4000-8000-000000000001`, username: `u${i}`, name: `U${i}`, createdAt: 1 }));
  const { state, gk, g, conv } = cenario(...contas.slice(0, 2));
  state.accounts = contas;
  for (let i = 0; i < 20000; i++) state.dms.push({ id: `m${i}`, fromKey: key(contas[0]), fromName: 'U0', toKey: gk, text: 'ANTIGO', createdAt: Date.now() });
  g.members = contas.map(key);
  g.joinedAfter = Object.fromEntries(g.members.slice(300).map(k => [k, 'm19990']));
  const rt = [];
  const dms = state.dms;
  let voltas = 0;
  state.dms = new Proxy(dms, { get(t, p) { if (typeof p === 'string' && /^\d+$/.test(p)) voltas++; const v = t[p]; return v; } });
  await emitRealtimeAfterAction({
    rt: { publishDomainEvent: async (_f, channels, event, extra) => { rt.push({ channels: [channels].flat(), event, ...extra }); } },
    action: 'chat_edit', data: state, me: contas[0], body: {}, helpers: {},
    chatRt: { kind: 'chat_edit', key: gk, group: true, members: g.members, message: { id: 'm19000' } }
  });
  assert.equal(new Set(rt.flatMap(e => e.channels)).size, 300, 'só quem já lá estava');
  semTextoNoCanal(rt, conv);
  assert.ok(voltas < 10 * dms.length, `${voltas} leituras para ${dms.length} mensagens`);
});

test('E2E: do pedido HTTP ao provedor, o texto antigo não segue para quem entrou depois', async () => {
  const recebidos = [], port = await freePort();
  const provedor = http.createServer(async (req, res) => {
    let s = ''; for await (const c of req) s += c;
    try { const p = JSON.parse(s); recebidos.push({ name: p.name, channels: p.channels, data: p.data }); } catch {}
    res.end('{}');
  });
  await new Promise(r => provedor.listen(port, '127.0.0.1', r));
  const srv = await startServer({ env: { OPY_REALTIME_PROVIDER: 'pusher', PUSHER_APP_ID: '1', PUSHER_APP_KEY: 'k', PUSHER_APP_SECRET: 's', PUSHER_APP_CLUSTER: 'sa1', PUSHER_HOST: '127.0.0.1', PUSHER_PORT: String(port), PUSHER_USE_TLS: 'false', OPY_REDIS_URL: '', OPY_RT_AWAIT_FLUSH: '1' } });
  const ate = async f => { for (let i = 0; i < 100; i++) { if (f()) return true; await new Promise(r => setTimeout(r, 50)); } return false; };
  try {
    const reg = async n => { const r = await srv.api({ action: 'register', name: `Pessoa ${n}`, username: `grp_${n}`, googleKey: `${n}@example.com`, password: 'Password123!', acceptTerms: true }); assert.equal(r.status, 200); return { id: r.data.me.id, cookie: r.cookie }; };
    const a = await reg('a'), b = await reg('b'), c = await reg('c');
    const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200)); return r.data; };
    ok(await srv.api({ action: 'chat_group_create', name: 'Roda', members: [`id:${b.id}`] }, { cookie: a.cookie }));
    const estado = JSON.parse(await srv.file()), gk = `group:${estado.chatGroups[0].id}`;
    const { message } = ok(await srv.api({ action: 'dm', toKey: gk, text: 'ANTIGO', chatDelta: true }, { cookie: a.cookie }));
    ok(await srv.api({ action: 'chat_group_invite', key: gk, memberKey: `id:${c.id}` }, { cookie: a.cookie }));
    assert.ok(await ate(() => recebidos.some(e => e.name === 'message.created')));
    recebidos.length = 0;
    ok(await srv.api({ action: 'dm', toKey: gk, text: 'resposta nova', replyTo: message.id, chatDelta: true }, { cookie: b.cookie }));
    ok(await srv.api({ action: 'chat_react', messageId: message.id, reaction: '👍', chatDelta: true }, { cookie: b.cookie }));
    ok(await srv.api({ action: 'chat_edit', messageId: message.id, text: 'ANTIGO 2', chatDelta: true }, { cookie: a.cookie }));
    const de = canal => recebidos.filter(e => e.channels.includes(canal)).map(e => e.data).join('\n');
    assert.ok(await ate(() => /ANTIGO 2/.test(de(userChatChannel(b.id)))));
    assert.doesNotMatch(de(userChatChannel(c.id)), /ANTIGO/);
    assert.match(de(userChatChannel(c.id)), /resposta nova/);
    assert.match(de(userChatChannel(b.id)), /ANTIGO 2/);
    assert.doesNotMatch(de(`private-chat.group_${gk.slice(6)}`), /ANTIGO|resposta nova/);
  } finally { await srv.stop(); provedor.closeAllConnections(); await new Promise(r => provedor.close(r)); }
});
