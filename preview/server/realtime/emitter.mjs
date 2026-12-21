import {
  userNotificationsChannel,
  userChatChannel,
  userCallsChannel,
  chatChannel,
  aiChatChannel,
  callChannel,
  conversationIdFromKey,
  aiConversationId
} from './channels.mjs';
import { groupMessageViews } from '../chat.mjs';

const uidOf = key => (typeof key === 'string' && key.startsWith('id:') ? key.slice(3) : '');

function unreadNotificationsCount(data, acc, { member, feedContext, notificationItems }) {
  if (!acc) return 0;
  const rm = member(acc);
  const ctx = feedContext(data, rm);
  return notificationItems(data, rm, ctx).filter(i => i.unread).length;
}

function unreadChatSummary(data, acc, { member, chatSnapshot, chatUnreadCount }) {
  if (!acc) return { total: 0, conversations: [] };
  const rm = member(acc);
  if (typeof chatUnreadCount === 'function') {
    return { total: chatUnreadCount(data, rm), conversations: [] };
  }
  const snap = chatSnapshot(data, rm);
  const convs = snap.conversations || [];
  const total = convs.reduce((s, c) => s + (c.unread || 0), 0) + (snap.invitations || []).length + (snap.requests || []).length;
  return { total, conversations: convs };
}

