import net from 'node:net';
import tls from 'node:tls';

function encodeCommand(args) {
  const chunks = [Buffer.from(`*${args.length}\r\n`, 'utf8')];
  for (const arg of args) {
    const buf = Buffer.isBuffer(arg) ? arg : Buffer.from(String(arg), 'utf8');
    chunks.push(Buffer.from(`$${buf.length}\r\n`, 'utf8'), buf, Buffer.from('\r\n', 'utf8'));
  }
  return Buffer.concat(chunks);
}

// Parser RESP2 completo para Buffer (lida com chunks fragmentados e payloads binários/UTF-8).
function parseResp(buf, offset = 0) {
  if (offset >= buf.length) return null;
  const prefix = buf[offset];
  const crlf = buf.indexOf('\r\n', offset + 1);
  if (crlf === -1) return null;
  const line = buf.toString('utf8', offset + 1, crlf);
  const next = crlf + 2;

  if (prefix === 43) return { value: line, next }; // '+' Simple String
  if (prefix === 45) return { error: new Error(line), next }; // '-' Error
  if (prefix === 58) return { value: Number(line), next }; // ':' Integer
  if (prefix === 36) { // '$' Bulk String
    const len = Number(line);
    if (len === -1) return { value: null, next };
    const end = next + len;
    if (buf.length < end + 2) return null;
    return { value: buf.toString('utf8', next, end), next: end + 2 };
  }
  if (prefix === 42) { // '*' Array
    const count = Number(line);
    if (count === -1) return { value: null, next };
    const arr = [];
    let cursor = next;
    for (let i = 0; i < count; i++) {
      const item = parseResp(buf, cursor);
      if (!item) return null;
      if (item.error) return { error: item.error, next: item.next };
      arr.push(item.value);
      cursor = item.next;
    }
    return { value: arr, next: cursor };
  }
  return { error: new Error(`RESP inválido: byte ${prefix}`), next: buf.length };
}

