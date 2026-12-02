import { isSuspended } from '../admin.mjs';
import { isInactive, isBlockedPair } from '../account.mjs';

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const SOCKET_ID_RE = /^\d+\.\d+$/;
// Pusher Channels permite apenas [A-Za-z0-9_\-=@,.;] (máximo 200 caracteres).
const SAFE_CHANNEL_RE = /^private-[A-Za-z0-9_\-=@,.;]{3,190}$/;

const USER_NOTIFS_RE = /^private-user\.([a-f0-9-]{36})\.notifications$/;
const USER_CHAT_RE = /^private-user\.([a-f0-9-]{36})\.chat$/;
const USER_CALLS_RE = /^private-user\.([a-f0-9-]{36})\.calls$/;
const CHAT_CONV_RE = /^private-chat\.((?:dm_[a-f0-9-]{36}_[a-f0-9-]{36})|(?:group_[a-f0-9-]{36}))$/;
const AI_CHAT_RE = /^private-ai-chat\.([a-zA-Z0-9_-]{8,96})$/;
const CALL_SESSION_RE = /^private-call\.([a-f0-9-]{36})$/;

export function isValidSocketId(socketId) {
  return typeof socketId === 'string' && SOCKET_ID_RE.test(socketId);
}

export function dmConversationId(userIdA, userIdB) {
  const a = String(userIdA || '').replace(/^id:/, '');
  const b = String(userIdB || '').replace(/^id:/, '');
  if (!UUID_RE.test(a) || !UUID_RE.test(b) || a === b) return '';
  const [first, second] = [a, b].sort();
  return `dm_${first}_${second}`;
}

export function groupConversationId(groupId) {
  const g = String(groupId || '').replace(/^group:/, '');
  if (!UUID_RE.test(g)) return '';
  return `group_${g}`;
}

export function conversationIdFromKey(myUserId, key) {
  if (typeof key !== 'string') return '';
  if (key.startsWith('group:')) return groupConversationId(key);
  if (key.startsWith('id:')) return dmConversationId(myUserId, key);
  return '';
}

export function aiConversationId(userId, assistant = 'etnia') {
  const id = String(userId || '').replace(/^id:/, '');
  const prefix = assistant === 'iara' ? 'iara' : 'etnia';
  if (!UUID_RE.test(id)) return '';
  return `${prefix}_${id}`;
}

export const userNotificationsChannel = userId => `private-user.${userId}.notifications`;
export const userChatChannel = userId => `private-user.${userId}.chat`;
export const userCallsChannel = userId => `private-user.${userId}.calls`;
export const chatChannel = conversationId => `private-chat.${conversationId}`;
export const aiChatChannel = conversationId => `private-ai-chat.${conversationId}`;
export const callChannel = callId => `private-call.${callId}`;

export function parseChannel(channelName) {
  if (typeof channelName !== 'string' || !SAFE_CHANNEL_RE.test(channelName)) return null;
  let m;
  if ((m = USER_NOTIFS_RE.exec(channelName))) return { type: 'user_notifications', userId: m[1], channel: channelName };
  if ((m = USER_CHAT_RE.exec(channelName))) return { type: 'user_chat', userId: m[1], channel: channelName };
  if ((m = USER_CALLS_RE.exec(channelName))) return { type: 'user_calls', userId: m[1], channel: channelName };
  if ((m = CHAT_CONV_RE.exec(channelName))) {
    const conversationId = m[1];
    if (conversationId.startsWith('dm_')) {
      const [, a, b] = conversationId.split('_');
      if (!UUID_RE.test(a) || !UUID_RE.test(b) || a === b || a > b) return null;
      return { type: 'chat', kind: 'dm', conversationId, participants: [a, b], channel: channelName };
    }
    const groupId = conversationId.slice('group_'.length);
    if (!UUID_RE.test(groupId)) return null;
    return { type: 'chat', kind: 'group', conversationId, groupId, channel: channelName };
  }
  if ((m = AI_CHAT_RE.exec(channelName))) {
    return { type: 'ai_chat', conversationId: m[1], channel: channelName };
  }
  if ((m = CALL_SESSION_RE.exec(channelName))) {
    return { type: 'call', callId: m[1], channel: channelName };
  }
  return null;
}

