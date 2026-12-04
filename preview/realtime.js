(() => {
'use strict';

// Gerenciador centralizado de WebSockets (Pusher Channels) para o Etnias 2.0.
// Mantém uma única conexão autenticada por aba, deduplica por event_id,
// reconcilia via REST ao reconectar e degrada graciosamente quando indisponível.

const UUID_RE = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_SEEN_EVENTS = 1000;
const DISCONNECT_GRACE_MS = 15_000;

let client = null;
let config = null;
let initPromise = null;
let state = 'idle'; // idle | connecting | connected | disconnected | disabled
let disconnectedSince = 0;
let everConnected = false;

const subscriptions = new Map(); // channelName -> { ch, refs }
const listeners = new Map(); // eventName -> Set<fn>
const seenEventIds = new Set();
const seenOrder = [];
const lastSeqByKey = new Map();

function dmConversationId(idA, idB) {
  const a = String(idA || '').replace(/^id:/, '');
  const b = String(idB || '').replace(/^id:/, '');
  if (!UUID_RE.test(a) || !UUID_RE.test(b) || a === b) return '';
  const [first, second] = [a, b].sort();
  return `dm_${first}_${second}`;
}

function groupConversationId(groupId) {
  const g = String(groupId || '').replace(/^group:/, '');
  return UUID_RE.test(g) ? `group_${g}` : '';
}

function conversationIdFromKey(myUserId, key) {
  if (typeof key !== 'string') return '';
  if (key.startsWith('group:')) return groupConversationId(key);
  if (key.startsWith('id:')) return dmConversationId(myUserId, key);
  return '';
}

function recordSeen(eventId) {
  if (!eventId) return true;
  if (seenEventIds.has(eventId)) return false;
  seenEventIds.add(eventId);
  seenOrder.push(eventId);
  if (seenOrder.length > MAX_SEEN_EVENTS) {
    const oldest = seenOrder.shift();
    if (oldest) seenEventIds.delete(oldest);
  }
  return true;
}

function emitLocal(eventName, envelope, meta = {}) {
  const set = listeners.get(eventName);
  if (set) {
    for (const fn of set) {
      try { fn(envelope, meta); } catch {}
    }
  }
  const wildcard = listeners.get('*');
  if (wildcard) {
    for (const fn of wildcard) {
      try { fn(eventName, envelope, meta); } catch {}
    }
  }
  try {
    window.dispatchEvent(new CustomEvent('opy:rt:' + eventName, { detail: { envelope, ...meta } }));
  } catch {}
}

function handleIncoming(channelName, eventName, raw) {
  let envelope = raw;
  if (typeof raw === 'string') {
    try { envelope = JSON.parse(raw); } catch { envelope = { event: eventName, payload: {} }; }
  }
  if (!envelope || typeof envelope !== 'object') return;
  if (envelope.event_id && !recordSeen(envelope.event_id)) return;

  // Ordenação básica por seq quando presente (protege contra pacotes fora de ordem na rede).
  if (Number.isInteger(envelope.seq) && envelope.entity_id) {
    const seqKey = `${channelName}:${envelope.entity_id}:${eventName}`;
    const prev = lastSeqByKey.get(seqKey) ?? -1;
    if (envelope.seq <= prev) return;
    lastSeqByKey.set(seqKey, envelope.seq);
    if (lastSeqByKey.size > 500) lastSeqByKey.delete(lastSeqByKey.keys().next().value);
  }

  // Revogação imediata enviada pelo servidor (bloqueio, remoção de grupo, suspensão).
  if (eventName === 'channel.access.revoked' && envelope.payload?.channel) {
    forceUnsubscribe(envelope.payload.channel);
  }

  emitLocal(eventName, envelope, { channel: channelName });
}

function subscribeChannel(channelName) {
  if (!client || !channelName || typeof channelName !== 'string') return false;
  const existing = subscriptions.get(channelName);
  if (existing) {
    existing.refs += 1;
    return true;
  }
  const ch = client.subscribe(channelName);
  ch.bind_global((eventName, data) => {
    if (!eventName || eventName.startsWith('pusher:')) return;
    handleIncoming(channelName, eventName, data);
  });
  ch.bind('pusher:subscription_error', () => {
    forceUnsubscribe(channelName);
  });
  subscriptions.set(channelName, { ch, refs: 1 });
  return true;
}

function unsubscribeChannel(channelName) {
  const existing = subscriptions.get(channelName);
  if (!existing) return;
  existing.refs -= 1;
  if (existing.refs <= 0) forceUnsubscribe(channelName);
}

function forceUnsubscribe(channelName) {
  const existing = subscriptions.get(channelName);
  if (!existing) return;
  subscriptions.delete(channelName);
  try { existing.ch.unbind_all(); } catch {}
  try { client?.unsubscribe(channelName); } catch {}
}

function disconnectAll() {
  for (const name of [...subscriptions.keys()]) forceUnsubscribe(name);
  if (client) {
    try { client.disconnect(); } catch {}
    client = null;
  }
  state = 'disconnected';
  disconnectedSince = Date.now();
  config = null;
  initPromise = null;
  seenEventIds.clear();
  seenOrder.length = 0;
  lastSeqByKey.clear();
}

function isConnected() {
  if (!client || state === 'disabled' || state === 'idle') return false;
  if (state === 'connected') return true;
  if (state === 'connecting' && disconnectedSince && (Date.now() - disconnectedSince < DISCONNECT_GRACE_MS)) return true;
  return false;
}

function on(eventName, handler) {
  if (!listeners.has(eventName)) listeners.set(eventName, new Set());
  listeners.get(eventName).add(handler);
  return () => { listeners.get(eventName)?.delete(handler); };
}

let pusherLoadPromise = null;
function ensurePusherLoaded() {
  if (typeof window.Pusher === 'function') return Promise.resolve(true);
  if (pusherLoadPromise) return pusherLoadPromise;
  pusherLoadPromise = new Promise(resolve => {
    const s = document.createElement('script');
    s.src = '/assets/vendor/pusher.min.js?v=8.4.0';
    s.async = true;
    s.onload = () => resolve(typeof window.Pusher === 'function');
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
  return pusherLoadPromise;
}

async function fetchRealtimeConfig() {
  const CACHE_KEY = 'opy_rt_cfg_v1';
  try {
    const cached = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cached && cached.exp > Date.now() && cached.cfg) return cached.cfg;
  } catch {}
  const res = await fetch('/api/community?view=realtime_config', { credentials: 'same-origin', cache: 'no-store' });
  if (!res.ok) return null;
  const cfg = await res.json().catch(() => null);
  if (cfg) {
    try { sessionStorage.setItem(CACHE_KEY, JSON.stringify({ exp: Date.now() + 60_000, cfg })); } catch {}
  }
  return cfg;
}

async function init() {
  if (document.body?.dataset?.previewRoute === 'entrar') { state = 'disabled'; return null; }
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const cfg = await fetchRealtimeConfig();
      if (!cfg?.enabled || !cfg.key) {
        state = 'disabled';
        return null;
      }
      const loaded = await ensurePusherLoaded();
      if (!loaded || typeof window.Pusher !== 'function') {
        state = 'disabled';
        return null;
      }
      config = cfg;
      state = 'connecting';
      disconnectedSince = Date.now();

      const opts = {
        cluster: cfg.cluster || 'sa1',
        forceTLS: cfg.forceTLS !== false,
        enabledTransports: ['ws', 'wss'],
        channelAuthorization: {
          endpoint: cfg.authEndpoint || '/api/broadcasting/auth',
          transport: 'ajax'
        }
      };
      if (cfg.wsHost) {
        opts.wsHost = cfg.wsHost;
        if (cfg.wsPort) opts.wsPort = cfg.wsPort;
        if (cfg.wssPort) opts.wssPort = cfg.wssPort;
      }

      client = new window.Pusher(cfg.key, opts);
      client.connection.bind('state_change', ({ previous, current }) => {
        if (current === 'connected') {
          state = 'connected';
          disconnectedSince = 0;
          if (everConnected && previous !== 'connected') {
            window.dispatchEvent(new CustomEvent('opy:rt-resync', { detail: { previous, current } }));
          }
          everConnected = true;
        } else if (current === 'connecting' || current === 'initialized') {
          state = 'connecting';
          if (!disconnectedSince) disconnectedSince = Date.now();
        } else {
          state = 'disconnected';
          if (!disconnectedSince) disconnectedSince = Date.now();
        }
        window.dispatchEvent(new CustomEvent('opy:rt-state', { detail: { previous, current, connected: isConnected() } }));
      });

      if (cfg.channels?.notifications) subscribeChannel(cfg.channels.notifications);
      if (cfg.channels?.chat) subscribeChannel(cfg.channels.chat);
      if (cfg.channels?.calls) subscribeChannel(cfg.channels.calls);

      // Na página da EtnIA, assina o canal privado da conversa de IA do usuário.
      if (document.body?.dataset?.previewRoute === 'etnia' && cfg.channels?.ai_etnia) {
        subscribeChannel(cfg.channels.ai_etnia);
      }

      return cfg;
    } catch {
      state = 'disabled';
      return null;
    }
  })();

  return initPromise;
}

window.addEventListener('online', () => {
  if (client && state !== 'connected') {
    try { client.connect(); } catch {}
  }
});

window.OpyRealtime = {
  init,
  on,
  isConnected,
  getState: () => state,
  getConfig: () => config,
  subscribeChannel,
  unsubscribeChannel,
  forceUnsubscribe,
  subscribeChat: conversationId => conversationId ? subscribeChannel(`private-chat.${conversationId}`) : false,
  unsubscribeChat: conversationId => conversationId ? unsubscribeChannel(`private-chat.${conversationId}`) : undefined,
  subscribeAi: conversationId => conversationId ? subscribeChannel(`private-ai-chat.${conversationId}`) : false,
  unsubscribeAi: conversationId => conversationId ? unsubscribeChannel(`private-ai-chat.${conversationId}`) : undefined,
  subscribeCall: callId => callId ? subscribeChannel(`private-call.${callId}`) : false,
  unsubscribeCall: callId => callId ? unsubscribeChannel(`private-call.${callId}`) : undefined,
  disconnectAll,
  dmConversationId,
  groupConversationId,
  conversationIdFromKey
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => { init(); }, { once: true });
} else {
  init();
}
})();
