import { PusherBroadcaster } from './pusher-provider.mjs';
import { NullBroadcaster } from './null-provider.mjs';
import { RedisClient } from './redis-client.mjs';
import { RealtimeQueueBus, buildQueueMessage } from './queues.mjs';
import { RealtimeOutbox } from './outbox.mjs';
import { processQueueMessage } from './worker.mjs';
import { createEventEnvelope } from './events.mjs';
import { isValidSocketId, authorizeChannelAccess, parseChannel } from './channels.mjs';
import { tooMany, note, clientIp } from '../throttle.mjs';

let instance = null;

function createBroadcaster(env) {
  const requested = String(env.OPY_REALTIME_PROVIDER || '').toLowerCase();
  if (requested === 'null') {
    return new NullBroadcaster({
      record: env.OPY_REALTIME_RECORD === '1',
      allowTestAuth: env.OPY_REALTIME_TEST_AUTH === '1'
    });
  }
  const pusher = PusherBroadcaster.fromEnv(env);
  if (pusher.isConfigured()) return pusher;
  return new NullBroadcaster({
    record: env.OPY_REALTIME_RECORD === '1',
    allowTestAuth: env.OPY_REALTIME_TEST_AUTH === '1'
  });
}

function logAuth(status, { accountId = '', channelType = '', reason = '' } = {}) {
  console.log(JSON.stringify({
    ts: new Date().toISOString(),
    component: 'rt-auth',
    status,
    ...(accountId ? { accountId } : {}),
    ...(channelType ? { channelType } : {}),
    ...(reason ? { reason } : {})
  }));
}

export class RealtimeService {
  constructor({
    env = process.env,
    broadcaster = null,
    redis = null,
    outbox = null,
    inlineDispatch = undefined
  } = {}) {
    this.env = env;
    this.broadcaster = broadcaster || createBroadcaster(env);
    this.redis = redis !== undefined ? redis : (env.OPY_REDIS_URL ? new RedisClient(env.OPY_REDIS_URL) : null);
    this.queueBus = new RealtimeQueueBus({ redis: this.redis });
    this.outbox = outbox || new RealtimeOutbox({ dataDir: env.OPY_LOCAL_DATA_DIR || '' });
    // Se não houver Redis/worker externo configurado, despacha no próprio processo (dev/testes) mantendo outbox + retry + DLQ.
    this.inlineDispatch = inlineDispatch !== undefined
      ? inlineDispatch
      : (!this.redis || env.OPY_RT_INLINE_WORKER === '1');
    this.flushTimer = null;
    this.persistAiReply = null;
  }

  startBackgroundFlush(intervalMs = 5000) {
    if (this.flushTimer) return;
    this.flushTimer = setInterval(() => {
      this.flushPending().catch(() => {});
    }, intervalMs);
    this.flushTimer.unref?.();
    // Varredura inicial para recuperar pendências após reinício do servidor.
    setTimeout(() => { this.flushPending().catch(() => {}); }, 1000).unref?.();
  }

  async stop() {
    if (this.flushTimer) { clearInterval(this.flushTimer); this.flushTimer = null; }
    if (this.redis) await this.redis.close().catch(() => {});
  }

  publicConfig() {
    return this.broadcaster.publicConfig();
  }

  cspConnectHosts() {
    const cfg = this.broadcaster.publicConfig();
    if (!cfg.enabled || cfg.provider !== 'pusher') return [];
    if (cfg.wsHost) {
      const wsProto = cfg.forceTLS === false ? 'ws' : 'wss';
      const httpProto = cfg.forceTLS === false ? 'http' : 'https';
      const stdPort = (wsProto === 'wss' && cfg.wsPort === 443) || (wsProto === 'ws' && cfg.wsPort === 80);
      const port = cfg.wsPort ? `:${cfg.wsPort}` : '';
      return stdPort
        ? [`${wsProto}://${cfg.wsHost}`, `${wsProto}://${cfg.wsHost}${port}`, `${httpProto}://${cfg.wsHost}`]
        : [`${wsProto}://${cfg.wsHost}${port}`, `${httpProto}://${cfg.wsHost}${port}`];
    }
    const cluster = cfg.cluster || 'sa1';
    return [`wss://ws-${cluster}.pusher.com`, `https://sockjs-${cluster}.pusher.com`];
  }

