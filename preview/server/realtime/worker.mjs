import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { RedisClient } from './redis-client.mjs';
import { PusherBroadcaster } from './pusher-provider.mjs';
import { NullBroadcaster } from './null-provider.mjs';
import { QUEUE_NAMES, queueSpec, maxRetriesFor, backoffMs, RealtimeQueueBus, buildQueueMessage } from './queues.mjs';
import { createEventEnvelope } from './events.mjs';
import { aiChatChannel } from './channels.mjs';
import { answerEtnia } from '../etnia.mjs';

function logJson(level, event, fields = {}) {
  const safe = { ts: new Date().toISOString(), level, component: 'rt-worker', event, ...fields };
  const line = JSON.stringify(safe);
  if (level === 'error') console.error(line);
  else console.log(line);
}

function splitAnswerChunks(text, targetSize = 48) {
  const words = String(text || '').split(/(\s+)/);
  const chunks = [];
  let buf = '';
  for (const w of words) {
    if (buf.length + w.length > targetSize && buf) {
      chunks.push(buf);
      buf = w;
    } else {
      buf += w;
    }
  }
  if (buf) chunks.push(buf);
  return chunks.length ? chunks : [''];
}

export async function processAiJob(job, { broadcaster, persistReply, delayMs = 40 } = {}) {
  const { conversationId, userId, messageId, question, earlier = '' } = job;
  const channel = aiChatChannel(conversationId);
  const responseId = job.responseId || randomUUID();
  let seq = 1;

  try {
    await broadcaster.publish(channel, 'ai.response.started', createEventEnvelope({
      event: 'ai.response.started',
      entityId: responseId,
      seq: seq++,
      payload: {
        conversation_id: conversationId,
        reply_to_message_id: messageId,
        response_id: responseId,
        assistant: 'etnia'
      }
    }));

    // EtnIA usa estritamente o material aprovado da homologação (AGENTS.md).
    const answer = answerEtnia(question, earlier);
    const chunks = splitAnswerChunks(answer.text, 56);

    for (const delta of chunks) {
      await broadcaster.publish(channel, 'ai.response.delta', createEventEnvelope({
        event: 'ai.response.delta',
        entityId: responseId,
        seq: seq++,
        payload: {
          conversation_id: conversationId,
          response_id: responseId,
          delta
        }
      }));
      if (delayMs > 0 && chunks.length > 1) {
        await new Promise(r => setTimeout(r, delayMs));
      }
    }

    const finalRecord = {
      id: responseId,
      role: 'etnia',
      text: answer.text,
      sourceTitle: answer.sourceTitle || '',
      revised: answer.revised || '',
      status: answer.status || 'answered',
      createdAt: Date.now()
    };

    if (typeof persistReply === 'function') {
      await persistReply({ userId, conversationId, messageId, reply: finalRecord });
    }

    await broadcaster.publish(channel, 'ai.response.completed', createEventEnvelope({
      event: 'ai.response.completed',
      entityId: responseId,
      seq: seq++,
      payload: {
        conversation_id: conversationId,
        response_id: responseId,
        reply_to_message_id: messageId,
        message: finalRecord
      }
    }));

    return { ok: true, responseId, status: answer.status };
  } catch (err) {
    await broadcaster.publish(channel, 'ai.response.failed', createEventEnvelope({
      event: 'ai.response.failed',
      entityId: responseId,
      seq: seq++,
      payload: {
        conversation_id: conversationId,
        response_id: responseId,
        reply_to_message_id: messageId,
        error: 'Não foi possível concluir a resposta agora. Tente novamente.'
      }
    })).catch(() => {});
    throw err;
  }
}

export async function processQueueMessage(msg, { broadcaster, queueBus, persistAiReply, now = Date.now() } = {}) {
  const spec = queueSpec(msg.queue);
  if (msg.expiresAt && now > msg.expiresAt) {
    logJson('info', 'message_expired', { queue: spec.name, event: msg.event || msg.job?.type || '', kind: msg.kind });
    return { status: 'expired' };
  }

  try {
    if (msg.kind === 'ai_job' && msg.job) {
      await processAiJob(msg.job, { broadcaster, persistReply: persistAiReply });
      return { status: 'delivered' };
    }
    if (!msg.channels?.length || !msg.event || !msg.envelope) {
      return { status: 'dropped_invalid' };
    }
    await broadcaster.publish(msg.channels, msg.event, msg.envelope, msg.socketId ? { socketId: msg.socketId } : {});
    return { status: 'delivered' };
  } catch (err) {
    const limit = maxRetriesFor(spec.name);
    const nextAttempt = (msg.attempt || 0) + 1;
    const retryable = err?.retryable !== false;

    if (retryable && nextAttempt <= limit) {
      const wait = backoffMs(nextAttempt);
      logJson('warn', 'message_retry', { queue: spec.name, event: msg.event || '', attempt: nextAttempt, waitMs: wait });
      await new Promise(r => setTimeout(r, Math.min(wait, 2000)));
      const retried = buildQueueMessage({ ...msg, attempt: nextAttempt, createdAt: msg.createdAt, ttlMs: msg.expiresAt ? Math.max(1000, msg.expiresAt - msg.createdAt) : 0 });
      await queueBus.enqueue(retried);
      return { status: 'retried', attempt: nextAttempt };
    }

    if (spec.useDlq && queueBus) {
      await queueBus.deadLetter({ ...msg, attempt: nextAttempt }, err?.message || 'publish_failed');
      logJson('error', 'message_dlq', { queue: spec.name, event: msg.event || '', attempts: nextAttempt });
      return { status: 'dlq' };
    }

    logJson('warn', 'message_dropped', { queue: spec.name, event: msg.event || '', reason: err?.message || 'failed' });
    return { status: 'dropped' };
  }
}

