import test from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { chatSnapshot, chatUnreadCount, chatAction } from '../../preview/server/chat.mjs';

function makeLargeState(accountCount = 8800, dmCount = 1000) {
  const accounts = [];
  for (let i = 1; i <= accountCount; i++) {
    accounts.push({
      id: `u${i}`,
      name: `Pessoa ${i}`,
      username: `user_${i}`,
      avatar: '',
      verified: i % 50 === 0,
      profile: { bio: '', people: '', privacy: { messageFrom: 'everyone' } }
    });
  }
  const me = { id: 'u1', name: 'Pessoa 1', username: 'user_1', avatar: '' };
  const friends = { 'id:u1': ['id:u2', 'id:u3', 'id:u4', 'id:u5'] };
  const follows = { 'id:u1': ['id:u6', 'id:u7', 'id:u8'] };
  const dms = [];
  const now = Date.now() - dmCount * 1000;
  for (let i = 0; i < dmCount; i++) {
    const peer = i < 20 ? `id:u${(i % 5) + 2}` : `id:u${(i % 200) + 10}`;
    const fromMe = i % 2 === 0;
    dms.push({
      id: `m-${i}`,
      clientId: randomUUID(),
      fromKey: fromMe ? 'id:u1' : peer,
      fromName: fromMe ? 'Pessoa 1' : `Pessoa ${peer.slice(3)}`,
      toKey: fromMe ? peer : 'id:u1',
      toName: fromMe ? `Pessoa ${peer.slice(3)}` : 'Pessoa 1',
      text: `Mensagem de teste ${i}`,
      createdAt: now + i * 1000
    });
  }
  return {
    state: {
      accounts,
      friends,
      follows,
      dms,
      chatGroups: [],
      chatPreferences: {},
      chatBlocks: {},
      chatConsent: { 'id:u1': { 'id:u2': 'accepted', 'id:u3': 'accepted' } }
    },
    me
  };
}

test('chatUnreadCount e chatSnapshot rodam em O(A+D) com 8.800 contas e 1.000 DMs', () => {
  const { state, me } = makeLargeState(8800, 1000);

  const t0 = performance.now();
  const unreadFast = chatUnreadCount(state, me);
  const dtUnread = performance.now() - t0;

  const t1 = performance.now();
  const snap = chatSnapshot(state, me, new URLSearchParams({ key: 'id:u2' }));
  const dtSnap = performance.now() - t1;

  const unreadFromSnap = snap.conversations.reduce((s, c) => s + (c.unread || 0), 0)
    + snap.invitations.length
    + snap.requests.length;

  assert.equal(unreadFast, unreadFromSnap, 'chatUnreadCount deve bater exatamente com chatSnapshot');
  assert.ok(dtUnread < 25, `chatUnreadCount deveria levar < 25ms, levou ${dtUnread.toFixed(2)}ms`);
  assert.ok(dtSnap < 150, `chatSnapshot (8.800 contas + 1.000 DMs) deveria levar < 150ms, levou ${dtSnap.toFixed(2)}ms`);
  console.log(`[chat-perf] 8.800 contas + 1.000 DMs => chatUnreadCount=${dtUnread.toFixed(2)}ms, chatSnapshot=${dtSnap.toFixed(2)}ms, unread=${unreadFast}`);
});

test('chatAction dm, chat_read, chat_react, chat_edit, chat_delete e idempotência clientId', () => {
  const { state, me } = makeLargeState(20, 4);
  const peer = { id: 'u2', name: 'Pessoa 2', username: 'user_2', avatar: '' };
  const cid = randomUUID();

  // 1. Envio dm projeta clientId e read=false
  const res1 = chatAction(state, me, { action: 'dm', toKey: 'id:u2', text: 'Oi, teste instantâneo!', clientId: cid }, null);
  assert.ok(res1.rt?.message?.id);
  assert.equal(res1.rt.message.clientId, cid);
  assert.equal(res1.rt.message.own, true);
  assert.equal(res1.rt.message.read, false);
  const msgId = res1.rt.message.id;

  // 2. Retry idempotente devolve duplicate=true e a mesma mensagem projetada
  const resDup = chatAction(state, me, { action: 'dm', toKey: 'id:u2', text: 'Oi, teste instantâneo!', clientId: cid }, null);
  assert.equal(resDup.duplicate, true);
  assert.equal(resDup.message?.id, msgId);
  assert.equal(resDup.message?.clientId, cid);

  // 3. Destinatário lê a mensagem => remetente passa a ver read=true (✓✓)
  assert.ok(chatUnreadCount(state, peer) >= 1);
  chatAction(state, peer, { action: 'chat_read', key: 'id:u1', messageId: msgId }, null);
  const snapAfterRead = chatSnapshot(state, me, new URLSearchParams({ key: 'id:u2' }));
  const found = snapAfterRead.messages.find(m => m.id === msgId);
  assert.equal(found?.read, true, 'Mensagem lida pelo destinatário deve vir com read=true');

  // 4. Reação + edição + exclusão para todos
  const resReact = chatAction(state, me, { action: 'chat_react', messageId: msgId, reaction: '❤️' }, null);
  assert.equal(resReact.rt?.message?.reactions?.['❤️'], 1);

  const resEdit = chatAction(state, me, { action: 'chat_edit', messageId: msgId, text: 'Oi, editado rápido!' }, null);
  assert.equal(resEdit.rt?.message?.text, 'Oi, editado rápido!');
  assert.ok(resEdit.rt?.message?.editedAt > 0);

  const resDel = chatAction(state, me, { action: 'chat_delete', messageId: msgId, scope: 'all' }, null);
  assert.equal(resDel.rt?.kind, 'chat_delete');
  assert.equal(resDel.rt?.messageId, msgId);
});