  async _dispatchOne(msg) {
    if (this.redis && !this.inlineDispatch) {
      await this.queueBus.enqueue(msg);
      return { queued: true };
    }
    return await processQueueMessage(msg, {
      broadcaster: this.broadcaster,
      queueBus: this.queueBus,
      persistAiReply: this.persistAiReply
    });
  }

  // Publicação de evento de domínio (pós-persistência): grava no outbox antes de enviar para Redis/Pusher.
  async publishDomainEvent(queue, channels, event, { entityId = '', payload = {}, seq = undefined, socketId = '', ttlMs = undefined } = {}) {
    const list = [...new Set((Array.isArray(channels) ? channels : [channels]).filter(Boolean))];
    if (!list.length) return { ok: true, skipped: true };
    const envelope = createEventEnvelope({ event, entityId, payload, seq });
    const msg = buildQueueMessage({ queue, kind: 'broadcast', channels: list, event, envelope, socketId, ttlMs });

    await this.outbox.record(msg);
    // Dispara flush assíncrono imediato sem travar a resposta REST se o provedor estiver lento/fora.
    const flushPromise = this.flushPending().catch(err => {
      console.error(`realtime: falha ao despachar (${err.message})`);
    });
    if (this.env.OPY_RT_AWAIT_FLUSH === '1') await flushPromise;
    return { ok: true, event_id: envelope.event_id, envelope };
  }

  // Eventos efêmeros (typing, ICE candidate, presença): não passam pelo outbox em disco.
  async publishEphemeral(queue, channels, event, { entityId = '', payload = {}, seq = undefined, socketId = '', ttlMs = 15_000 } = {}) {
    const list = [...new Set((Array.isArray(channels) ? channels : [channels]).filter(Boolean))];
    if (!list.length) return { ok: true, skipped: true };
    const envelope = createEventEnvelope({ event, entityId, payload, seq });
    const msg = buildQueueMessage({ queue, kind: 'broadcast', channels: list, event, envelope, socketId, ttlMs });
    try {
      await this._dispatchOne(msg);
    } catch (err) {
      console.error(`realtime-ephemeral: ${err.message}`);
    }
    return { ok: true, event_id: envelope.event_id, envelope };
  }

  async enqueueAiJob(job) {
    const msg = buildQueueMessage({ queue: 'ai', kind: 'ai_job', job });
    await this.outbox.record(msg);
    const flushPromise = this.flushPending().catch(err => {
      console.error(`realtime-ai: ${err.message}`);
    });
    if (this.env.OPY_RT_AWAIT_FLUSH === '1') await flushPromise;
    return { ok: true, queued: true };
  }

  async flushPending() {
    return this.outbox.flush(msg => this._dispatchOne(msg));
  }

