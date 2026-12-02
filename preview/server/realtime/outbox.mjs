import { mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const MAX_OUTBOX_ITEMS = 2000;

async function atomicWrite(dir, path, text) {
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    const fh = await open(tmp, 'w', 0o600);
    try {
      await fh.writeFile(text, 'utf8');
      await fh.sync();
    } finally {
      await fh.close();
    }
    await rename(tmp, path);
  } finally {
    await unlink(tmp).catch(err => { if (err.code !== 'ENOENT') throw err; });
  }
}

// Outbox persistente: registra eventos pós-persistência para garantir recuperação se Redis ou o processo cair.
export class RealtimeOutbox {
  constructor({ dataDir = '' } = {}) {
    this.dataDir = dataDir || '';
    this.filePath = this.dataDir ? join(this.dataDir, 'realtime-outbox.json') : '';
    this.items = [];
    this.loaded = !this.filePath;
    this.chain = Promise.resolve();
    this.flushPromise = null;
    this.flushAgain = false;
  }

  async _load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const raw = await readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) this.items = parsed;
    } catch (err) {
      if (err.code !== 'ENOENT') console.error(`realtime-outbox: falha ao ler arquivo (${err.message})`);
      this.items = [];
    }
  }

  async _save() {
    if (!this.filePath) return;
    if (this.items.length > MAX_OUTBOX_ITEMS) {
      this.items = this.items.slice(-MAX_OUTBOX_ITEMS);
    }
    await atomicWrite(this.dataDir, this.filePath, JSON.stringify(this.items));
  }

  _serialize(fn) {
    const next = this.chain.then(fn);
    this.chain = next.catch(() => {});
    return next;
  }

  async record(entries) {
    const list = (Array.isArray(entries) ? entries : [entries]).filter(Boolean);
    if (!list.length) return [];
    return this._serialize(async () => {
      await this._load();
      const added = list.map(entry => ({
        id: entry.id || randomUUID(),
        msg: entry.msg || entry,
        status: 'pending',
        attempts: 0,
        createdAt: entry.createdAt || Date.now(),
        nextAttemptAt: Date.now()
      }));
      this.items.push(...added);
      await this._save();
      return added;
    });
  }

  async pendingCount() {
    await this._load();
    return this.items.length;
  }

  async flush(dispatchFn, { now = Date.now(), batchSize = 50 } = {}) {
    if (this.flushPromise) {
      this.flushAgain = true;
      return this.flushPromise;
    }
    this.flushPromise = (async () => {
      let totalDispatched = 0, totalFailed = 0, totalExpired = 0;
      try {
        do {
          this.flushAgain = false;
          await this._load();
          const tickNow = Date.now() >= now ? Date.now() : now;
          const ready = this.items
            .filter(item => item.status === 'pending' && item.nextAttemptAt <= tickNow)
            .slice(0, batchSize);
          if (!ready.length) break;

          const removeIds = new Set();
          let failedInPass = 0;
          for (const item of ready) {
            if (item.msg?.expiresAt && tickNow > item.msg.expiresAt) {
              removeIds.add(item.id);
              totalExpired++;
              continue;
            }
            try {
              await dispatchFn(item.msg);
              removeIds.add(item.id);
              totalDispatched++;
            } catch (err) {
              item.attempts = (item.attempts || 0) + 1;
              item.lastError = String(err?.message || 'dispatch_failed').slice(0, 180);
              if (item.msg?.queue === 'calls' || item.attempts >= 12) {
                removeIds.add(item.id);
              } else {
                item.nextAttemptAt = tickNow + Math.min(30_000, 500 * (2 ** Math.min(item.attempts, 6)));
              }
              failedInPass++;
              totalFailed++;
            }
          }

          if (removeIds.size > 0 || failedInPass > 0) {
            await this._serialize(async () => {
              this.items = this.items.filter(item => !removeIds.has(item.id));
              await this._save();
            });
          }
          // Se novos itens entraram durante este ciclo, continua drenando imediatamente.
          if (this.items.some(item => item.status === 'pending' && item.nextAttemptAt <= Date.now())) {
            this.flushAgain = true;
          }
        } while (this.flushAgain);
        return { dispatched: totalDispatched, failed: totalFailed, expired: totalExpired };
      } finally {
        this.flushPromise = null;
        this.flushAgain = false;
      }
    })();
    return this.flushPromise;
  }
}
