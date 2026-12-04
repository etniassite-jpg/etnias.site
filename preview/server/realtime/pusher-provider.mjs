import { createHash, createHmac } from 'node:crypto';
import { RealtimeBroadcaster } from './broadcaster.mjs';

const MAX_BATCH = 10;
const MAX_CHANNELS_PER_TRIGGER = 100;

export class PusherBroadcaster extends RealtimeBroadcaster {
  constructor(config = {}) {
    super('pusher');
    this.appId = String(config.appId || '').trim();
    this.key = String(config.key || '').trim();
    this.secret = String(config.secret || '').trim();
    this.cluster = String(config.cluster || 'sa1').trim();
    this.host = String(config.host || '').trim();
    this.port = config.port ? Number(config.port) : undefined;
    this.useTLS = config.useTLS !== false;
    // Separação opcional entre host interno (ex: http://soketi:6001) e host WSS público atrás do Caddy (ex: wss://etnias.site:443).
    this.publicHost = String(config.publicHost || '').trim();
    this.publicPort = config.publicPort ? Number(config.publicPort) : undefined;
    this.publicTLS = config.publicTLS !== undefined ? config.publicTLS : (this.publicHost ? true : this.useTLS);
    this.timeoutMs = Math.max(500, Number(config.timeoutMs) || 4000);
    this.fetchImpl = config.fetchImpl || globalThis.fetch;
  }

  static fromEnv(env = process.env) {
    return new PusherBroadcaster({
      appId: env.PUSHER_APP_ID,
      key: env.PUSHER_APP_KEY,
      secret: env.PUSHER_APP_SECRET,
      cluster: env.PUSHER_APP_CLUSTER || 'sa1',
      host: env.PUSHER_HOST || '',
      port: env.PUSHER_PORT || '',
      useTLS: env.PUSHER_USE_TLS !== 'false' && env.PUSHER_USE_TLS !== '0',
      publicHost: env.PUSHER_PUBLIC_HOST || '',
      publicPort: env.PUSHER_PUBLIC_PORT || '',
      publicTLS: env.PUSHER_PUBLIC_TLS !== undefined ? (env.PUSHER_PUBLIC_TLS !== 'false' && env.PUSHER_PUBLIC_TLS !== '0') : undefined,
      timeoutMs: env.PUSHER_TIMEOUT_MS
    });
  }

  isConfigured() {
    return !!(this.appId && this.key && this.secret && /^[a-z0-9-]+$/i.test(this.cluster));
  }

  apiOrigin() {
    const scheme = this.useTLS ? 'https' : 'http';
    const host = this.host || `api-${this.cluster}.pusher.com`;
    const portSuffix = this.port ? `:${this.port}` : '';
    return `${scheme}://${host}${portSuffix}`;
  }

  publicConfig() {
    if (!this.isConfigured()) {
      return { enabled: false, provider: 'pusher', authEndpoint: '/api/broadcasting/auth' };
    }
    const wsHost = this.publicHost || this.host;
    const wsPort = this.publicHost ? (this.publicPort || (this.publicTLS ? 443 : 80)) : this.port;
    const forceTLS = this.publicHost ? this.publicTLS : this.useTLS;
    return {
      enabled: true,
      provider: 'pusher',
      key: this.key,
      cluster: this.cluster,
      forceTLS,
      authEndpoint: '/api/broadcasting/auth',
      ...(wsHost ? { wsHost, ...(wsPort ? { wsPort, wssPort: wsPort } : {}) } : {})
    };
  }

  signRequest(method, path, bodyString, timestamp = Math.floor(Date.now() / 1000)) {
    const bodyMd5 = createHash('md5').update(bodyString, 'utf8').digest('hex');
    const params = [
      ['auth_key', this.key],
      ['auth_timestamp', String(timestamp)],
      ['auth_version', '1.0'],
      ['body_md5', bodyMd5]
    ];
    const query = params.map(([k, v]) => `${k}=${v}`).join('&');
    const toSign = `${method.toUpperCase()}\n${path}\n${query}`;
    const signature = createHmac('sha256', this.secret).update(toSign, 'utf8').digest('hex');
    return `${query}&auth_signature=${signature}`;
  }

  async postSigned(path, payloadObj) {
    if (!this.isConfigured()) {
      throw Object.assign(new Error('Pusher não está configurado.'), { status: 503, code: 'PUSHER_NOT_CONFIGURED' });
    }
    const bodyString = JSON.stringify(payloadObj);
    const query = this.signRequest('POST', path, bodyString);
    const url = `${this.apiOrigin()}${path}?${query}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: bodyString,
        signal: controller.signal
      });
      if (!response.ok) {
        const err = new Error(`Pusher HTTP ${response.status}`);
        err.statusCode = response.status;
        err.retryable = response.status === 429 || response.status >= 500;
        throw err;
      }
      return { ok: true, status: response.status };
    } catch (error) {
      if (error.name === 'AbortError') {
        const timeoutErr = new Error('Pusher request timeout');
        timeoutErr.retryable = true;
        throw timeoutErr;
      }
      if (error.retryable === undefined) error.retryable = true;
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  async publish(channels, event, envelope, options = {}) {
    const list = [...new Set((Array.isArray(channels) ? channels : [channels]).filter(Boolean))];
    if (!list.length) return { ok: true, channels: 0 };
    const dataStr = typeof envelope === 'string' ? envelope : JSON.stringify(envelope);
    const path = `/apps/${encodeURIComponent(this.appId)}/events`;
    for (let i = 0; i < list.length; i += MAX_CHANNELS_PER_TRIGGER) {
      const slice = list.slice(i, i + MAX_CHANNELS_PER_TRIGGER);
      const body = {
        name: event,
        channels: slice,
        data: dataStr,
        ...(options.socketId ? { socket_id: options.socketId } : {})
      };
      await this.postSigned(path, body);
    }
    return { ok: true, channels: list.length };
  }

  async publishBatch(items = []) {
    if (!items.length) return { ok: true, count: 0 };
    const path = `/apps/${encodeURIComponent(this.appId)}/batch_events`;
    let sent = 0;
    for (let i = 0; i < items.length; i += MAX_BATCH) {
      const batch = items.slice(i, i + MAX_BATCH).map(item => ({
        channel: Array.isArray(item.channels) ? item.channels[0] : item.channel,
        name: item.event,
        data: typeof item.envelope === 'string' ? item.envelope : JSON.stringify(item.envelope),
        ...(item.options?.socketId ? { socket_id: item.options.socketId } : {})
      })).filter(x => x.channel);
      if (!batch.length) continue;
      await this.postSigned(path, { batch });
      sent += batch.length;
    }
    return { ok: true, count: sent };
  }

  // Autenticação oficial de canal privado Pusher: HMAC-SHA256(secret, "socket_id:channel_name")
  authorizeChannel(socketId, channelName, channelData = undefined) {
    if (!this.isConfigured()) {
      throw Object.assign(new Error('Serviço de tempo real indisponível.'), { status: 503 });
    }
    const stringToSign = channelData ? `${socketId}:${channelName}:${channelData}` : `${socketId}:${channelName}`;
    const signature = createHmac('sha256', this.secret).update(stringToSign, 'utf8').digest('hex');
    return {
      auth: `${this.key}:${signature}`,
      ...(channelData ? { channel_data: channelData } : {})
    };
  }

  async health() {
    return {
      ok: this.isConfigured(),
      provider: 'pusher',
      configured: this.isConfigured(),
      cluster: this.cluster
    };
  }
}