  async authorizeRequest(req, { readState, verifySession, sessionCookie, sessionAccount, secret, now = Date.now() }) {
    const ip = clientIp(req);
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookieToken = sessionCookie(req);
    const token = bearer || cookieToken;
    const usingCookie = !bearer && !!cookieToken;

    // CSRF / Origin check obrigatório quando autenticado via cookie.
    if (usingCookie) {
      const origin = req.headers.origin;
      let sameOrigin = false;
      try {
        const parsed = new URL(origin);
        sameOrigin = ['https:', 'http:'].includes(parsed.protocol) && parsed.host === req.headers.host;
      } catch {}
      if (!sameOrigin) {
        logAuth(403, { reason: 'origin_mismatch' });
        return { status: 403, body: { error: 'Origem não autorizada para autenticação de canal.' } };
      }
    }

    const session = token ? await verifySession(token, secret, now) : null;
    if (!session) {
      logAuth(401, { reason: 'invalid_session' });
      return { status: 401, body: { error: 'Autenticação necessária para acessar canais privados.' } };
    }

    // Rate limiting dedicado para /api/broadcasting/auth
    const rlKey = `rtauth:${session.accountId}:${ip}`;
    if (tooMany(rlKey, 120, 60_000, now)) {
      logAuth(429, { accountId: session.accountId, reason: 'rate_limited' });
      return { status: 429, body: { error: 'Muitas tentativas de autenticação de canal. Aguarde instantes.' } };
    }
    note(rlKey, 60_000, now);

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const socketId = typeof body.socket_id === 'string' ? body.socket_id.trim() : '';
    const channelName = typeof body.channel_name === 'string' ? body.channel_name.trim() : '';

    if (!isValidSocketId(socketId) || !channelName) {
      logAuth(400, { accountId: session.accountId, reason: 'invalid_params' });
      return { status: 400, body: { error: 'Parâmetros socket_id e channel_name são obrigatórios e devem ser válidos.' } };
    }

    const parsedChannel = parseChannel(channelName);
    if (!parsedChannel) {
      logAuth(400, { accountId: session.accountId, reason: 'invalid_channel' });
      return { status: 400, body: { error: 'Nome de canal privado inválido.' } };
    }

    const { data: state } = await readState();
    const account = sessionAccount(state, session);
    if (!account) {
      logAuth(401, { accountId: session.accountId, channelType: parsedChannel.type, reason: 'session_revoked' });
      return { status: 401, body: { error: 'Sessão encerrada ou inválida.' } };
    }

    const decision = authorizeChannelAccess(state, account, channelName);
    if (!decision.ok) {
      logAuth(decision.status, { accountId: account.id, channelType: parsedChannel.type, reason: decision.reason });
      return { status: decision.status, body: { error: 'Você não tem permissão para assinar este canal.' } };
    }

    try {
      const authPayload = this.broadcaster.authorizeChannel(socketId, channelName);
      logAuth(200, { accountId: account.id, channelType: parsedChannel.type });
      return { status: 200, body: authPayload };
    } catch (err) {
      const status = err.status || 503;
      logAuth(status, { accountId: account.id, channelType: parsedChannel.type, reason: 'provider_unavailable' });
      return { status, body: { error: err.status ? err.message : 'Serviço de tempo real indisponível.' } };
    }
  }

  // Presença e digitação efêmeras em Redis (com degradação segura quando Redis não está configurado).
  async touchPresenceRedis(accountId, now = Date.now(), ttlSec = 160) {
    if (!this.redis || !accountId) return false;
    try {
      await this.redis.setEx(`rt:presence:${accountId}`, ttlSec, String(now));
      return true;
    } catch { return false; }
  }

  async readPresenceRedis(accountIds) {
    if (!this.redis || !accountIds.length) return null;
    try {
      const keys = accountIds.map(id => `rt:presence:${id}`);
      const values = await this.redis.mget(keys);
      const map = new Map();
      for (let i = 0; i < accountIds.length; i++) {
        const ts = Number(values?.[i]);
        if (Number.isFinite(ts) && ts > 0) map.set(accountIds[i], ts);
      }
      return map;
    } catch { return null; }
  }

  async setTypingEphemeral(conversationId, userId, active = true) {
    if (!this.redis || !conversationId || !userId) return;
    const key = `rt:typing:${conversationId}:${userId}`;
    try {
      if (active) await this.redis.setEx(key, 6, String(Date.now()));
      else await this.redis.del(key);
    } catch {}
  }

  async health() {
    const providerHealth = await this.broadcaster.health();
    let redisOk = null;
    if (this.redis) {
      redisOk = await this.redis.ping().catch(() => false);
    }
    const queueStats = await this.queueBus.stats().catch(() => null);
    const outboxPending = await this.outbox.pendingCount().catch(() => -1);
    return {
      ok: providerHealth.ok || providerHealth.provider === 'null',
      provider: providerHealth,
      redis: this.redis ? { configured: true, ok: redisOk } : { configured: false, ok: null },
      outboxPending,
      queues: queueStats
    };
  }
}

export function getRealtime() {
  if (!instance) {
    instance = new RealtimeService({ env: process.env });
    instance.startBackgroundFlush();
  }
  return instance;
}

export function configureRealtime(options) {
  if (instance) instance.stop().catch(() => {});
  instance = new RealtimeService(options);
  return instance;
}

export async function resetRealtime() {
  if (instance) {
    await instance.stop().catch(() => {});
    instance = null;
  }
}
