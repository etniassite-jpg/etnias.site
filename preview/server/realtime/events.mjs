import { randomUUID } from 'node:crypto';

export const EVENT_VERSION = '1.0';

export const REALTIME_EVENTS = Object.freeze({
  notifications: [
    'notification.created',
    'notification.updated',
    'notification.read',
    'notification.read_all',
    'notification.deleted',
    'notification.unread_count.updated'
  ],
  chat: [
    'conversation.created',
    'conversation.updated',
    'conversation.unread_count.updated',
    'message.created',
    'message.updated',
    'message.deleted',
    'message.delivered',
    'message.read',
    'typing.started',
    'typing.stopped',
    'user.presence.updated',
    'channel.access.revoked'
  ],
  ai: [
    'ai.message.created',
    'ai.response.started',
    'ai.response.delta',
    'ai.response.completed',
    'ai.response.failed',
    'ai.response.cancelled'
  ],
  calls: [
    'call.incoming',
    'call.ringing',
    'call.accepted',
    'call.rejected',
    'call.cancelled',
    'call.ended',
    'call.missed',
    'call.busy',
    'call.failed',
    'call.signal.offer',
    'call.signal.answer',
    'call.signal.ice_candidate'
  ]
});

export const ALL_REALTIME_EVENTS = new Set(Object.values(REALTIME_EVENTS).flat());

const SENSITIVE_KEY_RE = /^(password|legacyPassword|passwordHash|secret|appSecret|pusherSecret|token|accessToken|refreshToken|bearer|cookie|sessionToken|vapidPrivateKey|turnSecret|totpSecret)$/i;

export function sanitizePayload(value, depth = 0) {
  if (depth > 8 || value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(item => sanitizePayload(item, depth + 1));
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    out[k] = sanitizePayload(v, depth + 1);
  }
  return out;
}

export function createEventEnvelope({
  event,
  entityId = '',
  payload = {},
  seq = undefined,
  eventId = randomUUID(),
  occurredAt = new Date().toISOString()
}) {
  if (!ALL_REALTIME_EVENTS.has(event)) {
    throw Object.assign(new Error(`Evento realtime desconhecido: ${event}`), { status: 400 });
  }
  const envelope = {
    event_id: String(eventId),
    event,
    version: EVENT_VERSION,
    occurred_at: typeof occurredAt === 'string' ? occurredAt : new Date(occurredAt).toISOString(),
    entity_id: String(entityId || ''),
    ...(Number.isInteger(seq) && seq >= 0 ? { seq } : {}),
    payload: sanitizePayload(payload && typeof payload === 'object' ? payload : {})
  };
  return envelope;
}

export function validateEventEnvelope(envelope) {
  const errors = [];
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)) {
    return { ok: false, errors: ['envelope must be an object'] };
  }
  if (typeof envelope.event_id !== 'string' || envelope.event_id.length < 8) errors.push('invalid event_id');
  if (!ALL_REALTIME_EVENTS.has(envelope.event)) errors.push('unknown event');
  if (envelope.version !== EVENT_VERSION) errors.push('unsupported version');
  if (typeof envelope.occurred_at !== 'string' || Number.isNaN(Date.parse(envelope.occurred_at))) errors.push('invalid occurred_at');
  if (typeof envelope.entity_id !== 'string') errors.push('invalid entity_id');
  if (envelope.seq !== undefined && (!Number.isInteger(envelope.seq) || envelope.seq < 0)) errors.push('invalid seq');
  if (!envelope.payload || typeof envelope.payload !== 'object' || Array.isArray(envelope.payload)) errors.push('invalid payload');
  return { ok: errors.length === 0, errors };
}