export async function runWorkerLoop({
  queues = QUEUE_NAMES,
  redisUrl = process.env.OPY_REDIS_URL || '',
  consumerName = `${process.env.HOSTNAME || 'worker'}-${process.pid}`,
  broadcaster = null,
  signal = null
} = {}) {
  if (!redisUrl) {
    throw new Error('OPY_REDIS_URL é obrigatório para executar o worker dedicado.');
  }
  const activeQueues = queues.filter(q => QUEUE_NAMES.includes(q));
  if (!activeQueues.length) throw new Error('Nenhuma fila válida em OPY_WORKER_QUEUES.');

  const provider = broadcaster || (process.env.OPY_REALTIME_PROVIDER === 'null'
    ? new NullBroadcaster()
    : PusherBroadcaster.fromEnv(process.env));

  const redisCmd = new RedisClient(redisUrl);
  const redisRead = redisCmd.duplicate();
  const queueBus = new RealtimeQueueBus({ redis: redisCmd });

  await queueBus.ensureGroups(activeQueues);
  logJson('info', 'worker_started', { consumer: consumerName, queues: activeQueues, provider: provider.name, configured: provider.isConfigured() });

  let running = true;
  const stop = () => { running = false; };
  if (signal) signal.addEventListener('abort', stop, { once: true });

  // Recuperação inicial de tarefas interrompidas (XAUTOCLAIM)
  let lastReclaim = 0;

  while (running) {
    try {
      const now = Date.now();
      if (now - lastReclaim > 15_000) {
        lastReclaim = now;
        for (const q of activeQueues) {
          const spec = queueSpec(q);
          const claimed = await redisCmd.xautoclaim(spec.stream, spec.group, consumerName, 30_000, '0-0', 10).catch(() => []);
          for (const entry of claimed) {
            try {
              const parsed = JSON.parse(entry.fields.data || '{}');
              await processQueueMessage(parsed, { broadcaster: provider, queueBus });
            } catch (err) {
              logJson('error', 'reclaim_parse_error', { queue: q, id: entry.id, error: err.message });
            } finally {
              await redisCmd.xack(spec.stream, spec.group, entry.id).catch(() => {});
            }
          }
        }
      }

      // Consome por fila para preservar isolamento de consumer groups (calls com prioridade/baixa latência).
      for (const q of activeQueues) {
        if (!running) break;
        const spec = queueSpec(q);
        const blockMs = activeQueues.length === 1 ? 2000 : (q === 'calls' ? 250 : 500);
        const entries = await redisRead.xreadgroup(spec.group, consumerName, [spec.stream], { count: 20, blockMs });
        for (const entry of entries) {
          try {
            const parsed = JSON.parse(entry.fields.data || '{}');
            await processQueueMessage(parsed, { broadcaster: provider, queueBus });
          } catch (err) {
            logJson('error', 'entry_error', { queue: q, id: entry.id, error: err.message });
          } finally {
            await redisCmd.xack(spec.stream, spec.group, entry.id).catch(() => {});
          }
        }
      }
    } catch (err) {
      if (!running) break;
      logJson('error', 'loop_error', { error: err.message });
      await new Promise(r => setTimeout(r, 1500));
    }
  }

  logJson('info', 'worker_stopping', { consumer: consumerName });
  await redisRead.close().catch(() => {});
  await redisCmd.close().catch(() => {});
}

// Entrypoint CLI quando executado diretamente via `node preview/server/realtime/worker.mjs`
const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const queues = String(process.env.OPY_WORKER_QUEUES || 'calls,chat,notifications,ai')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const ac = new AbortController();
  const shutdown = sig => {
    logJson('info', 'signal_received', { signal: sig });
    ac.abort();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  runWorkerLoop({ queues, signal: ac.signal }).catch(err => {
    logJson('error', 'worker_fatal', { error: err.message });
    process.exitCode = 1;
  });
}