export function parseRedisUrl(urlStr) {
  if (!urlStr) return null;
  const parsed = new URL(urlStr);
  const dbPath = (parsed.pathname || '/0').replace(/^\//, '');
  return {
    tls: parsed.protocol === 'rediss:',
    host: parsed.hostname || '127.0.0.1',
    port: Number(parsed.port) || 6379,
    username: parsed.username ? decodeURIComponent(parsed.username) : '',
    password: parsed.password ? decodeURIComponent(parsed.password) : '',
    db: dbPath ? Number(dbPath) || 0 : 0
  };
}

export class RedisClient {
  constructor(urlOrConfig, { connectTimeoutMs = 3000, commandTimeoutMs = 8000 } = {}) {
    this.config = typeof urlOrConfig === 'string' ? parseRedisUrl(urlOrConfig) : urlOrConfig;
    this.connectTimeoutMs = connectTimeoutMs;
    this.commandTimeoutMs = commandTimeoutMs;
    this.socket = null;
    this.connected = false;
    this.connecting = null;
    this.closed = false;
    this.buffer = Buffer.alloc(0);
    this.pending = [];
  }

  duplicate() {
    return new RedisClient(this.config, {
      connectTimeoutMs: this.connectTimeoutMs,
      commandTimeoutMs: this.commandTimeoutMs
    });
  }

  async connect() {
    if (this.closed) throw new Error('Redis client closed');
    if (this.connected && this.socket && !this.socket.destroyed) return;
    if (this.connecting) return this.connecting;

    this.connecting = new Promise((resolve, reject) => {
      const { host, port, tls: useTls } = this.config;
      const sock = useTls
        ? tls.connect({ host, port, servername: host })
        : net.createConnection({ host, port });

      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        sock.destroy();
        reject(new Error(`Redis connect timeout (${host}:${port})`));
      }, this.connectTimeoutMs);

      const onError = err => {
        clearTimeout(timer);
        this.connected = false;
        this._rejectAll(err);
        if (!settled) { settled = true; reject(err); }
      };

      sock.once('error', onError);
      sock.once('connect', async () => {
        clearTimeout(timer);
        sock.setKeepAlive(true, 30_000);
        sock.setNoDelay(true);
        this.socket = sock;
        this.buffer = Buffer.alloc(0);
        this.connected = true;

        sock.on('data', chunk => this._onData(chunk));
        sock.on('close', () => {
          this.connected = false;
          this.socket = null;
          this._rejectAll(new Error('Redis connection closed'));
        });

        try {
          if (this.config.password) {
            const authArgs = this.config.username
              ? ['AUTH', this.config.username, this.config.password]
              : ['AUTH', this.config.password];
            await this._sendRaw(authArgs, this.connectTimeoutMs);
          }
          if (this.config.db > 0) {
            await this._sendRaw(['SELECT', String(this.config.db)], this.connectTimeoutMs);
          }
          settled = true;
          resolve();
        } catch (err) {
          this.connected = false;
          sock.destroy();
          settled = true;
          reject(err);
        }
      });
    }).finally(() => {
      this.connecting = null;
    });

    return this.connecting;
  }

  _onData(chunk) {
    this.buffer = this.buffer.length ? Buffer.concat([this.buffer, chunk]) : chunk;
    let offset = 0;
    while (this.pending.length > 0) {
      const parsed = parseResp(this.buffer, offset);
      if (!parsed) break;
      offset = parsed.next;
      const item = this.pending.shift();
      clearTimeout(item.timer);
      if (parsed.error) item.reject(parsed.error);
      else item.resolve(parsed.value);
    }
    if (offset > 0) {
      this.buffer = offset >= this.buffer.length ? Buffer.alloc(0) : this.buffer.subarray(offset);
    }
  }

  _rejectAll(err) {
    while (this.pending.length) {
      const item = this.pending.shift();
      clearTimeout(item.timer);
      item.reject(err);
    }
  }

  _sendRaw(args, timeoutMs = this.commandTimeoutMs) {
    return new Promise((resolve, reject) => {
      if (!this.socket || this.socket.destroyed) return reject(new Error('Redis socket not connected'));
      const timer = timeoutMs > 0
        ? setTimeout(() => {
            const idx = this.pending.findIndex(p => p.reject === reject);
            if (idx >= 0) this.pending.splice(idx, 1);
            reject(new Error(`Redis command timeout: ${args[0]}`));
          }, timeoutMs)
        : null;
      this.pending.push({ resolve, reject, timer });
      this.socket.write(encodeCommand(args));
    });
  }

  async command(args, { timeoutMs } = {}) {
    await this.connect();
    return this._sendRaw(args, timeoutMs ?? this.commandTimeoutMs);
  }

  async ping() {
    return (await this.command(['PING'])) === 'PONG';
  }

  async setEx(key, ttlSeconds, value) {
    return this.command(['SET', key, String(value), 'EX', String(Math.max(1, Math.ceil(ttlSeconds)))]);
  }

  async get(key) {
    return this.command(['GET', key]);
  }

  async mget(keys) {
    if (!keys.length) return [];
    return this.command(['MGET', ...keys]);
  }

  async del(...keys) {
    if (!keys.length) return 0;
    return this.command(['DEL', ...keys]);
  }

  async xadd(stream, fieldsObj, { maxLen = 10000 } = {}) {
    const args = ['XADD', stream];
    if (maxLen > 0) args.push('MAXLEN', '~', String(maxLen));
    args.push('*');
    for (const [k, v] of Object.entries(fieldsObj)) {
      args.push(String(k), typeof v === 'string' ? v : JSON.stringify(v));
    }
    return this.command(args);
  }

  async xgroupCreate(stream, group) {
    try {
      await this.command(['XGROUP', 'CREATE', stream, group, '0', 'MKSTREAM']);
    } catch (err) {
      if (!/BUSYGROUP/i.test(err.message)) throw err;
    }
  }

  async xreadgroup(group, consumer, streams, { count = 10, blockMs = 2000 } = {}) {
    const args = ['XREADGROUP', 'GROUP', group, consumer, 'COUNT', String(count)];
    if (blockMs > 0) args.push('BLOCK', String(blockMs));
    args.push('STREAMS', ...streams, ...streams.map(() => '>'));
    const raw = await this.command(args, { timeoutMs: blockMs > 0 ? blockMs + 5000 : this.commandTimeoutMs });
    if (!Array.isArray(raw)) return [];
    const out = [];
    for (const [streamName, entries] of raw) {
      for (const [id, kv] of entries || []) {
        const fields = {};
        for (let i = 0; i < (kv || []).length; i += 2) fields[kv[i]] = kv[i + 1];
        out.push({ stream: streamName, id, fields });
      }
    }
    return out;
  }

  async xack(stream, group, ...ids) {
    if (!ids.length) return 0;
    return this.command(['XACK', stream, group, ...ids]);
  }

  async xautoclaim(stream, group, consumer, minIdleMs = 30000, start = '0-0', count = 10) {
    const raw = await this.command(['XAUTOCLAIM', stream, group, consumer, String(minIdleMs), start, 'COUNT', String(count)]);
    if (!Array.isArray(raw) || !Array.isArray(raw[1])) return [];
    const out = [];
    for (const entry of raw[1]) {
      if (!Array.isArray(entry) || entry.length < 2 || !Array.isArray(entry[1])) continue;
      const [id, kv] = entry;
      const fields = {};
      for (let i = 0; i < kv.length; i += 2) fields[kv[i]] = kv[i + 1];
      out.push({ stream, id, fields });
    }
    return out;
  }

  async xlen(stream) {
    return Number(await this.command(['XLEN', stream])) || 0;
  }

  async close() {
    this.closed = true;
    this.connected = false;
    this._rejectAll(new Error('Redis client closed'));
    if (this.socket && !this.socket.destroyed) {
      try { this.socket.end(); } catch {}
      this.socket.destroy();
    }
    this.socket = null;
  }
}