function chatBlocked(state, keyA, keyB) {
  return !!(state?.chatBlocks?.[keyA]?.includes(keyB) || state?.chatBlocks?.[keyB]?.includes(keyA) || isBlockedPair(state, keyA, keyB));
}

export function authorizeChannelAccess(state, account, channelName) {
  if (!account || !account.id) return { ok: false, status: 401, reason: 'unauthenticated' };
  if (isSuspended(account) || isInactive(state, account.id)) return { ok: false, status: 403, reason: 'account_inactive' };

  const parsed = parseChannel(channelName);
  if (!parsed) return { ok: false, status: 400, reason: 'invalid_channel' };

  const myKey = `id:${account.id}`;

  if (parsed.type === 'user_notifications' || parsed.type === 'user_chat' || parsed.type === 'user_calls') {
    if (parsed.userId !== account.id) return { ok: false, status: 403, reason: 'user_mismatch', channelType: parsed.type };
    return { ok: true, parsed };
  }

  if (parsed.type === 'chat') {
    if (parsed.kind === 'dm') {
      if (!parsed.participants.includes(account.id)) return { ok: false, status: 403, reason: 'not_participant', channelType: 'chat_dm' };
      const otherId = parsed.participants[0] === account.id ? parsed.participants[1] : parsed.participants[0];
      const other = (state?.accounts || []).find(a => a.id === otherId);
      if (!other || isSuspended(other) || isInactive(state, otherId)) return { ok: false, status: 403, reason: 'peer_unavailable', channelType: 'chat_dm' };
      if (chatBlocked(state, myKey, `id:${otherId}`)) return { ok: false, status: 403, reason: 'blocked', channelType: 'chat_dm' };
      return { ok: true, parsed };
    }
    const group = (state?.chatGroups || []).find(g => g.id === parsed.groupId);
    if (!group || !Array.isArray(group.members) || !group.members.includes(myKey)) {
      return { ok: false, status: 403, reason: 'not_group_member', channelType: 'chat_group' };
    }
    return { ok: true, parsed };
  }

  if (parsed.type === 'ai_chat') {
    const cid = parsed.conversationId;
    const defaultEtnia = aiConversationId(account.id, 'etnia');
    const defaultIara = aiConversationId(account.id, 'iara');
    const ownedStored = state?.aiConversations?.[cid]?.userId === account.id;
    const owns = cid === defaultEtnia || cid === defaultIara || cid === account.id || ownedStored;
    if (!owns) return { ok: false, status: 403, reason: 'ai_owner_mismatch', channelType: 'ai_chat' };
    return { ok: true, parsed };
  }

  if (parsed.type === 'call') {
    const now = Date.now();
    const call1to1 = (state?.calls || []).find(c => c.id === parsed.callId);
    if (call1to1) {
      const isParticipant = call1to1.fromKey === myKey || call1to1.toKey === myKey;
      const isLive = call1to1.status === 'ringing' || call1to1.status === 'active';
      if (!isParticipant || !isLive) return { ok: false, status: 403, reason: 'call_unauthorized', channelType: 'call' };
      const otherKey = call1to1.fromKey === myKey ? call1to1.toKey : call1to1.fromKey;
      if (chatBlocked(state, myKey, otherKey)) return { ok: false, status: 403, reason: 'blocked', channelType: 'call' };
      return { ok: true, parsed };
    }
    const gcall = (state?.groupCalls || []).find(c => c.id === parsed.callId && !c.endedAt);
    if (gcall) {
      const g = (state?.chatGroups || []).find(x => `group:${x.id}` === gcall.groupKey);
      if (!g || !g.members?.includes(myKey)) return { ok: false, status: 403, reason: 'group_call_unauthorized', channelType: 'call' };
      // Garante que a chamada em grupo ainda não expirou
      const activeMembers = Object.values(gcall.members || {}).filter(m => now - (m.seen || 0) < 30_000);
      if (!activeMembers.length && now - (gcall.createdAt || 0) > 30_000) return { ok: false, status: 403, reason: 'call_ended', channelType: 'call' };
      return { ok: true, parsed };
    }
    return { ok: false, status: 403, reason: 'call_not_found', channelType: 'call' };
  }

  return { ok: false, status: 403, reason: 'denied' };
}