export async function emitRealtimeAfterAction({
  rt,
  action,
  data,
  me,
  body,
  chatRt,
  callRt,
  gcallRt,
  pushNotice,
  mentionNotice,
  etniaRt,
  helpers
}) {
  if (!rt) return;
  const tasks = [];

  // 1. Notificações (Maracá) — leitura / leitura total
  if (action === 'notifications_seen') {
    const ch = userNotificationsChannel(me.id);
    tasks.push(
      rt.publishDomainEvent('notifications', ch, 'notification.read_all', {
        entityId: me.id,
        payload: { user_id: me.id, seen_at: Date.now() }
      }),
      rt.publishDomainEvent('notifications', ch, 'notification.unread_count.updated', {
        entityId: me.id,
        payload: { user_id: me.id, unread_count: 0 }
      })
    );
  } else if (action === 'notifications_read_one' && body?.notificationId) {
    const acc = (data.accounts || []).find(a => a.id === me.id);
    const unread = unreadNotificationsCount(data, acc, helpers);
    const ch = userNotificationsChannel(me.id);
    tasks.push(
      rt.publishDomainEvent('notifications', ch, 'notification.read', {
        entityId: String(body.notificationId),
        payload: { user_id: me.id, notification_id: String(body.notificationId), read_at: Date.now() }
      }),
      rt.publishDomainEvent('notifications', ch, 'notification.unread_count.updated', {
        entityId: me.id,
        payload: { user_id: me.id, unread_count: unread }
      })
    );
  }

  // 2. Notificações criadas por interações de domínio (exceto DMs puras que vão nos canais de chat)
  const isChatDm = action === 'dm' || action === 'story_reply';
  const notices = [pushNotice, mentionNotice].filter(Boolean);
  if (!isChatDm && notices.length) {
    const accountsById = new Map((data.accounts || []).map(a => [a.id, a]));
    const notified = new Set();
    let processed = 0;
    for (const notice of notices) {
      for (const recipientId of notice.to || []) {
        if (!recipientId || recipientId === me.id && action !== 'password_change') continue;
        if (notified.has(`${recipientId}:${notice.payload?.tag || action}`)) continue;
        notified.add(`${recipientId}:${notice.payload?.tag || action}`);
        const acc = accountsById.get(recipientId);
        if (!acc) continue;
        const unread = unreadNotificationsCount(data, acc, helpers);
        const ch = userNotificationsChannel(recipientId);
        tasks.push(
          rt.publishDomainEvent('notifications', ch, 'notification.created', {
            entityId: notice.payload?.tag || `${action}:${Date.now()}`,
            payload: {
              user_id: recipientId,
              kind: action,
              title: notice.payload?.title || '',
              body: notice.payload?.body || '',
              href: notice.payload?.href || '/notificacoes/',
              tag: notice.payload?.tag || '',
              actor_id: me.id,
              actor_name: me.name
            }
          }),
          rt.publishDomainEvent('notifications', ch, 'notification.unread_count.updated', {
            entityId: recipientId,
            payload: { user_id: recipientId, unread_count: unread }
          })
        );
        if (++processed % 15 === 0) await new Promise(r => setImmediate(r));
      }
    }
  }

  // 3. Presença e disponibilidade
  if (action === 'availability_set') {
    const availability = body?.availability || 'online';
    const acc = (data.accounts || []).find(a => a.id === me.id);
    const status = acc?.availability || 'online';
    const myKey = `id:${me.id}`;
    const contactIds = new Set([me.id]);
    for (const k of data.friends?.[myKey] || []) { const u = uidOf(k); if (u) contactIds.add(u); }
    for (const m of (data.dms || []).slice(-200)) {
      if (m.fromKey === myKey && uidOf(m.toKey)) contactIds.add(uidOf(m.toKey));
      else if (m.toKey === myKey && uidOf(m.fromKey)) contactIds.add(uidOf(m.fromKey));
    }
    const channels = [...contactIds].slice(0, 80).map(userChatChannel);
    tasks.push(rt.publishEphemeral('chat', channels, 'user.presence.updated', {
      entityId: me.id,
      payload: { user_id: me.id, key: myKey, status, availability, updated_at: Date.now() }
    }));
  }

  // 4. Chat 1:1 e Grupos
  if (chatRt) {
    const convId = conversationIdFromKey(me.id, chatRt.key);
    const convCh = convId ? chatChannel(convId) : '';
    const memberIds = [...new Set((chatRt.members || []).map(uidOf).filter(Boolean))];
    // UTAC 038.2: num grupo, o conteúdo vai ao canal pessoal de quem o pode ler; o canal da conversa leva só metadados
    // (digitação, leitura, exclusão), porque a subscrição só é autorizada quando se abre.
    const isGroup = String(chatRt.key || '').startsWith('group:');
    const views = isGroup && ['dm', 'chat_edit', 'chat_react'].includes(chatRt.kind)
      ? groupMessageViews(data, chatRt.key, chatRt.message?.id).map(v => ({ message: v.message, ids: v.members.map(uidOf) }))
      : [];

    if (chatRt.kind === 'dm' && convCh) {
      const created = isGroup
        // Grupo silenciado: basta o conversation.updated, que atualiza a conversa sem tocar som.
        ? views.map(v => ({ message: v.message, channels: v.ids.filter(uid => !data.chatPreferences?.[`id:${uid}`]?.[chatRt.key]?.muted).map(userChatChannel) }))
        : [{ message: chatRt.message, channels: convCh }];
      for (const { message, channels } of created) {
        if (!channels.length) continue;
        tasks.push(rt.publishDomainEvent('chat', channels, 'message.created', {
          entityId: chatRt.message?.id || '',
          seq: chatRt.seq,
          payload: {
            conversation_id: convId,
            key: chatRt.key,
            group: !!chatRt.group,
            message
          }
        }));
      }
      for (const uid of isGroup ? views.flatMap(v => v.ids) : memberIds) {
        const acc = (data.accounts || []).find(a => a.id === uid);
        const summary = unreadChatSummary(data, acc, helpers);
        const userCh = userChatChannel(uid);
        tasks.push(
          rt.publishDomainEvent('chat', userCh, 'conversation.updated', {
            entityId: convId,
            seq: chatRt.seq,
            payload: {
              conversation_id: convId,
              key: chatRt.group ? chatRt.key : (uid === me.id ? chatRt.key : `id:${me.id}`),
              group: !!chatRt.group,
              last_message_id: chatRt.message?.id || '',
              last_text: chatRt.message?.text || (chatRt.message?.media ? 'Anexo' : ''),
              at: chatRt.message?.createdAt || Date.now()
            }
          }),
          rt.publishDomainEvent('chat', userCh, 'conversation.unread_count.updated', {
            entityId: uid,
            payload: { user_id: uid, unread_chat_count: summary.total }
          })
        );
      }
    } else if ((chatRt.kind === 'chat_edit' || chatRt.kind === 'chat_react') && isGroup) {
      for (const v of views) {
        tasks.push(rt.publishDomainEvent('chat', v.ids.map(userChatChannel), 'message.updated', {
          entityId: chatRt.message?.id || '',
          payload: { conversation_id: convId, key: chatRt.key, message: v.message }
        }));
      }
    } else if ((chatRt.kind === 'chat_edit' || chatRt.kind === 'chat_react') && convCh) {
      tasks.push(rt.publishDomainEvent('chat', convCh, 'message.updated', {
        entityId: chatRt.message?.id || '',
        payload: { conversation_id: convId, key: chatRt.key, message: chatRt.message }
      }));
    } else if (chatRt.kind === 'chat_delete' && convCh) {
      tasks.push(rt.publishDomainEvent('chat', convCh, 'message.deleted', {
        entityId: chatRt.messageId || '',
        payload: { conversation_id: convId, key: chatRt.key, message_id: chatRt.messageId }
      }));
    } else if (chatRt.kind === 'chat_read' && convCh) {
      const acc = (data.accounts || []).find(a => a.id === me.id);
      const summary = unreadChatSummary(data, acc, helpers);
      tasks.push(
        rt.publishDomainEvent('chat', convCh, 'message.read', {
          entityId: chatRt.messageId || '',
          payload: { conversation_id: convId, message_id: chatRt.messageId, reader_id: me.id, read_at: Date.now() }
        }),
        rt.publishDomainEvent('chat', userChatChannel(me.id), 'conversation.unread_count.updated', {
          entityId: me.id,
          payload: { user_id: me.id, unread_chat_count: summary.total }
        })
      );
    } else if (chatRt.kind === 'chat_group_create') {
      const channels = memberIds.map(userChatChannel);
      tasks.push(rt.publishDomainEvent('chat', channels, 'conversation.created', {
        entityId: convId,
        payload: { conversation_id: convId, key: chatRt.key, group: true, name: chatRt.groupName }
      }));
    } else if (['chat_group_update', 'chat_group_accept', 'chat_group_invite', 'chat_group_admin', 'chat_request_accept', 'chat_request_decline'].includes(chatRt.kind)) {
      const channels = memberIds.map(userChatChannel);
      tasks.push(rt.publishDomainEvent('chat', channels, 'conversation.updated', {
        entityId: convId,
        payload: { conversation_id: convId, key: chatRt.key, reason: chatRt.kind }
      }));
    } else if (chatRt.kind === 'chat_block' && chatRt.blocked && convCh) {
      // Revogação imediata de acesso ao canal da conversa bloqueada.
      const channels = memberIds.map(userChatChannel);
      tasks.push(rt.publishDomainEvent('chat', channels, 'channel.access.revoked', {
        entityId: convId,
        payload: { channel: convCh, conversation_id: convId, reason: 'blocked' }
      }));
    } else if ((chatRt.kind === 'chat_group_remove' || chatRt.kind === 'chat_group_leave') && convCh) {
      const removedUid = uidOf(chatRt.removedKey);
      if (removedUid) {
        tasks.push(rt.publishDomainEvent('chat', userChatChannel(removedUid), 'channel.access.revoked', {
          entityId: convId,
          payload: { channel: convCh, conversation_id: convId, reason: chatRt.kind }
        }));
      }
      const remainingChannels = memberIds.filter(u => u !== removedUid).map(userChatChannel);
      if (remainingChannels.length) {
        tasks.push(rt.publishDomainEvent('chat', remainingChannels, 'conversation.updated', {
          entityId: convId,
          payload: { conversation_id: convId, key: chatRt.key, reason: chatRt.kind }
        }));
      }
    }
  }

  // 5. Assistente IA síncrona (compatibilidade com action: 'etnia')
  if (etniaRt) {
    const convId = aiConversationId(me.id, 'etnia');
    const ch = aiChatChannel(convId);
    tasks.push(
      rt.publishDomainEvent('ai', ch, 'ai.message.created', {
        entityId: etniaRt.userMsgId,
        seq: 1,
        payload: { conversation_id: convId, message: etniaRt.userMessage }
      }),
      rt.publishDomainEvent('ai', ch, 'ai.response.completed', {
        entityId: etniaRt.replyId,
        seq: 2,
        payload: { conversation_id: convId, response_id: etniaRt.replyId, reply_to_message_id: etniaRt.userMsgId, message: etniaRt.replyMessage }
      })
    );
  }

  // 6. Chamadas 1:1 WebRTC (fila prioritária stream:rt:calls)
  if (callRt?.call) {
    const c = callRt.call;
    const callerUid = uidOf(c.fromKey);
    const calleeUid = uidOf(c.toKey);
    const cCh = callChannel(c.id);
    if (callRt.action === 'call_start') {
      tasks.push(
        rt.publishDomainEvent('calls', userCallsChannel(calleeUid), 'call.incoming', {
          entityId: c.id,
          payload: { call_id: c.id, kind: c.kind, from_key: c.fromKey, from_name: c.fromName, created_at: c.createdAt }
        }),
        rt.publishDomainEvent('calls', cCh, 'call.ringing', {
          entityId: c.id,
          payload: { call_id: c.id, kind: c.kind, status: 'ringing', from_key: c.fromKey, to_key: c.toKey }
        }),
        rt.publishDomainEvent('calls', cCh, 'call.signal.offer', {
          entityId: c.id,
          payload: { call_id: c.id, from_key: c.fromKey, to_key: c.toKey, offer: callRt.offer }
        })
      );
    } else if (callRt.action === 'call_accept') {
      tasks.push(
        rt.publishDomainEvent('calls', cCh, 'call.accepted', {
          entityId: c.id,
          payload: { call_id: c.id, status: 'active', answered_at: c.answeredAt }
        }),
        rt.publishDomainEvent('calls', cCh, 'call.signal.answer', {
          entityId: c.id,
          payload: { call_id: c.id, from_key: c.toKey, to_key: c.fromKey, answer: callRt.answer }
        })
      );
    } else if (callRt.action === 'call_decline') {
      tasks.push(
        rt.publishDomainEvent('calls', [cCh, userCallsChannel(callerUid), userCallsChannel(calleeUid)], 'call.rejected', {
          entityId: c.id,
          payload: { call_id: c.id, status: 'declined', actor_key: callRt.actorKey }
        })
      );
    } else if (callRt.action === 'call_end') {
      const eventName = callRt.cancelled ? 'call.cancelled'
        : callRt.status === 'missed' ? 'call.missed'
        : callRt.status === 'failed' ? 'call.failed'
        : callRt.status === 'declined' ? 'call.rejected'
        : 'call.ended';
      tasks.push(
        rt.publishDomainEvent('calls', [cCh, userCallsChannel(callerUid), userCallsChannel(calleeUid)], eventName, {
          entityId: c.id,
          payload: { call_id: c.id, status: callRt.status, actor_key: callRt.actorKey, ended_at: c.endedAt }
        })
      );
    }
  }

  // 7. Chamadas em Grupo WebRTC
  if (gcallRt) {
    const cCh = callChannel(gcallRt.callId);
    if (gcallRt.action === 'gcall_start') {
      const userChs = (gcallRt.notify || []).map(userCallsChannel);
      if (userChs.length) {
        tasks.push(rt.publishDomainEvent('calls', userChs, 'call.incoming', {
          entityId: gcallRt.callId,
          payload: { call_id: gcallRt.callId, group: true, group_key: gcallRt.groupKey, group_name: gcallRt.groupName, kind: gcallRt.kind, from_key: gcallRt.actorKey }
        }));
      }
      tasks.push(rt.publishDomainEvent('calls', cCh, 'call.ringing', {
        entityId: gcallRt.callId,
        payload: { call_id: gcallRt.callId, group: true, group_key: gcallRt.groupKey, kind: gcallRt.kind }
      }));
    } else if (gcallRt.action === 'gcall_join') {
      tasks.push(rt.publishDomainEvent('calls', cCh, 'call.accepted', {
        entityId: gcallRt.callId,
        payload: { call_id: gcallRt.callId, group: true, actor_key: gcallRt.actorKey, members: gcallRt.members }
      }));
    } else if (gcallRt.action === 'gcall_leave') {
      tasks.push(rt.publishDomainEvent('calls', cCh, 'call.ended', {
        entityId: gcallRt.callId,
        payload: { call_id: gcallRt.callId, group: true, actor_key: gcallRt.actorKey, ended: gcallRt.ended }
      }));
    } else if (gcallRt.action === 'gcall_signal' && gcallRt.signal) {
      const evName = gcallRt.signal.type === 'offer' ? 'call.signal.offer' : 'call.signal.answer';
      tasks.push(rt.publishEphemeral('calls', cCh, evName, {
        entityId: gcallRt.callId,
        seq: gcallRt.signal.seq,
        payload: {
          call_id: gcallRt.callId,
          group: true,
          from_key: gcallRt.signal.from,
          to_key: gcallRt.signal.to,
          [gcallRt.signal.type]: { type: gcallRt.signal.type, sdp: gcallRt.signal.sdp }
        }
      }));
    }
  }

  if (tasks.length) await Promise.allSettled(tasks);
}
