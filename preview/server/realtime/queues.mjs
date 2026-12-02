export const QUEUE_SPECS = Object.freeze({
  calls: {
    name: 'calls',
    stream: 'stream:rt:calls',
    group: 'cg:rt:calls',
    maxRetries: 0, // Baixa latência: nunca reprocessar sinalização obsoleta de chamada
    useDlq: false,
    defaultTtlMs: () => Math.max(3000, Number(process.env.OPY_RT_CALL_SIGNAL_TTL_MS) || 15_000),
    maxLen: 5000
  },
  chat: {
    name: 'chat',
    stream: 'stream:rt:chat',
    group: 'cg:rt:chat',
    maxRetries: () => Math.max(1, Number(process.env.OPY_RT_MAX_RETRIES) || 5),
    useDlq: true,
    defaultTtlMs: () => 5 * 60_000,
    maxLen: 25000
  },
  notifications: {
    name: 'notifications',
    stream: 'stream:rt:notifications',
    group: 'cg:rt:notifications',
    maxRetries: () => Math.max(1, Number(process.env.OPY_RT_MAX_RETRIES) || 5),
    useDlq: true,
    defaultTtlMs: () => 10 * 60_000,
    maxLen: 25000
  },
  ai: {
    name: 'ai',
    stream: 'stream:rt:ai',
    group: 'cg:rt:ai',
    maxRetries: () => Math.max(1, Number(process.env.OPY_RT_AI_MAX_RETRIES) || 3),
    useDlq: true,
    defaultTtlMs: () => 5 * 60_000,
    maxLen: 10000
  }
});

export const DLQ_STREAM = 'stream:rt:dlq';
export const QUEUE_NAMES = Object.keys(QUEUE_SPECS);

export function queueSpec(name) {
  const spec = QUEUE_SPECS[name];
  if (!spec) throw new Error(`Fila realtime desconhecida: ${name}`);
  return spec;
}

export function maxRetriesFor(name) {
  const spec = queueSpec(name);
  return typeof spec.maxRetries === 'function' ? spec.maxRetries() : spec.maxRetries;
}

export function backoffMs(attempt) {
  const base = Math.min(30_000, 400 * (2 ** Math.max(0, attempt - 1)));
  return base + Math.floor(Math.random() * 150);
}

export function buildQueueMessage({
  queue,
  kind = 'broadcast',
  channels = [],
  event = '',
  envelope = null,
  job = null,
  socketId = '',
  attempt = 0,
  createdAt = Date.now(),
  ttlMs = undefined
}) {
  const spec = queueSpec(queue);
  const ttl = ttlMs ?? spec.defaultTtlMs();
  return {
    queue: spec.name,
    kind,
    channels: Array.isArray(channels) ? channels : [channels].filter(Boolean),
    event,
    envelope,
    job,
    socketId: socketId || '',
    attempt,
    createdAt,
    expiresAt: ttl > 0 ? createdAt + ttl : 0
  };
}

export class RealtimeQueueBus {
  constructor({ redis = null } = {}) {
    this.redis = redis;
    this.memoryStreams = new Map();
    this.memoryDlq = [];
  }

  async ensureGroups(queues = QUEUE_NAMES) {
    if (!this.redis) return;
    for (const q of queues) {
      const spec = queueSpec(q);
      await this.redis.xgroupCreate(spec.stream, spec.group);
    }
  }

  async enqueue(msg) {
    const spec = queueSpec(msg.queue);
    const serialized = JSON.stringify(msg);
    if (this.redis) {
      return await this.redis.xadd(spec.stream, { data: serialized }, { maxLen: spec.maxLen });
    }
    const list = this.memoryStreams.get(spec.stream) || [];
    const id = `${Date.now()}-${list.length + 1}`;
    list.push({ stream: spec.stream, id, msg });
    if (list.length > spec.maxLen) list.splice(0, list.length - spec.maxLen);
    this.memoryStreams.set(spec.stream, list);
    return id;
  }

  async deadLetter(msg, reason) {
    const entry = {
      queue: msg.queue,
      kind: msg.kind,
      event: msg.event || msg.job?.type || '',
      event_id: msg.envelope?.event_id || msg.job?.id || '',
      attempts: msg.attempt,
      reason: String(reason || 'failed').slice(0, 240),
      failed_at: new Date().toISOString(),
      data: JSON.stringify(msg)
    };
    if (this.redis) {
      return await this.redis.xadd(DLQ_STREAM, entry, { maxLen: 5000 });
    }
    const id = `${Date.now()}-${this.memoryDlq.length + 1}`;
    this.memoryDlq.push({ id, ...entry });
    if (this.memoryDlq.length > 500) this.memoryDlq.splice(0, this.memoryDlq.length - 500);
    return id;
  }

  async drainMemory(queueName) {
    const spec = queueSpec(queueName);
    const list = this.memoryStreams.get(spec.stream) || [];
    this.memoryStreams.set(spec.stream, []);
    return list;
  }

  async stats() {
    if (this.redis) {
      const queues = {};
      for (const q of QUEUE_NAMES) {
        queues[q] = await this.redis.xlen(queueSpec(q).stream).catch(() => -1);
      }
      const dlq = await this.redis.xlen(DLQ_STREAM).catch(() => -1);
      return { backend: 'redis', queues, dlq };
    }
    const queues = {};
    for (const q of QUEUE_NAMES) {
      queues[q] = (this.memoryStreams.get(queueSpec(q).stream) || []).length;
    }
    return { backend: 'memory', queues, dlq: this.memoryDlq.length };
  }
}
